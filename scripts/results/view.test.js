import { describe, expect, test } from "bun:test";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { render } from "./build.js";
import { collect } from "./data.js";
import "./view.js";

const View = globalThis.BenchView;
const root = resolve(import.meta.dirname, "../..");
const data = collect(root, { record: false });
const readJson = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));
const errorsFor = (spec) => View.query(spec, data).errors.join(" ");

describe("dataset", () => {
	test("every results file is a run", () => {
		const files = ["results", "results/recovered"].flatMap((d) => readdirSync(join(root, d))).filter((f) => f.endsWith(".tsv"));
		expect(data.runs.map((r) => `${r.id}.tsv`).sort()).toEqual(files.sort());
	});

	test("every run has a commit, and every point has a recorded runtime version", () => {
		expect(data.runs.filter((r) => !/^[0-9a-f]{7}/.test(r.commit))).toEqual([]);
		expect(View.allVersions(data).filter((v) => v.endsWith("unrecorded"))).toEqual([]);
	});

	test("medians match the published server table", () => {
		const { panels } = View.query({ chart: "latest", filters: { implementations: ["rust-axum", "go-fiber"], runs: ["2026-12-18-1214-postgres-x86_64"] } }, data);
		expect(panels[0].rows.map((p) => [p.impl, p.median.toFixed(1)])).toEqual([["rust-axum", "41.4"], ["go-fiber", "65.2"]]);
	});
});

describe("validation", () => {
	test("suggests the implementation that was probably meant", () => {
		expect(errorsFor({ filters: { implementations: ["rust"] } })).toContain('Did you mean "rust-axum", "rust-ntex"');
	});

	test("rejects unknown fields at any depth", () => {
		expect(errorsFor({ noise: { maxCV: 5 } })).toContain('Unknown field in noise "maxCV"');
	});

	test("refuses to put laptop and server on one axis", () => {
		expect(errorsFor({ filters: { environments: ["server", "laptop"] } })).toContain("Mixed environments");
		const split = View.query({ filters: { environments: ["server", "laptop"], splitEnvironments: true } }, data);
		expect([...new Set(split.panels.map((p) => p.environment))]).toEqual(["server", "laptop"]);
	});

	test("names the filter that emptied the result", () => {
		expect(errorsFor({ filters: { implementations: ["tsn"], from: "2030-01-01" } })).toContain("No results left after filters.from and filters.to");
	});

	test("needs a baseline for a ratio", () => {
		expect(errorsFor({ chart: "ratio" })).toContain("needs a baseline");
	});
});

describe("noise controls", () => {
	test("sameSession keeps only sessions that measured everything selected", () => {
		const result = View.query({ noise: { sameSession: true }, filters: { implementations: ["blood", "rust-axum"], to: "2026-12-24" } }, data);
		expect(result.panels).toEqual([]);
		expect(result.errors.join()).toContain("no interleaved session");
	});

	test("minRounds and maxCv drop points", () => {
		const count = (noise) => View.query({ chart: "trend", noise, filters: { environments: ["laptop"], to: "2026-12-24" } }, data).panels[0].rows.length;
		expect(count({ minRounds: 10 })).toBeLessThan(count({}));
		expect(count({ maxCv: 1 })).toBeLessThan(count({}));
	});

	test("a superseded run is called out", () => {
		expect(View.query({ filters: { runs: ["2026-12-18-0327-postgres-x86_64"] } }, data).warnings.join()).toContain("2026-12-18-0327-postgres-x86_64 is superseded");
	});

	test("a ratio against a session without the baseline is marked", () => {
		const view = readJson("docs/results/views/blood-vs-rust-sqlite-write.json");
		const rows = View.query(view, data).panels[0].rows;
		expect(rows.find((p) => p.impl === "blood").ratio.crossSession).toBe(true);
	});
});

describe("defaults and trends", () => {
	const laptop = { environments: ["laptop"], to: "2026-12-24" };

	test("the default view is the latest results, one panel per session, newest first", () => {
		const { panels, warnings } = View.query({}, data);
		const times = panels.map((p) => data.runs[p.session].time);
		expect(times.length).toBeGreaterThan(2);
		expect(times).toEqual([...times].sort().reverse());
		for (const p of panels) expect([p.chart, ...new Set(p.rows.map((row) => row.run))]).toEqual(["latest", p.session]);
		expect(warnings.join()).not.toContain("different sessions");
	});

	test("the newest session is open, and the newest full one too when the newest is partial", () => {
		const opened = (spec) => View.query(spec, data).panels.filter((p) => p.open).map((p) => data.runs[p.session].id);
		expect(opened({ filters: { to: "2027-01-02" } })).toEqual(["2027-01-02-1836-postgres-x86_64", "2026-12-26-1024-postgres-x86_64"]);
		expect(opened({ filters: { to: "2026-12-26" } })).toEqual(["2026-12-26-1024-postgres-x86_64"]);
	});

	test("scatter keeps each session in its own panel", () => {
		for (const p of View.query({ chart: "scatter", yMetric: "warm_rss_bytes" }, data).panels) expect(new Set(p.rows.map((row) => row.run))).toEqual(new Set([p.session]));
	});

	test("a trend with one comparable session falls back to latest and says why", () => {
		const result = View.query({ chart: "trend", filters: { to: "2026-12-24" } }, data);
		expect(result.trendable).toBe(false);
		expect(result.panels[0].chart).toBe("latest");
		expect(result.warnings.join()).toContain("no trend to draw");
	});

	test("a trend keeps only series with two comparable sessions", () => {
		const result = View.query({ chart: "trend", filters: laptop }, data);
		expect(result.trendable).toBe(true);
		const runsOf = (impl) => new Set(result.panels[0].rows.filter((p) => p.impl === impl && data.runs[p.run].interleaved).map((p) => p.run));
		for (const impl of new Set(result.panels[0].rows.map((p) => p.impl))) expect(runsOf(impl).size).toBeGreaterThan(1);
	});

	test("marks after the last run are flagged", () => {
		const { marks } = View.query({ filters: { to: "2026-12-18" } }, data).panels[0];
		expect(marks.filter((m) => m.type === "harness").every((m) => m.after === m.date > "2026-12-18T12:14")).toBe(true);
		expect(marks.some((m) => m.after)).toBe(true);
	});
});

describe("ratios", () => {
	test("experiments are compared with their own base and need no baseline", () => {
		const result = View.query({ chart: "ratio", filters: { kinds: ["experiment"], environments: ["laptop"], to: "2026-12-24" } }, data);
		expect(result.errors).toEqual([]);
		expect(result.panels[0].against).toBe("own");
		expect(View.ratioName(result.spec, result.panels[0])).toBe("its own base");
	});

	test("experiments beside a baseline are not named after it", () => {
		const { spec, panels } = View.query({ chart: "ratio", baseline: "node", filters: { kinds: ["experiment"], environments: ["laptop"], to: "2026-12-24" } }, data);
		expect(View.ratioName(spec, panels[0])).toBe("its own base");
	});

	test("a range that includes ×1 is a tie", () => {
		const { spec, panels } = View.query({ chart: "ratio", filters: { kinds: ["experiment"], environments: ["laptop"], to: "2026-12-24" } }, data);
		for (const p of panels[0].rows) expect(View.isTie(spec, p)).toBe(p.ratio.min <= 1 && p.ratio.max >= 1);
		expect(panels[0].rows.some((p) => View.isTie(spec, p))).toBe(true);
	});

	test("a ratio whose rows span sessions warns", () => {
		const view = readJson("docs/results/views/blood-vs-rust-sqlite-write.json");
		expect(View.query(view, data).warnings.join()).toContain("laptop sqlite write: rows come from 2 different sessions");
	});
});

describe("annotations", () => {
	test("non-object entries are reported and dropped", () => {
		const result = View.query({ annotations: [null, 3, { date: "2026-12-18", text: "kept" }] }, data);
		expect(result.errors.join()).toContain("Each entry of annotations");
		expect(result.spec.annotations).toEqual([{ date: "2026-12-18", text: "kept" }]);
	});
});

describe("memory", () => {
	test("a memory metric no run recorded is called not measured, never drawn as zero", () => {
		const result = View.query({ metric: "peak_rss_bytes", filters: { environments: ["laptop"] } }, data);
		expect(result.panels).toEqual([]);
		expect(result.errors.join()).toContain("Not measured");
	});

	test("the 16 December runs' after-load readings are not counted as idle memory", () => {
		const points = data.series.filter(([run, impl]) => data.runs[run].id === "2026-12-16-0407-postgres-arm64" && impl === "rust-axum");
		const metricAt = points.filter((p) => p[3].endsWith("rss_bytes")).map((p) => `${p[2]} ${p[3]}`).sort();
		expect(metricAt).toEqual(["book warm_rss_bytes", "health warm_rss_bytes", "idle rss_bytes", "list warm_rss_bytes", "write warm_rss_bytes"]);
	});

	test("scatter pairs each implementation's CPU with its memory from the same run", () => {
		const view = readJson("docs/results/views/memory-against-cpu.json");
		const [panel] = View.query(view, data).panels;
		const axum = panel.rows.find((p) => p.impl === "rust-axum");
		expect([axum.median.toFixed(1), (axum.y.median / 1e6).toFixed(2), axum.y.run]).toEqual(["28.2", "9.31", axum.run]);
	});

	test("an implementation without the memory metric is listed, and a failure is reported", () => {
		const copy = mkdtempSync(join(tmpdir(), "results-"));
		for (const path of ["versions.sh", "results/annotations.json"]) cpSync(join(root, path), join(copy, path));
		const rows = [
			"1\tbun\tbook\tapp_cpu_us\t9", "1\tbun\tbook\tpeak_rss_bytes\t30000000",
			"1\tgo-fiber\tbook\tapp_cpu_us\t12",
			"1\tjava\tbook\tapp_cpu_us\t8", "1\tjava\tbook\tpeak_rss_bytes\t500000000", "1\tjava\tbook\toom_kills\t1",
		];
		writeFileSync(join(copy, "results/2026-12-27-1000-postgres-arm64.tsv"), `round\tversion\troute\tmetric\tvalue\n${rows.join("\n")}\n`);
		const made = collect(copy, { record: false });
		const result = View.query({ chart: "scatter", yMetric: "peak_rss_bytes", filters: { environments: ["laptop"] } }, made);
		expect(result.panels[0].rows.map((p) => [p.impl, Boolean(p.failed)])).toEqual([["java", true], ["bun", false]]);
		expect(result.panels[0].unmeasured).toEqual(["go-fiber"]);
		expect(result.warnings.join(" ")).toContain("java was killed at the memory limit");
		rmSync(copy, { recursive: true });
	});

	test("tries memory keeps only the pairs both sides have", () => {
		const copy = mkdtempSync(join(tmpdir(), "results-"));
		for (const path of ["versions.sh", "results/annotations.json"]) cpSync(join(root, path), join(copy, path));
		const rows = ["bun\tsmol\tbook/peak_rss_bytes\t1\tbase\t40 1", "bun\tsmol\tbook/peak_rss_bytes\t1\ttry\t30 1", "bun\tsmol\tbook/peak_rss_bytes\t2\tbase\t50 1", "bun\tsmol\tbook/oom_kills\t2\ttry\t1 1"];
		writeFileSync(join(copy, "results/2026-12-27-1000-postgres-tries-arm64.tsv"), `base\ttry\troute\tpair\tside\tcpu_us requests\n${rows.join("\n")}\n`);
		const made = collect(copy, { record: false });
		expect(made.series).toEqual([[0, "bun.smol", "book", "peak_rss_bytes", [30], [40]]]);
		expect(made.failures).toEqual([{ run: 0, impl: "bun.smol", route: "book", reason: "oom_kills", rounds: [2] }]);
		rmSync(copy, { recursive: true });
	});
});

describe("build figures", () => {
	const made = (rows) => {
		const copy = mkdtempSync(join(tmpdir(), "results-"));
		for (const path of ["versions.sh", "results/annotations.json"]) cpSync(join(root, path), join(copy, path));
		writeFileSync(join(copy, "results/2026-12-27-1000-postgres-arm64.tsv"), `round\tversion\troute\tmetric\tvalue\n${rows.join("\n")}\n`);
		const out = collect(copy, { record: false });
		rmSync(copy, { recursive: true });
		return out;
	};
	const rows = ["1\tgo-fiber\tbook\tapp_cpu_us\t9", "1\tblood\tbook\tapp_cpu_us\t9", "3\tgo-fiber\tidle\tbinary_bytes\t1000000", "3\tgo-fiber\tidle\tinstall_bytes\t5000000", "3\tgo-fiber\tidle\tbuild_seconds\t42.5", "3\tblood\tidle\tbinary_bytes\t2000000"];
	const laptop = { environments: ["laptop"] };

	test("are drawn in MB and seconds, and listed beside the binary size with a gap where not recorded", () => {
		const own = made(rows);
		const [panel] = View.query({ metric: "binary_bytes", filters: laptop }, own).panels;
		expect(panel.beside).toEqual(["image_bytes", "install_bytes", "build_seconds"]);
		expect(panel.rows.map((p) => [p.impl, p.beside.install_bytes, p.beside.build_seconds])).toEqual([["go-fiber", 5000000, 42.5], ["blood", undefined, undefined]]);
		expect([View.format("install_bytes", 5000000, own), View.format("build_seconds", 42.5, own)]).toEqual(["5.00", "42.5"]);
		expect(own.kinds).toMatchObject({ binary_bytes: "binary-size", install_bytes: "binary-size", build_seconds: "build-time" });
	});

	test("an implementation without them is listed as not measured", () => {
		const [panel] = View.query({ metric: "build_seconds", filters: laptop }, made(rows)).panels;
		expect([panel.rows.map((p) => p.impl), panel.unmeasured]).toEqual([["go-fiber"], ["blood"]]);
	});

	test("the runs that predate them say so", () => {
		for (const metric of ["install_bytes", "build_seconds"]) expect(View.query({ metric, filters: { environments: ["laptop"] } }, data).errors.join()).toContain("Not measured");
	});
});

describe("files", () => {
	test("a run metadata file replaces the reconstructed values", () => {
		const copy = mkdtempSync(join(tmpdir(), "results-"));
		for (const path of ["versions.sh", "results/annotations.json", "results/runs.json"]) cpSync(join(root, path), join(copy, path));
		const id = "2026-12-27-1000-postgres-x86_64";
		const rows = ["go-fiber", "control-rust-axum", "rust-axum"].map((impl) => `1\t${impl}\tbook\tapp_cpu_us\t50`);
		writeFileSync(join(copy, `results/${id}.tsv`), `round\tversion\troute\tmetric\tvalue\n${rows.join("\n")}\n`);
		writeFileSync(join(copy, `results/${id}.json`), JSON.stringify({
			commit: "abcdef0123456789",
			harness: 2,
			status: "complete",
			environment: "hetzner-ccx-hel1",
			hosts: { app: { server_type: "ccx13" } },
			images: {
				"go-fiber": { versions: ["go version go9.9.9 linux/amd64", "github.com/jackc/pgx/v5 v5.14.0"] },
				"rust-axum": { versions: ["rustc 1.101.0 (abc 2026-12-01)"] },
				"control-rust-axum": { versions: ["rustc 1.100.1 (def 2026-11-01)"] },
			},
		}));
		const made = collect(copy, { record: false });
		const run = made.runs.find((r) => r.id === id);
		expect([run.reconstructed, run.commit, run.environment, run.environmentId, run.harness]).toEqual([false, "abcdef0", "server", "hetzner-ccx-hel1", 2]);
		expect([run.versions.go, run.versions.rust, run.builds["control-rust-axum"]]).toEqual(["9.9.9", "1.101.0", "1.100.1"]);
		expect(made.implementations["control-rust-axum"]).toMatchObject({ kind: "control", language: "Rust", runtime: "rust" });
		expect(made.runs.filter((r) => r.id !== id).every((r) => r.reconstructed)).toBe(true);
		rmSync(copy, { recursive: true });
	});

	test("checking a view writes nothing", () => {
		const copy = mkdtempSync(join(tmpdir(), "results-"));
		for (const path of ["versions.sh", "results/annotations.json", "scripts"]) cpSync(join(root, path), join(copy, path), { recursive: true });
		cpSync(join(root, "results/2026-12-18-1214-postgres-x86_64.tsv"), join(copy, "results/2026-12-18-1214-postgres-x86_64.tsv"));
		writeFileSync(join(copy, "view.json"), "{}");
		const run = Bun.spawnSync(["bun", join(copy, "scripts/results/build.js"), "--check", join(copy, "view.json")]);
		expect(run.exitCode).toBe(0);
		expect(existsSync(join(copy, "results/runs.json"))).toBe(false);
		rmSync(copy, { recursive: true });
	});

	test("every committed view is valid and draws something", () => {
		for (const file of readdirSync(join(root, "docs/results/views"))) {
			const result = View.query(readJson(`docs/results/views/${file}`), data);
			expect([file, result.errors]).toEqual([file, []]);
		}
	});

	test("the schema and the validator agree on fields and values", () => {
		const { properties } = readJson("docs/results/view.schema.json");
		expect(Object.keys(properties).filter((k) => k !== "$schema")).toEqual(Object.keys(View.DEFAULTS));
		const fields = Object.keys(properties.filters.properties).filter((k) => !["databases", "routes"].includes(k));
		expect(fields).toEqual(Object.keys(View.DEFAULTS.filters));
		for (const key of ["noise", "marks"]) expect(Object.keys(properties[key].properties)).toEqual(Object.keys(View.DEFAULTS[key]));
		expect(properties.metric.examples).toEqual(Object.keys(View.METRICS));
		expect(properties.chart.enum).toEqual(View.CHARTS);
	});

	test("the page is self-contained and a title cannot break out of its script", () => {
		const html = render(data, { title: "</script><b>" });
		expect(html).not.toMatch(/<script[^>]+src=|<link[^>]+href=/);
		expect(html).toContain("\\u003c/script>\\u003cb>");
	});
});

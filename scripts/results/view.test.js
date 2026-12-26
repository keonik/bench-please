import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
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
		expect(split.panels.map((p) => p.environment)).toEqual(["server", "laptop"]);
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
		const count = (noise) => View.query({ noise, filters: { environments: ["laptop"], to: "2026-12-24" } }, data).panels[0].rows.length;
		expect(count({ minRounds: 10 })).toBeLessThan(count({}));
		expect(count({ maxCv: 1 })).toBeLessThan(count({}));
	});

	test("a superseded run is called out", () => {
		expect(View.query({}, data).warnings.join()).toContain("2026-12-18-0327-postgres-x86_64 is drawn hollow");
	});

	test("a ratio against a session without the baseline is marked", () => {
		const view = readJson("docs/results/views/blood-vs-rust-sqlite-write.json");
		const rows = View.query(view, data).panels[0].rows;
		expect(rows.find((p) => p.impl === "blood").ratio.crossSession).toBe(true);
	});
});

describe("files", () => {
	test("every committed view is valid and draws something", () => {
		for (const file of readdirSync(join(root, "docs/results/views"))) {
			const result = View.query(readJson(`docs/results/views/${file}`), data);
			expect([file, result.errors]).toEqual([file, []]);
		}
	});

	test("the schema and the validator agree on fields and values", () => {
		const { properties } = readJson("docs/results/view.schema.json");
		expect(Object.keys(properties).filter((k) => k !== "$schema")).toEqual(Object.keys(View.DEFAULTS));
		for (const key of ["filters", "noise", "marks"]) expect(Object.keys(properties[key].properties)).toEqual(Object.keys(View.DEFAULTS[key]));
		expect(properties.metric.enum).toEqual(Object.keys(View.METRICS));
		expect(properties.chart.enum).toEqual(View.CHARTS);
	});

	test("the page is self-contained and a title cannot break out of its script", () => {
		const html = render(data, { title: "</script><b>" });
		expect(html).not.toMatch(/<script[^>]+src=|<link[^>]+href=/);
		expect(html).toContain("\\u003c/script>\\u003cb>");
	});
});

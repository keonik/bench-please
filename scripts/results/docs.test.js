import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { deadLinks, generate, latestFull, outdated, run, slugs } from "./docs.js";

const root = resolve(import.meta.dirname, "../..");

const temporary = (files, check) => {
	const directory = mkdtempSync(join(tmpdir(), "bp-docs-"));
	try {
		for (const [path, text] of Object.entries(files)) {
			mkdirSync(join(directory, path, ".."), { recursive: true });
			writeFileSync(join(directory, path), text);
		}
		check(directory);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
};

const benchRun = (id, time, kinds) => ({ id, time, suite: "postgres", design: "compare", machine: { class: "server" }, subjects: Object.fromEntries(kinds.map((kind, i) => [`s${i}`, { kind }])) });
const world = (runs) => ({ projects: [{ info: { project: "bench-please" }, runs }] });

describe("the committed docs", () => {
	test("have current generated sections and no dead links", () => {
		expect(run(root, { write: false }).problems).toEqual([]);
	});
});

describe("build figures in version tables", () => {
	const version = (label, extra) => {
		const routes = ["health", "book", "list", "write"].flatMap((name) => [["app_cpu_us", 20], ["rps", 1000], ["p99_ms", 2], ["warm_rss_bytes", 3e6]].map(([metric, value]) => ({ subject: label, case: name, metric, values: [value] })));
		const idle = Object.entries({ rss_bytes: 2e6, binary_bytes: 1e6, ...extra }).map(([metric, value]) => ({ subject: label, case: "idle", metric, values: [value] }));
		return [...routes, ...idle];
	};
	const rows = (extra, record) => {
		const full = { id: "made", time: "2026-12-26T10:00", suite: "postgres", design: "compare", machine: { class: "server" }, subjects: { go: { kind: "control", label: "Go" } }, results: version("go", extra), record };
		const text = generate(world([full]), "README.md", "<!-- generated: versions latest-postgres all -->\n<!-- /generated -->");
		return { text, cells: text.split("\n").find((line) => line.startsWith("| Go |")).split("|").slice(-5, -1).map((c) => c.trim()) };
	};

	test("a run that did not record them leaves the cells empty, not zero", () => {
		expect(rows({}).cells).toEqual(["1.0 MB", "", "", ""]);
		expect(rows({ image_bytes: 172632389 }).cells).toEqual(["1.0 MB", "172.6 MB", "", ""]);
	});

	test("recorded ones are shown, a measured zero included, with the server type of the build", () => {
		const record = { images: { go: { build: { machine: { server_type: "ccx13" } } } } };
		const { cells, text } = rows({ image_bytes: 9e7, install_bytes: 0, build_seconds: 12.34 }, record);
		expect(cells).toEqual(["1.0 MB", "90.0 MB", "0.0 MB", "12.3 s"]);
		expect(text).toContain("Images built on ccx13.");
	});
});

describe("dead links", () => {
	const files = { "docs/a.md": "# A\n\n## The Rule\n", "scripts/x.js": "" };
	const found = (text) => {
		let out;
		temporary(files, (directory) => {
			out = deadLinks(directory, "README.md".replace("README", "docs/a"), text);
		});
		return out;
	};

	test("a missing file, heading, repo URL or named path is reported", () => {
		expect(found("[b](b.md)")).toHaveLength(1);
		expect(found("[rule](a.md#no-such-rule)")).toHaveLength(1);
		expect(found("[x](https://github.com/keonik/bench-please/blob/main/gone.md)")).toHaveLength(1);
		expect(found("run `bun scripts/gone.js`")).toHaveLength(1);
		expect(found("```sh\n./gone.sh\n```")).toHaveLength(1);
	});

	test("what exists, placeholders and outside links are not", () => {
		expect(found("[r](a.md#the-rule) [x](../scripts/x.js) `scripts/x.js` `runs/<project>/` `results/*.tsv` [o](https://example.com/gone.md)")).toEqual([]);
	});

	test("headings become GitHub anchors, numbered when repeated", () => {
		expect([...slugs("## Run it: `bench.sh`, [twice](x.md)\n## Again\n## Again\n```\n# not one\n```\n")]).toEqual(["run-it-benchsh-twice", "again", "again-1"]);
	});
});

describe("generated sections", () => {
	test("an unknown section is an error", () => {
		expect(() => generate(world([]), "a.md", "<!-- generated: nothing -->\n<!-- /generated -->")).toThrow("unknown generated section");
	});

	test("the latest full run is the newest one with the frozen controls", () => {
		const runs = [benchRun("full", "2026-01-01T00:00", ["benchmark", "control"]), benchRun("partial", "2026-02-01T00:00", ["benchmark"]), benchRun("versions", "2026-03-01T00:00", ["trend", "control"])];
		expect(latestFull(runs, "postgres").id).toBe("full");
	});

	test("a run that skipped versions never replaces the full tables", () => {
		const runs = [benchRun("full", "2026-01-01T00:00", ["control"]), { ...benchRun("subset", "2026-02-01T00:00", ["control"]), record: { skipped: ["bun"] } }];
		expect(latestFull(runs, "postgres").id).toBe("full");
	});

	test("text written from a superseded run is reported", () => {
		const runs = [benchRun("old", "2026-01-01T00:00", ["control"]), benchRun("new", "2026-02-01T00:00", ["control"])];
		expect(outdated(world(runs), "a.md", "<!-- written-from: new -->")).toEqual([]);
		expect(outdated(world(runs), "a.md", "<!-- written-from: old -->")[0]).toContain("newest full postgres server run is new");
	});
});

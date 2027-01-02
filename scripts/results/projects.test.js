import { gzipSync } from "node:zlib";
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DIRECTORY, problems, readProjects, serialize } from "../format.js";
import { importRuns, sourceFiles } from "../import/bench-please.js";
import { importRuns as importParser, PROJECT as PARSER } from "../import/fibrin.js";
import { importRuns as importCaptcha } from "../import/tiny-captcha-reader.js";
import { source } from "../import/source.js";
import { collect, dataset } from "./data.js";
import "./view.js";
import "./landing.js";

const View = globalThis.BenchView;
const root = resolve(import.meta.dirname, "../..");
const data = collect(root, { record: false });
const projects = readProjects(root);
const { runs } = importRuns(root);

const readingsInTsv = (path) => {
	const [header, ...lines] = readFileSync(join(root, path), "utf8").trim().split("\n");
	const tries = !header.startsWith("round\t");
	return lines.map((line) => {
		const cells = line.split("\t");
		if (!tries) {
			const [turn, version, route, metric, value] = cells;
			return [version, route, metric === "rss_bytes" && route !== "idle" ? "warm_rss_bytes" : metric, turn, Number(value)].join(" ");
		}
		const [base, name, route, pair, side, value] = cells;
		const numbers = value.split(" ").map(Number);
		const failed = /\/(oom_kills|limit_hits|exited)$/.test(route);
		const version = !failed || side === "try" ? `${base}.${name}` : base;
		return [version, route, pair, ...(failed ? [numbers[0]] : [side, ...numbers])].join(" ");
	});
};

const readingsInRun = (run) => {
	const tries = run.design === "tries";
	const out = [];
	for (const r of run.results) {
		r.values.forEach((value, i) => {
			const version = r.as ?? r.subject;
			if (!tries) return out.push([version, r.case, r.metric, r.rounds[i], value].join(" "));
			const route = r.case === "idle" ? "memory" : r.metric === "app_cpu_us" ? r.case : `${r.case}/${r.metric}`;
			out.push([version, route, r.rounds[i], r.sides[i], ...r.counts[i]].join(" "));
		});
	}
	for (const f of run.failures) {
		f.rounds.forEach((turn, i) => out.push(tries ? [f.as ?? f.subject, `${f.case}/${f.reason}`, turn, f.counts[i]].join(" ") : [f.as ?? f.subject, f.case, f.reason, turn, f.counts[i]].join(" ")));
	}
	return out;
};

describe("converting bench-please", () => {
	test("every reading in every results file is in its run, and nothing else is", () => {
		expect(runs.map((r) => r.source.files[0])).toEqual(sourceFiles(root).map((f) => f.path));
		for (const run of runs) expect([run.id, readingsInRun(run).sort()]).toEqual([run.id, readingsInTsv(run.source.files[0]).sort()]);
	});

	test("the run metadata file is carried whole", () => {
		const recorded = runs.filter((r) => r.record);
		expect(recorded.length).toBeGreaterThan(0);
		for (const run of recorded) expect(run.record).toEqual(JSON.parse(readFileSync(join(root, `results/${run.id}.json`), "utf8")));
	});

	test("the committed runs are what the importer writes now", () => {
		for (const run of runs) expect([run.id, readFileSync(join(root, DIRECTORY, run.project, `${run.id}.json`), "utf8") === serialize(run)]).toEqual([run.id, true]);
	});
});

describe("the run format", () => {
	test("every committed run is valid, filed under its project, and names its source and commit", () => {
		expect(projects.map((p) => p.info.project)).toEqual(["bench-please", "eel", "fibrin", "tiny-captcha-reader"]);
		for (const { info, runs } of projects) {
			for (const run of runs) expect([run.id, run.project, problems(run)]).toEqual([run.id, info.project, []]);
		}
	});

	test("a metric without a direction and a result without a subject are refused", () => {
		const [run] = structuredClone(projects.find((p) => p.info.project === "fibrin").runs);
		delete run.metrics.parse_us.better;
		run.results[0].subject = "nobody";
		expect(problems(run).join(" ")).toContain("metric parse_us needs a label, a unit and better");
		expect(problems(run).join(" ")).toContain("unknown subject");
	});

	test("an importer records the source commit and refuses a file that is not committed", () => {
		const clone = mkdtempSync(join(tmpdir(), "source-"));
		const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: clone, encoding: "utf8" }).trim();
		git("init", "-q");
		mkdirSync(join(clone, "docs"));
		writeFileSync(join(clone, "pyproject.toml"), 'version = "9.9.9"\n');
		writeFileSync(join(clone, "docs/results.md"), "Measured on 2026-12-24.\n\n| run | a | b | c | training | test, exact | unseen |\n| --- | --- | --- | --- | --- | --- | --- |\n| quick | 1 | 1 | 1 | 70 s | 99.7% (99.3 to 100.0) | 85.6% (82.4 to 88.6) |\n\n| step | p50 | p95 |\n| --- | --- | --- |\n| decode | 0.9 ms | 0.9 ms |\n");
		const from = source(clone, "keonik/tiny-captcha-reader");
		expect(() => importCaptcha(from)).toThrow();
		git("add", ".");
		git("commit", "-qm", "results");
		const [run] = importCaptcha(from);
		expect(problems(run)).toEqual([]);
		expect([run.source.commit, run.source.files[0], run.subjects.quick.version]).toEqual([git("rev-parse", "--short=7", "HEAD"), "docs/results.md", "9.9.9"]);
		rmSync(clone, { recursive: true });
	});
});

describe("finding results", () => {
	const all = View.landing(data);

	test("every run has a category and tags, and every category with runs has a card with a headline", () => {
		for (const { runs } of projects) for (const run of runs) expect([run.id, run.tags.languages.length > 0, run.tags.metrics.length > 0]).toEqual([run.id, true, true]);
		const used = new Set(projects.flatMap((p) => p.runs.map((r) => r.category)));
		expect(all.cards.filter((c) => c.entries.length).map((c) => c.category).sort()).toEqual([...used].sort());
		expect(all.cards.map((c) => c.category).sort()).toEqual(data.categories.map((c) => c.id).sort());
		expect(all.cards.slice(-2).map((c) => c.entries)).toEqual([[], []]);
	});

	test("every link on every card draws, under every single filter", () => {
		const narrowed = Object.entries(all.options).flatMap(([key, values]) => values.map((value) => ({ [key]: value })));
		for (const filters of [{}, ...narrowed]) {
			const { errors, cards } = View.landing(data, filters);
			expect(errors).toEqual([]);
			for (const entry of cards.flatMap((c) => c.entries)) {
				for (const spec of [...(entry.spec ? [entry.spec] : []), ...entry.charts.map((c) => c.spec)]) expect([filters, spec, View.query(spec, data).errors]).toEqual([filters, spec, []]);
			}
		}
	}, 60000);

	test("every metric kind a category measured has a default view", () => {
		for (const set of [data, ...Object.values(data.projects)]) {
			for (const [category, { views }] of Object.entries(set.categoryViews)) {
				const measured = set.runs.filter((r) => r.category === category).flatMap((r) => r.tags.metrics);
				expect([set.project, category, [...new Set(measured)].filter((kind) => !views[kind])]).toEqual([set.project, category, []]);
			}
		}
	});

	test("the web headline calls a gap inside the tie line a tie and leaves out the frozen controls", () => {
		const [{ headline }] = all.cards.find((c) => c.category === "web-apis").entries;
		expect(headline.tied.length).toBeGreaterThan(0);
		expect([headline.name, ...headline.tied, headline.next.name].join()).not.toContain("control");
	});

	test("an unequal comparison is never a headline: the card says why and keeps its charts", () => {
		const [entry] = all.cards.find((c) => c.category === "compilers-build").entries;
		expect([entry.headline, entry.reason.includes("Blood's three-diagram"), entry.reason.includes("31 December")]).toEqual([null, true, true]);
		expect(entry.charts.map((c) => c.label)).toContain("blood-vs-eel · build-time");
		expect(View.query(entry.charts[0].spec, data).warnings.join()).toContain("Blood's three-diagram");
		expect(View.landing(data, { "metric-kind": "build-time" }).cards.flatMap((c) => c.entries.map((e) => e.headline))).toEqual([null, null]);
	});

	test("every card has a caveat, every headline a version, and no headline run is marked unequal", () => {
		expect(View.headlineProblems(data)).toEqual([]);
		const headline = { run: "blood-vs-eel", metricId: "build_ms", version: "blood-mermaid 0.0.22" };
		const cards = [{ category: "compilers-build", entries: [{ project: "eel", caveat: "", headline }] }];
		expect(View.unfair(data, cards).join(" ")).toContain("the card has no caveat");
		expect(View.unfair(data, cards).join(" ")).toContain("blood-vs-eel, which is marked unequal for build_ms");
	});

	test("the HTML parsing card names its corpus, its version and the zero-copy caveat", () => {
		const [{ headline, caveat }] = all.cards.find((c) => c.category === "html-parsing").entries;
		expect([headline.version, caveat.includes("22 hand-picked pages"), caveat.includes("zero-copy")]).toEqual(["aloha-html 0.2.1", true, true]);
		expect(View.landing(data, { language: "blood" }).cards.find((c) => c.category === "html-parsing").entries[0].headline.name).toBe("aloha-html");
	});

	test("a language filter changes the headline and drops categories without that language", () => {
		const { cards } = View.landing(data, { language: "c" });
		expect(cards.map((c) => [c.category, c.entries[0].headline.name])).toEqual([["html-parsing", "lexbor"], ["diagram-rendering", "dot"]]);
	});

	test("an unknown filter value is named with the valid ones", () => {
		expect(View.landing(data, { language: "cobol" }).errors.join()).toContain('Unknown language "cobol". Valid values: ');
	});
});

describe("importing the parser repo across its renames", () => {
	const imported = (packageName, engine) => {
		const directory = mkdtempSync(join(tmpdir(), "parser-"));
		const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: directory });
		mkdirSync(join(directory, "bench/results"), { recursive: true });
		writeFileSync(join(directory, "package.blood"), `Package {\n    name: "${packageName}"\n}\n`);
		writeFileSync(join(directory, "bench/RESULTS.md"), "lexbor 3.0.0, Blood 0.0.23\n");
		const parse = { [engine]: [[1000, 1000, 1000]], [`${engine}-pgo`]: [[900, 900, 900]] };
		writeFileSync(join(directory, "bench/results/2026-12-30-v0.4.0.json"), JSON.stringify({ pages: { spec: { bytes: 100, parse } } }));
		git("init", "-q");
		git("add", ".");
		git("commit", "-qm", "results");
		const [run] = importParser(source(directory, PARSER.repo));
		rmSync(directory, { recursive: true, force: true });
		return [run.source.repo, Object.keys(run.subjects), run.subjects.fibrin.version, run.caveats[0].text];
	};

	test.each([["marrow", "marrow"], ["fibrin", "fibrin"]])("a commit of the %s package keeps the ids and the repo it was recorded under", (packageName, engine) => {
		expect(imported(packageName, engine)).toEqual(["keonik/fibrin", ["fibrin", "fibrin-pgo"], "0.4.0", "Fibrin was called Marrow until v0.2.0. Fibrin builds use Blood 0.0.23."]);
	});

	test("a commit after the rename to aloha reads the new engine names into the same ids", () => {
		expect(imported("aloha", "aloha")).toEqual(["keonik/aloha-html", ["fibrin", "fibrin-pgo"], "0.4.0", "aloha-html builds use Blood 0.0.23."]);
	});
});

describe("the wide parser comparison", () => {
	const imported = (pageNs = { spec: [1000] }) => {
		const directory = mkdtempSync(join(tmpdir(), "wide-"));
		const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: directory, encoding: "utf8" });
		mkdirSync(join(directory, "bench/results"), { recursive: true });
		writeFileSync(join(directory, "bench/RESULTS.md"), "| **aloha-html** | 0.2.1 (867ede7) |\n| lexbor | 3.0.1 |\n| pup (Go) | 0.4.0 |\n");
		const every = (value) => new Proxy({}, { get: () => value });
		const units = { "rss/empty": every([512]) };
		for (const [page, rounds] of Object.entries(pageNs)) {
			rounds.forEach((ns, i) => (units[`warm/${i}/${page}`] = every({ timed_mean: ns })));
			Object.assign(units, { [`cold/${page}`]: every({ wall: [5000], parse: [3000] }), [`rss/${page}`]: every([1024]), [`cli/${page}`]: every([2000]) });
		}
		const raw = { bytes: Object.fromEntries(Object.keys(pageNs).map((page) => [page, 100])), sessions: [{ started: "2026-12-28 09:13:06 EST" }], units };
		const serialised = Object.fromEntries(Object.entries(units).map(([key, row]) => [key, Object.fromEntries(["fibrin", "lexbor", "selectolax", "jsoup", "scraper", "go", "html5ever", "gumbo", "parse5", "nokogiri", "cheerio", "jsdom", "tl", "lxml", "htmlparser2", "node-html-parser", "bs4-lxml", "happy-dom", "bs4-htmlparser", "lol_html", "html5gum", "htmlq", "pup"].map((engine) => [engine, row[engine]]))]));
		writeFileSync(join(directory, "bench/results/2026-12-28-wide.json.gz"), gzipSync(JSON.stringify({ ...raw, units: serialised })));
		writeFileSync(join(directory, "bench/results/2026-12-27-wide-conformance.json"), "{}");
		git("init", "-q");
		git("add", ".");
		git("commit", "-qm", "results");
		const runs = importParser(source(directory, PARSER.repo));
		rmSync(directory, { recursive: true, force: true });
		return runs;
	};

	test("parsers that do a different job are in their own runs, marked unequal, and the conformance file is not a run", () => {
		const runs = imported();
		expect(runs.flatMap((run) => problems(run))).toEqual([]);
		expect(runs.map((run) => [run.suite, run.caveats.some((c) => c.kind === "unequal")])).toEqual([["wide-html5", false], ["wide-other-trees", true], ["wide-no-tree", true], ["wide-cli", false]]);
		const [html5, others] = runs;
		expect([html5.subjects.fibrin.version, html5.subjects.lexbor.version, "tl" in html5.subjects, "tl" in others.subjects]).toEqual(["0.2.1", "3.0.1", false, true]);
		expect(html5.results.find((r) => r.subject === "fibrin" && r.metric === "mb_per_s").values).toEqual([100]);
	});

	test("corpus throughput is the sum of each page's median, as the report works it out, not the median of each round's figure", () => {
		const [html5] = imported({ first: [1000, 2000, 9000], second: [9000, 1000, 2000] });
		const { values, summary } = html5.results.find((r) => r.subject === "fibrin" && r.metric === "mb_per_s");
		expect([values, summary]).toEqual([[50], { min: 18.18181818181818, max: 66.66666666666667, n: 3 }]);
	});
});

describe("views of any project", () => {
	const of = (spec) => View.query(spec, data);

	test("bench-please is the default project and keeps its database and route names", () => {
		const old = of({ filters: { databases: ["sqlite"], routes: ["write"] } });
		expect([old.spec.project, [...new Set(old.panels.map((p) => `${p.suite} ${p.case}`))]]).toEqual(["bench-please", ["sqlite write"]]);
		expect(of({ filters: { suites: ["sqlite"], cases: ["write"] } }).panels).toEqual(old.panels);
		expect(of({ filters: { suites: ["sqlite"], databases: ["sqlite"] } }).errors.join()).toContain("same field");
	});

	test("an unknown project or a metric the project does not have is named", () => {
		expect(of({ project: "fibrn" }).errors.join()).toContain('Did you mean "fibrin"');
		expect(of({ project: "fibrin", metric: "app_cpu_us" }).errors.join()).toContain('Unknown metric "app_cpu_us"');
	});

	test("a project trends over its versions and marks each bump", () => {
		const [panel] = of({ project: "fibrin", chart: "trend", filters: { implementations: ["fibrin"], to: "2026-12-26" } }).panels;
		expect([panel.chart, panel.rows.map((p) => p.version)]).toEqual(["trend", ["fibrin 0.1.0", "fibrin 0.1.1"]]);
		expect(panel.marks.map((m) => m.text)).toContain("aloha-html 0.1.0 → 0.1.1");
	});

	test("the parser is shown as aloha-html while its ids stay fibrin, so old links still select it", () => {
		const result = of({ project: "fibrin", filters: { implementations: ["fibrin"], versions: ["fibrin 0.1.1"] } });
		expect([result.errors, result.panels[0].rows.map((p) => p.impl)]).toEqual([[], ["fibrin"]]);
		expect([View.nameOf(result.data, "fibrin"), View.versionName(result.data, "fibrin 0.1.1"), View.versionName(result.data, "lexbor 3.0.0")]).toEqual(["aloha-html", "aloha-html 0.1.1", "lexbor 3.0.0"]);
		expect(result.warnings.join()).toContain("aloha-html was called Marrow, then Fibrin.");
	});

	test("noise filters apply to an imported project", () => {
		const rows = (noise) => of({ project: "fibrin", noise, filters: { to: "2026-12-26" } }).panels[0].rows.length;
		expect(rows({ maxCv: 2 })).toBeLessThan(rows({}));
		expect(of({ project: "fibrin", noise: { minRounds: 50 } }).errors.join()).toContain("No results left after noise.minRounds");
	});

	test("a project's tie line calls a small gap a tie even when the ranges do not touch", () => {
		const info = { project: "made", applyTieLine: true };
		const run = (tie) => ({
			...structuredClone(projects.find((p) => p.info.project === "fibrin").runs[0]),
			id: "made",
			caveats: tie ? [{ kind: "tie", relative: tie }] : [],
			subjects: { a: { language: "C", runtime: "a", kind: "benchmark" }, b: { language: "C", runtime: "b", kind: "benchmark" } },
			metrics: { ms: { label: "Time", unit: "ms", better: "lower" } },
			results: ["a", "b"].map((subject, i) => ({ subject, case: "c", metric: "ms", rounds: [1, 2], values: [100 + 3 * i, 100 + 3 * i] })),
			failures: [],
		});
		const tied = (tie) => {
			const made = { ...data, projects: { made: { ...data.projects.fibrin, ...dataset(info, [run(tie)]), defaults: { metric: "ms", filters: { environments: ["laptop"], suites: [], cases: [] } } } } };
			const result = View.query({ project: "made", chart: "ratio", baseline: "a" }, made);
			return View.isTie(result.spec, result.panels[0].rows[0]);
		};
		expect([tied(0.04), tied(0)]).toEqual([true, false]);
	});

	test("a source that kept only a spread gives a ratio range from that spread", () => {
		const [panel] = of({ project: "eel", chart: "ratio", baseline: "eel", filters: { cases: ["calcom-er"], implementations: ["eel", "mmdc"] } }).panels;
		const [row] = panel.rows;
		expect(row.ratio.min).toBeCloseTo(row.min / 90, 2);
		expect(row.ratio.max).toBeCloseTo(row.max / 87, 2);
	});
});

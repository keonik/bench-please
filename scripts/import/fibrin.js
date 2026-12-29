import { tagged } from "../format.js";
import { builder, main, median, note } from "./source.js";

const LIBRARIES = ["fibrin", "lexbor", "html5ever", "scraper", "go", "parse5", "cheerio"];
const corpusView = { filters: { suites: ["parsers"], cases: ["corpus"], implementations: LIBRARIES } };

export const PROJECT = {
	project: "fibrin",
	title: "aloha-html: HTML parsers",
	repo: "keonik/aloha-html",
	formerRepo: "keonik/fibrin",
	names: { fibrin: "aloha-html", "fibrin-pgo": "aloha-html-pgo", "fibrin-scalar": "aloha-html-scalar", "fibrin-new-blood": "aloha-html-new-blood" },
	note: "aloha-html was called Marrow, then Fibrin. Its run files and links keep the id fibrin.",
	applyTieLine: true,
	preferred: ["mb_per_s", "parse_us", "peak_rss_bytes"],
	categories: {
		"html-parsing": {
			caveat: "22 hand-picked pages (random Common Crawl corpus coming); aloha-html is zero-copy, much of its lead.",
			views: {
				speed: { metric: "mb_per_s", ...corpusView },
				memory: { metric: "peak_rss_bytes", filters: { suites: ["parsers"], cases: ["spec"], implementations: LIBRARIES } },
			},
		},
	},
	machines: { laptop: "one Mac (Apple M4 Max)" },
	defaults: { metric: "mb_per_s", yMetric: "peak_rss_bytes", filters: { environments: ["laptop"], suites: ["parsers"], cases: ["corpus"] } },
};

const MACHINE = { class: "laptop", id: "apple-m4-max", cpu: "Apple M4 Max" };
const RENAMED = { marrow: "fibrin", "marrow-pgo": "fibrin-pgo", "marrow-scalar": "fibrin-scalar", aloha: "fibrin", "aloha-pgo": "fibrin-pgo", "aloha-scalar": "fibrin-scalar", html5: "blood-html5", bb: "blood-browser", adonm: "blood-web", jw: "whatwg", "marrow-0.0.23": "fibrin-new-blood" };
const ENGINES = {
	fibrin: ["Blood", "fibrin"],
	"fibrin-pgo": ["Blood", "fibrin"],
	"fibrin-scalar": ["Blood", "fibrin"],
	"fibrin-new-blood": ["Blood", "fibrin"],
	lexbor: ["C", "lexbor", /lexbor (\d+\.\d+\.\d+)/],
	html5ever: ["Rust", "html5ever", /html5ever (\d+\.\d+\.\d+)/],
	scraper: ["Rust", "scraper", /scraper (\d+\.\d+\.\d+)/],
	go: ["Go", "x-net-html", /x\/net\/html (\d+\.\d+\.\d+)/],
	parse5: ["TypeScript", "parse5", /parse5 (\d+\.\d+\.\d+)/],
	cheerio: ["TypeScript", "cheerio", /cheerio (\d+\.\d+\.\d+)/],
	parsec: ["Rust", "parsec-web", /parsec-web (\d+\.\d+\.\d+)/],
	"blood-html5": ["Blood", "blood-html5", /blood-html5\]\([^)]*\)[^|]*\| `([0-9a-f]+)`/],
	"blood-browser": ["Blood", "blood-browser", /blood-browser\)[^|]*\| `([0-9a-f]+)`/],
	"blood-web": ["Blood", "blood-web", /adonm\/blood-web\)[^|]*\| `([0-9a-f]+)`/],
	whatwg: ["Blood", "whatwg", /jamesward\/blood-html\)[^|]*\| `([0-9a-f]+)`/],
};

const METRICS = {
	mb_per_s: ["Corpus throughput", "MB/s", "higher", "speed"],
	parse_us: ["Warm parse", "µs", "lower", "speed"],
	query_us: ["16 selectors", "µs", "lower", "speed"],
	cold_us: ["Cold process, one parse", "µs", "lower", "speed"],
	peak_rss_bytes: ["Peak memory (RSS)", "B", "lower", "memory"],
};

const NAMED = /^(\d{4}-\d{2}-\d{2})-(?:v(\d+\.\d+\.\d+)(-first-comparison)?|(blood-parsers))\.json$/;

function described(from, commit, engine, fibrin) {
	const [language, runtime, pattern] = ENGINES[engine] ?? ["unrecorded", engine];
	const version = pattern ? from.at(commit, "bench/RESULTS.md").match(pattern)?.[1] : fibrin;
	return { language, runtime, version: version ?? "unrecorded" };
}

const warm = (times) => median(times.slice(Math.floor(times.length / 3)));

function corpus(build, engine, pages, typical) {
	const rounds = Math.min(...pages.map((p) => p.times.length));
	const total = pages.reduce((sum, p) => sum + p.bytes, 0);
	for (let i = 0; i < rounds; i++) build.add(engine, "corpus", "mb_per_s", (total / pages.reduce((sum, p) => sum + typical(p.times[i]), 0)) * 1000);
}

function read(from, file) {
	const match = file.match(NAMED);
	if (!match) throw new Error(`bench/results/${file}: expected <date>-v<version>.json, <date>-v<version>-first-comparison.json or <date>-blood-parsers.json`);
	const [, , named, toolchains, others] = match;
	const path = `bench/results/${file}`;
	const raw = from.json(path);
	const { commit } = from.changed(path);
	const report = from.at(commit, "bench/RESULTS.md");
	const renamed = /name: "aloha"/.test(from.at(commit, "package.blood"));
	const fibrin = named ?? report.match(/\(v(\d+\.\d+\.\d+)/)?.[1];
	const blood = raw.toolchain ?? report.match(/blood (\d+\.\d+\.\d+)/i)?.[1];
	const typical = others ? median : warm;
	const suite = others ? "blood-parsers" : toolchains ? "toolchains" : "parsers";
	const build = builder(from, {
		project: PROJECT.project,
		suite,
		category: "html-parsing",
		id: file.replace(/\.json$/, ""),
		files: [path, "bench/RESULTS.md"],
		time: raw.started?.slice(0, 16).replace(" ", "T"),
		machine: MACHINE,
		harness: others ? "bench/blood-parsers/run.py" : toolchains ? "toolchain comparison" : "bench/run.py",
		interleaved: true,
		caveats: [
			note(`${renamed ? "aloha-html" : "Fibrin was called Marrow until v0.2.0. Fibrin"} builds use Blood ${toolchains ? "0.0.22, and fibrin-new-blood 0.0.23" : (blood ?? "unrecorded")}.`),
			note(`Each round is one process; its value is the median of that process's iterations${others ? "" : " after the first third"}. Every iteration is in the source file.`),
			note("Corpus throughput is worked out here for each round, so its median can differ by about 1% from the source's report."),
		],
	});
	if (!renamed) build.run.source.repo = PROJECT.formerRepo;
	const pages = Object.entries(raw.pages ?? raw.parse);
	const totals = new Map();
	const use = (engine) => {
		const name = RENAMED[engine] ?? engine;
		build.subject(name, described(from, commit, name, fibrin));
		return name;
	};
	const add = (engine, page, metric, value) => {
		build.metric(metric, ...METRICS[metric]);
		build.add(engine, page, metric, value);
	};
	for (const [page, row] of pages) {
		for (const [engine, rounds] of Object.entries(row.parse ?? row.t)) {
			const name = use(engine);
			if (!totals.has(name)) totals.set(name, []);
			totals.get(name).push({ bytes: row.bytes, times: rounds });
			for (const times of rounds) add(name, page, "parse_us", typical(times) / 1000);
		}
		for (const [engine, rounds] of Object.entries(row.query ?? {})) for (const times of rounds) add(use(engine), page, "query_us", typical(times) / 1000);
		for (const [engine, runs] of Object.entries(row.cold ?? {})) for (const ns of runs) add(use(engine), page, "cold_us", ns / 1000);
		for (const [engine, runs] of Object.entries(row.rss ?? {})) for (const bytes of runs) add(use(engine), page, "peak_rss_bytes", bytes);
	}
	if (raw.rss) for (const [engine, bytes] of Object.entries(raw.rss)) add(use(engine), "spec", "peak_rss_bytes", bytes);
	for (const [engine, runs] of Object.entries(raw.baseline_rss ?? {})) for (const bytes of runs) add(use(engine), "empty-input", "peak_rss_bytes", bytes);
	build.metric("mb_per_s", ...METRICS.mb_per_s);
	for (const [engine, rows] of totals) if (rows.length === pages.length) corpus(build, engine, rows, typical);
	if (build.run.metrics.peak_rss_bytes) build.run.metrics.peak_rss_bytes.display = { unit: "MiB" };
	return build.run;
}

export const importRuns = (from) => from.list("bench/results").filter((f) => f.endsWith(".json")).map((file) => tagged(read(from, file)));

main(import.meta, PROJECT, importRuns);

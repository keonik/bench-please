import { tagged } from "../format.js";
import { builder, main, median, note } from "./source.js";

const LIBRARIES = ["fibrin", "lexbor", "html5ever", "scraper", "go", "parse5", "cheerio"];
const HTML5_BUILDERS = ["fibrin", "lexbor", "selectolax", "jsoup", "scraper", "go", "html5ever", "gumbo", "parse5", "nokogiri", "cheerio", "jsdom"];
const corpusView = { filters: { suites: ["wide-html5"], cases: ["corpus"], implementations: HTML5_BUILDERS } };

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
				memory: { metric: "peak_rss_bytes", filters: { suites: ["wide-html5"], cases: ["spec"], implementations: HTML5_BUILDERS } },
			},
		},
	},
	machines: { laptop: "one Mac (Apple M4 Max)" },
	defaults: { metric: "mb_per_s", yMetric: "peak_rss_bytes", filters: { environments: ["laptop"], suites: ["parsers", "wide-html5"], cases: ["corpus"] } },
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
	cold_parse_us: ["First parse in a new process", "µs", "lower", "speed"],
	cli_us: ["Command line, a[href]", "µs", "lower", "speed"],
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

const WIDE_GROUPS = [
	{
		suite: "wide-html5",
		caveats: [note("Full DOM builders that follow the HTML5 tree construction algorithm.")],
		subjects: {
			fibrin: ["Blood", "fibrin", "aloha-html"],
			lexbor: ["C", "lexbor", "lexbor"],
			selectolax: ["Python", "selectolax", "selectolax (Python)"],
			jsoup: ["Java", "jsoup", "jsoup (Java)"],
			scraper: ["Rust", "scraper", "scraper (Rust)"],
			go: ["Go", "x-net-html", "x/net/html (Go)"],
			html5ever: ["Rust", "html5ever", "html5ever + rcdom (Rust)"],
			gumbo: ["C", "gumbo", "Gumbo"],
			parse5: ["TypeScript", "parse5", "parse5 (Node)"],
			nokogiri: ["Ruby", "nokogiri", "Nokogiri HTML5 (Ruby)"],
			cheerio: ["TypeScript", "cheerio", "cheerio (Node)"],
			jsdom: ["TypeScript", "jsdom", "jsdom (Node)"],
		},
	},
	{
		suite: "wide-other-trees",
		caveats: [{ kind: "unequal", text: "These build a tree without following the HTML5 algorithm, so they do not do the same job as a HTML5 parser." }],
		subjects: {
			tl: ["Rust", "tl", "tl (Rust)"],
			lxml: ["Python", "lxml", "lxml (Python)"],
			htmlparser2: ["TypeScript", "htmlparser2", "htmlparser2 (Node)"],
			"node-html-parser": ["TypeScript", "node-html-parser", "node-html-parser (Node)"],
			"bs4-lxml": ["Python", "beautifulsoup4", "Beautiful Soup + lxml (Python)"],
			"happy-dom": ["TypeScript", "happy-dom", "happy-dom (Node)"],
			"bs4-htmlparser": ["Python", "beautifulsoup4", "Beautiful Soup + html.parser (Python)"],
		},
	},
	{
		suite: "wide-no-tree",
		caveats: [{ kind: "unequal", text: "These build no tree: a streaming rewriter and a tokenizer." }],
		subjects: {
			lol_html: ["Rust", "lol-html", "lol_html, one `*` handler (Rust)"],
			html5gum: ["Rust", "html5gum", "html5gum (Rust)"],
		},
	},
];
const WIDE_TOOLS = {
	fibrin: ["Blood", "fibrin", "**aloha-html CLI**"],
	htmlq: ["Rust", "htmlq", "htmlq (Rust)"],
	pup: ["Go", "pup", "pup (Go)"],
};

function readWide(from, file) {
	const path = `bench/results/${file}`;
	const raw = from.gzipped(path);
	const { commit } = from.changed(path);
	const report = from.at(commit, "bench/RESULTS.md");
	const version = (label) => report.split("\n").find((line) => line.startsWith(`| ${label} | `))?.split("|")[2].match(/\d+\.\d+\.\d+/)?.[0] ?? "unrecorded";
	const pages = Object.keys(raw.bytes);
	const total = pages.reduce((sum, page) => sum + raw.bytes[page], 0);
	const rounds = [...Array(5).keys()].filter((i) => pages.every((page) => raw.units[`warm/${i}/${page}`]));
	const measured = version("**aloha-html**");
	const open = (suite, caveats) =>
		builder(from, {
			project: PROJECT.project,
			suite,
			category: "html-parsing",
			id: `${file.replace(/-wide\.json\.gz$/, "")}-${suite}`,
			files: [path, "bench/RESULTS.md"],
			time: raw.sessions[0].started.slice(0, 16).replace(" ", "T"),
			machine: MACHINE,
			harness: "bench/wide/run.py",
			interleaved: true,
			caveats: [
				...caveats,
				note(`aloha-html (formerly Fibrin) was measured at ${measured}, built with Blood 0.0.23, not at a later release. It is zero-copy.`),
				note("The machine was shared and its load varied between rounds. A warm value is one process's mean, garbage collection included."),
				note("Corpus throughput is the source report's figure: the corpus size over the sum of each page's median. Its range is the slowest and fastest single round."),
			],
		});
	const add = (build, subject, name, metric, value) => {
		build.metric(metric, ...METRICS[metric]);
		build.add(subject, name, metric, value);
	};
	const throughput = (build, subject, timesOf) => {
		const speed = (nsOf) => (total / pages.reduce((sum, page) => sum + nsOf(timesOf(page)), 0)) * 1000;
		const single = [...timesOf(pages[0]).keys()].map((i) => speed((times) => times[i]));
		build.metric("mb_per_s", ...METRICS.mb_per_s);
		build.add(subject, "corpus", "mb_per_s", speed(median), { min: Math.min(...single), max: Math.max(...single), n: single.length });
	};
	const finish = (build) => {
		if (build.run.metrics.peak_rss_bytes) build.run.metrics.peak_rss_bytes.display = { unit: "MiB" };
		return build.run;
	};
	const parsers = WIDE_GROUPS.map(({ suite, caveats, subjects }) => {
		const build = open(suite, caveats);
		for (const [engine, [language, runtime, label]] of Object.entries(subjects)) {
			build.subject(engine, { language, runtime, version: engine === "fibrin" ? measured : version(label) });
			for (const page of pages) {
				for (const i of rounds) add(build, engine, page, "parse_us", raw.units[`warm/${i}/${page}`][engine].timed_mean / 1000);
				const cold = raw.units[`cold/${page}`][engine];
				for (const ns of cold.wall) add(build, engine, page, "cold_us", ns / 1000);
				for (const ns of cold.parse) add(build, engine, page, "cold_parse_us", ns / 1000);
				for (const bytes of raw.units[`rss/${page}`][engine]) add(build, engine, page, "peak_rss_bytes", bytes);
			}
			for (const bytes of raw.units["rss/empty"][engine]) add(build, engine, "empty-input", "peak_rss_bytes", bytes);
			throughput(build, engine, (page) => rounds.map((i) => raw.units[`warm/${i}/${page}`][engine].timed_mean));
		}
		return finish(build);
	});
	const tools = open("wide-cli", [note("Each tool writes every a[href] of a page: process start and output are timed, and pup pretty-prints.")]);
	for (const [tool, [language, runtime, label]] of Object.entries(WIDE_TOOLS)) {
		tools.subject(tool, { language, runtime, version: tool === "fibrin" ? measured : version(label) });
		for (const page of pages) for (const ns of raw.units[`cli/${page}`][tool]) add(tools, tool, page, "cli_us", ns / 1000);
		throughput(tools, tool, (page) => raw.units[`cli/${page}`][tool]);
	}
	return [...parsers, finish(tools)];
}

const isWide = (file) => file.endsWith("-wide.json.gz");

export const importRuns = (from) =>
	from
		.list("bench/results")
		.filter((f) => isWide(f) || (f.endsWith(".json") && !f.endsWith("-wide-conformance.json")))
		.flatMap((file) => (isWide(file) ? readWide(from, file) : read(from, file)))
		.map(tagged);

main(import.meta, PROJECT, importRuns);

import { tagged } from "../format.js";
import { builder, main, note } from "./source.js";

const drawn = { suites: ["gallery"], cases: ["documenso-er", "calcom-er", "gitlab-flowchart", "gitlab-sequence"], implementations: ["eel", "mmdc", "mermaid13"] };
const ported = (cases) => ({ suites: ["blood-vs-eel"], cases, implementations: ["eel", "blood"] });

export const PROJECT = {
	project: "eel",
	title: "eel: diagrams against Mermaid, and a Blood port against eel",
	repo: "keonik/eel",
	applyTieLine: true,
	preferred: ["wall_ms", "layout_ms", "peak_rss_bytes", "build_ms", "binary_bytes", "crossings"],
	categories: {
		"diagram-rendering": {
			headlineCase: "calcom-er",
			caveat: "Same input, but eel's drawing differs from Mermaid's; tools not interleaved.",
			views: {
				speed: { metric: "wall_ms", filters: drawn },
				memory: { metric: "peak_rss_bytes", filters: drawn },
				"binary-size": { metric: "binary_bytes", filters: { suites: ["gallery"], cases: ["release"] } },
				quality: { metric: "crossings", filters: { suites: ["crossings"], cases: [] } },
			},
		},
		"compilers-build": {
			headlineCase: "build-clean",
			caveat: "Unequal programs: the Blood library draws three diagram types, eel draws them all.",
			waiting: "Builds of the same bookshop servers are expected 31 December.",
			views: {
				"build-time": { metric: "build_ms", filters: ported(["build-clean", "build-rebuild-cli", "build-rebuild-layout"]) },
				"binary-size": { metric: "binary_bytes", filters: ported(["release"]) },
				speed: { metric: "wall_ms", filters: ported(["gen-layers-1500"]) },
				memory: { metric: "peak_rss_bytes", filters: ported(["gen-layers-1500"]) },
				quality: { metric: "crossings", filters: ported(["gen-layers-100"]) },
			},
		},
	},
	machines: { laptop: "one Mac (Apple M4 Max)" },
	defaults: { metric: "wall_ms", yMetric: "peak_rss_bytes", filters: { environments: ["laptop"], suites: ["gallery"], cases: ["documenso-er", "calcom-er", "gitlab-flowchart", "gitlab-sequence"] } },
};

const MACHINE = { class: "laptop", id: "apple-m4-max", cpu: "Apple M4 Max" };
const MIB = 1048576;
const METRICS = {
	wall_ms: ["Wall time, new process", "ms", "lower", "speed"],
	cpu_ms: ["CPU time", "ms", "lower", "speed"],
	layout_ms: ["Layout time, in process", "ms", "lower", "speed"],
	peak_rss_bytes: ["Peak memory (RSS)", "B", "lower", "memory", { display: { unit: "MiB" } }],
	binary_bytes: ["Binary size", "B", "lower", "binary-size"],
	build_ms: ["Release build time", "ms", "lower", "build-time"],
	crossings: ["Edge crossings", "", "lower", "quality"],
};

const TOOLS = {
	eel: ["Rust", "eel"],
	"eel-fast": ["Rust", "eel"],
	blood: ["Blood", "blood-mermaid"],
	mmdc: ["TypeScript", "mermaid-cli"],
	mermaid13: ["TypeScript", "mermaid"],
	dot: ["C", "graphviz"],
	"dbml-renderer": ["TypeScript", "dbml-renderer"],
	"generator-mmdc": ["TypeScript", "prisma-erd-generator"],
	"generator-v13": ["TypeScript", "prisma-erd-generator"],
	"generator-mmd": ["TypeScript", "prisma-erd-generator"],
};

function suite(from, options, versions) {
	const build = builder(from, { project: PROJECT.project, category: "diagram-rendering", machine: MACHINE, ...options });
	const add = (tool, name, metric, value, summary) => {
		const [language, runtime] = TOOLS[tool];
		build.subject(tool, { language, runtime, version: versions[tool] ?? "unrecorded" });
		build.metric(metric, ...METRICS[metric]);
		build.add(tool, name, metric, value, summary);
	};
	const fail = (tool, name, text) => {
		const [language, runtime] = TOOLS[tool];
		build.subject(tool, { language, runtime, version: versions[tool] ?? "unrecorded" });
		build.fail(tool, name, text);
	};
	return { add, fail, run: build.run };
}

const manifestVersion = (from, path) => from.at(from.changed(path).commit, "Cargo.toml").match(/^version = "([^"]+)"/m)?.[1] ?? "unrecorded";

function gallery(from) {
	const path = "bench/gallery/results.json";
	const raw = from.json(path);
	const report = from.text("bench/gallery/results.md");
	const versions = {
		eel: raw.eel.replace(/^v/, ""),
		mmdc: report.match(/mmdc (\d+\.\d+\.\d+)/)?.[1],
		mermaid13: report.match(/Mermaid (\d+\.\d+\.\d+) in Node/)?.[1],
		dot: report.match(/dot (\d+\.\d+\.\d+)/)?.[1],
		"dbml-renderer": report.match(/dbml-renderer (\d+\.\d+\.\d+)/)?.[1],
	};
	const out = suite(from, {
		suite: "gallery",
		id: `gallery-${raw.eel}`,
		files: [path, "bench/gallery/results.md", "bench/gallery/release-size.json"],
		harness: "bench/gallery/measure.py",
		interleaved: false,
		caveats: [note(`The source keeps the median, fastest and slowest of ${raw.repeats} runs, not each run. Tools were not interleaved.`)],
	}, versions);
	for (const [name, tools] of Object.entries(raw.cases)) {
		for (const [named, entry] of Object.entries(tools)) {
			const tool = named === "mermaid13-node" ? "mermaid13" : named;
			if (entry.error) {
				out.fail(tool, name, entry.error);
				continue;
			}
			const [min, max] = entry.spread.map((s) => s * 1000);
			out.add(tool, name, "wall_ms", entry.seconds * 1000, { min, max, n: raw.repeats });
			out.add(tool, name, "peak_rss_bytes", entry.mb * MIB, { n: raw.repeats });
		}
	}
	const size = from.json("bench/gallery/release-size.json");
	out.add("eel", "release", "binary_bytes", size.binary_bytes);
	return out.run;
}

function crossings(from) {
	const path = "bench/gallery/crossings.json";
	const report = from.text("bench/gallery/results.md");
	const versions = { eel: from.json("bench/gallery/results.json").eel.replace(/^v/, ""), mermaid13: report.match(/Mermaid (\d+\.\d+\.\d+) in Node/)?.[1] };
	const out = suite(from, { suite: "crossings", id: "gallery-crossings", files: [path, "bench/gallery/results.md"], harness: "bench/gallery/crossings.py", interleaved: true }, versions);
	for (const [name, tools] of Object.entries(from.json(path))) for (const [tool, found] of Object.entries(tools)) out.add(tool, name, "crossings", found.crossings);
	return out.run;
}

function erCold(from) {
	const path = "bench/results-2026-12-13.json";
	const names = { erd: "eel", erdfast: "eel-fast", v13: "mermaid13", mmdc: "mmdc" };
	const repeats = { erd: 7, erdfast: 7, v13: 5, mmdc: 3 };
	const version = manifestVersion(from, path);
	const out = suite(from, {
		suite: "er-cold",
		id: "er-cold-2026-12-13",
		files: [path, "bench/bench.py"],
		harness: "bench/bench.py",
		interleaved: false,
		caveats: [note("The source keeps the median and the fastest run only, so each range runs from the fastest to the median. eel was then called erd-rs.")],
	}, { eel: version, "eel-fast": version, mermaid13: "13.0.0-beta.6", mmdc: "12.2.0" });
	for (const [key, entry] of Object.entries(from.json(path))) {
		const [schema, kind, tool] = key.split("/");
		const name = `${schema}-${kind}`;
		if (!entry) {
			out.fail(names[tool], name, "no result");
			continue;
		}
		out.add(names[tool], name, "wall_ms", entry.ms, { min: entry.min_ms, max: entry.ms, n: repeats[tool] });
		out.add(names[tool], name, "peak_rss_bytes", entry.mb * MIB, { n: repeats[tool] });
	}
	return out.run;
}

function layout(from) {
	const path = "bench/layered-vs-mermaid.json";
	const version = manifestVersion(from, path);
	const out = suite(from, { suite: "layout", id: "layered-vs-mermaid", files: [path, "bench/layered_vs_mermaid.mjs"], harness: "bench/layered_vs_mermaid.mjs", interleaved: true }, { eel: version, mermaid13: "13" });
	for (const row of from.json(path)) {
		const name = `${row.shape}-${row.n}`;
		out.add("eel", name, "layout_ms", row.ours_ms);
		out.add("eel", name, "crossings", row.ours.crossings);
		out.add("mermaid13", name, "layout_ms", row.mermaid_layout_ms);
		out.add("mermaid13", name, "crossings", row.mermaid.crossings);
	}
	return out.run;
}

function generators(from) {
	const path = "bench/announce_v070/results.json";
	const out = suite(from, { suite: "schema-generators", id: "announce-v070", files: [path, "bench/announce-v070.md"], harness: "bench/announce_v070/measure.py", interleaved: true }, {
		eel: "0.7.0",
		"generator-mmdc": "3.4.0",
		"generator-v13": "3.4.0",
		"generator-mmd": "3.4.0",
		"dbml-renderer": "1.0.31",
	});
	for (const [key, runs] of Object.entries(from.json(path))) {
		const [name, named] = key.split("/");
		const tool = named === "dbml" ? "dbml-renderer" : named;
		for (const entry of runs) {
			if (!entry.ok) {
				out.fail(tool, name, "no diagram");
				break;
			}
			out.add(tool, name, "wall_ms", entry.seconds * 1000);
			out.add(tool, name, "peak_rss_bytes", entry.mb * MIB);
		}
	}
	return out.run;
}

function bloodVsEel(from) {
	const directory = "bench/blood-vs-eel";
	const report = from.text(`${directory}/README.md`);
	const eel = report.match(/eel (\d+\.\d+\.\d+) at/)?.[1];
	const versions = { eel, "eel-fast": eel, blood: report.match(/\| Compiler \| Blood (\d+\.\d+\.\d+)/)?.[1] };
	const out = suite(from, {
		suite: "blood-vs-eel",
		category: "compilers-build",
		id: "blood-vs-eel",
		files: [`${directory}/results/run.json`, `${directory}/results/compile.json`, `${directory}/results/sizes.json`, `${directory}/results/score.json`, `${directory}/README.md`],
		harness: `${directory}/run.py`,
		interleaved: true,
		caveats: [
			{ kind: "unequal", text: "The only Blood-against-Rust run pits Blood's three-diagram, SVG-only library against all of eel." },
			note("The blood version is the compiler's. The package was at anomalyco/blood 89b026e."),
		],
	}, versions);
	for (const [name, sides] of Object.entries(from.json(`${directory}/results/run.json`))) {
		for (const [tool, { runs }] of Object.entries(sides)) {
			const failed = runs.find((r) => r.code !== 0);
			if (failed) {
				out.fail(tool, name, `exit code ${failed.code}`);
				continue;
			}
			for (const r of runs) {
				out.add(tool, name, "wall_ms", r.ms);
				out.add(tool, name, "cpu_ms", r.cpu_ms);
				out.add(tool, name, "peak_rss_bytes", r.rss_mb * MIB);
			}
		}
	}
	for (const [key, runs] of Object.entries(from.json(`${directory}/results/compile.json`))) {
		const [tool, name] = key.split("/");
		for (const r of runs) out.add(tool, `build-${name}`, "build_ms", r.s * 1000);
	}
	const sizes = from.json(`${directory}/results/sizes.json`);
	for (const tool of ["blood", "eel"]) out.add(tool, "release", "binary_bytes", sizes[tool].stripped);
	for (const [name, sides] of Object.entries(from.json(`${directory}/results/score.json`))) {
		for (const [tool, found] of Object.entries(sides)) if (found.crossings !== undefined) out.add(tool, name, "crossings", found.crossings);
	}
	return out.run;
}

export const importRuns = (from) => [gallery(from), crossings(from), erCold(from), layout(from), generators(from), bloodVsEel(from)].map(tagged);

main(import.meta, PROJECT, importRuns);

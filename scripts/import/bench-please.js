import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { FORMAT, tagged, writeProject } from "../format.js";

export const REPO = "keonik/bench-please";
const LANGUAGES = { bun: "TypeScript", deno: "TypeScript", node: "TypeScript", tsn: "TypeScript", scriptc: "TypeScript", perry: "TypeScript", go: "Go", rust: "Rust", csharp: "C#", java: "Java", blood: "Blood" };
export const DIRECTORIES = ["results", "results/recovered"];
export const NAME = /^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})-(?:(postgres|sqlite)-)?(tries-)?(arm64|x86_64)\.tsv$/;

const git = (root, ...args) => {
	try {
		return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
	} catch {
		return "";
	}
};

export function versionsAt(root, commit) {
	const read = (path) => (commit ? git(root, "show", `${commit}:${path}`) : existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : "");
	const find = (file, pattern) => read(`docker/${file}.Dockerfile`).match(pattern)?.[1];
	const perry = find("perry", /PERRY_COMMIT=([0-9a-f]{7})/);
	const found = {
		bun: find("bun", /oven\/bun:([\w.]+?)(?:-slim)?(?:@|\s|$)/m),
		deno: find("deno", /denoland\/deno:([\d.]+)/),
		node: find("node", /(?:FROM |NODE_IMAGE=)node:([\d.]+)/),
		tsn: find("tsn", /TSN_VERSION=v?([\d.]+)/),
		scriptc: find("scriptc", /SCRIPTC_VERSION=v?([\d.]+)/),
		perry: perry && `main ${perry}`,
		go: find("go", /FROM golang:([\d.]+)/),
		rust: find("rust", /FROM rust:([\d.]+)/),
		dotnet: find("csharp", /dotnet\/sdk:([\d.]+)/),
		java: find("java", /eclipse-temurin:([\d.]+)-jdk/),
		graalvm: find("java-native", /GRAALVM_VERSION=([\d.]+)/),
		blood: find("blood", /BLOOD_VERSION=([\d.]+)/),
	};
	return Object.fromEntries(Object.entries(found).filter(([, v]) => v));
}

function describe(root, path, built) {
	const added = git(root, "log", "--diff-filter=A", "--format=%h", "--abbrev=7", "--", path).trim().split("\n").pop();
	const commit = built?.slice(0, 7) || added || git(root, "rev-parse", "--short=7", "HEAD").trim();
	return { commit, versions: versionsAt(root, built || added) };
}

function runtimeOf(base) {
	if (base.startsWith("java-native")) return "graalvm";
	const family = base.split("-")[0];
	return family === "csharp" ? "dotnet" : family;
}

export function identify(version) {
	const unprefixed = version.replace(/^sqlite-/, "");
	const prefix = unprefixed.match(/^(agent|control|trend)-(?:sqlite-)?/);
	const stripped = prefix ? unprefixed.slice(prefix[0].length) : unprefixed;
	const impl = prefix ? `${prefix[1]}-${stripped}` : stripped;
	const family = stripped.split(/[-.]/)[0];
	const kind = prefix ? { agent: "spec-build", control: "control", trend: "trend" }[prefix[1]] : "benchmark";
	return { impl, info: { language: LANGUAGES[family] ?? family, runtime: runtimeOf(stripped.split(".")[0]), kind } };
}

const EARLIER_LABELS = [{ before: "2027-01-02", database: "sqlite", impl: "blood", label: "Blood: pkg/http + sql.sqlite (bsqlite)" }];

export function labels(root) {
	const out = {};
	for (const [, database, name, label] of readFileSync(join(root, "versions.sh"), "utf8").split("POSTGRES_TRIES=")[0].matchAll(/^\t"((?:sqlite-)?)([a-z0-9-]+)\|[a-z0-9-]+\|[^|]*\|[^|]*\|([^"]+)"$/gm)) {
		(out[name] ??= {})[database ? "sqlite" : "postgres"] = label;
	}
	return out;
}

const BUILT = {
	bun: /^bun ([\d.]+)/,
	deno: /^deno ([\d.]+)/,
	node: /^node ([\d.]+)/,
	tsn: /^tsn v?([\d.]+)/,
	scriptc: /^(?:scriptc )+v?([\d.]+)/,
	go: /^go version go([\d.]+)/,
	rust: /^rustc ([\d.]+)/,
	dotnet: /^sdk ([\d.]+)/,
	java: /^(?:openjdk|java) ([\d.]+)/,
	graalvm: /^native-image ([\d.]+)/,
	blood: /^blood v?([\d.]+)/,
};

function recorded(root, id) {
	const path = join(root, `results/${id}.json`);
	return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;
}

function builtVersions(meta) {
	const out = {};
	for (const [image, { versions = [] }] of Object.entries(meta?.images ?? {})) {
		const { impl, info } = identify(image);
		const found = versions.map((line) => line.match(BUILT[info.runtime] ?? /(?!)/)?.[1]).find(Boolean);
		if (found) out[impl] = { runtime: info.runtime, version: found };
	}
	return out;
}

function fromMetadata(meta, built, mined) {
	const versions = { ...mined?.versions };
	for (const [impl, { runtime, version }] of Object.entries(built).reverse()) if (!impl.startsWith("control-") && !impl.startsWith("trend-") && !impl.includes(".")) versions[runtime] = version;
	const builds = Object.fromEntries(Object.entries(built).filter(([, b]) => versions[b.runtime] !== b.version).map(([impl, b]) => [impl, b.version]));
	const stopped = meta.status && meta.status !== "complete";
	const server = meta.hosts?.app?.server_type;
	return {
		commit: meta.commit?.slice(0, 7) ?? mined?.commit,
		versions,
		builds,
		harness: meta.harness,
		environmentId: meta.environment,
		...(meta.hosts ? { environment: server ? "server" : "laptop" } : {}),
		...(meta.dirty ? { dirty: true } : {}),
		...(stopped ? { superseded: true, note: `The run stopped early (status ${meta.status}).` } : {}),
		reconstructed: false,
	};
}

export const FAILURES = ["oom_kills", "limit_hits", "exited"];

const DEARER_ON_2_JANUARY = "the frozen controls cost 15% to 86% more CPU on 2 January 2027 than on 26 December 2026, cause unknown";

export const PROJECT = {
	project: "bench-please",
	title: "bench-please: one bookshop API per language",
	repo: REPO,
	drift: { "2027-01-02-1836-postgres-x86_64": DEARER_ON_2_JANUARY, "2027-01-02-1901-sqlite-x86_64": DEARER_ON_2_JANUARY },
	preferred: ["app_cpu_us", "warm_rss_bytes", "binary_bytes", "ok_share"],
	categories: {
		"web-apis": {
			caveat: "One CPU core per service: not a multi-core test. A row marked \"seccomp off\" runs with a looser container security setting than every other row, so it is not like for like.",
			views: {
				speed: {},
				memory: { metric: "warm_rss_bytes" },
				"binary-size": { metric: "binary_bytes" },
				"build-time": { metric: "build_seconds" },
				quality: { metric: "ok_share" },
			},
			caveats: { "build-time": "One clean build of each version, not repeated: a small gap can be the build machine." },
		},
	},
};

const METRICS = {
	app_cpu_us: ["Service CPU per request", "µs", "lower"],
	db_cpu_us: ["Database CPU per request", "µs", "lower"],
	load_cpu_us: ["Load generator CPU per request", "µs", "lower"],
	load1: ["One-minute load average of the service host", "", "lower"],
	rps: ["Requests per second", "req/s", "higher"],
	p50_ms: ["Median latency", "ms", "lower"],
	p99_ms: ["99th percentile latency", "ms", "lower"],
	ok_share: ["Share of 200 responses", "", "higher"],
	build_seconds: ["Clean image build time", "s", "lower"],
};

const kindOf = (id) => {
	if (id === "ok_share") return "quality";
	if (id === "binary_bytes" || id === "image_bytes" || id === "install_bytes") return "binary-size";
	if (id === "build_seconds") return "build-time";
	return id.endsWith("_bytes") ? "memory" : "speed";
};

const describeMetric = (id) => {
	const [label, unit, better] = METRICS[id] ?? [id, id.endsWith("_bytes") ? "B" : "", "lower"];
	return { label, unit, better, ...(id === "load1" ? { hidden: true } : { kind: kindOf(id) }) };
};

const TIE = { server: 0.04, laptop: 0.1 };

function collector() {
	const results = new Map();
	return {
		add(subject, as, name, metric, turn, value, extra = {}) {
			const key = `${subject}\t${name}\t${metric}`;
			if (!results.has(key)) results.set(key, { subject, ...(as === subject ? {} : { as }), case: name, metric, rounds: [], values: [] });
			const result = results.get(key);
			result.rounds.push(turn);
			result.values.push(value);
			for (const [field, item] of Object.entries(extra)) (result[field] ??= []).push(item);
		},
		list: () => [...results.values()],
	};
}

function failureCollector() {
	const failures = new Map();
	return {
		add(subject, as, name, reason, turn, count) {
			const key = `${subject}\t${name}\t${reason}`;
			if (!failures.has(key)) failures.set(key, { subject, ...(as === subject ? {} : { as }), case: name, reason, rounds: [], counts: [] });
			failures.get(key).rounds.push(turn);
			failures.get(key).counts.push(count);
		},
		list: () => [...failures.values()],
	};
}

function readBench(lines) {
	const results = collector();
	const failures = failureCollector();
	for (const line of lines) {
		const [turn, version, route, named, value] = line.split("\t");
		const subject = identify(version).impl;
		if (FAILURES.includes(named)) failures.add(subject, version, route, named, Number(turn), Number(value));
		else results.add(subject, version, route, named === "rss_bytes" && route !== "idle" ? "warm_rss_bytes" : named, Number(turn), Number(value));
	}
	return { results: results.list(), failures: failures.list() };
}

function readTries(lines) {
	const results = collector();
	const failures = failureCollector();
	for (const line of lines) {
		const [version, name, path, pair, side, value] = line.split("\t");
		const [route, sampled] = path.split("/");
		const base = identify(version).impl;
		const subject = `${base}.${name}`;
		if (FAILURES.includes(sampled)) {
			const tried = side === "try";
			failures.add(tried ? subject : base, version, route, sampled, Number(pair), Number(value.split(" ")[0]));
			continue;
		}
		const memory = route === "memory";
		const counts = value.split(" ").map(Number);
		results.add(subject, `${version}.${name}`, memory ? "idle" : route, sampled ?? (memory ? "rss_bytes" : "app_cpu_us"), Number(pair), counts[0] / counts[1], { sides: side, counts });
	}
	return { results: results.list(), failures: failures.list() };
}

export function sourceFiles(root) {
	return DIRECTORIES.flatMap((d) => (existsSync(join(root, d)) ? readdirSync(join(root, d)).map((name) => ({ name, path: `${d}/${name}` })) : []))
		.filter((f) => f.name.endsWith(".tsv"))
		.sort((a, b) => a.name.localeCompare(b.name));
}

export function importRuns(root) {
	const manifest = join(root, "results/runs.json");
	const known = existsSync(manifest) ? JSON.parse(readFileSync(manifest, "utf8")) : {};
	const names = labels(root);
	let added = false;
	const runs = sourceFiles(root).map((file) => {
		const match = file.name.match(NAME);
		if (!match) throw new Error(`${file.path}: expected a name like 2026-12-18-1214-postgres-x86_64.tsv`);
		const [, date, hour, minute, database = "postgres", tries, arch] = match;
		const id = file.name.replace(/\.tsv$/, "");
		const meta = recorded(root, id);
		const built = builtVersions(meta);
		const planned = Object.keys(meta?.images ?? {});
		const complete = Boolean(meta?.commit && planned.length && planned.every((image) => built[identify(image).impl]));
		if (!known[id] && !complete) {
			known[id] = describe(root, file.path, meta?.commit);
			added = true;
		}
		const [header, ...lines] = readFileSync(join(root, file.path), "utf8").trim().split("\n");
		const { results, failures } = header.startsWith("round\t") ? readBench(lines) : readTries(lines);
		const described = {
			environment: arch === "x86_64" ? "server" : "laptop",
			interleaved: true,
			...(meta ? {} : { reconstructed: true }),
			...known[id],
			...(meta ? fromMetadata(meta, built, known[id]) : {}),
		};
		const { environment, environmentId, commit, versions, builds, harness, ...flags } = described;
		const subjects = {};
		for (const { subject } of [...results, ...failures]) {
			const [base] = subject.split(".");
			for (const one of [base, subject]) {
				const { info } = identify(base);
				const earlier = EARLIER_LABELS.find((l) => l.impl === base && l.database === database && date < l.before);
				const label = earlier?.label ?? names[base]?.[database] ?? (info.kind === "spec-build" ? `Agent-written ${base.slice(6)} build${base === "agent-bun" ? " (experimental)" : ""} (dropped from PR 11)` : base);
				const version = builds?.[base] ?? versions?.[info.runtime];
				subjects[one] ??= { ...info, ...(version ? { version } : {}), label: one === base ? label : `${label} + ${one.slice(base.length + 1)}` };
			}
		}
		const controls = Object.keys(subjects).filter((s) => subjects[s].kind === "control");
		return tagged({
			format: FORMAT,
			id,
			project: PROJECT.project,
			suite: database,
			category: "web-apis",
			design: tries ? "tries" : "compare",
			time: `${date}T${hour}:${minute}`,
			commit,
			source: { repo: REPO, files: [file.path, ...(meta ? [`results/${id}.json`] : [])] },
			machine: { class: environment, ...(environmentId ? { id: environmentId } : {}), ...(meta?.hosts?.app ? { cpu: meta.hosts.app.cpu, type: meta.hosts.app.server_type } : {}) },
			...(harness === undefined ? {} : { harness }),
			...flags,
			caveats: [{ kind: "tie", relative: TIE[environment] }, ...(controls.length ? [{ kind: "control", subjects: controls }] : [])],
			...(versions ? { toolchain: versions } : {}),
			...(builds && Object.keys(builds).length ? { builds } : {}),
			subjects,
			metrics: Object.fromEntries([...new Set(results.map((r) => r.metric))].map((m) => [m, describeMetric(m)])),
			results,
			failures,
			...(meta ? { record: meta } : {}),
		});
	});
	return { runs, known: added ? Object.fromEntries(Object.entries(known).sort()) : null };
}

export function annotations(root) {
	return JSON.parse(readFileSync(join(root, "results/annotations.json"), "utf8"));
}

export function write(root, imported = importRuns(root)) {
	if (imported.known) writeFileSync(join(root, "results/runs.json"), `${JSON.stringify(imported.known, null, "\t")}\n`);
	writeProject(root, { ...PROJECT, annotations: annotations(root) }, imported.runs);
}

if (import.meta.main) write(resolve(import.meta.dirname, "../.."));

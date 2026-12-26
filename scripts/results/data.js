import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const REPO = "keonik/bench-please";
const LANGUAGES = { bun: "TypeScript", deno: "TypeScript", node: "TypeScript", tsn: "TypeScript", scriptc: "TypeScript", perry: "TypeScript", go: "Go", rust: "Rust", csharp: "C#", java: "Java", blood: "Blood" };
const DIRECTORIES = ["results", "results/recovered"];
const NAME = /^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})-(?:(postgres|sqlite)-)?(tries-)?(arm64|x86_64)\.tsv$/;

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
		node: find("node", /FROM node:([\d.]+)/),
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

function identify(version) {
	const unprefixed = version.replace(/^sqlite-/, "");
	const prefix = unprefixed.match(/^(agent|control)-(?:sqlite-)?/);
	const stripped = prefix ? unprefixed.slice(prefix[0].length) : unprefixed;
	const impl = prefix ? `${prefix[1]}-${stripped}` : stripped;
	const family = stripped.split(/[-.]/)[0];
	const kind = prefix ? { agent: "spec-build", control: "control" }[prefix[1]] : "benchmark";
	return { impl, info: { language: LANGUAGES[family] ?? family, runtime: runtimeOf(stripped.split(".")[0]), kind } };
}

function labels(root) {
	const out = {};
	for (const [, database, name, label] of readFileSync(join(root, "versions.sh"), "utf8").split("POSTGRES_TRIES=")[0].matchAll(/^\t"((?:sqlite-)?)([a-z0-9-]+)\|[a-z0-9-]+\|[^|]*\|[^|]*\|([^"]+)"$/gm)) {
		(out[name] ??= {})[database ? "sqlite" : "postgres"] = label;
	}
	return out;
}

const round = (x) => Number(x.toPrecision(6));
const FAILURES = ["oom_kills", "limit_hits", "exited"];
const ordered = (turns) => turns.sort((a, b) => a[0] - b[0]).map((t) => t[1]);

function readBench(lines) {
	const series = new Map();
	const failures = [];
	for (const line of lines) {
		const [turn, version, route, named, value] = line.split("\t");
		if (named === "load1") continue;
		if (FAILURES.includes(named)) {
			failures.push({ version, route, reason: named, round: Number(turn) });
			continue;
		}
		const metric = named === "rss_bytes" && route !== "idle" ? "warm_rss_bytes" : named;
		const key = `${version}\t${route}\t${metric}`;
		if (!series.has(key)) series.set(key, []);
		series.get(key).push([Number(turn), round(Number(value))]);
	}
	const rows = [...series].map(([key, turns]) => {
		const [version, route, metric] = key.split("\t");
		return { version, route, metric, values: ordered(turns) };
	});
	return { rows, failures };
}

function readTries(lines) {
	const series = new Map();
	const failures = [];
	for (const line of lines) {
		const [base, name, path, pair, side, value] = line.split("\t");
		const [route, sampled] = path.split("/");
		if (FAILURES.includes(sampled)) {
			failures.push({ version: base, name: side === "try" ? name : undefined, route, reason: sampled, round: Number(pair) });
			continue;
		}
		const memory = route === "memory";
		const metric = sampled ?? (memory ? "rss_bytes" : "app_cpu_us");
		const [used, requests] = value.split(" ").map(Number);
		const key = `${base}\t${name}\t${memory ? "idle" : route}\t${metric}`;
		if (!series.has(key)) series.set(key, { base: new Map(), try: new Map() });
		series.get(key)[side].set(Number(pair), round(used / requests));
	}
	const rows = [...series].flatMap(([key, sides]) => {
		const [version, name, route, metric] = key.split("\t");
		const pairs = [...sides.try].filter(([pair]) => sides.base.has(pair));
		return pairs.length ? [{ version, name, route, metric, values: ordered(pairs), base: ordered(pairs.map(([pair]) => [pair, sides.base.get(pair)])) }] : [];
	});
	return { rows, failures };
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
	for (const [impl, { runtime, version }] of Object.entries(built).reverse()) if (!impl.startsWith("control-") && !impl.includes(".")) versions[runtime] = version;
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

export function collect(root, { record = true } = {}) {
	const manifest = join(root, "results/runs.json");
	const known = existsSync(manifest) ? JSON.parse(readFileSync(manifest, "utf8")) : {};
	const annotations = JSON.parse(readFileSync(join(root, "results/annotations.json"), "utf8"));
	const names = labels(root);
	const files = DIRECTORIES.flatMap((d) => (existsSync(join(root, d)) ? readdirSync(join(root, d)).map((f) => ({ name: f, path: `${d}/${f}` })) : []))
		.filter((f) => f.name.endsWith(".tsv"))
		.sort((a, b) => a.name.localeCompare(b.name));
	const runs = [];
	const series = [];
	const failures = [];
	const implementations = {};
	let added = false;
	for (const file of files) {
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
		const { rows, failures: broke } = header.startsWith("round\t") ? readBench(lines) : readTries(lines);
		const rounds = Math.max(0, ...rows.filter((r) => r.metric === "app_cpu_us").map((r) => r.values.length));
		const index = runs.push({
			id,
			file: file.path,
			time: `${date}T${hour}:${minute}`,
			environment: arch === "x86_64" ? "server" : "laptop",
			database,
			kind: tries ? "tries" : "compare",
			rounds,
			interleaved: true,
			...(meta ? {} : { reconstructed: true }),
			...known[id],
			...(meta ? fromMetadata(meta, built, known[id]) : {}),
		}) - 1;
		for (const row of rows) {
			const { impl, info } = identify(row.version);
			const label = names[impl]?.[database] ?? (info.kind === "spec-build" ? `Agent-written ${impl.slice(6)} build (dropped from PR 11)` : impl);
			implementations[impl] ??= { ...info, labels: {} };
			implementations[impl].labels[database] = label;
			const point = [index, row.name ? `${impl}.${row.name}` : impl, row.route, row.metric, row.values];
			if (row.base) point.push(row.base);
			series.push(point);
		}
		for (const { version, name, route, reason, round: turn } of broke) {
			const { impl, info } = identify(version);
			implementations[impl] ??= { ...info, labels: {} };
			implementations[impl].labels[database] ??= names[impl]?.[database] ?? impl;
			const id = name ? `${impl}.${name}` : impl;
			const known = failures.find((f) => f.run === index && f.impl === id && f.route === route && f.reason === reason);
			if (known) known.rounds.push(turn);
			else failures.push({ run: index, impl: id, route, reason, rounds: [turn] });
		}
	}
	if (added && record) writeFileSync(manifest, `${JSON.stringify(Object.fromEntries(Object.entries(known).sort()), null, "\t")}\n`);
	return { repo: REPO, runs, implementations, annotations, series, failures };
}

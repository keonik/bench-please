import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { FORMAT, writeProject } from "../format.js";

export function source(directory, repo) {
	const git = (...args) => execFileSync("git", args, { cwd: directory, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
	const changed = (path) => {
		const [commit, time] = git("log", "-1", "--format=%h %cI", "--abbrev=7", "--", path).split(" ");
		if (!commit) throw new Error(`${path} is not committed in ${directory}: commit it first, so the run can name its source`);
		if (git("status", "--porcelain", "--", path)) throw new Error(`${path} has uncommitted changes in ${directory}`);
		return { commit, time: time.slice(0, 16) };
	};
	return {
		repo,
		changed,
		has: (path) => existsSync(join(directory, path)),
		list: (path) => (existsSync(join(directory, path)) ? readdirSync(join(directory, path)).sort() : []),
		text: (path) => readFileSync(join(directory, path), "utf8"),
		json: (path) => JSON.parse(readFileSync(join(directory, path), "utf8")),
		gzipped: (path) => JSON.parse(gunzipSync(readFileSync(join(directory, path)))),
		at(commit, path) {
			try {
				return git("show", `${commit}:${path}`);
			} catch {
				return "";
			}
		},
	};
}

export function builder(from, { project, suite, category, id, files, time, machine, harness, interleaved, caveats = [] }) {
	const { commit, time: committed } = from.changed(files[0]);
	const run = { format: FORMAT, id, project, suite, category, design: "compare", time: time ?? committed, commit, source: { repo: from.repo, commit, files }, machine, harness, interleaved, caveats, subjects: {}, metrics: {}, results: [], failures: [] };
	const results = new Map();
	return {
		run,
		subject(name, described) {
			run.subjects[name] ??= { kind: "benchmark", ...described, label: described.label ?? name };
		},
		metric(name, label, unit, better, kind, extra = {}) {
			run.metrics[name] ??= { label, unit, better, kind, ...extra };
		},
		add(subject, name, metric, value, summary) {
			const key = `${subject}\t${name}\t${metric}`;
			if (!results.has(key)) {
				const result = { subject, case: name, metric, rounds: [], values: [], ...(summary ? { summary } : {}) };
				results.set(key, result);
				run.results.push(result);
			}
			const result = results.get(key);
			result.rounds.push(result.values.length + 1);
			result.values.push(value);
		},
		fail(subject, name, text) {
			run.failures.push({ subject, case: name, reason: "failed", rounds: [1], text });
		},
	};
}

export const note = (text) => ({ kind: "note", text });

export function median(values) {
	const sorted = [...values].sort((a, b) => a - b);
	return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2;
}

export function main(meta, info, importRuns) {
	if (!meta.main) return;
	const [directory] = process.argv.slice(2);
	if (!directory) {
		console.error(`usage: bun ${process.argv[1]} <clone of ${info.repo}>`);
		process.exit(2);
	}
	const runs = importRuns(source(resolve(directory), info.repo));
	writeProject(resolve(import.meta.dirname, "../.."), info, runs);
	console.log(`wrote ${runs.length} runs to runs/${info.project}`);
}

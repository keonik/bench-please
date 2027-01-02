import { resolve } from "node:path";
import { CATEGORIES, METRIC_KINDS, readProjects } from "../format.js";
import { annotations, importRuns, PROJECT, write } from "../import/bench-please.js";

export const REPO = PROJECT.repo;

const round = (x) => Number(x.toPrecision(6));
const unique = (xs) => [...new Set(xs)];
const MARK = "(experimental)";
const BUILT_WITHOUT_AOT = ["bytecode", "jit"];

function experimentalIn(runs) {
	const subjects = runs.flatMap((run) => Object.entries(run.subjects));
	return unique(subjects.filter(([id, s]) => s.label?.includes(MARK) && !BUILT_WITHOUT_AOT.includes(id.split(".")[1])).map(([id]) => id)).sort();
}
const seccompOffIn = (runs) => unique(runs.flatMap((run) => Object.entries(run.subjects)).filter(([, s]) => s.label?.includes("seccomp off")).map(([id]) => id)).sort();

const DISPLAY = { B: { unit: "MB" } };

const viewMetric = ({ label, unit, better, display }) => ({ label, unit: (display ?? DISPLAY[unit])?.unit ?? unit, better, ...(unit === "B" ? { memory: true } : {}) });

const ordered = (rounds, values) => rounds.map((r, i) => [r, values[i]]).sort((a, b) => a[0] - b[0]).map(([, v]) => round(v));

function points(run, index, result) {
	if (run.metrics[result.metric].hidden) return [];
	const head = [index, result.subject, result.case, result.metric];
	if (!result.sides) {
		const summary = result.summary;
		return [summary ? [...head, ordered(result.rounds, result.values), null, summary] : [...head, ordered(result.rounds, result.values)]];
	}
	const side = (name) => new Map(result.rounds.flatMap((r, i) => (result.sides[i] === name ? [[r, result.values[i]]] : [])));
	const [base, tried] = [side("base"), side("try")];
	const pairs = [...tried.keys()].filter((pair) => base.has(pair));
	if (!pairs.length) return [];
	return [[...head, ordered(pairs, pairs.map((p) => tried.get(p))), ordered(pairs, pairs.map((p) => base.get(p)))]];
}

export function dataset(info, runs) {
	const implementations = {};
	const series = [];
	const failures = [];
	const metrics = {};
	const rows = [...runs].sort((a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id)).map((run, index) => {
		for (const [subject, { language, runtime, kind, label }] of Object.entries(run.subjects)) {
			if (subject.includes(".")) continue;
			implementations[subject] ??= { language, runtime, kind, labels: {} };
			implementations[subject].labels[run.suite] = info.names?.[subject] ?? label ?? subject;
		}
		for (const [id, metric] of Object.entries(run.metrics)) if (!metric.hidden) metrics[id] ??= viewMetric(metric);
		for (const result of run.results) series.push(...points(run, index, result));
		for (const { subject, case: name, reason, rounds, text } of run.failures ?? []) failures.push({ run: index, impl: subject, route: name, reason, rounds, ...(text ? { text } : {}) });
		const tie = run.caveats.find((c) => c.kind === "tie");
		const builds = info.applyTieLine
			? Object.fromEntries(Object.entries(run.subjects).flatMap(([id, s]) => (s.version ? [[id, s.version]] : [])))
			: run.builds ?? {};
		const notes = [...(info.note ? [info.note] : []), ...run.caveats.filter((c) => c.kind === "note" || c.kind === "unequal").map((c) => c.text)];
		const unequal = run.caveats.filter((c) => c.kind === "unequal").map(({ text, metrics }) => ({ text, ...(metrics ? { metrics } : {}) }));
		return {
			id: run.id,
			file: run.source.files[0],
			time: run.time,
			environment: run.machine.class,
			database: run.suite,
			kind: run.design,
			category: run.category,
			tags: run.tags,
			...(unequal.length ? { unequal } : {}),
			...(tie ? { tieLine: tie.relative } : {}),
			rounds: Math.max(0, ...run.results.map((r) => (r.sides ? r.rounds.length / 2 : r.rounds.length))),
			interleaved: run.interleaved,
			...(run.reconstructed === undefined ? {} : { reconstructed: run.reconstructed }),
			commit: run.commit,
			versions: run.toolchain ?? {},
			builds,
			...(run.harness === undefined ? {} : { harness: run.harness }),
			...(run.machine.id ? { environmentId: run.machine.id } : {}),
			...(run.dirty ? { dirty: true } : {}),
			...(run.superseded ? { superseded: true } : {}),
			...(run.record?.skipped?.length ? { partial: true } : {}),
			...(run.note ? { note: run.note } : {}),
			...(info.applyTieLine ? { repo: run.source.repo === info.formerRepo ? info.repo : run.source.repo, ...(tie ? { tie: tie.relative } : {}), notes } : {}),
		};
	});
	const suites = unique(rows.map((r) => r.database));
	const experimental = experimentalIn(runs);
	const seccompOff = seccompOffIn(runs);
	const cases = info.cases ?? unique(series.map((s) => s[2]).filter((name) => name !== "idle"));
	return {
		project: info.project,
		title: info.title,
		repo: info.repo,
		...(experimental.length ? { experimental } : {}),
		...(seccompOff.length ? { seccompOff } : {}),
		...(info.drift ? { drift: info.drift } : {}),
		...(info.names ? { names: info.names } : {}),
		runs: rows,
		implementations,
		annotations: info.annotations ?? [],
		series,
		failures,
		kinds: Object.fromEntries(runs.flatMap((run) => Object.entries(run.metrics).filter(([, m]) => !m.hidden).map(([id, m]) => [id, m.kind]))),
		preferred: info.preferred ?? [],
		categoryViews: info.categories ?? {},
		...(info.applyTieLine ? { metrics, suites, cases, defaults: info.defaults, machines: info.machines } : {}),
	};
}

export function collect(root, { record = true } = {}) {
	const at = resolve(root);
	const imported = importRuns(at);
	if (record) write(at, imported);
	const own = dataset({ ...PROJECT, annotations: annotations(at) }, imported.runs);
	const others = readProjects(at).filter(({ info }) => info.project !== PROJECT.project);
	return { ...own, categories: CATEGORIES, metricKinds: METRIC_KINDS, projects: Object.fromEntries(others.map(({ info, runs }) => [info.project, dataset(info, runs)])) };
}

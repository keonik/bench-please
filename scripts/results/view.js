globalThis.BenchView = (() => {
	const CHARTS = ["trend", "latest", "ratio", "distribution", "scatter"];
	const ENVIRONMENTS = ["server", "laptop"];
	const DATABASES = ["postgres", "sqlite"];
	const ROUTES = ["health", "book", "list", "write"];
	const KINDS = ["benchmark", "experiment", "spec-build", "control", "trend"];
	const BANDS = ["minmax", "iqr"];
	const STATISTICS = ["median", "cv"];
	const METRICS = {
		app_cpu_us: { label: "Service CPU per request", unit: "µs", better: "lower" },
		db_cpu_us: { label: "Database CPU per request", unit: "µs", better: "lower" },
		load_cpu_us: { label: "Load generator CPU per request", unit: "µs", better: "lower" },
		rps: { label: "Requests per second", unit: "req/s", better: "higher" },
		p50_ms: { label: "Median latency", unit: "ms", better: "lower" },
		p99_ms: { label: "99th percentile latency", unit: "ms", better: "lower" },
		ok_share: { label: "Share of 200 responses", unit: "", better: "higher" },
		rss_bytes: { label: "Idle memory before warm-up (RSS)", unit: "MB", better: "lower", idle: true, memory: true },
		warm_rss_bytes: { label: "Memory after load (RSS)", unit: "MB", better: "lower", memory: true },
		warm_idle_rss_bytes: { label: "Idle memory after warm-up (RSS)", unit: "MB", better: "lower", idle: true, memory: true },
		load_rss_bytes: { label: "Memory under load, steady (RSS)", unit: "MB", better: "lower", memory: true },
		peak_rss_bytes: { label: "Memory under load, peak (RSS)", unit: "MB", better: "lower", memory: true },
		load_anon_bytes: { label: "Anonymous memory under load (cgroup)", unit: "MB", better: "lower", memory: true },
		load_mem_bytes: { label: "Container memory under load, steady (cgroup)", unit: "MB", better: "lower", memory: true },
		peak_mem_bytes: { label: "Container memory under load, peak (cgroup)", unit: "MB", better: "lower", memory: true },
		cgroup_peak_bytes: { label: "Container memory high-water mark, whole run (cgroup)", unit: "MB", better: "lower", idle: true, memory: true },
		binary_bytes: { label: "Binary size", unit: "MB", better: "lower", idle: true },
		image_bytes: { label: "Image size", unit: "MB", better: "lower", idle: true, optional: true },
		install_bytes: { label: "Install size", unit: "MB", better: "lower", idle: true, optional: true },
		build_seconds: { label: "Clean image build time", unit: "s", better: "lower", idle: true, optional: true },
	};

	const BUILD_FIGURES = ["binary_bytes", "image_bytes", "install_bytes", "build_seconds"];

	const BENCH_PLEASE = "bench-please";

	const DEFAULTS = {
		project: BENCH_PLEASE,
		title: "Benchmark results",
		answer: "",
		chart: "latest",
		metric: "app_cpu_us",
		yMetric: "load_rss_bytes",
		statistic: "median",
		baseline: null,
		filters: {
			environments: ["server"],
			splitEnvironments: false,
			suites: ["postgres"],
			cases: ["book"],
			implementations: [],
			languages: [],
			versions: [],
			runs: [],
			kinds: ["benchmark"],
			categories: [],
			from: null,
			to: null,
		},
		noise: { minRounds: 1, maxCv: null, sameSession: false, band: "minmax" },
		highlight: [],
		annotations: [],
		marks: { harness: true, versions: true },
	};

	const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
	const clone = (x) => JSON.parse(JSON.stringify(x));
	const unique = (xs) => [...new Set(xs)];

	function distance(a, b) {
		let row = Array.from({ length: b.length + 1 }, (_, i) => i);
		for (let i = 1; i <= a.length; i++) {
			const next = [i];
			for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
			row = next;
		}
		return row[b.length];
	}

	function unknown(what, value, valid) {
		const near = valid.filter((v) => v.includes(String(value)) || distance(String(value), v) <= 3);
		const hint = near.length ? ` Did you mean ${near.slice(0, 5).map((v) => `"${v}"`).join(", ")}?` : "";
		return `Unknown ${what} "${value}".${hint} Valid values: ${valid.join(", ")}.`;
	}

	function merge(defaults, given, path, errors) {
		const out = clone(defaults);
		if (given === undefined) return out;
		if (!isObject(given)) {
			errors.push(`${path || "The spec"} must be a JSON object.`);
			return out;
		}
		for (const [key, value] of Object.entries(given)) {
			const where = path ? `${path}.${key}` : key;
			if (key === "$schema" && !path) continue;
			if (!(key in defaults)) errors.push(unknown(`field in ${path || "the spec"}`, key, Object.keys(defaults)));
			else if (isObject(defaults[key])) out[key] = merge(defaults[key], value, where, errors);
			else if (Array.isArray(defaults[key]) && !Array.isArray(value)) errors.push(`${where} must be an array.`);
			else out[key] = value;
		}
		return out;
	}

	const projectsOf = (data) => [data.project ?? BENCH_PLEASE, ...Object.keys(data.projects ?? {})];
	const datasetFor = (data, project) => data.projects?.[project] ?? data;
	const metricsOf = (data) => data.metrics ?? METRICS;
	const suitesOf = (data) => data.suites ?? DATABASES;
	const casesOf = (data) => data.cases ?? ROUTES;
	const defaultsFor = (data) => {
		const given = data.defaults ?? {};
		const out = { ...clone(DEFAULTS), ...clone(given), project: data.project ?? BENCH_PLEASE };
		out.filters = { ...clone(DEFAULTS.filters), ...clone(given.filters ?? {}) };
		return out;
	};

	const ALIASES = { databases: "suites", routes: "cases" };

	function unaliased(given, errors) {
		if (!isObject(given?.filters)) return given;
		const filters = {};
		for (const [key, value] of Object.entries(given.filters)) {
			const name = ALIASES[key] ?? key;
			if (name in filters) errors.push(`filters.${key} and filters.${name} are the same field: keep one.`);
			filters[name] = value;
		}
		return { ...given, filters };
	}

	const plainName = (data, id) => data.names?.[id] ?? id;
	const NOT_LIKE_FOR_LIKE = "seccomp off, not like for like";
	const nameOf = (data, id) => `${plainName(data, id)}${data.experimental?.includes(id) ? " (experimental)" : ""}${data.seccompOff?.includes(id) ? ` (${NOT_LIKE_FOR_LIKE})` : ""}`;
	const rowName = (data, impl) => {
		const [base, experiment] = impl.split(".");
		if (!experiment) return nameOf(data, base);
		return `${data.experimental?.includes(impl) ? nameOf(data, base) : plainName(data, base)} + ${experiment}`;
	};
	const namesOf = (data, ids) => ids.map((id) => nameOf(data, id)).join(", ");
	const versionName = (data, version) => version.replace(/^\S+/, (runtime) => plainName(data, runtime));

	const versionOf = (data, run, impl) => {
		const runtime = data.implementations[impl.split(".")[0]].runtime;
		return `${runtime} ${data.runs[run].builds?.[impl] ?? data.runs[run].versions[runtime] ?? "unrecorded"}`;
	};

	const tagsOf = (implementation) => [implementation.language.toLowerCase().replace("#", "sharp"), ...(["bun", "node", "deno", "tsn", "scriptc", "perry"].includes(implementation.runtime) ? [implementation.runtime] : [])];
	const languagesOf = (data) => unique(Object.values(data.implementations).flatMap((i) => [i.language, ...tagsOf(i)]));
	const categoriesOf = (data) => unique(data.runs.map((r) => r.category));

	const allVersions = (data) => unique(data.series.map((s) => versionOf(data, s[0], s[1]))).sort();

	function checkList(errors, path, values, what, valid, required) {
		if (required && values.length === 0) errors.push(`${path} needs at least one of: ${valid.join(", ")}.`);
		for (const value of values) if (!valid.includes(value)) errors.push(unknown(what, value, valid));
	}

	function normalize(given, root) {
		const errors = [];
		const projects = projectsOf(root);
		const project = isObject(given) && given.project !== undefined ? given.project : projects[0];
		if (!projects.includes(project)) errors.push(unknown("project", project, projects));
		const data = datasetFor(root, project);
		const spec = merge(defaultsFor(data), unaliased(given, errors), "", errors);
		const f = spec.filters;
		const implementations = Object.keys(data.implementations);
		const metrics = Object.keys(metricsOf(data));
		const choice = (value, what, valid) => valid.includes(value) || errors.push(unknown(what, value, valid));

		for (const key of ["title", "answer"]) if (typeof spec[key] !== "string") errors.push(`${key} must be a string.`);
		choice(spec.chart, "chart", CHARTS);
		choice(spec.metric, "metric", metrics);
		if (spec.chart === "scatter" || isObject(given) && given.yMetric !== undefined) choice(spec.yMetric, "yMetric", metrics);
		if (spec.chart === "scatter" && (spec.baseline || spec.statistic === "cv")) errors.push('chart "scatter" draws two medians: use no baseline and statistic "median".');
		choice(spec.noise.band, "noise.band", BANDS);
		choice(spec.statistic, "statistic", STATISTICS);
		if (spec.statistic === "cv" && (spec.baseline || spec.chart === "ratio" || spec.chart === "distribution")) {
			errors.push('statistic "cv" draws the spread itself: use chart "trend" or "latest" and no baseline.');
		}
		checkList(errors, "filters.environments", f.environments, "environment", ENVIRONMENTS, true);
		checkList(errors, "filters.suites", f.suites, data.suites ? "suite" : "database", suitesOf(data), !data.suites);
		checkList(errors, "filters.cases", f.cases, data.cases ? "case" : "route", casesOf(data), !data.cases);
		checkList(errors, "filters.kinds", f.kinds, "kind", KINDS, true);
		checkList(errors, "filters.implementations", f.implementations, "implementation", implementations);
		checkList(errors, "filters.languages", f.languages, "language", languagesOf(data));
		checkList(errors, "filters.categories", f.categories, "category", categoriesOf(data));
		checkList(errors, "filters.versions", f.versions, "version", allVersions(data));
		checkList(errors, "filters.runs", f.runs, "run", data.runs.map((r) => r.id));
		checkList(errors, "highlight", spec.highlight, "implementation", implementations);
		for (const key of ["from", "to"]) {
			if (f[key] !== null && !/^\d{4}-\d{2}-\d{2}$/.test(f[key])) errors.push(`filters.${key} must be a date like "2026-12-18", or null.`);
		}
		if (f.from && f.to && f.from > f.to) errors.push(`filters.from (${f.from}) is after filters.to (${f.to}).`);
		if (!(Number.isInteger(spec.noise.minRounds) && spec.noise.minRounds >= 1)) errors.push("noise.minRounds must be a whole number, 1 or more.");
		if (spec.noise.maxCv !== null && !(typeof spec.noise.maxCv === "number" && spec.noise.maxCv > 0)) {
			errors.push("noise.maxCv is a percentage above 0, for example 5, or null for no limit.");
		}
		const isNote = (a) => isObject(a) && /^\d{4}-\d{2}-\d{2}/.test(a.date ?? "") && typeof a.text === "string";
		if (!spec.annotations.every(isNote)) errors.push('Each entry of annotations needs {"date": "2026-12-23", "text": "..."}.');
		spec.annotations = spec.annotations.filter(isNote);
		if (f.environments.length > 1 && !f.splitEnvironments) {
			errors.push('Mixed environments: laptop and server CPU times differ 4 to 8 times and are never drawn on one axis. Pick one in filters.environments, or set "splitEnvironments": true to draw them as separate panels.');
		}
		const onlyExperiments = f.kinds.length === 1 && f.kinds[0] === "experiment";
		if (spec.chart === "ratio" && !spec.baseline && !onlyExperiments) errors.push('chart "ratio" needs a baseline, for example "baseline": "rust-axum".');
		if (spec.baseline !== null && !implementations.includes(spec.baseline)) errors.push(unknown("baseline implementation", spec.baseline, implementations));
		return { spec, errors, data };
	}

	function stats(values) {
		const xs = [...values].sort((a, b) => a - b);
		const at = (q) => {
			const i = (xs.length - 1) * q;
			return xs[Math.floor(i)] + (xs[Math.ceil(i)] - xs[Math.floor(i)]) * (i % 1);
		};
		const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
		const sd = xs.length > 1 ? Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1)) : 0;
		return { n: xs.length, median: at(0.5), min: xs[0], max: xs[xs.length - 1], q1: at(0.25), q3: at(0.75), cv: mean ? (100 * sd) / mean : 0 };
	}

	function measured(values, summary) {
		if (!summary) return stats(values);
		const { min = values[0], max = values[0], n = 1 } = summary;
		return { n, median: values[0], min, max, q1: min, q3: max, cv: 0, summary: true };
	}

	const panelKey = (p) => `${p.environment}|${p.suite}|${p.case}`;
	const byTime = (data) => (a, b) => data.runs[a.run].time.localeCompare(data.runs[b.run].time);

	const speaks = (f, implementation) => !f.languages.length || [implementation.language, ...tagsOf(implementation)].some((name) => f.languages.includes(name));

	function select(spec, data, metric = spec.metric) {
		const f = spec.filters;
		const idle = metricsOf(data)[metric].idle;
		const named = f.implementations.length ? unique([...f.implementations, ...(spec.baseline ? [spec.baseline] : [])]) : [];
		let points = data.series.map(([run, impl, name, metric, values, base, summary]) => {
			const r = data.runs[run];
			const implementation = data.implementations[impl.split(".")[0]];
			const kind = r.kind === "tries" ? "experiment" : implementation.kind;
			return { run, impl, case: name, metric, values, base, kind, environment: r.environment, suite: r.database, version: versionOf(data, run, impl), language: implementation.language, ...measured(values, summary) };
		});
		const steps = [
			[`filters.environments ${f.environments.join(", ")}`, (p) => f.environments.includes(p.environment)],
			[`filters.suites ${f.suites.join(", ")}`, (p) => !f.suites.length || f.suites.includes(p.suite)],
			[`filters.kinds ${f.kinds.join(", ")}`, (p) => f.kinds.includes(p.kind)],
			[`metric ${metric}`, (p) => p.metric === metric],
			[`filters.cases ${f.cases.join(", ")}`, (p) => idle || !f.cases.length || f.cases.includes(p.case)],
			["filters.implementations", (p) => !named.length || named.includes(p.impl.split(".")[0]) || named.includes(p.impl)],
			["filters.languages", (p) => speaks(f, data.implementations[p.impl.split(".")[0]])],
			["filters.categories", (p) => !f.categories.length || f.categories.includes(data.runs[p.run].category)],
			["filters.versions", (p) => !f.versions.length || f.versions.includes(p.version)],
			["filters.runs", (p) => !f.runs.length || f.runs.includes(data.runs[p.run].id)],
			["filters.from and filters.to", (p) => (!f.from || data.runs[p.run].time.slice(0, 10) >= f.from) && (!f.to || data.runs[p.run].time.slice(0, 10) <= f.to)],
			[`noise.minRounds ${spec.noise.minRounds}`, (p) => p.n >= spec.noise.minRounds],
			[`noise.maxCv ${spec.noise.maxCv}`, (p) => spec.noise.maxCv === null || p.cv <= spec.noise.maxCv],
		];
		for (const [name, keep] of steps) {
			const next = points.filter(keep);
			if (!next.length && name === `metric ${metric}` && (metricsOf(data)[metric].memory || metricsOf(data)[metric].optional)) {
				return { points: [], error: `Not measured: no run that passes filters.environments, filters.suites and filters.kinds has ${metric}. Older runs did not record it; that is not zero.` };
			}
			if (!next.length) {
				const where = unique(points.map((p) => `${data.runs[p.run].id} (${unique(points.filter((q) => q.run === p.run).map((q) => q.impl)).slice(0, 6).join(", ")})`));
				return { points: [], error: `No results left after ${name}. Before that filter there were ${points.length} points, in: ${where.slice(0, 6).join("; ") || "no runs"}.` };
			}
			points = next;
		}
		return { points };
	}

	function sessionsInCommon(spec, data, points) {
		const wanted = spec.filters.implementations.length ? unique([...spec.filters.implementations, ...(spec.baseline ? [spec.baseline] : [])]) : null;
		const runs = unique(points.map((p) => p.run)).filter((run) => data.runs[run].interleaved);
		const impls = (run) => new Set(points.filter((p) => p.run === run).map((p) => p.impl.split(".")[0]));
		if (wanted) return runs.filter((run) => wanted.every((impl) => impls(run).has(impl.split(".")[0])));
		const most = Math.max(0, ...runs.map((run) => impls(run).size));
		return runs.filter((run) => impls(run).size * 2 >= most && (!spec.baseline || impls(run).has(spec.baseline)));
	}

	function against(data, point, pool, baseline) {
		if (point.base) return { base: stats(point.base), rounds: point.values.map((v, i) => v / point.base[i]), crossSession: false, baseRun: point.run };
		const candidates = pool.filter((p) => p.impl === baseline && p.case === point.case).sort(byTime(data));
		const same = candidates.find((p) => p.run === point.run);
		const other = same ?? candidates[candidates.length - 1];
		if (!other) return null;
		if (point.summary || other.summary) return { base: other, rounds: [point.min / other.max, point.median / other.median, point.max / other.min], crossSession: !same, baseRun: other.run };
		const rounds = same && same.values.length === point.values.length ? point.values.map((v, i) => v / same.values[i]) : point.values.map((v) => v / other.median);
		return { base: other, rounds, crossSession: !same, baseRun: other.run };
	}

	function latestPerImplementation(data, points, baseline) {
		const out = new Map();
		for (const p of [...points].sort(byTime(data))) {
			const shared = baseline && points.some((q) => q.run === p.run && q.impl === baseline);
			const held = out.get(p.impl);
			if (!held || shared || !held.shared) out.set(p.impl, { ...p, shared });
		}
		return [...out.values()];
	}

	const newestFirst = (data, points) => unique([...points].sort(byTime(data)).map((p) => p.run)).reverse();
	const ofSession = (points, session) => (session === null ? points : points.filter((p) => p.run === session));

	function openWithNewestFull(data, panels) {
		const sessions = panels.map((p) => p.session).filter((session) => session !== null);
		const open = new Set([sessions[0], sessions.find((session) => !data.runs[session].partial)]);
		for (const panel of panels) panel.open = panel.session === null || open.has(panel.session);
	}

	function warnSuperseded(data, panels, result) {
		const shown = panels.filter((panel) => panel.open).flatMap((panel) => panel.runs);
		for (const run of shown.filter((r) => data.runs[r].superseded)) result.warnings.push(`${data.runs[run].id} is superseded and drawn hollow. ${data.runs[run].note}`);
	}

	function measuredImplementations(spec, data, metric) {
		const { points } = select({ ...spec, noise: DEFAULTS.noise }, data, metric);
		return new Set(points.map((p) => `${p.environment}|${p.suite}|${p.impl}`));
	}

	function unmeasured(spec, data, metric, environment, suite) {
		const { memory, optional } = metricsOf(data)[metric];
		if (!(memory || optional) || !metricsOf(data).app_cpu_us) return [];
		const measured = measuredImplementations(spec, data, metric);
		const prefix = `${environment}|${suite}|`;
		return [...measuredImplementations(spec, data, "app_cpu_us")]
			.filter((key) => key.startsWith(prefix) && !measured.has(key))
			.map((key) => key.slice(prefix.length))
			.sort();
	}

	function failuresIn(spec, data, environment, suite, name) {
		const f = spec.filters;
		return (data.failures ?? []).filter((failure) => {
			const run = data.runs[failure.run];
			const base = failure.impl.split(".")[0];
			const day = run.time.slice(0, 10);
			return run.environment === environment && run.database === suite
				&& (name === "idle" || failure.route === name || !casesOf(data).includes(failure.route))
				&& (!f.implementations.length || f.implementations.includes(base) || f.implementations.includes(failure.impl))
				&& speaks(f, data.implementations[base])
				&& (!f.categories.length || f.categories.includes(run.category))
				&& (!f.runs.length || f.runs.includes(run.id))
				&& (!f.from || day >= f.from) && (!f.to || day <= f.to);
		});
	}

	const failureText = (data, f) => {
		const what = { oom_kills: "was killed at the memory limit", limit_hits: "hit the memory limit", exited: "exited", failed: `failed${f.text ? `: ${f.text}` : ""}` }[f.reason];
		return `${nameOf(data, f.impl)} ${what} (${f.route}, ${data.runs[f.run].id})`;
	};

	function annotate(spec, data, panel, metrics, result) {
		const where = `${panel.environment} ${panel.suite} ${panel.case}`;
		const scoped = panel.session === null ? spec : { ...spec, filters: { ...spec.filters, runs: [data.runs[panel.session].id] } };
		panel.unmeasured = [...new Set(metrics.flatMap((metric) => unmeasured(scoped, data, metric, panel.environment, panel.suite)))].sort();
		if (panel.unmeasured.length) result.warnings.push(`${where}: not measured (not zero): ${namesOf(data, panel.unmeasured)}.`);
		panel.failures = failuresIn(scoped, data, panel.environment, panel.suite, panel.case);
		for (const failure of panel.failures) result.warnings.push(`${where}: ${failureText(data, failure)}.`);
		const single = panel.rows.filter((p) => data.runs[p.run].notes && !p.summary && p.n === 1).map((p) => p.impl);
		if (single.length) result.warnings.push(`${where}: one value recorded, so no spread and a tie cannot be ruled out: ${namesOf(data, unique(single).sort())}.`);
		panel.rows = panel.rows.map((p) => (panel.failures.some((f) => f.run === p.run && f.impl === p.impl) ? { ...p, failed: true } : p));
	}

	const casesShown = (spec, data) => casesOf(data).filter((name) => !spec.filters.cases.length || spec.filters.cases.includes(name));

	function caveats(data, result) {
		const runsOf = new Map();
		for (const run of unique(result.panels.flatMap((panel) => panel.runs))) {
			for (const note of data.runs[run].notes ?? []) runsOf.set(note, [...(runsOf.get(note) ?? []), data.runs[run].id]);
		}
		return [...runsOf].map(([note, ids]) => `${ids.join(", ")}: ${note}`);
	}

	function scatter(spec, data, result) {
		const [x, y] = [select(spec, data, spec.metric), select(spec, data, spec.yMetric)];
		for (const { error } of [x, y]) if (error) result.errors.push(error);
		if (result.errors.length) return;
		const metrics = metricsOf(data);
		const idle = metrics[spec.metric].idle && metrics[spec.yMetric].idle;
		const names = idle ? ["idle"] : casesShown(spec, data);
		const at = (points, metric, name) => points.filter((p) => metrics[metric].idle || p.case === name);
		for (const environment of ENVIRONMENTS) {
			for (const suite of suitesOf(data)) {
				for (const name of names) {
					const here = (p) => p.environment === environment && p.suite === suite;
					const across = at(x.points.filter(here), spec.metric, name);
					const down = new Map(at(y.points.filter(here), spec.yMetric, name).map((p) => [`${p.run}|${p.impl}`, p]));
					let joined = across.flatMap((p) => (down.has(`${p.run}|${p.impl}`) ? [{ ...p, y: down.get(`${p.run}|${p.impl}`) }] : []));
					if (!joined.length) continue;
					const where = `${environment} ${suite} ${name}`;
					if (spec.noise.sameSession) {
						const common = sessionsInCommon(spec, data, joined);
						if (!common.length) {
							result.warnings.push(`${where}: no interleaved session measured all of the selected implementations together, so noise.sameSession hides this panel.`);
							continue;
						}
						const last = [...common].sort((a, b) => data.runs[a].time.localeCompare(data.runs[b].time)).at(-1);
						joined = joined.filter((p) => p.run === last);
					}
					const panels = newestFirst(data, joined).map((session) => {
						const rows = latestPerImplementation(data, ofSession(joined, session), null).sort((a, b) => a.median - b.median);
						const panel = { environment, suite, case: name, chart: "scatter", against: null, session, runs: [session], rows, marks: [] };
						annotate(spec, data, panel, [spec.metric, spec.yMetric], result);
						return panel;
					});
					openWithNewestFull(data, panels);
					warnSuperseded(data, panels, result);
					result.panels.push(...panels);
				}
			}
		}
		if (!result.panels.length) result.errors.push(`Nothing to draw: no run has both ${spec.metric} and ${spec.yMetric} for the same implementation. ${result.warnings.join(" ")}`);
	}

	function marksFor(spec, data, runs, points) {
		const marks = [];
		if (spec.marks.harness) for (const a of data.annotations) marks.push({ ...a, type: "harness" });
		for (const a of spec.annotations) marks.push({ ...a, type: "note" });
		if (spec.marks.versions) {
			const seen = new Map();
			for (const run of runs) {
				const changes = [];
				for (const p of points.filter((q) => q.run === run)) {
					const runtime = p.version.split(" ")[0];
					const before = seen.get(runtime);
					if (before && before !== p.version && !changes.some((c) => c.startsWith(`${before} →`))) changes.push(`${before} → ${p.version.slice(runtime.length + 1)}`);
					seen.set(runtime, p.version);
				}
				if (changes.length) marks.push({ date: data.runs[run].time, text: changes.map((change) => versionName(data, change)).join(", "), type: "version" });
			}
		}
		const first = runs.length ? data.runs[runs[0]].time : "";
		const last = runs.length ? data.runs[runs.at(-1)].time : "";
		return marks
			.filter((m) => m.type === "note" || m.date > first)
			.map((m) => ({ ...m, after: m.date > last }))
			.sort((a, b) => a.date.localeCompare(b.date));
	}

	const comparable = (run) => run.interleaved && !run.superseded;
	const lineage = (run) => `${run.harness ?? ""} ${run.environmentId ?? ""}`;

	function trendable(data, points) {
		const sessions = new Map();
		for (const p of points) {
			const run = data.runs[p.run];
			if (!comparable(run)) continue;
			const key = `${p.impl}|${lineage(run)}`;
			if (!sessions.has(key)) sessions.set(key, new Set());
			sessions.get(key).add(p.run);
		}
		return new Set([...sessions].filter(([, runs]) => runs.size > 1).map(([key]) => key.split("|")[0]));
	}

	const isRatioRow = (p) => p.ratio?.value !== undefined;

	const range = (spec, of) => (spec.noise.band === "iqr" ? [of.q1, of.q3] : [of.min, of.max]);

	function drawn(spec, p) {
		if (spec.statistic === "cv") return { value: p.cv, low: p.cv, high: p.cv };
		const of = isRatioRow(p) ? p.ratio : p;
		const [low, high] = range(spec, of);
		return { value: isRatioRow(p) ? of.value : of.median, low, high };
	}

	function isTie(spec, p) {
		const { value, low, high } = drawn(spec, p);
		return isRatioRow(p) && ((low <= 1 && high >= 1) || Math.abs(value - 1) < (p.tie ?? 0));
	}

	function withRatios(spec, data, rows, pool) {
		const tie = (p) => (data.runs[p.run].tie ? { tie: data.runs[p.run].tie } : {});
		return rows.map((p) => (spec.baseline || p.base ? { ...p, ...tie(p), ratio: against(data, p, pool, spec.baseline) } : p));
	}

	function ratioRows(spec, rows) {
		return rows
			.filter((p) => p.ratio && (p.impl !== spec.baseline || p.base))
			.map((p) => ({ ...p, ratio: { ...p.ratio, ...stats(p.ratio.rounds), rounds: p.ratio.rounds, value: p.median / p.ratio.base.median } }));
	}

	function withBeside(spec, data, panel) {
		if (!BUILD_FIGURES.includes(spec.metric)) return;
		panel.beside = BUILD_FIGURES.filter((metric) => metric !== spec.metric && metricsOf(data)[metric]);
		const found = new Map(data.series.filter((s) => panel.beside.includes(s[3])).map(([run, impl, , metric, values]) => [`${run}|${impl}|${metric}`, stats(values).median]));
		panel.rows = panel.rows.map((p) => ({ ...p, beside: Object.fromEntries(panel.beside.map((metric) => [metric, found.get(`${p.run}|${p.impl}|${metric}`)])) }));
	}

	function query(given, root) {
		const { spec, errors, data } = normalize(given, root);
		const result = { spec, errors, data, warnings: [], panels: [], trendable: false };
		if (errors.length) return result;
		if (spec.chart === "scatter") {
			scatter(spec, data, result);
			result.warnings = unique([...caveats(data, result), ...result.warnings]);
			return result;
		}
		const { points, error } = select(spec, data);
		if (error) {
			errors.push(error);
			return result;
		}
		const groups = new Map();
		for (const p of points) {
			if (!groups.has(panelKey(p))) groups.set(panelKey(p), []);
			groups.get(panelKey(p)).push(p);
		}
		const at = (list, value) => String(list.indexOf(value) + 1).padStart(4, "0");
		const order = (p) => [ENVIRONMENTS.indexOf(p.environment), at(suitesOf(data), p.suite), at(casesOf(data), p.case)].join();
		for (const all of [...groups.values()].sort((a, b) => order(a[0]).localeCompare(order(b[0])))) {
			const { environment, suite, case: name } = all[0];
			const where = `${environment} ${suite} ${name}`;
			let pool = all;
			let common = [];
			if (spec.noise.sameSession) {
				common = sessionsInCommon(spec, data, all);
				if (!common.length) {
					result.warnings.push(`${where}: no interleaved session measured all of the selected implementations together, so noise.sameSession hides this panel.`);
					continue;
				}
				pool = all.filter((p) => common.includes(p.run));
			}
			const series = trendable(data, pool);
			if (series.size) result.trendable = true;
			let chart = spec.chart;
			if (chart === "trend" && !series.size) {
				chart = spec.baseline ? "ratio" : "latest";
				result.warnings.push(`${where}: nothing has two comparable sessions, so there is no trend to draw; showing the latest results instead.`);
			}
			if (chart !== "trend" && common.length) {
				const last = [...common].sort((a, b) => data.runs[a].time.localeCompare(data.runs[b].time)).at(-1);
				pool = pool.filter((p) => p.run === last);
			}
			const panels = [];
			for (const session of chart === "trend" || chart === "ratio" ? [null] : newestFirst(data, pool)) {
				const held = ofSession(pool, session);
				let rows = chart === "trend" ? [...pool].sort(byTime(data)).filter((p) => series.has(p.impl)) : latestPerImplementation(data, held, spec.baseline);
				if (chart === "trend") {
					const left = unique(pool.map((p) => p.impl)).filter((impl) => !series.has(impl));
					if (left.length) result.warnings.push(`${where}: left out of the trend for having fewer than two comparable sessions: ${namesOf(data, left.sort())}.`);
				}
				rows = withRatios(spec, data, rows, pool);
				if (chart === "ratio" || (chart === "trend" && spec.baseline)) {
					rows = ratioRows(spec, rows);
					if (chart === "trend" && rows.some((p) => p.ratio.crossSession)) {
						result.warnings.push(`${where}: sessions that did not measure ${nameOf(data, spec.baseline)} are left out of the ratio trend.`);
						rows = rows.filter((p) => !p.ratio.crossSession);
					}
					if (!rows.length) {
						result.warnings.push(`${where}: nothing to compare with the baseline ${nameOf(data, spec.baseline)}.`);
						continue;
					}
					if (chart === "ratio") rows.sort((a, b) => a.ratio.value - b.ratio.value);
				} else if (chart !== "trend") {
					const sign = spec.statistic === "cv" || metricsOf(data)[spec.metric].better !== "lower" ? -1 : 1;
					rows.sort((a, b) => sign * (drawn(spec, a).value - drawn(spec, b).value));
				}
				if (chart !== "trend") {
					const sessions = unique(rows.flatMap((p) => (isRatioRow(p) ? [p.run, p.ratio.baseRun] : [p.run])));
					const crossed = rows.some((p) => isRatioRow(p) && p.ratio.crossSession) ? ' Ratios marked "other session" divide by a different session.' : "";
					if (sessions.length > 1) result.warnings.push(`${where}: rows come from ${sessions.length} different sessions (the date is on each row), so treat small gaps as ties; noise.sameSession compares only neighbours.${crossed}`);
				}
				const runs = unique([...rows].sort(byTime(data)).map((p) => p.run));
				const own = rows.filter((p) => isRatioRow(p) && p.base).length;
				const ratios = rows.filter(isRatioRow).length;
				const reference = own === 0 ? "baseline" : own === ratios ? "own" : "mixed";
				const panel = { environment, suite, case: metricsOf(data)[spec.metric].idle ? "idle" : name, chart, against: ratios ? reference : null, session, runs, rows, marks: panels.length ? [] : marksFor(spec, data, runs, held) };
				annotate(spec, data, panel, [spec.metric], result);
				withBeside(spec, data, panel);
				panels.push(panel);
			}
			const drawnRows = panels.flatMap((panel) => panel.rows);
			for (const impl of panels.length ? spec.filters.implementations : []) {
				const expected = !(chart === "ratio" && impl === spec.baseline);
				if (expected && !drawnRows.some((p) => p.impl === impl || p.impl.split(".")[0] === impl)) result.warnings.push(`${where}: no ${nameOf(data, impl)} results ${chart === "trend" ? "can be trended" : "pass the filters"}.`);
			}
			openWithNewestFull(data, panels);
			warnSuperseded(data, panels, result);
			result.panels.push(...panels);
		}
		result.warnings = unique([...caveats(data, result), ...result.warnings]);
		if (!result.panels.length) errors.push(`Nothing to draw. ${result.warnings.join(" ")}`);
		return result;
	}

	function ratioName(spec, panel, data) {
		if (panel.against === "own") return "its own base";
		const baseline = nameOf(data, spec.baseline);
		return panel.against === "mixed" ? `${baseline} (experiments: their own base)` : baseline;
	}

	const FACTORS = { MB: 1e-6, MiB: 1 / 1048576 };
	const scale = (metric, data) => FACTORS[(data ? metricsOf(data) : METRICS)[metric].unit] ?? 1;

	function format(metric, value, data) {
		if (metric === "ok_share") return `${(value * 100).toFixed(2)}%`;
		const v = value * scale(metric, data);
		return v >= 1000 ? Math.round(v).toLocaleString("en-US") : v.toFixed(v < 10 ? 2 : 1);
	}

	return { NOT_LIKE_FOR_LIKE, rowName, CHARTS, ENVIRONMENTS, DATABASES, ROUTES, KINDS, BANDS, STATISTICS, METRICS, DEFAULTS, projectsOf, datasetFor, metricsOf, suitesOf, casesOf, defaultsFor, normalize, stats, query, format, scale, versionOf, allVersions, languagesOf, categoriesOf, tagsOf, drawn, range, isTie, ratioName, lineage, failureText, nameOf, namesOf, versionName };
})();

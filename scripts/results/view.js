globalThis.BenchView = (() => {
	const CHARTS = ["trend", "latest", "ratio", "distribution", "scatter"];
	const ENVIRONMENTS = ["server", "laptop"];
	const DATABASES = ["postgres", "sqlite"];
	const ROUTES = ["health", "book", "list", "write"];
	const KINDS = ["benchmark", "experiment", "spec-build", "control"];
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
		image_bytes: { label: "Image size", unit: "MB", better: "lower", idle: true },
	};

	const DEFAULTS = {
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
			databases: ["postgres"],
			routes: ["book"],
			implementations: [],
			languages: [],
			versions: [],
			runs: [],
			kinds: ["benchmark"],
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

	const versionOf = (data, run, impl) => {
		const runtime = data.implementations[impl.split(".")[0]].runtime;
		return `${runtime} ${data.runs[run].builds?.[impl] ?? data.runs[run].versions[runtime] ?? "unrecorded"}`;
	};

	const allVersions = (data) => unique(data.series.map((s) => versionOf(data, s[0], s[1]))).sort();

	function checkList(errors, path, values, what, valid, required) {
		if (required && values.length === 0) errors.push(`${path} needs at least one of: ${valid.join(", ")}.`);
		for (const value of values) if (!valid.includes(value)) errors.push(unknown(what, value, valid));
	}

	function normalize(given, data) {
		const errors = [];
		const spec = merge(DEFAULTS, given, "", errors);
		const f = spec.filters;
		const implementations = Object.keys(data.implementations);
		const choice = (value, what, valid) => valid.includes(value) || errors.push(unknown(what, value, valid));

		for (const key of ["title", "answer"]) if (typeof spec[key] !== "string") errors.push(`${key} must be a string.`);
		choice(spec.chart, "chart", CHARTS);
		choice(spec.metric, "metric", Object.keys(METRICS));
		choice(spec.yMetric, "yMetric", Object.keys(METRICS));
		if (spec.chart === "scatter" && (spec.baseline || spec.statistic === "cv")) errors.push('chart "scatter" draws two medians: use no baseline and statistic "median".');
		choice(spec.noise.band, "noise.band", BANDS);
		choice(spec.statistic, "statistic", STATISTICS);
		if (spec.statistic === "cv" && (spec.baseline || spec.chart === "ratio" || spec.chart === "distribution")) {
			errors.push('statistic "cv" draws the spread itself: use chart "trend" or "latest" and no baseline.');
		}
		checkList(errors, "filters.environments", f.environments, "environment", ENVIRONMENTS, true);
		checkList(errors, "filters.databases", f.databases, "database", DATABASES, true);
		checkList(errors, "filters.routes", f.routes, "route", ROUTES, true);
		checkList(errors, "filters.kinds", f.kinds, "kind", KINDS, true);
		checkList(errors, "filters.implementations", f.implementations, "implementation", implementations);
		checkList(errors, "filters.languages", f.languages, "language", unique(Object.values(data.implementations).map((i) => i.language)));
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
		return { spec, errors };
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

	const panelKey = (p) => `${p.environment}|${p.database}|${p.route}`;
	const byTime = (data) => (a, b) => data.runs[a.run].time.localeCompare(data.runs[b.run].time);

	function select(spec, data, metric = spec.metric) {
		const f = spec.filters;
		const idle = METRICS[metric].idle;
		const named = f.implementations.length ? unique([...f.implementations, ...(spec.baseline ? [spec.baseline] : [])]) : [];
		let points = data.series.map(([run, impl, route, metric, values, base]) => {
			const r = data.runs[run];
			const implementation = data.implementations[impl.split(".")[0]];
			const kind = r.kind === "tries" ? "experiment" : implementation.kind;
			return { run, impl, route, metric, values, base, kind, environment: r.environment, database: r.database, version: versionOf(data, run, impl), language: implementation.language, ...stats(values) };
		});
		const steps = [
			[`filters.environments ${f.environments.join(", ")}`, (p) => f.environments.includes(p.environment)],
			[`filters.databases ${f.databases.join(", ")}`, (p) => f.databases.includes(p.database)],
			[`filters.kinds ${f.kinds.join(", ")}`, (p) => f.kinds.includes(p.kind)],
			[`metric ${metric}`, (p) => p.metric === metric],
			[`filters.routes ${f.routes.join(", ")}`, (p) => idle || f.routes.includes(p.route)],
			["filters.implementations", (p) => !named.length || named.includes(p.impl.split(".")[0]) || named.includes(p.impl)],
			["filters.languages", (p) => !f.languages.length || f.languages.includes(p.language)],
			["filters.versions", (p) => !f.versions.length || f.versions.includes(p.version)],
			["filters.runs", (p) => !f.runs.length || f.runs.includes(data.runs[p.run].id)],
			["filters.from and filters.to", (p) => (!f.from || data.runs[p.run].time.slice(0, 10) >= f.from) && (!f.to || data.runs[p.run].time.slice(0, 10) <= f.to)],
			[`noise.minRounds ${spec.noise.minRounds}`, (p) => p.n >= spec.noise.minRounds],
			[`noise.maxCv ${spec.noise.maxCv}`, (p) => spec.noise.maxCv === null || p.cv <= spec.noise.maxCv],
		];
		for (const [name, keep] of steps) {
			const next = points.filter(keep);
			if (!next.length && name === `metric ${metric}` && METRICS[metric].memory) {
				return { points: [], error: `Not measured: no run that passes filters.environments, filters.databases and filters.kinds has ${metric}. Older runs did not record it; that is not zero.` };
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
		const candidates = pool.filter((p) => p.impl === baseline).sort(byTime(data));
		const same = candidates.find((p) => p.run === point.run);
		const other = same ?? candidates[candidates.length - 1];
		if (!other) return null;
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

	function measuredImplementations(spec, data, metric) {
		const { points } = select({ ...spec, noise: DEFAULTS.noise }, data, metric);
		return new Set(points.map((p) => `${p.environment}|${p.database}|${p.impl}`));
	}

	function unmeasured(spec, data, metric, environment, database) {
		if (!METRICS[metric].memory) return [];
		const measured = measuredImplementations(spec, data, metric);
		const prefix = `${environment}|${database}|`;
		return [...measuredImplementations(spec, data, "app_cpu_us")]
			.filter((key) => key.startsWith(prefix) && !measured.has(key))
			.map((key) => key.slice(prefix.length))
			.sort();
	}

	function failuresIn(spec, data, environment, database, route) {
		const f = spec.filters;
		return (data.failures ?? []).filter((failure) => {
			const run = data.runs[failure.run];
			const base = failure.impl.split(".")[0];
			const day = run.time.slice(0, 10);
			return run.environment === environment && run.database === database
				&& (route === "idle" || failure.route === route || !ROUTES.includes(failure.route))
				&& (!f.implementations.length || f.implementations.includes(base) || f.implementations.includes(failure.impl))
				&& (!f.languages.length || f.languages.includes(data.implementations[base].language))
				&& (!f.runs.length || f.runs.includes(run.id))
				&& (!f.from || day >= f.from) && (!f.to || day <= f.to);
		});
	}

	const failureText = (data, f) => {
		const what = { oom_kills: "was killed at the memory limit", limit_hits: "hit the memory limit", exited: "exited" }[f.reason];
		return `${f.impl} ${what} (${f.route}, ${data.runs[f.run].id})`;
	};

	function annotate(spec, data, panel, metrics, result) {
		const where = `${panel.environment} ${panel.database} ${panel.route}`;
		panel.unmeasured = [...new Set(metrics.flatMap((metric) => unmeasured(spec, data, metric, panel.environment, panel.database)))].sort();
		if (panel.unmeasured.length) result.warnings.push(`${where}: not measured (not zero): ${panel.unmeasured.join(", ")}.`);
		panel.failures = failuresIn(spec, data, panel.environment, panel.database, panel.route);
		for (const failure of panel.failures) result.warnings.push(`${where}: ${failureText(data, failure)}.`);
		panel.rows = panel.rows.map((p) => (panel.failures.some((f) => f.run === p.run && f.impl === p.impl) ? { ...p, failed: true } : p));
	}

	function scatter(spec, data, result) {
		const [x, y] = [select(spec, data, spec.metric), select(spec, data, spec.yMetric)];
		for (const { error } of [x, y]) if (error) result.errors.push(error);
		if (result.errors.length) return;
		const idle = METRICS[spec.metric].idle && METRICS[spec.yMetric].idle;
		const routes = idle ? ["idle"] : ROUTES.filter((r) => spec.filters.routes.includes(r));
		const at = (points, metric, route) => points.filter((p) => METRICS[metric].idle || p.route === route);
		for (const environment of ENVIRONMENTS) {
			for (const database of DATABASES) {
				for (const route of routes) {
					const here = (p) => p.environment === environment && p.database === database;
					const across = at(x.points.filter(here), spec.metric, route);
					const down = new Map(at(y.points.filter(here), spec.yMetric, route).map((p) => [`${p.run}|${p.impl}`, p]));
					let joined = across.flatMap((p) => (down.has(`${p.run}|${p.impl}`) ? [{ ...p, y: down.get(`${p.run}|${p.impl}`) }] : []));
					if (!joined.length) continue;
					const where = `${environment} ${database} ${route}`;
					if (spec.noise.sameSession) {
						const common = sessionsInCommon(spec, data, joined);
						if (!common.length) {
							result.warnings.push(`${where}: no interleaved session measured all of the selected implementations together, so noise.sameSession hides this panel.`);
							continue;
						}
						const last = [...common].sort((a, b) => data.runs[a].time.localeCompare(data.runs[b].time)).at(-1);
						joined = joined.filter((p) => p.run === last);
					}
					const rows = latestPerImplementation(data, joined, null).sort((a, b) => a.median - b.median);
					const runs = unique([...rows].sort(byTime(data)).map((p) => p.run));
					if (runs.length > 1) result.warnings.push(`${where}: rows come from ${runs.length} different sessions (the date is on each row), so treat small gaps as ties; noise.sameSession compares only neighbours.`);
					for (const run of runs.filter((r) => data.runs[r].superseded)) result.warnings.push(`${data.runs[run].id} is superseded and drawn hollow. ${data.runs[run].note}`);
					const panel = { environment, database, route, chart: "scatter", against: null, runs, rows, marks: [] };
					annotate(spec, data, panel, [spec.metric, spec.yMetric], result);
					result.panels.push(panel);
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
				if (changes.length) marks.push({ date: data.runs[run].time, text: changes.join(", "), type: "version" });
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
		const { low, high } = drawn(spec, p);
		return isRatioRow(p) && low <= 1 && high >= 1;
	}

	function withRatios(spec, data, rows, pool) {
		return rows.map((p) => (spec.baseline || p.base ? { ...p, ratio: against(data, p, pool, spec.baseline) } : p));
	}

	function ratioRows(spec, rows) {
		return rows
			.filter((p) => p.ratio && (p.impl !== spec.baseline || p.base))
			.map((p) => ({ ...p, ratio: { ...p.ratio, ...stats(p.ratio.rounds), rounds: p.ratio.rounds, value: p.median / p.ratio.base.median } }));
	}

	function query(given, data) {
		const { spec, errors } = normalize(given, data);
		const result = { spec, errors, warnings: [], panels: [], trendable: false };
		if (errors.length) return result;
		if (spec.chart === "scatter") {
			scatter(spec, data, result);
			result.warnings = unique(result.warnings);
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
		const order = (p) => [ENVIRONMENTS.indexOf(p.environment), DATABASES.indexOf(p.database), ROUTES.indexOf(p.route)].join();
		for (const all of [...groups.values()].sort((a, b) => order(a[0]).localeCompare(order(b[0])))) {
			const { environment, database, route } = all[0];
			const where = `${environment} ${database} ${route}`;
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
			let rows = chart === "trend" ? [...pool].sort(byTime(data)).filter((p) => series.has(p.impl)) : latestPerImplementation(data, pool, spec.baseline);
			if (chart === "trend") {
				const left = unique(pool.map((p) => p.impl)).filter((impl) => !series.has(impl));
				if (left.length) result.warnings.push(`${where}: left out of the trend for having fewer than two comparable sessions: ${left.sort().join(", ")}.`);
			}
			rows = withRatios(spec, data, rows, pool);
			if (chart === "ratio" || (chart === "trend" && spec.baseline)) {
				rows = ratioRows(spec, rows);
				if (chart === "trend" && rows.some((p) => p.ratio.crossSession)) {
					result.warnings.push(`${where}: sessions that did not measure ${spec.baseline} are left out of the ratio trend.`);
					rows = rows.filter((p) => !p.ratio.crossSession);
				}
				if (!rows.length) {
					result.warnings.push(`${where}: nothing to compare with the baseline ${spec.baseline}.`);
					continue;
				}
				if (chart === "ratio") rows.sort((a, b) => a.ratio.value - b.ratio.value);
			} else if (chart !== "trend") {
				const sign = spec.statistic === "cv" || METRICS[spec.metric].better !== "lower" ? -1 : 1;
				rows.sort((a, b) => sign * (drawn(spec, a).value - drawn(spec, b).value));
			}
			if (chart !== "trend") {
				const sessions = unique(rows.flatMap((p) => (isRatioRow(p) ? [p.run, p.ratio.baseRun] : [p.run])));
				const crossed = rows.some((p) => isRatioRow(p) && p.ratio.crossSession) ? ' Ratios marked "other session" divide by a different session.' : "";
				if (sessions.length > 1) result.warnings.push(`${where}: rows come from ${sessions.length} different sessions (the date is on each row), so treat small gaps as ties; noise.sameSession compares only neighbours.${crossed}`);
			}
			const runs = unique([...rows].sort(byTime(data)).map((p) => p.run));
			for (const run of runs.filter((r) => data.runs[r].superseded)) result.warnings.push(`${data.runs[run].id} is superseded and drawn hollow. ${data.runs[run].note}`);
			for (const impl of spec.filters.implementations) {
				const expected = !(chart === "ratio" && impl === spec.baseline);
				if (expected && !rows.some((p) => p.impl === impl || p.impl.split(".")[0] === impl)) result.warnings.push(`${where}: no ${impl} results ${chart === "trend" ? "can be trended" : "pass the filters"}.`);
			}
			const own = rows.filter((p) => isRatioRow(p) && p.base).length;
			const ratios = rows.filter(isRatioRow).length;
			const reference = own === 0 ? "baseline" : own === ratios ? "own" : "mixed";
			const panel = { environment, database, route: METRICS[spec.metric].idle ? "idle" : route, chart, against: ratios ? reference : null, runs, rows, marks: marksFor(spec, data, runs, pool) };
			annotate(spec, data, panel, [spec.metric], result);
			result.panels.push(panel);
		}
		result.warnings = unique(result.warnings);
		if (!result.panels.length) errors.push(`Nothing to draw. ${result.warnings.join(" ")}`);
		return result;
	}

	function ratioName(spec, panel) {
		if (panel.against === "own") return "its own base";
		if (panel.against === "mixed") return `${spec.baseline} (experiments: their own base)`;
		return spec.baseline;
	}

	const scale = (metric) => (METRICS[metric].unit === "MB" ? 1e-6 : 1);

	function format(metric, value) {
		if (metric === "ok_share") return `${(value * 100).toFixed(2)}%`;
		const v = value * scale(metric);
		return v >= 1000 ? Math.round(v).toLocaleString("en-US") : v.toFixed(v < 10 ? 2 : 1);
	}

	return { CHARTS, ENVIRONMENTS, DATABASES, ROUTES, KINDS, BANDS, STATISTICS, METRICS, DEFAULTS, normalize, stats, query, format, scale, versionOf, allVersions, drawn, range, isTie, ratioName, lineage, failureText };
})();

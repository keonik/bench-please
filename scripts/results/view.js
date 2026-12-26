globalThis.BenchView = (() => {
	const CHARTS = ["trend", "latest", "ratio", "distribution"];
	const ENVIRONMENTS = ["server", "laptop"];
	const DATABASES = ["postgres", "sqlite"];
	const ROUTES = ["health", "book", "list", "write"];
	const KINDS = ["benchmark", "experiment", "spec-build"];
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
		warm_rss_bytes: { label: "Memory after load (RSS)", unit: "MB", better: "lower" },
		rss_bytes: { label: "Idle memory (RSS)", unit: "MB", better: "lower", idle: true },
		binary_bytes: { label: "Binary size", unit: "MB", better: "lower", idle: true },
		image_bytes: { label: "Image size", unit: "MB", better: "lower", idle: true },
	};

	const DEFAULTS = {
		title: "Benchmark results",
		answer: "",
		chart: "trend",
		metric: "app_cpu_us",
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
		return `${runtime} ${data.runs[run].versions[runtime] ?? "unrecorded"}`;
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
		for (const a of spec.annotations) {
			if (!isObject(a) || !/^\d{4}-\d{2}-\d{2}/.test(a.date ?? "") || typeof a.text !== "string") {
				errors.push('Each entry of annotations needs {"date": "2026-12-23", "text": "..."}.');
			}
		}
		if (f.environments.length > 1 && !f.splitEnvironments) {
			errors.push('Mixed environments: laptop and server CPU times differ 4 to 8 times and are never drawn on one axis. Pick one in filters.environments, or set "splitEnvironments": true to draw them as separate panels.');
		}
		if (spec.chart === "ratio" && !spec.baseline) errors.push('chart "ratio" needs a baseline, for example "baseline": "rust-axum".');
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

	function select(spec, data) {
		const f = spec.filters;
		const idle = METRICS[spec.metric].idle;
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
			[`metric ${spec.metric}`, (p) => p.metric === spec.metric],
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
		return marks.filter((m) => m.type === "note" || m.date > first).sort((a, b) => a.date.localeCompare(b.date));
	}

	const isRatio = (spec) => spec.chart === "ratio" || (spec.chart === "trend" && spec.baseline !== null);

	function drawn(spec, p) {
		if (spec.statistic === "cv") return { value: p.cv, low: p.cv, high: p.cv };
		const of = isRatio(spec) ? p.ratio : p;
		const [low, high] = spec.noise.band === "iqr" ? [of.q1, of.q3] : [of.min, of.max];
		return { value: isRatio(spec) ? of.value : of.median, low, high };
	}

	function query(given, data) {
		const { spec, errors } = normalize(given, data);
		const result = { spec, errors, warnings: [], panels: [] };
		if (errors.length) return result;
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
			if (spec.noise.sameSession) {
				const common = sessionsInCommon(spec, data, all);
				if (!common.length) {
					result.warnings.push(`${where}: no interleaved session measured all of the selected implementations together, so noise.sameSession hides this panel.`);
					continue;
				}
				pool = all.filter((p) => common.includes(p.run));
				if (spec.chart !== "trend") {
					const last = common.sort((a, b) => data.runs[a].time.localeCompare(data.runs[b].time)).at(-1);
					pool = pool.filter((p) => p.run === last);
				}
			}
			const runs = unique([...pool].sort(byTime(data)).map((p) => p.run));
			for (const run of runs.filter((r) => data.runs[r].superseded)) result.warnings.push(`${data.runs[run].id} is drawn hollow and unconnected. ${data.runs[run].note}`);
			let rows = spec.chart === "trend" ? [...pool].sort(byTime(data)) : latestPerImplementation(data, pool, spec.baseline);
			if (spec.baseline) rows = rows.map((p) => ({ ...p, ratio: against(data, p, pool, spec.baseline) }));
			if (spec.chart === "ratio" || (spec.chart === "trend" && spec.baseline)) {
				rows = rows.filter((p) => p.ratio && (p.impl !== spec.baseline || p.base));
				if (spec.chart === "trend") {
					if (rows.some((p) => p.ratio.crossSession)) result.warnings.push(`${where}: sessions that did not measure ${spec.baseline} are left out of the ratio trend.`);
					rows = rows.filter((p) => !p.ratio.crossSession);
				}
				if (!rows.length) {
					result.warnings.push(`${where}: nothing to compare with the baseline ${spec.baseline}.`);
					continue;
				}
				for (const p of rows) p.ratio = { ...p.ratio, ...stats(p.ratio.rounds), rounds: p.ratio.rounds, value: p.median / p.ratio.base.median };
				if (spec.chart === "ratio") rows.sort((a, b) => a.ratio.value - b.ratio.value);
				if (rows.some((p) => p.ratio.crossSession)) result.warnings.push(`${where}: some ratios compare two different sessions (marked "other session"), so treat small gaps as ties.`);
			} else if (spec.chart !== "trend") {
				const sign = spec.statistic === "cv" || METRICS[spec.metric].better !== "lower" ? -1 : 1;
				rows.sort((a, b) => sign * (drawn(spec, a).value - drawn(spec, b).value));
				if (unique(rows.map((p) => p.run)).length > 1) result.warnings.push(`${where}: rows come from different sessions; turn on noise.sameSession to compare only neighbours.`);
			}
			for (const impl of spec.filters.implementations) {
				const expected = !(spec.chart === "ratio" && impl === spec.baseline);
				if (expected && !rows.some((p) => p.impl === impl || p.impl.split(".")[0] === impl)) result.warnings.push(`${where}: no ${impl} results pass the filters.`);
			}
			result.panels.push({ environment, database, route: METRICS[spec.metric].idle ? "idle" : route, runs, rows, marks: marksFor(spec, data, runs, pool) });
		}
		result.warnings = unique(result.warnings);
		if (!result.panels.length) errors.push(`Nothing to draw. ${result.warnings.join(" ")}`);
		return result;
	}

	const scale = (metric) => (METRICS[metric].unit === "MB" ? 1e-6 : 1);

	function format(metric, value) {
		if (metric === "ok_share") return `${(value * 100).toFixed(2)}%`;
		const v = value * scale(metric);
		return v >= 1000 ? Math.round(v).toLocaleString("en-US") : v.toFixed(v < 10 ? 2 : 1);
	}

	return { CHARTS, ENVIRONMENTS, DATABASES, ROUTES, KINDS, BANDS, STATISTICS, METRICS, DEFAULTS, normalize, stats, query, format, scale, versionOf, allVersions, drawn, isRatio };
})();

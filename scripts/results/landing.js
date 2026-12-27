(() => {
	const View = globalThis.BenchView;
	const FILTERS = ["category", "project", "language", "metric-kind"];
	const unique = (xs) => [...new Set(xs)];

	const projectsOf = (root) => View.projectsOf(root).map((name) => View.datasetFor(root, name));

	const options = (root) => {
		const sets = projectsOf(root);
		return {
			category: root.categories.map((c) => c.id),
			project: View.projectsOf(root),
			language: unique(sets.flatMap((d) => d.runs.flatMap((r) => r.tags.languages))).sort(),
			"metric-kind": root.metricKinds.filter((kind) => sets.some((d) => d.runs.some((r) => r.tags.metrics.includes(kind)))),
		};
	};

	const link = (spec) => `#view=${encodeURIComponent(JSON.stringify(spec))}`;

	const newestOf = (data, rows) => rows.map((p) => data.runs[p.run].time).sort().at(-1);

	const caseless = (filters) => Object.fromEntries(Object.entries(filters).filter(([key]) => key !== "implementations"));

	function shaped(data, category, spec, language) {
		const filters = { ...(spec.filters ?? {}) };
		const tagged = language ? { ...caseless(filters), languages: [language] } : filters;
		const metric = spec.metric ?? data.defaults?.metric ?? View.DEFAULTS.metric;
		const answersTheQuestion = data.kinds[metric] === data.kinds[Object.values(data.categoryViews[category.id].views)[0].metric ?? data.defaults?.metric ?? View.DEFAULTS.metric];
		const title = answersTheQuestion ? category.question : `${category.title}: ${View.metricsOf(data)[metric].label}`;
		return { project: data.project, title, ...spec, filters: { ...tagged, categories: [category.id] } };
	}

	function chartsOf(data, category, language) {
		const runs = data.runs.filter((r) => r.category === category.id && r.kind === "compare" && (!language || r.tags.languages.includes(language)));
		const out = [];
		for (const suite of unique(runs.map((r) => r.database))) {
			const here = runs.filter((r) => r.database === suite);
			for (const kind of unique(here.flatMap((r) => r.tags.metrics))) {
				const has = (metric) => data.kinds[metric] === kind && data.series.some(([run, , , m]) => m === metric && here.includes(data.runs[run]));
				const metric = [...data.preferred, ...Object.keys(data.kinds)].find(has);
				if (!metric) continue;
				const latest = [...here].reverse().find((r) => data.series.some(([run, , , m]) => m === metric && data.runs[run] === r));
				const cases = data.cases ? { cases: [] } : {};
				out.push({ suite, kind, metric, spec: shaped(data, category, { metric, filters: { suites: [suite], environments: [latest.environment], ...cases } }, language) });
			}
		}
		return out;
	}

	const named = (data, p) => {
		const [base, experiment] = p.impl.split(".");
		const label = data.implementations[base].labels[p.suite] ?? base;
		const own = label.includes("pg-wire.ts") ? " (own driver)" : "";
		return `${experiment ? `${label} + ${experiment}` : label}${own}`;
	};

	function headline(root, spec, wantedCase) {
		const result = View.query(spec, root);
		if (result.errors.length) return null;
		const { data } = result;
		const panel = result.panels.find((p) => p.case === wantedCase) ?? result.panels[0];
		const newest = newestOf(data, panel.rows);
		const lower = View.metricsOf(data)[result.spec.metric].better === "lower";
		const rows = panel.rows.filter((p) => data.runs[p.run].time === newest && !p.failed).sort((a, b) => (lower ? a.median - b.median : b.median - a.median));
		if (!rows.length) return null;
		const [best, ...others] = rows;
		const line = data.runs[best.run].tieLine ?? 0;
		const tied = others.filter((p) => (lower ? p.min <= best.max : p.max >= best.min) || Math.abs(p.median / best.median - 1) < line);
		const { label, unit } = View.metricsOf(data)[result.spec.metric];
		const show = (p) => `${View.format(result.spec.metric, p.median, data)}${unit === "%" ? "%" : unit ? ` ${unit}` : ""}`;
		const next = others.find((p) => !tied.includes(p));
		return {
			name: named(data, best),
			value: show(best),
			metric: label,
			case: `${panel.suite} · ${panel.case}`,
			tied: tied.map((p) => named(data, p)),
			next: next ? { name: named(data, next), value: show(next) } : null,
			date: newest.slice(0, 10),
		};
	}

	function entry(root, data, category, filters) {
		const { language, "metric-kind": kind } = filters;
		const given = data.categoryViews[category.id];
		if (!given) return null;
		const charts = chartsOf(data, category, language).filter((c) => !kind || c.kind === kind);
		const chosen = given.views[kind ?? Object.keys(given.views)[0]];
		const candidates = [...(chosen ? [shaped(data, category, chosen, language)] : []), ...charts.map((c) => c.spec)];
		for (const spec of candidates) {
			const found = headline(root, spec, given.headlineCase);
			if (!found) continue;
			const listed = charts.filter((c) => !View.query(c.spec, root).errors.length);
			return { project: data.project, headline: found, caveat: given.caveat ?? "", spec, href: link(spec), charts: listed.map((c) => ({ label: `${c.suite} · ${c.kind}`, spec: c.spec, href: link(c.spec) })) };
		}
		return null;
	}

	function landing(root, filters = {}) {
		const valid = options(root);
		const errors = [];
		for (const [key, value] of Object.entries(filters)) {
			if (!FILTERS.includes(key)) errors.push(`Unknown filter "${key}". Valid filters: ${FILTERS.join(", ")}.`);
			else if (!valid[key].includes(value)) errors.push(`Unknown ${key} "${value}". Valid values: ${valid[key].join(", ")}.`);
		}
		if (errors.length) return { errors, options: valid, cards: [] };
		const narrowed = Boolean(filters.project || filters.language || filters["metric-kind"]);
		const cards = root.categories.filter((c) => !filters.category || c.id === filters.category).map((category) => {
			const entries = projectsOf(root)
				.filter((data) => !filters.project || data.project === filters.project)
				.map((data) => entry(root, data, category, filters))
				.filter(Boolean);
			return { category: category.id, title: category.title, question: category.question, entries };
		}).filter((card) => card.entries.length || !narrowed).sort((a, b) => Boolean(b.entries.length) - Boolean(a.entries.length));
		return { errors, options: valid, cards };
	}

	const standing = ({ tied, next }) => {
		const also = tied.length ? ` Tied with ${tied.slice(0, 2).join(" and ")}${tied.length > 2 ? ` and ${tied.length - 2} more` : ""}.` : "";
		const then = next ? ` Next: ${next.name}, ${next.value}.` : "";
		return `${also}${then}`;
	};

	const sentence = (headline) => `${headline.name}: ${headline.value} (${headline.metric}).${standing(headline)}`;

	View.FILTERS = FILTERS;
	View.landing = landing;
	View.sentence = sentence;
	View.standing = standing;
})();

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

	const unequalIn = (run, metric) => (run.unequal ?? []).find((u) => !u.metrics || u.metrics.includes(metric));

	function shaped(data, category, spec, language, everyImplementation = false) {
		const filters = { ...(spec.filters ?? {}) };
		const tagged = language ? { ...(everyImplementation ? caseless(filters) : filters), languages: [language] } : filters;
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

	function withoutPartialRuns(root, spec) {
		const result = View.query(spec, root);
		if (result.errors.length || !result.data.runs.some((r) => r.partial)) return result;
		const runs = result.data.runs.filter((r) => !r.partial).map((r) => r.id);
		return View.query({ ...spec, filters: { ...spec.filters, runs } }, root);
	}

	function headline(root, spec, wantedCase) {
		const result = withoutPartialRuns(root, spec);
		if (result.errors.length) return null;
		const { data } = result;
		const wanted = result.panels.find((p) => p.case === wantedCase) ?? result.panels[0];
		const panels = result.panels.filter((p) => p.environment === wanted.environment && p.suite === wanted.suite && p.case === wanted.case);
		const lower = View.metricsOf(data)[result.spec.metric].better === "lower";
		const fair = panels.flatMap((p) => p.rows).filter((p) => !unequalIn(data.runs[p.run], result.spec.metric) && !p.failed && !named(data, p).includes("seccomp off"));
		const newest = newestOf(data, fair);
		const rows = fair.filter((p) => data.runs[p.run].time === newest).sort((a, b) => (lower ? a.median - b.median : b.median - a.median));
		if (!rows.length) return null;
		const [best, ...others] = rows;
		const line = data.runs[best.run].tieLine ?? 0;
		const tied = others.filter((p) => (lower ? p.min <= best.max : p.max >= best.min) || Math.abs(p.median / best.median - 1) < line);
		const { label, unit } = View.metricsOf(data)[result.spec.metric];
		const show = (p) => `${View.format(result.spec.metric, p.median, data)}${unit === "%" ? "%" : unit ? ` ${unit}` : ""}`;
		const next = others.find((p) => !tied.includes(p));
		return {
			name: named(data, best),
			run: data.runs[best.run].id,
			metricId: result.spec.metric,
			version: View.versionName(data, best.version),
			value: show(best),
			metric: label,
			case: `${wanted.suite} · ${wanted.case}`,
			tied: tied.map((p) => named(data, p)),
			next: next ? { name: named(data, next), value: show(next), version: View.versionName(data, next.version) } : null,
			date: newest.slice(0, 10),
		};
	}

	function entry(root, data, category, filters) {
		const { language, "metric-kind": kind } = filters;
		const given = data.categoryViews[category.id];
		if (!given) return null;
		const charts = chartsOf(data, category, language).filter((c) => !kind || c.kind === kind);
		const chosen = given.views[kind ?? Object.keys(given.views)[0]];
		const own = chosen ? [shaped(data, category, chosen, language), ...(language ? [shaped(data, category, chosen, language, true)] : [])] : [];
		const listed = charts.filter((c) => !View.query(c.spec, root).errors.length).map((c) => ({ label: `${c.suite} · ${c.kind}`, spec: c.spec, href: link(c.spec) }));
		const shown = (spec) => ({ project: data.project, caveat: given.caveats?.[data.kinds[spec?.metric]] ?? given.caveat, charts: listed });
		for (const spec of [...own, ...charts.map((c) => c.spec)]) {
			const found = headline(root, spec, given.headlineCase);
			if (found) return { ...shown(spec), headline: found, spec, href: link(spec) };
		}
		const unequal = data.runs.filter((r) => r.category === category.id).flatMap((r) => r.unequal ?? [])[0];
		return unequal && listed.length ? { ...shown(), headline: null, reason: [unequal.text, given.waiting].filter(Boolean).join(" ") } : null;
	}

	function unfair(root, cards) {
		const problems = [];
		for (const card of cards) {
			for (const { project, headline: shown, caveat } of card.entries) {
				const where = `${card.category} (${project})`;
				if (!caveat) problems.push(`${where}: the card has no caveat.`);
				if (!shown) continue;
				const run = View.datasetFor(root, project).runs.find((r) => r.id === shown.run);
				if (unequalIn(run, shown.metricId)) problems.push(`${where}: the headline comes from ${shown.run}, which is marked unequal for ${shown.metricId}.`);
				if (shown.version.endsWith("unrecorded")) problems.push(`${where}: the headline has no version.`);
			}
		}
		return problems;
	}

	function headlineProblems(root) {
		const single = Object.entries(options(root)).flatMap(([key, values]) => values.map((value) => ({ [key]: value })));
		return unique([{}, ...single].flatMap((filters) => unfair(root, landing(root, filters).cards)));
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

	const versions = ({ version, next }) => (next && next.version !== version ? `${version}, against ${next.version}` : version);

	const sentence = (headline) => `${headline.name}: ${headline.value} (${headline.metric}).${standing(headline)}`;

	View.FILTERS = FILTERS;
	View.landing = landing;
	View.sentence = sentence;
	View.standing = standing;
	View.versionsShown = versions;
	View.unfair = unfair;
	View.headlineProblems = headlineProblems;
})();

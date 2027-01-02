(() => {
	const View = globalThis.BenchView;
	const root = globalThis.DATA;
	let data = root;
	const NS = "http://www.w3.org/2000/svg";
	const $ = (id) => document.getElementById(id);
	const clone = (x) => JSON.parse(JSON.stringify(x));
	const get = (object, path) => path.split(".").reduce((o, k) => o?.[k], object);
	const set = (object, path, value) => {
		const keys = path.split(".");
		keys.slice(0, -1).reduce((o, k) => (o[k] ??= {}), object)[keys.at(-1)] = value;
	};
	const fill = (spec) => View.normalize(spec, root).spec;

	function el(tag, attributes = {}, ...children) {
		const node = tag.startsWith("svg:") ? document.createElementNS(NS, tag.slice(4)) : document.createElement(tag);
		for (const [key, value] of Object.entries(attributes)) {
			if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
			else if (value !== null && value !== undefined && value !== false) node.setAttribute(key, value === true ? "" : value);
		}
		node.append(...children.flat().filter((c) => c !== null && c !== undefined));
		return node;
	}

	let spec;
	let given;
	let loadError = "";

	const environmentName = (environment) => data.machines?.[environment] ?? { server: "server (Hetzner)", laptop: "laptop" }[environment];
	const metricNames = () => Object.keys(View.metricsOf(data));
	const name = (id) => View.nameOf(data, id);
	const version = (p) => View.versionName(data, p.version);
	const projectName = (project) => View.nameOf(View.datasetFor(root, project), project);
	let controls = [];
	const controlsFor = (versions, languages, implementations) => [
		{ path: "project", label: "Project", options: View.projectsOf(root), text: projectName },
		{ path: "chart", label: "Chart", options: View.CHARTS },
		{ path: "metric", label: "Metric", options: metricNames(), text: (m) => View.metricsOf(data)[m].label },
		{ path: "yMetric", label: "Up", options: metricNames(), text: (m) => View.metricsOf(data)[m].label, only: () => spec.chart === "scatter" },
		{ path: "statistic", label: "Draw", options: View.STATISTICS, text: (s) => (s === "cv" ? "spread (CV)" : "median") },
		{ path: "baseline", label: "Baseline", options: ["", ...implementations], text: (v) => (v ? name(v) : "none") },
		{ group: "Environment", items: [
			{ path: "filters.environments", checks: View.ENVIRONMENTS, text: environmentName },
			{ path: "filters.splitEnvironments", label: "Draw both as separate panels", check: true },
		] },
		{ group: data.suites ? "Suite and case" : "Database and route", items: [
			{ path: "filters.suites", checks: View.suitesOf(data), hint: data.suites ? "None ticked means all." : null },
			{ path: "filters.cases", checks: View.casesOf(data), hint: data.cases ? "None ticked means all." : null },
		] },
		{ group: "Implementations", items: [{ path: "filters.implementations", checks: implementations, text: name, hint: "None ticked means all." }] },
		{ group: "Language and kind", items: [{ path: "filters.languages", checks: languages, hint: "None ticked means all." }, { path: "filters.kinds", checks: View.KINDS }] },
		{ group: "Category", items: [{ path: "filters.categories", checks: View.categoriesOf(data), hint: "None ticked means all." }] },
		{ group: "Versions", items: [{ path: "filters.versions", checks: versions, text: (v) => View.versionName(data, v), hint: "None ticked means all." }] },
		{ group: "Dates and runs", items: [
			{ path: "filters.from", label: "From", date: true },
			{ path: "filters.to", label: "To", date: true },
			{ path: "filters.runs", checks: data.runs.map((r) => r.id), hint: "None ticked means all." },
		] },
		{ group: "Noise", items: [
			{ path: "noise.minRounds", label: "At least this many rounds", number: true },
			{ path: "noise.maxCv", label: "Hide spread (CV) above", slider: true },
			{ path: "noise.sameSession", label: "Same session only (interleaved)", check: true },
			{ path: "noise.band", label: "Spread band", options: View.BANDS, text: (b) => (b === "iqr" ? "middle half (IQR)" : "min to max") },
		] },
		{ group: "Highlight and notes", items: [
			{ path: "highlight", checks: implementations, text: name },
			{ path: "marks.harness", label: "Mark harness changes", check: true },
			{ path: "marks.versions", label: "Mark version bumps", check: true },
			{ path: "annotations", label: "Notes, one per line: 2026-12-23 | text", notes: true },
			{ path: "title", label: "Title", text: true },
			{ path: "answer", label: "Answer", area: true },
		] },
	];

	function change(path, value) {
		if (path === "project") {
			use({ project: value });
			history.replaceState(null, "", `#view=${encodeURIComponent(JSON.stringify(given))}`);
			return;
		}
		if (path === "filters.suites") delete given.filters?.databases;
		if (path === "filters.cases") delete given.filters?.routes;
		set(given, path, value);
		if (path === "chart" && value === "scatter") {
			delete given.baseline;
			delete given.statistic;
		}
		spec = fill(given);
		history.replaceState(null, "", `#view=${encodeURIComponent(JSON.stringify(given))}`);
		draw();
	}

	function control(c) {
		if (c.group) return el("details", { "data-group": c.group, ontoggle: (e) => place(e.target) }, el("summary", {}, c.group), el("div", { class: "menu" }, c.items.map(control)));
		const value = get(spec, c.path);
		if (c.checks) {
			const boxes = c.checks.map((option) => el("label", { class: "check" }, el("input", {
				type: "checkbox", "data-path": c.path, value: option, checked: value.includes(option),
				onchange: (e) => change(c.path, e.target.checked ? [...get(spec, c.path), option] : get(spec, c.path).filter((x) => x !== option)),
			}), c.text?.(option) ?? option));
			return el("div", {}, c.hint ? el("div", { class: "hint" }, c.hint) : null, boxes, el("hr"));
		}
		if (c.check) return el("label", { class: "check" }, el("input", { type: "checkbox", "data-path": c.path, checked: value, onchange: (e) => change(c.path, e.target.checked) }), c.label);
		let input;
		const attributes = { "data-path": c.path };
		if (c.options) {
			input = el("select", { ...attributes, onchange: (e) => change(c.path, e.target.value || null) },
				c.options.map((o) => el("option", {
					value: o, selected: (value ?? "") === o, disabled: c.path === "chart" && o === "trend" && value !== "trend" && !result.trendable,
				}, c.path === "chart" && o === "trend" && !result.trendable ? "trend (needs 2+ sessions)" : c.text?.(o) ?? o)));
		} else if (c.date) input = el("input", { ...attributes, type: "date", value: value ?? "", onchange: (e) => change(c.path, e.target.value || null) });
		else if (c.number) input = el("input", { ...attributes, type: "number", min: 1, step: 1, value, onchange: (e) => change(c.path, Math.max(1, Math.round(Number(e.target.value) || 1))) });
		else if (c.slider) {
			const shown = el("span", {}, value === null ? "no limit" : `${value}%`);
			input = el("span", {}, el("input", {
				...attributes, type: "range", min: 0.5, max: 25, step: 0.5, value: value ?? 25,
				onchange: (e) => change(c.path, Number(e.target.value) >= 25 ? null : Number(e.target.value)),
			}), " ", shown);
		} else if (c.notes) {
			input = el("textarea", { ...attributes, rows: 3, onchange: (e) => change(c.path, e.target.value.split("\n").filter((l) => l.trim()).map((line) => {
				const [date, ...text] = line.split("|");
				return { date: date.trim(), text: text.join("|").trim() };
			})) }, value.map((a) => `${a.date} | ${a.text}`).join("\n"));
		} else if (c.area) input = el("textarea", { ...attributes, rows: 3, onchange: (e) => change(c.path, e.target.value) }, value);
		else input = el("input", { ...attributes, type: "text", value, onchange: (e) => change(c.path, e.target.value) });
		return el("label", {}, typeof c.label === "string" ? c.label : null, input);
	}

	function place(details) {
		if (!details.open) return;
		const menu = details.querySelector(".menu");
		menu.style.left = "0px";
		const { left, right } = menu.getBoundingClientRect();
		const over = right - (document.documentElement.clientWidth - 8);
		if (over > 0) menu.style.left = `${-Math.min(over, left - 8)}px`;
	}

	function drawControls() {
		const open = new Set([...document.querySelectorAll("#controls details[open]")].map((d) => d.dataset.group));
		const focused = document.activeElement?.closest?.("#controls") ? [document.activeElement.dataset.path, document.activeElement.value] : null;
		$("controls").replaceChildren(...controls.filter((c) => !c.only || c.only()).map(control));
		for (const d of document.querySelectorAll("#controls details")) {
			d.open = open.has(d.dataset.group);
			place(d);
		}
		if (focused) [...document.querySelectorAll("#controls [data-path]")].find((n) => n.dataset.path === focused[0] && (n.type !== "checkbox" || n.value === focused[1]))?.focus();
	}

	const commitLink = (run) => el("a", { href: `https://github.com/${run.repo ?? data.repo}/commit/${run.commit}`, target: "_blank", rel: "noopener" }, run.commit);
	const metric = (id) => View.metricsOf(data)[id];
	const show = (value) => View.format(spec.metric, value, data);
	const unit = () => metric(spec.metric).unit;
	const cv = (p) => (p.summary ? "–" : `${p.cv.toFixed(1)}%`);
	const axisText = (panel, value) => {
		if (spec.statistic === "cv") return `${Number(value.toFixed(1))}%`;
		return panel.against ? `×${Number(value.toFixed(2))}` : show(value);
	};
	const what = (panel) => {
		if (spec.statistic === "cv") return `${metric(spec.metric).label}, spread (CV)`;
		if (panel.against) return `${metric(spec.metric).label}, × ${View.ratioName(spec, panel, data)}`;
		return `${metric(spec.metric).label}${unit() ? ` (${unit()})` : ""}`;
	};
	const showUp = (value) => View.format(spec.yMetric, value, data);
	const unitUp = () => metric(spec.yMetric).unit;
	const titled = (id) => `${metric(id).label}${metric(id).unit ? ` (${metric(id).unit})` : ""}`;
	const label = (p) => View.rowName(data, p.impl);
	const longLabel = (p) => {
		const [base, experiment] = p.impl.split(".");
		const droppedMark = experiment && data.experimental?.includes(base) && !data.experimental.includes(p.impl);
		return droppedMark ? label(p) : data.implementations[base].labels[p.suite] ?? name(p.impl);
	};
	const runTime = (run) => data.runs[run].time.slice(5).replace("T", " ");
	const day = (run) => data.runs[run].time.slice(5, 10);
	const seccompOff = (p) => Boolean(data.seccompOff?.includes(p.impl.split(".")[0]));
	const shortLabel = (p) => label(p).replace(` (${View.NOT_LIKE_FOR_LIKE})`, "");
	const highlighted = (p) => spec.highlight.includes(p.impl) || spec.highlight.includes(p.impl.split(".")[0]);
	const ratioValue = (p) => `×${(p.median / p.ratio.base.median).toFixed(2)}`;
	const hollowRun = (p) => !data.runs[p.run].interleaved || data.runs[p.run].superseded;

	function details(p) {
		const run = data.runs[p.run];
		const lines = [
			el("b", {}, `${longLabel(p)}${p.impl.includes(".") ? ` (${label(p)})` : ""}`),
			seccompOff(p) ? el("div", {}, `Best case, ${View.NOT_LIKE_FOR_LIKE}: a looser container security setting than other rows get.`) : null,
			el("div", {}, `${show(p.median)} ${unit()} median · ${show(p.min)}–${show(p.max)} · IQR ${show(p.q1)}–${show(p.q3)} · CV ${cv(p)}`),
			p.y ? el("div", {}, `${metric(spec.yMetric).label}: ${showUp(p.y.median)} ${unitUp()} median · ${showUp(p.y.min)}–${showUp(p.y.max)} · ${p.y.n} rounds`) : null,
			p.failed ? el("div", { class: "error" }, "Failed in this run: see the notes under the chart.") : null,
			el("div", {}, `${version(p)} · ${p.n} rounds · ${environmentName(p.environment)} · ${p.suite} ${p.case}`),
			el("div", {}, `${run.time.replace("T", " ")} · commit `, commitLink(run), run.interleaved ? "" : " · not interleaved", run.superseded ? " · superseded" : "", run.reconstructed ? " · metadata reconstructed from git" : ""),
		];
		if (p.ratio) lines.push(el("div", {}, `${ratioValue(p)} of ${p.base ? "its own base" : name(spec.baseline)}${p.ratio.crossSession ? ` (other session, ${day(p.ratio.baseRun)})` : ""}`));
		if (run.note) lines.push(el("div", {}, run.note));
		return lines.filter(Boolean);
	}

	let pinned = null;
	function tip(node, event, p) {
		const box = $("tooltip");
		box.replaceChildren(...details(p));
		box.hidden = false;
		const at = event.clientX ? [event.clientX, event.clientY] : (({ left, bottom }) => [left, bottom])(node.getBoundingClientRect());
		box.style.left = `${Math.max(8, Math.min(at[0] + 14, document.documentElement.clientWidth - box.offsetWidth - 8))}px`;
		box.style.top = `${Math.max(8, Math.min(at[1] + 14, window.innerHeight - box.offsetHeight - 8))}px`;
	}
	const unpin = () => {
		pinned = null;
		$("tooltip").hidden = true;
		$("tooltip").className = "";
	};

	function hover(p, ...marks) {
		const node = el("svg:g", {
			class: "hit", role: "button", tabindex: -1,
			"aria-label": `${label(p)}, ${show(p.median)} ${unit()}${p.y ? `, ${showUp(p.y.median)} ${unitUp()}` : ""}${p.failed ? ", failed" : ""}${p.ratio ? `, ${ratioValue(p)}` : ""}, ${data.runs[p.run].time.replace("T", " ")}, ${version(p)}`,
		}, marks);
		const open = (e) => { if (!pinned) tip(node, e, p); };
		const close = () => { if (!pinned) $("tooltip").hidden = true; };
		const pin = (e) => {
			e.stopPropagation();
			pinned = node;
			$("tooltip").className = "pinned";
			tip(node, e, p);
		};
		for (const [type, handler] of [["pointerenter", open], ["pointerleave", close], ["focus", open], ["blur", close], ["click", pin], ["keydown", (e) => {
			if (e.key !== "Enter" && e.key !== " ") return;
			e.preventDefault();
			pin(e);
			$("tooltip").querySelector("a")?.focus();
		}]]) node.addEventListener(type, handler);
		return node;
	}

	function roving(svg) {
		const points = [...svg.querySelectorAll(".hit")];
		points[0]?.setAttribute("tabindex", "0");
		svg.addEventListener("keydown", (e) => {
			const at = points.indexOf(e.target);
			const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: points.length - 1 }[e.key];
			if (at < 0 || to === undefined) return;
			e.preventDefault();
			const next = points[Math.max(0, Math.min(points.length - 1, to))];
			points[at].setAttribute("tabindex", "-1");
			next.setAttribute("tabindex", "0");
			next.focus();
		});
		return svg;
	}

	const chartSvg = (width, height, name) => el("svg:svg", {
		viewBox: `0 0 ${width} ${height}`, width, height, role: "group", "aria-label": `${name}. Arrow keys move between points.`,
	});
	const text = (x, y, content, extra = {}) => el("svg:text", { x, y, ...extra }, content);
	const line = (x1, y1, x2, y2, cls, extra = {}) => el("svg:line", { x1, y1, x2, y2, class: cls, ...extra });
	const dot = (x, y, color, hollow, r = 4.5) => el("svg:circle", {
		cx: x, cy: y, r, class: hollow ? "point hollow" : "point", style: hollow ? `fill:var(--surface);stroke:${color}` : `fill:${color}`,
	});

	function ticks(low, high, count = 5) {
		const raw = (high - low || Math.abs(high) || 1) / count;
		const magnitude = 10 ** Math.floor(Math.log10(raw));
		const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= raw);
		const out = [];
		for (let t = Math.floor(low / step) * step; t < high + step; t += step) out.push(Number(t.toPrecision(12)));
		return out;
	}

	const moment = (time) => Date.parse(`${time.length > 10 ? time.slice(0, 16) : `${time}T00:00`}:00Z`);

	function markLines(marks, x, top, bottom) {
		const clusters = [];
		for (const { at, number, mark } of marks) {
			const last = clusters.at(-1);
			if (last && at - last.at < 18) last.items.push({ number, mark });
			else clusters.push({ at, items: [{ number, mark }] });
		}
		return clusters.flatMap(({ at, items }) => [
			line(at, top, at, bottom, `mark ${items[0].mark.type}`),
			el("svg:text", { x: at, y: 11, "text-anchor": "middle" }, items.length > 1 ? `${items[0].number}–${items.at(-1).number}` : String(items[0].number),
				el("svg:title", {}, items.map((i) => i.mark.text).join(". "))),
		]);
	}

	function trendChart(panel, series, colors, domain, width, height) {
		const margin = { left: 48, right: 14, top: 18, bottom: 22 };
		const times = panel.runs.map((run) => moment(data.runs[run].time));
		const [first, last] = [Math.min(...times), Math.max(...times)];
		const inner = width - margin.left - margin.right - 16;
		const x = (time) => margin.left + 8 + (last === first ? inner / 2 : ((time - first) / (last - first)) * inner);
		const at = (run) => x(moment(data.runs[run].time));
		const grid = ticks(domain[0], domain[1], 4);
		const y = (v) => height - margin.bottom - ((v - grid[0]) / (grid.at(-1) - grid[0])) * (height - margin.top - margin.bottom);
		const svg = chartSvg(width, height, `Trend: ${what(panel)}`);
		for (const t of grid) svg.append(line(margin.left, y(t), width - margin.right, y(t), t === (panel.against ? 1 : 0) ? "axis" : "grid"), text(margin.left - 6, y(t) + 4, axisText(panel, t), { "text-anchor": "end" }));
		const oneDay = 86400000;
		const days = [];
		for (let t = Math.ceil(first / oneDay) * oneDay; t <= last; t += oneDay) days.push(t);
		const labels = days.length > 1 ? days : [first, last];
		const sameDay = new Date(first).toISOString().slice(0, 10) === new Date(last).toISOString().slice(0, 10);
		let drawnTo = -Infinity;
		for (const t of labels) {
			const iso = new Date(t).toISOString();
			svg.append(line(x(t), height - margin.bottom, x(t), height - margin.bottom + 4, "axis"));
			if (x(t) - drawnTo < 44) continue;
			drawnTo = x(t);
			svg.append(text(x(t), height - 5, sameDay ? iso.slice(11, 16) : iso.slice(5, 10), { "text-anchor": "middle" }));
		}
		const inPlot = panel.marks.map((mark, i) => ({ mark, number: i + 1, at: x(moment(mark.date)) }))
			.filter(({ mark }) => !mark.after && moment(mark.date) >= first);
		svg.append(...markLines(inPlot, x, margin.top, height - margin.bottom));
		for (const [impl, points] of series) {
			const color = colors.get(impl);
			const emphasis = spec.highlight.length && !highlighted(points[0]) ? 0.45 : 1;
			const group = el("svg:g", { opacity: emphasis });
			const connected = new Map();
			for (const p of points.filter((q) => !hollowRun(q))) {
				const harness = View.lineage(data.runs[p.run]);
				if (!connected.has(harness)) connected.set(harness, []);
				connected.get(harness).push(p);
			}
			for (const chain of [...connected.values()].filter((c) => c.length > 1)) {
				const upper = chain.map((p) => `${at(p.run)},${y(View.drawn(spec, p).high)}`);
				const lower = chain.map((p) => `${at(p.run)},${y(View.drawn(spec, p).low)}`).reverse();
				group.append(el("svg:polygon", { points: [...upper, ...lower].join(" "), style: `fill:${color};opacity:0.14` }));
				group.append(el("svg:polyline", { points: chain.map((p) => `${at(p.run)},${y(View.drawn(spec, p).value)}`).join(" "), style: `fill:none;stroke:${color};stroke-width:${highlighted(points[0]) ? 3 : 2}` }));
			}
			for (const p of points) {
				const { value, low, high } = View.drawn(spec, p);
				group.append(line(at(p.run), y(low), at(p.run), y(high), "", { style: `stroke:${color};stroke-width:2;opacity:0.55` }));
				group.append(hover(p, el("svg:circle", { cx: at(p.run), cy: y(value), r: 12, class: "target" }), dot(at(p.run), y(value), color, hollowRun(p))));
			}
			svg.append(group);
		}
		return roving(svg);
	}

	function trend(panel, width) {
		const series = new Map();
		for (const p of panel.rows) {
			if (!series.has(p.impl)) series.set(p.impl, []);
			series.get(p.impl).push(p);
		}
		const all = panel.rows.map((p) => View.drawn(spec, p));
		const high = Math.max(...all.map((d) => d.high));
		const domain = panel.against ? [Math.min(1, ...all.map((d) => d.low)) * 0.95, Math.max(1, high)] : [0, high];
		const names = [...series.keys()].sort();
		if (names.length <= 8) {
			const colors = new Map(names.map((impl, i) => [impl, `var(--s${i + 1})`]));
			return [
				names.length > 1 ? el("div", { class: "legend" }, names.map((impl) => el("span", {}, el("i", { style: `background:${colors.get(impl)}` }), label(series.get(impl)[0])))) : null,
				trendChart(panel, series, colors, domain, width, width < 640 ? 240 : 320),
			];
		}
		names.sort((a, b) => highlighted(series.get(b)[0]) - highlighted(series.get(a)[0]) || View.drawn(spec, series.get(a).at(-1)).value - View.drawn(spec, series.get(b).at(-1)).value);
		const columns = Math.max(1, Math.floor((width + 12) / 262));
		const cell = Math.floor((width - (columns - 1) * 12) / columns);
		return [el("p", { class: "hint" }, "More than 8 implementations: one small chart each, all on the same scale."), el("div", { class: "multiples", style: `grid-template-columns:repeat(${columns},${cell}px)` }, names.map((impl) => {
			const colors = new Map([[impl, highlighted(series.get(impl)[0]) ? "var(--s2)" : "var(--s1)"]]);
			return el("div", {}, el("h3", { class: highlighted(series.get(impl)[0]) ? "strong" : null }, label(series.get(impl)[0])),
				trendChart(panel, new Map([[impl, series.get(impl)]]), colors, domain, cell, 170));
		}))];
	}

	function rowsChart(panel, width) {
		const rows = panel.rows;
		const kind = panel.chart;
		const ratio = kind === "ratio";
		const narrow = width < 640;
		const [left, right] = narrow ? [8, 8] : [250, 150];
		const step = narrow ? 54 : 34;
		const heightOf = (p) => step + (seccompOff(p) ? 13 : 0);
		const tops = rows.map((_, i) => rows.slice(0, i).reduce((sum, p) => sum + heightOf(p), 4));
		const height = rows.reduce((sum, p) => sum + heightOf(p), 30);
		const extent = rows.flatMap((p) => {
			const d = View.drawn(spec, p);
			return kind === "distribution" ? [p.min, p.max] : [d.low, d.high, d.value, ratio ? 1 : 0];
		});
		const low = ratio || kind === "distribution" ? Math.min(...extent) * 0.95 : 0;
		const grid = ticks(low, Math.max(...extent), Math.max(2, Math.floor((width - left - right) / 90)));
		const x = (v) => left + ((v - grid[0]) / (grid.at(-1) - grid[0])) * (width - left - right);
		const svg = chartSvg(width, height, `${kind}: ${what(panel)}`);
		grid.forEach((t, i) => {
			const anchor = narrow && i === 0 ? "start" : narrow && i === grid.length - 1 ? "end" : "middle";
			svg.append(line(x(t), 4, x(t), height - 22, "grid"), text(x(t), height - 8, axisText(panel, t), { "text-anchor": anchor }));
		});
		if (ratio) svg.append(line(x(1), 4, x(1), height - 22, "axis", { style: "stroke:var(--ink-2);stroke-width:2" }));
		rows.forEach((p, i) => {
			const top = tops[i];
			const y = top + (narrow ? 40 : 15) + (narrow && seccompOff(p) ? 13 : 0);
			const strong = highlighted(p);
			const tie = View.isTie(spec, p);
			let color = strong ? "var(--s2)" : "var(--s1)";
			if (ratio) {
				const worse = metric(spec.metric).better === "lower" ? p.ratio.value > 1 : p.ratio.value < 1;
				color = tie ? "var(--tie)" : worse ? "var(--s8)" : "var(--s1)";
			}
			let value = `${show(p.median)} ${unit()}`;
			if (spec.statistic === "cv") value = `CV ${cv(p)}`;
			if (ratio) value = `${ratioValue(p)}${tie ? " tie" : ""}${p.ratio.crossSession ? (narrow ? " other" : " other session") : ""}`;
			const nameClass = strong ? "name strong" : "name";
			const meta = `${p.failed ? "FAILED · " : ""}${day(p.run)} · ${version(p)}${p.ratio?.crossSession ? ` · base ${day(p.ratio.baseRun)}` : ""}`;
			if (narrow) svg.append(text(0, top + 12, shortLabel(p), { class: nameClass }), text(0, top + 26, meta, { class: "meta" }), text(width, top + 12, value, { "text-anchor": "end", class: nameClass }));
			else svg.append(text(left - 12, top + 13, shortLabel(p), { "text-anchor": "end", class: nameClass }), text(left - 12, top + 26, meta, { "text-anchor": "end", class: "meta" }), text(width - right + 10, y + 4, value, { class: nameClass }));
			if (seccompOff(p)) svg.append(text(narrow ? 0 : left - 12, top + 39, View.NOT_LIKE_FOR_LIKE, { "text-anchor": narrow ? "start" : "end", class: "meta strong" }));
			const { value: center, low: from, high: to } = View.drawn(spec, p);
			const marks = [el("svg:rect", { x: left - 6, y: y - 12, width: width - left - right + 12, height: 24, class: "target" })];
			if (kind === "distribution") {
				marks.push(...p.values.map((v, j) => el("svg:circle", { cx: x(v), cy: y + ((j % 3) - 1) * 3, r: 3, style: `fill:${color};opacity:0.55` })));
				marks.push(line(x(p.median), y - 8, x(p.median), y + 8, "", { style: "stroke:var(--ink);stroke-width:2" }));
			} else {
				const whisker = { style: `stroke:${color};stroke-width:2;opacity:0.6` };
				marks.push(line(x(from), y, x(to), y, "", whisker), line(x(from), y - 4, x(from), y + 4, "", whisker), line(x(to), y - 4, x(to), y + 4, "", whisker));
				marks.push(dot(x(center), y, color, hollowRun(p) || p.ratio?.crossSession, 5));
			}
			svg.append(hover(p, ...marks));
		});
		roving(svg);
		if (!ratio) return [svg];
		const better = metric(spec.metric).better;
		return [el("p", { class: "hint" }, `×1 is ${View.ratioName(spec, panel, data)}; ${better} is better. Blue is better, red is worse, grey is a range that includes ×1: a tie. Hollow marks compare different sessions, or come from a run that was not interleaved.`), svg];
	}

	function scatterChart(panel, width) {
		const height = width < 640 ? 360 : 460;
		const margin = { left: 48, right: 16, top: 26, bottom: 36 };
		const across = ticks(0, Math.max(...panel.rows.map((p) => View.range(spec, p)[1])), width < 640 ? 4 : 8);
		const up = ticks(0, Math.max(...panel.rows.map((p) => View.range(spec, p.y)[1])), 6);
		const x = (v) => margin.left + (v / across.at(-1)) * (width - margin.left - margin.right);
		const y = (v) => height - margin.bottom - (v / up.at(-1)) * (height - margin.top - margin.bottom);
		const svg = chartSvg(width, height, `${titled(spec.yMetric)} against ${titled(spec.metric)}`);
		for (const t of across) svg.append(line(x(t), margin.top, x(t), height - margin.bottom, "grid"), text(x(t), height - margin.bottom + 14, show(t), { "text-anchor": t === across.at(-1) ? "end" : "middle" }));
		for (const t of up) svg.append(line(margin.left, y(t), width - margin.right, y(t), "grid"), text(margin.left - 6, y(t) + 4, showUp(t), { "text-anchor": "end" }));
		svg.append(text(0, 12, titled(spec.yMetric), { class: "meta" }), text(width - margin.right, height - 4, titled(spec.metric), { class: "meta", "text-anchor": "end" }));
		const taken = panel.rows.map((p) => ({ left: x(p.median) - 5, right: x(p.median) + 5, top: y(p.y.median) - 5, bottom: y(p.y.median) + 5 }));
		const clear = (box) => box.left >= margin.left && box.right <= width && box.top >= margin.top - 8 && box.bottom <= height - margin.bottom
			&& !taken.some((t) => box.left < t.right && box.right > t.left && box.top < t.bottom && box.bottom > t.top);
		const names = [];
		for (const p of [...panel.rows].sort((a, b) => seccompOff(b) - seccompOff(a) || highlighted(b) - highlighted(a) || Boolean(b.failed) - Boolean(a.failed))) {
			const [cx, cy, wide] = [x(p.median), y(p.y.median), label(p).length * 6.6];
			const spot = [[cx + 8, cy + 4, "start"], [cx - 8, cy + 4, "end"], [cx, cy - 9, "middle"], [cx, cy + 17, "middle"]].map(([at, base, anchor]) => {
				const left = anchor === "start" ? at : anchor === "end" ? at - wide : at - wide / 2;
				return { at, base, anchor, box: { left, right: left + wide, top: base - 10, bottom: base + 3 } };
			}).find((s) => clear(s.box));
			if (!spot) continue;
			taken.push(spot.box);
			names.push(text(spot.at, spot.base, label(p), { class: highlighted(p) ? "meta strong" : "meta", "text-anchor": spot.anchor }));
		}
		for (const p of panel.rows) {
			const color = p.failed ? "var(--s8)" : highlighted(p) ? "var(--s2)" : "var(--s1)";
			const whisker = { style: `stroke:${color};stroke-width:1.5;opacity:0.45` };
			const [left, right] = View.range(spec, p);
			const [low, high] = View.range(spec, p.y);
			svg.append(hover(p, line(x(left), y(p.y.median), x(right), y(p.y.median), "", whisker), line(x(p.median), y(low), x(p.median), y(high), "", whisker),
				el("svg:circle", { cx: x(p.median), cy: y(p.y.median), r: 12, class: "target" }), dot(x(p.median), y(p.y.median), color, hollowRun(p))));
		}
		svg.append(...names);
		return [el("p", { class: "hint" }, `Down and left is ${metric(spec.metric).better === "lower" && metric(spec.yMetric).better === "lower" ? "better" : "not always better: check each axis"}. A point with no room for its name shows it on hover, and the table lists all of them.`), roving(svg)];
	}

	function scatterTable(panel) {
		const head = ["Implementation", `${metric(spec.metric).label} (${unit()})`, "min–max", `${metric(spec.yMetric).label} (${unitUp()})`, "min–max", "rounds", "version", "session", "commit"];
		const body = panel.rows.map((p) => el("tr", { class: highlighted(p) ? "strong" : null },
			[`${label(p)}${p.failed ? " (failed)" : ""}`, show(p.median), `${show(p.min)}–${show(p.max)}`, showUp(p.y.median), `${showUp(p.y.min)}–${showUp(p.y.max)}`, `${p.n}, ${p.y.n}`, version(p), runTime(p.run), commitLink(data.runs[p.run])].map((cell) => el("td", {}, cell))));
		return el("div", { class: "scroll", tabindex: 0, role: "group", "aria-label": `Table: ${panel.environment} ${panel.suite} ${panel.case}` },
			el("table", {}, el("thead", {}, el("tr", {}, head.map((h) => el("th", {}, h)))), el("tbody", {}, body)));
	}

	function missing(panel) {
		const looser = [...new Set(panel.rows.filter(seccompOff).map(shortLabel))];
		return [
			looser.length ? el("p", { class: "hint looser" }, `${looser.join(", ")}: best case only, ${View.NOT_LIKE_FOR_LIKE}. It runs with seccomp off, a looser container security setting than every other row gets.`) : null,
			panel.unmeasured.length ? el("p", { class: "hint unmeasured" }, `Not measured, which is not zero: ${View.namesOf(data, panel.unmeasured)}.`) : null,
			panel.failures.length ? el("ul", { class: "error failures" }, panel.failures.map((f) => el("li", {}, View.failureText(data, f)))) : null,
		];
	}

	function table(panel) {
		const ratio = panel.rows.some((p) => p.ratio);
		const beside = panel.beside ?? [];
		const figure = (p, id) => (p.beside[id] === undefined ? "" : View.format(id, p.beside[id], data));
		const head = ["Implementation", `median ${unit()}`, "min", "max", ...beside.map(titled), "CV", "rounds", ...(ratio ? [panel.against === "own" ? "× own base" : "× baseline"] : []), "version", "session", "metadata", "commit"];
		const body = panel.rows.map((p) => el("tr", { class: highlighted(p) ? "strong" : null },
			[`${label(p)}${p.failed ? " (failed)" : ""}`, show(p.median), show(p.min), show(p.max), ...beside.map((id) => figure(p, id)), cv(p), String(p.n),
				...(ratio ? [p.ratio ? `${ratioValue(p)}${p.ratio.crossSession ? " *" : ""}` : "–"] : []),
				version(p), runTime(p.run), data.runs[p.run].reconstructed ? "reconstructed" : "recorded", commitLink(data.runs[p.run])].map((cell) => el("td", {}, cell))));
		return el("div", { class: "scroll", tabindex: 0, role: "group", "aria-label": `Table: ${panel.environment} ${panel.suite} ${panel.case}` },
			el("table", {}, el("thead", {}, el("tr", {}, head.map((h) => el("th", {}, h)))), el("tbody", {}, body)));
	}

	let result;
	let drawnWidth = 0;

	function sessionLabel(panel) {
		const run = data.runs[panel.session];
		const setup = [environmentName(panel.environment), run.environmentId, run.harness === undefined ? null : `harness ${run.harness}`].filter(Boolean).join(", ");
		const flags = [run.partial && "some versions only", run.superseded && "superseded", !run.interleaved && "not interleaved"].filter(Boolean);
		return [run.time.slice(0, 16).replace("T", " "), setup, ...flags].join(" · ");
	}

	function acrossSessions() {
		const runs = [...new Set(result.panels.map((panel) => panel.session).filter((session) => session !== null && session !== undefined))];
		if (runs.length < 2) return null;
		const why = [...new Set(runs.map((run) => data.drift?.[data.runs[run].id]).filter(Boolean))].join("; ");
		return el("p", { class: "hint across" }, `Absolute figures differ between sessions${why ? ` (${why})` : ""}, so compare versions within a session, or gaps across sessions.`);
	}

	function hiddenControls(panel) {
		const control = (impl) => data.implementations[impl.split(".")[0]].kind === "control";
		if (panel.session === null || panel.rows.some((p) => control(p.impl)) || !data.series.some(([run, impl]) => run === panel.session && control(impl))) return null;
		return el("p", { class: "hint controls-ran" }, "The frozen controls also ran in this session and are not drawn here: tick control under Language and kind to see them.");
	}

	function drawPanels() {
		unpin();
		drawnWidth = $("panels").clientWidth;
		const width = Math.max(260, drawnWidth - 30);
		const open = new Set([...document.querySelectorAll("#panels details[open]")].map((d) => d.dataset.panel));
		const first = !$("panels").childElementCount;
		const across = acrossSessions();
		const blocks = result.panels.map((panel, index) => {
			const key = `${panel.environment} ${panel.suite} ${panel.case}${panel.session === null ? "" : ` ${data.runs[panel.session].id}`}`;
			const scattered = panel.chart === "scatter";
			const measure = scattered ? `${titled(spec.yMetric)} against ${titled(spec.metric)}` : what(panel);
			const heading = `${panel.session === null ? environmentName(panel.environment) : sessionLabel(panel)} · ${panel.suite} · ${panel.case} · ${measure}`;
			const chart = scattered ? scatterChart(panel, width) : panel.chart === "trend" ? trend(panel, width) : rowsChart(panel, width);
			const numbered = panel.marks.map((mark, i) => ({ mark, number: i + 1 }));
			const listed = numbered.filter(({ mark }) => mark.type === "note" || (panel.chart === "trend" && !mark.after));
			const later = panel.chart === "trend" ? numbered.filter(({ mark }) => mark.after && mark.type !== "note") : [];
			const item = ({ mark, number }) => el("li", { value: number }, `${mark.date.slice(0, 10)} ${mark.text}`);
			const title = el("h2", { id: `panel-${index}` }, heading);
			const superseded = panel.session !== null && data.runs[panel.session].superseded;
			const body = [superseded ? el("p", { class: "hint" }, data.runs[panel.session].note) : null, el("div", {}, chart), hiddenControls(panel), ...missing(panel).filter(Boolean),
				listed.length ? el("ol", { class: "marks" }, listed.map(item)) : null,
				later.length ? el("div", { class: "later" }, el("p", { class: "hint" }, "Changed after the last run shown, so no point here reflects it:"), el("ol", { class: "marks" }, later.map(item))) : null,
				el("details", { "data-panel": `${key} table`, open: first ? false : open.has(`${key} table`) }, el("summary", {}, "Table"), scattered ? scatterTable(panel) : table(panel))].filter(Boolean);
			return el("section", { "aria-labelledby": `panel-${index}` }, panel.session === null ? [title, ...body]
				: el("details", { class: "session", "data-panel": key, open: first ? panel.open : open.has(key) }, el("summary", {}, title), body));
		});
		$("panels").replaceChildren(...[across, ...blocks].filter(Boolean));
	}

	function draw() {
		showing(false);
		result = View.query(given, root);
		if (data !== result.data || !controls.length) {
			data = result.data;
			controls = controlsFor(View.allVersions(data), View.languagesOf(data).sort(), Object.keys(data.implementations).sort());
		}
		drawControls();
		$("runtime-note").replaceChildren(...(data.project === "bench-please" ? [runtimeStatus()] : []));
		$("title").textContent = spec.title;
		$("answer").textContent = spec.answer;
		document.title = `${spec.title} · bench-please`;
		const errors = [...(loadError ? [loadError] : []), ...result.errors];
		$("messages").replaceChildren(...errors.map((m) => el("p", { class: "error" }, m)), ...result.warnings.map((m) => el("p", {}, m)));
		drawPanels();
	}

	const runtimeStatus = () => $("runtime-status").content.cloneNode(true);

	function showing(landing) {
		$("landing").hidden = !landing;
		for (const id of ["controls", "messages", "panels", "runtime-note", "export", "reset", "back"]) $(id).hidden = landing;
		$("load").closest("label").hidden = landing;
	}

	const filterNames = { category: "Category", project: "Project", language: "Language or runtime", "metric-kind": "Metric" };

	function find(filters) {
		const found = View.landing(root, filters);
		const categoryTitle = (id) => root.categories.find((c) => c.id === id).title;
		const choose = (key) => el("label", {}, filterNames[key], el("select", {
			"data-filter": key,
			onchange: (e) => {
				const next = new URLSearchParams({ ...filters, [key]: e.target.value });
				if (!e.target.value) next.delete(key);
				history.replaceState(null, "", next.size ? `#${next}` : location.pathname);
				find(Object.fromEntries(next));
				document.querySelector(`[data-filter="${key}"]`).focus();
			},
		}, ["", ...found.options[key]].map((value) => el("option", { value, selected: (filters[key] ?? "") === value }, value ? (key === "category" ? categoryTitle(value) : key === "project" ? projectName(value) : value) : "all"))));
		$("title").textContent = "What do you want to compare?";
		$("answer").textContent = "";
		document.title = "bench-please results";
		$("find").replaceChildren(...View.FILTERS.map(choose));
		const charts = (e, open) => el("details", { open }, el("summary", {}, `All charts (${e.charts.length})`), el("ul", {}, e.charts.map((c) => el("li", {}, el("a", { href: c.href }, c.label)))));
		const headlined = (e) => [
			el("p", { class: "result" }, el("b", {}, e.headline.value), ` ${e.headline.name}`),
			el("p", {}, `${e.headline.metric}.${View.standing(e.headline)}`),
			el("p", { class: "caveat" }, e.caveat),
			el("p", { class: "hint" }, `${View.versionsShown(e.headline)} · ${e.headline.case} · measured ${e.headline.date}`),
			el("p", {}, el("a", { class: "button", href: e.href }, "See the chart →")),
			e.charts.length > 1 ? charts(e, false) : null,
		];
		const waiting = (e) => [
			el("p", { class: "result" }, el("b", {}, "No fair comparison yet")),
			el("p", { class: "caveat" }, e.reason),
			charts(e, false),
		];
		const entry = (e) => el("div", { class: "entry" }, e.headline ? headlined(e) : waiting(e));
		$("cards").replaceChildren(
			...found.errors.map((m) => el("p", { class: "error" }, m)),
			...found.cards.map((card) => el("article", { "data-category": card.category, class: card.entries.length ? null : "empty" },
				el("h2", {}, card.title), el("p", { class: "question" }, card.question),
				card.entries.length ? card.entries.map(entry) : el("p", { class: "hint" }, "No results here yet."),
				card.entries.some((e) => e.project === "bench-please") ? runtimeStatus() : null)),
			...(found.cards.length || found.errors.length ? [] : [el("p", {}, "Nothing matches these filters. Set one back to all.")]),
		);
	}

	function land(filters) {
		unpin();
		showing(true);
		find(filters);
	}

	async function fromLocation() {
		loadError = "";
		const params = new URLSearchParams(location.search);
		for (const [k, v] of new URLSearchParams(location.hash.slice(1))) params.set(k, v);
		try {
			if (params.has("view")) return JSON.parse(params.get("view"));
			if (params.has("spec")) {
				const response = await fetch(params.get("spec"));
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				return await response.json();
			}
		} catch (error) {
			loadError = `Could not load the view from the link: ${error.message}. A spec= file only loads over http; from file:// use "Load spec…".`;
		}
		if (!loadError && !Object.keys(globalThis.SPEC).length) return { landing: Object.fromEntries(params) };
		return clone(globalThis.SPEC);
	}

	const open = (next) => (next?.landing ? land(next.landing) : use(next));

	function use(next) {
		given = next !== null && typeof next === "object" && !Array.isArray(next) ? next : {};
		data = View.datasetFor(root, given.project);
		controls = [];
		spec = fill(given);
		for (const key of ["filters", "noise", "marks"]) if (typeof given[key] !== "object") delete given[key];
		draw();
	}

	const say = (message) => {
		$("status").textContent = message;
	};

	$("copy").addEventListener("click", async () => {
		const url = $("landing").hidden ? `${location.href.split("#")[0].split("?")[0]}#view=${encodeURIComponent(JSON.stringify(given))}` : location.href;
		history.replaceState(null, "", url);
		try {
			await navigator.clipboard.writeText(url);
			say("Link copied.");
		} catch {
			say("Copy the link from the address bar.");
		}
	});
	$("export").addEventListener("click", () => {
		const url = URL.createObjectURL(new Blob([`${JSON.stringify(given, null, "\t")}\n`], { type: "application/json" }));
		el("a", { href: url, download: "view.json" }).click();
		URL.revokeObjectURL(url);
		say("Saved view.json.");
	});
	$("load").addEventListener("change", async (event) => {
		const [file] = event.target.files;
		if (!file) return;
		try {
			loadError = "";
			use(JSON.parse(await file.text()));
			history.replaceState(null, "", `#view=${encodeURIComponent(JSON.stringify(given))}`);
			say(`Loaded ${file.name}.`);
		} catch (error) {
			say(`${file.name}: ${error.message}`);
		}
		event.target.value = "";
	});
	$("reset").addEventListener("click", () => {
		loadError = "";
		history.replaceState(null, "", location.pathname);
		open(Object.keys(globalThis.SPEC).length ? clone(globalThis.SPEC) : { landing: {} });
	});
	document.addEventListener("click", (e) => {
		if (!e.target.closest("#tooltip")) unpin();
		for (const d of document.querySelectorAll("#controls details[open]")) if (!e.composedPath().includes(d) && e.target.isConnected) d.open = false;
	});
	document.addEventListener("keydown", (e) => {
		if (e.key !== "Escape" || !pinned) return;
		pinned.focus();
		unpin();
	});
	let resizing;
	window.addEventListener("resize", () => {
		clearTimeout(resizing);
		resizing = setTimeout(() => {
			for (const d of document.querySelectorAll("#controls details[open]")) place(d);
			if (result && !$("panels").hidden && $("panels").clientWidth !== drawnWidth) drawPanels();
		}, 150);
	});
	window.addEventListener("hashchange", async () => {
		open(await fromLocation());
		window.scrollTo(0, 0);
	});
	fromLocation().then(open);
})();

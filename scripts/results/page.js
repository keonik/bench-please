(() => {
	const View = globalThis.BenchView;
	const data = globalThis.DATA;
	const NS = "http://www.w3.org/2000/svg";
	const $ = (id) => document.getElementById(id);
	const clone = (x) => JSON.parse(JSON.stringify(x));
	const get = (object, path) => path.split(".").reduce((o, k) => o?.[k], object);
	const set = (object, path, value) => {
		const keys = path.split(".");
		keys.slice(0, -1).reduce((o, k) => (o[k] ??= {}), object)[keys.at(-1)] = value;
	};
	const fill = (spec) => View.normalize(spec, data).spec;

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

	const versions = View.allVersions(data);
	const languages = [...new Set(Object.values(data.implementations).map((i) => i.language))].sort();
	const implementations = Object.keys(data.implementations).sort();
	const environmentName = { server: "server (Hetzner)", laptop: "laptop" };

	const controls = [
		{ path: "chart", label: "Chart", options: View.CHARTS },
		{ path: "metric", label: "Metric", options: Object.keys(View.METRICS), text: (m) => View.METRICS[m].label },
		{ path: "statistic", label: "Draw", options: View.STATISTICS, text: (s) => (s === "cv" ? "spread (CV)" : "median") },
		{ path: "baseline", label: "Baseline", options: ["", ...implementations], text: (v) => v || "none" },
		{ group: "Environment", items: [
			{ path: "filters.environments", checks: View.ENVIRONMENTS, text: (e) => environmentName[e] },
			{ path: "filters.splitEnvironments", label: "Draw both as separate panels", check: true },
		] },
		{ group: "Database and route", items: [{ path: "filters.databases", checks: View.DATABASES }, { path: "filters.routes", checks: View.ROUTES }] },
		{ group: "Implementations", items: [{ path: "filters.implementations", checks: implementations, hint: "None ticked means all." }] },
		{ group: "Language and kind", items: [{ path: "filters.languages", checks: languages, hint: "None ticked means all." }, { path: "filters.kinds", checks: View.KINDS }] },
		{ group: "Versions", items: [{ path: "filters.versions", checks: versions, hint: "None ticked means all." }] },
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
			{ path: "highlight", checks: implementations },
			{ path: "marks.harness", label: "Mark harness changes", check: true },
			{ path: "marks.versions", label: "Mark version bumps", check: true },
			{ path: "annotations", label: "Notes, one per line: 2026-12-23 | text", notes: true },
			{ path: "title", label: "Title", text: true },
			{ path: "answer", label: "Answer", area: true },
		] },
	];

	function change(path, value) {
		set(given, path, value);
		spec = fill(given);
		history.replaceState(null, "", `#view=${encodeURIComponent(JSON.stringify(given))}`);
		draw();
	}

	function control(c) {
		if (c.group) return el("details", { "data-group": c.group }, el("summary", {}, c.group), el("div", { class: "menu" }, c.items.map(control)));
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
				c.options.map((o) => el("option", { value: o, selected: (value ?? "") === o }, c.text?.(o) ?? o)));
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

	function drawControls() {
		const open = new Set([...document.querySelectorAll("#controls details[open]")].map((d) => d.dataset.group));
		const focused = document.activeElement?.closest?.("#controls") ? [document.activeElement.dataset.path, document.activeElement.value] : null;
		$("controls").replaceChildren(...controls.map(control));
		for (const d of document.querySelectorAll("#controls details")) d.open = open.has(d.dataset.group);
		if (focused) [...document.querySelectorAll("#controls [data-path]")].find((n) => n.dataset.path === focused[0] && (n.type !== "checkbox" || n.value === focused[1]))?.focus();
	}

	const commitLink = (commit) => el("a", { href: `https://github.com/${data.repo}/commit/${commit}`, target: "_blank", rel: "noopener" }, commit);
	const show = (value) => View.format(spec.metric, value);
	const unit = () => View.METRICS[spec.metric].unit;
	const axisText = (value) => {
		if (spec.statistic === "cv") return `${Number(value.toFixed(1))}%`;
		return View.isRatio(spec) ? `×${Number(value.toFixed(2))}` : show(value);
	};
	const what = () => {
		if (spec.statistic === "cv") return `${View.METRICS[spec.metric].label}, spread (CV)`;
		if (View.isRatio(spec)) return `${View.METRICS[spec.metric].label}, × ${spec.baseline}`;
		return `${View.METRICS[spec.metric].label}${unit() ? ` (${unit()})` : ""}`;
	};
	const label = (p) => {
		const [base, experiment] = p.impl.split(".");
		return experiment ? `${base} + ${experiment}` : p.impl;
	};
	const longLabel = (p) => data.implementations[p.impl.split(".")[0]].labels[p.database] ?? p.impl;
	const runTime = (run) => data.runs[run].time.slice(5).replace("T", " ");
	const highlighted = (p) => spec.highlight.includes(p.impl) || spec.highlight.includes(p.impl.split(".")[0]);

	function details(p) {
		const run = data.runs[p.run];
		const lines = [
			el("b", {}, `${longLabel(p)}${p.impl.includes(".") ? ` (${label(p)})` : ""}`),
			el("div", {}, `${show(p.median)} ${unit()} median · ${show(p.min)}–${show(p.max)} · IQR ${show(p.q1)}–${show(p.q3)} · CV ${p.cv.toFixed(1)}%`),
			el("div", {}, `${p.version} · ${p.n} rounds · ${environmentName[p.environment]} · ${p.database} ${p.route}`),
			el("div", {}, `${run.time.replace("T", " ")} · commit `, commitLink(run.commit), run.interleaved ? "" : " · not interleaved"),
		];
		if (p.ratio) lines.push(el("div", {}, `× ${(p.median / p.ratio.base.median).toFixed(2)} of ${p.base ? "its own base" : spec.baseline}${p.ratio.crossSession ? " (other session)" : ""}`));
		if (run.note) lines.push(el("div", {}, run.note));
		return lines;
	}

	let pinned = false;
	function tip(event, p) {
		const box = $("tooltip");
		box.replaceChildren(...details(p));
		box.hidden = false;
		const at = event.clientX ? [event.clientX, event.clientY] : (({ left, top }) => [left, top])(event.target.getBoundingClientRect());
		box.style.left = `${Math.min(at[0] + 14, window.innerWidth - box.offsetWidth - 8)}px`;
		box.style.top = `${Math.min(at[1] + 14, window.innerHeight - box.offsetHeight - 8)}px`;
	}
	const unpin = () => {
		pinned = false;
		$("tooltip").hidden = true;
		$("tooltip").className = "";
	};

	function hover(node, p) {
		const open = (e) => { if (!pinned) tip(e, p); };
		const close = () => { if (!pinned) $("tooltip").hidden = true; };
		const pin = (e) => {
			e.stopPropagation();
			pinned = true;
			$("tooltip").className = "pinned";
			tip(e, p);
		};
		for (const [type, handler] of [["pointerenter", open], ["pointerleave", close], ["focus", open], ["blur", close], ["click", pin], ["keydown", (e) => { if (e.key === "Enter") pin(e); }]]) node.addEventListener(type, handler);
		node.setAttribute("tabindex", "0");
		node.setAttribute("aria-label", `${label(p)} ${show(p.median)} ${unit()} ${data.runs[p.run].time}`);
		return node;
	}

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

	function trendChart(panel, series, colors, domain, width, height) {
		const margin = { left: 48, right: 10, top: 18, bottom: 34 };
		const runs = panel.runs;
		const x = (run) => margin.left + ((runs.indexOf(run) + 0.5) * (width - margin.left - margin.right)) / runs.length;
		const marks = ticks(domain[0], domain[1], 4);
		const y = (v) => height - margin.bottom - ((v - marks[0]) / (marks.at(-1) - marks[0])) * (height - margin.top - margin.bottom);
		const svg = el("svg:svg", { viewBox: `0 0 ${width} ${height}`, width, height, role: "img", "aria-label": `Trend: ${what()}` });
		for (const t of marks) svg.append(line(margin.left, y(t), width - margin.right, y(t), t === (View.isRatio(spec) ? 1 : 0) ? "axis" : "grid"), text(margin.left - 6, y(t) + 4, axisText(t), { "text-anchor": "end" }));
		const every = Math.max(1, Math.ceil(runs.length / ((width - margin.left) / 46)));
		runs.forEach((run, i) => {
			if (i % every) return;
			const [day, time] = runTime(run).split(" ");
			svg.append(text(x(run), height - 19, day, { "text-anchor": "middle" }), text(x(run), height - 6, time, { "text-anchor": "middle" }));
		});
		const slots = new Map();
		panel.marks.forEach((mark, i) => {
			const found = runs.findIndex((run) => data.runs[run].time >= mark.date);
			const after = found < 0 ? runs.length : found;
			let at = width - margin.right - 24;
			if (after === 0) at = margin.left + 2;
			else if (after < runs.length) at = (x(runs[after]) + x(runs[after - 1])) / 2;
			const offset = slots.get(after) ?? 0;
			slots.set(after, offset + 1);
			svg.append(
				line(at + offset * 3, margin.top, at + offset * 3, height - margin.bottom, `mark ${mark.type}`),
				el("svg:text", { x: at + offset * 14, y: 11, "text-anchor": "middle" }, String(i + 1), el("svg:title", {}, mark.text)),
			);
		});
		for (const [impl, points] of series) {
			const color = colors.get(impl);
			const emphasis = spec.highlight.length && !highlighted(points[0]) ? 0.45 : 1;
			const group = el("svg:g", { opacity: emphasis });
			const connected = points.filter((p) => !data.runs[p.run].superseded);
			if (connected.length > 1) {
				const upper = connected.map((p) => `${x(p.run)},${y(View.drawn(spec, p).high)}`);
				const lower = connected.map((p) => `${x(p.run)},${y(View.drawn(spec, p).low)}`).reverse();
				group.append(el("svg:polygon", { points: [...upper, ...lower].join(" "), style: `fill:${color};opacity:0.14` }));
				group.append(el("svg:polyline", { points: connected.map((p) => `${x(p.run)},${y(View.drawn(spec, p).value)}`).join(" "), style: `fill:none;stroke:${color};stroke-width:${highlighted(points[0]) ? 3 : 2}` }));
			}
			for (const p of points) {
				const { value, low, high } = View.drawn(spec, p);
				group.append(line(x(p.run), y(low), x(p.run), y(high), "", { style: `stroke:${color};stroke-width:2;opacity:0.55` }));
				group.append(hover(dot(x(p.run), y(value), color, !data.runs[p.run].interleaved || data.runs[p.run].superseded), p));
			}
			svg.append(group);
		}
		return svg;
	}

	function trend(panel) {
		const series = new Map();
		for (const p of panel.rows) {
			if (!series.has(p.impl)) series.set(p.impl, []);
			series.get(p.impl).push(p);
		}
		const all = panel.rows.map((p) => View.drawn(spec, p));
		const high = Math.max(...all.map((d) => d.high));
		const domain = View.isRatio(spec) ? [Math.min(1, ...all.map((d) => d.low)) * 0.95, Math.max(1, high)] : [0, high];
		const names = [...series.keys()].sort();
		if (names.length <= 8) {
			const colors = new Map(names.map((impl, i) => [impl, `var(--s${i + 1})`]));
			return [
				names.length > 1 ? el("div", { class: "legend" }, names.map((impl) => el("span", {}, el("i", { style: `background:${colors.get(impl)}` }), label(series.get(impl)[0])))) : null,
				trendChart(panel, series, colors, domain, 1060, 320),
			];
		}
		names.sort((a, b) => highlighted(series.get(b)[0]) - highlighted(series.get(a)[0]) || View.drawn(spec, series.get(a).at(-1)).value - View.drawn(spec, series.get(b).at(-1)).value);
		return [el("p", { class: "hint" }, "More than 8 implementations: one small chart each, all on the same scale."), el("div", { class: "multiples" }, names.map((impl) => {
			const colors = new Map([[impl, highlighted(series.get(impl)[0]) ? "var(--s2)" : "var(--s1)"]]);
			return el("div", {}, el("h3", { class: highlighted(series.get(impl)[0]) ? "strong" : null }, label(series.get(impl)[0])),
				trendChart(panel, new Map([[impl, series.get(impl)]]), colors, domain, 250, 170));
		}))];
	}

	function rowsChart(panel, kind) {
		const rows = panel.rows;
		const width = 1060;
		const left = 190;
		const right = 130;
		const step = 24;
		const height = rows.length * step + 34;
		const ratio = kind === "ratio";
		const extent = rows.flatMap((p) => {
			const d = View.drawn(spec, p);
			return kind === "distribution" ? [p.min, p.max] : [d.low, d.high, d.value, ratio ? 1 : 0];
		});
		const low = ratio || kind === "distribution" ? Math.min(...extent) * 0.95 : 0;
		const marks = ticks(low, Math.max(...extent), 8);
		const x = (v) => left + ((v - marks[0]) / (marks.at(-1) - marks[0])) * (width - left - right);
				const svg = el("svg:svg", { viewBox: `0 0 ${width} ${height}`, width, height, role: "img", "aria-label": `${kind}: ${what()}` });
		for (const t of marks) svg.append(line(x(t), 4, x(t), height - 24, "grid"), text(x(t), height - 8, axisText(t), { "text-anchor": "middle" }));
		if (ratio) svg.append(line(x(1), 4, x(1), height - 24, "axis", { style: "stroke:var(--ink-2);stroke-width:2" }));
		rows.forEach((p, i) => {
			const y = 4 + i * step + step / 2;
			const strong = highlighted(p);
			let color = strong ? "var(--s2)" : "var(--s1)";
			if (ratio) {
				const worse = View.METRICS[spec.metric].better === "lower" ? p.ratio.value > 1 : p.ratio.value < 1;
				color = worse ? "var(--s8)" : "var(--s1)";
			}
			svg.append(text(left - 10, y + 4, label(p), { "text-anchor": "end", class: strong ? "name strong" : "name" }));
			const { value: at, low: from, high: to } = View.drawn(spec, p);
			if (kind === "distribution") {
				p.values.forEach((v, j) => svg.append(el("svg:circle", { cx: x(v), cy: y + ((j % 3) - 1) * 3, r: 3, style: `fill:${color};opacity:0.55` })));
				svg.append(line(x(p.median), y - 8, x(p.median), y + 8, "", { style: "stroke:var(--ink);stroke-width:2" }));
				svg.append(hover(el("svg:rect", { x: x(p.min) - 5, y: y - 10, width: x(p.max) - x(p.min) + 10, height: 20, fill: "transparent" }), p));
			} else {
				svg.append(line(x(from), y, x(to), y, "", { style: `stroke:${color};stroke-width:2;opacity:0.6` }));
				svg.append(line(x(from), y - 4, x(from), y + 4, "", { style: `stroke:${color}` }), line(x(to), y - 4, x(to), y + 4, "", { style: `stroke:${color}` }));
				const hollow = !data.runs[p.run].interleaved || data.runs[p.run].superseded || p.ratio?.crossSession;
				svg.append(hover(dot(x(at), y, color, hollow, 5), p));
			}
			let value = `${show(p.median)} ${unit()}`;
			if (spec.statistic === "cv") value = `CV ${p.cv.toFixed(1)}%`;
			if (ratio) value = `×${p.ratio.value.toFixed(2)}${p.ratio.crossSession ? " other session" : ""}`;
			svg.append(text(width - right + 10, y + 4, value, { class: strong ? "name strong" : "name" }));
		});
		if (!ratio) return [svg];
		const better = View.METRICS[spec.metric].better;
		return [el("p", { class: "hint" }, `×1 is ${spec.baseline}; ${better} is better. Blue is better than the baseline, red is worse. Hollow marks compare different sessions.`), svg];
	}

	function table(panel) {
		const ratio = panel.rows.some((p) => p.ratio);
		const head = ["Implementation", `median ${unit()}`, "min", "max", "CV", "rounds", ...(ratio ? ["× baseline"] : []), "version", "session", "commit"];
		const body = panel.rows.map((p) => el("tr", { class: highlighted(p) ? "strong" : null },
			[label(p), show(p.median), show(p.min), show(p.max), `${p.cv.toFixed(1)}%`, String(p.n),
				...(ratio ? [p.ratio ? `×${(p.median / p.ratio.base.median).toFixed(2)}${p.ratio.crossSession ? " *" : ""}` : "–"] : []),
				p.version, runTime(p.run), commitLink(data.runs[p.run].commit)].map((cell) => el("td", {}, cell))));
		return el("table", {}, el("thead", {}, el("tr", {}, head.map((h) => el("th", {}, h)))), el("tbody", {}, body));
	}

	function draw() {
		unpin();
		drawControls();
		const result = View.query(given, data);
		$("title").textContent = spec.title;
		$("answer").textContent = spec.answer;
		document.title = `${spec.title} · bench-please`;
		const errors = [...(loadError ? [loadError] : []), ...result.errors];
		$("messages").replaceChildren(...errors.map((m) => el("p", { class: "error" }, m)), ...result.warnings.map((m) => el("p", {}, m)));
		$("panels").replaceChildren(...result.panels.map((panel) => {
			const heading = `${environmentName[panel.environment]} · ${panel.database} · ${panel.route} · ${what()}`;
			const chart = spec.chart === "trend" ? trend(panel) : rowsChart(panel, spec.chart);
			const listed = panel.marks.filter((m) => spec.chart === "trend" || m.type === "note");
			const marks = listed.length ? el("ol", { class: "marks" }, listed.map((m) => el("li", { value: panel.marks.indexOf(m) + 1 }, `${m.date.slice(0, 10)} ${m.text}`))) : null;
			return el("section", {}, el("h2", {}, heading), el("div", {}, chart), marks,
				el("details", { open: spec.chart === "latest" }, el("summary", {}, "Table"), table(panel)));
		}));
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
		return clone(globalThis.SPEC);
	}

	function use(next) {
		given = next !== null && typeof next === "object" && !Array.isArray(next) ? next : {};
		spec = fill(given);
		for (const key of ["filters", "noise", "marks"]) if (typeof given[key] !== "object") delete given[key];
		draw();
	}

	const say = (message) => {
		$("status").textContent = message;
	};

	$("copy").addEventListener("click", async () => {
		const url = `${location.href.split("#")[0].split("?")[0]}#view=${encodeURIComponent(JSON.stringify(given))}`;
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
		use(clone(globalThis.SPEC));
	});
	document.addEventListener("click", (e) => {
		if (!e.target.closest("#tooltip")) unpin();
		for (const d of document.querySelectorAll("#controls details[open]")) if (!e.composedPath().includes(d) && e.target.isConnected) d.open = false;
	});
	document.addEventListener("keydown", (e) => { if (e.key === "Escape") unpin(); });
	window.addEventListener("hashchange", async () => use(await fromLocation()));
	fromLocation().then(use);
})();

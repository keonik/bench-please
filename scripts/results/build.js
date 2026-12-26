import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { collect } from "./data.js";
import "./view.js";

const View = globalThis.BenchView;
const here = import.meta.dirname;
const root = resolve(here, "../..");
const USAGE = `usage:
  bun scripts/results/build.js                                 rebuild docs/results/index.html
  bun scripts/results/build.js --check <spec.json>             validate a view and print its numbers and link
  bun scripts/results/build.js --view <spec.json> [-o <file>]  write a standalone page for one view`;

export const PAGES = "https://keonik.github.io/bench-please/results/";

export const linkFor = (spec, base = "docs/results/index.html") => `${base}#view=${encodeURIComponent(JSON.stringify(spec))}`;

export function render(data, spec) {
	const read = (file) => readFileSync(join(here, file), "utf8");
	const json = (x) => JSON.stringify(x).replaceAll("<", "\\u003c");
	const parts = { CSS: read("page.css"), DATA: json(data), SPEC: json(spec), VIEW: read("view.js"), PAGE: read("page.js") };
	return read("page.html").replace(/__(CSS|DATA|SPEC|VIEW|PAGE)__/g, (_, name) => parts[name]);
}

export function summary(data, result) {
	const lines = [];
	const { spec } = result;
	const show = (v) => View.format(spec.metric, v);
	for (const panel of result.panels) {
		if (panel.chart === "scatter") {
			const up = (v) => View.format(spec.yMetric, v);
			lines.push(`\n${panel.environment} · ${panel.database} · ${panel.route} · ${View.METRICS[spec.metric].label} (${View.METRICS[spec.metric].unit}) against ${View.METRICS[spec.yMetric].label} (${View.METRICS[spec.yMetric].unit})`);
			for (const p of panel.rows) {
				lines.push(`  ${p.impl.padEnd(22)} ${show(p.median).padStart(9)}  [${show(p.min)}-${show(p.max)}]  ${up(p.y.median).padStart(9)}  [${up(p.y.min)}-${up(p.y.max)}]  n=${p.n},${p.y.n}  ${p.version}  ${data.runs[p.run].id}${p.failed ? " FAILED" : ""}`);
			}
			continue;
		}
		const sorted = spec.statistic === "cv" ? ", sorted by spread (cv)" : panel.against ? `, × ${View.ratioName(spec, panel)}` : "";
		lines.push(`\n${panel.environment} · ${panel.database} · ${panel.route} · ${View.METRICS[spec.metric].label} (${View.METRICS[spec.metric].unit})${sorted}`);
		for (const p of panel.rows) {
			const ratio = p.ratio ? `  ×${(p.median / p.ratio.base.median).toFixed(2)} (rounds ${Math.min(...p.ratio.rounds).toFixed(2)}-${Math.max(...p.ratio.rounds).toFixed(2)})${p.ratio.crossSession ? " other session" : ""}${View.isTie(spec, p) ? " tie" : ""}` : "";
			lines.push(`  ${p.impl.padEnd(22)} ${show(p.median).padStart(9)}  [${show(p.min)}-${show(p.max)}]  cv ${p.cv.toFixed(1)}%  n=${p.n}  ${p.version}  ${data.runs[p.run].id}${ratio}`);
		}
	}
	return lines.join("\n");
}

function main(args) {
	const options = {};
	for (let i = 0; i < args.length; i += 2) {
		const [flag, value] = [args[i], args[i + 1]];
		if (!["--view", "--check", "-o"].includes(flag) || value === undefined) throw new Error(USAGE);
		options[flag] = value;
	}
	const file = options["--view"] ?? options["--check"];
	const data = collect(root, { record: !file });
	if (!file) {
		const out = options["-o"] ?? join(root, "docs/results/index.html");
		writeFileSync(out, render(data, {}));
		console.log(`wrote ${relative(process.cwd(), out)}: ${data.runs.length} runs, ${data.series.length} series`);
		return 0;
	}
	let spec;
	try {
		spec = JSON.parse(readFileSync(file, "utf8"));
	} catch (error) {
		console.error(`${file}: ${error.message}`);
		return 1;
	}
	const result = View.query(spec, data);
	for (const warning of result.warnings) console.error(`warning: ${warning}`);
	if (result.errors.length) {
		for (const error of result.errors) console.error(`error: ${error}`);
		return 1;
	}
	console.log(summary(data, result));
	if (options["--view"]) {
		const out = options["-o"] ?? join(dirname(file), `${file.replace(/^.*\//, "").replace(/\.json$/, "")}.html`);
		writeFileSync(out, render(data, spec));
		console.log(`\nwrote ${relative(process.cwd(), out)}`);
	} else {
		console.log(`\nlocal:  ${linkFor(spec, resolve(root, "docs/results/index.html").replace(/^/, "file://"))}`);
		console.log(`pages:  ${linkFor(spec, PAGES)}`);
	}
	return 0;
}

if (import.meta.main) {
	try {
		process.exit(main(process.argv.slice(2)));
	} catch (error) {
		console.error(error.message);
		process.exit(2);
	}
}

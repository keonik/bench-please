import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { CATEGORIES, METRIC_KINDS, readProjects } from "../format.js";
import { importRuns, PROJECT } from "../import/bench-please.js";
import { collect } from "./data.js";
import "./view.js";
import "./landing.js";

const View = globalThis.BenchView;
const PAGES = "https://keonik.github.io/bench-please/results/";
const SELF = /^https:\/\/github\.com\/keonik\/bench-please\/(?:blob|tree)\/main\/([^#?]+)/;
const ROUTES = ["health", "book", "list", "write"];
const ROUTE_TITLES = ["health", "book", "list of 20", "write"];
const BLOCK = /(<!-- generated: ([^\n]+?) -->\n)([\s\S]*?)(<!-- \/generated -->)/g;
const WRITTEN_FROM = /<!-- written-from: ([^\n]+?) -->/g;

const median = (xs) => {
	const s = [...xs].sort((a, b) => a - b);
	return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};
const day = (time) => new Date(`${time.slice(0, 10)}T00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const row = (cells) => `| ${cells.join(" | ")} |`;
const table = (head, rows) => [row(head), `|${head.map(() => "---").join("|")}|`, ...rows.map(row)].join("\n");
const cell = (text) => String(text).replaceAll("|", "\\|");
const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;

function load(root) {
	const projects = [{ info: PROJECT, runs: importRuns(root).runs }, ...readProjects(root).filter((p) => p.info.project !== PROJECT.project)];
	const tries = {};
	const file = join(root, "versions.sh");
	for (const [, base, name, what] of (existsSync(file) ? readFileSync(file, "utf8") : "").matchAll(/^\s*"([^|"\n]+)\|([^|"\n]+)\|[^|"\n]*\|[^|"\n]*\|([^"\n]+)"/gm)) tries[`${base}.${name}`] = what;
	return { projects, data: collect(root, { record: false }), tries };
}

const bench = (world) => world.projects[0].runs;

const partial = (run) => Boolean(run.record?.skipped?.length);

export function latestFull(runs, suite) {
	const full = runs.filter((r) => r.suite === suite && r.design === "compare" && r.machine.class === "server" && !partial(r) && !Object.values(r.subjects).some((s) => s.kind === "trend") && Object.values(r.subjects).some((s) => s.kind === "control"));
	const newest = full.sort((a, b) => a.time.localeCompare(b.time)).at(-1);
	if (!newest) throw new Error(`no full ${suite} server run: a full run has the frozen controls`);
	return newest;
}

function named(world, id) {
	if (id.startsWith("latest-")) return latestFull(bench(world), id.slice("latest-".length));
	const run = bench(world).find((r) => r.id === id);
	if (!run) throw new Error(`no bench-please run "${id}"`);
	return run;
}

function reader(run) {
	const found = new Map(run.results.map((r) => [`${r.subject}\t${r.case}\t${r.metric}`, r]));
	const values = (subject, name, metric) => found.get(`${subject}\t${name}\t${metric}`)?.values;
	const med = (subject, name, metric) => {
		const xs = values(subject, name, metric);
		return xs ? median(xs) : undefined;
	};
	const complete = Object.keys(run.subjects).filter((s) => ROUTES.every((r) => values(s, r, "app_cpu_us")) && values(s, "idle", "rss_bytes"));
	const order = complete.sort((a, b) => med(a, "book", "app_cpu_us") - med(b, "book", "app_cpu_us"));
	return { values, med, order, label: (s) => cell(run.subjects[s].label) };
}

const turns = (run) => Math.max(...run.results.filter((r) => r.metric === "app_cpu_us").map((r) => r.values.length));
const source = (run, from) => `Run [${run.id}](${relative(from, `runs/bench-please/${run.id}.json`)}), ${day(run.time)}, median of ${turns(run)} turns.`;

function builtOn(run) {
	const types = Object.values(run.record?.images ?? {}).flatMap(({ build }) => (build ? [build.machine.server_type ?? "an unrecorded server type"] : []));
	return types.length ? ` Images built on ${[...new Set(types)].join(", ")}.` : "";
}

const figures = (run, from) => `${source(run, from)}${builtOn(run)} [What image, install and image build mean](${relative(from, "docs/api-benchmark.md")}#image-install-and-build-figures).`;
const known = (value, show) => (value === undefined ? "" : show(value));

function versionsTable(run, group, from) {
	const { values, med, order, label } = reader(run);
	const own = (s) => run.subjects[s].label.includes("pg-wire.ts");
	const wanted = order.filter((s) => (group === "drivers" ? !own(s) : group === "own-driver" ? own(s) : true));
	const head = ["Version", ...ROUTE_TITLES, "book req/s", "book p99", "idle memory", "memory after load", "binary", "image", "install", "image build"];
	const rows = wanted.map((s) => [
		label(s),
		...ROUTES.map((r) => med(s, r, "app_cpu_us").toFixed(1)),
		Math.round(med(s, "book", "rps")).toLocaleString("en-US"),
		`${med(s, "book", "p99_ms").toFixed(2)} ms`,
		mb(med(s, "idle", "rss_bytes")),
		mb(Math.max(...ROUTES.filter((r) => values(s, r, "warm_rss_bytes")).map((r) => med(s, r, "warm_rss_bytes")))),
		mb(med(s, "idle", "binary_bytes")),
		known(med(s, "idle", "image_bytes"), mb),
		known(med(s, "idle", "install_bytes"), mb),
		known(med(s, "idle", "build_seconds"), (seconds) => `${seconds.toFixed(1)} s`),
	]);
	const failed = Object.keys(run.subjects).filter((s) => !s.includes(".") && !order.includes(s) && group !== "own-driver");
	for (const s of failed) rows.push([label(s), "failed or incomplete", ...head.slice(2).map(() => "")]);
	return `${figures(run, from)}\n\n${table(head, rows)}`;
}

function spreadTable(run, from) {
	const { values, order, label } = reader(run);
	const range = (xs) => `${Math.min(...xs).toFixed(1)}-${Math.max(...xs).toFixed(1)}`;
	const rows = order.map((s) => {
		const ok = ["book", "write"].flatMap((r) => values(s, r, "ok_share") ?? []);
		return [label(s), ...["book", "list", "write"].map((r) => range(values(s, r, "app_cpu_us"))), `${(median(ok.length ? ok : [0]) * 100).toFixed(2)}%`];
	});
	return `${source(run, from)}\n\n${table(["Version", "book", "list of 20", "write", "200s"], rows)}`;
}

function checksTable(run) {
	const { values, order } = reader(run);
	const busy = (name, metric) => {
		const each = order.map((s) => {
			const cpu = values(s, name, metric) ?? [];
			const rps = values(s, name, "rps");
			return median(rps.map((v, i) => ((cpu[i] ?? 0) * v) / 1e6));
		});
		return `${median(each).toFixed(2)} (${Math.min(...each).toFixed(2)}-${Math.max(...each).toFixed(2)})`;
	};
	return table(["Route", "Service", "Database", "Load generator"], ROUTES.map((r) => [r, ...["app_cpu_us", "db_cpu_us", "load_cpu_us"].map((m) => busy(r, m))]));
}

function experimentsTable(world, run, from) {
	const percent = (x) => {
		const whole = Math.round(x * 100);
		return `${whole > 0 || (whole === 0 && x >= 0) ? "+" : "-"}${Math.abs(whole)}%`;
	};
	const subjects = Object.keys(run.subjects).filter((s) => s.includes("."));
	const rows = subjects.map((subject) => {
		const own = run.results.filter((r) => r.subject === subject);
		const change = (name) => {
			const result = own.find((r) => r.case === name && r.metric === "app_cpu_us");
			if (!result) return "not measured";
			const pairs = new Map();
			result.values.forEach((v, i) => pairs.set(result.rounds[i], { ...pairs.get(result.rounds[i]), [result.sides[i]]: v }));
			const ratios = [...pairs.values()].filter((p) => p.base && p.try).map((p) => p.try / p.base - 1).sort((a, b) => a - b);
			const edge = ratios.length >= 12 && ratios.length < 15 ? 2 : ratios.length >= 9 && ratios.length < 12 ? 1 : 0;
			const [low, high] = [ratios[edge], ratios.at(-1 - edge)];
			const span = `(${percent(low)} to ${percent(high)})`;
			return low > 0 || high < 0 ? `${percent(median(ratios))} ${span}` : `no clear change ${span}`;
		};
		const memory = own.find((r) => r.case === "idle" && r.metric === "rss_bytes");
		const after = memory ? `${["base", "try"].map((side) => (memory.values[memory.sides.indexOf(side)] / 1e6).toFixed(0)).join(" → ")} MB` : "not measured";
		const name = own[0]?.as ?? subject;
		const [base, experiment] = name.split(".");
		return [View.nameOf(world.data, base), `\`${experiment}\`${world.tries[name] ? `: ${cell(world.tries[name])}` : ""}`, ...ROUTES.map(change), after];
	});
	const paired = Math.max(...run.results.filter((r) => r.sides && r.metric === "app_cpu_us").map((r) => r.values.length / 2));
	return `Run [${run.id}](${relative(from, `runs/bench-please/${run.id}.json`)}), ${day(run.time)}, ${paired} paired turns. Change in CPU per request, minus is better, with its 95% range.\n\n${table(["Version", "Experiment", ...ROUTE_TITLES, "memory after load"], rows)}`;
}

function headlines(world, from) {
	const { data } = world;
	const rows = View.landing(data, {}).cards.flatMap((card) => {
		const category = `[${card.title}](${PAGES}#category=${card.category})`;
		if (!card.entries.length) return [[category, card.question, "No results here yet.", ""]];
		return card.entries.map((e) => {
			const project = `[${View.nameOf(View.datasetFor(data, e.project), e.project)}](${relative(from, `runs/${e.project}`)})`;
			if (!e.headline) return [category, card.question, `No fair comparison yet. ${cell(e.reason)}`, project];
			const measured = `[${cell(View.sentence(e.headline))}](${PAGES}${e.href}) ${cell(e.headline.case)}, ${cell(View.versionsShown(e.headline))}, ${day(e.headline.date)}. *${cell(e.caveat)}*`;
			return [category, card.question, measured, project];
		});
	});
	return table(["Category", "Question", "Latest result", "Project"], rows);
}

const suitesOf = (runs) => [...new Set(runs.map((r) => r.suite))].sort().map((s) => `\`${s}\``).join(", ");

function runsTable(world, from) {
	const rows = world.projects.map(({ info, runs }) => [
		`[\`runs/${info.project}/\`](${relative(from, `runs/${info.project}`)})`,
		`[${info.repo}](https://github.com/${info.repo})`,
		[...new Set(runs.map((r) => r.category))].sort().map((c) => `\`${c}\``).join(", "),
		runs.length,
		day(runs.map((r) => r.time).sort().at(-1)),
	]);
	return table(["Runs", "Measured in", "Categories", "Count", "Newest"], rows);
}

const projectsTable = (world) => table(["`project`", "Its suites", "What it holds"], world.projects.map(({ info, runs }) => [`\`${info.project}\``, suitesOf(runs), cell(info.title)]));

function filtersTable() {
	const list = (xs) => xs.map((x) => `\`${x}\``).join(", ");
	return table(["Filter", "Values"], [
		["`category`", list(CATEGORIES.map((c) => c.id))],
		["`project`", "the directories under `runs/`"],
		["`language`", "a language or runtime tag, such as `rust`, `typescript`, `blood`, `bun`"],
		["`metric-kind`", list(METRIC_KINDS)],
	]);
}

function categoriesTable(world) {
	const count = (id) => world.projects.flatMap((p) => p.runs).filter((r) => r.category === id).length;
	return table(["id", "Title", "Question", "Runs"], CATEGORIES.map((c) => [`\`${c.id}\``, c.title, c.question, count(c.id)]));
}

const GENERATORS = {
	headlines: (world, from) => headlines(world, from),
	runs: (world, from) => runsTable(world, from),
	projects: (world) => projectsTable(world),
	filters: () => filtersTable(),
	categories: (world) => categoriesTable(world),
	versions: (world, from, id, group) => versionsTable(named(world, id), group, from),
	spread: (world, from, id) => spreadTable(named(world, id), from),
	checks: (world, from, id) => checksTable(named(world, id)),
	experiments: (world, from, id) => experimentsTable(world, named(world, id), from),
};

function markdownFiles(root) {
	const walk = (directory, deep) => {
		if (!existsSync(join(root, directory))) return [];
		return readdirSync(join(root, directory), { withFileTypes: true }).flatMap((entry) => {
			const path = join(directory, entry.name);
			if (entry.isDirectory()) return deep ? walk(path, deep) : [];
			return entry.name.endsWith(".md") ? [path] : [];
		});
	};
	return [...walk(".", false), ...walk("docs", true), ...walk("wiki", true), ...walk(".github", true)];
}

export function generate(world, path, text) {
	return text.replace(BLOCK, (whole, open, spec, body, close) => {
		const [name, ...args] = spec.split(" ");
		if (!GENERATORS[name]) throw new Error(`${path}: unknown generated section "${name}"`);
		return `${open}${GENERATORS[name](world, dirname(path), ...args)}\n${close}`;
	});
}

export function outdated(world, path, text) {
	return [...outsideCode(text).matchAll(WRITTEN_FROM)].flatMap(([, ids]) => ids.split(" ").flatMap((id) => {
		const run = bench(world).find((r) => r.id === id);
		if (!run) return [`${path}: text is written from "${id}", which is not a run.`];
		const newest = latestFull(bench(world), run.suite);
		return newest.id === id ? [] : [`${path}: text is written from ${id}, but the newest full ${run.suite} server run is ${newest.id}. Reread the text against the new tables, then update its written-from marker.`];
	}));
}

const prose = (text) => text.replace(/^(```|~~~)[\s\S]*?^\1/gm, "");
const outsideCode = (text) => prose(text).replace(/`[^`\n]*`/g, "");

export const slugs = (text) => {
	const seen = new Map();
	return new Set([...prose(text).matchAll(/^#{1,6} +(.+?) *$/gm)].map(([, heading]) => {
		const slug = heading.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, "").replaceAll(" ", "-");
		const n = seen.get(slug) ?? 0;
		seen.set(slug, n + 1);
		return n ? `${slug}-${n}` : slug;
	}));
};

export function deadLinks(root, path, text) {
	const found = [];
	const missing = (target) => found.push(`${path}: ${target} does not exist.`);
	const check = (target, base) => {
		const [file, anchor] = target.split("#");
		const at = file ? resolve(root, base, decodeURIComponent(file)) : resolve(root, path);
		if (!existsSync(at)) return missing(target);
		if (anchor && at.endsWith(".md") && statSync(at).isFile() && !slugs(readFileSync(at, "utf8")).has(anchor)) missing(target);
	};
	for (const [, target] of outsideCode(text).matchAll(/\]\(\s*<?([^)\s>]+)>?[^)]*\)/g)) {
		const self = target.match(SELF);
		if (self) check(self[1], ".");
		else if (!/^[a-z][a-z0-9+.-]*:/i.test(target)) check(target, dirname(path));
	}
	const spans = [...prose(text).matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);
	const fenced = [...text.matchAll(/^(```|~~~)[^\n]*\n([\s\S]*?)^\1/gm)].map((m) => m[2]);
	for (const code of [...spans, ...fenced]) {
		for (const [, named] of code.matchAll(/(?<![\w./<@-])((?:\.\/)?(?:(?:scripts|docs|wiki|results|runs|ts|go|rust|csharp|java|blood|docker|db|conformance|\.github)\/[\w.*<>/-]*|[\w-]+\.sh))(?![\w<*])/g)) {
			const file = named.replace(/^\.\//, "").replace(/[./]+$/, "");
			if (file.includes("...")) continue;
			const inSource = /^(bench|data|docs\/results\.md)/.test(file);
			if (!/[<>*]/.test(file) && !inSource && !existsSync(join(root, file)) && !existsSync(join(root, dirname(path), file))) missing(file);
		}
	}
	return [...new Set(found)];
}

export function run(root, { write = true } = {}) {
	const world = load(root);
	const problems = [];
	const changed = [];
	for (const path of markdownFiles(root)) {
		const text = readFileSync(join(root, path), "utf8");
		const fresh = generate(world, path, text);
		if (fresh !== text) {
			changed.push(path);
			if (write) writeFileSync(join(root, path), fresh);
			else problems.push(`${path}: a generated section is stale. Run \`bun scripts/results/docs.js\`.`);
		}
		problems.push(...outdated(world, path, fresh), ...deadLinks(root, path, fresh));
	}
	return { problems, changed };
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	if (args.length > 1 || (args.length && args[0] !== "--check")) {
		console.error("usage:\n  bun scripts/results/docs.js          rewrite the generated sections of the docs, and report dead links\n  bun scripts/results/docs.js --check  write nothing: fail on stale sections, outdated text and dead links");
		process.exit(2);
	}
	const { problems, changed } = run(resolve(import.meta.dirname, "../.."), { write: !args.length });
	for (const problem of problems) console.error(`error: ${problem}`);
	if (!args.length) console.log(changed.length ? `rewrote ${changed.join(", ")}` : "docs are up to date");
	process.exit(problems.length ? 1 : 0);
}

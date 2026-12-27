import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const FORMAT = 1;
export const DIRECTORY = "runs";
const BETTER = ["lower", "higher"];
const CLASSES = ["server", "laptop"];
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function problems(run) {
	const out = [];
	const need = (ok, what) => ok || out.push(`${run?.id ?? "a run"}: ${what}`);
	need(run?.format === FORMAT, `format must be ${FORMAT}`);
	for (const key of ["id", "project", "suite"]) need(NAME.test(run[key] ?? ""), `${key} must be a file-safe name`);
	need(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(run.time), "time must be like 2026-12-26T10:24");
	need(/^[0-9a-f]{7,40}$/.test(run.commit), "commit must be a git hash");
	need(run.source?.repo && run.source.files?.length, "source needs a repo and files");
	need(CLASSES.includes(run.machine?.class), `machine.class must be one of ${CLASSES.join(", ")}`);
	need(typeof run.interleaved === "boolean", "interleaved must be true or false");
	need(Array.isArray(run.caveats), "caveats must be a list");
	for (const [id, metric] of Object.entries(run.metrics ?? {})) need(metric.label && typeof metric.unit === "string" && BETTER.includes(metric.better), `metric ${id} needs a label, a unit and better: lower or higher`);
	for (const id of Object.keys(run.subjects ?? {})) {
		const [base] = id.split(".");
		need(run.subjects[base], `subject ${id} needs its base ${base}`);
		need(run.subjects[id].language && run.subjects[id].runtime && run.subjects[id].kind, `subject ${id} needs a language, a runtime and a kind`);
	}
	for (const result of run.results ?? []) {
		const where = `${result.subject} ${result.case} ${result.metric}`;
		need(run.subjects?.[result.subject], `${where}: unknown subject`);
		need(run.metrics?.[result.metric], `${where}: unknown metric`);
		need(result.values?.length && result.values.every(Number.isFinite), `${where}: values must be numbers`);
		need(result.rounds?.length === result.values?.length, `${where}: one round number per value`);
	}
	return out;
}

const lines = (list) => (list.length ? `[\n${list.map((item) => `\t\t${JSON.stringify(item)}`).join(",\n")}\n\t]` : "[]");

export function serialize(run) {
	const fields = Object.entries(run).map(([key, value]) => `\t${JSON.stringify(key)}: ${key === "results" || key === "failures" ? lines(value) : JSON.stringify(value)}`);
	return `{\n${fields.join(",\n")}\n}\n`;
}

export function writeProject(root, project, runs) {
	const directory = join(root, DIRECTORY, project.project);
	mkdirSync(directory, { recursive: true });
	const wrong = runs.flatMap(problems);
	if (wrong.length) throw new Error(wrong.slice(0, 10).join("\n"));
	const files = new Map(runs.map((run) => [`${run.id}.json`, serialize(run)]));
	if (files.size !== runs.length) throw new Error(`${project.project}: two runs share an id`);
	files.set("project.json", `${JSON.stringify(project, null, "\t")}\n`);
	for (const name of readdirSync(directory)) if (name.endsWith(".json") && !files.has(name)) rmSync(join(directory, name));
	for (const [name, text] of files) writeFileSync(join(directory, name), text);
}

export function readProjects(root) {
	const base = join(root, DIRECTORY);
	if (!existsSync(base)) return [];
	return readdirSync(base).sort().filter((name) => existsSync(join(base, name, "project.json"))).map((name) => {
		const read = (file) => JSON.parse(readFileSync(join(base, name, file), "utf8"));
		const runs = readdirSync(join(base, name)).filter((f) => f.endsWith(".json") && f !== "project.json").sort().map(read);
		return { info: read("project.json"), runs };
	});
}

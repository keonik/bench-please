import { tagged } from "../format.js";
import { builder, main, note } from "./source.js";

export const PROJECT = {
	project: "tiny-captcha-reader",
	title: "tiny-captcha-reader: generated demo captchas",
	repo: "keonik/tiny-captcha-reader",
	applyTieLine: true,
	preferred: ["exact_percent", "p50_ms", "train_s"],
	categories: {
		"captcha-ocr": {
			headlineCase: "unseen-font",
			caveat: "Own reader only, no other OCR tool compared yet; generated captchas.",
			views: {
				accuracy: { metric: "exact_percent", filters: { suites: ["demo"], cases: ["unseen-font", "seen-fonts"] } },
				speed: { metric: "p50_ms", filters: { suites: ["demo"], cases: [] } },
				"build-time": { metric: "train_s", filters: { suites: ["demo"], cases: ["training"] } },
			},
		},
	},
	machines: { laptop: "one Mac (Apple M4 Max)" },
	defaults: { metric: "exact_percent", yMetric: "train_s", filters: { environments: ["laptop"], suites: ["demo"], cases: ["seen-fonts", "unseen-font"] } },
};

const PATH = "docs/results.md";
const METRICS = {
	exact_percent: ["Captchas read exactly", "%", "higher", "accuracy"],
	train_s: ["Training time", "s", "lower", "build-time"],
	p50_ms: ["Median latency", "ms", "lower", "speed"],
};

const table = (text, first) => {
	const lines = text.split("\n");
	const start = lines.findIndex((l) => l.startsWith(`| ${first} |`));
	if (start < 0) throw new Error(`${PATH}: no table whose first column is "${first}"`);
	const rest = lines.slice(start + 2);
	return rest.slice(0, rest.findIndex((l) => !l.startsWith("|"))).map((l) => l.split("|").slice(1, -1).map((cell) => cell.trim()));
};

function percent(cell) {
	const [, value, min, max] = cell.match(/^([\d.]+)% \(([\d.]+) to ([\d.]+)\)$/) ?? [];
	if (!value) throw new Error(`${PATH}: expected "99.7% (99.3 to 100.0)", not "${cell}"`);
	return [Number(value), { min: Number(min), max: Number(max) }];
}

export function importRuns(from) {
	const text = from.text(PATH);
	const version = from.text("pyproject.toml").match(/^version = "([^"]+)"/m)?.[1] ?? "unrecorded";
	const date = text.match(/Measured on (\d{4}-\d{2}-\d{2})/)?.[1];
	const build = builder(from, {
		project: PROJECT.project,
		suite: "demo",
		category: "captcha-ocr",
		id: `demo-${date}`,
		files: [PATH, "pyproject.toml"],
		time: `${date}T00:00`,
		machine: { class: "laptop", id: "apple-m4-max", cpu: "Apple M4 Max" },
		harness: "captcha-reader",
		interleaved: false,
		caveats: [
			note("All on generated captchas from configs/generate/demo.yaml: they say nothing about any real captcha."),
			note("Accuracy ranges are 95% bootstrap intervals, not repeated rounds. The time of day was not recorded."),
			{ kind: "unequal", metrics: ["train_s"], text: "The quick and full training runs use different amounts of data, so their training times are not a comparison." },
		],
	});
	const labels = { quick: "reader, quick training", full: "reader, full training", reader: "reader" };
	const add = (subject, name, metric, value, summary) => {
		build.subject(subject, { language: "Python", runtime: "captcha-reader", version, label: labels[subject] });
		build.metric(metric, ...METRICS[metric]);
		build.add(subject, name, metric, value, summary);
	};
	for (const [run, , , , training, seen, unseen] of table(text, "run")) {
		add(run, "seen-fonts", "exact_percent", ...percent(seen));
		add(run, "unseen-font", "exact_percent", ...percent(unseen));
		add(run, "training", "train_s", Number.parseFloat(training));
	}
	for (const [step, p50] of table(text, "step")) add("reader", step.replaceAll(/[^a-z0-9]+/gi, "-").toLowerCase(), "p50_ms", Number.parseFloat(p50));
	return [tagged(build.run)];
}

main(import.meta, PROJECT, importRuns);

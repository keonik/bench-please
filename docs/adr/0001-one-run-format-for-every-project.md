---
status: accepted
date: 2026-12-27
governs:
  - scripts/format.js
  - scripts/import/**
  - scripts/results/data.js
  - scripts/results/view.js
  - scripts/results/landing.js
  - runs/**
---

# One run format for every project

bench-please held the results of one benchmark. It now holds every benchmark across the owner's projects, with history over
versions, so it needs a way to store a run that does not assume an API, a database or a route.

## Decision

Every run is one JSON file, `runs/<project>/<run id>.json`, written by an importer and never by hand. `scripts/format.js`
refuses a run that breaks the format.

| Field | What it holds |
|---|---|
| `format` | `1` |
| `category`, `tags` | One category from the list below. Tags are the languages and runtimes of its subjects and the kinds of its metrics, worked out from them. |
| `id`, `project`, `suite` | Names. Runs are compared within a project and suite. bench-please's suites are its databases. |
| `design` | `compare`, or `tries` for paired base and changed turns |
| `time` | Local time of the run, to the minute |
| `commit` | The commit measured. Where a source does not record it, the commit that last changed the results file. |
| `source` | `repo`, `files`, and for another repo the `commit` that last changed the results file |
| `machine` | `class` (`server` or `laptop`: dedicated machines or one shared one), `id`, and what is known about the hardware |
| `harness` | Which method produced it. Only runs with the same harness and machine are trended together. |
| `interleaved` | Whether the subjects took turns. A run that did not is drawn hollow and never trended. |
| `caveats` | `{kind: "tie", relative}`, `{kind: "control", subjects}`, `{kind: "note", text}` or `{kind: "unequal", text, metrics}` |
| `subjects` | Per implementation: `language`, `runtime`, `kind`, `version`, `label` |
| `metrics` | Per metric: `label`, `unit`, `better` (`lower` or `higher`) and `kind` |
| `results` | `subject`, `case`, `metric`, `rounds` (the turn numbers) and `values`, one raw value per round |
| `failures` | `subject`, `case`, `reason`, `rounds` |

A *case* is what is held fixed while subjects are compared: a route, a page, an input diagram.

Where a source kept only a summary, `values` holds the one number it gives and `summary` holds `min`, `max` and `n`. Rounds are
never made up. A ratio of two summaries is given the widest range the two allow.

`runs/<project>/project.json` holds the title, the repo and the default view.

## Categories and tags

A reader arrives with a question, so runs are grouped by the question they answer and not by the repo they came from.
Every run has exactly one category. The list is `CATEGORIES` in `scripts/format.js`:

<!-- generated: categories -->
| id | Title | Question | Runs |
|---|---|---|---|
| `web-apis` | Web APIs | Which language serves a database API with the least CPU? | 34 |
| `html-parsing` | HTML parsing | Which library parses HTML fastest? | 8 |
| `diagram-rendering` | Diagram rendering | How quickly can a diagram be drawn from text? | 5 |
| `coding-agents` | Coding agents | Which coding agent does a task with the least time, memory and tokens? | 0 |
| `browser-testing` | Browser testing | Which tool runs browser tests fastest? | 0 |
| `captcha-ocr` | Captcha and OCR accuracy | How often is a captcha or printed code read exactly right? | 1 |
| `compilers-build` | Compilers and build times | Which builds faster and smaller, Blood or Rust? | 1 |
<!-- /generated -->

**Adding a category:** only when a run answers none of these questions. Add it to `CATEGORIES` with a title and a question
in plain words, and to the schema, and give the importing project a default view for it. A new project,
library or language is never a reason on its own.

Metric kinds are `speed`, `memory`, `accuracy`, `quality` (how good the output is, such as edge crossings or the share of 200
responses), `build-time` and `binary-size`. Language tags are the lower-case language (`rust`, `csharp`), plus the runtime
for TypeScript run on `bun`, `node`, `deno`, `tsn`, `scriptc` or `perry`.

Each project's `project.json` gives, per category, a default view per metric kind and the case its headline reads. The
landing page has one card per category. Its headline is computed from the newest run the default view draws, with every
result inside the tie line or overlapping ranges named as tied, so no headline is written by hand. A card links to the
default view, and lists a view per suite and metric kind, so any chart is at most two clicks away.

## A headline compares like with like

A card is read without its chart, so its headline has to be fair on its own:

- The results it compares do **the same job on the same input, in one run**.
- It names the **version** measured.
- The card shows its **main caveat** in one line.

An importer marks a run `unequal` when its subjects do not do the same job, with `metrics` when only some are affected:
Blood's three-diagram library against the whole of eel, or two training times on different amounts of data. A marked
result never makes a headline. Where a category has nothing else, its card says "No fair comparison yet" and why, and the
charts stay under "All charts" with the reason on them. `scripts/results/build.js` fails on a headline from a marked run,
a headline without a version, or a card without a caveat.

## bench-please converts without loss

The harness still writes `results/<run>.tsv` and `.json`, and `bench.sh` is unchanged. Those files stay the source.
`scripts/results/build.js` converts them into `runs/bench-please/`, and a test holds that every reading in every TSV is in its
run and that the metadata file is carried whole in `record`. For `tries`, `values` is CPU divided by requests and `counts`
keeps both numbers. One rename: older files call the after-load reading of a route `rss_bytes`, and runs call it
`warm_rss_bytes`, as newer files do.

### Figures taken when an image is built

Install size and build time can only be read while an image is built, and server images are built on one machine and measured on another. So the build
writes them to `results/builds*.jsonl`, keyed by the image's name and config digest, and `bench.sh` takes them from there: as the `install_bytes` and
`build_seconds` readings of the run's TSV, and whole, with the build machine, in `record.images.<name>.build`. An image with no matching entry, such as
a frozen control, has neither. The format number does not change: these are two more metrics.

## The page

With no view in its address the page shows the cards. `#category=`, `project=`, `language=` and `metric-kind=` filter them.

A view names a `project`, `bench-please` if it does not. Metrics, suites, cases, implementations, versions and default
filters come from that project's runs. `filters.databases` and `filters.routes` remain bench-please's names for `suites` and
`cases`, so existing links still work.

A ratio is a tie when its range includes ×1. An imported project also ties a gap under its run's `tie` line. bench-please runs
record the line the README states (4% on servers, 10% on a laptop), but the page does not apply it to them, so that its
published views do not change under this decision.

## Only public sources are stored

This repo and its page are public, so `runs/` takes results only from public repos. Results in a private repo or an
unversioned directory are not imported until the owner says to publish them.

## Considered and rejected

- **Keep each project's own files and teach the page every format.** Each new benchmark would change the page.
- **A database or a service.** The data is small, changes a few times a week, and git already gives history and review.
- **Store every iteration.** aloha-html records each parse, several megabytes a run. A round is one process, which is the unit
  that varies, so its median is stored and `source` names the file with the rest.

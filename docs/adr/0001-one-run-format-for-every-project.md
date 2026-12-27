---
status: accepted
date: 2026-12-27
governs:
  - scripts/format.js
  - scripts/import/**
  - scripts/results/data.js
  - scripts/results/view.js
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
| `id`, `project`, `suite` | Names. Runs are compared within a project and suite. bench-please's suites are its databases. |
| `design` | `compare`, or `tries` for paired base and changed turns |
| `time` | Local time of the run, to the minute |
| `commit` | The commit measured. Where a source does not record it, the commit that last changed the results file. |
| `source` | `repo`, `files`, and for another repo the `commit` that last changed the results file |
| `machine` | `class` (`server` or `laptop`: dedicated machines or one shared one), `id`, and what is known about the hardware |
| `harness` | Which method produced it. Only runs with the same harness and machine are trended together. |
| `interleaved` | Whether the subjects took turns. A run that did not is drawn hollow and never trended. |
| `caveats` | `{kind: "tie", relative}`, `{kind: "control", subjects}` or `{kind: "note", text}` |
| `subjects` | Per implementation: `language`, `runtime`, `kind`, `version`, `label` |
| `metrics` | Per metric: `label`, `unit` and `better` (`lower` or `higher`) |
| `results` | `subject`, `case`, `metric`, `rounds` (the turn numbers) and `values`, one raw value per round |
| `failures` | `subject`, `case`, `reason`, `rounds` |

A *case* is what is held fixed while subjects are compared: a route, a page, an input diagram.

Where a source kept only a summary, `values` holds the one number it gives and `summary` holds `min`, `max` and `n`. Rounds are
never made up. A ratio of two summaries is given the widest range the two allow.

`runs/<project>/project.json` holds the title, the repo and the default view.

## bench-please converts without loss

The harness still writes `results/<run>.tsv` and `.json`, and `bench.sh` is unchanged. Those files stay the source.
`scripts/results/build.js` converts them into `runs/bench-please/`, and a test holds that every reading in every TSV is in its
run and that the metadata file is carried whole in `record`. For `tries`, `values` is CPU divided by requests and `counts`
keeps both numbers. One rename: older files call the after-load reading of a route `rss_bytes`, and runs call it
`warm_rss_bytes`, as newer files do.

## The page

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
- **Store every iteration.** Fibrin records each parse, several megabytes a run. A round is one process, which is the unit
  that varies, so its median is stored and `source` names the file with the rest.

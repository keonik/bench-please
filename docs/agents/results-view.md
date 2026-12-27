---
name: results-view
description: Turn a question about the benchmark results of any project into a view spec, a link and an answer. Read it when asked how implementations, versions or runs compare.
---

# Results views

A view is a JSON spec that sets up [the results page](../results/index.html) to answer one question. Every control on the page is one field of the spec.

## Finding results

The page opens on one card per category: the question, the latest headline, its date and a link to the chart. Four filters live in the address after `#`, so a link can be shared or written by hand:

| Filter | Values |
|---|---|
| `category` | `web-apis`, `html-parsing`, `diagram-rendering`, `coding-agents`, `browser-testing`, `captcha-ocr`, `compilers-build` |
| `project` | the directories under `runs/` |
| `language` | a language or runtime tag, such as `rust`, `typescript`, `blood`, `bun` |
| `metric-kind` | `speed`, `memory`, `accuracy`, `quality`, `build-time`, `binary-size` |

For example [`#language=rust&metric-kind=memory`](https://keonik.github.io/bench-please/results/#language=rust&metric-kind=memory). A `language` or `metric-kind` filter changes each card's headline and chart to match.

`bun scripts/results/build.js --landing "language=rust"` prints the same cards with their links; `--landing ""` prints them all, and a wrong value prints the valid ones. Use it to find the project for a question before writing a view. A headline is a starting point: run `--check` on the view before claiming anything from it. A card that says "No fair comparison yet" has no result to quote: its charts compare unequal things, and any answer from them says so ([the rule](../adr/0001-one-run-format-for-every-project.md#a-headline-compares-like-with-like)).

A view takes the same categories in `filters.categories`, and `filters.languages` accepts a tag or a language name.

## Projects

A view reads one project, set by `project`. `bench-please` is the default, and everything below about databases, routes, environments and memory is about it.

| `project` | Its suites | Ask it |
|---|---|---|
| `bench-please` | `postgres`, `sqlite` | How the API builds compare, Blood against Rust among them |
| `fibrin` | `parsers`, `blood-parsers`, `toolchains` | Fibrin against other HTML parsers, and over its versions |
| `eel` | `gallery`, `crossings`, `er-cold`, `layout`, `schema-generators`, `blood-vs-eel` | eel against Mermaid and others, and a Blood port against eel |
| `tiny-captcha-reader` | `demo` | Accuracy and speed on generated captchas |

For another project, write `{"project": "<name>"}` and run `--check`: a wrong metric, suite, case, implementation or version prints the valid ones. Use `filters.suites` and `filters.cases`. Every warning that starts with a run id is that source's own caveat, and belongs in the answer. To add runs, see [Importing](#importing).

## Steps

1. Write `<name>.json` with the question as `title` and no `answer`. The fields, values and defaults are in [`view.schema.json`](../results/view.schema.json); leave out what matches the default.
2. Run `bun scripts/results/build.js --check <name>.json`. It prints the numbers the page will draw and a link. Fix every `error:` it prints. Read every `warning:`, because it limits what you may claim.
3. Set `filters.to` to the date of the newest run you read, so a later run cannot change what the answer describes. Then write `answer` from the printed numbers: the verdict first, then the figure, the environment and the session date. Name each caveat a warning raised.
4. Run `--check` again and hand the user the `local:` link. For a file to send, run `bun scripts/results/build.js --view <name>.json -o <name>.html`.

Done when the check has no errors and every number in `answer` appears in its output.

## What may be claimed

- **One environment per claim.** `server` (x86-64, three Hetzner machines) and `laptop` (arm64, everything on one machine) differ 4 to 8 times. To show both, list both and set `splitEnvironments`.
- **Same session or say so.** Each results file is one session. Rows from different sessions, and ratios marked "other session", support only large gaps. `noise.sameSession` keeps sessions that measured every listed implementation.
- **Compare languages by their best builds,** as [the best-build rule](../../README.md#the-best-build-rule) says, and label `pg-wire.ts` figures "own driver".
- **Small gaps are ties.** Under 4% on servers, under 10% on a laptop, or inside the printed ranges anywhere. A ratio marked `tie` has a range that includes ×1.
- **Across time, use a ratio.** The harness changed between sessions, so for "did version X help", set `baseline` to an implementation that did not change and use chart `trend`. A trend needs two sessions with the same harness number and environment id, interleaved and not superseded; with fewer, the page shows the latest results and says so.
- **Missing is missing.** An unknown version or an empty result means it was not measured. Say that. It is never zero: the check prints `not measured` for implementations that have CPU numbers but none for the memory metric.
- **Failures count.** A warning that an implementation was killed at the memory limit, hit it or exited belongs in the answer.
- **Say which memory.** See [Memory](#memory). Compare memory within one run, and only large gaps.

## From question to fields

| The question asks | Set |
|---|---|
| A is faster than B | `chart: "ratio"`, `baseline: B`, `filters.implementations: [A, B]` |
| Who is fastest now | `chart: "latest"` |
| What changed over time | `chart: "trend"` (the default is `latest`), plus `baseline` for a ratio |
| How noisy | `statistic: "cv"` with `latest` or `trend`; `chart: "distribution"` shows each round |
| How much memory | `metric`: one of the [memory metrics](#memory) |
| CPU and memory together | `chart: "scatter"`, `metric: "app_cpu_us"` (across), `yMetric`: a memory metric (up) |
| Size on disk | `metric: "binary_bytes"` or `"image_bytes"` (both ignore `routes`) |
| Does a tuning option help | `filters.kinds: ["experiment"]`, `chart: "ratio"`, no `baseline`: each experiment is compared with its own base |

`health`, `book`, `list` and `write` are the routes; "reads" means `book` and `list`. CPU per request (`app_cpu_us`) is what "faster" means here unless the user says latency or throughput.

## Memory

RSS is the service process's resident memory: its own (anonymous) pages plus the pages of files it has mapped, such as its binary. The cgroup numbers are the container's: anonymous pages, the page cache charged to this container and kernel memory, with a 512 MB limit and no swap. What each counts and how runtime heaps behave is in [the wiki](../../wiki/decision-memory-measurement.md).

| Metric | What it is | Per route | Runs that have it |
|---|---|---|---|
| `rss_bytes` | RSS after start, before warm-up | no | every run (tries: after the turns) |
| `warm_rss_bytes` | RSS after the warm-up load on the route | yes | every `bench.sh` run |
| `warm_idle_rss_bytes` | RSS while idle, after warm-up, before its turn | no | harness 3 |
| `load_rss_bytes`, `peak_rss_bytes` | Median and highest RSS during the turn | yes | harness 3 |
| `load_anon_bytes` | Median anonymous memory of the container during the turn | yes | harness 3 |
| `load_mem_bytes`, `peak_mem_bytes` | Median and highest `memory.current` during the turn | yes | harness 3 |
| `cgroup_peak_bytes` | `memory.peak` of the container over its whole life | no | harness 3 |

Samples are 100 ms apart, so a shorter spike is missed by the peaks and caught only by `cgroup_peak_bytes`.

## Importing

Runs live in `runs/<project>/`, in the format of [ADR 0001](../adr/0001-one-run-format-for-every-project.md). bench-please's are converted by `bun scripts/results/build.js`. For another project, clone its public repo and run its importer, which only reads:

```sh
bun scripts/import/fibrin.js <clone of keonik/fibrin>
bun scripts/import/eel.js <clone of keonik/eel>
bun scripts/import/tiny-captcha-reader.js <clone of keonik/tiny-captcha-reader>
bun scripts/results/build.js
```

A results file must be committed in its repo, so the run can name the commit. A new Fibrin run is picked up from `bench/results/<date>-v<version>.json`, with versions read from `bench/RESULTS.md` at that commit; a version printed `unrecorded` means the report there does not name it.

## Dataset values

The page's data is built from the runs by `scripts/results/data.js`; bench-please's come straight from `results/`.

- **Implementations** are the names in `versions.sh` without the `sqlite-` prefix, so `bun` on SQLite is `filters.implementations: ["bun"]` with `filters.databases: ["sqlite"]`. A wrong name prints the valid ones. `agent-*` are dropped builds, under kind `spec-build`; `control-*` are the frozen controls, under kind `control`. An experiment is `<implementation>.<name>`, such as `node.pg`.
- **Versions** read `<runtime> <version>`, such as `go 1.27.5`, `dotnet 11.0` or `blood 0.0.19`. A wrong one prints the list.
- **Run ids** are the file names in `results/` and `results/recovered/` without `.tsv`. A run's commit and versions come from `results/<run id>.json` when the benchmark wrote one. Older runs have none: `results/runs.json` holds what was reconstructed from git, and they are marked `reconstructed`.

## Examples

Each file in [`docs/results/views/`](../results/views/) passes the check.

| Question | Spec | What it shows |
|---|---|---|
| Is Blood faster than Rust on SQLite writes? | [blood-vs-rust-sqlite-write](../results/views/blood-vs-rust-sqlite-write.json) | Ratio, both environments, a cross-session caveat |
| Did the tsn upgrade improve anything? | [tsn-upgrade](../results/views/tsn-upgrade.json) | Ratio against an unchanged implementation, when there is no second session |
| Which runtimes are noisiest? | [noisiest-runtimes](../results/views/noisiest-runtimes.json) | Spread instead of the median |
| Does Bun beat Go on the servers? | [bun-vs-go-servers](../results/views/bun-vs-go-servers.json) | Same-session comparison |
| What does each cost in CPU and memory? | [memory-against-cpu](../results/views/memory-against-cpu.json) | Scatter, one point per implementation |
| How much memory does each hold, per route? | [memory-under-load](../results/views/memory-under-load.json) | One panel per route |
| Did Fibrin get faster between versions? | [fibrin-over-versions](../results/views/fibrin-over-versions.json) | Trend over two versions |
| How much faster is eel than Mermaid? | [eel-vs-mermaid](../results/views/eel-vs-mermaid.json) | Ratios from a source that kept only a spread |
| Is a Blood port faster than eel? | [blood-vs-rust-diagrams](../results/views/blood-vs-rust-diagrams.json) | Ratio, with the source's caveats |
| How accurate is the demo captcha reader? | [captcha-demo-accuracy](../results/views/captcha-demo-accuracy.json) | Intervals rather than rounds |
| How stable are lookups on the laptop? | [laptop-lookup-spread](../results/views/laptop-lookup-spread.json) | Every round as a dot |

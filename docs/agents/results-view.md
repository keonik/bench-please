---
name: results-view
description: Turn a question about the benchmark results into a view spec, a link and an answer. Read it when asked how implementations, versions or runs compare.
---

# Results views

A view is a JSON spec that sets up [the results page](../results/index.html) to answer one question. Every control on the page is one field of the spec.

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
- **Missing is missing.** An unknown version or an empty result means it was not measured. Say that.

## From question to fields

| The question asks | Set |
|---|---|
| A is faster than B | `chart: "ratio"`, `baseline: B`, `filters.implementations: [A, B]` |
| Who is fastest now | `chart: "latest"` |
| What changed over time | `chart: "trend"` (the default is `latest`), plus `baseline` for a ratio |
| How noisy | `statistic: "cv"` with `latest` or `trend`; `chart: "distribution"` shows each round |
| Memory or size | `metric: "warm_rss_bytes"`, `"rss_bytes"` or `"binary_bytes"` (the last two ignore `routes`) |
| Does a tuning option help | `filters.kinds: ["experiment"]`, `chart: "ratio"`, no `baseline`: each experiment is compared with its own base |

`health`, `book`, `list` and `write` are the routes; "reads" means `book` and `list`. CPU per request (`app_cpu_us`) is what "faster" means here unless the user says latency or throughput.

## Dataset values

The data is built from `results/` by `scripts/results/data.js`.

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
| How stable are lookups on the laptop? | [laptop-lookup-spread](../results/views/laptop-lookup-spread.json) | Every round as a dot |

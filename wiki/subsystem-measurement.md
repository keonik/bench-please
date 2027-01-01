---
type: subsystem
summary: "How the benchmark measures, and why every version takes short turns instead of long rounds."
status: active
date: 2026-12-17
---

# How we measure

As of 2026-12-17.

There are two kinds of run.

| | `./bench.sh` | `./tries.sh` |
|---|---|---|
| Question | How do the versions compare? | Does this one change help? |
| Method | Every version stays up, and they take 3-second turns on the same CPU in a random order, 15 turns each | The base and the changed version stay up together and take 2-second turns on the same CPU |
| Result | Medians per version, with 95% ranges | Median change over 10 paired turns, with its 95% range |
| Use it for | The README and [API benchmark](../docs/api-benchmark.md) tables | The "What was tried" tables in this wiki |

## What each run records

**2026-12-26:** `bench.sh` and `tries.sh` write `results/<run>.json` beside the TSV: commit and dirty flag, command line, rounds, harness number,
environment id, each server's type, CPU, kernel and Docker, the Postgres and oha versions, each image's digest and the versions read from
`/versions.txt` inside it, and which implementations were planned, skipped or failed. A run that stops early keeps `"status": "aborted"` or `"running"`.

**2026-12-31, image facts:** `smoke.sh` and `bench.sh` build each version twice: once to have the compiler and base images in place, then with no
cache for the steps that fetch dependencies and build, which is the one timed. The build's time, install size and machine go to `results/builds*.jsonl`
(`BUILD_LOG` picks the file, `BUILD_TYPE` or `APP_TYPE` names the server type), and the run that measures that image records them. No stage may use a
BuildKit cache mount, which `--no-cache` does not clear. A new Dockerfile needs its dependency and build steps in stages called `deps`, `bundle`,
`jars`, `jre`, `packages` or `build`, its compiler setup in any other stage, and an `installed` stage holding `/install-bytes`.
[What the figures mean](../docs/api-benchmark.md#image-install-and-build-figures). `tries.sh` records none of this.

The environment id is never guessed: pass `--env <id>` or set `BENCH_ENV`. On servers also set `APP_TYPE`, `DB_TYPE`, `LOAD_TYPE` and `LOCATION`.

`HARNESS` in `lib.sh` is the harness number, 2 since this change. Raise it whenever a change alters what is measured, and never join points across it.

**2026-12-26, harness 3:** memory is also sampled during every turn, swap is off for the services, and a kill or limit hit is recorded as a
failure. See [what memory means here](decision-memory-measurement.md).

**2026-12-31, harness 4:** `bench.sh --trend` also stops every other version: each one is started, warmed, measured and removed in its turn, in
both the memory phase and the rounds. Runs without `--trend` are still harness 3, with the other versions idle.

## The frozen control

**2026-12-26:** every `bench.sh` session also runs `rust-axum` and `node-portable` (on SQLite, `sqlite-rust-axum` and `sqlite-node`) from images
built once on 26 December and never rebuilt, named `control-*`. They are kept in the [`control-1` release](https://github.com/keonik/bench-please/releases/tag/control-1),
and `lib.sh` refuses an image whose config digest differs from the one in `versions.sh`. A control that moves between sessions shows how much the servers
moved, so compare sessions as ratios to it. `tries.sh` runs no control: it only compares two builds side by side.

## The number to compare

CPU per request: the container's own CPU counter (`cpu.stat`) divided by the requests served. It includes time the kernel
spends on the service's behalf, such as reading and writing sockets, and leaves out the database and the load generator.

## What we got wrong first

- **Three long rounds (2026-12-17).** `bench.sh` used to run one version at a time, three times over. A burst of background work could cover a version's
  whole round: in two runs on a busy laptop, Go Fiber's lookup moved between 13.0 and 18.3 µs. We threw both runs away and switched to short turns. The next run
  caught a burst too, and its 95% range for the same number was 12.7 to 12.8 µs.
- **Memory after short turns (2026-12-17).** Three-second turns don't push memory up the way steady load does, so tsn looked 60% smaller. Memory is now read
  after each 15-second warm-up instead, over three starts.
- **Short rounds on a busy laptop (2026-12-16).** The first tuning runs used two 8-second rounds. The same Rust build measured
  7.4 µs in one round and 10.8 µs in the next, which is more than any setting changed. We threw those results away and wrote
  `tries.sh`, where background load hits both sides equally.
- **No warm-up (2026-12-16).** .NET's JIT looked twice as slow as it is, because one busy CPU was still compiling it. Every version now
  gets 15 seconds per route before anything is recorded. See [C#](subsystem-csharp.md).
- **Memory by container counter (2026-12-16).** Counting only the container's anonymous memory flattered Bun, whose large binary is mapped
  from disk. We use the process's resident memory (RSS).

## Limits

- On a laptop everything shares one machine. See [running on three servers](playbook-three-servers.md).
- Memory is steady within a run but not between runs. From the same image, C# Native AOT idled at 39 MB on 2026-12-16 and 21 MB on 2026-12-17, and Rust axum
  at 9 and 3 MB. We don't know why. Compare memory only within one run, and only when the gap is large. `tries.sh` takes one reading per side.
- In `bench.sh` without `--trend` the other versions are idle but still running while one takes its turn.
- The memory rows in the 2026-12-17 results come from a separate `--rounds 0` run the same morning, after the three-start reading was added.
- `tries.sh` runs different services side by side, so its absolute numbers are not comparable with the README's. Only the change is.

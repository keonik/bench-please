# bench-please

One small bookshop API, written for Bun, Node, Deno, tsn, scriptc, Perry, Go, Rust, C#, Java and Blood, and measured the same way on Postgres and SQLite.

The question it answers: if you compile TypeScript to a single binary, how close does it get to Go, Rust, C# and Java on an ordinary
"read the database, return JSON" service?

> **What this measures: CPU per request on one core.** Every service is pinned to a single CPU, and the number to compare is how many
> microseconds of that CPU one request costs. It is **not a multi-core throughput test.** Go, Rust, C# and Java use several cores well,
> so they would gain more than the single-threaded runtimes (Bun, Node, Deno, tsn, scriptc, Perry) if given more. A multi-core run is
> only going to happen if [support covers the servers](#supporting-the-runs).

> **Server results come first. The laptop tables further down are a local smoke test,** not a benchmark: the service, the database and
> the load generator share one machine there, so treat gaps under about 10% as ties.

**The [wiki](wiki/index.md) explains how each stack is tuned, what else was tried and what it did.**

**One spec, per-language plugins:** the API is written down once, in [`spec/`](spec/spec.md), as plain TypeScript and one page of prose. A skill in
[`plugins/`](plugins) tells an agent how to build it in one language, and `./parity.sh` proves the result. Fresh agents built
[Rust, Go, Bun and Blood](wiki/subsystem-plugins.md) this way; all four passed and ran level with the hand-tuned versions on a laptop.

## Results on servers, one core (Hetzner CCX, 18 December 2026)

**Rows marked † (Blood) were measured on their own on 23 December,** not beside the others. Read [what that changes](#blood) before comparing them.

Each service is pinned to **one dedicated CPU** on its own server, with the database and the load generator on other servers, as in
[the playbook](wiki/playbook-three-servers.md). Run on `keonik/one-core-results` with `./bench.sh --rounds 10` (Postgres) and
`./bench.sh --db sqlite --rounds 10` (SQLite). **Every number is the median of 10 turns of 3 s per route**, after 15 s of warm-up per route,
with every version taking short turns in a random order. CPU per request is in µs, lower is better, and tables are sorted by `book`.

| | Service | Database | Load generator |
|---|---|---|---|
| Postgres run | CCX13 (2 dedicated vCPU, 8 GB), pinned to CPU 1, CPU 0 left for the system | CCX23 (4 dedicated vCPU, 16 GB), Postgres 19.0, `shared_buffers=256MB` | CCX13 (2 dedicated vCPU, 8 GB), [oha](https://github.com/hatoo/oha) 1.17.0, 64 connections |
| SQLite run | CCX13, pinned to CPU 1 | none: the database file is on the service's disk | CCX13 |

All servers are in Helsinki (hel1) on one private network, AMD EPYC-Milan, Ubuntu 24.04, Docker 29.10.2. Only SSH from the machine that drove the run was open to the internet.
The Hetzner project allows 8 dedicated vCPUs at once, which is why the Postgres run uses 2 + 4 + 2 CPUs and the runs happened one after the other. The images were built
once, on GitHub's x86-64 runners, checked with `parity.sh` (40 of 40 requests the same as Go's `net/http`, for every version) and loaded onto the service server, so the servers only measured.

### What the checks show

CPUs in use during a turn, computed from the run itself: the CPU time per request recorded for each machine, times requests per second. The service should be near 1.0,
and the database and load generator should have room. Median over the versions, with the lowest and highest version in brackets. Per-turn data is in the raw files.

**Postgres** (database has 4 CPUs, load generator 2):

| Route | Service | Database | Load generator |
|---|---|---|---|
| health | 1.01 (1.01-1.02) | 0.01 (0.01-0.01) | 0.91 (0.37-1.08) |
| book | 1.02 (1.00-1.03) | 0.81 (0.20-1.29) | 0.45 (0.19-0.66) |
| list | 1.02 (0.98-1.05) | 0.88 (0.10-1.48) | 0.42 (0.14-0.61) |
| write | 1.02 (0.38-1.03) | 1.76 (0.43-2.75) | 0.32 (0.16-0.47) |

**SQLite** (no database server, load generator 2 CPUs):

| Route | Service | Database | Load generator |
|---|---|---|---|
| health | 1.01 (1.01-1.02) | 0.00 (0.00-0.00) | 0.95 (0.37-1.05) |
| book | 1.02 (0.97-1.02) | 0.00 (0.00-0.00) | 0.67 (0.29-0.85) |
| list | 1.02 (0.99-1.02) | 0.00 (0.00-0.00) | 0.45 (0.26-0.79) |
| write | 0.93 (0.86-0.99) | 0.00 (0.00-0.00) | 0.36 (0.22-0.54) |

- **The service is the bottleneck.** It runs at 1.0 of its 1 CPU on `health`, `book` and `list` for every version. On `write` it sits at 0.9 to 1.0 on SQLite; on Postgres a few versions (Perry, Java) show 0.4 to 0.9 there, which means they were waiting rather than computing.
- **The 2-CPU load generator was never close to its limit:** at most 1.08 of 2 CPUs on Postgres and 1.05 on SQLite, so the planned swap to a 4-CPU load generator was not needed. (It is measured as the busy time of the whole machine, so it includes a little for Docker.)
- **The Postgres server was not the bottleneck either:** at most 2.75 of its 4 CPUs (Rust, which makes the most requests), usually 0.4 to 2.0. This is the difference from the first server run, whose 2-CPU database held most versions back.
- Compared with the laptop, CPU per request is **roughly 4 to 8 times higher on the servers.** Even `health`, which touches no database, costs 22 to 80 µs here, against 3 to 17 on the laptop: every request now crosses a real network on a 2-CPU virtual machine. That is probably also why, on SQLite, versions sit closer together on `book` than they do on the laptop: a large part of each request is network work. Compare rows within one table, not with the laptop tables.
- The 95% range of each median is printed by `python3 report.py <file>`. With 10 turns it runs from the second-lowest to the second-highest turn. The median `book` range is about 4% wide on both databases; the widest are Node `pg` on Postgres (12.7%), and C# Native AOT (16.6%) and scriptc (14.4%) on SQLite, so treat gaps smaller than that as ties.
- On Postgres the memory columns come from the first launch of the run, which measured memory over three starts of each version; the rounds were restarted with `--no-memory` after the first launch was cut short. On SQLite one launch measured both.

### Versions used

| Runtime | Version | Libraries | Version |
|---|---|---|---|
| Bun | 1.5.0 (revision `9749a871a`) for the Bun rows. They were built with `1.5.0-canary.1+9749a871a`, the same commit that was released as stable 1.5.0 on the day of the run, so the binaries are the same. Stable 1.5.0 also builds the bundles for Node, Deno, tsn and Perry | Bun.SQL, bun:sqlite | built in |
| Node | 26.15.1 | postgres (npm) / pg / uWebSockets.js | 4.3.0 / 8.23.1 / 20.72.0 |
| Deno | 2.9.9 | Hono / Elysia | 5.0.3 / 1.4.32 |
| Go | 1.27.5 | Fiber / pgx / zombiezen / mattn | 3.8.0 / 5.13.0 / 1.4.2 / 1.14.55 |
| Rust | 1.100.1 | axum / ntex / tokio-postgres / rusqlite / tokio / mimalloc | 0.8.9 / 4.13.2 / 0.7.19 / 0.44.0 / 1.54.2 / 0.1.52 |
| .NET | SDK 11.0.101 (Native AOT and JIT) | Npgsql / Microsoft.Data.Sqlite | 11.0.0 / 11.0.1 |
| Java | Temurin 25.0.5.1 (JIT), GraalVM 25.0.4 (native) | Vert.x / sqlite-jdbc / avaje-jsonb / scram-client | 5.2.5 / 3.55.0.0 / 3.17 / 3.4 |
| tsn | v0.5.3 | | |
| scriptc | 0.6.0 | | |
| Perry | main at `0e1107d` (the latest release, v0.5.1665, is much slower, see [its page](wiki/subsystem-perry.md)) | | |
| Blood | v0.0.19 (measured on 23 December, see [Blood](#blood)) | pkg/http, pkg/pg, pkg/bsqlite, pkg/sql | that tag, commit `2d107f1` |
| Postgres | 19.0 (`postgres:19-alpine`) | SQLite | whatever each library bundles |

Everything is the latest stable release on 18 December 2026, except Perry's main branch and Blood (released 22 December). Java and GraalVM stay on 25 because no newer GraalVM is out and both Java rows should share a JDK.

### Postgres, with drivers you would ship (one core, servers)

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| Rust: ntex + tokio-postgres | 22.3 | 40.9 | 59.9 | 64.1 | 24,814 | 3.90 ms | 20.0 MB | 18.0 MB | 3.8 MB |
| Rust: axum + tokio-postgres | 24.0 | 41.4 | 62.4 | 62.4 | 24,345 | 3.77 ms | 9.4 MB | 11.2 MB | 1.5 MB |
| Java JIT: Vert.x + its Postgres client | 25.4 | 47.9 | 70.6 | 90.6 | 21,168 | 4.05 ms | 90.5 MB | 118.2 MB | 61.1 MB |
| Deno: Deno.serve + postgres (npm) | 27.2 | 48.1 | 82.1 | 76.2 | 21,093 | 5.46 ms | 51.6 MB | 128.2 MB | 110.3 MB |
| Node: uWebSockets.js + postgres (npm) | 22.6 | 56.1 | 88.9 | 86.4 | 18,096 | 5.11 ms | 66.1 MB | 98.0 MB | 161.2 MB |
| Bun without --aot: Bun.serve + Bun.SQL | 24.6 | 57.8 | 83.4 | 85.0 | 17,600 | 5.58 ms | 26.0 MB | 42.9 MB | 161.5 MB |
| Bun AOT: Bun.serve + Bun.SQL | 24.5 | 59.9 | 86.2 | 89.5 | 16,968 | 5.34 ms | 25.7 MB | 27.3 MB | 42.9 MB |
| C# JIT: ASP.NET Core + Npgsql | 26.0 | 60.3 | 98.2 | 104.0 | 16,652 | 5.88 ms | 73.5 MB | 108.4 MB | 113.0 MB |
| Bun AOT: Elysia + Bun.SQL | 25.4 | 61.9 | 88.3 | 91.7 | 16,426 | 5.46 ms | 34.0 MB | 37.2 MB | 65.4 MB |
| Bun AOT: Hono + Bun.SQL | 26.1 | 62.2 | 86.5 | 92.4 | 16,372 | 5.60 ms | 26.9 MB | 29.5 MB | 43.2 MB |
| C# Native AOT: ASP.NET Core + Npgsql | 26.2 | 62.6 | 102.6 | 116.6 | 16,058 | 6.14 ms | 21.7 MB | 41.2 MB | 10.9 MB |
| Java native (GraalVM): Vert.x + its Postgres client | 32.0 | 63.5 | 98.2 | 125.7 | 15,981 | 5.99 ms | 46.4 MB | 74.3 MB | 87.4 MB |
| Go: Fiber + pgx | 25.3 | 65.2 | 111.4 | 100.2 | 15,606 | 6.11 ms | 14.1 MB | 21.9 MB | 14.5 MB |
| Node: node:http + postgres (npm) | 35.4 | 68.5 | 101.0 | 105.7 | 14,850 | 6.25 ms | 70.9 MB | 108.4 MB | 153.8 MB |
| Bun AOT: node:http + postgres (npm) | 27.9 | 70.8 | 104.4 | 114.8 | 14,365 | 6.21 ms | 31.4 MB | 48.7 MB | 60.9 MB |
| Go: net/http + pgx | 34.8 | 74.8 | 122.8 | 117.7 | 13,636 | 6.52 ms | 11.6 MB | 18.3 MB | 11.1 MB |
| Blood: pkg/http + sql.pg † | 22.3 | 75.5 | 100.0 | 119.2 | 13,158 | 9.66 ms | 6.0 MB | 9.2 MB | 2.5 MB |
| Node: node:http + pg | 36.6 | 83.5 | 140.6 | 141.0 | 12,191 | 9.20 ms | 70.2 MB | 105.1 MB | 153.8 MB |
| tsn: node:http + postgres (npm) | 37.2 | 87.5 | 129.1 | 141.5 | 11,642 | 7.92 ms | 18.0 MB | 21.0 MB | 12.7 MB |
| Perry: node:http + pg | 80.3 | 247.2 | 400.5 | 431.7 | 4,148 | 26.84 ms | 25.8 MB | 55.1 MB | 34.3 MB |
| Perry: node:http + postgres (npm) | 80.5 | 262.5 | 863.6 | 408.2 | 3,904 | 28.77 ms | 25.7 MB | 56.9 MB | 34.0 MB |

### Postgres, same code and same hand-written driver (one core, servers)

`pg-wire.ts` is a small Postgres client written for this repo so that scriptc could take part (see "Keeping it fair"). **Compare these rows only with each other.**

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| scriptc: node:http + pg-wire.ts | 25.0 | 51.0 | 79.9 | 74.4 | 19,865 | 4.67 ms | 3.5 MB | 5.7 MB | 1.4 MB |
| Bun AOT: node:http + pg-wire.ts | 27.5 | 55.7 | 82.0 | 88.6 | 18,255 | 4.88 ms | 27.9 MB | 34.4 MB | 42.6 MB |
| Node: node:http + pg-wire.ts | 36.0 | 64.7 | 98.2 | 101.9 | 15,730 | 5.82 ms | 68.5 MB | 102.9 MB | 153.7 MB |
| tsn: node:http + pg-wire.ts | 35.9 | 64.8 | 99.9 | 102.1 | 15,708 | 5.64 ms | 13.3 MB | 16.0 MB | 6.4 MB |
| Deno: node:http + pg-wire.ts | 34.8 | 74.8 | 106.2 | 104.3 | 13,636 | 12.03 ms | 48.4 MB | 146.9 MB | 110.2 MB |
| Perry: node:http + pg-wire.ts | 79.2 | 111.6 | 186.7 | 207.1 | 9,132 | 11.90 ms | 17.8 MB | 49.4 MB | 22.4 MB |

### SQLite (one core, servers)

scriptc, tsn, Node, Deno and Perry all use `node:sqlite` here, so one table is fair.

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| C# JIT: ASP.NET Core + Microsoft.Data.Sqlite | 26.0 | 28.0 | 64.1 | 50.9 | 34,501 | 3.34 ms | 67.9 MB | 103.1 MB | 113.3 MB |
| Rust: ntex + rusqlite | 22.5 | 28.4 | 42.0 | 40.2 | 35,834 | 2.32 ms | 17.7 MB | 20.9 MB | 5.4 MB |
| scriptc: node:http + node:sqlite | 24.8 | 29.3 | 67.4 | 46.9 | 34,628 | 3.79 ms | 5.5 MB | 9.3 MB | 3.6 MB |
| C# Native AOT: ASP.NET Core + Microsoft.Data.Sqlite | 26.6 | 29.3 | 67.8 | 53.4 | 32,804 | 3.54 ms | 20.0 MB | 44.2 MB | 10.6 MB |
| Rust: axum + rusqlite | 24.1 | 34.3 | 60.1 | 61.1 | 29,588 | 2.41 ms | 9.3 MB | 12.9 MB | 3.2 MB |
| Blood: pkg/http + sql.sqlite (bsqlite) † | 21.9 | 34.4 | 80.8 | 105.7 | 29,510 | 4.14 ms | 8.4 MB | 26.8 MB | 6.2 MB |
| Bun AOT: Bun.serve + bun:sqlite | 24.4 | 36.2 | 86.4 | 69.7 | 27,992 | 4.40 ms | 23.8 MB | 27.7 MB | 42.2 MB |
| Bun without --aot: Bun.serve + bun:sqlite | 23.9 | 36.2 | 86.2 | 70.6 | 28,049 | 4.47 ms | 23.1 MB | 37.1 MB | 161.5 MB |
| Node: uWebSockets.js + node:sqlite | 22.8 | 37.9 | 83.2 | 73.2 | 26,822 | 4.65 ms | 57.2 MB | 75.7 MB | 161.0 MB |
| Java JIT: Vert.x + sqlite-jdbc | 25.3 | 39.6 | 93.4 | 81.1 | 25,492 | 4.89 ms | 86.9 MB | 116.2 MB | 73.0 MB |
| Bun AOT: Elysia + bun:sqlite | 25.5 | 39.8 | 95.1 | 76.6 | 25,450 | 4.92 ms | 33.8 MB | 37.0 MB | 65.4 MB |
| Bun AOT: Hono + bun:sqlite | 25.0 | 40.5 | 95.9 | 80.0 | 25,083 | 5.02 ms | 25.9 MB | 29.7 MB | 42.4 MB |
| Bun AOT: node:http + node:sqlite | 28.1 | 40.8 | 95.8 | 81.6 | 24,966 | 4.92 ms | 29.1 MB | 36.6 MB | 44.9 MB |
| Go: Fiber + zombiezen | 25.2 | 42.3 | 83.4 | 80.8 | 24,052 | 5.18 ms | 13.3 MB | 22.3 MB | 14.7 MB |
| Go: Fiber + mattn (cgo) | 25.4 | 45.2 | 98.5 | 81.3 | 22,498 | 5.56 ms | 13.5 MB | 21.7 MB | 12.6 MB |
| Deno: Deno.serve + node:sqlite | 26.6 | 46.7 | 113.3 | 91.1 | 21,730 | 3.59 ms | 47.5 MB | 98.4 MB | 110.2 MB |
| Java native (GraalVM): Vert.x + sqlite-jdbc | 32.2 | 53.8 | 100.4 | 110.0 | 18,866 | 6.69 ms | 49.7 MB | 81.0 MB | 85.5 MB |
| Go: net/http + zombiezen | 34.3 | 55.5 | 95.9 | 96.6 | 18,314 | 6.86 ms | 10.2 MB | 19.9 MB | 10.7 MB |
| tsn: node:http + node:sqlite | 36.7 | 56.2 | 87.9 | 103.8 | 18,127 | 6.85 ms | 14.1 MB | 15.6 MB | 7.4 MB |
| Node: node:http + node:sqlite | 35.5 | 56.9 | 103.8 | 107.6 | 17,860 | 6.92 ms | 69.8 MB | 96.8 MB | 153.7 MB |
| Perry: node:http + node:sqlite | 79.5 | 115.6 | 203.5 | 187.7 | 8,844 | 28.27 ms | 18.5 MB | 45.1 MB | 24.1 MB |

### What stands out on servers

- **Rust uses the least CPU on Postgres,** 41 µs per lookup against 48 for the next best (Java on the JVM and Deno, which tie) and 56 to 62 for Node with uWebSockets.js, Bun and C#. That is a gap of 15% to 30%, smaller than on the laptop, where Rust was 35% ahead. On SQLite Rust ntex ties C# JIT on lookups (28.4 and 28.0 µs), and keeps the lead on lists (42 against 60 to 67) and writes (40 against 47 to 53).
- **Bun with its built-in drivers beats Go on Postgres:** 8% to 12% less CPU than Fiber on a lookup, and 20% to 23% less than `net/http`. On SQLite Bun uses 14% less than Fiber on lookups.
- **Deno ties Java and sits ahead of Bun on Postgres lookups** (48 µs against 58 to 60) but falls behind on SQLite (47 against 36), where `node:sqlite` is slower than `bun:sqlite`. It needs three to four times Bun's memory on Postgres.
- **A framework on Bun costs 3% to 4% on a Postgres lookup and 10% to 12% on SQLite.** Hono and Elysia cost about the same, and neither adds much memory.
- **`--aot` still did not make Bun faster under load.** The two builds tie on Postgres and SQLite, and `--aot` cuts the binary from 161 to 43 MB.
- **Java on the JVM is third on Postgres lookups,** and its GraalVM native build costs 33% more CPU on a Postgres lookup and 36% more on SQLite, for about a third less memory after load.
- **C# ties the front of the pack on SQLite lookups** (JIT 28.0 µs, Native AOT 29.3, scriptc 29.3) and is in the middle on Postgres (60 and 63). Native AOT uses less than half of JIT's memory after load (44 against 103 MB on SQLite).
- **Node's HTTP server matters more than anything else about it.** With uWebSockets.js Node uses 56 µs per Postgres lookup against 68.5 on `node:http` (18% less), and 38 against 57 on SQLite (33% less).
- **With the same code and driver, scriptc uses about 8% less CPU than Bun on a Postgres lookup,** 20% less than Node, and 5.7 MB of memory against Bun's 34 and Node's 103. tsn ties Node on Postgres. Deno on `node:http` is the slowest of the established runtimes, and Perry is about twice Bun.
- **tsn with a real Postgres driver is behind:** 87.5 µs on a lookup, 28% more than Node with the same driver and 17% more than Go's `net/http`. With its own driver code it ties Node.
- **Perry is still far behind,** about 4 times Bun on a Postgres lookup with a real driver and about 3 times on SQLite, even built from main. See [its page](wiki/subsystem-perry.md).
- **The `pg` driver costs Node 22% more CPU on a lookup than `postgres` (npm),**.

Raw data: [Postgres](results/2026-12-18-1214-postgres-x86_64.tsv), [SQLite](results/2026-12-18-1748-sqlite-x86_64.tsv); Blood: [Postgres](results/2026-12-23-1420-postgres-x86_64.tsv), [SQLite](results/2026-12-23-1432-sqlite-x86_64.tsv). Each file holds one row per turn, including the CPU of the service, the database and the load generator.

### SQLite tuning experiments on the servers

`./tries.sh --db sqlite` on the same one-core servers (10 paired turns of 2 s, each experiment next to the version it changes). Change in CPU per request, minus is better; the range is the 95% range of the median.

| Version | Experiment | health | book | list of 20 | write | memory after load |
|---|---|---|---|---|---|---|
| sqlite-node | `better`: better-sqlite3 instead of node:sqlite | no clear change (-3% to +1%) | -5% (-7% to -4%) | +23% (+22% to +27%) | no clear change (-1% to +2%) | 96 → 98 MB |
| sqlite-node | `semi64`: more room for short-lived objects | no clear change (-5% to +5%) | +2% (+0% to +3%) | +3% (+1% to +4%) | +1% (+0% to +3%) | 96 → 94 MB |
| sqlite-perry | `release`: the November release instead of a build of main | -35% (-39% to -33%) | -40% (-40% to -38%) | -38% (-39% to -36%) | -39% (-40% to -39%) | 41 → 56 MB |
| sqlite-go-fiber | `gogc400`: garbage collector runs a quarter as often | no clear change (-0% to +1%) | no clear change (-1% to +1%) | no clear change (-2% to +1%) | no clear change (-1% to +2%) | 23 → 36 MB |
| sqlite-rust-axum | `malloc`: system allocator instead of mimalloc | no clear change (-1% to +0%) | +1% (+0% to +2%) | +9% (+6% to +11%) | no clear change (-2% to +0%) | 13 → 9 MB |
| sqlite-scriptc | `speed`: --optimization speed | no clear change (-4% to +1%) | no clear change (-6% to +19%) | -6% (-9% to -4%) | no clear change (-8% to +0%) | 9 → 9 MB |

- **Perry's main branch uses 35% to 40% less CPU than its November release** on every route, so main is the fair one to measure.
- **`better-sqlite3` is 5% cheaper on lookups and 23% dearer on lists** than `node:sqlite`; the other Node, Go and scriptc settings changed nothing outside their ranges.
- **Rust's system allocator costs 9% on lists** and nothing elsewhere, so mimalloc stays.

Raw data: [`results/2026-12-18-2145-sqlite-tries-x86_64.tsv`](results/2026-12-18-2145-sqlite-tries-x86_64.tsv). The Postgres experiments in the wiki are from the laptop and were not rerun.

> The first server run, with a 2-CPU database that held most versions back and only 4 turns, is superseded by this one. Its data is still in [`results/2026-12-18-0327-postgres-x86_64.tsv`](results/2026-12-18-0327-postgres-x86_64.tsv).

A **multi-core run** (the same servers with more cores for the service) will only happen if [support covers it](#supporting-the-runs). It is where Go, Rust, C# and Java should pull ahead.

## Results on a laptop (17 December 2026): a local smoke test

Not a benchmark: older versions than the server results above, and the service, the database and the load generator share one machine. Apple silicon laptop (arm64), Docker in a Linux VM, 17 December 2026. Median of 15 turns. The four middle columns are the
service's CPU time per request in µs, lower is better. Sorted by `book`.

### Postgres, with drivers you would ship

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| Rust: axum + tokio-postgres | 3.2 | 6.4 | 15.2 | 22.7 | 153,726 | 0.86 ms | 9.3 MB | 11.3 MB | 1.5 MB |
| Rust: ntex + tokio-postgres | 3.2 | 6.4 | 14.3 | 22.9 | 153,582 | 0.82 ms | 17.5 MB | 18.0 MB | 3.6 MB |
| Bun without --aot: Bun.serve + Bun.SQL | 3.2 | 9.7 | 16.6 | 26.9 | 102,551 | 1.27 ms | 22.3 MB | 48.0 MB | 144.3 MB |
| Bun AOT: Bun.serve + Bun.SQL | 3.2 | 9.8 | 16.8 | 27.5 | 100,985 | 1.08 ms | 24.2 MB | 42.2 MB | 42.9 MB |
| Deno: Deno.serve + postgres (npm) | 3.6 | 9.9 | 18.6 | 31.6 | 100,235 | 0.97 ms | 49.0 MB | 126.2 MB | 110.4 MB |
| Java JIT: Vert.x + its Postgres client | 3.2 | 10.3 | 22.4 | 38.6 | 95,071 | 0.90 ms | 84.9 MB | 112.5 MB | 59.1 MB |
| Node: uWebSockets.js + postgres (npm) | 3.1 | 10.3 | 21.1 | 29.4 | 95,806 | 1.69 ms | 63.2 MB | 128.7 MB | 160.4 MB |
| Bun AOT: Hono + Bun.SQL | 3.4 | 10.7 | 17.9 | 28.7 | 92,648 | 1.18 ms | 26.0 MB | 42.2 MB | 43.2 MB |
| Bun AOT: Elysia + Bun.SQL | 3.3 | 10.7 | 17.7 | 28.6 | 92,990 | 1.20 ms | 33.1 MB | 46.5 MB | 63.2 MB |
| Java native (GraalVM): Vert.x + its Postgres client | 5.9 | 12.3 | 25.6 | 43.8 | 80,918 | 1.41 ms | 45.9 MB | 60.3 MB | 85.0 MB |
| Go: Fiber + pgx | 3.2 | 13.0 | 28.8 | 30.2 | 76,380 | 1.70 ms | 13.5 MB | 20.7 MB | 13.5 MB |
| Bun AOT: node:http + postgres (npm) | 3.8 | 13.1 | 22.9 | 32.5 | 75,579 | 1.42 ms | 30.9 MB | 52.7 MB | 58.9 MB |
| C# JIT: ASP.NET Core + Npgsql | 4.0 | 13.3 | 22.9 | 33.6 | 74,545 | 1.51 ms | 101.4 MB | 134.4 MB | 122.3 MB |
| Node: node:http + postgres (npm) | 7.1 | 13.9 | 23.4 | 33.7 | 71,327 | 2.38 ms | 67.7 MB | 104.6 MB | 153.3 MB |
| C# Native AOT: ASP.NET Core + Npgsql | 4.2 | 14.6 | 28.8 | 35.4 | 67,812 | 1.62 ms | 39.5 MB | 56.8 MB | 11.0 MB |
| Go: net/http + pgx | 6.7 | 17.2 | 31.7 | 36.1 | 57,820 | 1.89 ms | 11.2 MB | 18.1 MB | 10.4 MB |
| tsn: node:http + postgres (npm) | 6.5 | 17.5 | 32.3 | 34.8 | 57,143 | 1.68 ms | 17.4 MB | 50.0 MB | 12.4 MB |
| Node: node:http + pg | 7.2 | 19.1 | 43.2 | 38.3 | 52,212 | 4.00 ms | 66.6 MB | 100.4 MB | 153.3 MB |
| Perry: node:http + postgres (npm) | 16.6 | 60.2 | 315.6 | 112.1 | 16,648 | 6.36 ms | 24.8 MB | 58.4 MB | 31.0 MB |
| Perry: node:http + pg | 16.8 | 61.3 | 124.8 | 112.4 | 16,371 | 6.58 ms | 24.9 MB | 53.4 MB | 31.7 MB |

scriptc is missing here because it can't compile a published Postgres package yet.

### Postgres, same code and same hand-written driver

These six run identical TypeScript on `pg-wire.ts`, a small Postgres client written for this repo so that scriptc could take part. It skips
work a real driver has to do, so **compare these rows only with each other**, not with the table above.

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| scriptc: node:http + pg-wire.ts | 3.5 | 8.6 | 18.7 | 24.9 | 115,389 | 0.86 ms | 3.3 MB | 5.5 MB | 1.5 MB |
| Bun AOT: node:http + pg-wire.ts | 3.8 | 9.3 | 16.9 | 27.5 | 106,070 | 1.05 ms | 27.0 MB | 53.8 MB | 42.9 MB |
| tsn: node:http + pg-wire.ts | 6.4 | 12.0 | 25.6 | 30.1 | 83,234 | 1.28 ms | 12.5 MB | 49.2 MB | 6.6 MB |
| Node: node:http + pg-wire.ts | 7.1 | 12.0 | 23.7 | 31.8 | 82,847 | 1.42 ms | 65.6 MB | 103.9 MB | 153.2 MB |
| Deno: node:http + pg-wire.ts | 9.2 | 16.3 | 29.5 | 35.9 | 60,965 | 3.96 ms | 48.0 MB | 143.3 MB | 110.3 MB |
| Perry: node:http + pg-wire.ts | 16.4 | 26.3 | 59.0 | 52.2 | 38,030 | 2.84 ms | 16.9 MB | 40.5 MB | 20.6 MB |

### SQLite

scriptc, tsn, Node, Deno and Perry all use `node:sqlite` here, so one table is fair.

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| Rust: ntex + rusqlite | 3.4 | 4.8 | 14.2 | 11.1 | 209,629 | 0.47 ms | 16.8 MB | 19.9 MB | 5.0 MB |
| Rust: axum + rusqlite | 3.4 | 5.5 | 17.4 | 14.5 | 180,994 | 0.57 ms | 8.4 MB | 11.8 MB | 2.9 MB |
| Bun without --aot: Bun.serve + bun:sqlite | 3.4 | 6.0 | 21.2 | 16.0 | 165,350 | 0.78 ms | 19.5 MB | 39.7 MB | 144.3 MB |
| Bun AOT: Bun.serve + bun:sqlite | 3.5 | 6.3 | 21.7 | 17.1 | 159,435 | 0.81 ms | 21.9 MB | 35.5 MB | 42.2 MB |
| Node: uWebSockets.js + node:sqlite | 3.1 | 6.8 | 27.4 | 18.0 | 146,052 | 0.85 ms | 54.4 MB | 72.3 MB | 160.3 MB |
| scriptc: node:http + node:sqlite | 3.9 | 7.3 | 28.8 | 13.7 | 136,189 | 0.97 ms | 4.9 MB | 8.6 MB | 3.7 MB |
| Bun AOT: Elysia + bun:sqlite | 3.4 | 7.6 | 22.7 | 17.1 | 131,956 | 0.96 ms | 32.6 MB | 42.3 MB | 63.2 MB |
| Bun AOT: node:http + node:sqlite | 4.0 | 7.7 | 23.8 | 18.4 | 129,857 | 0.98 ms | 27.7 MB | 46.2 MB | 44.9 MB |
| Bun AOT: Hono + bun:sqlite | 3.5 | 7.7 | 23.3 | 17.8 | 128,718 | 0.98 ms | 24.2 MB | 37.2 MB | 42.5 MB |
| C# JIT: ASP.NET Core + Microsoft.Data.Sqlite | 4.1 | 8.0 | 32.0 | 15.9 | 125,148 | 0.98 ms | 93.1 MB | 113.8 MB | 122.6 MB |
| Java JIT: Vert.x + sqlite-jdbc | 3.2 | 8.1 | 31.8 | 18.9 | 123,955 | 1.00 ms | 82.9 MB | 115.9 MB | 71.0 MB |
| Go: Fiber + zombiezen | 3.3 | 8.2 | 27.9 | 19.2 | 121,224 | 1.21 ms | 12.2 MB | 23.2 MB | 13.8 MB |
| C# Native AOT: ASP.NET Core + Microsoft.Data.Sqlite | 4.4 | 8.6 | 30.0 | 17.0 | 116,231 | 1.13 ms | 37.3 MB | 46.6 MB | 10.8 MB |
| Go: Fiber + mattn (cgo) | 3.5 | 8.7 | 32.8 | 18.4 | 114,082 | 1.32 ms | 12.1 MB | 20.4 MB | 11.6 MB |
| tsn: node:http + node:sqlite | 6.6 | 10.6 | 23.1 | 20.3 | 94,065 | 1.31 ms | 13.5 MB | 44.2 MB | 7.6 MB |
| Deno: Deno.serve + node:sqlite | 3.8 | 11.1 | 41.9 | 22.1 | 89,857 | 1.00 ms | 44.5 MB | 82.5 MB | 110.3 MB |
| Node: node:http + node:sqlite | 7.0 | 11.7 | 31.9 | 23.6 | 85,223 | 1.43 ms | 66.2 MB | 89.7 MB | 153.2 MB |
| Java native (GraalVM): Vert.x + sqlite-jdbc | 6.0 | 11.8 | 31.8 | 23.7 | 85,206 | 1.49 ms | 48.0 MB | 55.0 MB | 83.8 MB |
| Go: net/http + zombiezen | 6.4 | 12.1 | 31.3 | 22.4 | 82,626 | 1.69 ms | 9.4 MB | 20.6 MB | 10.2 MB |
| Perry: node:http + node:sqlite | 17.0 | 22.3 | 50.8 | 39.2 | 44,959 | 3.08 ms | 17.6 MB | 43.0 MB | 22.2 MB |

### What stands out

- **A Rust version has the lowest CPU on every database route.**
- **Bun with its built-in drivers beats Go on reads:** 22% to 42% less CPU than Go Fiber and 43% to 48% less than `net/http`. On writes it
  uses 9% to 11% less than Fiber. Bun uses about twice Fiber's memory.
- **Deno ties Bun on Postgres and falls well behind on SQLite,** where it uses 76% more CPU on a lookup and twice as much on a list. It needs
  about three times Bun's memory on Postgres.
- **A framework costs Bun about 9% on a Postgres lookup and about 21% on SQLite,** where the database does less of the work. Hono and Elysia cost
  the same, and neither adds memory.
- **Java on the JVM is close to Bun on Postgres lookups** (10.3 µs against 9.8) but costs the most of the leading group on writes. GraalVM's
  native build halves memory and costs 19% more on a Postgres lookup and 46% more on SQLite, the same trade C# makes.
- **Node's HTTP server matters more than anything else about it.** On uWebSockets.js, Node uses less CPU than Go Fiber on lookups with both databases and is close
  to Bun. On plain `node:http` it falls behind Fiber.
- **Node, Deno and the JIT builds of C# and Java need the most memory,** 100 to 145 MB after load on Postgres.
- **With the same code and driver, scriptc uses about 8% less CPU than Bun on lookups and writes,** and Bun about 10% less on lists. scriptc does it in 5.5 MB
  of memory against Bun's 54 MB. On SQLite, scriptc's writes cost the least of anything but Rust.
- **Perry is far behind for now:** about 2.8 times Bun's CPU on a lookup with the same code on either database. Its main branch is much faster
  than its November release, so it is moving quickly. See [its page](wiki/subsystem-perry.md).
- **C# ties Go Fiber on Postgres lookups with its normal JIT build,** at 134 MB against 21 MB. It needs about a minute of traffic to get there.
  Native AOT costs about 10% more CPU on a lookup, in less than half the memory.
- **`--aot` did not make Bun faster under load.** It cuts the binary from 144 to 43 MB; CPU and memory stay level.
- **On Postgres, tsn with a real driver ties Go's `net/http` on lookups.**
- **The number of database connections mattered more than most compiler and runtime flags** we tried. See [the wiki](wiki/decision-connection-pool.md).

Raw data: [Postgres](results/2026-12-17-1554-postgres-arm64.tsv), [SQLite](results/2026-12-17-1855-sqlite-arm64.tsv). `python3 report.py <file>` also
prints the 95% range of each number; most are within 5%. Memory repeats well within a run, but small versions moved a lot between days:
Rust ntex used 9 MB after load in one run and 18 MB in this one.

## How to run it

You need Docker with at least 4 CPUs, Bash, curl and Python 3.

```sh
./bench.sh                              # Postgres, every version, 15 turns of 3 s per route (the server results use --rounds 10)
./bench.sh --db sqlite                  # the same on SQLite
./bench.sh --only bun,go-fiber --rounds 5
./tries.sh --only go-fiber                # does a tuning option help? Runs it next to the version it changes
./parity.sh bp:bun                      # does a build conform to spec/?
./smoke.sh --dockerfile go              # build versions and run the conformance suite on each (CI does this for all of them)
python3 report.py results/<file>.tsv    # print a results table again
```

`bench.sh` builds everything first. tsn takes about a minute and a half per build, GraalVM about a minute, and the first Perry build
about 20 minutes, because it compiles Perry itself from source. That one needs 8 GB of memory free for Docker, or swap.

To run the service, the database and the load generator on separate machines, see
[three servers](wiki/playbook-three-servers.md).

## Blood

[Blood](https://blood-lang.org) is a pre-alpha language with its own HTTP server, Postgres client and SQLite. Its server rows, marked †, come from
`./bench.sh --only blood --rounds 10 --no-build` and `./bench.sh --db sqlite --only sqlite-blood --rounds 10 --no-build` on 23 December 2026.

- **A separate session.** Same server types, location, CPU model, Docker, Postgres and oha versions and harness as 18 December, but new servers, with
  Blood alone and so taking its turns back to back. No other version was rerun as a control, so treat small gaps as ties. Its 95% range on a
  Postgres lookup is also wide: 69.8 to 78.2 µs.
- **`bsqlite` is not C SQLite.** It is SQLite rewritten in Blood. It can't write to a database that has `ANALYZE` statistics, so Blood's copy, and
  only Blood's, has them dropped.
- **`sql.pg` does not pipeline.** It waits for each answer and hands the request to a worker thread. tokio-postgres sends several queries down one
  connection at once.
- **Release builds keep integer overflow checks,** which the Rust and Go builds don't have.

On Postgres a Blood lookup costs 75.5 µs: level with Go's `net/http` (74.8), 16% more than Go Fiber (65.2) and 1.8 times Rust with axum (41.4).
Its list costs 100 µs against Fiber's 111, its write 119 against 100, and its 9.2 MB after load is the least in that table. On SQLite a lookup ties
Rust with axum (34.4 and 34.3 µs) and the write, 105.7 µs, costs 31% more than Go Fiber's with zombiezen. Its service used 0.94 to 1.02 CPUs, the
database at most 1.54 of 4 and the load generator at most 1.10 of 2. [Its page](wiki/subsystem-blood.md) has the laptop results and experiments.

## What is measured

| Route | Work |
|---|---|
| `health` | No database: the HTTP server alone |
| `book` | One row by primary key |
| `list` | 20 rows through an index |
| `write` | Validate a JSON body, read one row, then insert or update one row |

- Each service gets one CPU and 512 MB. Postgres gets two CPUs of its own and the load generator
  ([oha](https://github.com/hatoo/oha), 64 connections) gets another.
- **CPU per request** is the container's own CPU counter divided by the requests served. It is the number to compare:
  it moves less than requests per second when the machine is busy.
- Memory is the process's resident memory (RSS), the median of three starts. "After load" is the highest reading after 15 seconds of steady load on each route.
- Every version gets 15 seconds of warm-up per route first, so JIT compilers have settled.
- Every version stays up, and they take 3-second turns on the same CPU in a random order. Tables show the median of 15 turns on the laptop and 10 on the servers.
- Every version passes the conformance suite in `parity.sh`: status, content type and body must match the reference answers byte for byte,
  errors included, and it checks what the database sees. (Until 24 December 2026 it was 40 requests compared with Go's `net/http`.)

## Keeping it fair

- **Each language uses the fast, normal choice.** Go uses pgx's own pool, Rust uses tokio-postgres, Bun uses its built-in
  `Bun.SQL` and `bun:sqlite`, Node and Deno use `postgres` (npm) and `node:sqlite`, C# uses Npgsql, Java uses Vert.x's own client. All use prepared statements, and a
  pool of 10 connections on Postgres.
- **"Same code" rows** run identical TypeScript on Bun, Node, Deno, tsn, scriptc and Perry, so those rows compare compilers, not libraries.
- **`pg-wire.ts` has an unfair advantage.** It is a small Postgres client written for this repo because scriptc can't
  compile the npm ones. It skips passwords, TLS and most type handling, so every row that uses it looks better than a real
  client would. That is why those rows have their own table, and why every other TypeScript runtime runs it too.
- **SQLite versions differ slightly:** each library bundles its own SQLite release. All use WAL mode, `synchronous = normal`,
  foreign keys on and one connection.
- **The `postgres` (npm) rows use 4.x.** 3.x slows down the longer it runs under constant load.
- **tsn, scriptc and Perry are young.** None should be taken as production-ready because it does well here. Perry is built from its
  main branch (commit `0e1107d` for the server results, `713eac5` for the laptop's), which is newer than its last release; the release is measured against it on [its page](wiki/subsystem-perry.md).
- **The Bun rows use `--aot`,** which is in Bun 1.5.0. The server results were built with `1.5.0-canary.1+9749a871a`, the commit released as 1.5.0 that day, and `docker/bun.Dockerfile` now pins the release by digest (the laptop results used `1.5.0-canary.1+9ffa33620`); `BUN_IMAGE` picks another.

## Add a version

Start from [`spec/`](spec/spec.md), and see [the guide](wiki/playbook-add-a-version.md). Corrections from people
who know a language or library better are very welcome.

## Supporting the runs

The server runs are paid out of pocket. [Buy me a coffee](https://www.buymeacoffee.com/keonik) to fund more of them; multi-core runs will only
happen if support covers them. [What each run cost](docs/costs.md).

## Licence

MIT

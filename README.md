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

**Each language gets its best known case,** set by [the best-build rule](#the-best-build-rule).
This is a TypeScript developer's project, built with help from agents and contributors, so some of it may be wrong. If something does not add up,
[open an issue](https://github.com/keonik/bench-please/issues/new?template=something-doesnt-add-up.yml) or [send a better version](CONTRIBUTING.md).
The owner reviews it and reruns it on the servers when possible. New published numbers come only from those runs.

**The [wiki](wiki/index.md) explains how each stack is tuned, what else was tried and what it did.**

**[Explore every run over time](https://keonik.github.io/bench-please/results/)**; rebuild the page after a run with `bun scripts/results/build.js`.

## The best-build rule

**Each language or runtime is represented by its best build that passes the conformance suite, whatever driver it uses,** including drivers written
in this repo.

- **Best** means lowest on the measure being compared (a route's CPU per request, or memory after load), on that database.
- **Own driver:** `pg-wire.ts` is a Postgres client written for this repo. It does less work than a published driver (no passwords, no TLS, little type
  handling), so every summary that rests on it says "own driver".
- **Ties:** gaps under 4% on server numbers, or under 10% on laptop numbers, are ties.

The aim is each language's best known case, not the first library suggested. [Takeaways by language](#takeaways-by-language) says what that means for you.

## Results on servers, one core (Hetzner CCX, 26 December 2026)

Each service is pinned to **one dedicated CPU** on its own server, with the database and the load generator on other servers, as in
[the playbook](wiki/playbook-three-servers.md). Run with `./bench.sh --rounds 5` and `./bench.sh --db sqlite --rounds 5`.
**Every number is the median of 5 turns of 3 s per route** (the 18 December run used 10), after 15 s of warm-up per route, with every version,
Blood included, taking short turns in a random order in one session. CPU per request is in µs, lower is better, and tables are sorted by `book`.
[The spread of the 5 turns](#how-much-the-numbers-move) shows how much of a gap is noise.

| | Service | Database | Load generator |
|---|---|---|---|
| Postgres run | CCX13 (2 dedicated vCPU, 8 GB), pinned to CPU 1, CPU 0 left for the system | CCX23 (4 dedicated vCPU, 16 GB), Postgres 19.0, `shared_buffers=256MB` | CCX13 (2 dedicated vCPU, 8 GB), [oha](https://github.com/hatoo/oha) 1.17.0, 64 connections |
| SQLite run | CCX13, pinned to CPU 1 | none: the database file is on the service's disk | CCX13 |

All servers are in Helsinki (hel1) on one private network, AMD EPYC-Milan, Ubuntu 24.04, Docker 29.10.2. Only SSH from the machine that started the run was
open to the internet, and a fourth small server ran the script. The images were built on GitHub's x86-64 runners, each checked there with `parity.sh`
against the conformance suite, and loaded onto the service server, so the servers only measured.

**Do not compare these numbers with the 18 December ones directly.** Most rows measure 25% to 45% cheaper, including stacks whose code and
runtime did not change (Node and Go's `net/http`), so most of that is the new servers or the session, not the version bumps. From this run on, two
[frozen control images](wiki/subsystem-measurement.md) (Rust with axum, and Node on `node:http`) run in every session and are never rebuilt, so a later
session can be compared against them.

### How much the numbers move

The frozen controls are built from the same code as the `rust-axum` and `node-portable` rows, so the gap between each pair is noise: **up to 2%.** Across
the 5 turns of one version, the highest and lowest turn are typically 2% to 3% apart and at worst 11%. Gaps under 4% are ties.

The range below is the lowest and highest of the 5 turns, CPU per request in µs.

<details><summary>Postgres spread</summary>

| Version | book | list of 20 | write | 200s |
|---|---|---|---|---|
| Rust: ntex + tokio-postgres | 27.5-28.2 | 41.5-41.9 | 51.9-52.7 | 99.99% |
| Rust: axum + tokio-postgres | 27.9-28.3 | 40.4-41.3 | 50.6-51.7 | 99.99% |
| Frozen control: Rust: axum + tokio-postgres | 28.1-28.9 | 41.3-41.6 | 50.4-52.8 | 99.99% |
| Deno: Deno.serve + postgres (npm) | 33.4-36.7 | 57.4-59.0 | 56.2-58.0 | 99.99% |
| Java JIT: Vert.x + its Postgres client | 33.6-34.3 | 46.3-51.6 | 63.2-65.2 | 99.99% |
| Node: uWebSockets.js + postgres (npm) | 34.6-37.9 | 53.9-54.6 | 52.9-54.8 | 99.99% |
| Bun AOT: node:http + pg-wire.ts | 35.1-35.7 | 49.1-50.6 | 55.3-56.3 | 99.99% |
| scriptc: node:http + pg-wire.ts | 35.2-36.0 | 57.1-58.1 | 52.0-53.1 | 99.99% |
| Bun without --aot: Bun.serve + Bun.SQL | 35.2-37.1 | 51.0-52.6 | 54.2-55.2 | 99.99% |
| Bun AOT: Bun.serve + Bun.SQL | 35.8-36.5 | 49.8-50.5 | 52.8-54.2 | 99.99% |
| Bun AOT: Hono + Bun.SQL | 36.1-37.1 | 50.8-51.4 | 53.6-54.3 | 99.99% |
| Bun AOT: Elysia + Bun.SQL | 37.2-37.9 | 52.1-53.6 | 55.4-56.5 | 99.99% |
| Frozen control: Node: node:http + pg-wire.ts | 37.8-39.2 | 58.5-61.1 | 59.4-62.4 | 99.99% |
| tsn: node:http + pg-wire.ts | 38.1-38.7 | 61.1-62.9 | 60.0-61.1 | 99.99% |
| Go: Fiber + pgx | 38.0-38.6 | 62.3-66.2 | 65.7-66.2 | 99.99% |
| Node: node:http + pg-wire.ts | 37.8-39.1 | 59.8-61.2 | 59.5-62.4 | 99.99% |
| Java native (GraalVM): Vert.x + its Postgres client | 39.5-39.9 | 60.4-64.4 | 74.0-74.7 | 99.99% |
| Bun AOT: node:http + postgres (npm) | 40.3-40.5 | 57.0-58.6 | 59.5-61.0 | 99.99% |
| C# JIT: ASP.NET Core + Npgsql | 40.8-41.8 | 66.4-70.2 | 70.3-76.8 | 99.99% |
| Node: node:http + postgres (npm) | 41.2-45.4 | 57.1-61.8 | 60.0-62.6 | 99.99% |
| C# Native AOT: ASP.NET Core + Npgsql | 43.0-44.6 | 75.2-77.8 | 75.4-81.3 | 99.99% |
| Go: net/http + pgx | 46.6-47.2 | 74.5-76.4 | 75.7-76.6 | 99.99% |
| tsn: node:http + postgres (npm) | 46.1-47.9 | 74.1-74.7 | 73.9-76.8 | 99.99% |
| Deno: node:http + pg-wire.ts | 48.0-51.3 | 73.0-75.0 | 75.1-76.4 | 99.99% |
| Node: node:http + pg | 48.3-51.6 | 92.7-94.3 | 77.2-81.4 | 99.99% |
| Blood: pkg/http + sql.pg | 60.9-62.1 | 82.1-83.7 | 97.9-98.7 | 99.99% |
| Perry: node:http + pg-wire.ts | 65.3-65.8 | 131.8-134.1 | 112.8-113.5 | 99.98% |
| Perry: node:http + pg | 143.5-144.6 | 264.9-268.5 | 266.2-269.9 | 99.99% |
| Perry: node:http + postgres (npm) | 147.5-149.7 | 638.7-644.4 | 274.9-279.0 | 100.00% |

</details>

<details><summary>SQLite spread</summary>

| Version | book | list of 20 | write | 200s |
|---|---|---|---|---|
| Frozen control: Rust: axum + rusqlite | 20.8-21.0 | 35.5-36.1 | 36.7-37.4 | 99.99% |
| Rust: ntex + rusqlite | 20.7-21.4 | 35.3-36.6 | 35.7-36.6 | 99.99% |
| Rust: axum + rusqlite | 20.9-21.2 | 35.2-36.1 | 37.0-37.9 | 99.99% |
| Bun AOT: Bun.serve + bun:sqlite | 22.0-23.0 | 43.6-45.5 | 40.2-41.5 | 99.99% |
| Node: uWebSockets.js + node:sqlite | 22.4-22.7 | 53.6-54.3 | 41.0-41.9 | 99.99% |
| Bun without --aot: Bun.serve + bun:sqlite | 22.3-23.2 | 43.8-44.6 | 40.3-42.1 | 99.99% |
| Blood: pkg/http + sql.sqlite (bsqlite) | 22.4-23.0 | 48.7-49.6 | 55.8-57.2 | 99.99% |
| Bun AOT: Hono + bun:sqlite | 23.3-23.8 | 46.5-47.0 | 42.0-43.3 | 99.99% |
| Bun AOT: node:http + node:sqlite | 23.2-23.9 | 46.5-48.8 | 43.2-45.3 | 99.99% |
| Bun AOT: Elysia + bun:sqlite | 23.7-24.0 | 46.5-47.5 | 43.0-43.6 | 99.99% |
| scriptc: node:http + node:sqlite | 23.7-24.6 | 56.0-58.3 | 40.0-41.3 | 99.99% |
| Go: Fiber + zombiezen | 24.0-24.2 | 49.6-51.3 | 43.7-45.2 | 99.99% |
| Java JIT: Vert.x + sqlite-jdbc | 24.2-25.2 | 59.2-60.8 | 45.5-47.3 | 99.99% |
| Go: Fiber + mattn (cgo) | 24.6-25.7 | 58.4-59.7 | 44.6-45.5 | 99.99% |
| Deno: Deno.serve + node:sqlite | 25.1-25.4 | 72.5-75.9 | 46.7-47.1 | 99.99% |
| C# JIT: ASP.NET Core + Microsoft.Data.Sqlite | 25.5-26.9 | 59.1-60.7 | 45.4-45.7 | 99.99% |
| tsn: node:http + node:sqlite | 27.4-27.7 | 45.9-46.8 | 51.5-53.3 | 99.99% |
| C# Native AOT: ASP.NET Core + Microsoft.Data.Sqlite | 27.0-28.5 | 61.7-63.7 | 46.1-47.1 | 99.99% |
| Frozen control: Node: node:http + node:sqlite | 27.8-29.6 | 58.4-60.1 | 51.4-56.0 | 99.99% |
| Java native (GraalVM): Vert.x + sqlite-jdbc | 27.5-28.3 | 57.8-59.5 | 53.0-55.7 | 99.99% |
| Node: node:http + node:sqlite | 27.8-28.6 | 57.9-59.6 | 52.3-54.8 | 99.99% |
| Go: net/http + zombiezen | 29.4-30.3 | 54.2-55.3 | 52.0-54.0 | 99.99% |
| Perry: node:http + node:sqlite | 52.6-55.1 | 99.9-103.3 | 109.3-115.3 | 99.99% |

</details>

### What the checks show

CPUs in use during a turn, computed from the run itself: the CPU time per request recorded for each machine, times requests per second. The service should be near 1.0,
and the database and load generator should have room. Median over the versions, with the lowest and highest version in brackets. Per-turn data is in the raw files.

**Postgres** (database has 4 CPUs, load generator 2):

| Route | Service | Database | Load generator |
|---|---|---|---|
| health | 0.92 (0.77-1.01) | 0.01 (0.01-0.01) | 1.13 (0.71-1.15) |
| book | 1.01 (0.80-1.01) | 1.40 (0.29-1.80) | 0.66 (0.26-0.90) |
| list | 1.01 (0.92-1.03) | 1.46 (0.12-2.05) | 0.62 (0.16-0.89) |
| write | 1.01 (0.34-1.02) | 2.70 (0.55-2.87) | 0.49 (0.20-0.55) |

**SQLite** (no database server, load generator 2 CPUs):

| Route | Service | Database | Load generator |
|---|---|---|---|
| health | 0.91 (0.75-1.01) | 0.00 (0.00-0.00) | 1.13 (0.70-1.15) |
| book | 1.01 (0.92-1.01) | 0.00 (0.00-0.00) | 1.07 (0.53-1.12) |
| list | 1.01 (1.00-1.01) | 0.00 (0.00-0.00) | 0.73 (0.43-1.06) |
| write | 0.97 (0.96-1.00) | 0.00 (0.00-0.00) | 0.60 (0.32-0.74) |

- **On `book` and `list` the service is the bottleneck** at 1.0 of its 1 CPU, except Java (0.80 on a Postgres lookup, 0.89 for its native build).
- **On `health` many versions were not saturated** (as low as 0.75 of a CPU), while the load generator used about 1.1 of its 2 CPUs. Read the `health`
  column as measured under less than full load.
- **On Postgres writes Java shows 0.34 to 0.38 of a CPU,** so it was waiting rather than computing.
- **The Postgres server used at most 2.87 of its 4 CPUs.**

### Versions used

| Runtime | Version | Libraries | Version |
|---|---|---|---|
| Bun | 1.5.0 (revision `9749a871a`), which also builds the bundles for Node, Deno, tsn and Perry | Bun.SQL, bun:sqlite | built in |
| Node | 26.15.1 | postgres (npm) / pg / uWebSockets.js | 4.3.0 / 8.23.1 / 20.72.0 |
| Deno | 2.9.10 | Hono / Elysia | 5.0.6 / 1.4.34 |
| Go | 1.27.5 | Fiber / pgx / zombiezen / mattn | 3.8.0 / 5.14.0 / 1.4.2 / 1.14.55 |
| Rust | 1.101.0 | axum / ntex / tokio-postgres / rusqlite / tokio / mimalloc | 0.8.9 / 4.13.4 / 0.7.19 / 0.44.0 / 1.55.0 / 0.1.52 |
| .NET | SDK 11.0.101 (Native AOT and JIT) | Npgsql / Microsoft.Data.Sqlite | 11.0.0 / 11.0.1 |
| Java | Temurin 25.0.5.1 (JIT), GraalVM 25.0.4 (native) | Vert.x / sqlite-jdbc / avaje-jsonb / scram-client | 5.2.5 / 3.55.0.0 / 3.17 / 3.4 |
| tsn | v0.7.0 | | |
| scriptc | 0.6.0 | | |
| Perry | main at `e8516c3` (see [its page](wiki/subsystem-perry.md)) | | |
| Blood | v0.0.23 | pkg/http, pkg/pg, pkg/bsqlite, pkg/sql | that tag, commit `f3fc22c` |
| Postgres | 19.0 (`postgres:19-alpine`, pinned by digest) | SQLite | whatever each library bundles |

Java stays on the 25 LTS so that both Java rows share a JDK. The native row uses Oracle GraalVM 25.0.4; GraalVM Community has newer 25.x releases, which are
a different edition and are not measured.

### Postgres, with drivers you would ship (one core, servers)

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| Rust: ntex + tokio-postgres | 16.5 | 27.9 | 41.7 | 52.5 | 36,137 | 2.35 ms | 19.9 MB | 17.8 MB | 3.8 MB |
| Rust: axum + tokio-postgres | 16.3 | 28.2 | 41.1 | 51.3 | 35,679 | 2.42 ms | 9.4 MB | 11.2 MB | 1.5 MB |
| Frozen control: Rust: axum + tokio-postgres | 16.2 | 28.7 | 41.5 | 52.5 | 35,061 | 2.46 ms | 9.4 MB | 11.3 MB | 1.5 MB |
| Deno: Deno.serve + postgres (npm) | 17.5 | 33.8 | 58.4 | 57.0 | 29,729 | 2.98 ms | 51.3 MB | 125.8 MB | 110.3 MB |
| Java JIT: Vert.x + its Postgres client | 17.1 | 34.0 | 49.2 | 64.5 | 23,446 | 4.62 ms | 92.7 MB | 121.3 MB | 61.1 MB |
| Node: uWebSockets.js + postgres (npm) | 15.8 | 35.3 | 54.2 | 53.6 | 28,568 | 3.56 ms | 65.9 MB | 100.1 MB | 161.2 MB |
| Bun without --aot: Bun.serve + Bun.SQL | 17.0 | 36.2 | 51.4 | 54.7 | 27,784 | 3.76 ms | 23.9 MB | 43.7 MB | 161.1 MB |
| Bun AOT: Bun.serve + Bun.SQL | 16.9 | 36.3 | 50.1 | 54.0 | 27,751 | 3.61 ms | 25.2 MB | 30.4 MB | 42.9 MB |
| Bun AOT: Hono + Bun.SQL | 17.4 | 36.7 | 51.1 | 54.0 | 27,446 | 3.28 ms | 26.5 MB | 32.8 MB | 43.2 MB |
| Bun AOT: Elysia + Bun.SQL | 17.3 | 37.5 | 52.4 | 55.5 | 26,765 | 3.55 ms | 33.3 MB | 42.7 MB | 65.4 MB |
| Go: Fiber + pgx | 17.2 | 38.4 | 65.8 | 66.2 | 26,213 | 3.88 ms | 13.5 MB | 21.3 MB | 14.3 MB |
| Java native (GraalVM): Vert.x + its Postgres client | 20.1 | 39.7 | 61.3 | 74.2 | 22,312 | 5.01 ms | 46.1 MB | 64.0 MB | 87.4 MB |
| Bun AOT: node:http + postgres (npm) | 18.3 | 40.4 | 58.4 | 59.9 | 24,924 | 4.12 ms | 31.5 MB | 49.1 MB | 60.9 MB |
| C# JIT: ASP.NET Core + Npgsql | 19.3 | 41.4 | 68.6 | 71.4 | 24,257 | 4.39 ms | 73.5 MB | 108.3 MB | 113.0 MB |
| Node: node:http + postgres (npm) | 21.0 | 42.1 | 58.3 | 60.8 | 23,913 | 5.58 ms | 70.9 MB | 107.0 MB | 153.8 MB |
| C# Native AOT: ASP.NET Core + Npgsql | 19.9 | 44.1 | 76.2 | 77.5 | 22,822 | 4.52 ms | 21.6 MB | 40.6 MB | 10.9 MB |
| Go: net/http + pgx | 22.0 | 46.9 | 75.6 | 76.2 | 21,469 | 4.27 ms | 10.7 MB | 17.7 MB | 10.8 MB |
| tsn: node:http + postgres (npm) | 21.0 | 46.9 | 74.4 | 75.3 | 21,476 | 4.18 ms | 18.3 MB | 21.2 MB | 12.7 MB |
| Node: node:http + pg | 22.2 | 51.3 | 93.5 | 77.5 | 19,646 | 9.36 ms | 69.9 MB | 107.5 MB | 153.8 MB |
| Blood: pkg/http + sql.pg | 16.1 | 61.4 | 82.7 | 98.3 | 16,322 | 6.43 ms | 5.4 MB | 9.0 MB | 2.6 MB |
| Perry: node:http + pg | 38.2 | 144.1 | 266.4 | 267.2 | 7,041 | 14.89 ms | 26.0 MB | 61.6 MB | 36.5 MB |
| Perry: node:http + postgres (npm) | 37.2 | 148.1 | 641.8 | 277.3 | 6,839 | 15.69 ms | 25.9 MB | 55.0 MB | 36.2 MB |

### Postgres, same code and same hand-written driver (one core, servers)

**Own driver:** every row here uses `pg-wire.ts`, a small Postgres client written for this repo so that scriptc could take part (see "Keeping it fair").
Among themselves these rows compare compilers. Against other rows they count under [the best-build rule](#the-best-build-rule).

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| Bun AOT: node:http + pg-wire.ts | 18.4 | 35.6 | 50.0 | 55.7 | 28,284 | 3.48 ms | 27.7 MB | 37.8 MB | 42.6 MB |
| scriptc: node:http + pg-wire.ts | 17.7 | 36.0 | 57.8 | 52.7 | 27,958 | 2.85 ms | 3.5 MB | 5.3 MB | 1.4 MB |
| Frozen control: Node: node:http + pg-wire.ts | 21.0 | 38.1 | 59.6 | 59.8 | 26,389 | 4.14 ms | 68.8 MB | 104.3 MB | 153.7 MB |
| tsn: node:http + pg-wire.ts | 20.9 | 38.4 | 61.7 | 60.4 | 26,234 | 3.48 ms | 13.0 MB | 12.7 MB | 6.4 MB |
| Node: node:http + pg-wire.ts | 20.8 | 38.8 | 59.9 | 60.7 | 25,959 | 4.01 ms | 68.8 MB | 103.6 MB | 153.7 MB |
| Deno: node:http + pg-wire.ts | 30.4 | 50.3 | 74.1 | 75.5 | 20,036 | 8.07 ms | 47.8 MB | 145.9 MB | 110.2 MB |
| Perry: node:http + pg-wire.ts | 38.1 | 65.7 | 133.3 | 113.1 | 15,366 | 6.75 ms | 18.2 MB | 43.2 MB | 24.5 MB |

### SQLite (one core, servers)

scriptc, tsn, Node, Deno and Perry all use `node:sqlite` here, so one table is fair.

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| Frozen control: Rust: axum + rusqlite | 16.3 | 20.9 | 35.6 | 37.0 | 44,000 | 1.86 ms | 9.2 MB | 12.8 MB | 3.2 MB |
| Rust: ntex + rusqlite | 16.6 | 21.0 | 36.2 | 36.2 | 45,248 | 1.82 ms | 17.6 MB | 20.8 MB | 5.4 MB |
| Rust: axum + rusqlite | 16.2 | 21.1 | 35.9 | 37.4 | 44,244 | 1.85 ms | 9.3 MB | 13.4 MB | 3.2 MB |
| Bun AOT: Bun.serve + bun:sqlite | 17.0 | 22.5 | 44.6 | 40.9 | 43,062 | 2.43 ms | 23.6 MB | 27.7 MB | 42.2 MB |
| Node: uWebSockets.js + node:sqlite | 15.7 | 22.5 | 54.0 | 41.4 | 43,236 | 2.43 ms | 57.3 MB | 75.9 MB | 161.0 MB |
| Bun without --aot: Bun.serve + bun:sqlite | 17.0 | 22.9 | 43.8 | 41.1 | 42,864 | 2.59 ms | 21.0 MB | 35.7 MB | 161.1 MB |
| Blood: pkg/http + sql.sqlite (bsqlite) | 15.8 | 22.9 | 49.1 | 56.3 | 43,123 | 2.56 ms | 9.8 MB | 27.3 MB | 6.4 MB |
| Bun AOT: Hono + bun:sqlite | 17.6 | 23.4 | 46.7 | 43.0 | 42,141 | 2.72 ms | 25.3 MB | 29.2 MB | 42.4 MB |
| Bun AOT: node:http + node:sqlite | 18.0 | 23.8 | 47.4 | 43.8 | 42,115 | 2.78 ms | 28.9 MB | 41.2 MB | 44.9 MB |
| Bun AOT: Elysia + bun:sqlite | 17.4 | 23.9 | 47.0 | 43.3 | 41,924 | 2.85 ms | 33.1 MB | 36.3 MB | 65.4 MB |
| scriptc: node:http + node:sqlite | 17.6 | 24.1 | 57.3 | 41.0 | 41,742 | 2.21 ms | 5.5 MB | 9.1 MB | 3.6 MB |
| Go: Fiber + zombiezen | 17.2 | 24.1 | 49.7 | 44.4 | 41,564 | 2.88 ms | 13.2 MB | 22.2 MB | 14.8 MB |
| Java JIT: Vert.x + sqlite-jdbc | 17.2 | 24.3 | 60.6 | 46.2 | 41,226 | 2.89 ms | 93.1 MB | 115.1 MB | 73.0 MB |
| Go: Fiber + mattn (cgo) | 17.1 | 25.1 | 59.0 | 45.0 | 40,083 | 3.05 ms | 13.4 MB | 21.8 MB | 12.6 MB |
| Deno: Deno.serve + node:sqlite | 17.5 | 25.4 | 74.1 | 46.9 | 39,678 | 1.85 ms | 47.5 MB | 132.9 MB | 110.2 MB |
| C# JIT: ASP.NET Core + Microsoft.Data.Sqlite | 19.4 | 26.2 | 59.6 | 45.5 | 38,205 | 2.78 ms | 68.0 MB | 103.6 MB | 113.3 MB |
| tsn: node:http + node:sqlite | 20.9 | 27.5 | 46.2 | 52.5 | 36,655 | 3.34 ms | 14.1 MB | 17.6 MB | 7.4 MB |
| C# Native AOT: ASP.NET Core + Microsoft.Data.Sqlite | 20.5 | 27.7 | 62.7 | 46.6 | 36,367 | 2.66 ms | 20.1 MB | 40.6 MB | 10.6 MB |
| Frozen control: Node: node:http + node:sqlite | 20.9 | 28.1 | 58.5 | 53.3 | 35,842 | 3.44 ms | 69.7 MB | 96.8 MB | 153.7 MB |
| Java native (GraalVM): Vert.x + sqlite-jdbc | 20.1 | 28.2 | 58.5 | 54.2 | 35,755 | 3.49 ms | 49.4 MB | 62.9 MB | 85.5 MB |
| Node: node:http + node:sqlite | 20.9 | 28.3 | 58.9 | 53.7 | 35,591 | 3.49 ms | 69.7 MB | 97.7 MB | 153.7 MB |
| Go: net/http + zombiezen | 21.7 | 29.8 | 54.6 | 53.5 | 33,758 | 3.70 ms | 10.2 MB | 19.9 MB | 10.7 MB |
| Perry: node:http + node:sqlite | 38.4 | 54.2 | 101.8 | 112.6 | 18,639 | 11.92 ms | 18.7 MB | 33.5 MB | 26.2 MB |

### What stands out on servers

- **Rust uses the least CPU on Postgres,** 28 µs per lookup against 34 for the next best (Deno and Java on the JVM). On SQLite it leads lookups by less
  (21 µs against 22.5 for Bun and Node with uWebSockets.js) and lists by about 20% (36 against 44 and up).
- **Bun's best beats Go's best on lookups:** 7% less CPU than Fiber on both databases. On Postgres that is Bun on `node:http` with `pg-wire.ts`
  (own driver, 35.6 µs against 38.4), which ties `Bun.serve` with its built-in `Bun.SQL` (36.2).
- **Deno's best beats Bun's best on Postgres lookups** (33.8 µs against 35.6, own driver) but is behind on SQLite (25.4 against 22.5, and 74 against 44 on
  lists). On Postgres it needs about four times the memory of Bun's `--aot` build.
- **A framework on Bun is a tie on a Postgres lookup** and costs 4% to 6% on SQLite.
- **`--aot` still did not make Bun faster under load,** and cuts the binary from 161 to 43 MB.
- **GraalVM's native build costs about 16% more CPU than the JVM on a lookup** on both databases, for about half the memory after load.
- **C# Native AOT costs 6% to 7% more CPU on a lookup than the JIT build,** for less than half the memory.
- **Node's HTTP server matters more than anything else about it.** With uWebSockets.js Node uses 16% less CPU per Postgres lookup and 20% less on SQLite.
- **With the same code and own driver, scriptc ties Bun on a Postgres lookup** (36.0 µs against 35.6) in 5.3 MB of memory against Bun's 38 and Node's 104.
- **tsn's best ties Go Fiber on a Postgres lookup** (38.4 µs each) in 12.7 MB of memory, on `pg-wire.ts` (own driver). With the `postgres` (npm) driver it
  costs 22% more (46.9 µs).
- **Perry is still far behind:** its best, on `pg-wire.ts` (own driver, 65.7 µs), is 1.8 times Bun's best on a Postgres lookup. With a published driver it
  is about 4 times (144.1). On SQLite it is 2.3 times Bun with identical code.
- **The `pg` driver costs Node 22% more CPU on a lookup than `postgres` (npm).**

Raw data: [Postgres](results/2026-12-26-1024-postgres-x86_64.tsv), [SQLite](results/2026-12-26-1245-sqlite-x86_64.tsv), each with a `.json` beside it
recording the commit, image digests, versions and servers. The previous server results are on the [results page](https://keonik.github.io/bench-please/results/).

### SQLite tuning experiments on the servers

From 18 December 2026, on the versions of that day; not rerun.

`./tries.sh --db sqlite` on the same one-core servers (10 paired turns of 2 s, each experiment next to the version it changes). Change in CPU per request, minus is better; the range is the 95% range of the median.

| Version | Experiment | health | book | list of 20 | write | memory after load |
|---|---|---|---|---|---|---|
| sqlite-node | `better`: better-sqlite3 instead of node:sqlite | no clear change (-3% to +1%) | -5% (-7% to -4%) | +23% (+22% to +27%) | no clear change (-1% to +2%) | 96 → 98 MB |
| sqlite-node | `semi64`: more room for short-lived objects | no clear change (-5% to +5%) | +2% (+0% to +3%) | +3% (+1% to +4%) | +1% (+0% to +3%) | 96 → 94 MB |
| sqlite-perry | `release`: the November release instead of a build of main | -35% (-39% to -33%) | -40% (-40% to -38%) | -38% (-39% to -36%) | -39% (-40% to -39%) | 41 → 56 MB |
| sqlite-go-fiber | `gogc400`: garbage collector runs a quarter as often | no clear change (-0% to +1%) | no clear change (-1% to +1%) | no clear change (-2% to +1%) | no clear change (-1% to +2%) | 23 → 36 MB |
| sqlite-rust-axum | `malloc`: system allocator instead of mimalloc | no clear change (-1% to +0%) | +1% (+0% to +2%) | +9% (+6% to +11%) | no clear change (-2% to +0%) | 13 → 9 MB |
| sqlite-scriptc | `speed`: --optimization speed | no clear change (-4% to +1%) | no clear change (-6% to +19%) | -6% (-9% to -4%) | no clear change (-8% to +0%) | 9 → 9 MB |

- **On SQLite in that session, Perry's November release used 35% to 40% less CPU than the build of main** on every route, in more memory (56 MB against 41).
  The tables use main because the release tested then could not run the `postgres` (npm) driver ([Perry's page](wiki/subsystem-perry.md)).
- **`better-sqlite3` is 5% cheaper on lookups and 23% dearer on lists** than `node:sqlite`; the other Node, Go and scriptc settings changed nothing outside their ranges.
- **Rust's system allocator costs 9% on lists** and nothing elsewhere, so mimalloc stays.

Raw data: [`results/2026-12-18-2145-sqlite-tries-x86_64.tsv`](results/2026-12-18-2145-sqlite-tries-x86_64.tsv). The Postgres experiments in the wiki are from the laptop and were not rerun.

A **multi-core run** (the same servers with more cores for the service) will only happen if [support covers it](#supporting-the-runs). It is where Go, Rust, C# and Java should pull ahead.

## Takeaways by language

From the 26 December server tables above, unless a line says otherwise. Each figure names its row. **Limits:** one core, CPU per request and memory after
load. This says nothing about multi-core throughput, and little about an app whose time goes somewhere other than HTTP, JSON and one small query.
Gaps under 4% are ties.

### Rust

- **CPU:** axum and ntex tie on every database route. Postgres lookup: ntex + tokio-postgres 27.9 µs, axum + tokio-postgres 28.2. SQLite: ntex + rusqlite 21.0,
  axum + rusqlite 21.1.
- **Memory:** axum wins, 11.2 MB against ntex's 17.8 on Postgres and 13.4 against 20.8 on SQLite.
- **Build:** fat LTO, one codegen unit, `panic="abort"`, mimalloc, a single-threaded runtime ([Rust's page](wiki/subsystem-rust.md)).
- **The popular default, axum, costs you nothing here.**
- **Try:** the system allocator if memory matters more than long lists. In the [18 December SQLite experiment](#sqlite-tuning-experiments-on-the-servers) it took
  memory from 13 to 9 MB and cost 9% more CPU on lists.

### Go

- **CPU:** Fiber + pgx: 38.4 µs a Postgres lookup, 65.8 a list, 66.2 a write. SQLite, Fiber + zombiezen: 24.1, 49.7, 44.4.
- **The popular default:** `net/http` + pgx costs 22% more on a Postgres lookup (46.9) and 15% more on lists and writes (75.6, 76.2). On SQLite,
  `net/http` + zombiezen costs 24% more on a lookup (29.8), 10% on a list (54.6) and 20% on a write (53.5).
- **Memory:** `net/http` wins, 17.7 MB against Fiber's 21.3 on Postgres and 19.9 against 22.2 on SQLite.
- **SQLite driver:** Fiber + mattn (cgo) costs 19% more than zombiezen on lists (59.0 against 49.7), 4% on lookups (25.1 against 24.1) and ties on writes.
- **Build:** `CGO` off with zombiezen, `-ldflags "-s -w"`, `-trimpath`, default garbage collector.
- **Try:** Fiber if the service is short of CPU. Do not expect much from `GOGC=400` on SQLite: in the
  [18 December experiment](#sqlite-tuning-experiments-on-the-servers) CPU did not clearly change and memory went from 23 to 36 MB.

### TypeScript and JavaScript

Postgres lookups: Deno 33.8 µs, then Node on uWebSockets.js (35.3) and Bun (35.6, own driver), which tie. Deno's turns range from 33.4 to 36.7, so its lead is narrow.
SQLite lookups: Bun and Node on uWebSockets.js tie at 22.5. Least memory: scriptc.

**Bun**

- **Best:** `Bun.serve` with the built-in drivers. Postgres: 36.3 µs with `--aot`, 36.2 without, both tied with Bun's lowest row (own driver, 35.6).
  SQLite: 22.5 and 22.9.
- **`--aot`:** ties on lookup CPU and saves memory and disk: 30.4 MB against 43.7 on Postgres, 27.7 against 35.7 on SQLite, binary 42.9 against 161.1 MB.
- **`postgres` (npm)** costs 13% more than `pg-wire.ts` on the same `node:http` server (40.4 against 35.6, own driver), and 11% more than `Bun.serve` + `Bun.SQL` (36.3).
- **Try:** `Bun.SQL` and `--aot`. Hono or Elysia are free on a Postgres lookup (36.7, 37.5) and cost 4% to 6% on SQLite (23.4, 23.9).

**Node**

- **Best:** uWebSockets.js, with `postgres` (npm) (35.3 µs, 100.1 MB) or `node:sqlite` (22.5 µs, 75.9 MB).
- **The popular default:** `node:http` costs 19% more CPU on a Postgres lookup (42.1) and 26% more on SQLite (28.3).
- **`pg` against `postgres` (npm)**, both on `node:http`: `pg`, even with pipelining on, costs 22% more on a lookup (51.3 against 42.1), 60% more on a list
  (93.5 against 58.3) and 27% more on a write (77.5 against 60.8), for the same memory.
- **Try:** switch `pg` to `postgres` first, then the server to uWebSockets.js.

**Deno**

- **Best:** `Deno.serve` with `postgres` (npm) (33.8 µs, 125.8 MB) or `node:sqlite` (25.4 µs, 132.9 MB).
- **The popular default:** the `node:http` row costs 49% more on a Postgres lookup (50.3, 145.9 MB). It also runs a different driver, `pg-wire.ts` (own driver).
- **Try:** `Deno.serve`. If SQLite lists matter, measure them first: 74.1 µs against Bun's 44.6.

**tsn**

- **Best:** `pg-wire.ts` (own driver): 38.4 µs and 12.7 MB. SQLite with `node:sqlite`: 27.5 µs and 17.6 MB.
- **With a published driver:** `postgres` (npm) costs 22% more CPU (46.9) and more memory (21.2 MB).
- **Try:** `postgres` (npm) for anything real, since the own driver has no passwords or TLS.

**scriptc**

- **Best, and only Postgres build:** `pg-wire.ts` (own driver): 36.0 µs and 5.3 MB, the least memory of any row. SQLite: 24.1 µs and 9.1 MB.
- **What it costs:** it can't compile `pg` or `postgres` yet. SQLite lists are 57.3 µs against Bun's 44.6.
- **Try:** a small SQLite service where memory is the limit, which needs no own driver.

**Perry**

- **Best:** `pg-wire.ts` (own driver): 65.7 µs and 43.2 MB. SQLite: 54.2 µs and 33.5 MB.
- **With a published driver, use `pg`:** it ties `postgres` (npm) on a lookup (144.1 against 148.1) and is far cheaper on a list (266.4 against 641.8), in a
  little more memory (61.6 against 55.0 MB).
- **Try:** the latest release next to a build of main. An [18 December SQLite experiment](#sqlite-tuning-experiments-on-the-servers) found the November release
  35% to 40% cheaper than that day's main, and neither has been compared since.

### Blood

**Where it is strong**

- **Memory on Postgres:** 9.0 MB, behind only scriptc (5.3, own driver) and ahead of Rust's axum (11.2). Binary 2.6 MB.
- **The HTTP server:** the no-database route, 16.1 µs, ties Rust (16.2 to 16.5) and Node on uWebSockets.js (15.8).
- **SQLite reads:** a lookup (22.9) ties Bun (22.5) and is 5% cheaper than Go Fiber (24.1). A list (49.1) ties Go Fiber (49.7).

**Where it trails, and the likely cause** (none of these causes has been isolated on the servers)

- **Postgres database routes:** lookup 61.4 µs against 27.9 for Rust's ntex and 38.4 for Go Fiber, list 82.7 against 41.1 (Rust axum), write 98.3 against 51.3.
  `sql.pg` gives each query a connection to itself, waits for the answer and hands the request to a worker thread. tokio-postgres keeps several requests'
  queries in flight on one connection.
- **SQLite writes:** 56.3 µs against 36.2 for Rust's ntex and 44.4 for Go Fiber. `bsqlite` is SQLite rewritten in Blood, where the others run C SQLite.
- **SQLite memory:** 27.3 MB after load, against 13.4 for Rust's axum and 19.9 for Go's `net/http`.
- **Overflow checks** stay on in Blood's release builds and are off in the Rust and Go builds. The cost is not measured.
- **io_uring:** Blood's HTTP server prefers it, but [Docker's default seccomp profile](https://github.com/moby/profiles/blob/main/seccomp/default.json) blocks it, so here the
  server falls back to polling. The no-database route already ties, so this does not explain the gap.

**What would help most**

- **Connection sharing with pipelining in `sql.pg`.** `pkg/pg` can already pipeline one caller's batch (`pg.Pipeline`); what is missing is several requests
  sharing a connection. Running queries on the server thread without that is not a shortcut: it cost 51% more on a lookup in a
  [laptop experiment](wiki/subsystem-blood.md#what-was-tried).
- **A profile of the SQLite write path** against C SQLite. `trusted: true` cut write CPU 14% in the same laptop experiments, but it skips checks, so it is not the default.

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

**Own driver:** these six run identical TypeScript on `pg-wire.ts`, a small Postgres client written for this repo so that scriptc could take part.
Among themselves they compare compilers. Against other rows they count under [the best-build rule](#the-best-build-rule), and it skips work a published
driver has to do.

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

- **A Rust version has the lowest CPU on every database route,** except Postgres writes, where it ties scriptc (22.7 µs against 24.9, own driver).
- **Bun's best beats Go's best on reads:** 24% to 42% less CPU than Go Fiber. On writes it uses 11% to 17% less. Bun uses
  about twice Fiber's memory.
- **Deno ties Bun on Postgres and falls well behind on SQLite,** where it uses 85% more CPU on a lookup and twice as much on a list. On Postgres it
  needs about three times the memory of Bun's `--aot` build.
- **A framework on Bun is a tie on a Postgres lookup** (9%) and costs about 21% on SQLite, where the database does less of the work. Hono and Elysia cost
  the same, and neither adds memory.
- **Java on the JVM costs 11% more than Bun's best on a Postgres lookup** (10.3 µs against 9.3, own driver) and ties `Bun.SQL` (9.7), but costs the most of
  the leading group on writes. GraalVM's native build halves memory and costs 19% more on a Postgres lookup and 46% more on SQLite, the same trade C# makes.
- **Node's HTTP server matters more than anything else about it.** On uWebSockets.js, Node uses less CPU than Go Fiber on lookups with both databases,
  and costs 11% more than Bun's best on Postgres (own driver) and 13% more than Bun on SQLite. On plain `node:http` it ties Fiber on Postgres and falls
  well behind it on SQLite.
- **Node, Deno and the JIT builds of C# and Java need the most memory,** 100 to 145 MB after load on Postgres.
- **With the same code and own driver, scriptc ties Bun on every Postgres route,** in 5.5 MB of memory against Bun's 54. On SQLite, scriptc's writes cost the
  least of anything but Rust.
- **Perry is far behind for now:** about 2.8 times Bun's CPU on a lookup with the same code on either database. Its main branch is much faster
  than its November release, so it is moving quickly. See [its page](wiki/subsystem-perry.md).
- **C# ties Go Fiber on Postgres lookups with its normal JIT build,** at 134 MB against 21 MB. It needs about a minute of traffic to get there.
  Native AOT ties the JIT build on a lookup (14.6 µs against 13.3) in less than half the memory.
- **`--aot` did not make Bun faster under load.** It cuts the binary from 144 to 43 MB; CPU and memory stay level.
- **tsn's best ties Go Fiber on a Postgres lookup** (12.0 µs against 13.0), on `pg-wire.ts` (own driver). With `postgres` (npm) it costs 35% more than
  Fiber (17.5 µs).
- **The number of database connections mattered more than most compiler and runtime flags** we tried. See [the wiki](wiki/decision-connection-pool.md).

Raw data: [Postgres](results/2026-12-17-1554-postgres-arm64.tsv), [SQLite](results/2026-12-17-1855-sqlite-arm64.tsv). `python3 report.py <file>` also
prints the 95% range of each number; most are within 5%. Memory repeats well within a run, but small versions moved a lot between days:
Rust ntex used 9 MB after load in one run and 18 MB in this one.

## How to run it

You need Docker with at least 4 CPUs, Bash, curl and Python 3.

```sh
./bench.sh                              # Postgres, every version, 15 turns of 3 s per route (the server results use --rounds 5)
./bench.sh --db sqlite                  # the same on SQLite
./bench.sh --only bun,go-fiber --rounds 5
./tries.sh --only go-fiber                # does a tuning option help? Runs it next to the version it changes
./parity.sh bp:bun                      # does a version pass the conformance suite?
./smoke.sh --dockerfile go              # build versions and run the conformance suite on each (CI does this for all of them)
python3 report.py results/<file>.tsv    # print a results table again
```

`bench.sh` builds everything first. tsn takes about a minute and a half per build, GraalVM about a minute, and the first Perry build
about 20 minutes, because it compiles Perry itself from source. That one needs 8 GB of memory free for Docker, or swap.

To run the service, the database and the load generator on separate machines, see
[three servers](wiki/playbook-three-servers.md).

## Blood

[Blood](https://blood-lang.org) is a pre-alpha language with its own HTTP server, Postgres client and SQLite. Since 26 December 2026 its server rows come from
the same interleaved session as every other version.

- **`bsqlite` is not C SQLite.** It is SQLite rewritten in Blood. It can't write to a database that has `ANALYZE` statistics, so Blood's copy, and
  only Blood's, has them dropped.
- **`sql.pg` does not pipeline.** It waits for each answer and hands the request to a worker thread. tokio-postgres sends several queries down one
  connection at once.
- **Release builds keep integer overflow checks,** which the Rust and Go builds don't have. This costs Blood something.
- **Blood's x86-64 build targets x86-64-v3** (Haswell or Zen), while the Rust and Go builds use their compiler's baseline target. This favours Blood.

On Postgres a Blood lookup costs 61.4 µs: 60% more than Go Fiber (38.4) and 2.2 times Rust with ntex (27.9).
Its `health` route ties the leaders (16.1 µs), its list costs 83 µs and its write 98 against Fiber's 66 for each, and its 9.0 MB after load is the
least of any row but scriptc's 5.3 MB (own driver). On SQLite a lookup (22.9 µs) is level with Bun (22.5) and 9% more than Rust with ntex (21.0), and the write, 56.3 µs,
costs 27% more than Go Fiber's with zombiezen. [Its page](wiki/subsystem-blood.md) has the laptop results and experiments.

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
- Every version stays up, and they take 3-second turns on the same CPU in a random order. Tables show the median of 15 turns on the laptop and 5 on the servers.
- Every version passes the conformance suite in `parity.sh`: status, content type and body must match `conformance/expected.txt` byte for byte,
  errors included, and it checks what the database sees.

## Keeping it fair

- **Each language has its fast, normal choice.** Go uses pgx's own pool, Rust uses tokio-postgres, Bun uses its built-in
  `Bun.SQL` and `bun:sqlite`, Node and Deno use `postgres` (npm) and `node:sqlite`, C# uses Npgsql, Java uses Vert.x's own client. All use prepared statements, and a
  pool of 10 connections on Postgres.
- **"Same code" rows** run identical TypeScript on Bun, Node, Deno, tsn, scriptc and Perry, so those rows compare compilers, not libraries.
- **`pg-wire.ts` has an unfair advantage.** It is a small Postgres client written for this repo because scriptc can't
  compile the npm ones. It skips passwords, TLS and most type handling, so every row that uses it looks better than a real
  client would. That is why those rows have their own table, why every other TypeScript runtime runs it too, and why summaries that rest on it say "own
  driver" ([the best-build rule](#the-best-build-rule)).
- **SQLite versions differ slightly:** each library bundles its own SQLite release. All use WAL mode, `synchronous = normal`,
  foreign keys on and one connection.
- **The `postgres` (npm) rows use 4.x.** 3.x slows down the longer it runs under constant load.
- **tsn, scriptc and Perry are young.** None should be taken as production-ready because it does well here. Perry is built from its
  main branch (commit `e8516c3` for the server results, `713eac5` for the laptop's), which is newer than its last release; the release is measured against it on [its page](wiki/subsystem-perry.md).
- **The Bun rows use `--aot`,** which is in Bun 1.5.0. `docker/bun.Dockerfile` pins the release by digest (the laptop results used `1.5.0-canary.1+9ffa33620`); `BUN_IMAGE` picks another.

## Add a version

See [CONTRIBUTING.md](CONTRIBUTING.md). Corrections from people
who know a language or library better are very welcome.

## Supporting the runs

The server runs are paid out of pocket. [Buy me a coffee](https://www.buymeacoffee.com/keonik) to fund more of them; multi-core runs will only
happen if support covers them. [What each run cost](docs/costs.md).

## Licence

MIT

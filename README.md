# bench-please

One small bookshop API, written for Bun, Node, Deno, tsn, scriptc, Perry, Go, Rust, C# and Java, and measured the same way on Postgres and SQLite.

The question it answers: if you compile TypeScript to a single binary, how close does it get to Go, Rust, C# and Java on an ordinary
"read the database, return JSON" service?

> **What this measures: CPU per request on one core.** Every service is pinned to a single CPU, and the number to compare is how many
> microseconds of that CPU one request costs. It is **not a multi-core throughput test.** Go, Rust, C# and Java use several cores well,
> so they would gain more than the single-threaded runtimes (Bun, Node, Deno, tsn, scriptc, Perry) if given more. A multi-core run is
> planned if there is interest and the funding to pay for the servers.

> **Server results come first. The laptop tables further down are a local smoke test,** not a benchmark: the service, the database and
> the load generator share one machine there, so treat gaps under about 10% as ties.

**The [wiki](wiki/index.md) explains how each stack is tuned, what else was tried and what it did.**

## Results on three servers (Hetzner CCX, 18 December 2026)

> **These are not final numbers. The database server, not the service, was the bottleneck for most versions.** The planned
> three-server layout did not fit: the Hetzner project allows only 8 dedicated vCPUs, so instead of three 4-CPU servers this run used
> a 2-CPU service server, a 2-CPU database server and a 4-CPU load generator. Read the checks below before you use any number here.

Run on `main` at `c8fc7c6`, Postgres only, set up as in [the playbook](wiki/playbook-three-servers.md) and run with `./bench.sh --rounds 5`.
The run was stopped during round 5 to stay inside the time limit, so every number is the **median of 4 turns**, not 15, and the 95% ranges
(below) are wider for it. SQLite and the `tries.sh` experiments were **not run** on servers; the SQLite and tries results further down are still the laptop's.
Raw data: [`results/2026-12-18-0327-postgres-x86_64.tsv`](results/2026-12-18-0327-postgres-x86_64.tsv).

| | Service | Database | Load generator |
|---|---|---|---|
| Hetzner server | bench-app, CCX13 (2 dedicated vCPU, 8 GB) | bench-db, CCX13 (2 dedicated vCPU, 8 GB) | bench-load, CCX23 (4 dedicated vCPU, 16 GB) |
| Setup | pinned to CPU 1, CPU 0 left for the system | all CPUs, Postgres 18, `shared_buffers=256MB` | all CPUs |

All three are in Helsinki (hel1) on one private network, AMD EPYC-Milan, Ubuntu 24.04, Docker 29.1.3. Only SSH from the machine that drove the run was open to the internet.
The columns are the same as the laptop tables: CPU time per request in µs (lower is better), sorted by `book`.

**What the checks show.** The playbook asks for the service at about 100% CPU with the other two servers having room. CPU use below is computed from the run itself (CPU time per request × requests per second, per turn).

| Route | Service CPU, of 1 | Database CPU, of 2 |
|---|---|---|
| `health` | 1.00 | 0.02 |
| `book` | 0.99 (0.65-1.01) | 1.88 (0.91-2.01) |
| `list of 20` | 0.99 | 1.88 |
| `write` | 0.57 | 1.55 |

- The service is at about 100% of its CPU, as it should be, on `health`, and on `book` and `list` for every version except the two Java ones (65-78%).
- **On `book`, `list` and `write` the database is at 1.8-2.0 of its 2 CPUs for most of the fast versions** (Rust, Bun, scriptc, Node uWebSockets, Go Fiber, C# and others). Those versions were held back by Postgres. That is why the top 16 rows
  sit within about 30% of each other in `book` req/s (about 20,000 to 28,700), and why Rust no longer leads as it does on the laptop. Do not rank those rows against each other from this run.
- Perry, the Perry `pg`/`postgres` variants and Java are slower for other reasons: the database was at about 1.0 of 2 CPUs for them. Perry's service is at 100% CPU and is the one whose number is the service's own.
- The load generator was not measured during the turns (the script does not record it). A few `top` samples on it during the run mostly showed it idle, but they were taken at random moments between short turns, so they do not show its load while a turn was running. Treat its headroom as unchecked.
- With 4 turns each, the lowest and highest turn are the 95% range. Most `book` ranges are 3-10% wide; Node `pg` (55.1-65.5 µs), Hono (37.0-43.2) and Perry on `postgres` (157.7-188.3) are wider, so the ordering of close neighbours is not reliable. `python3 report.py results/2026-12-18-0327-postgres-x86_64.tsv` prints every range.
- CPU per request is **higher on servers (35-60 µs for `book`) than on the laptop (6-19 µs)**: here every request and every database call cross a real network, and these are 2-CPU virtual machines. Compare columns within this table, not with the laptop tables.

### Postgres, with drivers you would ship (three servers)

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| Deno: Deno.serve + postgres (npm) | 17.0 | 34.8 | 58.8 | 89.6 | 28,666 | 4.43 ms | 50.5 MB | 125.9 MB | 110.3 MB |
| Rust: axum + tokio-postgres | 15.9 | 35.4 | 52.2 | 57.1 | 25,880 | 8.55 ms | 9.4 MB | 11.4 MB | 1.5 MB |
| Rust: ntex + tokio-postgres | 14.8 | 36.0 | 55.0 | 61.2 | 25,692 | 8.61 ms | 17.6 MB | 19.4 MB | 3.8 MB |
| Node: uWebSockets.js + postgres (npm) | 14.5 | 37.9 | 60.5 | 77.5 | 26,126 | 6.62 ms | 63.5 MB | 97.3 MB | 160.4 MB |
| Bun without --aot: Bun.serve + Bun.SQL | 16.5 | 38.7 | 59.5 | 75.8 | 25,754 | 4.84 ms | 23.1 MB | 41.3 MB | 160.4 MB |
| Java JIT: Vert.x + its Postgres client | 16.5 | 39.0 | 60.9 | 80.0 | 17,416 | 6.46 ms | 90.3 MB | 119.6 MB | 61.1 MB |
| Bun AOT: Bun.serve + Bun.SQL | 15.7 | 39.2 | 60.0 | 76.5 | 25,440 | 5.49 ms | 24.3 MB | 25.7 MB | 42.2 MB |
| Bun AOT: Elysia + Bun.SQL | 16.2 | 40.3 | 62.5 | 78.8 | 24,680 | 7.66 ms | 32.4 MB | 37.0 MB | 64.5 MB |
| Bun AOT: Hono + Bun.SQL | 17.3 | 40.3 | 59.4 | 78.1 | 24,800 | 4.40 ms | 25.8 MB | 30.0 MB | 42.5 MB |
| Go: Fiber + pgx | 17.2 | 42.0 | 72.7 | 81.6 | 22,628 | 4.71 ms | 13.7 MB | 21.7 MB | 14.4 MB |
| Bun AOT: node:http + postgres (npm) | 17.4 | 44.0 | 65.9 | 92.6 | 22,680 | 4.67 ms | 30.6 MB | 51.5 MB | 60.0 MB |
| C# JIT: ASP.NET Core + Npgsql | 18.4 | 44.1 | 69.5 | 84.0 | 22,292 | 5.30 ms | 72.1 MB | 105.8 MB | 113.0 MB |
| Node: node:http + postgres (npm) | 21.4 | 44.7 | 64.9 | 97.5 | 22,348 | 6.02 ms | 68.9 MB | 106.5 MB | 153.1 MB |
| Java native (GraalVM): Vert.x + its Postgres client | 20.7 | 45.4 | 76.4 | 90.7 | 17,266 | 5.97 ms | 46.3 MB | 61.5 MB | 86.8 MB |
| C# Native AOT: ASP.NET Core + Npgsql | 18.0 | 46.6 | 77.4 | 97.3 | 21,329 | 5.38 ms | 21.3 MB | 40.5 MB | 10.9 MB |
| tsn: node:http + postgres (npm) | 21.0 | 50.3 | 81.4 | 114.0 | 19,738 | 5.23 ms | 18.2 MB | 20.8 MB | 12.7 MB |
| Go: net/http + pgx | 23.4 | 50.6 | 82.0 | 94.0 | 19,604 | 4.90 ms | 11.4 MB | 17.6 MB | 11.1 MB |
| Node: node:http + pg | 22.5 | 58.4 | 112.6 | 116.7 | 17,216 | 11.27 ms | 68.0 MB | 102.5 MB | 153.1 MB |
| Perry: node:http + pg | 41.3 | 162.5 | 320.9 | 295.8 | 6,211 | 15.52 ms | 24.7 MB | 56.4 MB | 34.3 MB |
| Perry: node:http + postgres (npm) | 41.9 | 175.4 | 744.1 | 301.9 | 5,756 | 16.95 ms | 24.8 MB | 53.8 MB | 33.6 MB |

### Postgres, same code and same hand-written driver (three servers)

Compare these rows only with each other, not with the table above.

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| scriptc: node:http + pg-wire.ts | 17.2 | 35.9 | 58.7 | 66.9 | 27,298 | 10.33 ms | 3.3 MB | 5.4 MB | 1.4 MB |
| Bun AOT: node:http + pg-wire.ts | 18.0 | 37.9 | 58.2 | 74.7 | 26,231 | 5.66 ms | 26.5 MB | 43.6 MB | 41.9 MB |
| tsn: node:http + pg-wire.ts | 20.4 | 40.6 | 65.2 | 82.7 | 24,586 | 4.31 ms | 13.0 MB | 13.9 MB | 6.5 MB |
| Node: node:http + pg-wire.ts | 21.3 | 41.8 | 68.4 | 87.9 | 23,817 | 5.57 ms | 66.8 MB | 104.9 MB | 153.0 MB |
| Deno: node:http + pg-wire.ts | 29.6 | 51.7 | 75.8 | 112.4 | 19,373 | 8.98 ms | 47.0 MB | 145.2 MB | 110.2 MB |
| Perry: node:http + pg-wire.ts | 40.4 | 73.8 | 142.0 | 141.7 | 13,602 | 7.70 ms | 16.8 MB | 46.7 MB | 22.3 MB |

A rerun with three 4-CPU servers (after raising the dedicated-core limit in the Hetzner project), more turns, and the SQLite and `tries.sh` runs is still to do.

## Results on a laptop (17 December 2026)

Apple silicon laptop (arm64), Docker in a Linux VM, 17 December 2026. Median of 15 turns. The four middle columns are the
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
./bench.sh                              # Postgres, every version, 15 turns of 3 s per route
./bench.sh --db sqlite                  # the same on SQLite
./bench.sh --only bun,go-fiber --rounds 5
./tries.sh --only go-fiber                # does a tuning option help? Runs it next to the version it changes
./parity.sh bp:go-nethttp bp:bun        # do two versions give the same answers?
python3 report.py results/<file>.tsv    # print a results table again
```

`bench.sh` builds everything first. tsn takes about a minute and a half per build, GraalVM about a minute, and the first Perry build
about 20 minutes, because it compiles Perry itself from source. That one needs 8 GB of memory free for Docker, or swap.

To run the service, the database and the load generator on separate machines, see
[three servers](wiki/playbook-three-servers.md).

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
- Every version stays up, and they take 3-second turns on the same CPU in a random order. Tables show the median of 15 turns.
- Every version passes the same 40 requests in `parity.sh`: status, content type and body must match byte for byte,
  errors included.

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
  main branch (commit `713eac5`), which is newer than its last release; the release is measured against it on [its page](wiki/subsystem-perry.md).
- **The Bun rows use a canary build.** `--aot` is not in a stable release yet. These results used
  `1.5.0-canary.1+9ffa33620`; `BUN_IMAGE` picks another, and the default is Docker Hub's current canary.

## Add a version

See [the guide](wiki/playbook-add-a-version.md). Corrections from people
who know a language or library better are very welcome.

## Licence

MIT

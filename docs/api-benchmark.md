# The API benchmark

One small bookshop API, one build per language and runtime, measured the same way on Postgres and SQLite. This is the
method and the detail behind [the results in the README](../README.md#the-api-benchmark).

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
  Since harness 3, `bench.sh` also samples memory during every turn (median and peak RSS per route, and the container's cgroup numbers) and
  records a kill or a hit at the 512 MB limit, with swap off, as a failure. The 26 December 2026 server tables predate it.
  [What each memory number counts](../wiki/decision-memory-measurement.md).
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
  compile the npm ones. It skips passwords, TLS and most type handling, so a row that uses it can look better than it would with a
  real client. That is why those rows have their own table, why every other TypeScript runtime runs it too, and why summaries that rest on it say "own
  driver" ([the best-build rule](../README.md#the-best-build-rule)).
- **One row kind is not like for like.** Every container runs with Docker's default seccomp profile, except rows marked "seccomp off"
  (`blood-iouring`, `sqlite-blood-iouring`), which run with `seccomp=unconfined` so that the server can use io_uring. That is a looser container
  security setting than every other version gets. They show a best case and never count under [the best-build rule](../README.md#the-best-build-rule).
- **SQLite versions differ slightly:** each library bundles its own SQLite release. All use WAL mode, `synchronous = normal`,
  foreign keys on and one connection.
- **The `postgres` (npm) rows use 4.x.** 3.x slows down the longer it runs under constant load.
- **tsn, scriptc and Perry are young.** None should be taken as production-ready because it does well here. Perry is built from its
  main branch (commit `e8516c3` for the server results, `713eac5` for the laptop's), which is newer than its last release; the release is measured against it on [its page](../wiki/subsystem-perry.md).
- **The Bun rows use `--aot`,** which is in Bun 1.5.0. Bun's [bundler docs](https://bun.com/docs/bundler) label it "Experimental", so those rows are marked (experimental); its [1.5 post](https://bun.com/blog/bun-v1.5) says it is already in production, compiling Claude Code. `docker/bun.Dockerfile` pins the release by digest (the laptop results used `1.5.0-canary.1+9ffa33620`); `BUN_IMAGE` picks another.

## How the server results were measured

Each service is pinned to **one dedicated CPU** on its own server, with the database and the load generator on other servers, as in
[the playbook](../wiki/playbook-three-servers.md). Run with `./bench.sh --rounds 5` and `./bench.sh --db sqlite --rounds 5`.
**Every number in the 26 December 2026 session is the median of 5 turns of 3 s per route** (the 18 December run used 10), after 15 s of warm-up per route, with every version,
Blood included, taking short turns in a random order in one session. CPU per request is in µs, lower is better, and tables are sorted by `book`.
[The spread of the turns](#how-much-the-numbers-move) shows how much of a gap is noise.

| | Service | Database | Load generator |
|---|---|---|---|
| Postgres run | CCX13 (2 dedicated vCPU, 8 GB), pinned to CPU 1, CPU 0 left for the system | CCX23 (4 dedicated vCPU, 16 GB), Postgres 19.0, `shared_buffers=256MB` | CCX13 (2 dedicated vCPU, 8 GB), [oha](https://github.com/hatoo/oha) 1.17.0, 64 connections |
| SQLite run | CCX13, pinned to CPU 1 | none: the database file is on the service's disk | CCX13 |

All servers are in Helsinki (hel1) on one private network, AMD EPYC-Milan, Ubuntu 24.04, Docker 29.10.2. Only SSH from the machine that started the run was
open to the internet, and a fourth small server ran the script. The images were built on GitHub's x86-64 runners, each checked there with `parity.sh`
against the conformance suite, and loaded onto the service server, so the servers only measured.

**Do not compare these numbers with the 18 December ones directly.** Most rows measure 25% to 45% cheaper, including stacks whose code and
runtime did not change (Node and Go's `net/http`), so most of that is the new servers or the session, not the version bumps. From the 26 December run on, two
[frozen control images](../wiki/subsystem-measurement.md) (Rust with axum, and Node on `node:http`) run in every session and are never rebuilt, so a later
session can be compared against them.

## Image, install and build figures

Every table of versions ends with sizes and a time. None of them affects another number. An empty cell means the run did not record it, which is not zero.
MB is 10^6 bytes.

- **binary:** the files at `/service` in the running container.
- **image:** what `docker image inspect` on the service server gave as the image's size, base image included. On the 26 and 31 December servers that
  was the stored, uncompressed layers plus the unpacked files, **about twice the files themselves**. The figure depends on how Docker stores images,
  so compare it within one run only.
- **install:** the dependencies the build downloads through its package manager, counted after a build that starts with none. It is the sum of file
  sizes, one unpacked copy of each, in:

  | Stack | Counted |
  |---|---|
  | Bun, Deno, tsn, Perry | `node_modules` |
  | Node | `node_modules` of the bundle step, and of the native packages if the version has any |
  | Rust | `$CARGO_HOME/registry/src` (not the `.crate` archives or the index) |
  | Go | the module cache without `cache/` (so without the zip archives) |
  | C# | the NuGet packages folder without `.nupkg` archives |
  | Java | the Maven repository. Jars stay zipped, which is how Java reads them |
  | Blood | the unpacked packages in `~/.cache/blood/v1/pkgs` (not the git clones they were taken from) |
  | scriptc, the trend Bun builds | nothing is downloaded, so 0 |

  Compilers, SDKs, base images and OS packages are not counted, however they arrive. What a package manager downloads is counted, build tools
  included: Maven's plugins for Java, and the ahead-of-time compiler and runtime packs that NuGet fetches for C#. Versions that share a manifest
  download all of it: every TypeScript version installs the same `ts/package.json`, and the Rust builds fetch `ntex` even for axum.
- **image build:** wall time of one `docker build` with no cache for the steps that fetch dependencies and build the version. Compilers, SDKs, base
  images and OS packages are already in place, so downloading them is not timed, and nor is building Perry's compiler from source. Fetching
  dependencies is timed, so the network is in the figure, and so is writing the image. It runs once and is not repeated. The run records the build
  machine (`images.<name>.build.machine`), and the line above each table names its server type.

## How much the numbers move

<!-- written-from: 2026-12-26-1024-postgres-x86_64 2026-12-26-1245-sqlite-x86_64 -->

The frozen controls are built from the same code as the `rust-axum` and `node-portable` rows, so the gap between each pair is noise: **up to 2%.** Across
the 5 turns of one version, the highest and lowest turn are typically 2% to 3% apart and at worst 11%. Gaps under 4% are ties.

The range below is the lowest and highest of the 5 turns, CPU per request in µs.

<details><summary>Postgres spread</summary>

<!-- generated: spread latest-postgres -->
Run [2026-12-26-1024-postgres-x86_64](../runs/bench-please/2026-12-26-1024-postgres-x86_64.json), 26 December 2026, median of 5 turns.

| Version | book | list of 20 | write | 200s |
|---|---|---|---|---|
| Rust: ntex + tokio-postgres | 27.5-28.2 | 41.5-41.9 | 51.9-52.7 | 99.99% |
| Rust: axum + tokio-postgres | 27.9-28.3 | 40.4-41.3 | 50.6-51.7 | 99.99% |
| Frozen control: Rust: axum + tokio-postgres | 28.1-28.9 | 41.3-41.6 | 50.4-52.8 | 99.99% |
| Deno: Deno.serve + postgres (npm) | 33.4-36.7 | 57.4-59.0 | 56.2-58.0 | 99.99% |
| Java JIT: Vert.x + its Postgres client | 33.6-34.3 | 46.3-51.6 | 63.2-65.2 | 99.99% |
| Node: uWebSockets.js + postgres (npm) | 34.6-37.9 | 53.9-54.6 | 52.9-54.8 | 99.99% |
| Bun AOT (experimental): node:http + pg-wire.ts | 35.1-35.7 | 49.1-50.6 | 55.3-56.3 | 99.99% |
| scriptc: node:http + pg-wire.ts | 35.2-36.0 | 57.1-58.1 | 52.0-53.1 | 99.99% |
| Bun without --aot: Bun.serve + Bun.SQL | 35.2-37.1 | 51.0-52.6 | 54.2-55.2 | 99.99% |
| Bun AOT (experimental): Bun.serve + Bun.SQL | 35.8-36.5 | 49.8-50.5 | 52.8-54.2 | 99.99% |
| Bun AOT (experimental): Hono + Bun.SQL | 36.1-37.1 | 50.8-51.4 | 53.6-54.3 | 99.99% |
| Bun AOT (experimental): Elysia + Bun.SQL | 37.2-37.9 | 52.1-53.6 | 55.4-56.5 | 99.99% |
| Frozen control: Node: node:http + pg-wire.ts | 37.8-39.2 | 58.5-61.1 | 59.4-62.4 | 99.99% |
| tsn: node:http + pg-wire.ts | 38.1-38.7 | 61.1-62.9 | 60.0-61.1 | 99.99% |
| Go: Fiber + pgx | 38.0-38.6 | 62.3-66.2 | 65.7-66.2 | 99.99% |
| Node: node:http + pg-wire.ts | 37.8-39.1 | 59.8-61.2 | 59.5-62.4 | 99.99% |
| Java native (GraalVM): Vert.x + its Postgres client | 39.5-39.9 | 60.4-64.4 | 74.0-74.7 | 99.99% |
| Bun AOT (experimental): node:http + postgres (npm) | 40.3-40.5 | 57.0-58.6 | 59.5-61.0 | 99.99% |
| C# JIT: ASP.NET Core + Npgsql | 40.8-41.8 | 66.4-70.2 | 70.3-76.8 | 99.99% |
| Node: node:http + postgres (npm) | 41.2-45.4 | 57.1-61.8 | 60.0-62.6 | 99.99% |
| C# Native AOT: ASP.NET Core + Npgsql | 43.0-44.6 | 75.2-77.8 | 75.4-81.3 | 99.99% |
| Go: net/http + pgx | 46.6-47.2 | 74.5-76.4 | 75.7-76.6 | 99.99% |
| tsn: node:http + postgres (npm) | 46.1-47.9 | 74.1-74.7 | 73.9-76.8 | 99.99% |
| Deno: node:http + pg-wire.ts | 48.0-51.3 | 73.0-75.0 | 75.1-76.4 | 99.99% |
| Node: node:http + pg | 48.3-51.6 | 92.7-94.3 | 77.2-81.4 | 99.99% |
| Blood: pkg/http + sql.pg | 60.9-62.1 | 82.1-83.7 | 97.9-98.7 | 99.99% |
| Perry: node:http + pg-wire.ts | 65.3-65.8 | 131.8-134.1 | 112.8-113.5 | 99.98% |
| Perry: node:http + pg | 143.5-144.6 | 264.9-268.5 | 266.2-269.9 | 100.00% |
| Perry: node:http + postgres (npm) | 147.5-149.7 | 638.7-644.4 | 274.9-279.0 | 100.00% |
<!-- /generated -->

</details>

<details><summary>SQLite spread</summary>

<!-- generated: spread latest-sqlite -->
Run [2026-12-26-1245-sqlite-x86_64](../runs/bench-please/2026-12-26-1245-sqlite-x86_64.json), 26 December 2026, median of 5 turns.

| Version | book | list of 20 | write | 200s |
|---|---|---|---|---|
| Frozen control: Rust: axum + rusqlite | 20.8-21.0 | 35.5-36.1 | 36.7-37.4 | 99.99% |
| Rust: ntex + rusqlite | 20.7-21.4 | 35.3-36.6 | 35.7-36.6 | 99.99% |
| Rust: axum + rusqlite | 20.9-21.2 | 35.3-36.1 | 37.0-37.9 | 99.99% |
| Bun AOT (experimental): Bun.serve + bun:sqlite | 22.0-23.0 | 43.6-45.5 | 40.2-41.5 | 99.99% |
| Node: uWebSockets.js + node:sqlite | 22.4-22.7 | 53.6-54.3 | 41.0-41.9 | 99.99% |
| Bun without --aot: Bun.serve + bun:sqlite | 22.3-23.2 | 43.8-44.6 | 40.3-42.1 | 99.99% |
| Blood: pkg/http + sql.sqlite (bsqlite) | 22.4-23.0 | 48.7-49.6 | 55.8-57.2 | 99.99% |
| Bun AOT (experimental): Hono + bun:sqlite | 23.3-23.8 | 46.5-47.0 | 42.0-43.3 | 99.99% |
| Bun AOT (experimental): node:http + node:sqlite | 23.2-23.9 | 46.5-48.8 | 43.2-45.3 | 99.99% |
| Bun AOT (experimental): Elysia + bun:sqlite | 23.7-24.0 | 46.5-47.5 | 43.0-43.6 | 99.99% |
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
<!-- /generated -->

</details>

## What the checks show

CPUs in use during a turn, computed from the run itself: the CPU time per request recorded for each machine, times requests per second. The service should be near 1.0,
and the database and load generator should have room. Median over the versions, with the lowest and highest version in brackets. Per-turn data is in the raw files.

**Postgres** (database has 4 CPUs, load generator 2):

<!-- generated: checks latest-postgres -->
| Route | Service | Database | Load generator |
|---|---|---|---|
| health | 0.92 (0.77-1.01) | 0.01 (0.01-0.01) | 1.13 (0.71-1.15) |
| book | 1.01 (0.80-1.01) | 1.40 (0.29-1.80) | 0.66 (0.26-0.90) |
| list | 1.01 (0.92-1.03) | 1.46 (0.12-2.05) | 0.62 (0.16-0.89) |
| write | 1.01 (0.34-1.02) | 2.70 (0.55-2.87) | 0.49 (0.20-0.55) |
<!-- /generated -->

**SQLite** (no database server, load generator 2 CPUs):

<!-- generated: checks latest-sqlite -->
| Route | Service | Database | Load generator |
|---|---|---|---|
| health | 0.91 (0.75-1.01) | 0.00 (0.00-0.00) | 1.13 (0.70-1.15) |
| book | 1.01 (0.92-1.01) | 0.00 (0.00-0.00) | 1.07 (0.53-1.12) |
| list | 1.01 (1.00-1.01) | 0.00 (0.00-0.00) | 0.73 (0.43-1.06) |
| write | 0.97 (0.96-1.00) | 0.00 (0.00-0.00) | 0.60 (0.32-0.74) |
<!-- /generated -->

- **On `book` and `list` the service is the bottleneck** at 1.0 of its 1 CPU, except Java (0.80 on a Postgres lookup, 0.89 for its native build).
- **On `health` many versions were not saturated** (as low as 0.75 of a CPU), while the load generator used about 1.1 of its 2 CPUs. Read the `health`
  column as measured under less than full load.
- **On Postgres writes Java shows 0.34 to 0.38 of a CPU,** so it was waiting rather than computing.
- **The Postgres server used at most 2.87 of its 4 CPUs.**

## Bun and Node over versions

`./bench.sh --trend --rounds 5` runs one app, `node:http` with `pg-wire.ts` (own driver), on the last patch of Bun 1.0 to 1.5 and of Node 18 to 26,
with the two frozen controls. Every plain Bun row is built with `--compile --minify`. The `--aot` row has the whole flag set of the main Bun rows,
not only `--aot`. Node runs one bundle made by Bun 1.5.0. All 12 versions passed the conformance suite with no code change.

Unlike the other server runs, no other version is running while one is measured: each version is started, warmed for 15 s per route, given its turn
and removed. These runs record harness 4 and do not feed the README tables.

**Compare these rows with each other only.** In this session the frozen controls served 22% (Rust) and 36% (Node) fewer lookups per second than on
26 December, and the database spent more CPU per request too. The session does not show why. Inside it, the Node control and Node 26.15.1, the same
code on the same release, are within 2% of each other on a lookup.

The table is sorted by `book`. Memory after load is the highest of the four routes. Some Bun rows differ a lot between their three starts
(1.2: 117.5 to 142.7 MB, 1.3: 94.6 to 143.8 MB, on a lookup).

<!-- generated: versions 2026-12-31-1857-postgres-x86_64 -->
Run [2026-12-31-1857-postgres-x86_64](../runs/bench-please/2026-12-31-1857-postgres-x86_64.json), 31 December 2026, median of 5 turns. [What image, install and image build mean](api-benchmark.md#image-install-and-build-figures).

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary | image | install | image build |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Frozen control: Rust: axum + tokio-postgres | 20.4 | 36.7 | 52.8 | 73.8 | 27,437 | 4.03 ms | 9.5 MB | 11.3 MB | 1.5 MB | 172.6 MB |  |  |
| Bun 1.5.0 --aot (experimental): node:http + pg-wire.ts | 25.4 | 52.8 | 74.3 | 87.4 | 19,240 | 5.74 ms | 27.8 MB | 43.9 MB | 42.6 MB | 254.7 MB |  |  |
| Bun 1.5.0: node:http + pg-wire.ts | 28.9 | 53.2 | 90.0 | 85.8 | 19,042 | 6.06 ms | 30.2 MB | 61.5 MB | 161.2 MB | 491.8 MB |  |  |
| Bun 1.4.5: node:http + pg-wire.ts | 32.0 | 58.8 | 96.3 | 96.5 | 17,351 | 6.91 ms | 41.1 MB | 69.4 MB | 109.2 MB | 388.0 MB |  |  |
| Node 26.15.1: node:http + pg-wire.ts | 32.9 | 59.4 | 89.5 | 100.1 | 17,042 | 6.38 ms | 68.9 MB | 103.8 MB | 153.7 MB | 477.4 MB |  |  |
| Frozen control: Node: node:http + pg-wire.ts | 33.3 | 60.0 | 88.5 | 100.1 | 16,854 | 6.58 ms | 68.8 MB | 102.4 MB | 153.7 MB | 477.4 MB |  |  |
| Node 24.24.0: node:http + pg-wire.ts | 37.2 | 62.3 | 106.4 | 107.3 | 16,291 | 6.51 ms | 63.5 MB | 101.0 MB | 127.0 MB | 424.0 MB |  |  |
| Bun 1.3.14: node:http + pg-wire.ts | 36.2 | 64.4 | 97.3 | 109.6 | 15,768 | 7.50 ms | 49.4 MB | 143.1 MB | 93.6 MB | 356.8 MB |  |  |
| Bun 1.2.23: node:http + pg-wire.ts | 36.1 | 69.1 | 104.1 | 113.1 | 14,727 | 10.90 ms | 47.9 MB | 142.6 MB | 104.0 MB | 377.5 MB |  |  |
| Node 18.20.8: node:http + pg-wire.ts | 43.6 | 70.0 | 113.3 | 110.7 | 14,498 | 7.42 ms | 47.5 MB | 96.7 MB | 91.4 MB | 352.9 MB |  |  |
| Node 22.24.0: node:http + pg-wire.ts | 45.5 | 71.2 | 116.4 | 115.3 | 14,200 | 7.50 ms | 60.1 MB | 83.4 MB | 124.7 MB | 419.5 MB |  |  |
| Bun 1.1.45: node:http + pg-wire.ts | 39.4 | 71.6 | 104.1 | 155.4 | 14,155 | 8.60 ms | 47.6 MB | 141.0 MB | 98.1 MB | 365.8 MB |  |  |
| Node 20.20.2: node:http + pg-wire.ts | 44.0 | 72.6 | 130.2 | 118.7 | 13,960 | 7.05 ms | 46.1 MB | 71.0 MB | 98.9 MB | 368.0 MB |  |  |
| Bun 1.0.36: node:http + pg-wire.ts | 45.6 | 83.1 | 119.3 | 181.1 | 12,162 | 9.84 ms | 48.8 MB | 199.4 MB | 94.4 MB | 358.3 MB |  |  |
<!-- /generated -->

## Versions used

<!-- written-from: 2026-12-26-1024-postgres-x86_64 2026-12-26-1245-sqlite-x86_64 -->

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
| Perry | main at `e8516c3` (see [its page](../wiki/subsystem-perry.md)) | | |
| Blood | v0.0.23 | pkg/http, pkg/pg, pkg/bsqlite, pkg/sql | that tag, commit `f3fc22c` |
| Postgres | 19.0 (`postgres:19-alpine`, pinned by digest) | SQLite | whatever each library bundles |

Java stays on the 25 LTS so that both Java rows share a JDK. The native row uses Oracle GraalVM 25.0.4; GraalVM Community has newer 25.x releases, which are
a different edition and are not measured.

## What stands out on servers

<!-- written-from: 2026-12-26-1024-postgres-x86_64 2026-12-26-1245-sqlite-x86_64 -->

Ties are under 4%. A gap is called a win only at about 20% more CPU or larger, or a large difference in memory; anything between is too little to
choose by.

- **Rust uses the least CPU on Postgres:** every other language's best costs at least 21% more per lookup. On SQLite its lead on lookups is too small to
  matter, but every other language's best costs at least 22% more on a list.
- **Bun and Go are close on lookups.** On Postgres, Go Fiber costs 31% more CPU than Bun on a list and 23% more on a write. Bun's cheapest
  Postgres lookup row uses `pg-wire.ts` (own driver) and ties its built-in `Bun.SQL`.
- **Deno and Bun are close on lookups** on both databases. On SQLite, Deno costs 69% more CPU than Bun on a list. On Postgres it needs 4.1x
  the memory of Bun's `--aot` build.
- **A framework on Bun costs too little to choose by:** a tie on a Postgres lookup and a small amount on SQLite.
- **`--aot` still did not make Bun faster under load,** and makes the binary 73% smaller.
- **GraalVM's native build uses 45% to 47% less memory than the JVM after load,** for a CPU cost on lookups too small to decide on.
- **C# Native AOT uses 61% to 63% less memory than the JIT build,** for a CPU cost on lookups too small to decide on.
- **Node's `node:http` costs 19% more CPU than uWebSockets.js** on a Postgres lookup and 26% more on SQLite, with the same driver.
- **With the same code and own driver, scriptc ties Bun on a Postgres lookup,** in 86% less memory than Bun and 95% less than Node.
- **tsn's best ties Go Fiber on a Postgres lookup,** on `pg-wire.ts` (own driver). With the `postgres` (npm) driver it costs 22% more.
- **Perry is still far behind:** its best, on `pg-wire.ts` (own driver), costs 85% more CPU than Bun's best on a Postgres lookup, and 4.1x
  with a published driver. On SQLite it is 2.3x Bun with identical code.
- **The `pg` driver costs Node 22% more CPU on a lookup than `postgres` (npm).**

Raw data: [Postgres](../results/2026-12-26-1024-postgres-x86_64.tsv), [SQLite](../results/2026-12-26-1245-sqlite-x86_64.tsv), each with a `.json` beside it
recording the commit, image digests, versions and servers. The previous server results are on the [results page](https://keonik.github.io/bench-please/results/).

## SQLite tuning experiments on the servers

From 18 December 2026, on the versions of that day; not rerun.

`./tries.sh --db sqlite` on the same one-core servers, each experiment next to the version it changes.

<!-- generated: experiments 2026-12-18-2145-sqlite-tries-x86_64 -->
Run [2026-12-18-2145-sqlite-tries-x86_64](../runs/bench-please/2026-12-18-2145-sqlite-tries-x86_64.json), 18 December 2026, 10 paired turns. Change in CPU per request, minus is better, with its 95% range.

| Version | Experiment | health | book | list of 20 | write | memory after load |
|---|---|---|---|---|---|---|
| sqlite-node | `better`: better-sqlite3 instead of node:sqlite | no clear change (-3% to +1%) | -5% (-7% to -4%) | +23% (+22% to +27%) | no clear change (-1% to +2%) | 96 → 98 MB |
| sqlite-node | `semi64`: more room for short-lived objects | no clear change (-5% to +5%) | +2% (+0% to +3%) | +3% (+1% to +4%) | +1% (+0% to +3%) | 96 → 94 MB |
| sqlite-perry | `release`: the November release instead of a build of main | -35% (-39% to -33%) | -40% (-40% to -38%) | -38% (-39% to -36%) | -39% (-40% to -39%) | 41 → 56 MB |
| sqlite-go-fiber | `gogc400`: garbage collector runs a quarter as often | no clear change (-0% to +1%) | no clear change (-1% to +1%) | no clear change (-2% to +1%) | no clear change (-1% to +2%) | 23 → 36 MB |
| sqlite-rust-axum | `malloc`: system allocator instead of mimalloc | no clear change (-1% to +0%) | +1% (+0% to +2%) | +9% (+6% to +11%) | no clear change (-2% to +0%) | 13 → 9 MB |
| sqlite-scriptc | `speed`: --optimization speed | no clear change (-4% to +1%) | no clear change (-6% to +19%) | -6% (-9% to -4%) | no clear change (-8% to +0%) | 9 → 9 MB |
<!-- /generated -->

- **On SQLite in that session, Perry's November release used 35% to 40% less CPU than the build of main** on every route, in more memory (56 MB against
  41). The tables use main because the release tested then could not run the `postgres` (npm) driver ([Perry's page](../wiki/subsystem-perry.md)).
- **`node:sqlite` over `better-sqlite3` if you return lists:** `better-sqlite3` cost 23% more there. Its gain on lookups is too small to choose by.
- **No other setting moved anything by enough to choose by,** including Rust's system allocator, so mimalloc stays.

Raw data: [`results/2026-12-18-2145-sqlite-tries-x86_64.tsv`](../results/2026-12-18-2145-sqlite-tries-x86_64.tsv). The Postgres experiments in the wiki are from the laptop and were not rerun.

A **multi-core run** (the same servers with more cores for the service) will only happen if [support covers it](../README.md#supporting-the-runs). It is where Go, Rust, C# and Java should pull ahead.

## Results on a laptop: a local smoke test

Not a benchmark: older versions than the [server results](../README.md#results-on-servers-one-core), and the service, the database and the load generator share one machine. Apple silicon laptop (arm64), Docker in a Linux VM, 17 December 2026. Median of 15 turns. The four middle columns are the
service's CPU time per request in µs, lower is better. Sorted by `book`.

### Postgres, with drivers you would ship

<!-- generated: versions 2026-12-17-1554-postgres-arm64 drivers -->
Run [2026-12-17-1554-postgres-arm64](../runs/bench-please/2026-12-17-1554-postgres-arm64.json), 17 December 2026, median of 15 turns. [What image, install and image build mean](api-benchmark.md#image-install-and-build-figures).

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary | image | install | image build |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Rust: axum + tokio-postgres | 3.2 | 6.4 | 15.2 | 22.7 | 153,726 | 0.86 ms | 9.3 MB | 11.3 MB | 1.5 MB | 30.9 MB |  |  |
| Rust: ntex + tokio-postgres | 3.2 | 6.4 | 14.3 | 22.9 | 153,582 | 0.82 ms | 17.5 MB | 18.0 MB | 3.6 MB | 31.9 MB |  |  |
| Bun without --aot: Bun.serve + Bun.SQL | 3.2 | 9.7 | 16.6 | 26.9 | 102,551 | 1.27 ms | 22.3 MB | 48.0 MB | 144.3 MB | 110.0 MB |  |  |
| Bun AOT (experimental): Bun.serve + Bun.SQL | 3.2 | 9.8 | 16.8 | 27.5 | 100,985 | 1.08 ms | 24.2 MB | 42.2 MB | 42.9 MB | 48.1 MB |  |  |
| Deno: Deno.serve + postgres (npm) | 3.6 | 9.9 | 18.6 | 31.6 | 100,235 | 0.97 ms | 49.0 MB | 126.2 MB | 110.4 MB | 67.2 MB |  |  |
| Java JIT: Vert.x + its Postgres client | 3.2 | 10.3 | 22.4 | 38.6 | 95,071 | 0.90 ms | 84.9 MB | 112.5 MB | 59.1 MB | 68.0 MB |  |  |
| Node: uWebSockets.js + postgres (npm) | 3.1 | 10.3 | 21.1 | 29.4 | 95,806 | 1.69 ms | 63.2 MB | 128.7 MB | 160.4 MB | 84.5 MB |  |  |
| Bun AOT (experimental): Hono + Bun.SQL | 3.4 | 10.7 | 17.9 | 28.7 | 92,648 | 1.18 ms | 26.0 MB | 42.2 MB | 43.2 MB | 48.2 MB |  |  |
| Bun AOT (experimental): Elysia + Bun.SQL | 3.3 | 10.7 | 17.7 | 28.6 | 92,990 | 1.20 ms | 33.1 MB | 46.5 MB | 63.2 MB | 59.5 MB |  |  |
| Java native (GraalVM): Vert.x + its Postgres client | 5.9 | 12.3 | 25.6 | 43.8 | 80,918 | 1.41 ms | 45.9 MB | 60.3 MB | 85.0 MB | 66.9 MB |  |  |
| Go: Fiber + pgx | 3.2 | 13.0 | 28.8 | 30.2 | 76,380 | 1.70 ms | 13.5 MB | 20.7 MB | 13.5 MB | 35.2 MB |  |  |
| Bun AOT (experimental): node:http + postgres (npm) | 3.8 | 13.1 | 22.9 | 32.5 | 75,579 | 1.42 ms | 30.9 MB | 52.7 MB | 58.9 MB | 57.4 MB |  |  |
| C# JIT: ASP.NET Core + Npgsql | 4.0 | 13.3 | 22.9 | 33.6 | 74,545 | 1.51 ms | 101.4 MB | 134.4 MB | 122.3 MB | 107.8 MB |  |  |
| Node: node:http + postgres (npm) | 7.1 | 13.9 | 23.4 | 33.7 | 71,327 | 2.38 ms | 67.7 MB | 104.6 MB | 153.3 MB | 81.9 MB |  |  |
| C# Native AOT: ASP.NET Core + Npgsql | 4.2 | 14.6 | 28.8 | 35.4 | 67,812 | 1.62 ms | 39.5 MB | 56.8 MB | 11.0 MB | 64.2 MB |  |  |
| Go: net/http + pgx | 6.7 | 17.2 | 31.7 | 36.1 | 57,820 | 1.89 ms | 11.2 MB | 18.1 MB | 10.4 MB | 33.9 MB |  |  |
| tsn: node:http + postgres (npm) | 6.5 | 17.5 | 32.3 | 34.8 | 57,143 | 1.68 ms | 17.4 MB | 50.0 MB | 12.4 MB | 36.2 MB |  |  |
| Node: node:http + pg | 7.3 | 19.1 | 43.2 | 38.3 | 52,212 | 4.00 ms | 66.6 MB | 100.4 MB | 153.3 MB | 81.9 MB |  |  |
| Perry: node:http + postgres (npm) | 16.6 | 60.2 | 315.6 | 112.1 | 16,648 | 6.36 ms | 24.8 MB | 58.4 MB | 31.0 MB | 45.6 MB |  |  |
| Perry: node:http + pg | 16.8 | 61.3 | 124.8 | 112.4 | 16,371 | 6.58 ms | 24.9 MB | 53.4 MB | 31.7 MB | 45.8 MB |  |  |
<!-- /generated -->

scriptc is missing here because it can't compile a published Postgres package yet.

### Postgres, same code and same hand-written driver

**Own driver:** these six run identical TypeScript on `pg-wire.ts`, a small Postgres client written for this repo so that scriptc could take part.
Among themselves they compare compilers. Against other rows they count under [the best-build rule](../README.md#the-best-build-rule), and it skips work a published
driver has to do.

<!-- generated: versions 2026-12-17-1554-postgres-arm64 own-driver -->
Run [2026-12-17-1554-postgres-arm64](../runs/bench-please/2026-12-17-1554-postgres-arm64.json), 17 December 2026, median of 15 turns. [What image, install and image build mean](api-benchmark.md#image-install-and-build-figures).

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary | image | install | image build |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| scriptc: node:http + pg-wire.ts | 3.5 | 8.6 | 18.7 | 24.9 | 115,389 | 0.86 ms | 3.3 MB | 5.5 MB | 1.5 MB | 30.9 MB |  |  |
| Bun AOT (experimental): node:http + pg-wire.ts | 3.8 | 9.3 | 16.9 | 27.5 | 106,070 | 1.05 ms | 27.0 MB | 53.8 MB | 42.9 MB | 48.1 MB |  |  |
| tsn: node:http + pg-wire.ts | 6.4 | 12.0 | 25.6 | 30.1 | 83,234 | 1.28 ms | 12.5 MB | 49.2 MB | 6.6 MB | 33.3 MB |  |  |
| Node: node:http + pg-wire.ts | 7.1 | 12.0 | 23.7 | 31.8 | 82,847 | 1.42 ms | 65.6 MB | 103.9 MB | 153.2 MB | 81.8 MB |  |  |
| Deno: node:http + pg-wire.ts | 9.2 | 16.3 | 29.5 | 35.9 | 60,965 | 3.96 ms | 48.0 MB | 143.3 MB | 110.3 MB | 67.2 MB |  |  |
| Perry: node:http + pg-wire.ts | 16.4 | 26.3 | 59.0 | 52.2 | 38,030 | 2.84 ms | 16.9 MB | 40.5 MB | 20.6 MB | 40.9 MB |  |  |
<!-- /generated -->

### SQLite

scriptc, tsn, Node, Deno and Perry all use `node:sqlite` here, so one table is fair.

<!-- generated: versions 2026-12-17-1855-sqlite-arm64 all -->
Run [2026-12-17-1855-sqlite-arm64](../runs/bench-please/2026-12-17-1855-sqlite-arm64.json), 17 December 2026, median of 15 turns. [What image, install and image build mean](api-benchmark.md#image-install-and-build-figures).

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary | image | install | image build |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Rust: ntex + rusqlite | 3.4 | 4.8 | 14.2 | 11.1 | 209,629 | 0.47 ms | 16.8 MB | 19.9 MB | 5.0 MB | 32.7 MB |  |  |
| Rust: axum + rusqlite | 3.4 | 5.5 | 17.4 | 14.5 | 180,994 | 0.57 ms | 8.4 MB | 11.8 MB | 2.9 MB | 31.8 MB |  |  |
| Bun without --aot: Bun.serve + bun:sqlite | 3.4 | 6.0 | 21.2 | 16.0 | 165,350 | 0.78 ms | 19.5 MB | 39.7 MB | 144.3 MB | 110.0 MB |  |  |
| Bun AOT (experimental): Bun.serve + bun:sqlite | 3.5 | 6.3 | 21.7 | 17.1 | 159,435 | 0.81 ms | 21.9 MB | 35.5 MB | 42.2 MB | 47.7 MB |  |  |
| Node: uWebSockets.js + node:sqlite | 3.1 | 6.8 | 27.4 | 18.0 | 146,052 | 0.85 ms | 54.4 MB | 72.3 MB | 160.3 MB | 84.5 MB |  |  |
| scriptc: node:http + node:sqlite | 3.9 | 7.3 | 28.8 | 13.7 | 136,189 | 0.97 ms | 4.9 MB | 8.6 MB | 3.7 MB | 32.0 MB |  |  |
| Bun AOT (experimental): Elysia + bun:sqlite | 3.4 | 7.6 | 22.7 | 17.1 | 131,956 | 0.96 ms | 32.6 MB | 42.3 MB | 63.2 MB | 59.5 MB |  |  |
| Bun AOT (experimental): node:http + node:sqlite | 4.0 | 7.7 | 23.8 | 18.4 | 129,857 | 0.98 ms | 27.7 MB | 46.2 MB | 44.9 MB | 49.3 MB |  |  |
| Bun AOT (experimental): Hono + bun:sqlite | 3.5 | 7.7 | 23.3 | 17.8 | 128,718 | 0.98 ms | 24.2 MB | 37.2 MB | 42.5 MB | 47.8 MB |  |  |
| C# JIT: ASP.NET Core + Microsoft.Data.Sqlite | 4.1 | 8.0 | 32.0 | 15.9 | 125,148 | 0.98 ms | 93.1 MB | 113.8 MB | 122.6 MB | 108.1 MB |  |  |
| Java JIT: Vert.x + sqlite-jdbc | 3.2 | 8.1 | 31.8 | 18.9 | 123,955 | 1.00 ms | 82.9 MB | 115.9 MB | 71.0 MB | 79.9 MB |  |  |
| Go: Fiber + zombiezen | 3.3 | 8.3 | 27.9 | 19.2 | 121,224 | 1.21 ms | 12.2 MB | 23.2 MB | 13.8 MB | 36.0 MB |  |  |
| C# Native AOT: ASP.NET Core + Microsoft.Data.Sqlite | 4.4 | 8.6 | 30.0 | 17.0 | 116,231 | 1.13 ms | 37.3 MB | 46.6 MB | 10.8 MB | 64.2 MB |  |  |
| Go: Fiber + mattn (cgo) | 3.5 | 8.7 | 32.8 | 18.4 | 114,082 | 1.32 ms | 12.1 MB | 20.4 MB | 11.6 MB | 35.2 MB |  |  |
| tsn: node:http + node:sqlite | 6.6 | 10.6 | 23.1 | 20.3 | 94,065 | 1.31 ms | 13.5 MB | 44.2 MB | 7.6 MB | 33.9 MB |  |  |
| Deno: Deno.serve + node:sqlite | 3.8 | 11.1 | 41.9 | 22.1 | 89,857 | 1.00 ms | 44.5 MB | 82.5 MB | 110.3 MB | 67.2 MB |  |  |
| Node: node:http + node:sqlite | 7.0 | 11.7 | 31.9 | 23.6 | 85,223 | 1.43 ms | 66.2 MB | 89.7 MB | 153.2 MB | 81.8 MB |  |  |
| Java native (GraalVM): Vert.x + sqlite-jdbc | 6.0 | 11.8 | 31.8 | 23.7 | 85,206 | 1.49 ms | 48.0 MB | 55.0 MB | 83.8 MB | 66.6 MB |  |  |
| Go: net/http + zombiezen | 6.4 | 12.1 | 31.3 | 22.4 | 82,626 | 1.69 ms | 9.4 MB | 20.6 MB | 10.2 MB | 34.6 MB |  |  |
| Perry: node:http + node:sqlite | 17.0 | 22.3 | 50.8 | 39.2 | 44,959 | 3.08 ms | 17.6 MB | 43.0 MB | 22.2 MB | 41.9 MB |  |  |
<!-- /generated -->

### What stands out

Ties are under 10% here. A gap is called a win only at about 20% more CPU or larger, or a large difference in memory.

- **Rust uses the least CPU on lookups and on SQLite:** the others cost at least 27% more on a lookup on both databases, and at least 24%
  more on SQLite lists and writes. Postgres lists are close, and Postgres writes tie scriptc (own driver).
- **On reads, Go Fiber costs 32% to 74% more CPU than Bun's best.** Writes are close on Postgres, and Fiber costs 20% more on SQLite. On
  Postgres, Bun uses 2.0x Fiber's memory.
- **Deno ties Bun on Postgres and falls well behind on SQLite,** where it costs 84% more CPU on a lookup and 97% more on a list. On Postgres it
  needs 3.0x the memory of Bun's `--aot` build.
- **A framework on Bun ties on a Postgres lookup** and costs 21% to 23% more on SQLite, where the database does less of the work. Neither Hono nor Elysia
  adds memory.
- **Java on the JVM is close to Bun on Postgres lookups,** but costs at least 22% more on writes than the rest of the leading group. GraalVM's native
  build uses 46% to 53% less memory and costs 20% more CPU on a Postgres lookup and 46% more on SQLite, the same trade C# makes.
- **Node's HTTP server matters.** `node:http` costs 35% more CPU than uWebSockets.js on a Postgres lookup and 71% more on SQLite. On
  uWebSockets.js, Go Fiber costs 20% to 26% more than Node on lookups, and Bun's best is close. On plain `node:http`, Node ties Fiber on Postgres and
  costs 42% more on SQLite.
- **Node, Deno and the JIT builds of C# and Java need the most memory,** 100 to 145 MB after load on Postgres.
- **With the same code and own driver, scriptc and Bun are at most 11% apart on every Postgres route,** and scriptc uses 90% less memory than Bun.
- **Perry is far behind for now:** 2.8x to 2.9x Bun's CPU on a lookup with the same code on either database. Its main branch used less CPU than its
  November release on Postgres lookups, but not on SQLite. See [its page](../wiki/subsystem-perry.md).
- **C# ties Go Fiber on Postgres lookups with its normal JIT build,** at 6.5x the memory. It needs about a minute of traffic to get there.
  Native AOT ties the JIT build on a lookup in 58% less memory.
- **`--aot` did not make Bun faster under load.** It makes the binary 70% smaller; CPU and memory stay level.
- **tsn's best ties Go Fiber on a Postgres lookup,** on `pg-wire.ts` (own driver). With `postgres` (npm) it costs 34% more than Fiber.
- **The number of database connections mattered more than most compiler and runtime flags** we tried. See [the wiki](../wiki/decision-connection-pool.md).

Raw data: [Postgres](../results/2026-12-17-1554-postgres-arm64.tsv), [SQLite](../results/2026-12-17-1855-sqlite-arm64.tsv). `python3 report.py <file>` also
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
[three servers](../wiki/playbook-three-servers.md).

## Blood

<!-- written-from: 2026-12-26-1024-postgres-x86_64 2026-12-26-1245-sqlite-x86_64 -->

[Blood](https://blood-lang.org) is a pre-alpha language with its own HTTP server, Postgres client and SQLite. Since 26 December 2026 its server rows come from
the same interleaved session as every other version.

- **`bsqlite` is not C SQLite.** It is SQLite rewritten in Blood. It can't write to a database that has `ANALYZE` statistics, so Blood's copy, and
  only Blood's, has them dropped.
- **The rows dated 26 December ran v0.0.23**, with SQLite through `sql.sqlite`. The service now builds with v0.0.30 and calls `bsqlite` directly,
  measured [on 2 January 2027](#blood-v0030-on-servers-2-january-2027).
- **`blood-iouring` is a best case with looser container security** (`seccomp=unconfined`), not like for like with any other row.
- **`sql.pg` does not pipeline.** It waits for each answer and hands the request to a worker thread. tokio-postgres sends several queries down one
  connection at once.
- **Release builds keep integer overflow checks,** which the Rust and Go builds don't have. The cost is not measured.
- **Blood's x86-64 build targets x86-64-v3** (Haswell or Zen), while the Rust and Go builds use their compiler's baseline target. This may favour Blood.

On Postgres a Blood lookup costs 60% more CPU than Go Fiber and 2.2x Rust with ntex. Its `health` route ties the leaders. It costs 26% more than
Fiber on a list and 48% more on a write. Its 9 MB after load is the least of any row but scriptc's (own driver). On SQLite a lookup ties Bun and is
close to Rust, and a write costs 27% more than Go Fiber's with zombiezen. [Its page](../wiki/subsystem-blood.md) has the laptop results and experiments.

### Blood v0.0.30 on servers, 2 January 2027

A run of Blood and Rust's axum only, with the frozen controls, on the same server types as 26 December. It does not replace the tables above.
App CPU per request in µs, lower is better; the percentage is against `Rust: axum` in the same session. Under 4% is a tie.

| Postgres | health | book | list of 20 | write |
|---|---|---|---|---|
| Rust: axum + tokio-postgres | 19.9 | 34.5 | 50.0 | 63.3 |
| Blood: pkg/http + sql.pg | 19.6 (-2%) | 59.6 (+73%) | 80.4 (+61%) | 96.2 (+52%) |

| SQLite | health | book | list of 20 | write |
|---|---|---|---|---|
| Rust: axum + rusqlite | 19.8 | 29.8 | 51.2 | 55.3 |
| Blood: pkg/http + bsqlite | 18.4 (-7%) | 28.4 (-5%) | 63.9 (+25%) | 80.7 (+46%) |

**Best case, not like for like:** the same Blood images with `seccomp=unconfined`, a looser container security setting than every other row gets,
so that the server can use io_uring.

| With seccomp off | health | book | list of 20 | write |
|---|---|---|---|---|
| Blood on Postgres, `sql.pg`, io_uring | 17.2 (-14%) | 58.0 (+68%) | 78.0 (+56%) | 95.6 (+51%) |
| Blood on SQLite, `bsqlite`, io_uring | 17.1 (-14%) | 21.3 (-29%) | 40.9 (-20%) | 44.9 (-19%) |

**Against 26 December,** compare the gaps to axum, not the microseconds. This session measured much more CPU per request than that one for code
that had not changed: the [frozen controls](../wiki/subsystem-measurement.md#the-frozen-control) cost 15% to 47% more (Rust) and 35% to 86% more
(Node). The session does not show why; the servers had a newer Ubuntu kernel (6.8.0-163 against 6.8.0-155).

| Blood against axum | book | list of 20 | write |
|---|---|---|---|
| Postgres, 26 December (v0.0.23) | +118% | +101% | +92% |
| Postgres, 2 January (v0.0.30) | +73% | +61% | +52% |
| SQLite, 26 December (v0.0.23, `sql.sqlite`) | +9% | +37% | +51% |
| SQLite, 2 January (v0.0.30, `bsqlite`) | -5% | +25% | +46% |

Within the session the Rust control and the rebuilt axum agree within 5% (the widest is a Postgres write), no version failed and at least 99.9% of
requests succeeded. The 5 turns of one version are mostly 2% to 8% apart; the widest is 15% (Blood io_uring, Postgres health). On SQLite writes the services used 0.76 to 0.94 of their CPU, so they
were partly waiting.

Runs: [Postgres](../results/2027-01-02-1836-postgres-x86_64.tsv), [SQLite](../results/2027-01-02-1901-sqlite-x86_64.tsv).

<!-- generated: versions 2027-01-02-1836-postgres-x86_64 all -->
Run [2027-01-02-1836-postgres-x86_64](../runs/bench-please/2027-01-02-1836-postgres-x86_64.json), 2 January 2027, median of 5 turns. Images built on GitHub ubuntu-24.04 runner. [What image, install and image build mean](api-benchmark.md#image-install-and-build-figures).

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary | image | install | image build |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Frozen control: Rust: axum + tokio-postgres | 19.5 | 33.4 | 50.4 | 60.4 | 29,797 | 4.29 ms | 9.4 MB | 11.3 MB | 1.5 MB | 172.6 MB |  |  |
| Rust: axum + tokio-postgres | 19.9 | 34.5 | 50.0 | 63.3 | 28,989 | 3.90 ms | 9.4 MB | 11.3 MB | 1.5 MB | 172.6 MB | 105.4 MB | 56.0 s |
| Frozen control: Node: node:http + pg-wire.ts | 30.7 | 52.3 | 80.4 | 90.0 | 19,277 | 6.47 ms | 68.6 MB | 103.7 MB | 153.7 MB | 477.4 MB |  |  |
| Blood: pkg/http + sql.pg, io_uring (best case, seccomp off) | 17.2 | 58.0 | 78.0 | 95.6 | 16,965 | 6.78 ms | 4.9 MB | 6.5 MB | 1.7 MB | 172.9 MB | 25.2 MB | 31.5 s |
| Blood: pkg/http + sql.pg | 19.6 | 59.6 | 80.4 | 96.2 | 16,718 | 7.97 ms | 4.9 MB | 6.2 MB | 1.7 MB | 172.9 MB | 25.2 MB | 31.1 s |
<!-- /generated -->

<!-- generated: versions 2027-01-02-1901-sqlite-x86_64 all -->
Run [2027-01-02-1901-sqlite-x86_64](../runs/bench-please/2027-01-02-1901-sqlite-x86_64.json), 2 January 2027, median of 5 turns. Images built on GitHub ubuntu-24.04 runner. [What image, install and image build mean](api-benchmark.md#image-install-and-build-figures).

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary | image | install | image build |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Blood: pkg/http + bsqlite, io_uring (best case, seccomp off) | 17.1 | 21.3 | 40.9 | 44.9 | 46,065 | 2.53 ms | 7.8 MB | 26.3 MB | 5.5 MB | 180.5 MB | 25.2 MB | 92.3 s |
| Blood: pkg/http + bsqlite | 18.4 | 28.4 | 63.9 | 80.7 | 35,612 | 3.46 ms | 7.7 MB | 25.9 MB | 5.5 MB | 180.5 MB | 25.2 MB | 91.4 s |
| Frozen control: Rust: axum + rusqlite | 19.6 | 29.3 | 50.6 | 54.5 | 34,553 | 2.76 ms | 9.3 MB | 13.3 MB | 3.2 MB | 175.8 MB |  |  |
| Rust: axum + rusqlite | 19.8 | 29.8 | 51.2 | 55.3 | 33,756 | 3.37 ms | 9.3 MB | 13.3 MB | 3.2 MB | 175.8 MB | 112.8 MB | 69.0 s |
| Frozen control: Node: node:http + node:sqlite | 31.2 | 51.7 | 91.8 | 99.1 | 19,512 | 6.37 ms | 69.9 MB | 97.6 MB | 153.7 MB | 477.4 MB |  |  |
<!-- /generated -->

## Add a version

See [CONTRIBUTING.md](../CONTRIBUTING.md). Corrections from people
who know a language or library better are very welcome.

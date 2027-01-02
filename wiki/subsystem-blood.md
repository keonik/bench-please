---
type: subsystem
summary: "Blood: a pre-alpha language with its own HTTP server, Postgres client and SQLite, measured on a laptop and on one-core servers."
status: active
date: 2027-01-02
---

# Blood

As of 2027-01-02. Code: `blood/`, built by `docker/blood.Dockerfile`. [Blood](https://blood-lang.org) is
[pre-alpha](https://github.com/anomalyco/blood): it says itself that nothing is stable and its cryptography and TLS are unaudited.

## What it offers

- **Compiler:** [v0.0.30](https://github.com/anomalyco/blood/releases/tag/v0.0.30) since 2 January 2027 (v0.0.23 before), for macOS arm64 and Linux
  x86-64 and arm64. The x86-64 build needs a Haswell or Zen CPU. The Dockerfile pins the version and each archive's SHA-256.
- **Libraries**, from the compiler's own repository and locked to that tag's commit in `blood/package.lock`: `pkg/http` (server and router),
  `pkg/pg` with `pkg/sql/pg` (Postgres client and pool), and `pkg/bsqlite`.
- **`bsqlite` is not SQLite.** It is SQLite's file format and SQL rewritten in Blood. Every other version here runs the C library.

## What is applied

- **Server:** `http.BoundServer` with the library's router, on one thread.
- **Postgres:** `sql.pg`'s pool of 10, warmed at startup. A query blocks its thread, so database routes run on an `http.WorkerPool` of 10 workers,
  as the library's docs direct. Statements are named and prepared once per connection.
- **SQLite:** `bsqlite` directly since 2 January 2027, as the Rust build calls `rusqlite`: one connection, WAL, `synchronous = normal`, foreign keys
  on, six statements prepared at startup, queried on the server thread. Before that the service went through the `sql.sqlite` pool.
- **JSON:** `@derive(std.Json)`.
- **Build:** release with `--lto=full`, which compiles through Clang at `-O3`, so `--opt 3` changes nothing. Release builds keep integer overflow checks, which the Rust and Go builds don't have.

## Manifest rule from v0.0.28

Since v0.0.28 every `Grant` entry in `package.blood`, which gives capabilities to an indirect dependency, needs a `source:` field. Without it the
manifest is rejected with "Grant needs a field 'source'". v0.0.30 also rejects a `Grant` for a direct dependency, and needs `crypto`, `tls` and `pg`
as direct dependencies for `sql.pg`.

## One change to the database

`bsqlite` can't open a database for writing once `ANALYZE` has added `sqlite_stat1`: the service exits with `blood failure: Usage`.
`db/sqlite.sql` ends with `analyze`, so the image carries a `bp.sqlite.prepare` label, and `lib.sh` and `parity.sh` run its `drop table sqlite_stat1`
on Blood's own copy. No other version's database changes. The queries here are primary-key and index lookups.

## Server results

One-core Hetzner run of 26 December 2026 on v0.0.23, interleaved with every other version. The rows are in the [server tables](../README.md#results-on-servers-one-core), with [notes on Blood](../docs/api-benchmark.md#blood).
Data: [Postgres](../results/2026-12-26-1024-postgres-x86_64.tsv), [SQLite](../results/2026-12-26-1245-sqlite-x86_64.tsv). The experiments below were not rerun on servers.

## Server results, v0.0.30

One-core Hetzner run of 2 January 2027: Blood, Rust's axum and the frozen controls, not the other versions. The figures, the io_uring best case and
what can be compared with 26 December are in [the benchmark notes](../docs/api-benchmark.md#blood-v0030-on-servers-2-january-2027).
Data: [Postgres](../results/2027-01-02-1836-postgres-x86_64.tsv), [SQLite](../results/2027-01-02-1901-sqlite-x86_64.tsv).

## Laptop results

Measured on v0.0.19, 23 December.

A local smoke test, not a benchmark: an M4 Max (arm64), with the service, Postgres and the load generator in one Docker VM of 8 CPUs, and
other containers idling on the same machine (load average about 2 to 6). Median of 15 turns of 3 s, service CPU per request in µs, lower is better.
The server results use x86-64 and are not comparable with these.

| Postgres | health | book | list of 20 | write | book req/s | book p99 | memory after load | binary |
|---|---|---|---|---|---|---|---|---|
| Rust: axum + tokio-postgres | 3.0 | 6.4 | 14.9 | 22.6 | 155,826 | 0.76 ms | 11.2 MB | 1.5 MB |
| Go: Fiber + pgx | 3.0 | 13.0 | 28.9 | 30.7 | 76,853 | 1.71 ms | 19.9 MB | 13.6 MB |
| Blood: pkg/http + sql.pg | 2.9 | 19.4 | 21.2 | 35.1 | 51,339 | 2.12 ms | 8.9 MB | 2.2 MB |

| SQLite | health | book | list of 20 | write | book req/s | book p99 | memory after load | binary |
|---|---|---|---|---|---|---|---|---|
| Rust: axum + rusqlite | 3.0 | 4.8 | 16.0 | 12.1 | 209,888 | 0.38 ms | 11.8 MB | 2.9 MB |
| Go: Fiber + zombiezen | 3.0 | 6.9 | 25.7 | 16.7 | 144,860 | 0.93 ms | 21.2 MB | 13.8 MB |
| Blood: pkg/http + sql.sqlite | 2.9 | 7.1 | 23.5 | 25.9 | 141,082 | 0.87 ms | 25.1 MB | 5.3 MB |

Data: [Postgres](../results/2026-12-23-1201-postgres-arm64.tsv), [SQLite](../results/2026-12-23-1221-sqlite-arm64.tsv).

- On Postgres a Blood lookup costs 3 times Rust's CPU and 1.5 times Go's. The list costs less than Go's, and the write more.
- On SQLite a lookup ties Go, the list is 9% cheaper than Go's, and the write costs 55% more than Go's and twice Rust's.
- `health` ties, so the HTTP server alone is level with axum and Fiber on this machine.

One difference that may explain part of the Postgres gap, not measured: tokio-postgres sends several queries down one connection at once, while
`sql.pg` waits for each answer and hands the request between threads.

## io_uring

`pkg/http`'s server prefers io_uring on Linux and falls back to `Poll`. Docker's default seccomp profile does not allow the io_uring calls, so the
`blood` rows measure the `Poll` path. The `blood-iouring` and `sqlite-blood-iouring` versions run the same image with `seccomp=unconfined`
(`NO_SECCOMP` in `versions.sh`). That is a looser container security setting than every other version gets, so those rows are a best case and not
like for like.

## v0.0.30 and bsqlite direct

Measured 2 January 2027 on an Apple M4 Max Mac (arm64, Docker), with the service pinned to one core. Not a server result. App CPU per request in µs,
lower is better; the percentage is against Rust axum in the same round, median of 5 interleaved rounds, and under 4% is a tie. These builds were
measured before the change landed: on SQLite only the lookup and list called `bsqlite` directly, so the final write path is not measured.

| Postgres | lookup | list of 20 | write |
|---|---|---|---|
| Rust: axum + tokio-postgres | 7.1 | 16.1 | 23.8 |
| Blood v0.0.23, `sql.pg` | 19.4 (+178%) | 24.1 (+53%) | 38.9 (+66%) |
| Blood v0.0.30, `sql.pg` | 14.1 (+103%) | 19.9 (+24%) | 30.4 (+28%) |
| Blood v0.0.30, io_uring (seccomp off) | 14.6 (+98%) | 20.9 (+30%) | 31.6 (+38%) |

| SQLite | lookup | list of 20 | write |
|---|---|---|---|
| Rust: axum + rusqlite | 4.74 | 16.47 | 12.93 |
| Blood v0.0.30, `sql.sqlite` | 11.38 (+140%) | 27.48 (+68%) | 27.49 (+114%) |
| Blood v0.0.30, `bsqlite` reads | 4.82 (+2%) | 23.63 (+44%) | not measured |
| Blood v0.0.30, `bsqlite` reads, io_uring (seccomp off) | 4.29 (-10%) | 15.21 (-8%) | not measured |

An earlier run of the same day put the `bsqlite` list at +26%, and Blood v0.0.23 on SQLite at 11.2 (+108%), 30.1 (+67%) and 29.3 (+102%).

- The upgrade is most of the Postgres gain. A direct `pkg/pg` path for reads, without `sql.pg`, was within 3% of `sql.pg`.
- `sql.sqlite`'s pool moves its whole connection object out of a lock and back on every request, which showed as 13% to 18% of CPU in one large
  memory copy. Calling `bsqlite` directly removes it.

## What was tried

Change in CPU per request against the applied build, 10 paired turns
([Postgres](../results/2026-12-23-1241-postgres-tries-arm64.tsv), [SQLite](../results/2026-12-23-1256-sqlite-tries-arm64.tsv)):

| Experiment | Lookup | List | Write | In use? |
|---|---|---|---|---|
| Without `--lto=full`, Postgres | +4% | +10% | +5% | No |
| Without `--lto=full`, SQLite | +22% | +20% | +16% | No |
| Queries on the server thread, no worker pool (Postgres) | +51% | +84% | +9% | No |
| 4 database connections (Postgres) | −11% | +16% | +44% | No. Every version gets 10 |
| `trusted: true` (SQLite) | no clear change | no clear change | −14% | No. It skips the checks on the database file |

## Not tried

Profile-guided builds, prepared `sql.Stmt` values held across requests, the library's lower-level `Handler` server, and `std.sys.Uring`.

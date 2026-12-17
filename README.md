# bench-please

One small bookshop API, written for Bun, tsn, scriptc, Go, Rust and C#, and measured the same way on Postgres and SQLite.

The question it answers: if you compile TypeScript to a single binary, how close does it get to Go, Rust and C# on an ordinary
"read the database, return JSON" service?

> **These are preliminary laptop numbers.** The service, the database and the load generator share one machine, so treat
> gaps under about 10% as ties. A run on separate servers is planned.

**The [wiki](wiki/index.md) explains how each stack is tuned, what else was tried and what it did.**

## Results

Apple silicon laptop (arm64), Docker in a Linux VM, 16 December 2026. Median of 3 rounds. The four middle columns are the
service's CPU time per request in µs, lower is better. Sorted by `book`.

### Postgres

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| Rust: axum + tokio-postgres | 3.2 | 6.7 | 15.9 | 24.4 | 146,753 | 0.95 ms | 9.3 MB | 11.3 MB | 1.5 MB |
| Rust: ntex + tokio-postgres | 3.3 | 6.9 | 16.2 | 25.0 | 143,781 | 0.91 ms | 17.6 MB | 17.9 MB | 3.6 MB |
| scriptc: node:http + pg-wire.ts | 3.6 | 8.8 | 18.8 | 25.7 | 113,442 | 0.86 ms | 3.3 MB | 5.7 MB | 1.5 MB |
| Bun AOT: node:http + pg-wire.ts | 4.0 | 9.8 | 17.4 | 29.2 | 101,834 | 1.05 ms | 27.2 MB | 39.5 MB | 68.9 MB |
| Bun without --aot: Bun.serve + Bun.SQL | 3.3 | 9.8 | 17.4 | 29.0 | 101,566 | 1.12 ms | 22.2 MB | 42.0 MB | 143.6 MB |
| Bun AOT: Bun.serve + Bun.SQL | 3.3 | 10.3 | 17.3 | 29.6 | 96,667 | 1.09 ms | 25.0 MB | 33.3 MB | 67.0 MB |
| tsn: node:http + pg-wire.ts | 6.4 | 12.0 | 25.9 | 30.7 | 83,176 | 1.25 ms | 12.5 MB | 13.6 MB | 6.6 MB |
| Go: Fiber + pgx | 3.3 | 12.9 | 28.3 | 30.6 | 77,017 | 1.65 ms | 13.5 MB | 21.0 MB | 13.5 MB |
| C# JIT: ASP.NET Core + Npgsql | 4.0 | 13.2 | 22.8 | 35.3 | 75,813 | 1.49 ms | 101.3 MB | 135.1 MB | 122.3 MB |
| Bun AOT: node:http + postgres (npm) | 3.9 | 13.4 | 27.4 | 33.3 | 74,219 | 1.39 ms | 31.5 MB | 54.5 MB | 75.6 MB |
| C# Native AOT: ASP.NET Core + Npgsql | 4.3 | 14.5 | 28.8 | 36.6 | 68,857 | 1.68 ms | 39.5 MB | 57.2 MB | 11.0 MB |
| Go: net/http + pgx | 6.7 | 17.1 | 31.2 | 37.8 | 58,291 | 1.89 ms | 11.1 MB | 18.2 MB | 10.4 MB |
| tsn: node:http + postgres (npm) | 6.5 | 17.4 | 32.6 | 35.4 | 57,146 | 1.60 ms | 17.4 MB | 45.6 MB | 12.4 MB |

### SQLite

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| Rust: ntex + rusqlite | 3.2 | 4.7 | 13.7 | 9.6 | 213,525 | 0.43 ms | 16.9 MB | 20.0 MB | 5.0 MB |
| Rust: axum + rusqlite | 3.2 | 5.4 | 17.7 | 14.4 | 184,355 | 0.59 ms | 8.4 MB | 11.9 MB | 2.9 MB |
| Bun without --aot: Bun.serve + bun:sqlite | 3.6 | 5.7 | 21.1 | 14.6 | 174,125 | 0.72 ms | 19.4 MB | 35.0 MB | 143.6 MB |
| Bun AOT: Bun.serve + bun:sqlite | 3.2 | 6.0 | 21.6 | 16.7 | 166,642 | 0.74 ms | 21.9 MB | 29.4 MB | 66.5 MB |
| scriptc: node:http + node:sqlite | 3.5 | 6.5 | 27.5 | 11.5 | 154,408 | 0.59 ms | 4.9 MB | 8.7 MB | 3.7 MB |
| Bun AOT: node:http + node:sqlite | 3.8 | 7.4 | 23.2 | 17.1 | 135,577 | 0.91 ms | 28.1 MB | 42.2 MB | 68.9 MB |
| Go: Fiber + zombiezen | 3.3 | 7.6 | 27.1 | 16.9 | 131,667 | 0.99 ms | 12.0 MB | 23.0 MB | 13.8 MB |
| C# JIT: ASP.NET Core + Microsoft.Data.Sqlite | 4.0 | 7.8 | 31.7 | 14.8 | 128,809 | 0.91 ms | 94.0 MB | 116.9 MB | 122.6 MB |
| C# Native AOT: ASP.NET Core + Microsoft.Data.Sqlite | 4.7 | 8.0 | 28.5 | 15.6 | 124,204 | 0.93 ms | 37.5 MB | 47.2 MB | 10.8 MB |
| Go: Fiber + mattn (cgo) | 3.4 | 8.2 | 31.4 | 16.5 | 121,530 | 1.13 ms | 12.0 MB | 20.4 MB | 11.6 MB |
| tsn: node:http + node:sqlite | 6.4 | 10.6 | 23.3 | 19.7 | 94,752 | 1.31 ms | 13.6 MB | 43.8 MB | 7.6 MB |
| Go: net/http + zombiezen | 6.0 | 11.6 | 31.1 | 20.5 | 86,488 | 1.61 ms | 9.4 MB | 20.7 MB | 10.2 MB |

### What stands out

- **A Rust version has the lowest CPU on every database route.**
- **Bun with its built-in drivers beats Go on reads:** about 20% less CPU than Go Fiber on a lookup and 40% to 50% less than `net/http`.
  On writes Bun and Fiber tie. Bun uses more memory: 33 MB against 21 MB after load on Postgres.
- **C# ties Go Fiber on lookups with its normal JIT build,** at 135 MB against 21 MB on Postgres. It needs about a minute of traffic to get there.
  Native AOT costs about 10% more CPU than the JIT on a Postgres lookup, in less than half the memory.
- **`--aot` did not make Bun faster under load.** It halved the binary and lowered memory after load, but CPU was level or slightly worse.
- **On Postgres, tsn with a real client ties Go's `net/http` on lookups.** It matches Fiber only with the cut-down `pg-wire.ts`.
- **scriptc is as small as Rust** (a 1.5 MB binary, 3.3 MB idle on Postgres), but it can't compile the usual Postgres packages yet.
- **The number of database connections mattered more than most compiler and runtime flags** we tried. See [the wiki](wiki/decision-connection-pool.md).

Raw data: [Postgres](results/2026-12-16-2020-postgres-arm64.tsv), [SQLite](results/2026-12-16-2138-sqlite-arm64.tsv). Rounds took 12 seconds per route after a warm-up. On SQLite one round caught background load,
so its spread is wider than the one on Postgres.

## How to run it

You need Docker with at least 4 CPUs, Bash, curl and Python 3.

```sh
./bench.sh                              # Postgres, every version, 3 rounds of 15 s per route
./bench.sh --db sqlite                  # the same on SQLite
./bench.sh --only bun,go-fiber --rounds 1 --seconds 5
./tries.sh --only go-fiber                # does a tuning option help? Runs it next to the version it changes
./parity.sh bp:go-nethttp bp:bun        # do two versions give the same answers?
python3 report.py results/<file>.tsv    # print a results table again
```

`bench.sh` builds everything first. tsn takes about a minute and a half per build.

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
- Memory is the process's resident memory (RSS).
- Every version gets 15 seconds of warm-up per route first, so JIT compilers have settled.
- Versions run in a random order each round, and tables show medians.
- Every version passes the same 40 requests in `parity.sh`: status, content type and body must match byte for byte,
  errors included.

## Keeping it fair

- **Each language uses the fast, normal choice.** Go uses pgx's own pool, Rust uses tokio-postgres, Bun uses its built-in
  `Bun.SQL` and `bun:sqlite`, C# uses Npgsql. All use prepared statements, and a
  pool of 10 connections on Postgres.
- **"Same code" rows** run identical TypeScript on Bun, tsn and scriptc, so those rows compare compilers, not libraries.
- **`pg-wire.ts` has an unfair advantage.** It is a small Postgres client written for this repo because scriptc can't
  compile the npm ones. It skips passwords, TLS and most type handling, so every row that uses it looks better than a real
  client would. Compare the `postgres` (npm) and `Bun.SQL` rows if you want something you would ship.
- **SQLite versions differ slightly:** each library bundles its own SQLite release. All use WAL mode, `synchronous = normal`,
  foreign keys on and one connection.
- **The `postgres` (npm) rows use 4.x.** 3.x slows down the longer it runs under constant load.
- **tsn and scriptc are young.** Neither should be taken as production-ready because it does well here.
- **The Bun rows use a canary build.** `--aot` is not in a stable release yet. These results used
  `1.5.0-canary.1+aa028373c`; `BUN_IMAGE` picks another, and the default is Docker Hub's current canary.

## Add a version

See [the guide](wiki/playbook-add-a-version.md). Corrections from people
who know a language or library better are very welcome.

## Licence

MIT

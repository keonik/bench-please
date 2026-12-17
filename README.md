# bench-please

One small bookshop API, written for Bun, Node, tsn, scriptc, Go, Rust and C#, and measured the same way on Postgres and SQLite.

The question it answers: if you compile TypeScript to a single binary, how close does it get to Go, Rust and C# on an ordinary
"read the database, return JSON" service?

> **These are preliminary laptop numbers.** The service, the database and the load generator share one machine, so treat
> gaps under about 10% as ties. A run on separate servers is planned.

**The [wiki](wiki/index.md) explains how each stack is tuned, what else was tried and what it did.**

## Results

Apple silicon laptop (arm64), Docker in a Linux VM, 17 December 2026. Median of 15 turns. The four middle columns are the
service's CPU time per request in µs, lower is better. Sorted by `book`.

### Postgres, with drivers you would ship

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| Rust: ntex + tokio-postgres | 3.2 | 6.5 | 15.0 | 23.4 | 153,601 | 0.87 ms | 6.1 MB | 8.7 MB | 3.6 MB |
| Rust: axum + tokio-postgres | 3.2 | 6.5 | 15.1 | 22.3 | 151,982 | 0.90 ms | 3.4 MB | 6.0 MB | 1.5 MB |
| Bun without --aot: Bun.serve + Bun.SQL | 3.3 | 9.8 | 16.9 | 26.7 | 102,151 | 1.25 ms | 22.1 MB | 47.3 MB | 143.6 MB |
| Bun AOT: Bun.serve + Bun.SQL | 3.3 | 10.1 | 17.1 | 27.7 | 98,598 | 1.09 ms | 24.9 MB | 43.9 MB | 67.0 MB |
| Node: uWebSockets.js + postgres (npm) | 3.1 | 10.5 | 20.2 | 29.7 | 94,377 | 1.40 ms | 63.0 MB | 145.9 MB | 160.4 MB |
| Go: Fiber + pgx | 3.3 | 12.8 | 28.7 | 29.1 | 77,715 | 1.67 ms | 13.2 MB | 20.6 MB | 13.5 MB |
| C# JIT: ASP.NET Core + Npgsql | 4.1 | 13.3 | 22.6 | 32.8 | 74,820 | 1.44 ms | 75.0 MB | 101.3 MB | 122.3 MB |
| Bun AOT: node:http + postgres (npm) | 3.9 | 13.4 | 26.6 | 31.8 | 74,089 | 1.43 ms | 31.5 MB | 55.4 MB | 75.6 MB |
| C# Native AOT: ASP.NET Core + Npgsql | 4.2 | 14.2 | 28.6 | 34.7 | 69,794 | 1.59 ms | 21.1 MB | 33.9 MB | 11.0 MB |
| Node: node:http + postgres (npm) | 7.4 | 14.3 | 23.5 | 33.2 | 69,817 | 2.09 ms | 67.7 MB | 105.1 MB | 153.3 MB |
| Go: net/http + pgx | 6.7 | 17.0 | 31.4 | 35.9 | 58,343 | 1.85 ms | 11.2 MB | 18.2 MB | 10.4 MB |
| tsn: node:http + postgres (npm) | 6.5 | 17.2 | 32.2 | 34.2 | 57,964 | 1.60 ms | 17.4 MB | 49.2 MB | 12.4 MB |
| Node: node:http + pg | 7.6 | 19.8 | 43.1 | 38.9 | 50,276 | 4.07 ms | 66.7 MB | 101.7 MB | 153.3 MB |

scriptc is missing here because it can't compile a published Postgres package yet.

### Postgres, same code and same hand-written driver

These four run identical TypeScript on `pg-wire.ts`, a small Postgres client written for this repo so that scriptc could take part. It skips
work a real driver has to do, so **compare these rows only with each other**, not with the table above.

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| scriptc: node:http + pg-wire.ts | 3.5 | 8.8 | 18.8 | 24.8 | 113,694 | 0.88 ms | 3.3 MB | 5.5 MB | 1.5 MB |
| Bun AOT: node:http + pg-wire.ts | 3.9 | 9.7 | 17.7 | 27.8 | 103,210 | 1.06 ms | 27.2 MB | 41.5 MB | 68.9 MB |
| tsn: node:http + pg-wire.ts | 6.3 | 11.7 | 25.6 | 29.9 | 84,530 | 1.26 ms | 12.5 MB | 47.3 MB | 6.6 MB |
| Node: node:http + pg-wire.ts | 7.4 | 12.1 | 23.9 | 31.8 | 81,938 | 1.44 ms | 65.6 MB | 107.9 MB | 153.2 MB |

### SQLite

scriptc, tsn and Node all use `node:sqlite` here, so one table is fair.

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| Rust: ntex + rusqlite | 3.1 | 4.5 | 13.1 | 9.6 | 223,585 | 0.36 ms | 7.3 MB | 12.0 MB | 5.0 MB |
| Rust: axum + rusqlite | 3.2 | 5.0 | 17.0 | 12.8 | 198,936 | 0.39 ms | 8.4 MB | 11.3 MB | 2.9 MB |
| Bun without --aot: Bun.serve + bun:sqlite | 3.2 | 5.6 | 20.8 | 14.5 | 180,005 | 0.68 ms | 19.4 MB | 34.1 MB | 143.6 MB |
| Bun AOT: Bun.serve + bun:sqlite | 3.2 | 5.9 | 21.1 | 14.8 | 168,628 | 0.73 ms | 22.4 MB | 30.7 MB | 66.5 MB |
| scriptc: node:http + node:sqlite | 3.4 | 6.5 | 27.1 | 11.7 | 153,942 | 0.58 ms | 4.9 MB | 8.6 MB | 3.7 MB |
| Node: uWebSockets.js + node:sqlite | 3.1 | 6.7 | 28.1 | 16.2 | 148,489 | 0.82 ms | 54.3 MB | 72.5 MB | 160.3 MB |
| Bun AOT: node:http + node:sqlite | 3.8 | 7.3 | 22.8 | 16.9 | 136,941 | 0.89 ms | 28.1 MB | 44.1 MB | 68.9 MB |
| C# JIT: ASP.NET Core + Microsoft.Data.Sqlite | 4.0 | 7.4 | 25.4 | 14.4 | 135,259 | 0.80 ms | 68.9 MB | 92.0 MB | 122.6 MB |
| Go: Fiber + zombiezen | 3.2 | 7.6 | 27.2 | 17.2 | 131,365 | 1.00 ms | 12.1 MB | 23.1 MB | 13.8 MB |
| C# Native AOT: ASP.NET Core + Microsoft.Data.Sqlite | 4.1 | 8.0 | 27.9 | 15.4 | 124,738 | 0.88 ms | 18.8 MB | 27.9 MB | 10.8 MB |
| Go: Fiber + mattn (cgo) | 3.2 | 8.2 | 31.5 | 16.4 | 122,255 | 1.11 ms | 12.0 MB | 20.2 MB | 11.6 MB |
| tsn: node:http + node:sqlite | 6.2 | 10.5 | 22.8 | 19.3 | 95,159 | 1.30 ms | 13.5 MB | 41.8 MB | 7.6 MB |
| Go: net/http + zombiezen | 6.0 | 11.1 | 30.6 | 20.4 | 90,126 | 1.49 ms | 9.2 MB | 20.3 MB | 10.2 MB |
| Node: node:http + node:sqlite | 6.7 | 11.6 | 32.1 | 20.9 | 86,108 | 1.45 ms | 66.2 MB | 93.3 MB | 153.2 MB |

### What stands out

- **A Rust version has the lowest CPU on every database route.**
- **Bun with its built-in drivers beats Go on reads:** 20% to 40% less CPU than Go Fiber and 30% to 47% less than `net/http`. On Postgres
  writes, Bun and Fiber are within 5%. Bun uses about twice Fiber's memory on Postgres.
- **Node's HTTP server matters more than anything else about it.** On uWebSockets.js, Node uses less CPU than Go Fiber on lookups with both databases and is close
  to Bun. On plain `node:http` it falls behind Fiber on lookups and is last on SQLite lookups.
- **Node needs the most memory,** 100 to 150 MB after load on Postgres, with C#'s JIT build close behind.
- **With the same code and driver, scriptc uses about 10% less CPU than Bun on lookups and writes,** and Bun about 6% less on lists. scriptc does it in 5.5 MB
  of memory against Bun's 42 MB.
- **C# ties Go Fiber on Postgres lookups with its normal JIT build,** at 101 MB against 21 MB. It needs about a minute of traffic to get there.
  Native AOT costs about 7% more CPU on a lookup, in a third of the memory.
- **`--aot` did not make Bun faster under load.** It halved the binary, but CPU was level or slightly worse and memory was nearly the same.
- **On Postgres, tsn with a real driver ties Go's `net/http` on lookups.**
- **The number of database connections mattered more than most compiler and runtime flags** we tried. See [the wiki](wiki/decision-connection-pool.md).

Raw data: [Postgres](results/2026-12-17-0427-postgres-arm64.tsv), [SQLite](results/2026-12-17-0605-sqlite-arm64.tsv). `python3 report.py <file>` also
prints the 95% range of each number; most are within 5%. Memory was measured in a second run. It repeats well within a run, but small versions moved a lot between days: C# Native AOT idled at
21 MB in this run and 39 MB the day before.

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
- Memory is the process's resident memory (RSS), the median of three starts. "After load" is the highest reading after 15 seconds of steady load on each route.
- Every version gets 15 seconds of warm-up per route first, so JIT compilers have settled.
- Every version stays up, and they take 3-second turns on the same CPU in a random order. Tables show the median of 15 turns.
- Every version passes the same 40 requests in `parity.sh`: status, content type and body must match byte for byte,
  errors included.

## Keeping it fair

- **Each language uses the fast, normal choice.** Go uses pgx's own pool, Rust uses tokio-postgres, Bun uses its built-in
  `Bun.SQL` and `bun:sqlite`, Node uses `postgres` (npm) and `node:sqlite`, C# uses Npgsql. All use prepared statements, and a
  pool of 10 connections on Postgres.
- **"Same code" rows** run identical TypeScript on Bun, Node, tsn and scriptc, so those rows compare compilers, not libraries.
- **`pg-wire.ts` has an unfair advantage.** It is a small Postgres client written for this repo because scriptc can't
  compile the npm ones. It skips passwords, TLS and most type handling, so every row that uses it looks better than a real
  client would. That is why those rows have their own table, and why Bun, Node and tsn run it too.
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

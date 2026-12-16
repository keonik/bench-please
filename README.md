# bench-please

One small bookshop API, written for Bun, tsn, scriptc, Go and Rust, and measured the same way on Postgres and SQLite.

The question it answers: if you compile TypeScript to a single binary, how close does it get to Go and Rust on an ordinary
"read the database, return JSON" service?

> **These are preliminary laptop numbers.** The service, the database and the load generator share one machine, so treat
> gaps under about 10% as ties. A run on separate servers is planned.

## Results

Apple silicon laptop (arm64), Docker in a Linux VM, 16 December 2026. Median of 3 rounds. The four middle columns are the
service's CPU time per request in µs, lower is better. Sorted by `book`.

### Postgres

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| Rust: ntex + tokio-postgres | 3.2 | 7.4 | 16.1 | 24.8 | 134,346 | 1.15 ms | 17.5 MB | 18.0 MB | 3.6 MB |
| Rust: axum + tokio-postgres | 3.2 | 7.5 | 16.0 | 23.8 | 131,860 | 1.35 ms | 9.3 MB | 11.4 MB | 1.5 MB |
| scriptc: node:http + pg-wire.ts | 3.5 | 8.6 | 18.8 | 25.8 | 115,308 | 0.85 ms | 3.3 MB | 5.6 MB | 1.5 MB |
| Bun AOT: node:http + pg-wire.ts | 3.9 | 9.7 | 17.4 | 29.4 | 102,472 | 1.02 ms | 27.2 MB | 46.5 MB | 68.9 MB |
| Bun without --aot: Bun.serve + Bun.SQL | 3.2 | 9.7 | 16.6 | 28.7 | 102,762 | 1.09 ms | 22.1 MB | 43.7 MB | 143.6 MB |
| Bun AOT: Bun.serve + Bun.SQL | 3.3 | 10.1 | 17.1 | 29.6 | 97,917 | 1.09 ms | 24.9 MB | 35.1 MB | 67.0 MB |
| tsn: node:http + pg-wire.ts | 6.3 | 11.9 | 25.5 | 30.5 | 83,835 | 1.24 ms | 12.6 MB | 11.8 MB | 6.6 MB |
| Go: Fiber + pgx | 3.2 | 12.8 | 25.9 | 30.7 | 77,580 | 1.56 ms | 13.5 MB | 20.9 MB | 13.5 MB |
| Bun AOT: node:http + postgres (npm) | 3.8 | 13.3 | 26.6 | 33.3 | 74,971 | 1.39 ms | 31.4 MB | 51.3 MB | 75.6 MB |
| Go: net/http + pgx | 6.6 | 17.0 | 31.4 | 37.0 | 58,778 | 1.79 ms | 11.1 MB | 17.8 MB | 10.4 MB |
| tsn: node:http + postgres (npm) | 6.6 | 17.3 | 32.3 | 35.0 | 57,351 | 1.59 ms | 17.6 MB | 19.3 MB | 12.4 MB |

### SQLite

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |
|---|---|---|---|---|---|---|---|---|---|
| Rust: ntex + rusqlite | 3.2 | 4.9 | 13.7 | 9.5 | 203,662 | 0.40 ms | 11.1 MB | 15.8 MB | 5.0 MB |
| Rust: axum + rusqlite | 3.2 | 5.9 | 17.6 | 12.8 | 169,009 | 0.46 ms | 8.4 MB | 11.3 MB | 2.9 MB |
| Bun without --aot: Bun.serve + bun:sqlite | 3.2 | 6.8 | 21.3 | 14.5 | 146,747 | 0.84 ms | 20.0 MB | 34.3 MB | 143.6 MB |
| Bun AOT: Bun.serve + bun:sqlite | 3.2 | 6.9 | 22.1 | 14.7 | 144,243 | 0.86 ms | 22.4 MB | 29.6 MB | 66.5 MB |
| scriptc: node:http + node:sqlite | 3.5 | 7.0 | 28.0 | 11.5 | 141,672 | 0.64 ms | 4.9 MB | 8.6 MB | 3.7 MB |
| Bun AOT: node:http + node:sqlite | 3.8 | 8.2 | 23.9 | 16.5 | 122,121 | 1.02 ms | 28.9 MB | 43.7 MB | 68.9 MB |
| Go: Fiber + zombiezen | 3.2 | 8.5 | 28.0 | 17.0 | 117,647 | 1.10 ms | 12.1 MB | 23.0 MB | 13.8 MB |
| Go: Fiber + mattn (cgo) | 3.3 | 8.9 | 32.4 | 16.2 | 112,689 | 1.18 ms | 12.0 MB | 20.3 MB | 11.6 MB |
| tsn: node:http + node:sqlite | 6.5 | 11.3 | 24.0 | 18.9 | 88,318 | 1.42 ms | 13.6 MB | 13.2 MB | 7.6 MB |
| Go: net/http + zombiezen | 6.0 | 12.2 | 31.6 | 20.2 | 82,304 | 1.63 ms | 9.2 MB | 20.3 MB | 10.2 MB |

### What stands out

- **A Rust version has the lowest CPU on every database route.**
- **Bun with its built-in drivers beats Go on reads:** about 20% less CPU than Go Fiber on a lookup and about 40% less than
  `net/http`, on both databases. On Postgres writes Bun and Fiber tie. Bun uses more memory: 35 MB against 21 MB after load on Postgres.
- **`--aot` did not make Bun faster under load.** It halved the binary and lowered memory after load, but CPU was level or slightly worse.
- **On Postgres, tsn with a real client ties Go's `net/http` on lookups.** It gets level with Fiber only with the cut-down `pg-wire.ts`.
- **scriptc is as small as Rust** (a 1.5 MB binary, 3.3 MB idle on Postgres), but it can't compile the usual Postgres packages yet.
- **For single lookups, Go's server matters more than its SQLite driver:** Fiber against `net/http` is a much bigger gap than
  zombiezen against mattn.

Raw data: [Postgres](results/2026-12-16-0407-postgres-arm64.tsv), [SQLite](results/2026-12-16-0334-sqlite-arm64.tsv).

## How to run it

You need Docker with at least 4 CPUs, Bash, curl and Python 3.

```sh
./bench.sh                              # Postgres, every version, 3 rounds of 15 s per route
./bench.sh --db sqlite                  # the same on SQLite
./bench.sh --only bun,go-fiber --rounds 1 --seconds 5
./parity.sh bp:go-nethttp bp:bun        # do two versions give the same answers?
python3 report.py results/<file>.tsv    # print a results table again
```

`bench.sh` builds everything first. tsn takes about a minute and a half per build.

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
- Versions run in a random order each round, and tables show medians.
- Every version passes the same 40 requests in `parity.sh`: status, content type and body must match byte for byte,
  errors included.

## Keeping it fair

- **Each language uses the fast, normal choice.** Go uses pgx's own pool, Rust uses tokio-postgres, Bun uses its built-in
  `Bun.SQL` and `bun:sqlite`. All use prepared statements, and a
  pool of 10 connections on Postgres.
- **"Same code" rows** run identical TypeScript on Bun, tsn and scriptc, so those rows compare compilers, not libraries.
- **`pg-wire.ts` has an unfair advantage.** It is a small Postgres client written for this repo because scriptc can't
  compile the npm ones. It skips passwords, TLS and most type handling, so every row that uses it looks better than a real
  client would. Compare the `postgres` (npm) and `Bun.SQL` rows if you want something you would ship.
- **SQLite versions differ slightly:** each library bundles its own SQLite release. All use WAL mode, `synchronous = normal`,
  foreign keys on and one connection.
- **tsn and scriptc are young.** Neither should be taken as production-ready because it does well here.
- **The Bun rows use a canary build.** `--aot` is not in a stable release yet. These results used
  `1.5.0-canary.1+aa028373c`; `BUN_IMAGE` picks another, and the default is Docker Hub's current canary.

## Use postgres 4.x, not 3.x

An early run used `postgres` (npm) 3.4.7 and got slower the longer it ran. Its internal queue only shrinks when it is
completely empty, which never happens under constant load. Same service, same load, on Bun:

| Version | First 5 s | Last 5 s of 30 |
|---|---|---|
| 3.4.7 | 39,900 req/s | 14,700 req/s |
| 3.4.7, queue patched | 62,200 req/s | 64,000 req/s |
| 4.3.0 | 57,000 req/s | 62,700 req/s |

The queue code is unchanged in 3.4.11, the newest 3.x release when this was written. These figures come from a separate,
shorter test, so don't compare them with the tables above.

## Add a version

Add a Dockerfile that produces `/service`, add a line to `versions.sh`, and get 40/40 from `parity.sh`. Corrections from people
who know a language or library better are very welcome.

## Licence

MIT

---
type: subsystem
summary: "tsn: what is tuned, and why the database client decides how it compares."
status: active
date: 2026-12-16
---

# tsn

As of 2026-12-16 at `keonik/bench-please@5966aba`, on tsn 0.5.2. Code: `ts/`, built by `docker/tsn.Dockerfile`. tsn compiles TypeScript to C, then to machine code.

## What is applied

**2026-12-26:** now on tsn 0.7.0.

- **Build:** `--release --strip`. `--release` uses the C compiler, which is slower to build and faster to run.
- **Server:** `node:http`, which tsn provides itself.
- **Postgres:** two rows, the `postgres` npm package and this repo's small `pg-wire.ts`.
- **SQLite:** `node:sqlite`.
- Telemetry is switched off in the build.

## What was tried

| Experiment | Result | In use? |
|---|---|---|
| `-O3` for the C compiler, where tsn uses `-O2` ([data](../results/2026-12-16-1424-postgres-tries-arm64.tsv)) | No clear change on any route | No |
| `postgres` (npm) instead of `pg-wire.ts` | About 45% more CPU on a lookup | Both are shown |

**Why `-O3` does nothing:** tsn already builds its own runtime with a recorded profile (`-fprofile-use`), and that runtime is where the time goes.

**Where it loses:** `health` costs 6.4 µs against Bun's 4.0 on the same file, so the gap is in its HTTP server, before any database work.

## Not tried

The other code generator (`--backend forge`).

---
type: subsystem
summary: "Perry: built from its main branch, how far that moved from the release, and where its CPU goes."
status: active
date: 2026-12-17
---

# Perry

As of 2026-12-17. Code: `ts/`, built by `docker/perry.Dockerfile`. Perry compiles TypeScript to machine code with LLVM. It is young and moving fast.

## What is applied

**2026-12-26:** now built from main at `e8516c3`, which needs LLVM 23. The text below describes the 17 December measurements.

- **Compiler:** built from Perry's main branch at commit `713eac5` (17 December 2026), the way its release script builds Linux: Rust's `prod`
  profile with ThinLTO, plus Perry's runtime, standard library and SQLite extension. The `perry-main` stage of the Dockerfile does it; it takes
  about 25 minutes and 8 GB of free memory, or swap. `PERRY=release` builds with the last release, v0.5.1665 (5 November 2026), instead.
- **Build:** `perry compile` with no flags.
- **Server:** `node:http`, which Perry provides itself. `Bun.serve` crashes under Perry ([perry#16579](https://github.com/PerryTS/perry/issues/16579)).
- **Postgres:** three rows, `postgres` (npm), `pg`, and this repo's `pg-wire.ts`.
- **SQLite:** `node:sqlite`.

## Why main and not the release

The release can't run the `postgres` (npm) row: it exits on the first query with `Cannot initialize #count on this object`, a bug with
private fields on a subclass of `Array` that main has fixed ([perry#13960](https://github.com/PerryTS/perry/issues/13960)). Main is also much faster.

Change in CPU per request from main to the release ([Postgres](../results/2026-12-17-1426-postgres-tries-arm64.tsv),
[SQLite](../results/2026-12-17-1533-sqlite-tries-arm64.tsv)):

| Version | Lookup | List | Write | Memory after load, main → release |
|---|---|---|---|---|
| `pg-wire.ts` | +30% | +89% | +5% | 47 → 64 MB |
| `pg` | +15% | +48% | −9% | 44 → 74 MB |
| SQLite | no clear change | −9% | −14% | 40 → 58 MB |

So main is faster everywhere on Postgres reads, but the release was faster on `pg` writes and on SQLite lists and writes.

## Where it stands

- With the same code on `pg-wire.ts`, Perry uses about 2.8 times Bun's CPU on a lookup and 3.5 times on a list.
- `health` alone costs 16.4 µs against Bun's 3.8 on the same file, so much of the gap is in its HTTP server, before any database work.
- With `postgres` (npm), a list of 20 costs 316 µs, 2.5 times what it costs with `pg` and 19 times what Bun spends with `Bun.SQL`. Something in that library is slow under Perry.
- It does well on size: a 21 MB binary and 41 MB after load on `pg-wire.ts`, against Bun's 43 and 54 MB.

Perry's own maintainers measure Node at about 1.85 times its requests per second on plain HTTP, so the HTTP gap is known to them.

## Not tried

Perry's compiler flags, including `--no-auto-optimize`, and its own HTTP frameworks.

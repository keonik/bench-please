---
type: subsystem
summary: "scriptc: what is tuned, how the code had to change to compile, and its speed flags."
status: active
date: 2026-12-16
---

# scriptc

As of 2026-12-16 at `keonik/bench-please@5966aba`, on scriptc 0.6.0. Code: `ts/`, built by `docker/scriptc.Dockerfile`. scriptc is experimental.

## What is applied

- **Build:** the default release build, LLVM at `-O2`.
- **Server:** `node:http`, which scriptc provides itself.
- **Postgres:** `pg-wire.ts`, a small client written for this repo, because scriptc can't compile `pg` or `postgres`. It skips passwords, TLS and
  most type handling, so **this row looks better than a real client would**. Every other TypeScript runtime runs the same
  client in the README's second table, which compares compilers. Comparisons between languages follow
  [the best-build rule](../README.md#the-best-build-rule).
- **SQLite:** `node:sqlite`.

## What had to change to make it compile

- Database statements are created once, up front, and held by closures. A statement kept in a variable that starts as `null`, or fetched from a `Map`
  and cast, compiled but crashed on the first query.

The same files run on every other TypeScript runtime, so those rows use this style too.

## What was tried

Change in CPU per request ([data](../results/2026-12-16-1424-postgres-tries-arm64.tsv)):

| Experiment | Lookup | List | Write | In use? |
|---|---|---|---|---|
| `--optimization speed` | no clear change | +2% | no clear change | No |
| The same, on SQLite ([data](../results/2026-12-16-1616-sqlite-tries-arm64.tsv)) | no clear change | −1% | no clear change | No |
| `--exceptions rare` | +2% | no clear change | no clear change | No |

## Not tried

Profile-guided builds (`--profile-generate`, `--profile-use`), and npm packages through its embedded Node.js, which would defeat the purpose.

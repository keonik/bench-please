---
type: subsystem
summary: "Rust: what is tuned, and how little the allocator and CPU flags change."
status: active
date: 2026-12-16
---

# Rust

As of 2026-12-16 at `keonik/bench-please@5966aba`. Code: `rust/`, built by `docker/rust.Dockerfile`.

## What is applied

- **Servers:** axum on a single-threaded tokio runtime, and ntex with one worker. More threads would only fight over the one CPU.
- **Postgres:** tokio-postgres, with statements prepared at startup. Requests share the connections, so several queries can be in flight
  on each one.
- **SQLite:** rusqlite with its bundled SQLite, one connection and cached statements.
- **JSON:** serde, writing straight from the database row where it can, without copying strings first.
- **Build:** `opt-level=3`, `lto="fat"`, `codegen-units=1`, `panic="abort"`, stripped.
- **Allocator:** mimalloc.

## What was tried

On axum with Postgres unless noted, change in CPU per request ([data](../results/2026-12-16-1424-postgres-tries-arm64.tsv)):

| Experiment | Lookup | List | Write | In use? |
|---|---|---|---|---|
| System allocator instead of mimalloc | no clear change | no clear change | no clear change | No. Memory after load was 6 MB against 11 |
| The same, on SQLite ([data](../results/2026-12-16-1616-sqlite-tries-arm64.tsv)) | no clear change | +9% | no clear change | No |
| `-C target-cpu=native` | no clear change | no clear change | no clear change | No. It also ties the binary to one kind of CPU |

mimalloc earns its place only on the SQLite list, which copies 20 rows of strings per request. With Postgres it cost memory and saved no CPU.

## ntex note

Connections have to be opened on the worker's own thread, not in `main`. ntex also answers 405 for a known path with the wrong method, so
each route carries its own catch-all to return the 404 every version returns.

## Not tried

Profile-guided builds, `io_uring`, and hyper without a framework.

---
type: decision
summary: "SQLite: one connection per service, because each service gets one CPU and a pool would only add hand-offs."
status: active
date: 2026-12-19
---

# One SQLite connection per service

**Decision (2026-12-19, recorded from comments in the code at `keonik/bench-please@c1118bf`):** every SQLite version opens one connection. The
benchmark gives each service one CPU, so a pool of connections would only add hand-offs between threads.

Where it applies:

- **Go zombiezen** (`go/api/zombiezen.go`) and **C#** (`csharp/SqliteStore.cs`): one connection behind a lock.
- **Rust** (`rust/src/sqlite.rs`): one connection behind a lock. Both servers run on one thread, and rusqlite caches the prepared statements.
- **Java** (`java/.../SqliteStore.java`): one connection used only from the one event loop, so it needs no lock. The one event loop is itself
  the same decision for the server: the service gets one CPU (`Server.java`).

The Postgres side is a different decision, with its own measurements: [Ten database connections for everyone](decision-connection-pool.md).

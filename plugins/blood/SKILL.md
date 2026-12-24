---
name: spec-to-blood
description: Build a service from a TypeScript spec folder in Blood.
---

# Spec to Blood

Blood is a young language, newer than what you were trained on. **Look things up in the compiler before writing them.** Read all of the spec
folder first: `spec.md`, `types.ts`, `handlers.ts`, `db.ts`, `schema/`.

## Get the compiler

Release archives are Linux and macOS; build in Docker. In `debian:trixie-slim` with `ca-certificates curl git clang lld libc6-dev`, fetch
`https://github.com/anomalyco/blood/releases/download/v0.0.19/blood-0.0.19-linux-$A.tar.gz`, check its SHA-256, unpack to `/opt/blood` and put
that on `PATH`:

| `$A` | SHA-256 |
|---|---|
| `x86_64` | `1ed9c1a22f26a5de04901a0cd2ac4e5dc86fc74dc1151231d30cc01f88a1b9c8` |
| `arm64` | `248d179c4d42c238a05ab8508b5de2c9ee32782290532274e8056393e46d1e90` |

Keep one such container running as your workbench and `docker exec` into it. If a mounted source folder looks empty, copy with `docker cp`.

## Learn it, in this order

1. `blood guide`, then `blood guide ownership`, `effects`, `packages`, `concurrency`, `traps`. `blood guide std` for the standard library.
2. `/opt/blood/share/skill/` (the compiler's own agent skill).
3. `blood pkg add` then `blood pkg fetch`; read the fetched sources and READMEs under `~/.cache/blood/pkgs/`. `blood show --sig` answers
   signatures. The package source is the authority over anything remembered.

## Libraries

First-party packages: `http` (server and router), `sql` with `sql.pg` (Postgres) or `sql.sqlite` (which is `bsqlite`), `std.Json` derive.
`blood pkg add` needs `--caps`, and the manifest needs a `Grant` line for each transitive dependency's capabilities. Do not paste every
line it prints: they can duplicate or contradict each other. `sql` itself takes `caps: [.Clock]` only.

## Layout

- `package.blood` and `package.lock`, `src/` with shared routes and rules in one namespace and one entry namespace per database, each with
  its own `pub fn main`. The build names the entry: `blood build shop.$DB.main`.
- **Leave `entry:` out of `package.blood`, or set it to the one being built.** A named `entry` makes `check` pass and `build` of any other
  `main` fail with only `unsupported generics`. A root must be a function called `main`.
- Release with `--lto=full`: 4% to 22% less CPU.

## Language shape

- **No async.** A call that waits blocks its thread. Concurrency is structured (`scope`, `fork`) and capabilities are declared
  (`needs { ... }`) and supplied by layers (`provide`).
- **Linear and affine types.** A `linear` value (handles, tasks, pools) must be consumed exactly once, usually by `defer`. Other owned values
  move; `.clone()` to keep one. `check` explains what to change.
- `check` passing does not mean `build` will. Build early, with the smallest program that uses your layers.

## Pitfalls

- **`sql.pg` does not pipeline.** Each query waits for its answer. Run database routes on an `http.WorkerPool` of `POOL` workers
  (body plan `Worker`), with the pool warmed at start-up; keep `/health` and SQLite queries on the server thread. Queries on the server thread
  cost about 50% more CPU on a Postgres lookup.
- **`bsqlite` is SQLite rewritten in Blood.** It cannot open a database for writing once `ANALYZE` has added `sqlite_stat1`; the service exits
  with `blood failure: Usage`. Use the image label in `spec.md` with `drop table sqlite_stat1`.
- A `sql.Db` cannot be handed to a worker. Inside the worker handler, `provide { sql.pg.Pooled(pool) }`.
- `http.WorkerPool` allows 64 requests in flight by default and answers 503 beyond that. Raise `max_in_flight` well above the load.
- The server listens on loopback unless told to use `0.0.0.0`, and `sql.pg` tries TLS unless the config says not to.
- A restarted database leaves dead connections in the pool. Retry a connection error briefly on a fresh connection.
- `std.json` stops at a fixed nesting depth; an ignored key may nest deeper. That is unspecified in `spec.md`.
- Open SQLite with its checks on. `trusted: true` skips the checks on the database file and makes writes cheaper than a safe build's.
- Release builds keep integer overflow checks.
- `sql"... ${value}"` binds `value` as a parameter; write `db.ts`'s queries in that form.

## Not supported, and the way round

| Missing | Do |
|---|---|
| async / await | threads through `http.WorkerPool` |
| Postgres pipelining | more workers and connections, up to `POOL` |
| A router behaviour the spec needs that `pkg/http` lacks | read what the request carries (`match_status`, the path) and answer by hand in the handler |
| Non-standard methods: `pkg/http` answers them 501 before any handler | nothing; `spec.md` leaves them unspecified |
| An HTTP feature `pkg/http` cannot express at all | hand-roll it on `std.sys.Net`, and say so in your report |

## Done when

Both `docker build --build-arg DB=postgres` and `DB=sqlite` succeed, and each image, run against a real database seeded from `schema/`, answers
every rule in `spec.md` the way the reference build (`spec/Dockerfile`) does. Run both and diff them.

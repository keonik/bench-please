---
name: spec-to-bun
description: Build a service from a TypeScript spec folder as a compiled Bun executable.
---

# Spec to Bun

The spec is TypeScript, so `types.ts`, `handlers.ts` and `db.ts` are used as they are: copy them into the build and write only the server and
the database adapters. `reference/` is the plain version of those; a build should be the fast, normal one.

## Libraries

All built in. Add no dependencies.

| Need | Use |
|---|---|
| HTTP | `Bun.serve` with `routes`, one method object per path, so routing runs in native code. `fetch` is the 404 fallback, `error` the 500 |
| Postgres | `Bun.SQL` with tagged templates, `max: POOL`. It prepares and pipelines by itself; alias columns (`price_cents as "priceCents"`) so rows are already the spec's shape |
| SQLite | `bun:sqlite`, statements from `db.prepare` once at start-up, `db.run(SQLITE_SETUP)` |

## Layout

- One entry file per database, so each binary carries one driver. `Dockerfile`: `oven/bun:1.5.0-slim` to build,
  `bun build --compile --production --minify --aot --trim --trim-locales=en --disallow-code-generation-from-strings --no-compile-function-source`,
  onto `debian:trixie-slim`.
- The build folder is the Docker context, so it holds its own copy of the spec's `.ts` files.

## Pitfalls

- `Bun.SQL` waits 30 s to connect and `Bun.serve` drops a request after 10 s, so a stopped database gives a closed connection, not a 500.
  Set `connectionTimeout: 5`.
- `Bun.SQL` connects on first use. `await sql.connect()` before `Bun.serve`, so `/health` means ready.
- `Bun.SQL` returns `bigint` as a string; convert with `Number`. Its result is an array with extra properties, so spread it before serialising.
- `JSON.stringify` writes keys in insertion order. Aliased selects must list columns in the spec type's order.
- SQLite has no booleans: map `in_stock` to `true`/`false`.
- `--aot` makes the binary smaller, not faster once warm.

## Not supported

Nothing. Frameworks (Hono, Elysia) are slower here and add nothing the spec needs.

## Done when

Both `docker build --build-arg DB=postgres` and `DB=sqlite` succeed, and each image, run against a real database seeded from `schema/`, answers
every rule in `spec.md` the way the reference build (`spec/Dockerfile`) does. Run both and diff them.

---
name: spec-to-rust
description: Build a service from a TypeScript spec folder in idiomatic Rust.
---

# Spec to Rust

Read all of the spec folder first: `spec.md`, `types.ts`, `handlers.ts`, `db.ts`, `schema/`. Reproduce what the handlers do, in Rust's own shape.

## Libraries

| Need | Use |
|---|---|
| HTTP | `axum` 0.8 (`default-features = false`, `http1`, `tokio`) on a `current_thread` tokio runtime |
| Postgres | `tokio-postgres` 0.7. No pool crate: open `POOL` clients, prepare every statement on each at start-up, take them in turn. One client carries many queries at once (pipelining) |
| SQLite | `rusqlite` with `bundled`, one connection behind a `Mutex`, `prepare_cached` |
| JSON | `serde`, `serde_json` |
| Allocator | `mimalloc` as the global allocator: measured 9% cheaper than the system one on SQLite list routes |

## Layout

- One crate: `src/main.rs` (routes), one module of API rules and types, one database module per database behind a Cargo feature
  (`postgres`, `sqlite`), so each binary carries one driver.
- `Dockerfile`: `rust:1.100.1-trixie` to build, `cargo build --release --locked --no-default-features --features "$DB"` (commit `Cargo.lock`).
- `[profile.release]`: `lto = "fat"`, `codegen-units = 1`, `panic = "abort"`, `strip = true`.

## Pitfalls

- axum's `{param}` matches an empty segment (`/genre//books`). Answer 404 for an empty parameter.
- A failed `Path` or `Bytes` extractor replies in plain text. Handle the rejection and write the spec's JSON.
- `tokio-postgres` never reconnects. Reopen a closed client, and prepare its statements again, the next time it is used; without that one
  database restart breaks the service for good.
- A `#[derive(Deserialize)]` struct also accepts a JSON **array**. Parse to `serde_json::Value`, require `is_object()`, then convert.
- An integer field rejects `3.0` and `3e0`. Deserialise a number that must be integer-valued as `f64` and check `fract()`.
- Count the spec's UTF-16 lengths with `encode_utf16().count()`; `len()` is bytes.
- axum answers 405 for a known path with another method. Set `method_not_allowed_fallback` as well as `fallback`.
- serde writes fields in declaration order, so declare them in the spec type's order.
- Serialise from borrowed row data (`&str`, `Cow`) on the hot paths, so strings are not copied out of the row first.
- Errors go to a `500` reply through one function that logs them; `panic = "abort"` makes any `unwrap` on a request path kill the service.

## Not supported

Nothing in this spec is beyond Rust. Where a choice is between a framework feature and the spec's behaviour (rejections, content types,
405s), the spec wins: take raw `Bytes` and build the `Response` by hand.

## Done when

Both `docker build --build-arg DB=postgres` and `DB=sqlite` succeed, and each image, run against a real database seeded from `schema/`, answers
every rule in `spec.md` the way the reference build (`spec/Dockerfile`) does. Run both and diff them.

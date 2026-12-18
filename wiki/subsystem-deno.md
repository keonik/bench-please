---
type: subsystem
summary: "Deno: what is tuned, why its own server beats node:http, and why it lags on SQLite."
status: active
date: 2026-12-17
---

# Deno

As of 2026-12-17, on Deno 2.9.9. Code: `ts/`, built by `docker/deno.Dockerfile`.

## What is applied

- **Build:** Bun bundles the TypeScript into one file, and `deno compile` turns it into one executable with the permissions the service needs.
- **Server:** `Deno.serve`, with routing in plain code (`ts/deno-http.ts`), as the `node:http` versions do.
- **Postgres:** `postgres` (npm), 4.x. The same-code row runs `pg-wire.ts` on `node:http`.
- **SQLite:** `node:sqlite`.

## What was tried

Change in CPU per request on Postgres ([data](../results/2026-12-17-1426-postgres-tries-arm64.tsv)):

| Experiment | Lookup | List | Write | In use? |
|---|---|---|---|---|
| `node:http` instead of `Deno.serve` | +38% | +27% | +11% | No. `health` costs more than twice as much |
| `pg`, pipelined, instead of `postgres` | +50% | +80% | +7% | No |

**Use `Deno.serve`.** Deno's `node:http` is a compatibility layer over it, and it costs the most of any runtime's `node:http` here.

## Where it stands

- On Postgres it ties Bun on a lookup, 9.9 µs against 9.8.
- On SQLite it uses 76% more CPU than Bun on a lookup and twice as much on a list. `node:sqlite` is where it loses: Node's own `node:sqlite` lists
  cost 32 µs against Deno's 42.
- Memory is high, 126 MB after load on Postgres against Bun's 42.

## Not tried

`jsr:@db/postgres` and `jsr:@db/sqlite`, Deno's own drivers, and Hono on Deno.

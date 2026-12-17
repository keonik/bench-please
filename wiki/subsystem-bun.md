---
type: subsystem
summary: "Bun: what is tuned, and why --aot is about size rather than speed."
status: active
date: 2026-12-16
---

# Bun

As of 2026-12-16 at `keonik/bench-please@5966aba`, on Bun `1.5.0-canary.1+aa028373c`. Code: `ts/`, built by `docker/bun.Dockerfile`.

## What is applied

- **Server:** `Bun.serve` with its built-in router, so no routing code runs in JavaScript.
- **Postgres:** `Bun.SQL`, which is part of Bun, prepares statements itself and sends several queries down one connection.
- **SQLite:** `bun:sqlite`, with statements prepared at startup.
- **Build:** one executable with `--compile --production --minify`. The main row adds `--aot`, which compiles the TypeScript to machine code.

## What was tried

On `Bun.serve` with `Bun.SQL`, change in CPU per request against `--aot` ([data](../results/2026-12-16-1424-postgres-tries-arm64.tsv)):

| Experiment | Lookup | List | Write | In use? |
|---|---|---|---|---|
| `--bytecode` instead of `--aot` (the JIT compiles hot code) | −5% | −4% | no clear change | No |
| `--trim`: drop Bun APIs the code never calls | no clear change | no clear change | no clear change | No, but it is free: the binary goes from 67 to 42.5 MB |
| `--smol` | no clear change | +7% | no clear change | No |

**`--aot` is slightly slower once warm.** The JIT can watch real traffic and optimise for it; `--aot` has to decide at build time. What
`--aot` buys is a binary half the size. It was first thought to save memory too, but on 2026-12-17 it was 44 MB against 47 after load.

## Other libraries

- **`node:http` instead of `Bun.serve`** costs a little more, about 0.6 µs on `health`. Those rows exist so Bun, Node, tsn and scriptc can run the same file.
- **`pg-wire.ts`, scriptc's hand-written Postgres client,** has a Bun row too, so scriptc never gets it alone. It is in the second table of the README.
- **`postgres` (npm) instead of `Bun.SQL`** costs about 30% more CPU on a lookup. Use 4.x: 3.x slows down the longer it runs under constant load.

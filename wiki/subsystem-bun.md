---
type: subsystem
summary: "Bun: what is tuned, why --aot is about size rather than speed, and what Hono and Elysia cost."
status: active
date: 2026-12-17
---

# Bun

As of 2026-12-17, on Bun `1.5.0-canary.1+9ffa33620`. Code: `ts/`, built by `docker/bun.Dockerfile`.

## What is applied

- **Server:** `Bun.serve` with its built-in router, so no routing code runs in JavaScript.
- **Postgres:** `Bun.SQL`, which is part of Bun, prepares statements itself and sends several queries down one connection.
- **SQLite:** `bun:sqlite`, with statements prepared at startup.
- **Build:** one executable with `--compile --production --minify`. The main row adds `--aot`, which compiles the TypeScript to machine code,
  and the size flags `--trim --trim-locales=en --disallow-code-generation-from-strings --no-compile-function-source`. They take the binary from 67 to 43 MB.

## What was tried

On `Bun.serve` with `Bun.SQL`, change in CPU per request against `--aot` ([data](../results/2026-12-16-1424-postgres-tries-arm64.tsv)):

| Experiment | Lookup | List | Write | In use? |
|---|---|---|---|---|
| `--bytecode` instead of `--aot` (the JIT compiles hot code) | −5% | −4% | no clear change | No |
| `--trim`: drop Bun APIs the code never calls | no clear change | no clear change | no clear change | Yes, since 2026-12-17: it is free |
| `--smol` | no clear change | +7% | no clear change | No |

**`--aot` is slightly slower once warm.** The JIT can watch real traffic and optimise for it; `--aot` has to decide at build time. What
`--aot` buys is a binary half the size. It was first thought to save memory too, but on 2026-12-17 it was 44 MB against 47 after load.

## Other libraries

- **`node:http` instead of `Bun.serve`** costs a little more, about 0.6 µs on `health`. Those rows exist so every TypeScript runtime can run the same file.
- **`pg-wire.ts`, scriptc's hand-written Postgres client,** has a Bun row too, so scriptc never gets it alone. It is in the second table of the README.
- **`postgres` (npm) instead of `Bun.SQL`** costs about 30% more CPU on a lookup. Use 4.x: 3.x slows down the longer it runs under constant load.

## Compiler options from `bun build --explain`, tried 2026-12-17

Bun's [explain page](https://bun.com/docs/compiler/explain) lists what `--aot` can and can't compile well. On this code
([data](../results/2026-12-17-1200-postgres-tries-arm64.tsv)):

| Experiment | Lookup | List | Write | In use? |
|---|---|---|---|---|
| The size flags above | no clear change | no clear change | no clear change | Yes: the binary goes from 67 to 43 MB |
| Database rows copied into objects whose shape the compiler knows (`ts/bun-copied.ts`) | no clear change | no clear change | no clear change | No |
| Code laid out by a recorded run (`--aot-order`) | no clear change | no clear change | no clear change | No |
| Explicit types on the shared driver, which raised the share of property accesses `--explain` calls fast from 76% to 84% | −2% | −2% | no clear change | No: scriptc, tsn and Node share those files |

In the data, the size flags are `lean`, and the explicit types are `typed`. The typed files were not kept, so `typed` is the one experiment
here that `tries.sh` can't repeat; `bun.nosize` measures the size flags from the other side.

**Most of the time is inside Bun's runtime, not in compiled code:** in a profile, about 85% of a lookup was the database call and 8% of a list was
`JSON.stringify`. That is why compiler options move so little.

A newer canary (`9ffa33620` against `aa028373c`) showed no clear change on any route
([Postgres](../results/2026-12-17-1222-postgres-tries-arm64.tsv), [SQLite](../results/2026-12-17-1233-sqlite-tries-arm64.tsv)).

## Frameworks, tried 2026-12-17

Hono and Elysia each have a row, on `Bun.serve` with the same database code. Against plain `Bun.serve` with its built-in router, a lookup costs
about 9% more on Postgres and about 21% more on SQLite, where the database does less of the work. Neither adds memory. Elysia's binary is
20 MB bigger, and it needs `--disallow-code-generation-from-strings` and `--no-compile-function-source` left off, because it writes its handlers
as code at startup.

Both are a little cheaper without `--aot` ([data](../results/2026-12-17-1426-postgres-tries-arm64.tsv)): Elysia −8% on a lookup, Hono −5%.

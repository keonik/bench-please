---
type: subsystem
summary: "Go: what is tuned, and what garbage collector and profile-guided settings did."
status: active
date: 2026-12-16
---

# Go

As of 2026-12-16 at `keonik/bench-please@5966aba`. Code: `go/`, built by `docker/go.Dockerfile`.

## What is applied

- **Servers:** `net/http`, the standard one, and Fiber, which is built on fasthttp and reuses request objects.
- **Postgres:** pgx through its own pool, not `database/sql`. pgx prepares each statement once per connection and reads rows in binary.
- **SQLite:** zombiezen (pure Go) and mattn (cgo), each with one connection and statements prepared at startup.
- **JSON:** the standard library, with HTML escaping off so the output matches the other stacks.
- **Build:** `-ldflags "-s -w"` and `-trimpath`, which only shrink the binary. `GOMAXPROCS=1` matches the one CPU each service gets.

## What was tried

On Fiber with Postgres unless noted, change in CPU per request ([data](../results/2026-12-16-1424-postgres-tries-arm64.tsv)):

| Experiment | Lookup | List | Write | In use? |
|---|---|---|---|---|
| `GOGC=400`: collect garbage a quarter as often | −2% | −8% | no clear change | No. Memory after load went from 21 to 33 MB |
| The same, on SQLite ([data](../results/2026-12-16-1616-sqlite-tries-arm64.tsv)) | no clear change | −3% | no clear change | No |
| `GOGC=off` with `GOMEMLIMIT=256MiB` | no clear change | −11% | no clear change | No. Memory went from 21 to 261 MB |
| Profile-guided build (`-pgo`) | no clear change | −5% | no clear change | No. It helps one route, and the profile has to be kept up to date |

So the README shows Go with its default garbage collector. If you return long lists and have memory to spare, `GOGC=400` is worth having.

**Why the flags do so little:** in a CPU profile of Fiber under load, 57% of the time was in system calls, reading and writing sockets
(`go/fiber.pgo`; open it with `go tool pprof -top`). Tuning can only touch the rest.

## Versions matter less than expected

Moving from Go 1.26 to 1.27 and Fiber 3.0.0 to 3.8.0 (2026-12-16) left the results within noise.

## Not tried

Other JSON libraries, Fiber's prefork mode, and sending several queries down one pgx connection.

---
type: subsystem
summary: "How the benchmark measures, and why tuning experiments run side by side instead of in rounds."
status: active
date: 2026-12-16
---

# How we measure

As of 2026-12-16 at `keonik/bench-please@5966aba`.

There are two kinds of run.

| | `./bench.sh` | `./tries.sh` |
|---|---|---|
| Question | How do the versions compare? | Does this one change help? |
| Method | One version at a time, in a random order, 3 rounds | The base and the changed version stay up together and take 2-second turns on the same CPU |
| Result | Medians per version | Median change over 10 paired turns, with its 95% range |
| Use it for | The README tables | The "What was tried" tables in this wiki |

## The number to compare

CPU per request: the container's own CPU counter (`cpu.stat`) divided by the requests served. It includes time the kernel
spends on the service's behalf, such as reading and writing sockets, and leaves out the database and the load generator.

## What we got wrong first

- **Short rounds on a busy laptop (2026-12-16).** The first tuning runs used two 8-second rounds. The same Rust build measured
  7.4 µs in one round and 10.8 µs in the next, which is more than any setting changed. We threw those results away and wrote
  `tries.sh`, where background load hits both sides equally.
- **No warm-up (2026-12-16).** .NET's JIT looked twice as slow as it is, because one busy CPU was still compiling it. Every version now
  gets 15 seconds per route before anything is recorded. See [C#](subsystem-csharp.md).
- **Memory by container counter (2026-12-16).** Counting only the container's anonymous memory flattered Bun, whose large binary is mapped
  from disk. We use the process's resident memory (RSS).

## Limits

- On a laptop everything shares one machine. See [running on three servers](playbook-three-servers.md).
- `tries.sh` takes one memory reading per side. Only large differences mean anything.
- `tries.sh` runs two services on one CPU, so its absolute numbers are not comparable with the README's. Only the change is.

---
type: decision
summary: "Memory: process RSS is the number to compare, the container's cgroup numbers sit beside it, both sampled from outside during every turn."
status: active
date: 2026-12-26
---

# What memory means here

As of harness 3 (2026-12-26). `scripts/sampler.py` runs in its own container on the service's host, outside the service's memory and CPU limits,
and reads the host's cgroup tree and `/proc` every 100 ms. `bench.sh` and `tries.sh` sample during the turns they already take, so a run is no longer.

## What is counted

| Number | Counts | Leaves out |
|---|---|---|
| RSS (`VmRSS` of the service's processes) | Anonymous memory (heaps, stacks, JIT code) and resident pages of mapped files, the binary and libraries included, whoever read them first | Page cache it has not mapped, kernel memory, socket buffers |
| `memory.current`, `memory.peak` | Everything charged to the container: anonymous memory, page cache and kernel memory, which includes socket buffers | Cached file pages another container read first |
| `anon` (`memory.stat`) | Anonymous memory only | Every file page |

**RSS is the number to compare.** The page cache in the cgroup numbers goes to whichever container read a file first, so it moves with the order
of builds and starts, not with the service. The cgroup numbers are the ones the kernel holds to the 512 MB limit, so they show headroom.
`anon` alone flatters a large binary mapped from disk (see [how we measure](subsystem-measurement.md)).

## The limit

Every service has `--memory 512m --memory-swap 512m`: no swap, so running out is a kill, not a slowdown. A kill (`oom_kills`), an allocation that
found the container at its limit (`limit_hits`, from `memory.events`) and any other exit (`exited`) are written to the TSV and listed under
`failures` in `results/<run>.json`. A killed version stops taking turns. A limit hit may only have dropped page cache; it is listed all the same.

## Runtime heap settings

No version in `versions.sh` sets a heap size, so each runtime sizes its heap from the limit. Raising `MEM` changes these numbers.

| Runtime | Default with 512 MB and one CPU | What moves it |
|---|---|---|
| Java JIT | Maximum heap a quarter of the limit (128 MB), [serial collector](https://docs.oracle.com/en/java/javase/25/gctuning/ergonomics.html). The heap is not the whole process: class data, JIT code and buffers are extra | `-Xmx`, `-XX:MaxRAMPercentage`, `-XX:+UseParallelGC` (`java.parallel`) |
| Java native | Serial collector, maximum heap [80% of physical memory](https://www.graalvm.org/latest/reference-manual/native-image/optimizations-and-performance/MemoryManagement/), so about 410 MB if it reads the limit as physical memory; not checked | `-XX:MaximumHeapSizePercent` |
| .NET (JIT and AOT) | [Heap hard limit 75% of the limit](https://learn.microsoft.com/en-us/dotnet/core/runtime-config/garbage-collector) (384 MB), workstation collector | `DOTNET_GCHeapHardLimit`, `DOTNET_GCgen0size` (`csharp.gen0`) |
| Node | V8 heap limit 268 MiB, read from `v8.getHeapStatistics()` in the `node` image on 2026-12-26 | `--max-old-space-size`, `--max-semi-space-size` (`node.semi64`, which doubled memory after load) |
| Deno | V8's own default; not checked | `--v8-flags` |
| Bun | No heap cap is documented | `--smol` (`bun.smol`) |
| Go | `GOGC=100`, no `GOMEMLIMIT`: the heap grows to about twice what is live | `GOGC`, `GOMEMLIMIT` (`go-fiber.gogc400`, `go-fiber.memlimit`) |
| Rust, Blood, tsn, scriptc, Perry | Nothing set | |

A heap limit is a ceiling, not a reservation: a lightly loaded runtime sits far below it.

## Older runs

Every `bench.sh` run already recorded RSS after start (`rss_bytes`) and after each route's load (`warm_rss_bytes`; the 16 December files call
both `rss_bytes`, told apart by the route). Nothing older has memory during load. The results page calls that not measured.

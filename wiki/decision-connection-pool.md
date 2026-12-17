---
type: decision
summary: "Database connections: 10 for every version, because fewer favours reads and more favours writes."
status: active
date: 2026-12-16
---

# Ten database connections for everyone

**Decision (2026-12-16):** every Postgres version opens 10 connections. Each stack could pick a number that flatters it, so they all get
the same one.

Change in the service's CPU per request against 10 connections ([data](../results/2026-12-16-1424-postgres-tries-arm64.tsv)):

| | Lookup | List | Write |
|---|---|---|---|
| Bun, 4 connections | −9% | −11% | **+24%** |
| Node, 4 ([data](../results/2026-12-17-0016-postgres-tries-arm64.tsv)) | −12% | −8% | **+24%** |
| Go Fiber, 4 | +5% | no clear change | **+30%** |
| Rust axum, 4 | −11% | no clear change | **+14%** |
| C# Native AOT, 4 ([data](../results/2026-12-16-1533-postgres-tries-arm64.tsv)) | **+19%** | **+17%** | **+47%** |
| Bun, 32 | **+18%** | **+26%** | −4% |
| Node, 32 | **+19%** | **+18%** | +13% |
| Go Fiber, 32 | no clear change | no clear change | −11% |
| Rust axum, 32 | **+24%** | **+11%** | −8% |
| C# Native AOT, 32 | no clear change | −3% | −18% |
| Rust axum, 1 | **+35%** | **+30%** | **+30%** |

This was one of the largest effects we measured, and it showed up in every stack we tried it on. A likely reason, not proven: Bun, Node and Rust send several
queries down one connection at once, so fewer connections mean bigger, cheaper batches for quick reads, while slower writes queue behind each
other. Go and C# use a connection for one query at a time, so they only lose by having fewer.

**If you copy one lesson into a real service, make it this one:** try your own pool size before any compiler flag.

---
type: subsystem
summary: "Node: what is tuned, which Postgres client won, and why more heap did nothing."
status: active
date: 2026-12-17
---

# Node

As of 2026-12-17, on Node 26.15.0. Code: `ts/`, built by `docker/node.Dockerfile`. Node runs the same TypeScript files as Bun, tsn and scriptc.

## What is applied

- **Build:** Bun bundles and minifies the TypeScript into one file, and plain `node` runs it. The binary size is Node itself plus that file.
- **Server:** two choices. `node:http` is what most services sit on. uWebSockets.js is a C++ server and Node's equivalent of picking Fiber in Go.
- **Postgres:** the `postgres` npm package, 4.x, which prepares statements and sends several queries down one connection. `pg` gets its own row
  because it is so widely used.
- **SQLite:** `node:sqlite`, which is part of Node.
- `NODE_ENV=production`, and no other flags.

## What was tried

Change in CPU per request on Postgres ([data](../results/2026-12-17-0016-postgres-tries-arm64.tsv)):

| Experiment | Lookup | List | Write | In use? |
|---|---|---|---|---|
| `pg` with `pipeline: true`, instead of `postgres` | +22% | +80% | no clear change | Has its own row |
| `pg` with its own pool, one query at a time | +75% | +92% | +55% | No |
| `pg` with `pipeline: true`, on uWebSockets.js | +31% | +45% | +16% | No |
| `--max-semi-space-size=64` | no clear change | no clear change | no clear change | No. Memory after load doubled, 107 to 208 MB |
| 4 database connections | −12% | −8% | +24% | No, see [the shared 10](decision-connection-pool.md) |
| 32 database connections | +19% | +18% | +13% | No |

And on SQLite ([data](../results/2026-12-17-0047-sqlite-tries-arm64.tsv)):

| Experiment | Lookup | List | Write | In use? |
|---|---|---|---|---|
| `better-sqlite3` instead of `node:sqlite` | −5% | +4% | no clear change | No: a tie, and `node:sqlite` needs no extra package |
| `--max-semi-space-size=64` | no clear change | no clear change | no clear change | No |

**If you use `pg`, look at its `pipeline` option.** The usual `pg.Pool` lends a connection to one query at a time. Sharing clients with pipelining on cut the
cost of a lookup by roughly 30% here. It needs you to hand out the clients yourself, as `ts/store-pg.ts` does, and it isn't safe for
transactions on a shared client.

## Not tried

Fastify, Express or Hono on top of `node:http`, `pg-native`, the cluster module (the service has one CPU), and Node's single-executable builds, which
package the same engine.

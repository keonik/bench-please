---
type: subsystem
summary: "C#: what is tuned, why the JIT needs a minute to warm up, and a setting that can freeze the service."
status: active
date: 2026-12-16
---

# C#

As of 2026-12-16 at `keonik/bench-please@5966aba`, on .NET 11 and Npgsql 11. Code: `csharp/`, built by `docker/csharp.Dockerfile`.

There are two builds of the same code: **Native AOT**, compiled ahead of time, and the normal **JIT**, which compiles as it runs.

## What is applied

- **Server:** ASP.NET Core on Kestrel with `CreateSlimBuilder`, logging off, and handlers that write finished bytes with a known length.
- **Postgres:** Npgsql, with each connection's commands prepared once and reused. Renting a connection from Npgsql's own pool means
  building and re-preparing a command for every query.
- **SQLite:** Microsoft.Data.Sqlite, one connection, commands prepared at startup.
- **JSON:** System.Text.Json with generated serializers, so nothing uses reflection. `RawJsonEncoder.cs` escapes only what JSON requires. The
  built-in relaxed encoder also escapes emoji, which is valid but not what the other stacks send.
- **Garbage collector:** the workstation one, not concurrent. The server collector and background threads don't pay off on one CPU.
- **Sockets:** `DOTNET_SYSTEM_NET_SOCKETS_INLINE_COMPLETIONS=1`, see below.
- **Build:** `OptimizationPreference=Speed` and `InvariantGlobalization`.

## What was tried

Change in CPU per request on Postgres ([data](../results/2026-12-16-1533-postgres-tries-arm64.tsv)):

| Experiment | Build | Lookup | List | Write | In use? |
|---|---|---|---|---|---|
| Inline socket completions **off** | AOT | +29% | +8% | +7% | No: they are on |
| Inline socket completions **off** | JIT | +17% | +12% | +11% | No: they are on |
| Kestrel's own inline scheduling as well | AOT | no clear change | no clear change | no clear change | No |
| 32 MB between garbage collections | AOT | no clear change | −10% | no clear change | No. Memory after load went from 47 to 76 MB |
| No profile-guided recompiling | JIT | +6% | +24% | +10% | No: it is on |
| Everything fully compiled on first call | JIT | +46% | +89% | +40% | No |

The last one is popular advice for benchmarks, and here it was the worst setting of all. The likely reason is that it turns off the second
compile, so precompiled framework code stays as it shipped and nothing learns from real traffic.

C# gained more from extra database connections than the others: 32 cut write CPU by 18%, and 4 raised it by 47%. It still uses
[the shared 10](decision-connection-pool.md).

## Inline socket completions can freeze your service

.NET normally hands finished socket work to its thread pool. This setting runs your code on the thread that watches the sockets, which saves
a hand-off. If that code blocks, nothing is left to notice new data.

We hit this twice on 2026-12-16. The service hung at startup because of a synchronous `Prepare()`, then again because of `app.Run()`, which
blocks, right after an awaited database call. Both are async now. **Don't turn this on in a service unless every path is async.**

## The JIT needs a minute

On one busy CPU the background compiler gets little time. After 20 seconds of load the JIT build still used about twice the CPU it settled at,
and after 60 seconds it had settled. That is why every version is warmed up first. A short-lived container may never reach the numbers in the README.

## Not tried

Dapper or Entity Framework, calling SQLite without Microsoft.Data.Sqlite, and building on Kestrel without ASP.NET Core's routing.
Npgsql's multiplexing mode, once a common benchmark trick, was [removed in Npgsql 11](https://www.npgsql.org/doc/release-notes/11.0.html).

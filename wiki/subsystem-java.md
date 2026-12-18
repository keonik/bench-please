---
type: subsystem
summary: "Java: Vert.x on the JVM and as a GraalVM native binary, what is tuned, and what a recorded profile does."
status: active
date: 2026-12-17
---

# Java

As of 2026-12-17, on Java 25, Vert.x 5.2.5 and Oracle GraalVM 25.0.4. Code: `java/`, built by `docker/java.Dockerfile` (JVM) and
`docker/java-native.Dockerfile` (native).

There are two builds of the same code: the normal **JIT** on the JVM, and a **native** binary from GraalVM's `native-image`.

## What is applied

- **Server:** Vert.x core's HTTP server with one event loop, because the service gets one CPU, and Netty's epoll transport. Routing is plain
  code, as in the `node:http` versions.
- **Postgres:** Vert.x's own reactive client, with `PgBuilder.client()` rather than `pool()`: it sends queries down busy connections instead
  of waiting for a free one, as `Bun.SQL`, `postgres` and tokio-postgres do. Prepared statements are cached.
- **SQLite:** `sqlite-jdbc`, one connection used only from the event loop, statements prepared at startup.
- **JSON:** avaje-jsonb, which generates its serializers at build time, so nothing uses reflection.
- **JVM:** a runtime trimmed with `jlink`, and no flags. With one CPU and 512 MB the JVM picks the serial garbage collector itself.
- **Native:** `-O3`. GraalVM's Oracle build is used because the free community build has no `-O3` or profile-guided builds; its licence
  allows this use.

## What was tried

Change in CPU per request on Postgres ([data](../results/2026-12-17-1426-postgres-tries-arm64.tsv)):

| Experiment | Build | Lookup | List | Write | In use? |
|---|---|---|---|---|---|
| Compact object headers | JIT | +3% | +1% | no clear change | No |
| Parallel garbage collector | JIT | no clear change | no clear change | no clear change | No. Memory after load went from 127 to 163 MB |
| Netty and Vert.x safety checks off, as in many published Vert.x benchmarks | JIT | no clear change | no clear change | no clear change | No |
| 4 or 32 database connections | JIT | no clear change | no clear change | no clear change | No |
| `-O2`, the default | native | +14% | +22% | no clear change | No |
| A recorded profile (`--pgo`) | native | −18% | no clear change | no clear change | No, but worth it: memory after load fell from 52 to 36 MB |

The profile is in `java/postgres.iprof.gz`, recorded from the benchmark's own load. It isn't in the main row because no other version uses a
recorded profile there.

## Where it stands

- The JIT build is close to Bun on a Postgres lookup, 10.3 µs against 9.8, and has the highest write cost of the leading group, 38.6 µs.
- Native halves the memory and costs 19% more on a Postgres lookup and 46% more on SQLite. C# makes the same trade.
- Native `health` costs 5.9 µs against the JIT's 3.2: the JIT has had time to optimise the HTTP path, and native code compiled ahead of time has not.

## Not tried

Spring Boot, Quarkus and Helidon, virtual threads with JDBC, the community GraalVM build, and Vert.x's io_uring transport.

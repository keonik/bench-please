# bench-please wiki

What each stack in the [API benchmark](../docs/api-benchmark.md) is tuned with, what was tried, and what it did, with the data behind it.
The other projects in this repo keep their notes in their own repos. Written to the
[repo wiki conventions](https://github.com/keonik/skills/blob/main/skills/wiki/SKILL.md): claims are dated, and old ones are superseded rather than rewritten.

## Start here

- [How we measure](subsystem-measurement.md): How the benchmark measures, and why every version takes short turns instead of long rounds.
- [What memory means here](decision-memory-measurement.md): Memory: what is counted, when, and how runtime heaps behave under the 512 MB limit.
- [Ten database connections for everyone](decision-connection-pool.md): Database connections: 10 for every version, because fewer favours reads and more favours writes.
- [One SQLite connection per service](decision-one-sqlite-connection.md): SQLite: one connection per service, because each service gets one CPU and a pool would only add hand-offs.
- [Library quirks the stacks work around](decision-driver-quirks.md): Library quirks the stacks work around: uWebSockets.js freed responses, Java token types, pg pipelining.
- [Harness choices that look like details](decision-harness-checks.md): Harness: how the scripts keep one service from affecting another, and what the CPU sanity check expects.

## Stacks

- [Bun](subsystem-bun.md): what is tuned, why --aot is about size rather than speed, and what Hono and Elysia cost.
- [Node](subsystem-node.md): what is tuned, which Postgres client won, and why more heap did nothing.
- [Deno](subsystem-deno.md): what is tuned, why its own server beats node:http, and why it lags on SQLite.
- [tsn](subsystem-tsn.md): what is tuned, and why the database client decides how it compares.
- [scriptc](subsystem-scriptc.md): what is tuned, how the code had to change to compile, and its speed flags.
- [Perry](subsystem-perry.md): built from its main branch, how far that moved from the release, and where its CPU goes.
- [Go](subsystem-go.md): what is tuned, and what garbage collector and profile-guided settings did.
- [Rust](subsystem-rust.md): what is tuned, and how little the allocator and CPU flags change.
- [Blood](subsystem-blood.md): a pre-alpha language with its own HTTP server, Postgres client and SQLite, and how it compares on a laptop and on servers.
- [C#](subsystem-csharp.md): what is tuned, why the JIT needs a minute to warm up, and a setting that can freeze the service.
- [Java](subsystem-java.md): Vert.x on the JVM and as a GraalVM native binary, what is tuned, and what a recorded profile does.

## Playbooks

- [Run it on three servers](playbook-three-servers.md): Run the service, the database and the load generator on three separate servers.
- [Add a version or an experiment](playbook-add-a-version.md): Add a language, library or tuning experiment, and prove it gives the same answers.

## Conventions

- "No clear change" means the 95% range of the paired turns included zero.
- Every experiment is a line in `versions.sh`, so anyone can repeat it with `./tries.sh --only <version>.<experiment>`.
- Results that did nothing are listed too.

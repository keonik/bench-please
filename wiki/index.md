# bench-please wiki

What each stack is tuned with, what was tried, and what it did, with the data behind it. Written to the
[repo wiki conventions](https://github.com/keonik/skills/blob/main/skills/wiki/SKILL.md): claims are dated, and old ones are superseded rather than rewritten.

## Start here

- [How we measure](subsystem-measurement.md): How the benchmark measures, and why every version takes short turns instead of long rounds.
- [Ten database connections for everyone](decision-connection-pool.md): Database connections: 10 for every version, because fewer favours reads and more favours writes.

## Stacks

- [Bun](subsystem-bun.md): what is tuned, and why --aot is about size rather than speed.
- [Node](subsystem-node.md): what is tuned, which Postgres client won, and why more heap did nothing.
- [tsn](subsystem-tsn.md): what is tuned, and why the database client decides how it compares.
- [scriptc](subsystem-scriptc.md): what is tuned, how the code had to change to compile, and its speed flags.
- [Go](subsystem-go.md): what is tuned, and what garbage collector and profile-guided settings did.
- [Rust](subsystem-rust.md): what is tuned, and how little the allocator and CPU flags change.
- [C#](subsystem-csharp.md): what is tuned, why the JIT needs a minute to warm up, and a setting that can freeze the service.

## Playbooks

- [Run it on three servers](playbook-three-servers.md): Run the service, the database and the load generator on three separate servers.
- [Add a version or an experiment](playbook-add-a-version.md): Add a language, library or tuning experiment, and prove it gives the same answers.

## Conventions

- "No clear change" means the 95% range of the paired turns included zero.
- Every experiment is a line in `versions.sh`, so anyone can repeat it with `./tries.sh --only <version>.<experiment>`.
- Results that did nothing are listed too.

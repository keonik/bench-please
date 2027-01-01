---
type: playbook
summary: "Add a language, library or tuning experiment, and prove it gives the same answers."
status: active
date: 2026-12-16
---

# Add a version or an experiment

Written 2026-12-16 at `keonik/bench-please@5966aba`.

## A version

1. Write the service. The routes and rules are in `ts/api.ts`; the data is in `db/`.
2. Add a Dockerfile in `docker/` that puts everything it needs at `/service` and lists its runtime and library versions in `/versions.txt`.
   Give it the stages that [the build figures](subsystem-measurement.md#what-each-run-records) need.
3. Add a line to `versions.sh`.
4. Run `./bench.sh --env laptop --only <name> --rounds 1 --seconds 2` to build and start it.
5. Run `./parity.sh bp:<name>`, the [conformance suite](decision-harness-checks.md#the-conformance-suite). Every check has to pass.
6. Add a page here saying what is tuned and what you tried.

To publish a run of it, see [adding results](../docs/adding-results.md). To send it as a pull request, see [CONTRIBUTING.md](../CONTRIBUTING.md).

Rules: prepared statements, 10 Postgres connections, one SQLite connection in WAL mode with `synchronous = normal`, and no caching of answers.

## An experiment

1. Add a line to the tries list in `versions.sh`: the version it changes, a name, then build arguments or environment variables.
2. Run `./tries.sh --only <version>.<name>`.
3. Put the result in that stack's page, including when it did nothing.

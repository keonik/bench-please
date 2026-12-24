---
type: playbook
summary: "Add a language, library or tuning experiment, and prove it gives the same answers."
status: active
date: 2026-12-16
---

# Add a version or an experiment

Written 2026-12-16 at `keonik/bench-please@5966aba`.

## A version

1. Write the service. The behaviour is in [`spec/`](../spec/spec.md), schema included. An agent can do this from `spec/` and a
   [`plugins/<target>/SKILL.md`](../plugins) ([how that was tried](subsystem-plugins.md)).
2. Add a Dockerfile in `docker/` that puts everything it needs at `/service`.
3. Add a line to `versions.sh`.
4. Run `./bench.sh --only <name> --rounds 1 --seconds 2` to build and start it.
5. Run `./parity.sh bp:<name>`, the conformance suite. Every check has to pass: same status, type and body, byte for byte.
6. Add a page here saying what is tuned and what you tried.

Rules: prepared statements, 10 Postgres connections, one SQLite connection in WAL mode with `synchronous = normal`, and no caching of answers.

## An experiment

1. Add a line to the tries list in `versions.sh`: the version it changes, a name, then build arguments or environment variables.
2. Run `./tries.sh --only <version>.<name>`.
3. Put the result in that stack's page, including when it did nothing.

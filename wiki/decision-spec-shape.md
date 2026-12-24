---
type: decision
summary: "One spec, per-language plugins: the spec is plain TypeScript plus one prose page, and a conformance suite proves a build."
status: active
date: 2026-12-24
---

# One spec, per-language plugins

**Decision (2026-12-24, approved by the owner):** the product is the spec format, a conformance suite, the benchmark harness and one skill per
target language. An agent reads [`spec/`](../spec/spec.md) and a target's [`plugins/<target>/SKILL.md`](../plugins) and writes an idiomatic
build. When a language improves, its skill changes. There is no code generator and no new language.

The authoring layer is TypeScript because the owner's main concern is that people and agents can read it, and TypeScript is easy to move to from
other languages.

## The shape

- `spec/types.ts`: the data model, and one `Routes` type keyed by `"METHOD /path"` with each route's parameters, request and every response,
  down to the error message.
- `spec/handlers.ts`: one short function per route, keyed the same way and checked against `Routes`. A handler takes a `Db`, the path
  parameters and the body text, and returns `{ status, body }`. No server, no framework.
- `spec/db.ts`: the six queries the database is asked, as SQL.
- `spec/spec.md`: what types can't say: status and error rules, validation order, encoding, limits, database behaviour, the build contract.
- `spec/reference/` and `spec/Dockerfile`: the reference build on Bun. `conformance/expected.txt` is recorded from it
  (`./parity.sh --record`).
- `conformance/` and `parity.sh` sit **outside** `spec/`. In [the trials](subsystem-plugins.md) an agent got `spec/` and its skill only, so a pass shows those two
  were enough.

## Rejected

| Shape | Why not |
|---|---|
| OpenAPI, TypeSpec or JSON Schema | Another language to read, and they describe shapes, not what a route does. The behaviour would still be prose |
| Schema-library validators (Zod and the like) in the handlers | The library's coercions and error rules become part of the spec without being written down, and every target has to imitate them |
| Prose only | Every ambiguity is settled by the suite, so the suite becomes the real spec |
| `ts/api.ts` as the spec, imported by the TypeScript builds | The spec would bend to what scriptc, tsn and Perry can compile, and change whenever a benchmark is tuned |
| Handlers returning ready-made JSON strings, as `ts/api.ts` does | The response types disappear, which is the main thing a reader and a type checker want |
| A route-definition DSL or middleware | A reader has to learn the framework before the behaviour |

The cost: `spec/handlers.ts` and `ts/api.ts` say the same thing twice. `parity.sh` runs both, so they can't drift unnoticed.

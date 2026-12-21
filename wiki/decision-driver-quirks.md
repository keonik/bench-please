---
type: decision
summary: "Library quirks the stacks work around: uWebSockets.js freed responses, Java token types, pg pipelining."
status: active
date: 2026-12-19
---

# Library quirks the stacks work around

Recorded 2026-12-19 from comments deleted at `keonik/bench-please@c1118bf`. Each one looks removable from the code alone.

- **uWebSockets.js** (`ts/node-uws.ts`, `answer`): the library frees the response object when the client leaves, so every async answer has to
  check that the response is still alive before writing.
- **Java review parsing** (`java/.../Api.java`, `parse`): the function reads token types itself and returns null for anything that is not a
  valid review, because the JSON library also accepts the string `"3"` as a number. The other stacks reject it, so parsing with the library's
  own number reader would break parity.
- **`pg` pipelining** (`ts/store-pg.ts`, `connect`): `pg.Pool` lends a connection to one query at a time. Pipelining needs the clients shared, so
  with pipelining on the code takes the clients in turn instead of using the pool. `PIPELINE=0` uses the pool.

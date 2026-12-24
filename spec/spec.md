# Bookshop API

One small HTTP service over a bookshop database. This folder is the whole specification:

| File | Says |
|---|---|
| `types.ts` | The data model, and every route's parameters, request and responses. Field order in a type is the field order on the wire |
| `handlers.ts` | What each route does, in order |
| `db.ts` | What the service asks the database, as SQL, and the SQLite settings |
| `spec.md` | What the types can't say |
| `schema/` | The tables and their rows, for Postgres and SQLite |
| `reference/`, `Dockerfile` | The reference build, on Bun |

Where this page and `handlers.ts` disagree, that is a bug in the spec: report it.

A build reproduces the **behaviour** of the TypeScript, not its structure. Write what is idiomatic in your language.

## Routing

- The routes are the keys of `Routes` in `types.ts`. `:name` matches exactly one non-empty path segment.
- The query string is ignored. Paths are case-sensitive.
- Anything else, whether an unknown path or a known path with another method, is `404 {"error":"Not found"}`. Never 405.

## Responses

- Every response, errors included, has `Content-Type: application/json`, exactly, with no `charset`.
- The body is compact JSON: no spaces or newlines, keys in the order the type lists them, exactly those keys.
- Non-ASCII text is written as raw UTF-8. `<`, `>`, `&` and `/` are not escaped. `"`, `\` and control characters are escaped as
  `JSON.stringify` does it: `\n`, `\t`, `\r`, `\b`, `\f`, otherwise `\u00xx`. U+2028 and U+2029 may be raw or escaped.
- Booleans are JSON booleans, including on SQLite, where the column is an integer.
- A database failure is `500 {"error":"Internal error"}`. The service stays up and answers the next request. Log the cause to stderr.

## Validation and order

- A valid ISBN is exactly 13 ASCII digits. Check it first: a bad ISBN is a 400 whatever the body says, and the database is not asked.
- A genre code is upper-cased before the lookup. An unknown genre is 404 on `/genre/:code` and `200 {"books":[]}` on `/genre/:code/books`.
- `PUT /reviews/:isbn` then checks the body, then that the book exists, then writes. The request's `Content-Type` is ignored.
- A valid body is a JSON object, and nothing after it but whitespace, with these keys, matched by exact case:
  - `rating`: a JSON number whose value is 1, 2, 3, 4 or 5. `3.0` and `3e0` are valid; `"3"`, `3.5` and `true` are not.
  - `body`: a JSON string of 1 to 500 **UTF-16 code units**. An emoji outside the Basic Multilingual Plane counts 2, `é` counts 1.
  - Other keys are ignored.

## Limits and ordering

- A genre's books are ordered by ISBN ascending, at most 20.
- A request body of up to 4 KB must be accepted.
- Unspecified, so do as your language does: larger bodies, duplicate JSON keys, deeply nested ignored values, a byte order mark, invalid
  UTF-8, `\u0000` or a lone surrogate in a string, `HEAD`, `OPTIONS`, non-standard methods, a trailing slash, `.` and `..` segments,
  percent-encoded characters in the path, requests the HTTP server itself rejects.

## Database

- Run the queries in `db.ts`. `$1` is Postgres's placeholder; write `?1` or `?` for SQLite. Aliasing the selected columns is fine.
- A database that can't be reached is a database failure: answer the 500 within 10 seconds, and reconnect once it is back. The suite does not
  check reconnecting.
- **Prepare each statement once** per connection and reuse it.
- **Never cache rows or responses.** Every request that needs data reads it from the database at that moment.
- `updated_at` is the Unix time in **milliseconds** at the write. A second `PUT` replaces the review.
- Postgres: `DATABASE_URL` (`postgres://user@host:port/database`, no password, no TLS), at most `POOL` connections, default 10. All of them may
  be open from start-up.
- SQLite: the file at `SQLITE_FILE`, default `/data/shop.db`, already created from `schema/sqlite.sql`. **One connection**, after running
  `SQLITE_SETUP`.

## The build

A build is a folder with a `Dockerfile` that takes `--build-arg DB=postgres` (the default) or `DB=sqlite` and uses the folder as its context.

- The final image has the service as one executable at `/service`, runs it as `CMD ["/service"]`, and as `USER 65532`. `debian:trixie-slim`
  is the usual base.
- It listens on `0.0.0.0`, port `PORT` (default 8080).
- `GET /health` answers only once the service can serve database routes. It does not touch the database itself.
- It writes nothing to stdout or stderr per successful request.
- It is **measured on one CPU**: one thread that runs the requests is the usual shape, and more threads only fight over the core.
- If your SQLite library can't use the database as seeded, the image may carry `LABEL bp.sqlite.prepare="<SQL>"`. The harness runs that SQL on
  this build's own copy of the file before it starts. Say why in your report: it is an escape hatch, not a way to change the data.

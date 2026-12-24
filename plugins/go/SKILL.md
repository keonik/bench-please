---
name: spec-to-go
description: Build a service from a TypeScript spec folder in idiomatic Go.
---

# Spec to Go

Read all of the spec folder first: `spec.md`, `types.ts`, `handlers.ts`, `db.ts`, `schema/`. Reproduce what the handlers do, in Go's own shape.

## Libraries

| Need | Use |
|---|---|
| HTTP | `github.com/gofiber/fiber/v3` (3.8). It costs about a quarter less CPU per request than `net/http` here. `net/http` with 1.22 patterns is the choice when the standard library is asked for |
| Postgres | `github.com/jackc/pgx/v5` through `pgxpool`, not `database/sql`. Set `MaxConns` and `MinConns` to `POOL`; pgx prepares and caches statements itself |
| SQLite | `zombiezen.com/go/sqlite` (pure Go, no cgo), one `Conn` behind a `sync.Mutex`, statements prepared at start-up and `Reset` after every use |
| JSON | `encoding/json` |

## Layout

- `go.mod`, `main.go` (routes), an `api` package holding the types, the rules and a `Store` interface, one file per database behind a build tag,
  so each binary carries one driver.
- `Dockerfile`: `golang:1.27.5` to build, `CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o /service`. Commit `go.sum`; `go mod tidy`
  runs in a container if no local Go is wanted.
- Leave the garbage collector at its defaults. The harness sets `GOMAXPROCS=1`.

## Pitfalls

- `encoding/json` matches struct keys **ignoring case**, so `{"Rating":5}` fills `Rating`. Decode the request into
  `map[string]json.RawMessage` and read the exact keys.
- Fiber ignores case and trailing slashes in routes by default. Set `CaseSensitive` and `StrictRouting`.
- Fiber's `Body()` decompresses by `Content-Encoding`; `BodyRaw()` is what was sent.
- `net/http`'s `ServeMux` redirects a path with `//` or `..`. Catch those before the mux.
- `sqlitex.ExecuteScript` wraps a savepoint, so `SQLITE_SETUP` fails in it: run each pragma on its own. zombiezen waits for ever on a
  locked database until `SetBusyTimeout` says otherwise.
- `pgxpool` connects on first use. `Ping` before listening, so `/health` means ready.
- `json.Marshal` escapes `<`, `>` and `&`. Use a `json.Encoder` with `SetEscapeHTML(false)` and trim the trailing newline it adds.
- A missing field decodes as the zero value. Decode into pointer fields to tell absent or `null` from `0` and `""`.
- An `int` field rejects `3.0` and `3e0`. Decode the number as `*float64` and compare with `math.Trunc`.
- `json.Unmarshal` of `null` into a struct succeeds and leaves it empty; the pointer checks above catch it.
- `len(s)` is bytes. Count UTF-16 units with `utf16.RuneLen` over the runes, and only when `len(s)` exceeds the limit.
- A nil slice marshals as `null`. Make empty lists with `make([]T, 0, n)`.
- `json:"..."` tags carry the wire names; struct field order is the wire order.
- `net/http` answers 405 for a known path with another method, and sets its own `Content-Type` for errors. Register a method-less
  handler for each path that writes the spec's 404. Fiber needs one `app.Use` 404 after the routes.
- In Fiber, parameters and the body are only valid during the request. Copy them before keeping them.

## Not supported

Nothing in this spec is beyond Go. `encoding/json` differs from `JSON.stringify` only where `spec.md` allows it.

## Done when

Both `docker build --build-arg DB=postgres` and `DB=sqlite` succeed, and each image, run against a real database seeded from `schema/`, answers
every rule in `spec.md` the way the reference build (`spec/Dockerfile`) does. Run both and diff them.

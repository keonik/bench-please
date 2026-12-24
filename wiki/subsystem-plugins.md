---
type: subsystem
summary: "Plugins: agents built Rust, Go, Bun and Blood from the spec and a skill; all four passed, ran level with the hand-tuned builds, and how they read."
status: active
date: 2026-12-24
---

# Builds made from the spec

As of 2026-12-24. The idea and its shape are in [One spec, per-language plugins](decision-spec-shape.md). Code: [`spec/`](../spec/spec.md),
[`plugins/`](../plugins), [`builds/`](../builds), `conformance/`, `parity.sh`.

## The trial

For each target a fresh agent (Claude Sonnet 5.6) got a scratch folder holding only a copy of `spec/` and that target's `SKILL.md`. It did not
get the conformance suite or the existing implementations; its transcript was checked afterwards for reads outside the folder. It could build,
run and diff against the reference build, which is part of `spec/`. `builds/<target>/` is what it wrote, unchanged.

| Target | Conformance, first hand-in | Fix rounds | Its own build or test failures on the way | Time | Tokens |
|---|---|---|---|---|---|
| Bun | pass | 0 | 1: a stopped database gave a closed connection, not a 500 | 3.5 min | 62k |
| Rust | pass | 0 | 2: a missing `Cargo.lock`; `/genre//books` answered 200 | 4 min | 67k |
| Go | pass | 0 | 2: SQLite set-up crashed at start; a byte order mark was rejected | 4.5 min | 82k |
| Blood | pass | 0 | about 6 on the manifest, 4 rounds of `check`, 1 link, 2 behaviour | 51 min | 266k |

"Pass" is the suite as it was at hand-in (83 checks on Postgres, 82 on SQLite) and as it is now (88 and 87). Read it with these limits:

- **One attempt per target,** all with one model. It shows the pair of spec and skill can work, not how often it does.
- **The skills were written by an agent that had read the hand-tuned versions.** That is how the product is meant to work, a skill collects what
  is known about a language, but the test measures the spec plus that collected knowledge.
- **The spec and skills were then improved from the four reports and not tried again** with another fresh agent.
- **Bun is close to free:** the reference build is Bun, and the skill says to reuse the spec's `.ts` files.

## What was unclear, and what changed

| Found by | Problem | Change |
|---|---|---|
| Bun | The reference dropped the connection, with no 500, when the database was stopped, and answered `/health` before connecting | Reference fixed; `spec.md` sets a 10 s limit; Bun skill |
| Bun | The skill said to alias columns, `spec.md` to use `db.ts`'s SQL | `spec.md` allows aliases |
| Rust | axum matches an empty path segment; `tokio-postgres` never reconnects; extractor errors are plain text | Rust skill; suite case; `spec.md` asks for reconnecting |
| Go | `encoding/json` matches keys ignoring case; Fiber ignores case and trailing slashes; SQLite and pool start-up traps | Go skill; `spec.md` says paths and keys are case-sensitive; suite cases |
| Go, Blood | The reference answers a non-standard method with 501, against "never anything but 404" | `spec.md` leaves them unspecified |
| Blood | Workers can't share `sql.Db`; 64 requests in flight by default; loopback and TLS defaults; manifest grants | Blood skill |
| Blood | It opened SQLite with `trusted: true`, which skips checks and makes writes cheaper | Blood skill now says to leave checks on; the build is unchanged |
| All | Byte order mark, invalid UTF-8, deep nesting, `.` and `..` were not mentioned | Listed as unspecified |

**The suite found bugs the old parity check missed, in the hand-tuned builds.** Fixed on 2026-12-24:

| Build | It answered |
|---|---|
| Go `net/http` | a redirect for `//` in a path; 200 for `{"Rating":5,...}` |
| Go Fiber | 200 for `/Health` and `/BOOKS/...`; 200 for `{"Rating":5,...}` |
| Rust axum | 200 for `/genre//books` |
| The shared TypeScript `node:http` router (Node, tsn, scriptc, Perry, and the Bun rows on it) and the `Deno.serve` one | 400 for a query string; 200 for `/genre//books` |
| C# | 200 for `/Health` and `/BOOKS/...` |
| Java, both builds | 200 for `/genre//books`; 200 for a review body with text after the JSON object |

Of the hand-tuned versions, only Blood and the `Bun.serve` rows passed unchanged (Node on uWebSockets.js did too). The server results of
18 December were measured before these fixes, which touch routing and the review write. Neither the hand-tuned Rust build
nor the spec's suite covers reconnecting after a database restart: `rust/` still doesn't.

## Laptop benchmarks

A local smoke test, not a benchmark: one Apple M4 Max, with the service, the database and the load generator in one 8-CPU Docker VM that also ran
other services. Median of 10 turns of 3 s; CPU per request in µs, lower is better; 5-minute load average 3.3 to 4.7 during the measured rounds
(run at midday, not in the overnight quiet window). Treat gaps under 10% as ties. Hand-tuned Go and Rust include the fixes above.

| Postgres | book | list of 20 | write | book req/s | memory after load |
|---|---|---|---|---|---|
| Rust, hand-tuned | 6.4 | 14.7 | 22.9 | 155,590 | 11.2 MB |
| Rust, agent-built | 6.5 | 15.0 | 23.2 | 153,949 | 11.1 MB |
| Bun, hand-tuned | 9.8 | 17.0 | 27.6 | 101,634 | 40.1 MB |
| Bun, agent-built | 9.8 | 16.8 | 27.7 | 101,894 | 38.1 MB |
| Go Fiber, hand-tuned | 13.0 | 28.9 | 30.7 | 76,960 | 20.8 MB |
| Go Fiber, agent-built | 12.7 | 28.7 | 31.1 | 78,570 | 20.4 MB |
| Blood, hand-tuned | 19.5 | 21.4 | 35.4 | 51,251 | 8.8 MB |
| Blood, agent-built | 19.7 | 21.5 | 36.1 | 50,741 | 8.4 MB |

| SQLite | book | list of 20 | write | book req/s | memory after load |
|---|---|---|---|---|---|
| Rust, hand-tuned | 4.8 | 16.4 | 12.3 | 205,857 | 11.8 MB |
| Rust, agent-built | 4.8 | 15.4 | 12.4 | 209,803 | 12.0 MB |
| Bun, hand-tuned | 5.4 | 20.5 | 15.0 | 184,144 | 37.5 MB |
| Bun, agent-built | 5.7 | 21.4 | 14.8 | 176,565 | 28.9 MB |
| Go Fiber + zombiezen, hand-tuned | 7.0 | 26.1 | 17.1 | 142,704 | 21.3 MB |
| Go Fiber + zombiezen, agent-built | 7.3 | 26.0 | 18.7 | 136,582 | 21.4 MB |
| Blood, hand-tuned | 7.2 | 24.5 | 25.6 | 138,190 | 25.3 MB |
| Blood, agent-built (`trusted: true`) | 7.3 | 24.3 | 22.9 | 135,791 | 24.7 MB |

Data: [Postgres](../results/2026-12-24-1135-postgres-arm64.tsv), [SQLite](../results/2026-12-24-1219-sqlite-arm64.tsv).

The agent builds are level with the hand-tuned ones. The two gaps near 10% are SQLite writes: agent Go 9% dearer (the ranges overlap), and agent
Blood 11% cheaper, which is what `trusted: true` alone did in [the Blood experiments](subsystem-blood.md) (-14%).

## Reading the book lookup

One route, `GET /books/:isbn` on Postgres, as each version writes it. The lines are copied from `spec/` and `builds/`; blank lines are not
counted, and neither are shared helpers (building a reply, checking an ISBN).

| | Lines for this route | All hand-written code in the build | Reading it, if you know TS or Go |
|---|---|---|---|
| TypeScript spec | 21 | 146 (types, handlers, queries) | Top to bottom: what can come back, then what happens. Nothing to know but the language |
| Bun | 24 | 93, plus the 146 copied from the spec | The spec again, with a two-line query. The `read<...>` wrapper is the one piece that needs a second look |
| Go | 45 | 571 | The longest way round: route, service, store, scan, not-found helper. Every step is plain, and you hold five names to follow it |
| Rust | 47 | 539 | The route hides in a macro, rows are lent to a closure (`FnOnce(Book<'_>)`) to avoid copies, and `?`, `Ok(Some(..))` and lifetimes are on most lines. Hardest to follow from Go |
| Blood | 26 | 355 | Short and reads much like Rust without lifetimes. `needs`, `fails`, `match move` and `@derive` are new, and routing is a numeric id matched elsewhere in the file |

These are the agents' builds, whose taste is part of what is measured. The hand-tuned versions are shorter overall: Rust 391 lines, Go 404, Blood 272.

### TypeScript spec

```ts
"GET /books/:isbn": {
    params: { isbn: string };
    response: Ok<Book> | BadIsbn | Fail<404, "Book not found">;
};

export type Book = {
    isbn: string;
    title: string;
    author: string;
    genre: string;
    pages: number;
    priceCents: number;
    published: string;
    inStock: boolean;
};

const BOOK_COLUMNS = "isbn, title, author, genre_code, pages, price_cents, published, in_stock";

book: `select ${BOOK_COLUMNS} from books where isbn = $1`,

"GET /books/:isbn": async (db, { isbn }) => {
    if (!isIsbn(isbn)) return fail(400, "Invalid ISBN");
    const book = await db.book(isbn);
    return book ? ok(book) : fail(404, "Book not found");
},
```

### Rust

```rust
route!(book, api::book);

.route("/books/{isbn}", get(book))

#[derive(Serialize)]
pub struct Book<'a> {
    pub isbn: &'a str,
    pub title: &'a str,
    pub author: &'a str,
    pub genre: &'a str,
    pub pages: i64,
    #[serde(rename = "priceCents")]
    pub price_cents: i64,
    pub published: &'a str,
    #[serde(rename = "inStock")]
    pub in_stock: bool,
}

pub async fn book(db: &Db, isbn: &str) -> Result<Reply, Error> {
    if !is_isbn(isbn) {
        return Ok(Failure::InvalidIsbn.reply());
    }
    let found = db.book(isbn, |book| ok(&book)).await?;
    Ok(found.unwrap_or_else(|| Failure::BookNotFound.reply()))
}

macro_rules! book_columns {
    () => {
        "isbn, title, author, genre_code, pages, price_cents, published, in_stock"
    };
}

const BOOK: &str = concat!("select ", book_columns!(), " from books where isbn = $1");

fn book_from(row: &Row) -> Result<Book<'_>, Error> {
    Ok(Book {
        isbn: row.try_get(0)?,
        title: row.try_get(1)?,
        author: row.try_get(2)?,
        genre: row.try_get(3)?,
        pages: row.try_get::<_, i32>(4)?.into(),
        price_cents: row.try_get::<_, i32>(5)?.into(),
        published: row.try_get(6)?,
        in_stock: row.try_get(7)?,
    })
}

pub async fn book<T>(&self, isbn: &str, found: impl FnOnce(Book<'_>) -> T) -> Result<Option<T>, Error> {
    let connection = self.connection().await?;
    let Some(row) = connection.client.query_opt(&connection.book, &[&isbn]).await? else {
        return Ok(None);
    };
    Ok(Some(found(book_from(&row)?)))
}
```

### Go

```go
app.Get("/books/:isbn", func(c fiber.Ctx) error {
    return respond(c)(service.Book(c.Context(), c.Params("isbn")))
})

type Book struct {
    ISBN       string `json:"isbn"`
    Title      string `json:"title"`
    Author     string `json:"author"`
    Genre      string `json:"genre"`
    Pages      int64  `json:"pages"`
    PriceCents int64  `json:"priceCents"`
    Published  string `json:"published"`
    InStock    bool   `json:"inStock"`
}

const bookColumns = "isbn, title, author, genre_code, pages, price_cents, published, in_stock"

BookSQL         = "select " + bookColumns + " from books where isbn = $1"

func (s Service) Book(ctx context.Context, isbn string) (Reply, error) {
    if !isISBN(isbn) {
        return invalidISBN, nil
    }
    book, err := s.Store.Book(ctx, isbn)
    if err != nil {
        return Reply{}, err
    }
    if book == nil {
        return bookNotFound, nil
    }
    return ok(book), nil
}

func (p postgres) Book(ctx context.Context, isbn string) (*api.Book, error) {
    var b api.Book
    err := scanBook(p.pool.QueryRow(ctx, api.BookSQL, isbn), &b)
    return found(&b, err)
}

func scanBook(row pgx.Row, b *api.Book) error {
    return row.Scan(&b.ISBN, &b.Title, &b.Author, &b.Genre, &b.Pages, &b.PriceCents, &b.Published, &b.InStock)
}

func found[T any](value *T, err error) (*T, error) {
    if errors.Is(err, pgx.ErrNoRows) {
        return nil, nil
    }
    if err != nil {
        return nil, err
    }
    return value, nil
}
```

### Bun

```ts
"/books/:isbn": { GET: read<"GET /books/:isbn">(handlers["GET /books/:isbn"]) },

const read =
    <Route extends keyof Routes>(handler: Handler<Route>) =>
    async (req: { params: Routes[Route]["params"] }) =>
        reply(await handler(db, req.params, ""));

book: async (isbn) => {
    const [row] = await sql<Book[]>`select isbn, title, author, genre_code as "genre", pages, price_cents as "priceCents", published, in_stock as "inStock" from books where isbn = ${isbn}`;
    return row ?? null;
},

export type Book = {
    isbn: string;
    title: string;
    author: string;
    genre: string;
    pages: number;
    priceCents: number;
    published: string;
    inStock: boolean;
};

"GET /books/:isbn": async (db, { isbn }) => {
    if (!isIsbn(isbn)) return fail(400, "Invalid ISBN");
    const book = await db.book(isbn);
    return book ? ok(book) : fail(404, "Book not found");
},
```

### Blood

```blood
b.add_with_plan(http.Method.Get, "/books/{isbn}", BOOK, database)?

if !is_isbn(target.param) { return refuse(400u16, "Invalid ISBN") }
if id == BOOK { return show_book(target.param)? }

@derive(sql.Row, std.Json)
pub struct Book {
    pub isbn: str,
    pub title: str,
    pub author: str,
    @sql.Row(column: "genre_code")
    pub genre: str,
    pub pages: i64,
    @sql.Row(column: "price_cents")
    pub priceCents: i64,
    pub published: str,
    @sql.Row(column: "in_stock")
    pub inStock: bool,
}

fn find_book(isbn: str) -> Option<Book> needs { sql.Db } fails { sql.Error } {
    sql"select isbn, title, author, genre_code, pages, price_cents, published, in_stock from books where isbn = ${isbn}".query_opt<Book>()?
}

fn show_book(isbn: str) -> http.Response needs { sql.Db } fails { sql.Error } {
    match move find_book(isbn)? {
        .Some(book) => reply(200u16, book),
        .None => refuse(404u16, "Book not found"),
    }
}
```

## Which was easiest and hardest to get right

- **Easiest: Bun.** The spec's handlers run as they are. Its one real problem, outage behaviour, was also in the reference.
- **Hardest: Blood,** by a wide margin: 12 times the time and about 4 times the tokens. The service logic was easy; the time went into library
  source for package permissions, which values cross threads and server defaults. Exact HTTP behaviour can't be fully matched with `pkg/http`.
- **Rust and Go** sat together and were quick. Their work was at the edges, where a library's defaults differ from JavaScript's. Go had more of
  those (key case, routing, unknown methods, byte order mark), and none of them shows in a build or a normal request.

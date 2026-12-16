use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tokio_postgres::{Client, Error, NoTls, Row, Statement};

const GENRE: &str = "select code, name, section from genres where code = $1";
const BOOK: &str = "select isbn, title, author, genre_code, pages, price_cents, published, in_stock from books where isbn = $1";
const BOOKS_IN: &str = "select isbn, title, author, genre_code, pages, price_cents, published, in_stock from books where genre_code = $1 order by isbn limit 20";
const REVIEW: &str = "select isbn, rating, body from reviews where isbn = $1";
const SAVE: &str = "insert into reviews (isbn, rating, body, updated_at) values ($1, $2, $3, $4) on conflict (isbn) do update set rating = excluded.rating, body = excluded.body, updated_at = excluded.updated_at";
const REMOVE: &str = "delete from reviews where isbn = $1";

#[derive(Serialize)]
struct Genre<'a> {
    code: &'a str,
    name: &'a str,
    section: &'a str,
    shelf: String,
}

#[derive(Serialize)]
struct Book<'a> {
    isbn: &'a str,
    title: &'a str,
    author: &'a str,
    genre: &'a str,
    pages: i32,
    #[serde(rename = "priceCents")]
    price_cents: i32,
    published: &'a str,
    #[serde(rename = "inStock")]
    in_stock: bool,
}

impl<'a> From<&'a Row> for Book<'a> {
    fn from(r: &'a Row) -> Self {
        Book {
            isbn: r.get(0),
            title: r.get(1),
            author: r.get(2),
            genre: r.get(3),
            pages: r.get(4),
            price_cents: r.get(5),
            published: r.get(6),
            in_stock: r.get(7),
        }
    }
}

#[derive(Serialize)]
struct Books<'a> {
    books: Vec<Book<'a>>,
}

#[derive(Serialize)]
struct Review<'a> {
    isbn: &'a str,
    rating: i32,
    body: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    saved: Option<bool>,
}

#[derive(Serialize)]
struct Removed<'a> {
    isbn: &'a str,
    removed: bool,
}

#[derive(Deserialize)]
struct Input {
    rating: f64,
    body: String,
}

pub struct Reply {
    pub status: u16,
    pub json: Vec<u8>,
}

fn fail(status: u16, error: &str) -> Reply {
    Reply {
        status,
        json: format!("{{\"error\":\"{error}\"}}").into_bytes(),
    }
}

fn ok<T: Serialize>(value: &T) -> Reply {
    match serde_json::to_vec(value) {
        Ok(json) => Reply { status: 200, json },
        Err(e) => {
            eprintln!("{e}");
            fail(500, "Internal error")
        }
    }
}

fn fault(e: Error) -> Reply {
    eprintln!("{e}");
    fail(500, "Internal error")
}

pub fn health() -> Reply {
    Reply {
        status: 200,
        json: b"{\"ok\":true}".to_vec(),
    }
}

pub fn not_found() -> Reply {
    fail(404, "Not found")
}

struct Conn {
    client: Client,
    genre: Statement,
    book: Statement,
    books_in: Statement,
    review: Statement,
    save: Statement,
    remove: Statement,
}

pub struct Api {
    conns: Vec<Conn>,
    next: AtomicUsize,
}

fn valid_isbn(s: &str) -> bool {
    s.len() == 13 && s.bytes().all(|b| b.is_ascii_digit())
}

pub fn port() -> u16 {
    std::env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8080)
}

impl Api {
    pub async fn open() -> Result<Api, Error> {
        let url = std::env::var("DATABASE_URL").unwrap_or_default();
        let size: usize = std::env::var("POOL").ok().and_then(|p| p.parse().ok()).unwrap_or(10);
        let mut conns = Vec::with_capacity(size);
        for _ in 0..size {
            let (client, connection) = tokio_postgres::connect(&url, NoTls).await?;
            tokio::spawn(async move {
                if let Err(e) = connection.await {
                    eprintln!("{e}");
                }
            });
            conns.push(Conn {
                genre: client.prepare(GENRE).await?,
                book: client.prepare(BOOK).await?,
                books_in: client.prepare(BOOKS_IN).await?,
                review: client.prepare(REVIEW).await?,
                save: client.prepare(SAVE).await?,
                remove: client.prepare(REMOVE).await?,
                client,
            });
        }
        Ok(Api { conns, next: AtomicUsize::new(0) })
    }

    fn conn(&self) -> &Conn {
        let i = self.next.fetch_add(1, Ordering::Relaxed);
        &self.conns[i % self.conns.len()]
    }

    pub async fn genre(&self, code: &str) -> Reply {
        let c = self.conn();
        match c.client.query_opt(&c.genre, &[&code.to_uppercase()]).await {
            Ok(Some(r)) => {
                let (code, name, section): (&str, &str, &str) = (r.get(0), r.get(1), r.get(2));
                let floor = match section {
                    "fiction" => 1,
                    "nonfiction" => 2,
                    _ => 3,
                };
                ok(&Genre {
                    code,
                    name,
                    section,
                    shelf: format!("{floor}-{code}"),
                })
            }
            Ok(None) => fail(404, "Genre not found"),
            Err(e) => fault(e),
        }
    }

    pub async fn books_in(&self, code: &str) -> Reply {
        let c = self.conn();
        match c.client.query(&c.books_in, &[&code.to_uppercase()]).await {
            Ok(rows) => ok(&Books {
                books: rows.iter().map(Book::from).collect(),
            }),
            Err(e) => fault(e),
        }
    }

    pub async fn book(&self, isbn: &str) -> Reply {
        if !valid_isbn(isbn) {
            return fail(400, "Invalid ISBN");
        }
        let c = self.conn();
        match c.client.query_opt(&c.book, &[&isbn]).await {
            Ok(Some(r)) => ok(&Book::from(&r)),
            Ok(None) => fail(404, "Book not found"),
            Err(e) => fault(e),
        }
    }

    pub async fn review(&self, isbn: &str) -> Reply {
        if !valid_isbn(isbn) {
            return fail(400, "Invalid ISBN");
        }
        let c = self.conn();
        match c.client.query_opt(&c.review, &[&isbn]).await {
            Ok(Some(r)) => ok(&Review {
                isbn: r.get(0),
                rating: r.get(1),
                body: r.get(2),
                saved: None,
            }),
            Ok(None) => fail(404, "Review not found"),
            Err(e) => fault(e),
        }
    }

    pub async fn save_review(&self, isbn: &str, raw: &[u8]) -> Reply {
        if !valid_isbn(isbn) {
            return fail(400, "Invalid ISBN");
        }
        let input = match serde_json::from_slice::<serde_json::Value>(raw) {
            Ok(v) if v.is_object() => serde_json::from_value::<Input>(v),
            _ => return fail(400, "Invalid review"),
        };
        let Ok(Input { rating, body }) = input else { return fail(400, "Invalid review") };
        let units = body.encode_utf16().count();
        if rating.fract() != 0.0 || !(1.0..=5.0).contains(&rating) || !(1..=500).contains(&units) {
            return fail(400, "Invalid review");
        }
        let rating = rating as i32;
        let c = self.conn();
        match c.client.query_opt(&c.book, &[&isbn]).await {
            Ok(Some(_)) => {}
            Ok(None) => return fail(404, "Book not found"),
            Err(e) => return fault(e),
        }
        let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
        match c.client.execute(&c.save, &[&isbn, &rating, &body, &now]).await {
            Ok(_) => ok(&Review {
                isbn,
                rating,
                body: &body,
                saved: Some(true),
            }),
            Err(e) => fault(e),
        }
    }

    pub async fn remove_review(&self, isbn: &str) -> Reply {
        if !valid_isbn(isbn) {
            return fail(400, "Invalid ISBN");
        }
        let c = self.conn();
        match c.client.execute(&c.remove, &[&isbn]).await {
            Ok(0) => fail(404, "Review not found"),
            Ok(_) => ok(&Removed { isbn, removed: true }),
            Err(e) => fault(e),
        }
    }
}

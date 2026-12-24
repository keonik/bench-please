use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::time::{SystemTime, UNIX_EPOCH};

#[cfg_attr(feature = "sqlite", path = "sqlite.rs")]
#[cfg_attr(not(feature = "sqlite"), path = "postgres.rs")]
mod db;
pub use db::Error;

#[derive(Serialize)]
struct Genre<'a> {
    code: &'a str,
    name: &'a str,
    section: &'a str,
    shelf: String,
}

#[derive(Serialize)]
struct Book<'a> {
    pub isbn: Cow<'a, str>,
    pub title: Cow<'a, str>,
    pub author: Cow<'a, str>,
    pub genre: Cow<'a, str>,
    pub pages: i32,
    #[serde(rename = "priceCents")]
    pub price_cents: i32,
    pub published: Cow<'a, str>,
    #[serde(rename = "inStock")]
    pub in_stock: bool,
}

#[derive(Serialize)]
struct Books<'a> {
    books: &'a [Book<'a>],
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

pub struct Api(db::Db);

fn valid_isbn(s: &str) -> bool {
    s.len() == 13 && s.bytes().all(|b| b.is_ascii_digit())
}

pub fn port() -> u16 {
    std::env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8080)
}

impl Api {
    pub async fn open() -> Result<Api, Error> {
        db::Db::open().await.map(Api)
    }

    pub async fn genre(&self, code: &str) -> Reply {
        let reply = |row: Option<(&str, &str, &str)>| match row {
            Some((code, name, section)) => {
                let floor = match section {
                    "fiction" => 1,
                    "nonfiction" => 2,
                    _ => 3,
                };
                let shelf = format!("{floor}-{code}");
                ok(&Genre { code, name, section, shelf })
            }
            None => fail(404, "Genre not found"),
        };
        self.0.genre(&code.to_uppercase(), reply).await.unwrap_or_else(fault)
    }

    pub async fn books_in(&self, code: &str) -> Reply {
        if code.is_empty() {
            return not_found();
        }
        self.0.books_in(&code.to_uppercase(), |books| ok(&Books { books })).await.unwrap_or_else(fault)
    }

    pub async fn book(&self, isbn: &str) -> Reply {
        if !valid_isbn(isbn) {
            return fail(400, "Invalid ISBN");
        }
        let reply = |book: Option<Book>| book.map_or_else(|| fail(404, "Book not found"), |b| ok(&b));
        self.0.book(isbn, reply).await.unwrap_or_else(fault)
    }

    pub async fn review(&self, isbn: &str) -> Reply {
        if !valid_isbn(isbn) {
            return fail(400, "Invalid ISBN");
        }
        let reply = |row: Option<(i32, &str)>| match row {
            Some((rating, body)) => ok(&Review { isbn, rating, body, saved: None }),
            None => fail(404, "Review not found"),
        };
        self.0.review(isbn, reply).await.unwrap_or_else(fault)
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
        match self.0.book(isbn, |b| b.is_some()).await {
            Ok(true) => {}
            Ok(false) => return fail(404, "Book not found"),
            Err(e) => return fault(e),
        }
        let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
        match self.0.save_review(isbn, rating, &body, now).await {
            Ok(()) => ok(&Review {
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
        match self.0.remove_review(isbn).await {
            Ok(false) => fail(404, "Review not found"),
            Ok(true) => ok(&Removed { isbn, removed: true }),
            Err(e) => fault(e),
        }
    }
}

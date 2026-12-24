use std::collections::HashMap;
use std::time::{SystemTime, UNIX_EPOCH};

use axum::body::Body;
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::Response;
use serde::Serialize;
use serde_json::value::RawValue;

use crate::db::{Db, Error};

pub type Reply = Response;

#[derive(Serialize)]
pub struct Genre<'a> {
    pub code: &'a str,
    pub name: &'a str,
    pub section: &'a str,
}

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

pub struct Review<'a> {
    pub rating: i64,
    pub body: &'a str,
}

#[derive(Clone, Copy)]
pub enum Failure {
    NotFound,
    GenreNotFound,
    BookNotFound,
    ReviewNotFound,
    InvalidIsbn,
    InvalidReview,
    Internal,
}

impl Failure {
    pub fn reply(self) -> Reply {
        let (status, message) = match self {
            Failure::NotFound => (StatusCode::NOT_FOUND, "Not found"),
            Failure::GenreNotFound => (StatusCode::NOT_FOUND, "Genre not found"),
            Failure::BookNotFound => (StatusCode::NOT_FOUND, "Book not found"),
            Failure::ReviewNotFound => (StatusCode::NOT_FOUND, "Review not found"),
            Failure::InvalidIsbn => (StatusCode::BAD_REQUEST, "Invalid ISBN"),
            Failure::InvalidReview => (StatusCode::BAD_REQUEST, "Invalid review"),
            Failure::Internal => (StatusCode::INTERNAL_SERVER_ERROR, "Internal error"),
        };
        #[derive(Serialize)]
        struct Message {
            error: &'static str,
        }
        respond(status, to_json(&Message { error: message }))
    }
}

pub fn internal_error(cause: Error) -> Reply {
    eprintln!("{cause:?}");
    Failure::Internal.reply()
}

fn respond(status: StatusCode, json: Vec<u8>) -> Reply {
    let mut response = Response::new(Body::from(json));
    *response.status_mut() = status;
    response
        .headers_mut()
        .insert(header::CONTENT_TYPE, HeaderValue::from_static("application/json"));
    response
}

fn write_json(out: &mut Vec<u8>, value: &impl Serialize) {
    if let Err(cause) = serde_json::to_writer(out, value) {
        eprintln!("{cause}");
    }
}

fn to_json(value: &impl Serialize) -> Vec<u8> {
    let mut out = Vec::with_capacity(256);
    write_json(&mut out, value);
    out
}

fn ok(value: &impl Serialize) -> Reply {
    respond(StatusCode::OK, to_json(value))
}

fn is_isbn(text: &str) -> bool {
    text.len() == 13 && text.bytes().all(|byte| byte.is_ascii_digit())
}

fn floor(section: &str) -> Result<u8, Error> {
    match section {
        "fiction" => Ok(1),
        "nonfiction" => Ok(2),
        "arts" => Ok(3),
        other => Err(format!("unknown section {other:?}").into()),
    }
}

struct Input {
    rating: i64,
    body: String,
}

fn parse_review(bytes: &[u8]) -> Option<Input> {
    let text = String::from_utf8_lossy(bytes);
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
    let mut object: HashMap<String, Box<RawValue>> = serde_json::from_str(text).ok()?;
    let rating: f64 = serde_json::from_str(object.remove("rating")?.get()).ok()?;
    if rating.fract() != 0.0 || !(1.0..=5.0).contains(&rating) {
        return None;
    }
    let body: String = serde_json::from_str(object.remove("body")?.get()).ok()?;
    if !(1..=500).contains(&body.encode_utf16().count()) {
        return None;
    }
    Some(Input { rating: rating as i64, body })
}

pub fn health() -> Reply {
    #[derive(Serialize)]
    struct Health {
        ok: bool,
    }
    ok(&Health { ok: true })
}

pub async fn genre(db: &Db, code: &str) -> Result<Reply, Error> {
    #[derive(Serialize)]
    struct Shelved<'a> {
        #[serde(flatten)]
        genre: Genre<'a>,
        shelf: String,
    }
    let found = db
        .genre(&code.to_uppercase(), |genre| {
            let shelf = format!("{}-{}", floor(genre.section)?, genre.code);
            Ok::<_, Error>(ok(&Shelved { genre, shelf }))
        })
        .await?;
    Ok(found.transpose()?.unwrap_or_else(|| Failure::GenreNotFound.reply()))
}

pub async fn genre_books(db: &Db, code: &str) -> Result<Reply, Error> {
    let mut out = Vec::with_capacity(4096);
    out.extend_from_slice(b"{\"books\":[");
    let empty = out.len();
    db.books_in(&code.to_uppercase(), |book| {
        if out.len() > empty {
            out.push(b',');
        }
        write_json(&mut out, &book);
    })
    .await?;
    out.extend_from_slice(b"]}");
    Ok(respond(StatusCode::OK, out))
}

pub async fn book(db: &Db, isbn: &str) -> Result<Reply, Error> {
    if !is_isbn(isbn) {
        return Ok(Failure::InvalidIsbn.reply());
    }
    let found = db.book(isbn, |book| ok(&book)).await?;
    Ok(found.unwrap_or_else(|| Failure::BookNotFound.reply()))
}

pub async fn review(db: &Db, isbn: &str) -> Result<Reply, Error> {
    #[derive(Serialize)]
    struct Found<'a> {
        isbn: &'a str,
        rating: i64,
        body: &'a str,
    }
    if !is_isbn(isbn) {
        return Ok(Failure::InvalidIsbn.reply());
    }
    let found = db
        .review(isbn, |Review { rating, body }| ok(&Found { isbn, rating, body }))
        .await?;
    Ok(found.unwrap_or_else(|| Failure::ReviewNotFound.reply()))
}

pub async fn save_review(db: &Db, isbn: &str, request: Option<&[u8]>) -> Result<Reply, Error> {
    #[derive(Serialize)]
    struct Saved<'a> {
        isbn: &'a str,
        rating: i64,
        body: &'a str,
        saved: bool,
    }
    if !is_isbn(isbn) {
        return Ok(Failure::InvalidIsbn.reply());
    }
    let Some(Input { rating, body }) = request.and_then(parse_review) else {
        return Ok(Failure::InvalidReview.reply());
    };
    if db.book(isbn, |_| ()).await?.is_none() {
        return Ok(Failure::BookNotFound.reply());
    }
    let updated_at = i64::try_from(SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis())?;
    db.save_review(isbn, Review { rating, body: &body }, updated_at).await?;
    Ok(ok(&Saved { isbn, rating, body: &body, saved: true }))
}

pub async fn remove_review(db: &Db, isbn: &str) -> Result<Reply, Error> {
    #[derive(Serialize)]
    struct Removed<'a> {
        isbn: &'a str,
        removed: bool,
    }
    if !is_isbn(isbn) {
        return Ok(Failure::InvalidIsbn.reply());
    }
    if db.remove_review(isbn).await? {
        Ok(ok(&Removed { isbn, removed: true }))
    } else {
        Ok(Failure::ReviewNotFound.reply())
    }
}

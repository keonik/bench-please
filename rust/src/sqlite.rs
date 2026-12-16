use crate::Book;
pub use rusqlite::Error;
use rusqlite::{Connection, OptionalExtension, Row};
use std::sync::{Mutex, MutexGuard};

const GENRE: &str = "select code, name, section from genres where code = ?1";
const BOOK: &str = "select isbn, title, author, genre_code, pages, price_cents, published, in_stock from books where isbn = ?1";
const BOOKS_IN: &str = "select isbn, title, author, genre_code, pages, price_cents, published, in_stock from books where genre_code = ?1 order by isbn limit 20";
const REVIEW: &str = "select isbn, rating, body from reviews where isbn = ?1";
const SAVE: &str = "insert into reviews (isbn, rating, body, updated_at) values (?1, ?2, ?3, ?4) on conflict (isbn) do update set rating = excluded.rating, body = excluded.body, updated_at = excluded.updated_at";
const REMOVE: &str = "delete from reviews where isbn = ?1";

// One connection behind a lock: both servers run on one thread, and rusqlite caches the prepared statements.
pub struct Db(Mutex<Connection>);

fn to_book<'a>(r: &'a Row) -> Result<Book<'a>, Error> {
    let text = |i| -> Result<&'a str, Error> { Ok(r.get_ref(i)?.as_str()?) };
    Ok(Book {
        isbn: text(0)?.into(),
        title: text(1)?.into(),
        author: text(2)?.into(),
        genre: text(3)?.into(),
        pages: r.get(4)?,
        price_cents: r.get(5)?,
        published: text(6)?.into(),
        in_stock: r.get(7)?,
    })
}

fn owned(r: &Row) -> Result<Book<'static>, Error> {
    Ok(Book {
        isbn: r.get::<_, String>(0)?.into(),
        title: r.get::<_, String>(1)?.into(),
        author: r.get::<_, String>(2)?.into(),
        genre: r.get::<_, String>(3)?.into(),
        pages: r.get(4)?,
        price_cents: r.get(5)?,
        published: r.get::<_, String>(6)?.into(),
        in_stock: r.get(7)?,
    })
}

impl Db {
    pub async fn open() -> Result<Db, Error> {
        let conn = Connection::open(std::env::var("SQLITE_FILE").unwrap_or_else(|_| "/data/shop.db".into()))?;
        conn.execute_batch("pragma journal_mode = wal; pragma synchronous = normal; pragma foreign_keys = on;")?;
        Ok(Db(Mutex::new(conn)))
    }

    fn conn(&self) -> MutexGuard<'_, Connection> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub async fn genre<T>(&self, code: &str, then: impl FnOnce(Option<(&str, &str, &str)>) -> T) -> Result<T, Error> {
        let conn = self.conn();
        let mut stmt = conn.prepare_cached(GENRE)?;
        let mut rows = stmt.query([code])?;
        Ok(match rows.next()? {
            Some(r) => then(Some((r.get_ref(0)?.as_str()?, r.get_ref(1)?.as_str()?, r.get_ref(2)?.as_str()?))),
            None => then(None),
        })
    }

    pub async fn book<T>(&self, isbn: &str, then: impl FnOnce(Option<Book>) -> T) -> Result<T, Error> {
        let conn = self.conn();
        let mut stmt = conn.prepare_cached(BOOK)?;
        let mut rows = stmt.query([isbn])?;
        Ok(match rows.next()? {
            Some(r) => then(Some(to_book(r)?)),
            None => then(None),
        })
    }

    pub async fn books_in<T>(&self, code: &str, then: impl FnOnce(&[Book]) -> T) -> Result<T, Error> {
        let conn = self.conn();
        let mut stmt = conn.prepare_cached(BOOKS_IN)?;
        let books = stmt.query_map([code], owned)?.collect::<Result<Vec<_>, _>>()?;
        Ok(then(&books))
    }

    pub async fn review<T>(&self, isbn: &str, then: impl FnOnce(Option<(i32, &str)>) -> T) -> Result<T, Error> {
        let conn = self.conn();
        let mut stmt = conn.prepare_cached(REVIEW)?;
        let row = stmt.query_row([isbn], |r| Ok((r.get(1)?, r.get::<_, String>(2)?))).optional()?;
        Ok(then(row.as_ref().map(|(rating, body)| (*rating, body.as_str()))))
    }

    pub async fn save_review(&self, isbn: &str, rating: i32, body: &str, now: i64) -> Result<(), Error> {
        self.conn().prepare_cached(SAVE)?.execute((isbn, rating, body, now)).map(|_| ())
    }

    pub async fn remove_review(&self, isbn: &str) -> Result<bool, Error> {
        Ok(self.conn().prepare_cached(REMOVE)?.execute([isbn])? > 0)
    }
}

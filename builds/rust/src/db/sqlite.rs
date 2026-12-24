use std::sync::{Mutex, MutexGuard, PoisonError};

use rusqlite::{Connection, OpenFlags, Params, Row, params};

use super::Error;
use crate::api::{Book, Genre, Review};

macro_rules! book_columns {
    () => {
        "isbn, title, author, genre_code, pages, price_cents, published, in_stock"
    };
}

const GENRE: &str = "select code, name, section from genres where code = ?1";
const BOOK: &str = concat!("select ", book_columns!(), " from books where isbn = ?1");
const BOOKS_IN: &str = concat!(
    "select ",
    book_columns!(),
    " from books where genre_code = ?1 order by isbn limit 20"
);
const REVIEW: &str = "select isbn, rating, body, updated_at from reviews where isbn = ?1";
const SAVE_REVIEW: &str = "insert into reviews (isbn, rating, body, updated_at) values (?1, ?2, ?3, ?4) on conflict (isbn) do update set rating = excluded.rating, body = excluded.body, updated_at = excluded.updated_at";
const REMOVE_REVIEW: &str = "delete from reviews where isbn = ?1 returning isbn";
const SETUP: &str = "pragma journal_mode = wal; pragma synchronous = normal; pragma foreign_keys = on;";

pub struct Db {
    connection: Mutex<Connection>,
}

fn text<'a>(row: &'a Row<'_>, column: usize) -> Result<&'a str, Error> {
    Ok(row.get_ref(column)?.as_str()?)
}

fn book_from<'a>(row: &'a Row<'_>) -> Result<Book<'a>, Error> {
    Ok(Book {
        isbn: text(row, 0)?,
        title: text(row, 1)?,
        author: text(row, 2)?,
        genre: text(row, 3)?,
        pages: row.get(4)?,
        price_cents: row.get(5)?,
        published: text(row, 6)?,
        in_stock: row.get::<_, i64>(7)? != 0,
    })
}

impl Db {
    pub async fn open() -> Result<Self, Error> {
        let file = std::env::var("SQLITE_FILE").unwrap_or_else(|_| "/data/shop.db".into());
        let flags = OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX;
        let connection = Connection::open_with_flags(file, flags)?;
        connection.execute_batch(SETUP)?;
        for sql in [GENRE, BOOK, BOOKS_IN, REVIEW, SAVE_REVIEW, REMOVE_REVIEW] {
            connection.prepare_cached(sql)?;
        }
        Ok(Self { connection: Mutex::new(connection) })
    }

    fn connection(&self) -> MutexGuard<'_, Connection> {
        self.connection.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn first<T>(
        &self,
        sql: &str,
        params: impl Params,
        found: impl FnOnce(&Row<'_>) -> Result<T, Error>,
    ) -> Result<Option<T>, Error> {
        let connection = self.connection();
        let mut statement = connection.prepare_cached(sql)?;
        let mut rows = statement.query(params)?;
        rows.next()?.map(found).transpose()
    }

    pub async fn genre<T>(&self, code: &str, found: impl FnOnce(Genre<'_>) -> T) -> Result<Option<T>, Error> {
        self.first(GENRE, [code], |row| {
            Ok(found(Genre {
                code: text(row, 0)?,
                name: text(row, 1)?,
                section: text(row, 2)?,
            }))
        })
    }

    pub async fn book<T>(&self, isbn: &str, found: impl FnOnce(Book<'_>) -> T) -> Result<Option<T>, Error> {
        self.first(BOOK, [isbn], |row| Ok(found(book_from(row)?)))
    }

    pub async fn books_in(&self, genre: &str, mut each: impl FnMut(Book<'_>)) -> Result<(), Error> {
        let connection = self.connection();
        let mut statement = connection.prepare_cached(BOOKS_IN)?;
        let mut rows = statement.query([genre])?;
        while let Some(row) = rows.next()? {
            each(book_from(row)?);
        }
        Ok(())
    }

    pub async fn review<T>(&self, isbn: &str, found: impl FnOnce(Review<'_>) -> T) -> Result<Option<T>, Error> {
        self.first(REVIEW, [isbn], |row| {
            Ok(found(Review { rating: row.get(1)?, body: text(row, 2)? }))
        })
    }

    pub async fn save_review(&self, isbn: &str, review: Review<'_>, updated_at: i64) -> Result<(), Error> {
        self.connection()
            .prepare_cached(SAVE_REVIEW)?
            .execute(params![isbn, review.rating, review.body, updated_at])?;
        Ok(())
    }

    pub async fn remove_review(&self, isbn: &str) -> Result<bool, Error> {
        let connection = self.connection();
        let mut statement = connection.prepare_cached(REMOVE_REVIEW)?;
        let mut rows = statement.query([isbn])?;
        let mut removed = false;
        while rows.next()?.is_some() {
            removed = true;
        }
        Ok(removed)
    }
}

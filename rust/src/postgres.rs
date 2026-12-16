use crate::Book;
use std::sync::atomic::{AtomicUsize, Ordering};
pub use tokio_postgres::Error;
use tokio_postgres::{Client, NoTls, Row, Statement};

const GENRE: &str = "select code, name, section from genres where code = $1";
const BOOK: &str = "select isbn, title, author, genre_code, pages, price_cents, published, in_stock from books where isbn = $1";
const BOOKS_IN: &str = "select isbn, title, author, genre_code, pages, price_cents, published, in_stock from books where genre_code = $1 order by isbn limit 20";
const REVIEW: &str = "select isbn, rating, body from reviews where isbn = $1";
const SAVE: &str = "insert into reviews (isbn, rating, body, updated_at) values ($1, $2, $3, $4) on conflict (isbn) do update set rating = excluded.rating, body = excluded.body, updated_at = excluded.updated_at";
const REMOVE: &str = "delete from reviews where isbn = $1";

struct Conn {
    client: Client,
    genre: Statement,
    book: Statement,
    books_in: Statement,
    review: Statement,
    save: Statement,
    remove: Statement,
}

pub struct Db {
    conns: Vec<Conn>,
    next: AtomicUsize,
}

fn to_book(r: &Row) -> Book<'_> {
    let text = |i| r.get::<_, &str>(i).into();
    Book {
        isbn: text(0),
        title: text(1),
        author: text(2),
        genre: text(3),
        pages: r.get(4),
        price_cents: r.get(5),
        published: text(6),
        in_stock: r.get(7),
    }
}

impl Db {
    pub async fn open() -> Result<Db, Error> {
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
        Ok(Db { conns, next: AtomicUsize::new(0) })
    }

    fn conn(&self) -> &Conn {
        let i = self.next.fetch_add(1, Ordering::Relaxed);
        &self.conns[i % self.conns.len()]
    }

    pub async fn genre<T>(&self, code: &str, then: impl FnOnce(Option<(&str, &str, &str)>) -> T) -> Result<T, Error> {
        let c = self.conn();
        let row = c.client.query_opt(&c.genre, &[&code]).await?;
        Ok(then(row.as_ref().map(|r| (r.get(0), r.get(1), r.get(2)))))
    }

    pub async fn book<T>(&self, isbn: &str, then: impl FnOnce(Option<Book>) -> T) -> Result<T, Error> {
        let c = self.conn();
        let row = c.client.query_opt(&c.book, &[&isbn]).await?;
        Ok(then(row.as_ref().map(to_book)))
    }

    pub async fn books_in<T>(&self, code: &str, then: impl FnOnce(&[Book]) -> T) -> Result<T, Error> {
        let c = self.conn();
        let rows = c.client.query(&c.books_in, &[&code]).await?;
        Ok(then(&rows.iter().map(to_book).collect::<Vec<_>>()))
    }

    pub async fn review<T>(&self, isbn: &str, then: impl FnOnce(Option<(i32, &str)>) -> T) -> Result<T, Error> {
        let c = self.conn();
        let row = c.client.query_opt(&c.review, &[&isbn]).await?;
        Ok(then(row.as_ref().map(|r| (r.get(1), r.get(2)))))
    }

    pub async fn save_review(&self, isbn: &str, rating: i32, body: &str, now: i64) -> Result<(), Error> {
        let c = self.conn();
        c.client.execute(&c.save, &[&isbn, &rating, &body, &now]).await.map(|_| ())
    }

    pub async fn remove_review(&self, isbn: &str) -> Result<bool, Error> {
        let c = self.conn();
        Ok(c.client.execute(&c.remove, &[&isbn]).await? > 0)
    }
}

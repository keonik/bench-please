use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;

use tokio::sync::Mutex;
use tokio_postgres::{Client, Config, NoTls, Row, Statement};

use super::Error;
use crate::api::{Book, Genre, Review};

macro_rules! book_columns {
    () => {
        "isbn, title, author, genre_code, pages, price_cents, published, in_stock"
    };
}

const GENRE: &str = "select code, name, section from genres where code = $1";
const BOOK: &str = concat!("select ", book_columns!(), " from books where isbn = $1");
const BOOKS_IN: &str = concat!(
    "select ",
    book_columns!(),
    " from books where genre_code = $1 order by isbn limit 20"
);
const REVIEW: &str = "select isbn, rating, body, updated_at from reviews where isbn = $1";
const SAVE_REVIEW: &str = "insert into reviews (isbn, rating, body, updated_at) values ($1, $2, $3, $4) on conflict (isbn) do update set rating = excluded.rating, body = excluded.body, updated_at = excluded.updated_at";
const REMOVE_REVIEW: &str = "delete from reviews where isbn = $1 returning isbn";

struct Connection {
    client: Client,
    genre: Statement,
    book: Statement,
    books_in: Statement,
    review: Statement,
    save_review: Statement,
    remove_review: Statement,
}

impl Connection {
    async fn open(config: &Config) -> Result<Arc<Self>, Error> {
        let (client, connection) = config.connect(NoTls).await?;
        tokio::spawn(async move {
            if let Err(cause) = connection.await {
                eprintln!("{cause:?}");
            }
        });
        Ok(Arc::new(Self {
            genre: client.prepare(GENRE).await?,
            book: client.prepare(BOOK).await?,
            books_in: client.prepare(BOOKS_IN).await?,
            review: client.prepare(REVIEW).await?,
            save_review: client.prepare(SAVE_REVIEW).await?,
            remove_review: client.prepare(REMOVE_REVIEW).await?,
            client,
        }))
    }
}

pub struct Db {
    config: Config,
    slots: Vec<Mutex<Arc<Connection>>>,
    turn: AtomicUsize,
}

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

impl Db {
    pub async fn open() -> Result<Self, Error> {
        let mut config: Config = std::env::var("DATABASE_URL")?.parse()?;
        config.connect_timeout(Duration::from_secs(5));
        let pool: usize = match std::env::var("POOL") {
            Ok(pool) => pool.parse()?,
            Err(_) => 10,
        };
        let mut slots = Vec::with_capacity(pool.max(1));
        while slots.len() < pool.max(1) {
            match Connection::open(&config).await {
                Ok(connection) => slots.push(Mutex::new(connection)),
                Err(cause) => {
                    eprintln!("{cause:?}");
                    tokio::time::sleep(Duration::from_millis(200)).await;
                }
            }
        }
        Ok(Self { config, slots, turn: AtomicUsize::new(0) })
    }

    async fn connection(&self) -> Result<Arc<Connection>, Error> {
        let turn = self.turn.fetch_add(1, Ordering::Relaxed);
        let mut slot = self.slots[turn % self.slots.len()].lock().await;
        if slot.client.is_closed() {
            *slot = Connection::open(&self.config).await?;
        }
        Ok(Arc::clone(&slot))
    }

    pub async fn genre<T>(&self, code: &str, found: impl FnOnce(Genre<'_>) -> T) -> Result<Option<T>, Error> {
        let connection = self.connection().await?;
        let Some(row) = connection.client.query_opt(&connection.genre, &[&code]).await? else {
            return Ok(None);
        };
        Ok(Some(found(Genre {
            code: row.try_get(0)?,
            name: row.try_get(1)?,
            section: row.try_get(2)?,
        })))
    }

    pub async fn book<T>(&self, isbn: &str, found: impl FnOnce(Book<'_>) -> T) -> Result<Option<T>, Error> {
        let connection = self.connection().await?;
        let Some(row) = connection.client.query_opt(&connection.book, &[&isbn]).await? else {
            return Ok(None);
        };
        Ok(Some(found(book_from(&row)?)))
    }

    pub async fn books_in(&self, genre: &str, mut each: impl FnMut(Book<'_>)) -> Result<(), Error> {
        let connection = self.connection().await?;
        for row in connection.client.query(&connection.books_in, &[&genre]).await? {
            each(book_from(&row)?);
        }
        Ok(())
    }

    pub async fn review<T>(&self, isbn: &str, found: impl FnOnce(Review<'_>) -> T) -> Result<Option<T>, Error> {
        let connection = self.connection().await?;
        let Some(row) = connection.client.query_opt(&connection.review, &[&isbn]).await? else {
            return Ok(None);
        };
        Ok(Some(found(Review {
            rating: row.try_get::<_, i32>(1)?.into(),
            body: row.try_get(2)?,
        })))
    }

    pub async fn save_review(&self, isbn: &str, review: Review<'_>, updated_at: i64) -> Result<(), Error> {
        let connection = self.connection().await?;
        let rating = i32::try_from(review.rating)?;
        connection
            .client
            .execute(&connection.save_review, &[&isbn, &rating, &review.body, &updated_at])
            .await?;
        Ok(())
    }

    pub async fn remove_review(&self, isbn: &str) -> Result<bool, Error> {
        let connection = self.connection().await?;
        let removed = connection.client.query_opt(&connection.remove_review, &[&isbn]).await?;
        Ok(removed.is_some())
    }
}

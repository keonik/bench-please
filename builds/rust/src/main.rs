mod api;
mod db;

use std::sync::Arc;

use axum::Router;
use axum::body::Bytes;
use axum::extract::rejection::{BytesRejection, PathRejection};
use axum::extract::{Path, State};
use axum::routing::get;

use api::{Failure, Reply};
use db::{Db, Error};

#[global_allocator]
static GLOBAL: mimalloc::MiMalloc = mimalloc::MiMalloc;

type Shared = State<Arc<Db>>;
type Segment = Result<Path<String>, PathRejection>;

fn segment(path: Segment) -> Result<String, Reply> {
    match path {
        Ok(Path(value)) if !value.is_empty() => Ok(value),
        _ => Err(Failure::NotFound.reply()),
    }
}

macro_rules! route {
    ($name:ident, $rule:path) => {
        async fn $name(State(db): Shared, path: Segment) -> Reply {
            match segment(path) {
                Ok(value) => $rule(&db, &value).await.unwrap_or_else(api::internal_error),
                Err(reply) => reply,
            }
        }
    };
}

route!(genre, api::genre);
route!(genre_books, api::genre_books);
route!(book, api::book);
route!(review, api::review);
route!(remove_review, api::remove_review);

async fn save_review(State(db): Shared, path: Segment, body: Result<Bytes, BytesRejection>) -> Reply {
    match segment(path) {
        Ok(isbn) => api::save_review(&db, &isbn, body.ok().as_deref())
            .await
            .unwrap_or_else(api::internal_error),
        Err(reply) => reply,
    }
}

async fn health() -> Reply {
    api::health()
}

async fn not_found() -> Reply {
    Failure::NotFound.reply()
}

#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Error> {
    let port: u16 = match std::env::var("PORT") {
        Ok(port) => port.parse()?,
        Err(_) => 8080,
    };
    let db = Arc::new(Db::open().await?);
    let app = Router::new()
        .route("/health", get(health))
        .route("/genre/{code}", get(genre))
        .route("/genre/{code}/books", get(genre_books))
        .route("/books/{isbn}", get(book))
        .route("/reviews/{isbn}", get(review).put(save_review).delete(remove_review))
        .fallback(not_found)
        .method_not_allowed_fallback(not_found)
        .with_state(db);
    let listener = tokio::net::TcpListener::bind(("0.0.0.0", port)).await?;
    axum::serve(listener, app).await?;
    Ok(())
}

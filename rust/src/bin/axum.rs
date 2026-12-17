use axum::{
    Router,
    body::{Body, Bytes},
    extract::{Path, State},
    http::{HeaderValue, Response, StatusCode, header::CONTENT_TYPE},
    routing::get,
};
use benchplease::{Api, Reply, health, not_found, port};
use std::sync::Arc;

#[cfg(feature = "mimalloc")]
#[global_allocator]
static ALLOC: mimalloc::MiMalloc = mimalloc::MiMalloc;

type Shared = State<Arc<Api>>;

fn send(r: Reply) -> Response<Body> {
    let mut res = Response::new(Body::from(r.json));
    *res.status_mut() = StatusCode::from_u16(r.status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    res.headers_mut().insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    res
}

async fn missing() -> Response<Body> {
    send(not_found())
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let api = Arc::new(Api::open().await.expect("database"));
    let app = Router::new()
        .route("/health", get(|| async { send(health()) }))
        .route("/genre/{code}", get(|State(a): Shared, Path(code): Path<String>| async move { send(a.genre(&code).await) }))
        .route(
            "/genre/{code}/books",
            get(|State(a): Shared, Path(code): Path<String>| async move { send(a.books_in(&code).await) }),
        )
        .route("/books/{isbn}", get(|State(a): Shared, Path(isbn): Path<String>| async move { send(a.book(&isbn).await) }))
        .route(
            "/reviews/{isbn}",
            get(|State(a): Shared, Path(isbn): Path<String>| async move { send(a.review(&isbn).await) })
                .put(|State(a): Shared, Path(isbn): Path<String>, body: Bytes| async move { send(a.save_review(&isbn, &body).await) })
                .delete(|State(a): Shared, Path(isbn): Path<String>| async move { send(a.remove_review(&isbn).await) }),
        )
        .method_not_allowed_fallback(missing)
        .fallback(missing)
        .with_state(api);
    let listener = tokio::net::TcpListener::bind(("0.0.0.0", port())).await.expect("bind");
    axum::serve(listener, app).await.expect("serve");
}

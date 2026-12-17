use benchplease::{Api, Reply, health, not_found, port};
use ntex::util::Bytes;
use ntex::web::{self, App, HttpResponse, types::Path};
use std::sync::OnceLock;

#[cfg(feature = "mimalloc")]
#[global_allocator]
static ALLOC: mimalloc::MiMalloc = mimalloc::MiMalloc;

static API: OnceLock<Api> = OnceLock::new();

fn api() -> &'static Api {
    API.get().expect("the worker opens the database before it serves")
}

fn send(r: Reply) -> HttpResponse {
    let mut res = match r.status {
        200 => HttpResponse::Ok(),
        400 => HttpResponse::BadRequest(),
        404 => HttpResponse::NotFound(),
        _ => HttpResponse::InternalServerError(),
    };
    res.content_type("application/json").body(r.json)
}

async fn healthy() -> HttpResponse {
    send(health())
}
async fn missing() -> HttpResponse {
    send(not_found())
}
async fn genre(code: Path<String>) -> HttpResponse {
    send(api().genre(&code).await)
}
async fn books_in(code: Path<String>) -> HttpResponse {
    send(api().books_in(&code).await)
}
async fn book(isbn: Path<String>) -> HttpResponse {
    send(api().book(&isbn).await)
}
async fn review(isbn: Path<String>) -> HttpResponse {
    send(api().review(&isbn).await)
}
async fn save(isbn: Path<String>, body: Bytes) -> HttpResponse {
    send(api().save_review(&isbn, &body).await)
}
async fn remove(isbn: Path<String>) -> HttpResponse {
    send(api().remove_review(&isbn).await)
}

#[ntex::main]
async fn main() -> std::io::Result<()> {
    web::server(async move |_| {
        if API.set(Api::open().await.expect("database")).is_err() {
            unreachable!("one worker builds one app");
        }
        App::new()
            .service(web::resource("/health").route(web::get().to(healthy)).route(web::to(missing)))
            .service(web::resource("/genre/{code}").route(web::get().to(genre)).route(web::to(missing)))
            .service(web::resource("/genre/{code}/books").route(web::get().to(books_in)).route(web::to(missing)))
            .service(web::resource("/books/{isbn}").route(web::get().to(book)).route(web::to(missing)))
            .service(
                web::resource("/reviews/{isbn}")
                    .route(web::get().to(review))
                    .route(web::put().to(save))
                    .route(web::delete().to(remove))
                    .route(web::to(missing)),
            )
            .default_service(web::to(missing))
    })
    .workers(1)
    .bind(("0.0.0.0", port()), ntex::SharedCfg::default())?
    .run()
    .await
}

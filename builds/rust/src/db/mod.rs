pub type Error = Box<dyn std::error::Error + Send + Sync>;

#[cfg(all(feature = "postgres", feature = "sqlite"))]
compile_error!("enable exactly one of the postgres and sqlite features");

#[cfg(feature = "postgres")]
mod postgres;
#[cfg(feature = "postgres")]
pub use postgres::Db;

#[cfg(feature = "sqlite")]
mod sqlite;
#[cfg(feature = "sqlite")]
pub use sqlite::Db;

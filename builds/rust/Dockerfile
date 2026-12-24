FROM rust:1.100.1-trixie AS build
WORKDIR /src
COPY . ./
ARG DB=postgres
RUN cargo build --release --locked --no-default-features --features "$DB"

FROM debian:trixie-slim
COPY --from=build /src/target/release/bookshop /service
USER 65532
CMD ["/service"]

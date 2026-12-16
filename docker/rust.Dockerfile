FROM rust:1-trixie AS build
WORKDIR /src
COPY rust/ ./
ARG SERVER=axum
ARG DB=postgres
RUN cargo build --release --locked --no-default-features --features $DB --bin $SERVER && cp target/release/$SERVER /service

FROM debian:trixie-slim
COPY --from=build /service /service
USER 65532
CMD ["/service"]

FROM rust:1-trixie AS build
WORKDIR /src
COPY rust/ ./
ARG SERVER=axum
RUN cargo build --release --locked --bin $SERVER && cp target/release/$SERVER /service

FROM debian:trixie-slim
COPY --from=build /service /service
USER 65532
CMD ["/service"]

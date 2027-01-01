FROM rust:1.100.1-trixie AS toolchain
ENV RUSTUP_TOOLCHAIN=1.101.0
RUN rustup toolchain install 1.101.0 --profile minimal

FROM toolchain AS build
WORKDIR /src
COPY rust/ ./
ARG SERVER=axum
ARG DB=postgres
ARG ALLOCATOR=mimalloc
ARG RUSTFLAGS=
RUN cargo build --release --locked --no-default-features --features "$DB $ALLOCATOR" --bin $SERVER && cp target/release/$SERVER /service \
	&& { rustc --version; cargo tree --locked --no-default-features --features "$DB $ALLOCATOR" -e normal --depth 1 --prefix none | tail -n +2; cargo tree --locked --no-default-features --features "$DB $ALLOCATOR" -e normal --prefix none | grep -E "^lib(sqlite3|mimalloc)-sys " | sort -u; } >/versions.txt

FROM build AS count
COPY docker/installed.sh /
RUN sh /installed.sh /usr/local/cargo/registry/src >/install-bytes

FROM scratch AS installed
COPY --from=count /install-bytes /

FROM debian:trixie-slim
COPY --from=build /service /service
COPY --from=build /versions.txt /versions.txt
USER 65532
CMD ["/service"]

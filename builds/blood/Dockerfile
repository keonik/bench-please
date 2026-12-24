ARG DB=postgres
FROM debian:trixie-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git clang lld libc6-dev
RUN case "$(uname -m)" in \
      x86_64) A=x86_64 S=1ed9c1a22f26a5de04901a0cd2ac4e5dc86fc74dc1151231d30cc01f88a1b9c8 ;; \
      aarch64) A=arm64 S=248d179c4d42c238a05ab8508b5de2c9ee32782290532274e8056393e46d1e90 ;; \
      *) exit 1 ;; \
    esac \
    && curl -sSLf -o /tmp/blood.tar.gz "https://github.com/anomalyco/blood/releases/download/v0.0.19/blood-0.0.19-linux-$A.tar.gz" \
    && echo "$S  /tmp/blood.tar.gz" | sha256sum -c \
    && mkdir -p /opt/blood && tar xzf /tmp/blood.tar.gz -C /opt/blood
ENV PATH=/opt/blood:$PATH
WORKDIR /src
COPY package.blood package.lock ./
COPY src src
ARG DB=postgres
RUN blood pkg fetch && blood build shop.$DB.main --lto=full -o /service

FROM debian:trixie-slim AS base
COPY --from=build /service /service
USER 65532
CMD ["/service"]

FROM base AS postgres

FROM base AS sqlite
LABEL bp.sqlite.prepare="drop table sqlite_stat1"

FROM ${DB}

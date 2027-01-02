FROM debian:trixie-slim AS toolchain
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git clang lld libc6-dev && rm -rf /var/lib/apt/lists/*
ARG BLOOD_VERSION=0.0.30
ARG SHA256_X86_64=634709a5df3dcea0b6922ad6d48c426cfe92987f1457c4a13e678ab4915cf1ab
ARG SHA256_ARM64=db755c912a1de54152ba1cb7bebcc0cf7266356416df4f29e650df3bae96a387
RUN if [ "$(uname -m)" = aarch64 ]; then A=arm64 S=$SHA256_ARM64; else A=x86_64 S=$SHA256_X86_64; fi; F="blood-$BLOOD_VERSION-linux-$A.tar.gz" \
	&& curl -fsSLO "https://github.com/anomalyco/blood/releases/download/v$BLOOD_VERSION/$F" \
	&& echo "$S  $F" | sha256sum -c - \
	&& mkdir /opt/blood && tar -xzf "$F" -C /opt/blood && rm "$F"
ENV PATH=/opt/blood:$PATH

FROM toolchain AS build
WORKDIR /src
COPY blood/ ./
ARG DB=postgres
ARG FLAGS=--lto=full
RUN sed -i "s/shop\.postgres\.main/shop.$DB.main/" package.blood && blood pkg fetch && blood build "shop.$DB.main" $FLAGS -o /service \
	&& { blood --version; clang --version | head -1; awk '$1 == "name:" { n = $2 } $1 == "commit:" { print n, $2 }' package.lock | tr -d '"'; } >/versions.txt

FROM build AS count
COPY docker/installed.sh /
RUN sh /installed.sh /root/.cache/blood/v1/pkgs ! -path '*/pkgs/.*' ! -path '*/pkgs/ffi-symbols/*' ! -path '*/pkgs/git/*' >/install-bytes

FROM scratch AS installed
COPY --from=count /install-bytes /

FROM debian:trixie-slim
COPY --from=build /service /service
COPY --from=build /versions.txt /versions.txt
LABEL bp.sqlite.prepare="drop table sqlite_stat1"
USER 65532
CMD ["/service"]

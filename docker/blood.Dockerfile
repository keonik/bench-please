FROM debian:trixie-slim AS toolchain
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git clang lld libc6-dev && rm -rf /var/lib/apt/lists/*
ARG BLOOD_VERSION=0.0.23
ARG SHA256_X86_64=22bc7b4896607dfc0d69dab91db54416b94367b81646e77d12054f682866ec9a
ARG SHA256_ARM64=d91624e00ac7560d213b17b6e0e44bd147710971a15a4fbd6985bf6efb506d7e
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

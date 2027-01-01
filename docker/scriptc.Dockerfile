FROM debian:trixie-slim AS toolchain
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl clang lld libc6-dev && rm -rf /var/lib/apt/lists/*
ARG SCRIPTC_VERSION=0.6.0
RUN A=$(uname -m | sed 's/aarch64/arm64/;s/x86_64/x64/') && F="scriptc-$SCRIPTC_VERSION-linux-$A-gnu.tar.gz" \
	&& curl -fsSLO "https://github.com/vercel-labs/scriptc/releases/download/v$SCRIPTC_VERSION/$F" \
	&& curl -fsSL "https://github.com/vercel-labs/scriptc/releases/download/v$SCRIPTC_VERSION/SHA256SUMS" | grep "$F" | sha256sum -c - \
	&& mkdir /opt/scriptc && tar -xzf "$F" -C /opt/scriptc && rm "$F" && ln -s "$(find /opt/scriptc -type f -name scriptc -perm -u+x | head -1)" /usr/local/bin/scriptc

FROM toolchain AS build
WORKDIR /src
COPY ts/api.ts ts/node-http.ts ts/pg-wire.ts ts/portable*.ts ts/store-wire.ts ts/store-node-sqlite.ts ts/tsconfig.json ./
ARG ENTRY=portable.ts
ARG FLAGS=
RUN scriptc build $FLAGS $ENTRY -o /service \
	&& { echo "scriptc $(scriptc --version)"; clang --version | head -1; } >/versions.txt

FROM build AS count
RUN echo 0 >/install-bytes

FROM scratch AS installed
COPY --from=count /install-bytes /

FROM debian:trixie-slim
COPY --from=build /service /service
COPY --from=build /versions.txt /versions.txt
USER 65532
CMD ["/service"]

FROM oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d AS deps
WORKDIR /src
COPY ts/package.json ts/bun.lock ./
RUN bun install --frozen-lockfile --production && bun pm ls | tail -n +2 >/versions.txt

FROM debian:trixie-slim AS toolchain
ENV TSN_NO_TELEMETRY=1 DO_NOT_TRACK=1
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl gcc libc6-dev && rm -rf /var/lib/apt/lists/*
ARG TSN_VERSION=v0.7.0
RUN A=$(uname -m) && curl -fsSLO "https://github.com/typenoon/tsn/releases/download/$TSN_VERSION/tsn-linux-$A.tar.gz" \
	&& curl -fsSL "https://github.com/typenoon/tsn/releases/download/$TSN_VERSION/SHA256SUMS.txt" | grep "tsn-linux-$A.tar.gz" | sha256sum -c - \
	&& mkdir /opt/tsn && tar -xzf "tsn-linux-$A.tar.gz" -C /opt/tsn --strip-components=1 && rm "tsn-linux-$A.tar.gz"
ENV TSN_HOME=/opt/tsn TSN_LIB=/opt/tsn/lib

FROM toolchain AS build
WORKDIR /src
COPY --from=deps /src/node_modules ./node_modules
COPY --from=deps /versions.txt /versions.txt
COPY ts/*.ts ts/package.json ./
ARG ENTRY=portable.ts
ARG CC_FLAGS=
RUN /opt/tsn/bin/tsn build --release --strip $(for f in $CC_FLAGS; do echo "--cc-flag $f"; done) $ENTRY -o /service \
	&& { /opt/tsn/bin/tsn --version; gcc --version | head -1; } >>/versions.txt

FROM deps AS count
COPY docker/installed.sh /
RUN sh /installed.sh /src/node_modules >/install-bytes

FROM scratch AS installed
COPY --from=count /install-bytes /

FROM debian:trixie-slim
COPY --from=build /service /service
COPY --from=build /versions.txt /versions.txt
USER 65532
CMD ["/service"]

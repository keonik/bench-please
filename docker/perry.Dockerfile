ARG PERRY=release
FROM oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d AS deps
WORKDIR /src
COPY ts/package.json ts/bun.lock ./
RUN bun install --frozen-lockfile --production && bun pm ls | tail -n +2 >/versions.txt

FROM debian:trixie-slim AS perry-release
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
ARG PERRY_VERSION=v0.5.1665
RUN A=$(uname -m | sed s/arm64/aarch64/) && F="perry-linux-$A.tar.gz" && U="https://github.com/PerryTS/perry/releases/download/$PERRY_VERSION" \
	&& curl -fsSLO "$U/$F" && curl -fsSL "$U/$F.sha256" | awk '{print $1}' | sed "s|\$|  $F|" | sha256sum -c - \
	&& mkdir /opt/perry && tar -xzf "$F" -C /opt/perry && echo "perry release $PERRY_VERSION" >/opt/perry/source.txt

# Perry's main branch, built from source the way its release script builds Linux: see wiki/subsystem-perry.md.
# Needs 8 GB of memory free for Docker, or swap: one compiler process alone uses about 5 GB. About 25 minutes on four CPUs.
FROM debian:trixie AS perry-main
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl gnupg git build-essential cmake perl pkg-config \
	libssl-dev libzstd-dev zlib1g-dev xz-utils && rm -rf /var/lib/apt/lists/*
ARG PERRY_COMMIT=e8516c3ecc1f4ccbcb63791dc18ea17724124835
RUN git init -q /perry && cd /perry && git fetch -q --depth 1 https://github.com/PerryTS/perry.git "$PERRY_COMMIT" && git checkout -q FETCH_HEAD
RUN gpg --dearmor -o /usr/share/keyrings/llvm.gpg /perry/.github/actions/setup-llvm23/apt.llvm.org.gpg.key \
	&& echo 'deb [signed-by=/usr/share/keyrings/llvm.gpg] https://apt.llvm.org/trixie/ llvm-toolchain-trixie-23 main' >/etc/apt/sources.list.d/llvm.list \
	&& apt-get update && apt-get install -y --no-install-recommends clang-23 libclang-23-dev libpolly-23-dev llvm-23-dev llvm-23-tools liblld-23-dev && rm -rf /var/lib/apt/lists/*
ENV LLVM_SYS_231_PREFIX=/usr/lib/llvm-23 LIBCLANG_PATH=/usr/lib/llvm-23/lib PATH=/usr/lib/llvm-23/bin:/root/.cargo/bin:$PATH
WORKDIR /perry
RUN curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain none && rustup show
# One job at a time: compiling Perry's runtime alone takes over 4 GB.
RUN T=$(uname -m)-unknown-linux-gnu && . scripts/release_rustflags.sh && release_flags "$T" \
	&& CARGO_BUILD_JOBS=1 cargo build --profile prod --target "$T" -p perry -p perry-runtime-static -p perry-stdlib-static -p perry-ext-better-sqlite3 \
	&& bash scripts/gc_call_effects/sidecars.sh "target/$T/prod" \
	&& mkdir /opt/perry && cp target/$T/prod/perry target/$T/prod/lib*.a target/$T/prod/*.gc-effects /opt/perry/ \
	&& { echo "perry main $PERRY_COMMIT"; rustc --version; clang --version | head -1; } >/opt/perry/source.txt && rm -rf target

FROM perry-${PERRY} AS perry

FROM debian:trixie-slim AS toolchain
RUN apt-get update && apt-get install -y --no-install-recommends clang && rm -rf /var/lib/apt/lists/*
COPY --from=perry /opt/perry /opt/perry

FROM toolchain AS build
WORKDIR /src
COPY --from=deps /src/node_modules ./node_modules
COPY --from=deps /versions.txt /versions.txt
COPY ts/*.ts ts/package.json ts/tsconfig.json ./
ARG ENTRY=portable.ts
ARG FLAGS=
RUN /opt/perry/perry compile $FLAGS $ENTRY -o /service \
	&& { cat /opt/perry/source.txt; clang --version | head -1; } >>/versions.txt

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

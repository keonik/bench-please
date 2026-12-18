ARG BUN_IMAGE=oven/bun:canary-slim@sha256:457fad5be94f5ce2b5a36be1b60434f3df754cba43669b82f460478e73b013d2
FROM ${BUN_IMAGE} AS build
WORKDIR /src
COPY ts/package.json ts/bun.lock ./
RUN bun install --frozen-lockfile --production
COPY ts/*.ts ts/tsconfig.json ts/bun.order ./
ARG ENTRY=bun.ts
ARG FLAGS="--aot --trim --trim-locales=en --disallow-code-generation-from-strings --no-compile-function-source"
RUN bun build --compile --production --minify $FLAGS $ENTRY --outfile /service

FROM debian:trixie-slim
COPY --from=build /service /service
USER 65532
CMD ["/service"]

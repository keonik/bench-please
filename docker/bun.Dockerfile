# The server results were built from oven/bun:canary-slim@sha256:457fad5b... (1.5.0-canary.1+9749a871a), the same commit as the 1.5.0 release below.
ARG BUN_IMAGE=oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d
FROM ${BUN_IMAGE} AS build
WORKDIR /src
COPY ts/package.json ts/bun.lock ./
RUN bun install --frozen-lockfile --production
COPY ts/*.ts ts/tsconfig.json ts/bun.order ./
ARG ENTRY=bun.ts
ARG FLAGS="--aot --trim --trim-locales=en --disallow-code-generation-from-strings --no-compile-function-source"
RUN bun build --compile --production --minify $FLAGS $ENTRY --outfile /service \
	&& { echo "bun $(bun --revision)"; bun pm ls | tail -n +2; } >/versions.txt

FROM build AS count
COPY docker/installed.sh /
RUN sh /installed.sh /src/node_modules >/install-bytes

FROM scratch AS installed
COPY --from=count /install-bytes /

FROM debian:trixie-slim
COPY --from=build /service /service
COPY --from=build /versions.txt /versions.txt
USER 65532
CMD ["/service"]

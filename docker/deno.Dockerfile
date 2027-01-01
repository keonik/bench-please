FROM oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d AS bundle
WORKDIR /src
COPY ts/package.json ts/bun.lock ./
RUN bun install --frozen-lockfile --production
COPY ts/*.ts ts/tsconfig.json ./
ARG ENTRY=deno.ts
RUN bun build --target=node --format=esm --minify $ENTRY --outfile /app.mjs \
	&& { echo "bundled with bun $(bun --revision)"; bun pm ls | tail -n +2; } >/versions.txt

FROM denoland/deno:2.9.10 AS toolchain
RUN echo 0 >/tmp/empty.js && deno compile --output /tmp/empty /tmp/empty.js

FROM toolchain AS build
WORKDIR /src
COPY --from=bundle /app.mjs .
COPY --from=bundle /versions.txt /versions.txt
ARG FLAGS=
RUN deno compile --no-check --allow-net --allow-env --allow-read --allow-write --allow-sys $FLAGS --output /service app.mjs \
	&& deno --version >>/versions.txt

FROM bundle AS count
COPY docker/installed.sh /
RUN sh /installed.sh /src/node_modules >/install-bytes

FROM scratch AS installed
COPY --from=count /install-bytes /

FROM debian:trixie-slim
COPY --from=build /service /service
COPY --from=build /versions.txt /versions.txt
USER 65532
CMD ["/service"]

FROM oven/bun:1.4.5-slim AS bundle
WORKDIR /src
COPY ts/package.json ts/bun.lock ./
RUN bun install --frozen-lockfile --production
COPY ts/*.ts ts/tsconfig.json ./
ARG ENTRY=deno.ts
RUN bun build --target=node --format=esm --minify $ENTRY --outfile /app.mjs

FROM denoland/deno:2.9.9 AS build
WORKDIR /src
COPY --from=bundle /app.mjs .
ARG FLAGS=
RUN deno compile --no-check --allow-net --allow-env --allow-read --allow-write --allow-sys $FLAGS --output /service app.mjs

FROM debian:trixie-slim
COPY --from=build /service /service
USER 65532
CMD ["/service"]

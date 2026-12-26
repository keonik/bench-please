FROM oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d AS bundle
WORKDIR /src
COPY ts/package.json ts/bun.lock ./
RUN bun install --frozen-lockfile --production
COPY ts/*.ts ts/tsconfig.json ./
ARG ENTRY=deno.ts
RUN bun build --target=node --format=esm --minify $ENTRY --outfile /app.mjs

FROM denoland/deno:2.9.10 AS build
WORKDIR /src
COPY --from=bundle /app.mjs .
ARG FLAGS=
RUN deno compile --no-check --allow-net --allow-env --allow-read --allow-write --allow-sys $FLAGS --output /service app.mjs

FROM debian:trixie-slim
COPY --from=build /service /service
USER 65532
CMD ["/service"]

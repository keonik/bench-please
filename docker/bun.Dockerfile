ARG BUN_IMAGE=oven/bun:canary-slim
FROM ${BUN_IMAGE} AS build
WORKDIR /src
COPY ts/package.json ts/bun.lock ./
RUN bun install --frozen-lockfile --production
COPY ts/*.ts ts/tsconfig.json ./
ARG ENTRY=bun.ts
ARG FLAGS="--aot"
RUN bun build --compile --production --minify $FLAGS $ENTRY --outfile /service

FROM debian:trixie-slim
COPY --from=build /service /service
USER 65532
CMD ["/service"]

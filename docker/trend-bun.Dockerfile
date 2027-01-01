ARG BUN_IMAGE=oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d
FROM ${BUN_IMAGE} AS build
WORKDIR /src
COPY ts/api.ts ts/node-http.ts ts/pg-wire.ts ts/portable.ts ts/store-wire.ts ts/tsconfig.json ./
ARG FLAGS=
RUN bun build --compile --minify $FLAGS portable.ts --outfile /service \
	&& echo "bun $(bun --revision)" >/versions.txt

FROM build AS count
RUN echo 0 >/install-bytes

FROM scratch AS installed
COPY --from=count /install-bytes /

FROM debian:trixie-slim
COPY --from=build /service /service
COPY --from=build /versions.txt /versions.txt
USER 65532
CMD ["/service"]

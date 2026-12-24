FROM oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d AS build
WORKDIR /src
COPY . ./
ARG DB=postgres
RUN bun build --compile --production --minify --aot --trim --trim-locales=en --disallow-code-generation-from-strings --no-compile-function-source $DB.ts --outfile /service

FROM debian:trixie-slim
COPY --from=build /service /service
USER 65532
CMD ["/service"]

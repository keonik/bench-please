FROM golang:1.27 AS build
WORKDIR /src
COPY go/ ./
ARG SERVER=nethttp
ARG TAGS=
ARG CGO=0
RUN CGO_ENABLED=$CGO go build -tags "$TAGS" -trimpath -ldflags "-s -w" -o /service ./cmd/$SERVER

FROM debian:trixie-slim
COPY --from=build /service /service
USER 65532
CMD ["/service"]

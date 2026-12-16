FROM golang:1.26 AS build
WORKDIR /src
COPY go/ ./
ARG SERVER=nethttp
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o /service ./cmd/$SERVER

FROM debian:trixie-slim
COPY --from=build /service /service
USER 65532
CMD ["/service"]

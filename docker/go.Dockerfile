FROM golang:1.27.5 AS build
WORKDIR /src
COPY go/ ./
ARG SERVER=nethttp
ARG TAGS=
ARG CGO=0
ARG PGO=off
RUN CGO_ENABLED=$CGO go build -pgo="$PGO" -tags "$TAGS" -trimpath -ldflags "-s -w" -o /service ./cmd/$SERVER \
	&& { go version; go version -m /service | awk '$1 == "dep" { print $2, $3 }'; } >/versions.txt

FROM debian:trixie-slim
COPY --from=build /service /service
COPY --from=build /versions.txt /versions.txt
USER 65532
CMD ["/service"]

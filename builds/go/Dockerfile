FROM golang:1.27.5 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . ./
ARG DB=postgres
RUN CGO_ENABLED=0 go build -trimpath -tags "$DB" -ldflags "-s -w" -o /service

FROM debian:trixie-slim
COPY --from=build /service /service
USER 65532
CMD ["/service"]

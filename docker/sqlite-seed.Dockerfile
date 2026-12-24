FROM alpine:3.25
RUN apk add --no-cache sqlite && mkdir /data
COPY spec/schema/sqlite.sql /
RUN sqlite3 /data/shop.db </sqlite.sql && chown -R 65532 /data
USER 65532
CMD ["true"]

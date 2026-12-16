#!/usr/bin/env bash
# ./parity.sh bp:bun bp:go-nethttp   Boots both images on the same data, Postgres or SQLite, and diffs status, type and body for the same requests.
set -uo pipefail
cd "$(dirname "$0")"
A=$1 B=$2 NET=bp-parity OUT=$(mktemp -d)
clean() { docker rm -f bp-par-a bp-par-b bp-par-db >/dev/null 2>&1; docker network rm $NET >/dev/null 2>&1; docker volume rm bp-par-a bp-par-b >/dev/null 2>&1; }
trap 'clean; rm -rf "$OUT"' EXIT
clean
docker network create $NET >/dev/null
docker build -q -f docker/sqlite-seed.Dockerfile -t bp:sqlite-seed . >/dev/null
for v in bp-par-a bp-par-b; do docker run --rm -v "$v:/data" bp:sqlite-seed; done
docker run -d --name bp-par-db --network $NET --network-alias db -e POSTGRES_HOST_AUTH_METHOD=trust postgres:18-alpine >/dev/null
until docker exec bp-par-db pg_isready -h 127.0.0.1 -q; do sleep 0.5; done
docker exec -i bp-par-db psql -q -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 <db/postgres.sql
for p in "a:18201:$A" "b:18202:$B"; do
	IFS=: read -r who port image tag <<<"$p"
	docker rm -f "bp-par-$who" >/dev/null 2>&1
	docker run -d --name "bp-par-$who" --network "$NET" -p "127.0.0.1:$port:8080" -v "bp-par-$who:/data" -e DATABASE_URL=postgres://postgres@db:5432/postgres "$image:$tag" >/dev/null
	for _ in $(seq 200); do curl -sf -m1 "localhost:$port/health" >/dev/null && break; sleep 0.05; done
	curl -sf -m1 "localhost:$port/health" >/dev/null || { echo "parity $image:$tag: never became healthy"; docker logs "bp-par-$who" 2>&1 | tail -5; exit 1; }
done
K=9780000000042 LONG=$(printf 'x%.0s' $(seq 501))
CASES=("GET /health" "GET /nope" "GET /" "POST /health" "GET /genre/SCI" "GET /genre/art" "GET /genre/ZZZ" "GET /genre/SCI/books" "GET /genre/zzz/books" "GET /genre/SCI/nope"
	"GET /books/$K" "GET /books/9780000000008" "GET /books/9780000010000" "GET /books/9780000010001" "GET /books/123" "GET /books/abcdefghijklm" "DELETE /books/$K"
	"DELETE /reviews/$K" "GET /reviews/$K" "PUT /reviews/$K {\"rating\":5,\"body\":\"Loved <it> & \\\"more\\\" café 📚\"}" "GET /reviews/$K" "PUT /reviews/$K {\"rating\":2,\"body\":\"line\\nbreak\"}" "GET /reviews/$K"
	"PUT /reviews/$K nope" "PUT /reviews/$K []" "PUT /reviews/$K {\"rating\":6,\"body\":\"x\"}" "PUT /reviews/$K {\"rating\":2.5,\"body\":\"x\"}" "PUT /reviews/$K {\"rating\":\"3\",\"body\":\"x\"}" "PUT /reviews/$K {\"rating\":3}"
	"PUT /reviews/$K {\"rating\":3,\"body\":\"\"}" "PUT /reviews/$K {\"rating\":3,\"body\":\"$LONG\"}" "PUT /reviews/$K {\"rating\":3,\"body\":\"x\",\"extra\":1}" "PUT /reviews/9780000010001 {\"rating\":3,\"body\":\"x\"}" "PUT /reviews/12 {\"rating\":3,\"body\":\"x\"}"
	"GET /reviews/12" "DELETE /reviews/12" "DELETE /reviews/$K" "DELETE /reviews/$K" "GET /reviews/$K" "POST /reviews/$K")
bad=0
ask() { # who port method path body
	local d=(); [ -n "$5" ] && d=(--data-raw "$5" -H 'Content-Type: application/json')
	curl -s -m5 -X "$3" ${d[@]+"${d[@]}"} -o "$OUT/$1.b" -w '%{http_code} %{content_type}\n' "localhost:$2$4" >"$OUT/$1.h"; cat "$OUT/$1.b" >>"$OUT/$1.h"
}
# Each service plays the whole sequence on its own, so writes from one never change what the other sees.
for p in a:18201 b:18202; do i=0; for c in "${CASES[@]}"; do read -r m u b <<<"$c"; ask "${p%%:*}" "${p#*:}" "$m" "$u" "$b"; cp "$OUT/${p%%:*}.h" "$OUT/${p%%:*}.$i"; i=$((i + 1)); done; done
for i in "${!CASES[@]}"; do cmp -s "$OUT/a.$i" "$OUT/b.$i" || { bad=$((bad + 1)); echo "DIFF ${CASES[$i]:0:90}"; diff "$OUT/a.$i" "$OUT/b.$i" | cut -c1-200; }; done
echo "parity $B: $((${#CASES[@]} - bad))/${#CASES[@]}"
[ "$bad" = 0 ]

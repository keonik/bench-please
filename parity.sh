#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")"
. ./versions.sh
record=''
if [ "${1:-}" = --record ]; then record=1; shift; fi
[ $# = 1 ] || { echo "usage: parity.sh [--record] image" >&2; exit 2; }
IMAGE=$1 ID=${PARITY_ID:-$$}
NET=bp-parity-$ID APP=bp-par-app-$ID DB=bp-par-db-$ID VOL=bp-par-$ID OUT=$(mktemp -d)
clean() { docker rm -fv "$APP" "$DB" >/dev/null 2>&1; docker network rm "$NET" >/dev/null 2>&1; docker volume rm "$VOL" >/dev/null 2>&1; }
trap 'clean; rm -rf "$OUT"' EXIT
clean
die() { echo "parity $IMAGE: $1"; docker logs "$APP" 2>&1 | tail -5; exit 1; }

docker network create "$NET" >/dev/null
docker build -q -f docker/sqlite-seed.Dockerfile -t bp:sqlite-seed . >/dev/null
docker run --rm -v "$VOL:/data" bp:sqlite-seed
prepare=$(docker image inspect -f '{{index .Config.Labels "bp.sqlite.prepare"}}' "$IMAGE") || exit 1
if [ -n "$prepare" ]; then docker run --rm -v "$VOL:/data" bp:sqlite-seed sqlite3 /data/shop.db "$prepare"; fi
docker run -d --name "$DB" --network "$NET" --network-alias db -e POSTGRES_HOST_AUTH_METHOD=trust "$PG_IMAGE" >/dev/null
for _ in $(seq 120); do docker exec "$DB" pg_isready -h 127.0.0.1 -q 2>/dev/null && break; sleep 0.5; done
docker exec "$DB" pg_isready -h 127.0.0.1 -q || { echo "parity: Postgres did not start"; docker logs "$DB" 2>&1 | tail -5; exit 1; }
docker exec -i "$DB" psql -q -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 <db/postgres.sql
sec=(); [[ " $NO_SECCOMP " != *" ${IMAGE#bp:} "* ]] || sec=(--security-opt seccomp=unconfined)
docker run -d --name "$APP" ${sec[@]+"${sec[@]}"} --network "$NET" -p 127.0.0.1::8080 -v "$VOL:/data" -e DATABASE_URL=postgres://postgres@db:5432/postgres -e POOL=3 "$IMAGE" >/dev/null
URL=$(docker port "$APP" 8080/tcp | head -1)
for _ in $(seq 200); do curl -sf -m1 "$URL/health" >/dev/null && break; sleep 0.05; done
curl -sf -m1 "$URL/health" >/dev/null || die "never became healthy"

K=9780000000042
many() { local i out=''; for ((i = 0; i < $2; i++)); do out+=$1; done; printf '%s' "$out"; }
X500=$(many x 500) X501=$(many x 501) EMOJI250=$(many 📚 250) EMOJI251=$(many 📚 251) ACCENT500=$(many é 500)
ask() {
	local d=()
	[ -n "$3" ] && d=(--data-raw "$3" -H 'Content-Type: application/json')
	curl -s -m5 -X "$1" ${d[@]+"${d[@]}"} -o "$OUT/body" -w '%{http_code} %{content_type}\n' "$URL$2"
	[ ! -f "$OUT/body" ] || { cat "$OUT/body"; echo; rm "$OUT/body"; }
}
expect() {
	local name=$1 got=$2 want=$3
	total=$((total + 1))
	[ "$got" = "$want" ] || { bad=$((bad + 1)); echo "DIFF ${name:0:110}"; printf '  want %s\n  got  %s\n' "${want:0:300}" "${got:0:300}"; }
}
total=0 bad=0 n=0
while IFS= read -r line; do
	n=$((n + 1))
	read -r method path body <<<"$line"
	[[ $line != *' { '* ]] || body=" ${line#"$method $path  "}"
	path=${path//\$K/$K}
	for v in X500 X501 EMOJI250 EMOJI251 ACCENT500; do body=${body//\$$v/${!v}}; done
	ask "$method" "$path" "$body" >"$OUT/$n"
	if [ -n "$record" ]; then { echo "### $line"; cat "$OUT/$n"; } >>"$OUT/expected"; continue; fi
	expect "$line" "$(cat "$OUT/$n")" "$(awk -v n="$n" '/^### /{i++; next} i == n' conformance/expected.txt)"
done <conformance/cases.txt
if [ -n "$record" ]; then cp "$OUT/expected" conformance/expected.txt; echo "recorded $n cases"; exit 0; fi

json='200 application/json'
pg() { docker exec "$DB" psql -h 127.0.0.1 -U postgres -tAc "$1"; }
lite() { docker run --rm -v "$VOL:/data" bp:sqlite-seed sqlite3 -cmd '.timeout 2000' /data/shop.db "$1"; }

before=$(($(date +%s) * 1000 - 60000))
ask PUT "/reviews/$K" '{"rating":4,"body":"stored"}' >/dev/null
if [ "$(pg "select count(*) from reviews where isbn = '$K'")" = 1 ]; then used=pg; else used=lite; fi
stamp=$($used "select updated_at from reviews where isbn = '$K'")
expect "the write reaches the database, updated_at in milliseconds" "$([ "${stamp:-0}" -gt "$before" ] && [ "$stamp" -lt $((before + 120000)) ] && echo yes || echo "updated_at=$stamp")" yes

$used "update books set pages = 4242 where isbn = '$K'" >/dev/null
expect "a changed row shows on the next request (no caching)" "$(ask GET "/books/$K" "" | grep -c '"pages":4242,')" 1

: >"$OUT/burst"
for i in $(seq 64); do
	isbn=$(printf '978000000%04d' "$i")
	printf 'url = "%s/books/%s"\noutput = "/dev/null"\nwrite-out = "%%{http_code}\\n"\nnext\nurl = "%s/reviews/%s"\nrequest = "PUT"\ndata = "{\\"rating\\":1,\\"body\\":\\"x\\"}"\noutput = "/dev/null"\nwrite-out = "%%{http_code}\\n"\nnext\n' "$URL" "$isbn" "$URL" "$isbn" >>"$OUT/burst"
done
sed '$d' "$OUT/burst" >"$OUT/burst.cfg"
codes=$(curl -s -Z --parallel-immediate --parallel-max 32 -K "$OUT/burst.cfg" | sort | uniq -c | tr -s ' ' | tr '\n' ' ')
expect "128 requests, 32 at a time, all succeed" "$codes" " 128 200 "
if [ $used = pg ]; then
	open=$(pg "select count(*) from pg_stat_activity where datname = 'postgres' and backend_type = 'client backend' and client_addr is not null and client_addr <> '127.0.0.1'")
	expect "no more than POOL=3 connections" "$([ "$open" -ge 1 ] && [ "$open" -le 3 ] && echo yes || echo "$open connections")" yes
fi

$used "alter table reviews rename to reviews_gone" >/dev/null
expect "a database failure is a 500" "$(ask GET "/reviews/$K" "")" "500 application/json"$'\n''{"error":"Internal error"}'
expect "the service survives it" "$(ask GET /health "")" "$json"$'\n''{"ok":true}'
expect "the next database request works" "$(ask GET "/books/$K" "" | sed -n 1p)" "$json"

echo "parity $IMAGE ($([ $used = pg ] && echo postgres || echo sqlite)): $((total - bad))/$total"
[ "$bad" = 0 ]

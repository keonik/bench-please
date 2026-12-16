#!/usr/bin/env bash
# ./bench.sh [--db postgres|sqlite] [--only a,b] [--rounds 3] [--seconds 15] [--no-build]   Results: results/<date>-<db>-<host arch>.tsv
set -euo pipefail
cd "$(dirname "$0")"
. ./versions.sh
db=postgres only='' rounds=3 seconds=15 build=1
while [ $# -gt 0 ]; do case $1 in
	--db) db=$2; shift 2 ;;
	--only) only=$2; shift 2 ;; --rounds) rounds=$2; shift 2 ;; --seconds) seconds=$2; shift 2 ;; --no-build) build=''; shift ;;
	*) echo "unknown option $1" >&2; exit 2 ;;
esac; done
case $db in postgres) VERSIONS=("${POSTGRES_VERSIONS[@]}") ;; sqlite) VERSIONS=("${SQLITE_VERSIONS[@]}") ;; *) echo "unknown database $db" >&2; exit 2 ;; esac
APP_CPU=${APP_CPU:-0} DB_CPUS=${DB_CPUS:-1-2} LOAD_CPUS=${LOAD_CPUS:-3} MEM=${MEM:-512m} CONNS=${CONNS:-64} POOL=${POOL:-10}
NET=bp-bench OHA=ghcr.io/hatoo/oha:latest DB=postgres://postgres@db:5432/postgres
OUT=results/$(date +%Y-%m-%d-%H%M)-$db-$(uname -m).tsv
names=()
for v in "${VERSIONS[@]}"; do n=${v%%|*}; if [ -z "$only" ] || [[ ",$only," == *",$n,"* ]]; then names+=("$n"); fi; done

if [ -n "$build" ]; then for v in "${VERSIONS[@]}"; do
	IFS='|' read -r n file args _ <<<"$v"; [[ " ${names[*]} " == *" $n "* ]] || continue
	a=(); for x in $args; do a+=(--build-arg "$x"); done
	echo "building $n"; docker build -q -f "docker/$file.Dockerfile" ${BUN_IMAGE:+--build-arg BUN_IMAGE="$BUN_IMAGE"} ${a[@]+"${a[@]}"} -t "bp:$n" . >/dev/null
done; fi

cleanup() { docker rm -f bp-app bp-db >/dev/null 2>&1 || true; docker volume rm bp-data >/dev/null 2>&1 || true; docker network rm $NET >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup
docker network create $NET >/dev/null
if [ "$db" = postgres ]; then
	docker run -d --name bp-db --network $NET --network-alias db --cpuset-cpus "$DB_CPUS" -e POSTGRES_HOST_AUTH_METHOD=trust postgres:18-alpine \
		-c shared_buffers=256MB -c max_connections=100 >/dev/null
	until docker exec bp-db pg_isready -h 127.0.0.1 -q; do sleep 0.5; done
	docker exec -i bp-db psql -q -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 <db/postgres.sql
else
	docker build -q -f docker/sqlite-seed.Dockerfile -t bp:sqlite-seed . >/dev/null
fi

fresh_data() {
	if [ "$db" = postgres ]; then docker exec bp-db psql -q -h 127.0.0.1 -U postgres -c 'truncate reviews' -c checkpoint
	else docker volume rm bp-data >/dev/null 2>&1 || true; docker run --rm -v bp-data:/data bp:sqlite-seed; fi
}
cpu() { [ "$1" = bp-db ] && [ "$db" = sqlite ] && echo 0 || docker exec "$1" cat /sys/fs/cgroup/cpu.stat | awk '/^usage_usec/ {print $2}'; }
mem() { docker exec "$1" cat /proc/1/status | awk '/^VmRSS/ {print $2 * 1024}'; }
row() { printf '%s\t%s\t%s\t%s\t%s\n' "$round" "$name" "$1" "$2" "$3" >>"$OUT"; }
load() { # route args...
	local route=$1; shift
	local b0 a0 b1 a1 json
	a0=$(cpu bp-app) b0=$(cpu bp-db)
	json=$(docker run --rm --network $NET --cpuset-cpus "$LOAD_CPUS" $OHA --no-tui --output-format json -z "${seconds}s" -c "$CONNS" "$@")
	a1=$(cpu bp-app) b1=$(cpu bp-db)
	python3 - "$json" "$((a1 - a0))" "$((b1 - b0))" <<'PY' | while IFS=$'\t' read -r m v; do row "$route" "$m" "$v"; done
import json, sys
d = json.loads(sys.argv[1]); codes = d["statusCodeDistribution"]; n = sum(codes.values()); p = d["latencyPercentiles"]
good = codes.get("200", 0)
for k, v in (("rps", round(d["summary"]["requestsPerSec"])), ("p50_ms", round(p["p50"] * 1000, 3)), ("p99_ms", round(p["p99"] * 1000, 3)),
             ("app_cpu_us", round(int(sys.argv[2]) / n, 2)), ("db_cpu_us", round(int(sys.argv[3]) / n, 2)), ("ok_share", round(good / n, 5))):
    print(k, v, sep="\t")
PY
	row "$route" rss_bytes "$(mem bp-app)"
}

printf 'round\tversion\troute\tmetric\tvalue\n' >"$OUT"
ISBN='978000000[0-9]{4}'
for round in $(seq "$rounds"); do
	for name in $(printf '%s\n' "${names[@]}" | sort -R); do
		echo "round $round $name load=$(uptime | sed 's/.*averages*: *//')"
		row host load1 "$(uptime | sed 's/.*averages*: *//;s/[ ,].*//')"
		docker rm -f bp-app >/dev/null 2>&1 || true
		fresh_data
		docker run -d --name bp-app --network $NET --network-alias app --cpuset-cpus "$APP_CPU" --cpus 1 --memory "$MEM" -p 127.0.0.1:18210:8080 \
			-v bp-data:/data -e DATABASE_URL=$DB -e POOL="$POOL" -e GOMAXPROCS=1 "bp:$name" >/dev/null
		for _ in $(seq 100); do curl -sf -m1 localhost:18210/health >/dev/null && break; sleep 0.1; done
		curl -sf -m2 localhost:18210/books/9780000000001 >/dev/null || { echo "$name is not healthy"; docker logs bp-app | tail; exit 1; }
		sleep 3
		row idle rss_bytes "$(mem bp-app)"
		row idle image_bytes "$(docker image inspect -f '{{.Size}}' "bp:$name")"
		row idle binary_bytes "$(docker exec bp-app stat -c %s /service)"
		load health http://app:8080/health
		load book --rand-regex-url "http://app:8080/books/$ISBN"
		load list --rand-regex-url 'http://app:8080/genre/(SCI|MYS|ROM|FAN|HIS|BIO|COK|TRV|POE|ART)/books'
		load write -m PUT -T application/json -d '{"rating":4,"body":"A quiet book that stays with you long after the last page."}' --rand-regex-url "http://app:8080/reviews/$ISBN"
	done
done
python3 report.py "$OUT"

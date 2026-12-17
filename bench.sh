#!/usr/bin/env bash
# ./bench.sh [--db postgres|sqlite] [--only a,b] [--rounds 3] [--seconds 15] [--no-build]
# Each version is warmed up for WARMUP seconds per route (15) before anything is recorded. Results: results/<date>-<db>-<arch>.tsv
# One machine by default. For separate servers, set APP_HOST, DB_HOST and LOAD_HOST to SSH destinations, and APP_IP and DB_IP
# to the private addresses they reach each other on. See wiki/playbook-three-servers.md.
cd "$(dirname "$0")"
db=postgres only='' rounds=3 seconds=15 build=1
while [ $# -gt 0 ]; do case $1 in
	--db) db=$2; shift 2 ;;
	--only) only=$2; shift 2 ;; --rounds) rounds=$2; shift 2 ;; --seconds) seconds=$2; shift 2 ;; --no-build) build=''; shift ;;
	*) echo "unknown option $1" >&2; exit 2 ;;
esac; done
. ./lib.sh
case $db in
	postgres) VERSIONS=("${POSTGRES_VERSIONS[@]}") ;;
	sqlite) VERSIONS=("${SQLITE_VERSIONS[@]}") ;;
	*) echo "unknown database $db" >&2; exit 2 ;;
esac

names=() envs=()
for v in "${VERSIONS[@]}"; do
	IFS='|' read -r n file args env _ <<<"$v"
	if [ -n "$only" ] && [[ ",$only," != *",$n,"* ]]; then continue; fi
	names+=("$n") envs+=("$env")
	if [ -n "$build" ]; then build "$n" "$file" "$args"; fi
done
start_database
use a

OUT=results/$(date +%Y-%m-%d-%H%M)-$db-$(arch).tsv
row() { printf '%s\t%s\t%s\t%s\t%s\n' "$round" "$name" "$1" "$2" "$3" >>"$OUT"; }
load() { # route args...
	local route=$1; shift
	local b0 a0 b1 a1 json
	a0=$(app_cpu) b0=$(db_cpu)
	json=$(send_load -z "${seconds}s" "$@")
	a1=$(app_cpu) b1=$(db_cpu)
	python3 - "$json" "$((a1 - a0))" "$((b1 - b0))" <<'PY' | while IFS=$'\t' read -r m v; do row "$route" "$m" "$v"; done
import json, sys
d = json.loads(sys.argv[1]); codes = d["statusCodeDistribution"]; n = sum(codes.values()); p = d["latencyPercentiles"]
good = codes.get("200", 0)
for k, v in (("rps", round(d["summary"]["requestsPerSec"])), ("p50_ms", round(p["p50"] * 1000, 3)), ("p99_ms", round(p["p99"] * 1000, 3)),
             ("app_cpu_us", round(int(sys.argv[2]) / n, 2)), ("db_cpu_us", round(int(sys.argv[3]) / n, 2)), ("ok_share", round(good / n, 5))):
    print(k, v, sep="\t")
PY
	row "$route" rss_bytes "$(mem)"
}

printf 'round\tversion\troute\tmetric\tvalue\n' >"$OUT"
for round in $(seq "$rounds"); do
	for i in $(seq 0 $((${#names[@]} - 1)) | sort -R); do
		name=${names[$i]}
		busy=$(host_load | sed 's/.*averages*: *//')
		echo "round $round $name load=$busy"
		row host load1 "${busy%%[ ,]*}"
		if [ "$db" = postgres ]; then sql -c 'truncate reviews' -c checkpoint; fi
		start "$name" "${envs[$i]}"
		sleep 3
		row idle rss_bytes "$(mem)"
		row idle image_bytes "$(on_app image inspect -f '{{.Size}}' "bp:$name")"
		row idle binary_bytes "$(on_app exec "$APP" du -sb /service | cut -f1)"
		every_route warm
		every_route load
	done
done
python3 report.py "$OUT"

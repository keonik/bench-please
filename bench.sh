#!/usr/bin/env bash
cd "$(dirname "$0")"
command="$0 $*"
db=postgres only='' rounds=15 seconds=3 build=1 starts=3
while [ $# -gt 0 ]; do case $1 in
	--db) db=$2; shift 2 ;; --env) BENCH_ENV=$2; shift 2 ;;
	--only) only=$2; shift 2 ;; --rounds) rounds=$2; shift 2 ;; --seconds) seconds=$2; shift 2 ;; --no-build) build=''; shift ;; --no-memory) starts=1; shift ;;
	*) echo "unknown option $1" >&2; exit 2 ;;
esac; done
. ./lib.sh
case $db in
	postgres) VERSIONS=("${POSTGRES_VERSIONS[@]}") CONTROLS=("${POSTGRES_CONTROLS[@]}") ;;
	sqlite) VERSIONS=("${SQLITE_VERSIONS[@]}") CONTROLS=("${SQLITE_CONTROLS[@]}") ;;
	*) echo "unknown database $db" >&2; exit 2 ;;
esac
require_environment

names=() envs=() planned=() skipped=() failed=()
for v in "${VERSIONS[@]}" "${CONTROLS[@]}"; do
	IFS='|' read -r n file args env _ <<<"$v"
	planned+=("$n")
	if [ "$file" = control ]; then
		digest=CONTROL_$args
		load_control "$n" "${!digest}" || exit 1
	else
		if [ -n "$only" ] && [[ ",$only," != *",$n,"* ]]; then skipped+=("$n"); continue; fi
		if [ -n "$build" ]; then build "$n" "$file" "$args" || { failed+=("$n"); continue; }; fi
		on_app image inspect "bp:$n" >/dev/null 2>&1 || { failed+=("$n"); continue; }
	fi
	names+=("$n") envs+=("$env")
done
start_database

OUT=results/$(date +%Y-%m-%d-%H%M)-$db-$(arch).tsv
RUN=${OUT%.tsv}.json
finish() {
	record finish "$RUN" "$1" "${failed[*]-}" || echo "could not update $RUN"
}
REC_SCRIPT=bench.sh REC_COMMAND=$command REC_ROUNDS=$rounds REC_SECONDS=$seconds REC_STARTS=$starts \
	REC_PLANNED="${planned[*]}" REC_SKIPPED="${skipped[*]-}" REC_IMAGES="${names[*]}" record start "$RUN" "${failed[*]-}"
trap 'finish aborted; cleanup' EXIT
row() { printf '%s\t%s\t%s\t%s\t%s\n' "$round" "$name" "$1" "$2" "$3" >>"$OUT"; }
load() {
	local route=$1; shift
	local b0 a0 b1 a1 l0 l1 json
	a0=$(app_cpu) b0=$(db_cpu) l0=$(load_cpu)
	json=$(send_load -z "${seconds}s" "$@")
	l1=$(load_cpu) a1=$(app_cpu) b1=$(db_cpu)
	python3 - "$json" "$((a1 - a0))" "$((b1 - b0))" "$((l1 - l0))" <<'PY' | while IFS=$'\t' read -r m v; do row "$route" "$m" "$v"; done
import json, sys
d = json.loads(sys.argv[1]); codes = d["statusCodeDistribution"]; n = sum(codes.values()); p = d["latencyPercentiles"]
good = codes.get("200", 0)
for k, v in (("rps", round(d["summary"]["requestsPerSec"])), ("p50_ms", round(p["p50"] * 1000, 3)), ("p99_ms", round(p["p99"] * 1000, 3)),
             ("app_cpu_us", round(int(sys.argv[2]) / n, 2)), ("db_cpu_us", round(int(sys.argv[3]) / n, 2)), ("load_cpu_us", round(int(sys.argv[4]) / n, 2)), ("ok_share", round(good / n, 5))):
    print(k, v, sep="\t")
PY
}

printf 'round\tversion\troute\tmetric\tvalue\n' >"$OUT"
wait_for_quiet() {
	local now
	while [ -n "${MAX_LOAD:-}" ]; do
		now=$(host_load | sed 's/.*averages*: *//; s/[ ,].*//')
		if awk "BEGIN { exit !($now <= $MAX_LOAD) }"; then break; fi
		echo "$(date +%H:%M) waiting: load is $now, limit $MAX_LOAD"
		sleep 30
	done
}
warm_up() { warm "$@"; row "$1" warm_rss_bytes "$(mem)"; }
alive=()
for i in "${!names[@]}"; do
	name=${names[$i]}
	use "$i"
	ok=1
	for round in $(seq $starts); do
		wait_for_quiet
		echo "$(date +%H:%M) starting and warming up $name, $round of $starts"
		if ! start "$name" "${envs[$i]}"; then failed+=("$name"); ok=''; break; fi
		sleep 3
		if [ "$starts" = 3 ]; then row idle rss_bytes "$(mem)"; every_route warm_up; else every_route warm; fi
	done
	if [ -z "$ok" ]; then on_app rm -f "$APP" >/dev/null 2>&1 || true; continue; fi
	alive+=("$i")
	if [ "$starts" = 3 ]; then
		row idle image_bytes "$(on_app image inspect -f '{{.Size}}' "bp:$name")"
		row idle binary_bytes "$(on_app exec "$APP" du -sb /service | cut -f1)"
	fi
done
for ((round = 1; round <= rounds; round++)); do
	busy=$(host_load | sed 's/.*averages*: *//')
	echo "$(date +%H:%M) round $round of $rounds, load $busy"
	if [ "$db" = postgres ]; then sql -c 'truncate reviews' -c checkpoint; fi
	for i in $(printf '%s\n' "${alive[@]}" | sort -R); do
		name=${names[$i]}
		wait_for_quiet
		use "$i"; every_route load
	done
done
finish complete
trap cleanup EXIT
if [ "$rounds" -gt 0 ]; then python3 report.py "$OUT"; fi

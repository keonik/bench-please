#!/usr/bin/env bash
cd "$(dirname "$0")"
command="$0 $*"
db=postgres only='' rounds=15 seconds=3 build=1 starts=3 trend=''
while [ $# -gt 0 ]; do case $1 in
	--db) db=$2; shift 2 ;; --env) BENCH_ENV=$2; shift 2 ;;
	--only) only=$2; shift 2 ;; --trend) trend=1; shift ;; --rounds) rounds=$2; shift 2 ;; --seconds) seconds=$2; shift 2 ;; --no-build) build=''; shift ;; --no-memory) starts=1; shift ;;
	*) echo "unknown option $1" >&2; exit 2 ;;
esac; done
. ./lib.sh
RECORD_BUILD=1
case $db in
	postgres) VERSIONS=("${POSTGRES_VERSIONS[@]}") CONTROLS=("${POSTGRES_CONTROLS[@]}") ;;
	sqlite) VERSIONS=("${SQLITE_VERSIONS[@]}") CONTROLS=("${SQLITE_CONTROLS[@]}") ;;
	*) echo "unknown database $db" >&2; exit 2 ;;
esac
if [ -n "$trend" ]; then
	[ "$db" = postgres ] || { echo "--trend runs on Postgres only" >&2; exit 2; }
	VERSIONS=("${TREND_VERSIONS[@]}") HARNESS=4 OTHERS_STOPPED=1
fi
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
memory_rows() {
	local kv
	for kv in $2; do
		case $kv in alive=* | limit_hits=0 | oom_kills=0) ;; *) row "$1" "${3-}${kv%=*}" "${kv#*=}" ;; esac
	done
	if [[ " $2 " == *" limit_hits="[1-9]* || " $2 " == *" oom_kills="[1-9]* ]]; then failed+=("$name"); fi
}
died() {
	row "$1" "$(why_gone)" 1
	on_app logs "$APP" 2>&1 | tail -5
	on_app rm -f "$APP" >/dev/null 2>&1 || true
	dead=1 failed+=("$name")
}
drop() {
	local x left=()
	for x in ${alive[@]+"${alive[@]}"}; do [ "$x" = "$1" ] || left+=("$x"); done
	alive=(${left[@]+"${left[@]}"})
}
record_peak() {
	local kv
	for kv in $(sampler total); do [[ $kv != cgroup_peak_bytes=* ]] || row idle cgroup_peak_bytes "${kv#*=}"; done
}
stop_after_turn() {
	record_peak
	on_app rm -f "$APP" >/dev/null
}
load() {
	local route=$1; shift
	local b0 a0 b1 a1 l0 l1 json memory
	[ -z "$dead" ] || return 0
	a0=$(app_cpu) || { died "$route"; return 0; }
	b0=$(db_cpu) l0=$(load_cpu)
	sampler begin >/dev/null
	json=$(send_load -z "${seconds}s" "$@")
	memory=$(sampler end)
	memory_rows "$route" "$memory"
	if gone "$memory"; then died "$route"; return 0; fi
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
warm_up() {
	local rss
	warm "$@"
	rss=$(mem) && [ -n "$rss" ] && row "$1" warm_rss_bytes "$rss"
	true
}
alive=()
for i in "${!names[@]}"; do
	name=${names[$i]}
	use "$i"
	ok=1
	for round in $(seq $starts); do
		wait_for_quiet
		echo "$(date +%H:%M) starting and warming up $name, $round of $starts"
		if ! start "$name" "${envs[$i]}"; then
			if [ "$(why_gone)" = oom_kills ]; then row start oom_kills 1; fi
			failed+=("$name"); ok=''; break
		fi
		sleep 3
		if [ "$starts" = 3 ]; then row idle rss_bytes "$(mem)"; every_route warm_up; else every_route warm; fi
		memory=$(sampler total)
		if gone "$memory"; then died warmup; ok=''; break; fi
		memory_rows warmup "${memory% cgroup_peak_bytes=*}"
	done
	if [ -z "$ok" ]; then on_app rm -f "$APP" >/dev/null 2>&1 || true; continue; fi
	alive+=("$i")
	if [ "$starts" = 3 ]; then
		row idle image_bytes "$(on_app image inspect -f '{{.Size}}' "bp:$name")"
		row idle binary_bytes "$(on_app exec "$APP" du -sb /service | cut -f1)"
	fi
	while read -r metric value; do row idle "$metric" "$value"; done < <(record facts "$RUN" "$name")
	if [ -n "$OTHERS_STOPPED" ]; then on_app rm -f "$APP" >/dev/null; fi
done
for ((round = 1; round <= rounds; round++)); do
	busy=$(host_load | sed 's/.*averages*: *//')
	echo "$(date +%H:%M) round $round of $rounds, load $busy"
	if [ "$db" = postgres ]; then sql -c 'truncate reviews' -c checkpoint; fi
	for i in $(printf '%s\n' ${alive[@]+"${alive[@]}"} | sort -R); do
		name=${names[$i]} dead=''
		wait_for_quiet
		use "$i"
		if [ -n "$OTHERS_STOPPED" ]; then
			if ! start "$name" "${envs[$i]}"; then failed+=("$name"); drop "$i"; continue; fi
			every_route warm
		fi
		memory=$(sampler now)
		if gone "$memory"; then died idle; else memory_rows idle "$memory" warm_idle_; fi
		every_route load
		if [ -n "$dead" ]; then drop "$i"; elif [ -n "$OTHERS_STOPPED" ]; then stop_after_turn; fi
	done
done
if [ -z "$OTHERS_STOPPED" ]; then
	for i in ${alive[@]+"${alive[@]}"}; do
		name=${names[$i]}
		use "$i"
		record_peak
	done
fi
finish complete
trap cleanup EXIT
if [ "$rounds" -gt 0 ]; then python3 report.py "$OUT"; fi

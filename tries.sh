#!/usr/bin/env bash
cd "$(dirname "$0")"
command="$0 $*"
db=postgres only='' pairs=10 seconds=2
while [ $# -gt 0 ]; do case $1 in
	--db) db=$2; shift 2 ;; --env) BENCH_ENV=$2; shift 2 ;; --only) only=$2; shift 2 ;; --pairs) pairs=$2; shift 2 ;; --seconds) seconds=$2; shift 2 ;;
	*) echo "unknown option $1" >&2; exit 2 ;;
esac; done
. ./lib.sh
case $db in
	postgres) VERSIONS=("${POSTGRES_VERSIONS[@]}") TRIES=("${POSTGRES_TRIES[@]}") ;;
	sqlite) VERSIONS=("${SQLITE_VERSIONS[@]}") TRIES=("${SQLITE_TRIES[@]}") ;;
	*) echo "unknown database $db" >&2; exit 2 ;;
esac

require_environment
plan=() built=' ' planned=() images=()
for t in "${TRIES[@]}"; do
	IFS='|' read -r base id args env _ <<<"$t"
	if [ -n "$only" ] && [[ ",$only," != *",$base,"* && ",$only," != *",$base.$id,"* ]]; then continue; fi
	for v in "${VERSIONS[@]}"; do IFS='|' read -r n file bargs benv _ <<<"$v"; [ "$n" != "$base" ] || break; done
	if [[ $built != *" $base "* ]]; then build "$base" "$file" "$bargs"; built+="$base "; images+=("$base"); fi
	build "$base.$id" "$file" "$bargs $args"
	plan+=("$base|$id|$benv|$benv $env")
	planned+=("$base.$id") images+=("$base.$id")
done
start_database

OUT=results/$(date +%Y-%m-%d-%H%M)-$db-tries-$(arch).tsv
RUN=${OUT%.tsv}.json
finish() { record finish "$RUN" "$1" '' || echo "could not update $RUN"; }
REC_SCRIPT=tries.sh REC_COMMAND=$command REC_ROUNDS=$pairs REC_SECONDS=$seconds REC_STARTS=1 \
	REC_PLANNED="${planned[*]-}" REC_SKIPPED='' REC_IMAGES="${images[*]-}" REC_NO_CONTROL=1 record start "$RUN" ''
trap 'finish aborted; cleanup' EXIT
row() { printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$base" "$id" "$1" "$2" "$3" "$4" >>"$OUT"; }
slice() {
	local side=$1 route=$2 before n URL memory; shift 2
	[ -z "$dead" ] || return 0
	if [ "$side" = base ]; then use 0; else use 1; fi
	before=$(app_cpu) || { died "$route" "$pair" "$side"; return 0; }
	sampler begin >/dev/null
	n=$(send_load -z "${seconds}s" "${@/\/\/SLOT/$URL}" | python3 -c 'import json, sys; print(sum(json.load(sys.stdin)["statusCodeDistribution"].values()))')
	memory=$(sampler end)
	memory_rows "$route" "$pair" "$side" "$memory"
	if gone "$memory"; then died "$route" "$pair" "$side"; return 0; fi
	row "$route" "$pair" "$side" "$(($(app_cpu) - before)) $n"
}
memory_rows() {
	local kv
	for kv in $4; do
		case $kv in alive=* | limit_hits=0 | oom_kills=0) ;; *) row "$1/${5-}${kv%=*}" "$2" "$3" "${kv#*=} 1" ;; esac
	done
}
died() {
	row "$1/$(why_gone)" "$2" "$3" "1 1"
	on_app logs "$APP" 2>&1 | tail -5
	dead=1
}
boot() {
	local side=$1 memory
	use "$2"
	if ! start "$3" "$4"; then died start 0 "$side"; return 0; fi
	every_route warm
	memory=$(sampler total)
	if gone "$memory"; then died warmup 0 "$side"; return 0; fi
	memory_rows warmup 0 "$side" "${memory% cgroup_peak_bytes=*}"
}
take_turns() {
	for pair in $(seq "$pairs"); do
		if [ $((pair % 2)) = 1 ]; then slice base "$@"; slice try "$@"; else slice try "$@"; slice base "$@"; fi
	done
}
printf 'base\ttry\troute\tpair\tside\tcpu_us requests\n' >"$OUT"
for p in "${plan[@]}"; do
	IFS='|' read -r base id benv env <<<"$p"
	echo "$(date +%H:%M) $base.$id"
	if [ "$db" = postgres ]; then sql -c 'truncate reviews' -c checkpoint; fi
	dead=''
	boot base 0 "$base" "$benv"
	[ -n "$dead" ] || boot try 1 "$base.$id" "$env"
	if [ -z "$dead" ]; then
		use 0; memory_rows idle 0 base "$(sampler now)" warm_idle_
		use 1; memory_rows idle 0 try "$(sampler now)" warm_idle_
		URL=//SLOT; every_route take_turns
	fi
	if [ -z "$dead" ]; then
		use 0; row memory 0 base "$(mem) 1"
		use 1; row memory 0 try "$(mem) 1"
	fi
	on_app rm -f bp-app-0 bp-app-1 >/dev/null
done
finish complete
trap cleanup EXIT
python3 tries_report.py "$OUT"

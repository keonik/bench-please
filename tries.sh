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
	local side=$1 route=$2 before n URL; shift 2
	if [ "$side" = base ]; then use 0; else use 1; fi
	before=$(app_cpu)
	n=$(send_load -z "${seconds}s" "${@/\/\/SLOT/$URL}" | python3 -c 'import json, sys; print(sum(json.load(sys.stdin)["statusCodeDistribution"].values()))')
	row "$route" "$pair" "$side" "$(($(app_cpu) - before)) $n"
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
	use 0; start "$base" "$benv" || exit 1; every_route warm
	use 1; start "$base.$id" "$env" || exit 1; every_route warm
	URL=//SLOT; every_route take_turns
	use 0; row memory 0 base "$(mem) 1"
	use 1; row memory 0 try "$(mem) 1"
	on_app rm -f bp-app-0 bp-app-1 >/dev/null
done
finish complete
trap cleanup EXIT
python3 tries_report.py "$OUT"

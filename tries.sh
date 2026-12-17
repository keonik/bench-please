#!/usr/bin/env bash
# ./tries.sh [--db postgres|sqlite] [--only go-fiber.pgo,bun] [--pairs 10] [--seconds 2]
# Measures each tuning experiment in versions.sh against the version it changes. Both services stay up and take short turns on the
# same CPU, so whatever else the machine is doing hits both. Results: results/<date>-<db>-tries-<arch>.tsv
# Runs on separate servers with the same settings as bench.sh.
cd "$(dirname "$0")"
db=postgres only='' pairs=10 seconds=2
while [ $# -gt 0 ]; do case $1 in
	--db) db=$2; shift 2 ;; --only) only=$2; shift 2 ;; --pairs) pairs=$2; shift 2 ;; --seconds) seconds=$2; shift 2 ;;
	*) echo "unknown option $1" >&2; exit 2 ;;
esac; done
. ./lib.sh
case $db in
	postgres) VERSIONS=("${POSTGRES_VERSIONS[@]}") TRIES=("${POSTGRES_TRIES[@]}") ;;
	sqlite) VERSIONS=("${SQLITE_VERSIONS[@]}") TRIES=("${SQLITE_TRIES[@]}") ;;
	*) echo "unknown database $db" >&2; exit 2 ;;
esac

plan=() built=' '
for t in "${TRIES[@]}"; do
	IFS='|' read -r base id args env _ <<<"$t"
	if [ -n "$only" ] && [[ ",$only," != *",$base,"* && ",$only," != *",$base.$id,"* ]]; then continue; fi
	for v in "${VERSIONS[@]}"; do IFS='|' read -r n file bargs benv _ <<<"$v"; [ "$n" != "$base" ] || break; done
	if [[ $built != *" $base "* ]]; then build "$base" "$file" "$bargs"; built+="$base "; fi
	build "$base.$id" "$file" "$bargs $args"
	plan+=("$base|$id|$benv|$benv $env")
done
start_database

OUT=results/$(date +%Y-%m-%d-%H%M)-$db-tries-$(arch).tsv
row() { printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$base" "$id" "$1" "$2" "$3" "$4" >>"$OUT"; }
slice() { # side, route, args...
	local side=$1 route=$2 before n URL; shift 2
	if [ "$side" = base ]; then use a; else use b; fi
	before=$(app_cpu)
	n=$(send_load -z "${seconds}s" "${@/\/\/SLOT/$URL}" | python3 -c 'import json, sys; print(sum(json.load(sys.stdin)["statusCodeDistribution"].values()))')
	row "$route" "$pair" "$side" "$(($(app_cpu) - before)) $n"
}
take_turns() { # route, args...
	for pair in $(seq "$pairs"); do
		if [ $((pair % 2)) = 1 ]; then slice base "$@"; slice try "$@"; else slice try "$@"; slice base "$@"; fi
	done
}
printf 'base\ttry\troute\tpair\tside\tcpu_us requests\n' >"$OUT"
for p in "${plan[@]}"; do
	IFS='|' read -r base id benv env <<<"$p"
	echo "$(date +%H:%M) $base.$id"
	if [ "$db" = postgres ]; then sql -c 'truncate reviews' -c checkpoint; fi
	use a; start "$base" "$benv"; every_route warm
	use b; start "$base.$id" "$env"; every_route warm
	URL=//SLOT; every_route take_turns
	use a; row memory 0 base "$(mem) 1"
	use b; row memory 0 try "$(mem) 1"
	on_app rm -f bp-app-a bp-app-b >/dev/null
done
python3 tries_report.py "$OUT"

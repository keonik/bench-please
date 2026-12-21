#!/usr/bin/env bash
cd "$(dirname "$0")"
only='' file=''
while [ $# -gt 0 ]; do case $1 in
	--only) only=$2; shift 2 ;; --dockerfile) file=$2; shift 2 ;;
	*) echo "unknown option $1" >&2; exit 2 ;;
esac; done
db=postgres
. ./lib.sh
set +e
failed=()
for kind in postgres sqlite; do
	if [ $kind = postgres ]; then VERSIONS=("${POSTGRES_VERSIONS[@]}") ref=go-nethttp; else VERSIONS=("${SQLITE_VERSIONS[@]}") ref=sqlite-go-nethttp; fi
	built=''
	for v in "${VERSIONS[@]}"; do
		IFS='|' read -r n f args _ <<<"$v"
		if [ -n "$only" ] && [[ ",$only," != *",$n,"* ]]; then continue; fi
		if [ -n "$file" ] && [ "$f" != "$file" ]; then continue; fi
		if [ -z "$built" ]; then
			for r in "${VERSIONS[@]}"; do IFS='|' read -r rn rf rargs _ <<<"$r"; [ "$rn" != "$ref" ] || { build "$rn" "$rf" "$rargs"; break; }; done
			built=1
		fi
		[ "$n" = "$ref" ] || build "$n" "$f" "$args"
		echo "== $n"
		./parity.sh "bp:$ref" "bp:$n" || failed+=("$n")
	done
done
if [ ${#failed[@]} -gt 0 ]; then echo "FAILED: ${failed[*]}"; exit 1; fi
echo "all passed"

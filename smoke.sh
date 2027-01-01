#!/usr/bin/env bash
cd "$(dirname "$0")"
only='' file=''
while [ $# -gt 0 ]; do case $1 in
	--only) only=$2; shift 2 ;; --dockerfile) file=$2; shift 2 ;;
	*) echo "unknown option $1" >&2; exit 2 ;;
esac; done
db=postgres RECORD_BUILD=1
. ./lib.sh
set +e
failed=()
for v in "${POSTGRES_VERSIONS[@]}" "${SQLITE_VERSIONS[@]}" "${TREND_VERSIONS[@]}"; do
	IFS='|' read -r n f args _ <<<"$v"
	if [ -n "$only" ] && [[ ",$only," != *",$n,"* ]]; then continue; fi
	if [ -n "$file" ] && [ "$f" != "$file" ]; then continue; fi
	build "$n" "$f" "$args" || { failed+=("$n"); continue; }
	echo "== $n"
	docker run --rm --entrypoint cat "bp:$n" /versions.txt || failed+=("$n has no /versions.txt")
	./parity.sh "bp:$n" || failed+=("$n")
done
if [ ${#failed[@]} -gt 0 ]; then echo "FAILED: ${failed[*]}"; exit 1; fi
echo "all passed"

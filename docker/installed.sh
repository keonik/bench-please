#!/bin/sh
for a in "$@"; do
	case $a in -* | '!') break ;; esac
	[ -d "$a" ] || { echo "no directory $a" >&2; exit 1; }
done
find "$@" -type f -printf '%i %s\n' | sort -u | awk '{ total += $2 } END { printf "%.0f\n", total }'

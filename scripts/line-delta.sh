#!/usr/bin/env bash
set -euo pipefail
base=$(git merge-base "${1:-origin/main}" HEAD)
git diff --numstat "$base" | awk '
  $1 == "-" { next }
  {
    path = $3
    if (path ~ /comment-baseline\.json$/) b = "baseline"
    else if (path ~ /(^|\/)(adr|decisions)\//) b = "adr"
    else if (path ~ /(^|\/)wiki\//) b = "wiki"
    else if (path ~ /(\.test\.|\.spec\.|(^|\/)(tests?|__tests__)\/)/) b = "tests"
    else b = "source"
    add[b] += $1; del[b] += $2; add["total"] += $1; del["total"] += $2
  }
  END {
    split("source tests adr wiki baseline", order, " ")
    split("source tests ADRs wiki baseline", label, " ")
    line = "Lines:"
    for (i = 1; i <= 5; i++) {
      n = add[order[i]] - del[order[i]]
      line = line sprintf(" %s %s%d", label[i], (n < 0 ? "−" : "+"), (n < 0 ? -n : n)) (i < 5 ? " ·" : "")
    }
    net = add["total"] - del["total"]
    printf "%s → **net %s %d**\n", line, (net <= 0 ? "down" : "up"), (net < 0 ? -net : net)
  }'

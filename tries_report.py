"""Change in CPU per request for each experiment. usage: tries_report.py results/<file>.tsv"""
import collections, statistics, subprocess, sys

listing = '. ./versions.sh; printf "%s\\n" "${POSTGRES_TRIES[@]}" "${SQLITE_TRIES[@]}"'
what = {tuple(r.split("|")[:2]): r.split("|")[4] for r in subprocess.run(["bash", "-c", listing], capture_output=True, text=True, check=True).stdout.splitlines()}
cpu = collections.defaultdict(dict)
for line in open(sys.argv[1]).read().splitlines()[1:]:
    base, name, route, pair, side, value = line.split("\t")
    used, requests = map(float, value.split())
    cpu[base, name, route][pair, side] = used / requests


def change(key):
    runs = cpu[key]
    ratios = sorted(runs[p, "try"] / runs[p, "base"] - 1 for p in {p for p, _ in runs})
    skip = {range(6, 9): 0, range(9, 12): 1, range(12, 15): 2}
    edge = next((v for k, v in skip.items() if len(ratios) in k), 0)
    low, high = ratios[edge], ratios[-1 - edge]
    text = f"{statistics.median(ratios):+.0%} ({low:+.0%} to {high:+.0%})"
    return text if low > 0 or high < 0 else f"no clear change ({low:+.0%} to {high:+.0%})"


print("\nChange in CPU per request against the base version: the median of paired turns, with its 95% range. Minus is better.\n")
print("| Version | Experiment | health | book | list of 20 | write | memory after load |")
print("|---|---|---|---|---|---|---|")
for base, name in dict.fromkeys((b, t) for b, t, _ in cpu):
    m = cpu[base, name, "memory"]
    cells = " | ".join(change((base, name, r)) for r in ("health", "book", "list", "write"))
    print(f"| {base} | `{name}`: {what.get((base, name), '')} | {cells} | {m['0', 'base'] / 1e6:.0f} → {m['0', 'try'] / 1e6:.0f} MB |")

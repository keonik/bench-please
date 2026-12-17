"""Medians per version. usage: report.py results/<file>.tsv"""
import collections, statistics, subprocess, sys

path = sys.argv[1]
data = collections.defaultdict(lambda: collections.defaultdict(list))
for line in open(path).read().splitlines()[1:]:
    _, version, route, metric, value = line.split("\t")
    data[version][route, metric].append(float(value))
listing = '. ./versions.sh; printf "%s\\n" "${POSTGRES_VERSIONS[@]}" "${SQLITE_VERSIONS[@]}"'
rows = subprocess.run(["bash", "-c", listing], capture_output=True, text=True, check=True).stdout.splitlines()
label = {r.split("|")[0]: r.split("|")[4] for r in rows}
med = lambda v, r, m: statistics.median(data[v][r, m])
order = sorted(data, key=lambda v: med(v, "book", "app_cpu_us"))

print(f"\nMedians of {max(len(x['book', 'rps']) for x in data.values())} rounds. CPU is app CPU per request, in µs. Memory is process RSS.\n")
print("| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |")
print("|---|---|---|---|---|---|---|---|---|---|")
for v in order:
    cpu = " | ".join(f"{med(v, r, 'app_cpu_us'):.1f}" for r in ("health", "book", "list", "write"))
    print(f"| {label.get(v, v)} | {cpu} | {med(v, 'book', 'rps'):,.0f} | {med(v, 'book', 'p99_ms'):.2f} ms | {med(v, 'idle', 'rss_bytes') / 1e6:.1f} MB "
          f"| {max(med(v, r, 'rss_bytes') for r in ('health', 'book', 'list', 'write')) / 1e6:.1f} MB | {med(v, 'idle', 'binary_bytes') / 1e6:.1f} MB |")

print("\nSpread of book CPU across rounds, and the share of 200s:\n")
for v in order:
    xs = data[v]["book", "app_cpu_us"]
    print(f"- {v}: {min(xs):.1f}-{max(xs):.1f} µs, " + ", ".join(f"{r} {med(v, r, 'ok_share'):.4f}" for r in ("health", "book", "list", "write")))

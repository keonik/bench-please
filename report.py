"""Medians per version. usage: report.py results/<file>.tsv"""
import collections, math, statistics, subprocess, sys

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

print(f"\nMedians of {max(len(x['book', 'rps']) for x in data.values())} turns. CPU is app CPU per request, in µs. Memory is process RSS.\n")
custom = [v for v in order if "pg-wire.ts" in label.get(v, v)]
def table(versions):
    print("| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary |")
    print("|---|---|---|---|---|---|---|---|---|---|")
    for v in versions:
        cpu = " | ".join(f"{med(v, r, 'app_cpu_us'):.1f}" for r in ("health", "book", "list", "write"))
        print(f"| {label.get(v, v)} | {cpu} | {med(v, 'book', 'rps'):,.0f} | {med(v, 'book', 'p99_ms'):.2f} ms | {med(v, 'idle', 'rss_bytes') / 1e6:.1f} MB "
              f"| {max(med(v, r, 'warm_rss_bytes') for r in ('health', 'book', 'list', 'write')) / 1e6:.1f} MB | {med(v, 'idle', 'binary_bytes') / 1e6:.1f} MB |")
table([v for v in order if v not in custom])
if custom:
    print("\nSame code and the same hand-written Postgres client. Compare these rows only with each other:\n")
    table(custom)

def middle(xs):
    """95% range of the median: drop the same number of turns from each end (sign test)."""
    xs, n, skip, tail = sorted(xs), len(xs), 0, 0.5 ** len(xs)
    while tail + math.comb(n, skip + 1) * 0.5 ** n <= 0.025:
        skip += 1
        tail += math.comb(n, skip) * 0.5 ** n
    return f"{xs[skip]:.1f}-{xs[-1 - skip]:.1f}"


print("\n95% range of each median CPU, in µs, and the lowest share of 200s on any route:\n")
print("| Version | book | list of 20 | write | 200s |\n|---|---|---|---|---|")
for v in order:
    cells = " | ".join(middle(data[v][r, "app_cpu_us"]) for r in ("book", "list", "write"))
    print(f"| {label.get(v, v)} | {cells} | {min(med(v, r, 'ok_share') for r in ('health', 'book', 'list', 'write')):.2%} |")

# Sanity check: CPUs in use while a turn ran, computed as CPU µs per request × requests per second. The service should be near 1.0,
# and the database and load generator should have room. Needs a run that recorded load_cpu_us (a load generator on its own server).
def cores(v, route, metric):
    xs = [c * r / 1e6 for c, r in zip(data[v][route, metric], data[v][route, "rps"])]
    return statistics.median(xs) if xs else None

if any("load_cpu_us" in m for v in data for _, m in data[v]):
    print("\nSanity check: CPUs in use during a turn. Median over versions, with the lowest and highest version in brackets:\n")
    print("| Route | Service | Database | Load generator |\n|---|---|---|---|")
    for route in ("health", "book", "list", "write"):
        cells = []
        for metric in ("app_cpu_us", "db_cpu_us", "load_cpu_us"):
            xs = [x for x in (cores(v, route, metric) for v in order) if x is not None]
            cells.append(f"{statistics.median(xs):.2f} ({min(xs):.2f}-{max(xs):.2f})" if xs else "-")
        print(f"| {route} | " + " | ".join(cells) + " |")
    print("\nPer version, highest CPUs in use on any route:\n")
    print("| Version | Service | Database | Load generator |\n|---|---|---|---|")
    for v in order:
        cells = [f"{max(c for c in (cores(v, r, m) for r in ('health', 'book', 'list', 'write')) if c is not None):.2f}" for m in ("app_cpu_us", "db_cpu_us", "load_cpu_us")]
        print(f"| {label.get(v, v)} | " + " | ".join(cells) + " |")

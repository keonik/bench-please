"""Writes results/<run>.json next to a run's TSV, and times image builds. usage: record.py start <json> <failed> | finish <json> <status> <failed> | summarize <json> | build <name> <docker build options> | facts <json> <name>"""
import collections, datetime, glob, json, os, re, statistics, subprocess, sys, tarfile, tempfile, time

SUMMARISED = ("rps", "p99_ms", "binary_bytes", "build_seconds")
BUILD_LOG = "results/builds.jsonl"
BUILD_LOGS = "results/builds*.jsonl"
REBUILT_STAGES = "deps,bundle,jars,jre,packages,build"
FAILURES = ("oom_kills", "limit_hits", "exited")

env = os.environ.get


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")


def run(*command):
    return subprocess.run(command, capture_output=True, text=True, check=True).stdout.strip()


def docker(host, *args):
    target = env(f"{host}_HOST")
    return ["docker", *(["-H", f"ssh://{target}"] if target else []), *args]


def config_digest(image):
    save = subprocess.Popen(docker("APP", "save", image), stdout=subprocess.PIPE)
    digest = None
    with tarfile.open(fileobj=save.stdout, mode="r|") as archive:
        for member in archive:
            if member.name == "manifest.json":
                config = json.load(archive.extractfile(member))[0]["Config"]
                digest = "sha256:" + re.search("[0-9a-f]{64}", config).group()
    save.stdout.read()
    if save.wait() != 0 or digest is None:
        raise SystemExit(f"could not read the config digest of {image}")
    return digest


def image(name, builds):
    tag = f"bp:{name}"
    found = {
        "id": run(*docker("APP", "image", "inspect", "-f", "{{.Id}}", tag)),
        "config_digest": config_digest(tag),
        "versions": run(*docker("APP", "run", "--rm", "--entrypoint", "cat", tag, "/versions.txt")).splitlines(),
    }
    build = builds.get((name, found["config_digest"]))
    return {**found, "build": build} if build else found


def recorded_builds(pattern=BUILD_LOGS):
    entries = []
    for path in glob.glob(pattern):
        with open(path) as handle:
            entries += [json.loads(line) for line in handle if line.strip()]
    return {(e.pop("name"), e.pop("config_digest")): e for e in sorted(entries, key=lambda e: e["built"])}


def docker_build(*args):
    subprocess.run(docker("APP", "build", "-q", *args, "."), check=True, stdout=subprocess.DEVNULL)


def install_bytes(options):
    with tempfile.TemporaryDirectory() as directory:
        docker_build(*options, "--target", "installed", "--output", f"type=local,dest={directory}")
        with open(os.path.join(directory, "install-bytes")) as handle:
            return int(handle.read())


def build_machine(tag):
    info = json.loads(run(*docker("APP", "info", "--format", "{{json .}}")))
    found = re.search(r"^model name\s*:\s*(.+)$", run(*docker("APP", "run", "--rm", "--entrypoint", "cat", tag, "/proc/cpuinfo")), re.MULTILINE)
    return {
        "server_type": env("BUILD_TYPE") or env("APP_TYPE") or None,
        "cpu": found.group(1) if found else None,
        "cpus": info["NCPU"],
        "arch": info["Architecture"],
        "docker": info["ServerVersion"],
    }


def build(name, *options):
    tag = f"bp:{name}"
    docker_build(*options, "-t", tag)
    began = time.monotonic()
    docker_build(*options, "--no-cache-filter", REBUILT_STAGES, "-t", tag)
    entry = {"seconds": round(time.monotonic() - began, 1), "install_bytes": install_bytes(options)}
    entry = {"name": name, "config_digest": config_digest(tag), "built": now(), **entry, "machine": build_machine(tag)}
    log = env("BUILD_LOG") or BUILD_LOG
    os.makedirs(os.path.dirname(log) or ".", exist_ok=True)
    with open(log, "a") as handle:
        handle.write(json.dumps(entry) + "\n")


def facts(path, name):
    with open(path) as handle:
        build = json.load(handle)["images"].get(name, {}).get("build")
    if build:
        print(f"install_bytes {build['install_bytes']}")
        print(f"build_seconds {build['seconds']}")


def cpu_model(host):
    target = env(f"{host}_HOST")
    command = ["ssh", target, "cat /proc/cpuinfo"] if target else docker(host, "run", "--rm", env("REC_PG_IMAGE"), "cat", "/proc/cpuinfo")
    found = re.search(r"^model name\s*:\s*(.+)$", run(*command), re.MULTILINE)
    return found.group(1) if found else None


def host(name):
    info = json.loads(run(*docker(name, "info", "--format", "{{json .}}")))
    remote = env(f"{name}_HOST")
    return {
        "server_type": env(f"{name}_TYPE") or None,
        "location": env("LOCATION") or None,
        "cpu": cpu_model(name) if remote or name == "APP" else None,
        "cpus": info["NCPU"],
        "kernel": info["KernelVersion"],
        "os": info["OperatingSystem"],
        "docker": info["ServerVersion"],
    }


def start(path, failed):
    database = env("REC_DB")
    images = env("REC_IMAGES", "").split()
    controls = [n for n in images if "control-" in n]
    record = {
        "run": os.path.basename(path).removesuffix(".json"),
        "harness": int(env("REC_HARNESS")),
        "status": "running",
        "script": env("REC_SCRIPT"),
        "command": env("REC_COMMAND"),
        "commit": run("git", "rev-parse", "HEAD"),
        "dirty": bool(run("git", "status", "--porcelain", "--", ".", ":!results")),
        "environment": env("BENCH_ENV"),
        "database": database,
        "rounds": int(env("REC_ROUNDS")),
        "seconds": int(env("REC_SECONDS")),
        "starts": int(env("REC_STARTS")),
        "warmup_seconds": int(env("REC_WARMUP")),
        "connections": int(env("REC_CONNS")),
        "pool": int(env("REC_POOL")),
        "memory_limit": env("REC_MEM"),
        "memory_swap": "0",
        "memory_sampling": {"image": env("REC_SAMPLER_IMAGE"), "interval_ms": 100},
        "app_cpu": env("REC_APP_CPU"),
        "other_versions": "stopped" if env("REC_OTHERS_STOPPED") else "running idle",
        "started": now(),
        "finished": None,
        "hosts": {
            "app": host("APP"),
            "db": host("DB") if database == "postgres" else None,
            "load": host("LOAD"),
        },
        "postgres": None,
        "sqlite_cli": None,
        "oha": {"image": env("REC_OHA_IMAGE"), "version": run(*docker("LOAD", "run", "--rm", env("REC_OHA_IMAGE"), "--version"))},
        "planned": env("REC_PLANNED", "").split(),
        "skipped": env("REC_SKIPPED", "").split(),
        "failed": failed.split(),
        "images": {name: image(name, recorded_builds()) for name in images},
        "control": None if env("REC_NO_CONTROL") else {"release": env("REC_CONTROL"), "implementations": controls},
    }
    if database == "postgres":
        version = run(*docker("DB", "exec", "bp-db", "postgres", "--version"))
        record["postgres"] = {"image": env("REC_PG_IMAGE"), "version": version}
    else:
        record["sqlite_cli"] = run(*docker("APP", "run", "--rm", "bp:sqlite-seed", "sqlite3", "--version"))
    write(path, record)


def readings(tsv):
    with open(tsv) as handle:
        header, *lines = handle.read().splitlines()
    for line in lines:
        cells = line.split("\t")
        if header.startswith("round\t"):
            turn, name, route, metric, value = cells
            yield name, route, metric, turn, float(value)
        else:
            base, experiment, route, turn, side, value = cells
            route, _, metric = route.partition("/")
            if metric:
                used, requests = map(float, value.split())
                yield base if side == "base" else f"{base}.{experiment}", route, metric, turn, used / requests


def summary(tsv):
    values = collections.defaultdict(list)
    failures = []
    for name, route, metric, turn, value in readings(tsv):
        if metric in FAILURES:
            failures.append({"implementation": name, "route": route, "round": int(turn), "reason": metric, "count": int(value)})
        elif metric.endswith("_bytes") or metric in SUMMARISED:
            values[name, route, metric].append(value)
    measured = {}
    for (name, route, metric), xs in values.items():
        measured.setdefault(name, {}).setdefault(route, {})[metric] = {"median": statistics.median(xs), "min": min(xs), "max": max(xs), "rounds": len(xs)}
    return {"measured": measured, "failures": failures}


def summarize(path, status=None, failed=None):
    with open(path) as handle:
        record = json.load(handle)
    record.update(summary(path.removesuffix(".json") + ".tsv"))
    if status:
        broke = [f["implementation"] for f in record["failures"]]
        record.update(status=status, failed=list(dict.fromkeys(failed.split() + broke)), finished=now())
    write(path, record)


def write(path, record):
    with open(path, "w") as handle:
        json.dump(record, handle, indent="\t")
        handle.write("\n")


if __name__ == "__main__":
    {"start": start, "finish": summarize, "summarize": summarize, "build": build, "facts": facts}[sys.argv[1]](*sys.argv[2:])

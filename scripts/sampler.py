"""Samples a container's memory from the host's cgroup v2 tree and /proc. Reads commands on stdin, answers one line each."""
import glob, os, select, statistics, sys, time

CGROUPS = sys.argv[1] if len(sys.argv) > 1 else "/sys/fs/cgroup"
PROC = sys.argv[2] if len(sys.argv) > 2 else "/proc"
INTERVAL = 0.1


def read(path):
    try:
        with open(path) as handle:
            return handle.read()
    except OSError:
        return ""


def table(path):
    return {k: int(v) for k, v in (line.split()[:2] for line in read(path).splitlines())}


def find(container):
    if not container:
        return None
    for pattern in (f"system.slice/docker-{container}.scope", f"docker/{container}", f"**/*{container}*"):
        found = glob.glob(f"{CGROUPS}/{pattern}", recursive=True)
        if found:
            return found[0]
    return None


def resident(pid):
    for line in read(f"{PROC}/{pid}/status").splitlines():
        if line.startswith("VmRSS:"):
            return int(line.split()[1]) * 1024
    return 0


def sample(group):
    rss = sum(resident(pid) for pid in read(f"{group}/cgroup.procs").split()) if group else 0
    current = read(f"{group}/memory.current") if group else ""
    if not rss or not current:
        return None
    return {"rss": rss, "mem": int(current), "anon": table(f"{group}/memory.stat").get("anon", 0)}


def events(group, before):
    found = table(f"{group}/memory.events") if group else {}
    return {name: found.get(name, before.get(name, 0)) for name in ("max", "oom_kill")}


def answer(**values):
    print(" ".join(f"{k}={v}" for k, v in values.items()), flush=True)


class Window:
    def __init__(self, container):
        self.group = find(container)
        self.before = events(self.group, {})
        self.seen = dict(self.before)
        self.samples = []
        self.alive = True
        self.take()

    def take(self):
        taken = sample(self.group)
        self.seen = events(self.group, self.seen)
        if taken:
            self.samples.append(taken)
        else:
            self.alive = False

    def summary(self):
        self.take()
        out = {"alive": int(self.alive), "limit_hits": self.seen["max"] - self.before["max"], "oom_kills": self.seen["oom_kill"] - self.before["oom_kill"]}
        if not self.samples:
            return out
        of = lambda key: [s[key] for s in self.samples]
        middle = lambda key: round(statistics.median(of(key)))
        return out | {
            "load_rss_bytes": middle("rss"), "peak_rss_bytes": max(of("rss")), "min_rss_bytes": min(of("rss")),
            "load_mem_bytes": middle("mem"), "peak_mem_bytes": max(of("mem")), "load_anon_bytes": middle("anon"),
            "samples": len(self.samples),
        }


def now(container):
    group = find(container)
    taken = sample(group)
    if not taken:
        return {"alive": 0}
    return {"alive": 1, "rss_bytes": taken["rss"], "mem_bytes": taken["mem"], "anon_bytes": taken["anon"]}


def total(container):
    group = find(container)
    seen = events(group, {})
    peak = read(f"{group}/memory.peak").strip() if group else ""
    out = {"alive": int(sample(group) is not None), "limit_hits": seen["max"], "oom_kills": seen["oom_kill"]}
    return out | ({"cgroup_peak_bytes": int(peak)} if peak else {})


def main():
    window, due = None, 0
    buffered = b""
    while True:
        if b"\n" not in buffered:
            wait = max(0, due - time.monotonic()) if window else None
            if not select.select([0], [], [], wait)[0]:
                window.take()
                due = time.monotonic() + INTERVAL
                continue
            chunk = os.read(0, 4096)
            if not chunk:
                return
            buffered += chunk
            continue
        line, buffered = buffered.split(b"\n", 1)
        command, _, container = line.decode().partition(" ")
        if command == "ping":
            answer(alive=1)
        elif command == "begin":
            window, due = Window(container), time.monotonic() + INTERVAL
            answer(alive=1)
        elif command == "end":
            answer(**window.summary())
            window = None
        elif command == "now":
            answer(**now(container))
        elif command == "total":
            answer(**total(container))


if __name__ == "__main__":
    main()

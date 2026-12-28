#!/usr/bin/env python3
import argparse
import json
import os
import platform
import shutil
import statistics
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
ROUNDS = 3
MODES = ("cold", "warm", "edit")
LOAD_LIMIT = 6
RUST = "1.101.0"
BLOOD_VERSION = "0.0.23"
BLOOD = os.environ.get("BLOOD", "blood")


def stamp(at=None):
    return datetime.fromtimestamp(at or time.time()).astimezone().isoformat(timespec="seconds")


def output(command, **kwargs):
    return subprocess.run(command, capture_output=True, text=True, **kwargs).stdout


def pressure():
    return int(output(["sysctl", "-n", "kern.memorystatus_vm_pressure_level"]).strip())


def processes():
    rows = []
    for line in output(["ps", "-axo", "pid=,pgid=,pcpu=,command="]).splitlines():
        pid, pgid, cpu, command = line.split(None, 3)
        rows.append((int(pid), int(pgid), float(cpu), command))
    return rows


class Pauses:
    def __init__(self):
        self.rows = []

    def add(self, reason, began):
        self.rows.append({"from": stamp(began), "to": stamp(), "seconds": round(time.time() - began), "reason": reason})


def blockers():
    reasons = []
    if os.getloadavg()[0] >= LOAD_LIMIT:
        reasons.append("load 6 or more")
    if pressure() >= 2:
        reasons.append("memory pressure")
    return reasons


def wait_until_quiet(pauses):
    began, seen = time.time(), set()
    while reasons := blockers():
        seen.update(reasons)
        print(stamp(), "waiting:", ", ".join(reasons), f"load {os.getloadavg()[0]:.2f}", flush=True)
        time.sleep(15)
    if seen:
        pauses.add(", ".join(sorted(seen)), began)


class Watch(threading.Thread):
    def __init__(self):
        super().__init__(daemon=True)
        self.done = threading.Event()
        self.load, self.pressure, self.other_cpu = 0.0, 1, 0.0

    def run(self):
        own = os.getpgrp()
        while True:
            rows = processes()
            self.load = max(self.load, os.getloadavg()[0])
            self.pressure = max(self.pressure, pressure())
            self.other_cpu = max(self.other_cpu, sum(cpu for _, pgid, cpu, _ in rows if pgid != own))
            if self.done.wait(2):
                return


def timed(command, cwd, env):
    watch = Watch()
    load_start, started = os.getloadavg()[0], time.time()
    watch.start()
    began = time.perf_counter()
    done = subprocess.run(command, cwd=cwd, env=env, capture_output=True, text=True)
    seconds = time.perf_counter() - began
    watch.done.set()
    watch.join()
    if done.returncode != 0:
        raise SystemExit(f"{command} failed:\n{done.stdout[-2000:]}{done.stderr[-2000:]}")
    spoiled = []
    if watch.pressure >= 2:
        spoiled.append("memory pressure during the build")
    row = {
        "started": stamp(started),
        "seconds": round(seconds, 2),
        "load_start": round(load_start, 2),
        "load_max": round(watch.load, 2),
        "other_cpu_percent_max": round(watch.other_cpu),
    }
    return row, spoiled


def copy(source, target):
    shutil.copytree(source, target, ignore=shutil.ignore_patterns("target", ".blood"))


def replace(path, old, new):
    text = path.read_text()
    assert text.count(old) == 1, f"{old!r} in {path}"
    path.write_text(text.replace(old, new))


class Rust:
    language = "rust"

    def __init__(self, name, source, package, binary, features, edit_file, edit_text):
        self.name, self.source, self.package, self.binary = name, source, package, binary
        self.features, self.edit_file, self.edit_text = features, edit_file, edit_text

    def command(self):
        return ["cargo", f"+{RUST}", "build", "--release", "--locked", "--offline", *self.features]

    def environment(self, where):
        return {**os.environ, "CARGO_TARGET_DIR": str(where / "target")}

    def prepare(self, work):
        subprocess.run(["cargo", f"+{RUST}", "fetch", "--locked"], cwd=self.source, check=True, capture_output=True)

    def fresh(self, where):
        copy(self.source, where / "src")

    def before_warm(self, where):
        subprocess.run(["cargo", f"+{RUST}", "clean", "--release", "-p", self.package], cwd=where / "src", env=self.environment(where), check=True, capture_output=True)

    def built(self, where):
        return where / "target/release" / self.binary


class Blood:
    language = "blood"

    def __init__(self, name, source, entry, edit_file, edit_text):
        self.name, self.source, self.entry = name, source, entry
        self.edit_file, self.edit_text = edit_file, edit_text

    def command(self):
        return [BLOOD, "build", self.entry, "--lto=full", "-o", "service"]

    def environment(self, where):
        return {**os.environ, "BLOOD_CACHE_DIR": str(where / "cache"), "BLOOD_DAEMON": "0"}

    def prepare(self, work):
        self.template = work / f"{self.name}-fetched"
        copy(self.source, self.template / "src")
        if (self.source / "package.lock").exists():
            subprocess.run([BLOOD, "pkg", "fetch"], cwd=self.template / "src", env=self.environment(self.template), check=True, capture_output=True)

    def fresh(self, where):
        shutil.copytree(self.template, where, dirs_exist_ok=True, symlinks=True)

    def before_warm(self, where):
        (where / "src/service").unlink()

    def built(self, where):
        return where / "src/service"


def programs(work, gateway_repo):
    axum_only = work / "rust-axum-only-source"
    copy(REPO / "rust", axum_only)
    manifest = axum_only / "Cargo.toml"
    replace(manifest, 'ntex = { version = "4.13", features = ["tokio"] }\n', "")
    (axum_only / "src/bin/ntex.rs").unlink()
    subprocess.run(["cargo", f"+{RUST}", "metadata", "--format-version", "1"], cwd=axum_only, check=True, capture_output=True)
    bookshop = ["--no-default-features", "--features", "postgres mimalloc", "--bin", "axum"]
    marker = "no upstream could answer"
    return [
        Blood("bookshop-blood", REPO / "blood", "shop.postgres.main", "src/api.blood", "Not found"),
        Rust("bookshop-rust-axum", REPO / "rust", "benchplease", "axum", bookshop, "src/lib.rs", "Not found"),
        Rust("bookshop-rust-axum-without-ntex", axum_only, "benchplease", "axum", bookshop, "src/lib.rs", "Not found"),
        Blood("gateway-blood", gateway_repo / "gateway-blood", "gateway.main", "proxy.blood", marker),
        Rust("gateway-rust", gateway_repo / "gateway-rs", "gateway", "gateway", [], "src/proxy.rs", marker),
    ]


def one_round(program, number, work, pauses, discarded):
    while True:
        where = work / f"{program.name}-{number}"
        shutil.rmtree(where, ignore_errors=True)
        where.mkdir()
        program.fresh(where)
        rows, spoiled = [], []
        for mode in MODES:
            if mode == "warm":
                program.before_warm(where)
            if mode == "edit":
                replace(where / "src" / program.edit_file, program.edit_text, f"{program.edit_text} {number}")
            wait_until_quiet(pauses)
            row, spoiled = timed(program.command(), where / "src", program.environment(where))
            row = {"program": program.name, "mode": mode, "round": number, **row}
            print(json.dumps(row), flush=True)
            if spoiled:
                discarded.append({**row, "reasons": spoiled})
                break
            row["binary_bytes"] = program.built(where).stat().st_size
            rows.append(row)
        shutil.rmtree(where)
        if not spoiled:
            return rows


def versions(gateway_repo):
    return {
        "blood": output([BLOOD, "--version"]).strip(),
        "clang": output(["clang", "--version"]).splitlines()[0],
        "rustc": output(["rustc", f"+{RUST}", "--version"]).strip(),
        "cargo": output(["cargo", f"+{RUST}", "--version"]).strip(),
        "bench_please_commit": output(["git", "rev-parse", "HEAD"], cwd=REPO).strip(),
        "gateway_commit": output(["git", "rev-parse", "HEAD"], cwd=gateway_repo).strip(),
    }


def machine():
    return {
        "cpu": output(["sysctl", "-n", "machdep.cpu.brand_string"]).strip(),
        "cpus": os.cpu_count(),
        "memory_bytes": int(output(["sysctl", "-n", "hw.memsize"])),
        "os": f"macOS {platform.mac_ver()[0]}",
        "arch": platform.machine(),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("out", type=Path, help="result path without extension")
    parser.add_argument("--gateway-repo", type=Path, required=True, help="clone of github.com/keonik/private-ai-stack")
    args = parser.parse_args()
    if BLOOD_VERSION not in output([BLOOD, "--version"]):
        sys.exit(f"{BLOOD} is not Blood {BLOOD_VERSION}; set BLOOD to that binary")
    work = Path(tempfile.mkdtemp(prefix="build-times."))
    try:
        measure(args, work)
    finally:
        shutil.rmtree(work, ignore_errors=True)


def measure(args, work):
    listed = programs(work, args.gateway_repo)
    for program in listed:
        program.prepare(work)
    result = {"machine": machine(), "versions": versions(args.gateway_repo)}
    result["commands"] = {p.name: " ".join(p.command()) for p in listed}
    pauses, discarded, rows = Pauses(), [], []
    wait_until_quiet(pauses)
    result["started"], result["load_at_start"] = stamp(), [round(x, 2) for x in os.getloadavg()]
    for number in range(1, ROUNDS + 1):
        for program in listed if number % 2 else listed[::-1]:
            rows += one_round(program, number, work, pauses, discarded)
    result["finished"], result["load_at_end"] = stamp(), [round(x, 2) for x in os.getloadavg()]
    result["pauses"], result["discarded"] = pauses.rows, discarded
    result["median_seconds"] = {
        p.name: {m: round(statistics.median(r["seconds"] for r in rows if r["program"] == p.name and r["mode"] == m), 2) for m in MODES}
        for p in listed
    }
    result["runs"] = rows
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.with_suffix(".json").write_text(json.dumps(result, indent="\t") + "\n")
    columns = ["round", "program", "mode", "seconds", "started", "load_start", "load_max", "other_cpu_percent_max", "binary_bytes"]
    args.out.with_suffix(".tsv").write_text("".join("\t".join(str(r[c]) for c in columns) + "\n" for r in [dict(zip(columns, columns)), *rows]))
    print(json.dumps(result["median_seconds"], indent=2))


if __name__ == "__main__":
    main()

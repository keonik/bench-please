#!/usr/bin/env python3
import argparse
import json
import os
import platform
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
CYCLES = 5
RUST = "1.101.0"
BLOOD_VERSION = "0.0.23"
BLOOD = Path(os.environ.get("BLOOD", Path.home() / ".blood/toolchains/v0.0.23/blood"))
GATEWAY_COMMIT = "90f857c"
EEL_RUST = "v0.8.0"
EEL_BLOOD = "76e622d09de56713935c5e2c181d1af9596b5933"


def output(command, **kwargs):
    done = subprocess.run(command, capture_output=True, text=True, **kwargs)
    if done.returncode != 0:
        raise SystemExit(f"{command} failed:\n{done.stdout[-3000:]}{done.stderr[-3000:]}")
    return done.stdout


def size(*paths):
    du, apparent, files, seen = 0, 0, 0, set()
    for path in paths:
        if not path.exists():
            continue
        du += int(output(["du", "-sk", str(path)]).split()[0]) * 1024
        found = [path] if path.is_file() else (Path(root) / name for root, dirs, names in os.walk(path) for name in names + [d for d in dirs if os.path.islink(os.path.join(root, d))])
        for file in found:
            info = file.lstat()
            files += 1
            if (info.st_dev, info.st_ino) not in seen:
                seen.add((info.st_dev, info.st_ino))
                apparent += info.st_size
    return {"du_bytes": du, "apparent_bytes": apparent, "files": files}


def minus(total, part):
    return {key: total[key] - part[key] for key in total}


def plus(*parts):
    return {key: sum(part[key] for part in parts) for key in parts[0]}


def children(path):
    if not path.is_dir():
        return {}
    return {child.name: size(child) for child in sorted(path.iterdir())}


class Project:
    def __init__(self, name, work, source, edit_file, edit_text, build_in="."):
        self.name, self.source, self.edit_file, self.edit_text = name, source, edit_file, edit_text
        self.root = work / name
        self.build_in = build_in
        self.edits = 0

    def fresh(self, label):
        self.where = self.root / label
        self.where.mkdir(parents=True)
        for name in ("home", "tmp"):
            (self.where / name).mkdir()
        shutil.copytree(self.source, self.where / "src", ignore=shutil.ignore_patterns("target", ".blood", "out"))
        output(["git", "init", "-q", str(self.where / "src")])
        self.baseline = size(self.where / "src")
        self.edits = 0

    def edit(self):
        path = self.where / "src" / self.edit_file
        old = f"{self.edit_text} {self.edits}" if self.edits else self.edit_text
        self.edits += 1
        text = path.read_text()
        assert text.count(old) == 1, f"{old!r} in {path}"
        path.write_text(text.replace(old, f"{self.edit_text} {self.edits}"))

    def measure(self, binary):
        downloads = size(*self.download_paths())
        build = plus(self.build_size(downloads), minus(size(self.where / "src"), self.baseline))
        elsewhere = size(*self.elsewhere())
        row = {"downloads": downloads, "build": build, "elsewhere": elsewhere, "total": plus(downloads, build, elsewhere)}
        row["binary"] = size(self.where / "src" / self.build_in / binary) if not binary.is_absolute() else size(binary)
        row["breakdown"] = self.breakdown()
        return row

    def cycle(self, profile):
        self.compile(profile)
        steps = [{"step": "clean", **self.measure(self.binary_of(profile))}]
        for number in range(1, CYCLES + 1):
            self.edit()
            self.compile(profile)
            steps.append({"step": f"edit {number}", **self.measure(self.binary_of(profile))})
        print(self.name, profile, [s["total"]["du_bytes"] for s in steps], flush=True)
        return steps


class Rust(Project):
    language = "rust"

    def __init__(self, name, work, source, edit_file, edit_text, binary, features=()):
        super().__init__(name, work, source, edit_file, edit_text)
        self.binary, self.features = binary, list(features)
        self.profiles = {"release": ["--release"], "debug": []}
        self.standalone = ["debug"]
        self.downloaded = False

    def fresh(self, label, cargo_home=None):
        super().fresh(label)
        self.cargo_home = cargo_home or self.where / "cargo-home"
        self.downloaded = cargo_home is not None

    def environment(self):
        return {**os.environ, "CARGO_HOME": str(self.cargo_home), "CARGO_TARGET_DIR": str(self.where / "target"), "TMPDIR": str(self.where / "tmp")}

    def command(self, profile):
        return ["cargo", f"+{RUST}", "build", *self.profiles[profile], "--locked", *self.features]

    def compile(self, profile):
        offline = ["--offline"] if self.downloaded else []
        output([*self.command(profile), *offline], cwd=self.where / "src", env=self.environment())
        self.downloaded = True

    def binary_of(self, profile):
        return self.where / "target" / profile / self.binary

    def download_paths(self):
        return [self.cargo_home / "registry", self.cargo_home / "git"]

    def build_size(self, downloads):
        return size(self.where / "target")

    def elsewhere(self):
        rest = [p for p in self.cargo_home.iterdir() if p.name not in ("registry", "git")] if self.cargo_home.is_relative_to(self.where) else []
        return [*rest, self.where / "home", self.where / "tmp"]

    def breakdown(self):
        target = self.where / "target"
        return {
            "cargo_home": children(self.cargo_home),
            "registry": children(self.cargo_home / "registry"),
            **{f"target/{p}": children(target / p) for p in ("release", "debug") if (target / p).is_dir()},
        }


class Blood(Project):
    language = "blood"

    def __init__(self, name, work, source, edit_file, edit_text, entry, release_flags, binary="service", build_in=".", generate=None):
        super().__init__(name, work, source, edit_file, edit_text, build_in)
        self.entry, self.binary, self.generate = entry, binary, generate
        self.profiles = {"release": release_flags, "default": [], "dev": ["--dev"]}
        self.standalone = ["default", "dev"]

    def fresh(self, label):
        super().fresh(label)
        directory = self.where / "src" / self.build_in
        self.fetched = (directory / "package.lock").exists()
        if self.fetched:
            output([str(BLOOD), "pkg", "fetch"], cwd=directory, env=self.environment())
        if self.generate:
            output(["python3", "-I", str(directory / self.generate)], env=self.environment())

    def environment(self):
        kept = {key: value for key, value in os.environ.items() if not key.startswith("BLOOD_")}
        return {**kept, "HOME": str(self.where / "home"), "TMPDIR": str(self.where / "tmp"), "BLOOD_CACHE_DIR": str(self.where / "cache"), "BLOOD_DAEMON": "0", "BLOOD_TOOLCHAIN": "local"}

    def command(self, profile):
        return [str(BLOOD), "build", self.entry, *self.profiles[profile], "-o", str(self.binary_of(profile))]

    def binary_of(self, profile):
        return Path(self.binary if profile == "release" else f"{self.binary}-{profile}")

    def compile(self, profile):
        directory = self.where / "src" / self.build_in
        (directory / self.binary).parent.mkdir(exist_ok=True)
        output(self.command(profile), cwd=directory, env=self.environment())

    def download_paths(self):
        return [self.where / "cache/v1/pkgs"]

    def build_size(self, downloads):
        return minus(size(self.where / "cache"), downloads)

    def elsewhere(self):
        return [self.where / "home", self.where / "tmp"]

    def breakdown(self):
        cache = self.where / "cache"
        return {"cache": children(cache), "cache/v1": children(cache / "v1"), "source_dir": children(self.where / "src" / self.build_in)}


def archive(repo, commit, target, *paths):
    target.mkdir(parents=True)
    data = subprocess.run(["git", "-C", str(repo), "archive", commit, *paths], capture_output=True, check=True).stdout
    subprocess.run(["tar", "-x", "-C", str(target)], input=data, check=True)
    return target


def projects(work, gateway, eel):
    sources = work / "sources"
    bench = archive(REPO, "HEAD", sources / "bench", "blood", "rust")
    gate = archive(gateway, GATEWAY_COMMIT, sources / "gateway", "gateway-blood", "gateway-rs")
    eel_rust = archive(eel, EEL_RUST, sources / "eel-rust")
    eel_blood = archive(eel, EEL_BLOOD, sources / "eel-blood", "blood", "assets")

    axum_only = sources / "rust-axum-only"
    shutil.copytree(bench / "rust", axum_only)
    manifest = axum_only / "Cargo.toml"
    line = 'ntex = { version = "4.13", features = ["tokio"] }\n'
    assert manifest.read_text().count(line) == 1
    manifest.write_text(manifest.read_text().replace(line, ""))
    (axum_only / "src/bin/ntex.rs").unlink()
    pruning_home = work / "pruning-cargo-home"
    output(["cargo", f"+{RUST}", "metadata", "--format-version", "1"], cwd=axum_only, env={**os.environ, "CARGO_HOME": str(pruning_home)})
    shutil.rmtree(pruning_home)

    bookshop = ["--no-default-features", "--features", "postgres mimalloc", "--bin", "axum"]
    marker = "no upstream could answer"
    return [
        Blood("bookshop-blood", work, bench / "blood", "src/api.blood", "Not found", "shop.postgres.main", ["--lto=full"]),
        Rust("bookshop-rust", work, bench / "rust", "src/lib.rs", "Not found", "axum", bookshop),
        Rust("bookshop-rust-without-ntex", work, axum_only, "src/lib.rs", "Not found", "axum", bookshop),
        Blood("gateway-blood", work, gate / "gateway-blood", "proxy.blood", marker, "gateway.main", ["--lto=full"]),
        Rust("gateway-rust", work, gate / "gateway-rs", "src/proxy.rs", marker, "gateway"),
        Blood("eel-blood", work, eel_blood, "blood/src/pie.blood", "not a pie chart", "eel.main", [], "out/eel", "blood", "gen_font.py"),
        Rust("eel-rust", work, eel_rust, "src/pie/parse.rs", "not a pie chart", "eel"),
    ]


def measure(project):
    project.fresh("both")
    result = {"language": project.language, "commands": {p: " ".join(project.command(p)).replace(str(BLOOD), "blood").replace(str(project.where / "src"), "") for p in project.profiles}}
    result["release"] = project.cycle("release")
    same = "debug" if project.language == "rust" else "default"
    result["then_default"] = project.cycle(same)
    cargo_home = getattr(project, "cargo_home", None)
    for profile in project.standalone:
        if project.language == "rust":
            project.fresh(f"only-{profile}", cargo_home)
        else:
            project.fresh(f"only-{profile}")
        result[f"only_{profile}"] = project.cycle(profile)
    shutil.rmtree(project.root)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("out", type=Path)
    parser.add_argument("--work", type=Path, required=True)
    parser.add_argument("--gateway-repo", type=Path, required=True)
    parser.add_argument("--eel-repo", type=Path, required=True)
    parser.add_argument("--only", nargs="*")
    args = parser.parse_args()
    if BLOOD_VERSION not in output([str(BLOOD), "--version"]):
        sys.exit(f"{BLOOD} is not Blood {BLOOD_VERSION}; set BLOOD to that binary")
    work = args.work.resolve()
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    try:
        sysroot = output(["rustc", f"+{RUST}", "--print", "sysroot"]).strip()
        result = {
            "started": datetime.now().astimezone().isoformat(timespec="seconds"),
            "machine": {"cpu": output(["sysctl", "-n", "machdep.cpu.brand_string"]).strip(), "os": f"macOS {platform.mac_ver()[0]}", "arch": platform.machine()},
            "versions": {
                "blood": output([str(BLOOD), "--version"]).strip(),
                "clang": output(["clang", "--version"]).splitlines()[0],
                "rustc": output(["rustc", f"+{RUST}", "--version"]).strip(),
                "cargo": output(["cargo", f"+{RUST}", "--version"]).strip(),
                "bench_please_commit": output(["git", "rev-parse", "HEAD"], cwd=REPO).strip(),
                "gateway_commit": output(["git", "rev-parse", GATEWAY_COMMIT], cwd=args.gateway_repo).strip(),
                "eel_rust_commit": output(["git", "rev-parse", f"{EEL_RUST}^{{commit}}"], cwd=args.eel_repo).strip(),
                "eel_blood_commit": EEL_BLOOD,
            },
            "toolchains_not_counted": {"rust": size(Path(sysroot)), "blood": size(BLOOD.parent)},
            "projects": {},
        }
        for project in projects(work, args.gateway_repo, args.eel_repo):
            if not args.only or project.name in args.only:
                result["projects"][project.name] = measure(project)
        result["finished"] = datetime.now().astimezone().isoformat(timespec="seconds")
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent="\t") + "\n")
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()

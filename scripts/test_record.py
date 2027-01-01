import contextlib
import io
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import record

ROOT = Path(__file__).resolve().parent.parent


def entry(name, digest, built, seconds):
    return {"name": name, "config_digest": digest, "built": built, "seconds": seconds, "install_bytes": 5, "machine": {"server_type": "ccx13"}}


class RecordedBuilds(unittest.TestCase):
    def test_the_newest_build_of_the_same_image_wins_across_logs(self):
        with tempfile.TemporaryDirectory() as directory:
            Path(directory, "builds-a.jsonl").write_text(json.dumps(entry("go", "sha256:1", "2026-01-02T00:00:00+00:00", 20)) + "\n")
            Path(directory, "builds.jsonl").write_text(json.dumps(entry("go", "sha256:1", "2026-01-01T00:00:00+00:00", 10)) + "\n")
            found = record.recorded_builds(f"{directory}/builds*.jsonl")
        self.assertEqual(found[("go", "sha256:1")]["seconds"], 20)
        self.assertNotIn(("go", "sha256:2"), found)

    def test_an_image_that_was_not_the_one_timed_has_no_build(self):
        builds = {("go", "sha256:1"): {"seconds": 20}}
        with mock.patch.object(record, "config_digest", return_value="sha256:2"), mock.patch.object(record, "run", return_value="x"):
            self.assertNotIn("build", record.image("go", builds))
        with mock.patch.object(record, "config_digest", return_value="sha256:1"), mock.patch.object(record, "run", return_value="x"):
            self.assertEqual(record.image("go", builds)["build"], {"seconds": 20})


class Build(unittest.TestCase):
    def test_the_build_that_is_timed_reuses_no_dependency_or_build_stage(self):
        calls = []
        with tempfile.TemporaryDirectory() as directory, mock.patch.dict(os.environ, {"BUILD_LOG": f"{directory}/builds.jsonl"}), \
                mock.patch.object(record, "docker_build", side_effect=lambda *args: calls.append(args)), \
                mock.patch.object(record, "install_bytes", return_value=7), mock.patch.object(record, "config_digest", return_value="sha256:1"), \
                mock.patch.object(record, "build_machine", return_value={"server_type": "ccx13"}):
            record.build("go", "-f", "docker/go.Dockerfile")
            written = json.loads(Path(directory, "builds.jsonl").read_text())
        self.assertNotIn("--no-cache-filter", calls[0])
        self.assertIn("--no-cache-filter", calls[1])
        self.assertEqual((written["name"], written["install_bytes"], written["machine"]), ("go", 7, {"server_type": "ccx13"}))

    def test_every_version_dockerfile_can_be_timed_and_counted(self):
        rebuilt = record.REBUILT_STAGES.split(",")
        for path in sorted((ROOT / "docker").glob("*.Dockerfile")):
            if path.name == "sqlite-seed.Dockerfile":
                continue
            text = path.read_text()
            stages = [line.split()[-1] for line in text.splitlines() if line.startswith("FROM ") and " AS " in line]
            self.assertIn("installed", stages, path.name)
            self.assertIn("build" if path.name != "java.Dockerfile" else "jars", [s for s in stages if s in rebuilt], path.name)
            self.assertNotIn("type=cache", text, path.name)


class Facts(unittest.TestCase):
    def facts(self, image):
        with tempfile.TemporaryDirectory() as directory:
            run = Path(directory, "run.json")
            run.write_text(json.dumps({"images": {"go": image}}))
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                record.facts(str(run), "go")
            return out.getvalue().splitlines()

    def test_a_recorded_build_becomes_two_readings_and_an_unrecorded_one_none(self):
        self.assertEqual(self.facts({"build": {"install_bytes": 0, "seconds": 12.5}}), ["install_bytes 0", "build_seconds 12.5"])
        self.assertEqual(self.facts({}), [])

    def test_both_readings_are_summarised(self):
        with tempfile.TemporaryDirectory() as directory:
            tsv = Path(directory, "run.tsv")
            tsv.write_text("round\tversion\troute\tmetric\tvalue\n3\tgo\tidle\tinstall_bytes\t7\n3\tgo\tidle\tbuild_seconds\t12.5\n")
            measured = record.summary(str(tsv))["measured"]["go"]["idle"]
        self.assertEqual((measured["install_bytes"]["median"], measured["build_seconds"]["median"]), (7, 12.5))


@unittest.skipUnless(shutil.which("find") and subprocess.run(["find", "--version"], capture_output=True).returncode == 0, "needs GNU find")
class InstalledBytes(unittest.TestCase):
    def count(self, *args):
        return subprocess.run(["sh", str(ROOT / "docker/installed.sh"), *args], capture_output=True, text=True)

    def test_file_sizes_are_summed_once_per_file_and_exclusions_apply(self):
        with tempfile.TemporaryDirectory() as directory:
            Path(directory, "a").write_bytes(b"x" * 100)
            os.link(Path(directory, "a"), Path(directory, "same"))
            Path(directory, "b.nupkg").write_bytes(b"x" * 1000)
            self.assertEqual(self.count(directory, "!", "-name", "*.nupkg").stdout, "100\n")
            self.assertEqual(self.count(directory).stdout, "1100\n")

    def test_a_missing_directory_fails_instead_of_counting_zero(self):
        self.assertNotEqual(self.count("/no/such/directory").returncode, 0)


if __name__ == "__main__":
    unittest.main()

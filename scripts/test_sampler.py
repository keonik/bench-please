import pathlib, subprocess, sys, tempfile, unittest

SAMPLER = pathlib.Path(__file__).with_name("sampler.py")


class Container:
    def __init__(self, root):
        self.group = root / "cgroup" / "docker" / "abc"
        self.proc = root / "proc"
        self.group.mkdir(parents=True)
        self.set(rss_kb=1000, current=5_000_000)

    def set(self, rss_kb, current, limit_hits=0, pid="7"):
        status = self.proc / pid / "status"
        status.parent.mkdir(parents=True, exist_ok=True)
        status.write_text(f"Name:\tservice\nVmRSS:\t{rss_kb} kB\n")
        (self.group / "cgroup.procs").write_text(f"{pid}\n")
        (self.group / "memory.current").write_text(f"{current}\n")
        (self.group / "memory.stat").write_text("anon 4096\nfile 8192\n")
        (self.group / "memory.events").write_text(f"low 0\nmax {limit_hits}\noom_kill 0\n")
        (self.group / "memory.peak").write_text("9000000\n")


class SamplerTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = pathlib.Path(directory.name)
        self.container = Container(root)
        self.sampler = subprocess.Popen([sys.executable, str(SAMPLER), str(root / "cgroup"), str(self.container.proc)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.addCleanup(self.sampler.communicate)

    def ask(self, command):
        self.sampler.stdin.write(command + "\n")
        self.sampler.stdin.flush()
        return {k: int(v) for k, v in (pair.split("=") for pair in self.sampler.stdout.readline().split())}

    def test_a_window_reports_the_peak_and_limit_hits_inside_it(self):
        self.container.set(rss_kb=1000, current=5_000_000, limit_hits=2)
        self.ask("begin abc")
        self.container.set(rss_kb=3000, current=7_000_000, limit_hits=5)
        found = self.ask("end abc")
        self.assertEqual((found["alive"], found["peak_rss_bytes"], found["min_rss_bytes"], found["peak_mem_bytes"], found["limit_hits"]), (1, 3072000, 1024000, 7000000, 3))

    def test_a_container_that_vanishes_is_reported_dead_with_what_was_seen(self):
        self.ask("begin abc")
        (self.container.group / "cgroup.procs").write_text("")
        found = self.ask("end abc")
        self.assertEqual((found["alive"], found["peak_rss_bytes"]), (0, 1024000))

    def test_an_unknown_container_is_dead_and_measures_nothing(self):
        self.assertEqual(self.ask("now missing"), {"alive": 0})

    def test_the_total_carries_the_high_water_mark(self):
        self.assertEqual(self.ask("total abc")["cgroup_peak_bytes"], 9000000)


if __name__ == "__main__":
    unittest.main()

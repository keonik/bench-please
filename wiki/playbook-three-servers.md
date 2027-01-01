---
type: playbook
summary: "Run the service, the database and the load generator on three separate servers."
status: active
date: 2026-12-16
---

# Run it on three servers

Separate machines stop the load generator and the database from competing with the service. Written 2026-12-16 at `keonik/bench-please@5966aba`, updated 2026-12-18 after the one-core runs.

## What you need

- Three Linux servers on one private network, with dedicated CPUs, all the same CPU type. Four CPUs each is enough.
- Docker and curl on each. The SSH user must be able to run `docker` without sudo.
- **A firewall that closes the database and service ports to the internet.** The benchmark's Postgres accepts anyone without a password.
  It listens only on the private address you give it, but don't rely on that alone.
- SSH keys set up from the machine you run the script on. It opens many short connections, so reuse them:

```
# ~/.ssh/config
Host bench-*
  ControlMaster auto
  ControlPath ~/.ssh/%C
  ControlPersist 10m
```

## Run it

```sh
export APP_HOST=ubuntu@bench-app DB_HOST=ubuntu@bench-db LOAD_HOST=ubuntu@bench-load   # how you reach them
export APP_IP=10.0.0.10 DB_IP=10.0.0.11                                               # how they reach each other
export BENCH_ENV=hetzner-ccx-hel1 APP_TYPE=ccx13 DB_TYPE=ccx23 LOAD_TYPE=ccx13 LOCATION=hel1
./bench.sh
./bench.sh --db sqlite      # DB_HOST isn't used
./tries.sh
```

| Setting | Default on servers | Meaning |
|---|---|---|
| `APP_CPU` | `1` | The one CPU the service is pinned to. CPU 0 is left for the system |
| `DB_CPUS`, `LOAD_CPUS` | all | CPUs for Postgres and the load generator |
| `APP_PORT`, `DB_PORT` | `8080`, `5432` | Change them if something already uses these. Each version gets its own port, so leave 20 free from `APP_PORT` up |
| `CONNS`, `POOL`, `MEM` | `64`, `10`, `512m` | Client connections, database connections, memory limit |

Images are built on the app server. Everything the script creates is named `bp-*` and removed at the end, except the images.

Keep the server types (CCX13 service, CCX23 database, CCX13 load), location and OS the same between sessions, or give the session a new environment id.

## Check before trusting the numbers

- The service should be the bottleneck: its CPU close to 100%, the other two servers with room to spare.
- The 95% ranges should be a few percent wide. The report prints them.

## Lessons from the one-core runs (2026-12-18)

- **Build the images elsewhere.** `.github/workflows/images.yml` builds every version for x86-64 on GitHub's runners, runs `smoke.sh` on each, and keeps the images as artifacts
  (`gh run download`). On the app server, `zstd -dc images-x.tar.zst | docker load`, then `./bench.sh --no-build`.
  Each artifact also holds `results/builds-<dockerfile>.jsonl`: put those files in `results/` of the checkout that runs `bench.sh`, or the run records no
  build time or install size. Building Perry from source alone takes about 45 minutes there.
- **Hetzner layout** (project limit: 8 dedicated vCPUs at once): Postgres run = service CCX13, database CCX23, load generator CCX13. SQLite run = service CCX13 and load generator CCX13 (delete the database server first). One private network, one firewall that only opens SSH from your IP.
- **Every turn records the CPU of all machines:** `app_cpu_us`, `db_cpu_us` and `load_cpu_us` (the load server's busy time from `/proc/stat`). `report.py` prints the sanity-check tables from them.
- **A full Postgres run takes about 6 hours:** the memory phase (three starts, 15 s warm-up per route) about 1 h 45 min, then about 17 minutes per round for 24 versions. SQLite, 20 versions, took about 3 h 5 min.
- **Run it detached** (`nohup`, with its own session). A tool or terminal time limit that kills the script mid-run leaves the containers up and a half-written file. `./bench.sh --no-memory` restarts a run without the memory phase;
  append the memory rows from the earlier file to the new one before `report.py`.

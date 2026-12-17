---
type: playbook
summary: "Run the service, the database and the load generator on three separate servers."
status: active
date: 2026-12-16
---

# Run it on three servers

Separate machines stop the load generator and the database from competing with the service. Written 2026-12-16 at `keonik/bench-please@5966aba`.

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

## Check before trusting the numbers

- The service should be the bottleneck: its CPU close to 100%, the other two servers with room to spare.
- The 95% ranges should be a few percent wide. The report prints them.

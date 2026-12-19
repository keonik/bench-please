---
type: decision
summary: "Harness: how the scripts keep one service from affecting another, and what the CPU sanity check expects."
status: active
date: 2026-12-19
---

# Harness choices that look like details

Recorded 2026-12-19 from comments deleted at `keonik/bench-please@c1118bf`.

- **`sql` runs inside the database container** (`lib.sh`), over the container's own socket, so it can't reach another Postgres on the machine.
- **Parity plays the whole request sequence on each service on its own** (`parity.sh`), so writes made to one never change what the other sees.
- **`load_cpu`** (`lib.sh`) is the busy time of the whole load-generator machine from `/proc/stat`: user, nice, system, irq and softirq, with
  steal left out. Only the load generator runs there, so this is its CPU plus a little for Docker. It is 0 when everything runs on one machine.
- **Sanity check in `report.py`:** CPUs in use while a turn ran, computed as CPU µs per request × requests per second. The service should be
  near 1.0, and the database and load generator should have room. It needs a run that recorded `load_cpu_us` (a load generator on its own server).

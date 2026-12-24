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

## The conformance suite

**2026-12-24:** `parity.sh <image>` holds one version to recorded answers (`conformance/cases.txt`, `conformance/expected.txt`, re-recorded with
`--record`), where it used to compare two versions on 40 requests. It also checks that a write reaches the database with `updated_at` in
milliseconds, that a changed row shows on the next request, that 128 requests in flight succeed within `POOL` connections, and that a database
failure is a 500 the service survives.

Rules it enforces that are easy to miss: paths and JSON keys are case-sensitive, the query string is ignored, an empty path segment is a 404, and
a review body is a JSON object with nothing after it. Not checked: reconnecting after a database restart, which `rust/` does not do.

The new cases failed versions that had passed the old check, all fixed the same day ([PR 11](https://github.com/keonik/bench-please/pull/11)):

| Versions | What they answered |
|---|---|
| Go `net/http` and Fiber | 200 for `{"Rating":5,...}`; a redirect for `//` (`net/http`); 200 for `/Health` (Fiber) |
| Rust axum | 200 for `/genre//books` |
| The `node:http` and `Deno.serve` TypeScript routers | 400 for a query string; 200 for `/genre//books` |
| C# | 200 for `/Health` |
| Java | 200 for `/genre//books`, and for text after a review's JSON |

The server results of 18 December 2026 were measured before these fixes, which touch routing and the review write. They were not measured again.

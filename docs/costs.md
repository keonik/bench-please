# What the paid runs cost

One line per rented-server run of the [API benchmark](api-benchmark.md); the other projects' runs are not listed here. Hours are per server. "Unknown" means nothing in the repository records it.

| Date (2026) | Provider | Servers | Hours | Approximate cost | Measured |
|---|---|---|---|---|---|
| 18 December | Hetzner Cloud, hel1 | 2 × CCX13, 1 × CCX23 | unknown | unknown | First Postgres run, 4 turns, superseded ([data](../results/2026-12-18-0327-postgres-x86_64.tsv)) |
| 18 December | Hetzner Cloud, hel1 | 1 × CCX23, 2 × CCX13 | CCX23 5.6, CCX13 10.8 | €4.6 ([as recorded](https://github.com/keonik/bench-please/pull/5)) | Every version on Postgres and SQLite, and the SQLite experiments |
| 23 December | Hetzner Cloud, hel1 | 1 × CCX23, 2 × CCX13 | CCX23 0.23, CCX13 0.4 | $0.27 (list price, each server billed a full hour) | Blood only, on Postgres and SQLite |
| 26 December | Hetzner Cloud, hel1 | 2 × CCX13, 1 × CCX23, 1 × CX23 (driver) | CCX13 12, CCX23 4, CX23 6 (billed hours, including replaced servers) | about €1.45 (list price) | Every version on Postgres and SQLite, 5 turns ([Postgres](../results/2026-12-26-1024-postgres-x86_64.tsv), [SQLite](../results/2026-12-26-1245-sqlite-x86_64.tsv)) |

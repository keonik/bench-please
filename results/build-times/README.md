# Build times: Blood 0.0.23 against Rust 1.101.0

Measured 28 December 2026, 03:10 to 03:18 EST, for Short 08. Median of 3 release builds, seconds of wall time, lower is better.

| Program | Build | Blood | Rust | Gap |
|---|---|---|---|---|
| Bookshop, as this repo builds it | cold | 12.36 | 20.07 | Rust takes 62% longer |
| | warm | 9.51 | 6.81 | Blood takes 40% longer |
| | after a one-line edit | 10.28 | 6.77 | Blood takes 52% longer |
| Bookshop, `ntex` removed from Rust | cold | 12.36 | 11.31 | Blood takes 9% longer |
| | warm | 9.51 | 6.73 | Blood takes 41% longer |
| | after a one-line edit | 10.28 | 6.77 | Blood takes 52% longer |
| Gateway | cold | 3.59 | 15.01 | Rust takes 4.2x as long |
| | warm | 2.61 | 8.66 | Rust takes 3.3x as long |
| | after a one-line edit | 2.80 | 8.72 | Rust takes 3.1x as long |

| Binary, bytes | Blood | Rust | Gap |
|---|---|---|---|
| Bookshop | 2,187,604 | 1,317,520 | Blood is 66% larger |
| Gateway | 683,156 | 2,166,000 | Rust is 3.2x the size |

**Lookup CPU**, from the [26 December server run](../2026-12-26-1024-postgres-x86_64.tsv), not rerun (route `book`, `app_cpu_us`, median of 5): Blood 61.39 µs, Rust (axum) 28.17 µs.
Blood uses 2.2x the CPU. That run was on Linux x86-64; these builds are on macOS arm64.

## Read before quoting

- **The bookshop cold result depends on `ntex`.** `rust/Cargo.toml` holds both Rust servers, and `ntex` is not optional, so building the axum server also compiles `ntex`.
  It adds 8.8 s to the 20.07 s. Without it, Blood has no cold-build lead on the bookshop.
- **The gateway is a different program:** no database, and a hand-written HTTP parser on the Blood side ([its report](https://github.com/keonik/private-ai-stack/blob/90f857cd6c0872c782d5f3c0390c2a0adb5c8133/gateway-bench/README.md)).
- Rust keeps integer overflow checks off in the bookshop and on in the gateway. Blood release builds keep them on.

## What each build means

| Build | Blood | Rust |
|---|---|---|
| Cold | Empty `BLOOD_CACHE_DIR` holding only the fetched packages | Empty target directory, crates already downloaded |
| Warm | Output deleted, compiler cache kept, source unchanged | `cargo clean --release -p <own package>`: dependencies stay built |
| Edit | One string literal changed in the program's own source, then built on top of the warm build | The same |

Downloads are not timed. The operating system's file cache was not dropped (that needs root), so "cold" means cold compiler caches. `BLOOD_DAEMON=0`.

## The gateway on Blood 0.0.23

It builds with no source change. The 0.0.23 build and the Rust build each passed all 38 checks of
[`gateway-bench/parity.py`](https://github.com/keonik/private-ai-stack/blob/90f857cd6c0872c782d5f3c0390c2a0adb5c8133/gateway-bench/parity.py),
run before the timed builds on separate builds of the same source and compilers. Its speed and memory were not measured again.

The earlier figures were 3.4 s (Blood 0.0.19) and 15.2 s (Rust 1.100.0), release clean.

## Versions and commands

- Blood: `blood 0.0.23 (#d1b78d0b, store vintage #ce5d0f30)`, linking through Apple clang 21.0.0 (clang-2100.3.34.2)
- Rust: `rustc 1.101.0 (4fe83d837 2026-12-22)`, the version in the 26 December run
- Source: bench-please `e93678e` (`blood/`, `rust/`), private-ai-stack `90f857c` (`gateway-blood/`, `gateway-rs/`)

| Program | Command |
|---|---|
| Bookshop, Blood | `blood build shop.postgres.main --lto=full -o service` |
| Bookshop, Rust | `cargo build --release --locked --offline --no-default-features --features "postgres mimalloc" --bin axum` |
| Gateway, Blood | `blood build gateway.main --lto=full -o service` |
| Gateway, Rust | `cargo build --release --locked --offline` |

`--lto=full` compiles through Clang at `-O3`, as in the [26 December image](../../docker/blood.Dockerfile). Rust's profile is `opt-level=3`, `lto="fat"`, `codegen-units=1`.
For the row without `ntex`, a copy of `rust/` had the `ntex` line and `src/bin/ntex.rs` removed; its lock file was pruned, not updated.

## Machine and conditions

- Apple M4 Max, 16 CPUs, 128 GiB, macOS 27.3.1, native builds (no Docker). Other services on the machine stayed up.
- No other benchmark ran at the same time. Load at start 2.48 / 2.45 / 2.74, at end 3.83 / 4.18 / 3.55.
- Each build started with the 1-minute load under 6, no memory pressure, no CI job and no AI model request being served. None was discarded.
- Pauses: 02:59:52 to 03:10:13 to stay clear of a scheduled hourly job (nothing timed); 30 s at 03:15:19 and 15 s at 03:16:09 for load.
- One sample was disturbed: round 3, Blood bookshop, after an edit, took 12.16 s against 10.27 and 10.28, while other processes used up to 10 CPUs. The median is unaffected.

## Raw times

Seconds, rounds 1 / 2 / 3. Every build, with its start time and load, is in [the TSV](2026-12-27-arm64.tsv) and [the JSON](2026-12-27-arm64.json).

| Program | Cold | Warm | Edit |
|---|---|---|---|
| Bookshop, Blood | 12.36 / 12.41 / 12.25 | 9.51 / 9.47 / 9.68 | 10.27 / 10.28 / 12.16 |
| Bookshop, Rust | 20.24 / 19.88 / 20.07 | 6.85 / 6.77 / 6.81 | 6.77 / 6.79 / 6.77 |
| Bookshop, Rust without `ntex` | 11.31 / 11.31 / 11.32 | 6.65 / 6.79 / 6.73 | 6.80 / 6.77 / 6.67 |
| Gateway, Blood | 3.61 / 3.59 / 3.59 | 2.71 / 2.61 / 2.61 | 2.77 / 2.80 / 2.84 |
| Gateway, Rust | 15.01 / 14.88 / 15.03 | 8.78 / 8.64 / 8.66 | 8.74 / 8.72 / 8.72 |

## Rerun

On macOS, with rustup, Blood 0.0.23 and a clone of [private-ai-stack](https://github.com/keonik/private-ai-stack):

```sh
rustup toolchain install 1.101.0 --profile minimal
git -C <private-ai-stack> checkout 90f857c
BLOOD=<path to blood 0.0.23> python3 scripts/build_times.py <result path> --gateway-repo <private-ai-stack>
```

The script waits for a 1-minute load under 6 and no memory pressure. The run above also held back for other jobs on its host (benchmarks, CI, model requests);
those checks are specific to that machine and are not in the script. The timed commands and the three build kinds are unchanged.

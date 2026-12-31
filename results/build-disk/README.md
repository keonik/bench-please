# Disk space to build: Blood against Rust 1.101.0

Sizes of downloads, build output and caches on macOS arm64 (APFS). One run per build. Lower is better.

- [Blood 0.0.28](#blood-0028-31-december-2026), 31 December 2026: eel and the gateway. **The current figures.**
- [Blood 0.0.23](#older-blood-0023-29-december-2026), 29 December 2026: bookshop, gateway and eel. Older, and still the only bookshop figures.

MB is 1,000,000 bytes, `du`. "Total" is the downloads, plus a release and a debug build in the same folders, each after 5 edits.
For Blood, "debug" means its default `blood build`, which is optimised.

## Blood 0.0.28, 31 December 2026

Measured 18:20 to 18:32 EST. The method, the sources, the edits and Rust 1.101.0 are those of the older run.

### In short

| Project | Blood 0.0.23 total (older) | Blood 0.0.28 total | Rust total, 31 Dec | Gap now |
|---|--:|--:|--:|---|
| eel | 342 MB | 153 MB | 1,548 MB | Rust takes 10x |
| Gateway | 136 MB | 29 MB | 608 MB | Rust takes 21x |

- **Blood takes much less than it did:** 55% less in total on eel and 79% less on the gateway.
- **With release builds only,** downloads included and after 5 edits, Rust now takes 2.3x on eel (older: 5% more) and 10x on the gateway (older: 2.2x).
- **Blood's cache still grew with every edit,** but by less. eel's release cache grew 2.2 MB and 1.1 MB on the first two edits, then 0.1 MB an edit.
  The gateway's grew 2.2 MB on the first edit, then about 0.05 MB an edit. Five edits do not show where either stops.
- **The release binaries:** eel's Blood binary is 7.4 MB (7.7 MB with 0.0.23). The gateway's is the same size by `du`, 0.7 MB.
- **Rust changed little,** by under 1% in total on both projects. Its `target/` sizes vary a little from run to run.

### eel, Blood 0.0.28

| Bytes | Blood `du` | Blood apparent | Rust `du` | Rust apparent | Gap (`du`) |
|---|--:|--:|--:|--:|---|
| Downloads | 0 | 0 | 51,695,616 | 43,828,263 | Rust only |
| Clean release build and cache | 141,230,080 | 138,420,048 | 280,391,680 | 277,124,352 | Rust 99% more |
| Release, after 5 edits | 144,871,424 | 139,352,714 | 280,391,680 | 277,124,354 | Rust 94% more |
| Release only: downloads + build after 5 edits | 144,871,424 | 139,352,714 | 332,144,640 | 321,009,961 | Rust 2.3x |
| Clean debug build and cache | 141,221,888 | 138,420,099 | 1,231,273,984 | 1,216,615,001 | Rust 8.7x |
| Debug, after 5 edits | 144,863,232 | 139,352,565 | 1,229,619,200 | 1,209,575,774 | Rust 8.5x |
| **Total**, release and debug | 152,875,008 | 147,777,305 | 1,547,960,320 | 1,530,564,721 | Rust 10x |
| Release binary | 7,442,432 | 7,439,200 | 8,425,472 | 8,423,376 | Rust 13% more |

| Files | Blood | Rust |
|---|--:|--:|
| Downloads | 0 | 3,024 |
| Clean release build and cache | 1,019 | 688 |
| Release, after 5 edits | 1,035 | 688 |
| Release only: downloads + build after 5 edits | 1,036 | 3,715 |
| Clean debug build and cache | 1,019 | 1,488 |
| Debug, after 5 edits | 1,035 | 2,918 |
| **Total**, release and debug | 1,054 | 6,631 |

### eel, old against new

| MB (`du`) | Blood 0.0.23 (older) | Blood 0.0.28 | Rust, 29 Dec (older) | Rust, 31 Dec |
|---|--:|--:|--:|--:|
| Downloads | 0.0 | 0.0 | 51.7 | 51.7 |
| Clean release build and cache | 274.7 | 141.2 | 280.0 | 280.4 |
| Release, after 5 edits | 315.2 | 144.9 | 280.0 | 280.4 |
| Release only: downloads + build after 5 edits | 315.2 | 144.9 | 331.8 | 332.1 |
| Clean debug build and cache | 274.7 | 141.2 | 1,231.1 | 1,231.3 |
| Debug, after 5 edits | 315.2 | 144.9 | 1,229.0 | 1,229.6 |
| **Total**, release and debug | 341.9 | 152.9 | 1,560.8 | 1,548.0 |
| Release binary | 7.7 | 7.4 | 8.4 | 8.4 |

### Gateway, Blood 0.0.28

| Bytes | Blood `du` | Blood apparent | Rust `du` | Rust apparent | Gap (`du`) |
|---|--:|--:|--:|--:|---|
| Downloads | 0 | 0 | 73,555,968 | 62,273,866 | Rust only |
| Clean release build and cache | 22,052,864 | 21,177,052 | 181,932,032 | 178,996,714 | Rust 8.2x |
| Release, after 5 edits | 24,461,312 | 21,733,311 | 181,932,032 | 178,996,716 | Rust 7.4x |
| Release only: downloads + build after 5 edits | 24,461,312 | 21,733,311 | 255,545,344 | 241,327,926 | Rust 10x |
| Clean debug build and cache | 19,996,672 | 19,141,804 | 335,417,344 | 331,545,185 | Rust 17x |
| Debug, after 5 edits | 22,306,816 | 19,603,317 | 352,419,840 | 348,417,860 | Rust 16x |
| **Total**, release and debug | 28,987,392 | 25,005,038 | 607,948,800 | 589,731,824 | Rust 21x |
| Release binary | 684,032 | 683,412 | 2,183,168 | 2,182,512 | Rust 3.2x |

| Files | Blood | Rust |
|---|--:|--:|
| Downloads | 0 | 4,517 |
| Clean release build and cache | 341 | 915 |
| Release, after 5 edits | 356 | 915 |
| Release only: downloads + build after 5 edits | 357 | 5,435 |
| Clean debug build and cache | 341 | 1,606 |
| Debug, after 5 edits | 356 | 2,886 |
| **Total**, release and debug | 522 | 8,319 |

### Gateway, old against new

| MB (`du`) | Blood 0.0.23 (older) | Blood 0.0.28 | Rust, 29 Dec (older) | Rust, 31 Dec |
|---|--:|--:|--:|--:|
| Downloads | 0.0 | 0.0 | 73.5 | 73.6 |
| Clean release build and cache | 107.7 | 22.1 | 181.6 | 181.9 |
| Release, after 5 edits | 118.1 | 24.5 | 181.6 | 181.9 |
| Release only: downloads + build after 5 edits | 118.1 | 24.5 | 255.1 | 255.5 |
| Clean debug build and cache | 106.4 | 20.0 | 334.9 | 335.4 |
| Debug, after 5 edits | 116.0 | 22.3 | 351.9 | 352.4 |
| **Total**, release and debug | 136.0 | 29.0 | 607.0 | 607.9 |
| Release binary | 0.7 | 0.7 | 2.2 | 2.2 |

### After each edit, Blood 0.0.28

`du`, MB, build output and cache without downloads. The last column is how many files the 5 edits added.

| Program | Build | Clean | Edit 1 | Edit 2 | Edit 3 | Edit 4 | Edit 5 | Files added |
|---|---|--:|--:|--:|--:|--:|--:|--:|
| eel, Blood | release | 141.2 | 143.4 | 144.6 | 144.7 | 144.8 | 144.9 | +16 |
| eel, Blood | default | 141.2 | 143.4 | 144.6 | 144.7 | 144.8 | 144.9 | +16 |
| eel, Blood | `--dev` | 155.1 | 157.7 | 158.1 | 158.6 | 160.1 | 160.6 | +16 |
| eel, Rust | release | 280.4 | 280.4 | 280.4 | 280.4 | 280.4 | 280.4 | +0 |
| eel, Rust | debug | 1231.3 | 1221.8 | 1220.5 | 1229.2 | 1229.4 | 1229.6 | +1430 |
| Gateway, Blood | release | 22.1 | 24.3 | 24.3 | 24.4 | 24.4 | 24.5 | +15 |
| Gateway, Blood | default | 20.0 | 21.1 | 22.2 | 22.2 | 22.3 | 22.3 | +15 |
| Gateway, Blood | `--dev` | 20.9 | 21.0 | 21.2 | 22.3 | 22.4 | 22.4 | +15 |
| Gateway, Rust | release | 181.9 | 181.9 | 181.9 | 181.9 | 181.9 | 181.9 | +0 |
| Gateway, Rust | debug | 335.4 | 338.6 | 342.0 | 345.5 | 349.0 | 352.4 | +1280 |

### Versions

- Blood: `blood 0.0.28 (#43475fb3, store vintage #b6a0044a)`, the `macos-arm64` release archive, its SHA-256 checked. Its folder is 260 MB (`du`) and is not counted.
- Rust, Apple clang, the machine, the gateway and eel commits and the commands are those [of the older run](#versions-and-commands).
  eel's Blood port is still [pull request 38](https://github.com/keonik/eel/pull/38) at `76e622d`, its head on 31 December. It pins Blood 0.0.25 and built unchanged.
- Bookshop was not measured: with 0.0.28, `blood pkg fetch` rejects `blood/package.blood` (`12:9: Grant needs a field 'source'`).

Every size, apparent size and file count is in [the JSON](2026-12-31-arm64.json). The caveats [below](#what-this-does-not-show) apply to this run too,
except those about Blood 0.0.23 and newer releases.

### Rerun

On macOS, with rustup, Blood 0.0.28, and clones of [private-ai-stack](https://github.com/keonik/private-ai-stack) and [eel](https://github.com/keonik/eel):

```sh
rustup toolchain install 1.101.0 --profile minimal
git -C <eel> fetch origin pull/38/head
BLOOD=<path to blood 0.0.28> CARGO_BUILD_JOBS=8 python3 scripts/build_disk.py <result>.json --work <empty scratch folder> --gateway-repo <private-ai-stack> --eel-repo <eel> --only eel-blood eel-rust gateway-blood gateway-rust
```

`--work` is deleted before and after the run.

## Older: Blood 0.0.23, 29 December 2026

Measured 29 December 2026, 19:52 to 20:08 EST, with the compilers and projects of [the build times](../build-times/README.md), plus eel.

### In short

| Project | Blood total | Rust total | Gap |
|---|--:|--:|---|
| Bookshop, as this repo builds it | 279 MB | 1,435 MB | Rust takes 5.1x |
| Bookshop, `ntex` removed from Rust | 279 MB | 502 MB | Rust takes 80% more |
| Gateway | 136 MB | 607 MB | Rust takes 4.5x |
| eel | 342 MB | 1,561 MB | Rust takes 4.6x |

- **Debug builds make most of the gap.** Rust's clean debug `target/` is 57% more than Blood's on the bookshop without `ntex`, and 3.1x to 4.9x on the other three.
- **With release builds only it is mixed.** After 5 edits, downloads included, Rust takes 2.2x on the gateway and on the bookshop as this repo builds it, and 5% more on eel.
  Blood takes 13% more on the bookshop without `ntex`.
- **Blood's cache grew with every edit,** release included: 0.3 to 17 MB a time. Rust's release `target/` did not grow at all.
  Rust's debug `target/` grew by about 3.4 MB an edit on the gateway and stayed about level on the others, while gaining 256 to 286 files an edit.
  Five edits do not show where either one stops.
- **Downloads:** the gateway and eel fetch no packages in Blood. On the bookshop, Rust downloads 2.7x as much, or 23% more without `ntex`.

### Tables

`du` is `du -sk` times 1,024: the blocks in use. Apparent is the sum of file lengths, with a hard-linked file counted once.
The gap compares `du` bytes. "Rust 69% more" means Rust takes 69% more than Blood; a multiple is used from 2x.

#### Bookshop

| Bytes | Blood `du` | Blood apparent | Rust `du` | Rust apparent | Gap (`du`) |
|---|--:|--:|--:|--:|---|
| Downloads | 55,570,432 | 53,875,775 | 152,088,576 | 128,985,161 | Rust 2.7x |
| Clean release build and cache | 189,648,896 | 187,196,444 | 403,738,624 | 397,441,069 | Rust 2.1x |
| Release, after 5 edits | 195,575,808 | 191,996,708 | 403,738,624 | 397,441,055 | Rust 2.1x |
| Release only: downloads + build after 5 edits | 251,146,240 | 245,872,483 | 555,958,272 | 526,516,328 | Rust 2.2x |
| Clean debug build and cache | 177,807,360 | 175,413,919 | 878,567,424 | 870,680,885 | Rust 4.9x |
| Debug, after 5 edits | 181,936,128 | 178,373,281 | 878,829,568 | 870,938,466 | Rust 4.8x |
| **Total**, release and debug | 279,404,544 | 272,595,696 | 1,434,755,072 | 1,397,437,975 | Rust 5.1x |
| Release binary | 2,191,360 | 2,187,604 | 1,318,912 | 1,317,520 | Blood 66% more |

| Files | Blood | Rust |
|---|--:|--:|
| Downloads | 734 | 9,180 |
| Clean release build and cache | 955 | 1,924 |
| Release, after 5 edits | 997 | 1,924 |
| Release only: downloads + build after 5 edits | 1,732 | 11,107 |
| Clean debug build and cache | 940 | 2,962 |
| Debug, after 5 edits | 983 | 4,372 |
| **Total**, release and debug | 2,242 | 15,477 |

#### Bookshop, `ntex` removed from Rust

| Bytes | Blood `du` | Blood apparent | Rust `du` | Rust apparent | Gap (`du`) |
|---|--:|--:|--:|--:|---|
| Downloads | 55,570,432 | 53,875,775 | 68,182,016 | 57,306,147 | Rust 23% more |
| Clean release build and cache | 189,648,896 | 187,196,444 | 154,013,696 | 151,055,359 | Blood 23% more |
| Release, after 5 edits | 195,575,808 | 191,996,708 | 154,013,696 | 151,055,345 | Blood 27% more |
| Release only: downloads + build after 5 edits | 251,146,240 | 245,872,483 | 222,253,056 | 208,418,836 | Blood 13% more |
| Clean debug build and cache | 177,807,360 | 175,413,919 | 279,818,240 | 275,968,926 | Rust 57% more |
| Debug, after 5 edits | 181,936,128 | 178,373,281 | 280,084,480 | 276,226,681 | Rust 54% more |
| **Total**, release and debug | 279,404,544 | 272,595,696 | 502,317,056 | 484,631,073 | Rust 80% more |
| Release binary | 2,191,360 | 2,187,604 | 1,335,296 | 1,334,048 | Blood 64% more |

| Files | Blood | Rust |
|---|--:|--:|
| Downloads | 734 | 4,317 |
| Clean release build and cache | 955 | 896 |
| Release, after 5 edits | 997 | 896 |
| Release only: downloads + build after 5 edits | 1,732 | 5,216 |
| Clean debug build and cache | 940 | 1,620 |
| Debug, after 5 edits | 983 | 3,030 |
| **Total**, release and debug | 2,242 | 8,244 |

#### Gateway

| Bytes | Blood `du` | Blood apparent | Rust `du` | Rust apparent | Gap (`du`) |
|---|--:|--:|--:|--:|---|
| Downloads | 0 | 0 | 73,478,144 | 62,200,080 | Rust only |
| Clean release build and cache | 107,663,360 | 106,830,339 | 181,600,256 | 178,586,812 | Rust 69% more |
| Release, after 5 edits | 118,091,776 | 114,460,539 | 181,600,256 | 178,586,814 | Rust 54% more |
| Release only: downloads + build after 5 edits | 118,091,776 | 114,460,539 | 255,135,744 | 240,844,238 | Rust 2.2x |
| Clean debug build and cache | 106,418,176 | 105,653,899 | 334,888,960 | 330,987,013 | Rust 3.1x |
| Debug, after 5 edits | 116,031,488 | 113,097,175 | 351,870,976 | 347,854,012 | Rust 3.0x |
| **Total**, release and debug | 136,007,680 | 131,367,924 | 606,965,760 | 588,684,289 | Rust 4.5x |
| Release binary | 684,032 | 683,156 | 2,183,168 | 2,182,512 | Rust 3.2x |

| Files | Blood | Rust |
|---|--:|--:|
| Downloads | 0 | 4,517 |
| Clean release build and cache | 332 | 915 |
| Release, after 5 edits | 352 | 915 |
| Release only: downloads + build after 5 edits | 353 | 5,435 |
| Clean debug build and cache | 303 | 1,606 |
| Debug, after 5 edits | 324 | 2,886 |
| **Total**, release and debug | 565 | 8,319 |

#### eel

| Bytes | Blood `du` | Blood apparent | Rust `du` | Rust apparent | Gap (`du`) |
|---|--:|--:|--:|--:|---|
| Downloads | 0 | 0 | 51,675,136 | 43,810,767 | Rust only |
| Clean release build and cache | 274,657,280 | 271,021,437 | 280,039,424 | 276,745,168 | Rust 2% more |
| Release, after 5 edits | 315,240,448 | 296,638,801 | 280,039,424 | 276,745,202 | Blood 13% more |
| Release only: downloads + build after 5 edits | 315,240,448 | 296,638,801 | 331,771,904 | 320,613,313 | Rust 5% more |
| Clean debug build and cache | 274,657,280 | 271,021,498 | 1,231,097,856 | 1,216,089,940 | Rust 4.5x |
| Debug, after 5 edits | 315,240,448 | 296,638,859 | 1,229,041,664 | 1,209,050,102 | Rust 3.9x |
| **Total**, release and debug | 341,905,408 | 330,037,844 | 1,560,834,048 | 1,529,642,516 | Rust 4.6x |
| Release binary | 7,708,672 | 7,704,864 | 8,409,088 | 8,406,864 | Rust 9% more |

| Files | Blood | Rust |
|---|--:|--:|
| Downloads | 0 | 3,024 |
| Clean release build and cache | 1,368 | 688 |
| Release, after 5 edits | 1,389 | 688 |
| Release only: downloads + build after 5 edits | 1,390 | 3,715 |
| Clean debug build and cache | 1,368 | 1,488 |
| Debug, after 5 edits | 1,389 | 2,918 |
| **Total**, release and debug | 1,413 | 6,631 |

Build rows leave out the downloads; the rows naming them and the total include them. The debug rows come from folders that never held a release build.
The total is measured, not summed: the release build and its 5 edits, then the debug build and 5 more edits in the same folders.

### After each edit

`du`, MB, build output and cache without downloads. The last column is how many files the 5 edits added.
`--dev` is Blood's unoptimised build, which `blood run` and `blood test` use by default.

| Program | Build | Clean | Edit 1 | Edit 2 | Edit 3 | Edit 4 | Edit 5 | Files added |
|---|---|--:|--:|--:|--:|--:|--:|--:|
| Bookshop, Blood | release | 189.6 | 191.7 | 192.7 | 193.7 | 194.6 | 195.6 | +42 |
| Bookshop, Blood | default | 177.8 | 179.5 | 180.1 | 180.7 | 181.3 | 181.9 | +43 |
| Bookshop, Blood | `--dev` | 186.5 | 188.0 | 188.4 | 188.8 | 189.2 | 189.5 | +43 |
| Bookshop, Rust | release | 403.7 | 403.7 | 403.7 | 403.7 | 403.7 | 403.7 | +0 |
| Bookshop, Rust | debug | 878.6 | 878.1 | 878.3 | 878.5 | 878.7 | 878.8 | +1410 |
| Bookshop, Rust without `ntex` | release | 154.0 | 154.0 | 154.0 | 154.0 | 154.0 | 154.0 | +0 |
| Bookshop, Rust without `ntex` | debug | 279.8 | 279.4 | 279.6 | 279.7 | 279.9 | 280.1 | +1410 |
| Gateway, Blood | release | 107.7 | 112.4 | 113.5 | 114.7 | 117.0 | 118.1 | +20 |
| Gateway, Blood | default | 106.4 | 108.0 | 111.6 | 112.7 | 113.8 | 116.0 | +21 |
| Gateway, Blood | `--dev` | 113.5 | 115.1 | 117.6 | 118.8 | 120.0 | 122.3 | +21 |
| Gateway, Rust | release | 181.6 | 181.6 | 181.6 | 181.6 | 181.6 | 181.6 | +0 |
| Gateway, Rust | debug | 334.9 | 338.0 | 341.5 | 344.9 | 348.4 | 351.9 | +1280 |
| eel, Blood | release | 274.7 | 281.8 | 288.0 | 293.1 | 298.3 | 315.2 | +21 |
| eel, Blood | default | 274.7 | 281.8 | 288.0 | 293.1 | 298.3 | 315.2 | +21 |
| eel, Blood | `--dev` | 290.3 | 298.2 | 305.2 | 311.1 | 316.9 | 334.7 | +21 |
| eel, Rust | release | 280.0 | 280.0 | 280.0 | 280.0 | 280.0 | 280.0 | +0 |
| eel, Rust | debug | 1231.1 | 1228.3 | 1228.5 | 1228.7 | 1217.7 | 1229.0 | +1430 |

### What was counted

| | Blood | Rust |
|---|---|---|
| Downloads | `BLOOD_CACHE_DIR/v1/pkgs` after `blood pkg fetch` | `CARGO_HOME/registry` and `CARGO_HOME/git`, as `cargo build` fills them |
| Build output and cache | The rest of `BLOOD_CACHE_DIR`, and every file added to the project folder | `CARGO_TARGET_DIR`, and every file added to the project folder |
| Binary | The file named by `-o` | `target/<profile>/<name>` |

- eel's Blood build first runs `gen_font.py`, which writes 5.7 MB of source. It is counted as build output.
- `HOME` (for Blood) and `TMPDIR` started as empty folders and held no bytes afterwards. Rust also writes 0.1 MB beside its registry in `CARGO_HOME`; only the total includes it.
- The compilers themselves are not counted: the Rust 1.101.0 toolchain folder is 453 MB and the Blood 0.0.23 folder 238 MB (`du`).

### What this does not show

- One machine, one run of each build. No Linux or Windows, and no other filesystem.
- No compression or deduplication across projects. Cargo's registry is shared by all of a user's projects, and Blood's cache holds packages for all of them too.
  A second project can cost less than these figures, above all in downloads. APFS clones, if any, are counted in full by `du`.
- Every `target/` here belongs to one project. Sharing one target directory, `sccache`, or trimming debug info (`debug = false`) would change the Rust figures; none was tried.
- No `cargo test`, `cargo check`, rust-analyzer, `blood test`, `blood check`, language server or build daemon (`BLOOD_DAEMON=0`). Each can add to these folders.
- Old compiler versions, many checkouts and months of work are not covered. `BLOOD_CACHE_MAX_GB` was left unset, and 5 edits do not show when Blood prunes.
- Blood 0.0.23 keeps a project's build cache outside the project folder, so deleting the folder does not delete the cache
  ([its upgrade notes](https://github.com/anomalyco/blood/releases/tag/v0.0.23) say so; not tested here).
- Newer Blood releases existed and were not measured on this date. [0.0.28](#blood-0028-31-december-2026) was, later.
- eel's port pins Blood 0.0.25; it was built here with 0.0.23, to match the build times. It built unchanged. Its output was not checked against Rust's in this run.

### Versions and commands

- Blood: `blood 0.0.23 (#d1b78d0b, store vintage #ce5d0f30)`, linking through Apple clang 21.0.0 (clang-2100.3.34.2)
- Rust: `rustc 1.101.0 (4fe83d837 2026-12-22)`, `cargo 1.101.0 (6b5fa4792 2026-12-16)`
- Bookshop: bench-please `dcbba97` (`blood/` and `rust/` are unchanged since the `e93678e` of the build times)
- Gateway: private-ai-stack `90f857c` (`gateway-blood/`, `gateway-rs/`)
- eel: Rust is `v0.8.0` (`35a80e8`); Blood is [pull request 38](https://github.com/keonik/eel/pull/38) at `76e622d`
- Machine: Apple M4 Max, macOS 27.3.1

| Program | Release | Default or debug | Edited string, and file |
|---|---|---|---|
| Bookshop, Blood | `blood build shop.postgres.main --lto=full -o service` | the same without `--lto=full` | `Not found`, `src/api.blood` |
| Bookshop, Rust | `cargo build --release --locked --no-default-features --features "postgres mimalloc" --bin axum` | the same without `--release` | `Not found`, `src/lib.rs` |
| Gateway, Blood | `blood build gateway.main --lto=full -o service` | the same without `--lto=full` | `no upstream could answer`, `proxy.blood` |
| Gateway, Rust | `cargo build --release --locked` | `cargo build --locked` | `no upstream could answer`, `src/proxy.rs` |
| eel, Blood | `blood build eel.main -o out/eel` (what its `build.sh` runs) | the same command | `not a pie chart`, `blood/src/pie.blood` |
| eel, Rust | `cargo build --release --locked` | `cargo build --locked` | `not a pie chart`, `src/pie/parse.rs` |

Each edit changes the number after the string (`Not found 1`, `Not found 2`, and so on), one line, and rebuilds.
The row without `ntex` uses a copy of `rust/` with the `ntex` line and `src/bin/ntex.rs` removed and its lock file pruned.
Cargo ran with `--offline` once a build had fetched its crates. Each copied project was made a git repository of its own,
because Blood 0.0.23 refuses a cache directory inside the checkout it is building.

Every size, apparent size and file count, with a per-folder breakdown, is in [the JSON](2026-12-29-arm64.json).

To rerun it, check out bench-please at `6d94b56`, where `scripts/build_disk.py` expects Blood 0.0.23, and run the script without `--only`.
The run here set `CARGO_BUILD_JOBS=8`.

# Contributing

This page is about the [API benchmark](docs/api-benchmark.md). To add a run of another project, or a new project, see [adding results](docs/adding-results.md).

The aim is a true picture of what each language and framework can do, so if you know a faster implementation or a better setup, send it. If a number
only looks wrong, open a ["Something doesn't add up" issue](https://github.com/keonik/bench-please/issues/new?template=something-doesnt-add-up.yml)
instead.

Summaries in the README follow [the best-build rule](README.md#the-best-build-rule), so a faster variant can change what the README says about a
language. A driver written for this repo is allowed if it passes the conformance suite, and is labelled as its own driver.

## What must stay the same

- **The bookshop API.** The same routes, validation and JSON. `ts/api.ts` is the reference, and `conformance/expected.txt` holds the exact answers.
- **The conformance suite.** `./parity.sh` must pass every check, on Postgres and SQLite for whichever your change runs on.
- **One core** and 512 MB per service.
- **Docker's default seccomp profile.** A version that needs it off is listed in `NO_SECCOMP` in `versions.sh`, says "seccomp off" in its label,
  and is shown as a best case that is not like for like.
- **The database.** The schema and data in `db/`, prepared statements, 10 Postgres connections, one SQLite connection in WAL mode with
  `synchronous = normal`, and no caching of answers.

If a setup is faster because it turns off a safety check or does less work, say so in the pull request. It may belong in the experiments
and not in the tables.

## Where a change goes

| Change | What to edit |
|---|---|
| A build flag or setting on an existing version | A line in `POSTGRES_TRIES` or `SQLITE_TRIES` in `versions.sh` |
| Another library, driver or server in a language already here | The code in that language's folder (`ts/`, `go/`, `rust/`, `csharp/`, `java/`, `blood/`), any build argument its Dockerfile in `docker/` needs, and a line in `versions.sh` |
| A new language or runtime | A folder for the code, `docker/<name>.Dockerfile`, lines in `versions.sh`, the Dockerfile's name in the matrix in `.github/workflows/images.yml`, and a `wiki/subsystem-<name>.md` page |

A line in the version lists is `name|dockerfile|build arguments|environment variables|label`. A line in the tries lists is
`version it changes|experiment name|build arguments|environment variables|what it does`. Separate several arguments or variables with
spaces, and write `+` for a space inside one build argument.

A Dockerfile puts what the service needs at `/service` and lists the runtime and library versions in `/versions.txt`. The service listens on
port 8080 or `PORT`, and reads `DATABASE_URL` and `POOL` for Postgres. The SQLite database is `/data/shop.db`.

This repository takes no new code comments (`scripts/comments.sh check`). Put reasons in names or in a `wiki/` page.

## Try it on a laptop

You need Docker with at least 4 CPUs, Bash, curl and Python 3.

To compare one change with the version it changes, add it to a tries list and run:

```sh
./tries.sh --env laptop --only rust-axum.malloc
./tries.sh --env laptop --db sqlite --only sqlite-node.better
```

Replace the name after `--only` with `<version>.<experiment>`. `tries.sh` runs both builds side by side on the same CPU in short paired turns
and prints the change in CPU per request with its 95% range. Minus is better, and "no clear change" means the range includes zero. This also
works for another library before it has a version of its own, as `sqlite-node.better` shows.

Then check that the changed build still gives the right answers:

```sh
./parity.sh bp:<version>.<experiment>
```

`parity.sh` does not pass a line's environment variables to the container, so if your change is one of those, say that in the pull request.

For a new version, build it and run the suite with:

```sh
./smoke.sh --only <name>
```

Close other heavy programs before measuring. On a laptop the service, database and load generator share one machine, so treat gaps under
about 10% as ties unless the paired range says otherwise.

## What to put in the pull request

- What changed and why you expect it to be faster.
- The laptop A/B: the command, the table `tries.sh` printed, and your machine (CPU, OS, Docker version). For a new language, which has
  nothing to be paired with, give the `./bench.sh --env laptop --only <names> --rounds 5` table, with a nearby version in `<names>`.
  `bench.sh` also needs `zstd`, to load the control images.
- The `parity.sh` result.
- A profile, if you claim a cause. "This is faster" needs the A/B; "this is faster because it allocates less" also needs a profile or
  counter that shows it.
- A note in that stack's `wiki/` page, including for things that did nothing.

Paste results into the pull request and leave the files under `results/` and `runs/` out of the commit.

## How a result gets published

The owner reviews the change and reruns it on the servers when possible. That can take a while, because the servers are paid out of pocket.
New published numbers come only from server sessions the owner runs, with the [frozen control images](wiki/subsystem-measurement.md#the-frozen-control)
in the same session. A laptop result is a reason to rerun, not a number for the tables.

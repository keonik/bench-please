# bench-please

One place for every benchmark across my projects, with history over versions. Each benchmark is grouped by the question it answers,
and the [API language benchmark](#the-api-benchmark) that started this repo is one of them.

**[See the results](https://keonik.github.io/bench-please/results/):** one card per question, then charts by project, language or kind of measure.

## Categories and latest results

This table is generated from `runs/`. A headline compares the same job on the same input in one run, names the version and states its main
caveat. Where nothing does, it says so ([the rule](docs/adr/0001-one-run-format-for-every-project.md#a-headline-compares-like-with-like)).

<!-- generated: headlines -->
| Category | Question | Latest result | Project |
|---|---|---|---|
| [Web APIs](https://keonik.github.io/bench-please/results/#category=web-apis) | Which language serves a database API with the least CPU? | [Rust: ntex + tokio-postgres: 27.9 µs (Service CPU per request). Tied with Rust: axum + tokio-postgres. Next: Deno: Deno.serve + postgres (npm), 33.8 µs.](https://keonik.github.io/bench-please/results/#view=%7B%22project%22%3A%22bench-please%22%2C%22title%22%3A%22Which%20language%20serves%20a%20database%20API%20with%20the%20least%20CPU%3F%22%2C%22filters%22%3A%7B%22categories%22%3A%5B%22web-apis%22%5D%7D%7D) postgres · book, rust 1.101.0, against deno 2.9.10, 26 December 2026. *One CPU core per service: not a multi-core test. A row marked "seccomp off" runs with a looser container security setting than every other row, so it is not like for like.* | [bench-please](runs/bench-please) |
| [HTML parsing](https://keonik.github.io/bench-please/results/#category=html-parsing) | Which library parses HTML fastest? | [aloha-html: 873.6 MB/s (Corpus throughput). Next: lexbor, 349.9 MB/s.](https://keonik.github.io/bench-please/results/#view=%7B%22project%22%3A%22fibrin%22%2C%22title%22%3A%22Which%20library%20parses%20HTML%20fastest%3F%22%2C%22metric%22%3A%22mb_per_s%22%2C%22filters%22%3A%7B%22suites%22%3A%5B%22wide-html5%22%5D%2C%22cases%22%3A%5B%22corpus%22%5D%2C%22implementations%22%3A%5B%22fibrin%22%2C%22lexbor%22%2C%22selectolax%22%2C%22jsoup%22%2C%22scraper%22%2C%22go%22%2C%22html5ever%22%2C%22gumbo%22%2C%22parse5%22%2C%22nokogiri%22%2C%22cheerio%22%2C%22jsdom%22%5D%2C%22categories%22%3A%5B%22html-parsing%22%5D%7D%7D) wide-html5 · corpus, aloha-html 0.2.1, against lexbor 3.0.1, 28 December 2026. *22 hand-picked pages (random Common Crawl corpus coming); aloha-html is zero-copy, much of its lead.* | [aloha-html](runs/fibrin) |
| [Diagram rendering](https://keonik.github.io/bench-please/results/#category=diagram-rendering) | How quickly can a diagram be drawn from text? | [eel: 88.0 ms (Wall time, new process). Next: mermaid13, 129.0 ms.](https://keonik.github.io/bench-please/results/#view=%7B%22project%22%3A%22eel%22%2C%22title%22%3A%22How%20quickly%20can%20a%20diagram%20be%20drawn%20from%20text%3F%22%2C%22metric%22%3A%22wall_ms%22%2C%22filters%22%3A%7B%22suites%22%3A%5B%22gallery%22%5D%2C%22cases%22%3A%5B%22documenso-er%22%2C%22calcom-er%22%2C%22gitlab-flowchart%22%2C%22gitlab-sequence%22%5D%2C%22implementations%22%3A%5B%22eel%22%2C%22mmdc%22%2C%22mermaid13%22%5D%2C%22categories%22%3A%5B%22diagram-rendering%22%5D%7D%7D) gallery · calcom-er, eel 0.8.0, against mermaid 13.0.0, 26 December 2026. *Same input, but eel's drawing differs from Mermaid's; tools not interleaved.* | [eel](runs/eel) |
| [Captcha and OCR accuracy](https://keonik.github.io/bench-please/results/#category=captcha-ocr) | How often is a captcha or printed code read exactly right? | [reader, full training: 86.4% (Captchas read exactly). Tied with reader, quick training.](https://keonik.github.io/bench-please/results/#view=%7B%22project%22%3A%22tiny-captcha-reader%22%2C%22title%22%3A%22How%20often%20is%20a%20captcha%20or%20printed%20code%20read%20exactly%20right%3F%22%2C%22metric%22%3A%22exact_percent%22%2C%22filters%22%3A%7B%22suites%22%3A%5B%22demo%22%5D%2C%22cases%22%3A%5B%22unseen-font%22%2C%22seen-fonts%22%5D%2C%22categories%22%3A%5B%22captcha-ocr%22%5D%7D%7D) demo · unseen-font, captcha-reader 0.1.0, 24 December 2026. *Own reader only, no other OCR tool compared yet; generated captchas.* | [tiny-captcha-reader](runs/tiny-captcha-reader) |
| [Compilers and build times](https://keonik.github.io/bench-please/results/#category=compilers-build) | Which builds faster and smaller, Blood or Rust? | No fair comparison yet. The only Blood-against-Rust run pits Blood's three-diagram, SVG-only library against all of eel. Builds of the same bookshop servers are expected 31 December. | [eel](runs/eel) |
| [Coding agents](https://keonik.github.io/bench-please/results/#category=coding-agents) | Which coding agent does a task with the least time, memory and tokens? | No results here yet. |  |
| [Browser testing](https://keonik.github.io/bench-please/results/#category=browser-testing) | Which tool runs browser tests fastest? | No results here yet. |  |
<!-- /generated -->

## Where things are

| To | Go to |
|---|---|
| Read results | [the results page](https://keonik.github.io/bench-please/results/); [how to ask it a question](docs/agents/results-view.md) |
| Find the runs | `runs/<project>/`, one JSON file per run, in the format of [ADR 0001](docs/adr/0001-one-run-format-for-every-project.md) |
| Add a run or a project, or import aloha-html, eel and tiny-captcha-reader | [adding results](docs/adding-results.md) |
| Compare what building takes, Blood against Rust | [build times](results/build-times/README.md) and [disk space](results/build-disk/README.md) |
| Understand the API benchmark | [its method and full tables](docs/api-benchmark.md), and the [wiki](wiki/index.md) for how each stack is tuned |
| Send a faster version or a correction | [CONTRIBUTING.md](CONTRIBUTING.md) |

<!-- generated: runs -->
| Runs | Measured in | Categories | Count | Newest |
|---|---|---|---|---|
| [`runs/bench-please/`](runs/bench-please) | [keonik/bench-please](https://github.com/keonik/bench-please) | `web-apis` | 36 | 2 January 2027 |
| [`runs/eel/`](runs/eel) | [keonik/eel](https://github.com/keonik/eel) | `compilers-build`, `diagram-rendering` | 6 | 26 December 2026 |
| [`runs/fibrin/`](runs/fibrin) | [keonik/aloha-html](https://github.com/keonik/aloha-html) | `html-parsing` | 8 | 28 December 2026 |
| [`runs/tiny-captcha-reader/`](runs/tiny-captcha-reader) | [keonik/tiny-captcha-reader](https://github.com/keonik/tiny-captcha-reader) | `captcha-ocr` | 1 | 24 December 2026 |
<!-- /generated -->

After any new run, `bun scripts/results/build.js` rebuilds the page and every generated table in these docs.

## The API benchmark

One small bookshop API, written for Bun, Node, Deno, tsn, scriptc, Perry, Go, Rust, C#, Java and Blood, and measured the same way on Postgres and SQLite.

The question it answers: if you compile TypeScript to a single binary, how close does it get to Go, Rust, C# and Java on an ordinary
"read the database, return JSON" service?

> **What this measures: CPU per request on one core.** Every service is pinned to a single CPU, and the number to compare is how many
> microseconds of that CPU one request costs. It is **not a multi-core throughput test.** Go, Rust, C# and Java use several cores well,
> so they would gain more than the single-threaded runtimes (Bun, Node, Deno, tsn, scriptc, Perry) if given more. A multi-core run is
> only going to happen if [support covers the servers](#supporting-the-runs).

> **Server results come first. The [laptop tables](docs/api-benchmark.md#results-on-a-laptop-a-local-smoke-test) are a local smoke test,** not a benchmark: the service, the database and
> the load generator share one machine there, so treat gaps under about 10% as ties.

**Each language gets its best known case,** set by [the best-build rule](#the-best-build-rule).
This is a TypeScript developer's project, built with help from agents and contributors, so some of it may be wrong. If something does not add up,
[open an issue](https://github.com/keonik/bench-please/issues/new?template=something-doesnt-add-up.yml) or [send a better version](CONTRIBUTING.md).
The owner reviews it and reruns it on the servers when possible. New published numbers come only from those runs.

The [method, noise, versions, experiments and laptop tables](docs/api-benchmark.md) have their own page.

### The best-build rule

**Each language or runtime is represented by its best build that passes the conformance suite, whatever driver it uses,** including drivers written
in this repo.

- **Best** means lowest on the measure being compared (a route's CPU per request, or memory after load), on that database.
- **Own driver:** `pg-wire.ts` is a Postgres client written for this repo. It does less work than a published driver (no passwords, no TLS, little type
  handling), so every summary that rests on it says "own driver".
- **Ties:** gaps under 4% on server numbers, or under 10% on laptop numbers, are ties.
- **Like for like:** a row marked "seccomp off" runs with a looser container security setting than every other row. It shows a best case and
  never stands for its language.

The aim is each language's best known case, not the first library suggested. [Takeaways by language](#takeaways-by-language) says what that means for you.

### Results on servers, one core

Each service is pinned to **one dedicated CPU** of a Hetzner CCX server, with the database and the load generator on other servers
([method](docs/api-benchmark.md#how-the-server-results-were-measured)). CPU per request is in µs, lower is better, and tables are sorted by `book`.
Gaps under 4% are ties.

#### Postgres, with drivers you would ship (one core, servers)

<!-- generated: versions latest-postgres drivers -->
Run [2026-12-26-1024-postgres-x86_64](runs/bench-please/2026-12-26-1024-postgres-x86_64.json), 26 December 2026, median of 5 turns. [What image, install and image build mean](docs/api-benchmark.md#image-install-and-build-figures).

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary | image | install | image build |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Rust: ntex + tokio-postgres | 16.5 | 27.9 | 41.7 | 52.5 | 36,137 | 2.35 ms | 19.9 MB | 17.8 MB | 3.8 MB | 177.1 MB |  |  |
| Rust: axum + tokio-postgres | 16.3 | 28.2 | 41.1 | 51.3 | 35,679 | 2.42 ms | 9.4 MB | 11.2 MB | 1.5 MB | 172.6 MB |  |  |
| Frozen control: Rust: axum + tokio-postgres | 16.2 | 28.7 | 41.5 | 52.5 | 35,061 | 2.46 ms | 9.4 MB | 11.3 MB | 1.5 MB | 172.6 MB |  |  |
| Deno: Deno.serve + postgres (npm) | 17.5 | 33.8 | 58.4 | 57.0 | 29,729 | 2.98 ms | 51.3 MB | 125.8 MB | 110.3 MB | 390.2 MB |  |  |
| Java JIT: Vert.x + its Postgres client | 17.1 | 34.0 | 49.2 | 64.5 | 23,446 | 4.62 ms | 92.7 MB | 121.3 MB | 61.1 MB | 292.2 MB |  |  |
| Node: uWebSockets.js + postgres (npm) | 15.8 | 35.3 | 54.2 | 53.6 | 28,568 | 3.56 ms | 65.9 MB | 100.1 MB | 161.2 MB | 492.4 MB |  |  |
| Bun without --aot: Bun.serve + Bun.SQL | 17.0 | 36.2 | 51.4 | 54.7 | 27,784 | 3.76 ms | 23.9 MB | 43.7 MB | 161.1 MB | 491.8 MB |  |  |
| Bun AOT (experimental): Bun.serve + Bun.SQL | 16.9 | 36.3 | 50.1 | 54.0 | 27,751 | 3.61 ms | 25.2 MB | 30.4 MB | 42.9 MB | 255.4 MB |  |  |
| Bun AOT (experimental): Hono + Bun.SQL | 17.4 | 36.7 | 51.1 | 54.0 | 27,446 | 3.28 ms | 26.5 MB | 32.8 MB | 43.2 MB | 255.9 MB |  |  |
| Bun AOT (experimental): Elysia + Bun.SQL | 17.3 | 37.5 | 52.4 | 55.5 | 26,765 | 3.55 ms | 33.3 MB | 42.7 MB | 65.4 MB | 300.3 MB |  |  |
| Go: Fiber + pgx | 17.2 | 38.4 | 65.8 | 66.2 | 26,213 | 3.88 ms | 13.5 MB | 21.3 MB | 14.3 MB | 198.1 MB |  |  |
| Java native (GraalVM): Vert.x + its Postgres client | 20.1 | 39.7 | 61.3 | 74.2 | 22,312 | 5.01 ms | 46.1 MB | 64.0 MB | 87.4 MB | 344.3 MB |  |  |
| Bun AOT (experimental): node:http + postgres (npm) | 18.3 | 40.4 | 58.4 | 59.9 | 24,924 | 4.13 ms | 31.5 MB | 49.1 MB | 60.9 MB | 291.3 MB |  |  |
| C# JIT: ASP.NET Core + Npgsql | 19.3 | 41.4 | 68.6 | 71.4 | 24,257 | 4.39 ms | 73.5 MB | 108.3 MB | 113.0 MB | 551.9 MB |  |  |
| Node: node:http + postgres (npm) | 21.0 | 42.1 | 58.3 | 60.8 | 23,913 | 5.58 ms | 70.9 MB | 107.0 MB | 153.8 MB | 477.7 MB |  |  |
| C# Native AOT: ASP.NET Core + Npgsql | 19.9 | 44.1 | 76.2 | 77.5 | 22,822 | 4.52 ms | 21.6 MB | 40.6 MB | 10.9 MB | 346.7 MB |  |  |
| Go: net/http + pgx | 22.0 | 46.9 | 75.6 | 76.3 | 21,469 | 4.27 ms | 10.7 MB | 17.7 MB | 10.8 MB | 191.1 MB |  |  |
| tsn: node:http + postgres (npm) | 21.0 | 46.9 | 74.4 | 75.3 | 21,476 | 4.18 ms | 18.3 MB | 21.2 MB | 12.7 MB | 194.9 MB |  |  |
| Node: node:http + pg | 22.2 | 51.3 | 93.5 | 77.5 | 19,646 | 9.36 ms | 69.9 MB | 107.5 MB | 153.8 MB | 477.6 MB |  |  |
| Blood: pkg/http + sql.pg | 16.1 | 61.4 | 82.7 | 98.3 | 16,322 | 6.43 ms | 5.4 MB | 9.0 MB | 2.6 MB | 174.8 MB |  |  |
| Perry: node:http + pg | 38.2 | 144.1 | 266.4 | 267.2 | 7,041 | 14.89 ms | 26.0 MB | 61.6 MB | 36.5 MB | 242.5 MB |  |  |
| Perry: node:http + postgres (npm) | 37.3 | 148.1 | 641.8 | 277.3 | 6,839 | 15.69 ms | 25.9 MB | 55.0 MB | 36.2 MB | 242.0 MB |  |  |
<!-- /generated -->

#### Postgres, same code and same hand-written driver (one core, servers)

**Own driver:** every row here uses `pg-wire.ts`, a small Postgres client written for this repo so that scriptc could take part (see [Keeping it fair](docs/api-benchmark.md#keeping-it-fair)).
Among themselves these rows compare compilers. Against other rows they count under [the best-build rule](#the-best-build-rule).

<!-- generated: versions latest-postgres own-driver -->
Run [2026-12-26-1024-postgres-x86_64](runs/bench-please/2026-12-26-1024-postgres-x86_64.json), 26 December 2026, median of 5 turns. [What image, install and image build mean](docs/api-benchmark.md#image-install-and-build-figures).

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary | image | install | image build |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Bun AOT (experimental): node:http + pg-wire.ts | 18.4 | 35.6 | 50.0 | 55.7 | 28,284 | 3.48 ms | 27.7 MB | 37.8 MB | 42.6 MB | 254.7 MB |  |  |
| scriptc: node:http + pg-wire.ts | 17.7 | 36.0 | 57.8 | 52.7 | 27,958 | 2.85 ms | 3.5 MB | 5.3 MB | 1.4 MB | 172.4 MB |  |  |
| Frozen control: Node: node:http + pg-wire.ts | 21.0 | 38.1 | 59.6 | 59.8 | 26,389 | 4.14 ms | 68.8 MB | 104.3 MB | 153.7 MB | 477.4 MB |  |  |
| tsn: node:http + pg-wire.ts | 20.9 | 38.4 | 61.7 | 60.4 | 26,234 | 3.48 ms | 13.0 MB | 12.7 MB | 6.4 MB | 182.4 MB |  |  |
| Node: node:http + pg-wire.ts | 20.8 | 38.8 | 59.9 | 60.7 | 25,959 | 4.01 ms | 68.8 MB | 103.6 MB | 153.7 MB | 477.4 MB |  |  |
| Deno: node:http + pg-wire.ts | 30.4 | 50.3 | 74.1 | 75.5 | 20,036 | 8.07 ms | 47.8 MB | 145.9 MB | 110.2 MB | 390.0 MB |  |  |
| Perry: node:http + pg-wire.ts | 38.1 | 65.7 | 133.3 | 113.1 | 15,366 | 6.75 ms | 18.2 MB | 43.2 MB | 24.5 MB | 218.5 MB |  |  |
<!-- /generated -->

#### SQLite (one core, servers)

scriptc, tsn, Node, Deno and Perry all use `node:sqlite` here, so one table is fair.

<!-- generated: versions latest-sqlite all -->
Run [2026-12-26-1245-sqlite-x86_64](runs/bench-please/2026-12-26-1245-sqlite-x86_64.json), 26 December 2026, median of 5 turns. [What image, install and image build mean](docs/api-benchmark.md#image-install-and-build-figures).

| Version | health | book | list of 20 | write | book req/s | book p99 | idle memory | memory after load | binary | image | install | image build |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Frozen control: Rust: axum + rusqlite | 16.3 | 20.9 | 35.6 | 37.0 | 44,000 | 1.86 ms | 9.2 MB | 12.8 MB | 3.2 MB | 175.8 MB |  |  |
| Rust: ntex + rusqlite | 16.6 | 21.0 | 36.2 | 36.2 | 45,248 | 1.82 ms | 17.6 MB | 20.8 MB | 5.4 MB | 180.3 MB |  |  |
| Rust: axum + rusqlite | 16.2 | 21.1 | 35.9 | 37.4 | 44,244 | 1.85 ms | 9.3 MB | 13.4 MB | 3.2 MB | 175.8 MB |  |  |
| Bun AOT (experimental): Bun.serve + bun:sqlite | 17.0 | 22.5 | 44.6 | 40.9 | 43,062 | 2.43 ms | 23.6 MB | 27.7 MB | 42.2 MB | 253.9 MB |  |  |
| Node: uWebSockets.js + node:sqlite | 15.7 | 22.5 | 54.0 | 41.4 | 43,236 | 2.43 ms | 57.3 MB | 75.9 MB | 161.0 MB | 492.2 MB |  |  |
| Bun without --aot: Bun.serve + bun:sqlite | 17.0 | 22.9 | 43.8 | 41.1 | 42,864 | 2.59 ms | 21.0 MB | 35.7 MB | 161.1 MB | 491.8 MB |  |  |
| Blood: pkg/http + sql.sqlite (bsqlite) | 15.8 | 22.9 | 49.1 | 56.3 | 43,123 | 2.56 ms | 9.8 MB | 27.3 MB | 6.4 MB | 182.4 MB |  |  |
| Bun AOT (experimental): Hono + bun:sqlite | 17.6 | 23.4 | 46.7 | 43.0 | 42,141 | 2.72 ms | 25.3 MB | 29.2 MB | 42.4 MB | 254.4 MB |  |  |
| Bun AOT (experimental): node:http + node:sqlite | 18.0 | 23.8 | 47.4 | 43.8 | 42,115 | 2.78 ms | 28.9 MB | 41.2 MB | 44.9 MB | 259.3 MB |  |  |
| Bun AOT (experimental): Elysia + bun:sqlite | 17.4 | 23.9 | 47.0 | 43.3 | 41,924 | 2.85 ms | 33.1 MB | 36.3 MB | 65.4 MB | 300.3 MB |  |  |
| scriptc: node:http + node:sqlite | 17.6 | 24.1 | 57.3 | 41.0 | 41,742 | 2.21 ms | 5.5 MB | 9.1 MB | 3.6 MB | 176.7 MB |  |  |
| Go: Fiber + zombiezen | 17.2 | 24.1 | 49.7 | 44.4 | 41,564 | 2.88 ms | 13.2 MB | 22.2 MB | 14.8 MB | 199.1 MB |  |  |
| Java JIT: Vert.x + sqlite-jdbc | 17.2 | 24.3 | 60.6 | 46.2 | 41,226 | 2.89 ms | 93.1 MB | 115.1 MB | 73.0 MB | 316.0 MB |  |  |
| Go: Fiber + mattn (cgo) | 17.1 | 25.1 | 59.0 | 45.0 | 40,083 | 3.05 ms | 13.4 MB | 21.8 MB | 12.6 MB | 194.8 MB |  |  |
| Deno: Deno.serve + node:sqlite | 17.5 | 25.4 | 74.1 | 46.9 | 39,678 | 1.85 ms | 47.5 MB | 132.9 MB | 110.2 MB | 390.0 MB |  |  |
| C# JIT: ASP.NET Core + Microsoft.Data.Sqlite | 19.4 | 26.2 | 59.6 | 45.5 | 38,205 | 2.78 ms | 68.0 MB | 103.6 MB | 113.3 MB | 552.4 MB |  |  |
| tsn: node:http + node:sqlite | 20.9 | 27.5 | 46.2 | 52.5 | 36,655 | 3.34 ms | 14.1 MB | 17.6 MB | 7.4 MB | 184.4 MB |  |  |
| C# Native AOT: ASP.NET Core + Microsoft.Data.Sqlite | 20.5 | 27.7 | 62.7 | 46.6 | 36,367 | 2.66 ms | 20.1 MB | 40.6 MB | 10.6 MB | 346.1 MB |  |  |
| Frozen control: Node: node:http + node:sqlite | 20.9 | 28.1 | 58.5 | 53.3 | 35,842 | 3.44 ms | 69.7 MB | 96.8 MB | 153.7 MB | 477.4 MB |  |  |
| Java native (GraalVM): Vert.x + sqlite-jdbc | 20.1 | 28.2 | 58.5 | 54.2 | 35,755 | 3.49 ms | 49.4 MB | 62.9 MB | 85.5 MB | 340.6 MB |  |  |
| Node: node:http + node:sqlite | 20.9 | 28.3 | 58.9 | 53.7 | 35,591 | 3.49 ms | 69.7 MB | 97.7 MB | 153.7 MB | 477.4 MB |  |  |
| Go: net/http + zombiezen | 21.7 | 29.8 | 54.6 | 53.5 | 33,758 | 3.70 ms | 10.2 MB | 19.9 MB | 10.7 MB | 190.9 MB |  |  |
| Perry: node:http + node:sqlite | 38.4 | 54.2 | 101.8 | 112.6 | 18,639 | 11.92 ms | 18.7 MB | 33.5 MB | 26.2 MB | 221.9 MB |  |  |
<!-- /generated -->

### Takeaways by language

<!-- written-from: 2026-12-26-1024-postgres-x86_64 2026-12-26-1245-sqlite-x86_64 -->

From the 26 December 2026 server tables above, unless a line says otherwise. A request here costs tens of microseconds, so only gaps you would act on are
listed: about 20% more CPU or larger, or a large difference in memory. Smaller gaps are left to the tables, and under 4% is a tie. Row names say which
table rows each line rests on.

**Limits:** one core, CPU per request and memory after load. This says nothing about multi-core throughput, and little about an app whose time goes
somewhere other than HTTP, JSON and one small query.

#### Rust

- **axum or ntex: tie on CPU** on every database route, on both databases. Pick on ecosystem. axum is the popular default and costs you nothing.
- **Setup measured** (the `Rust: axum` and `Rust: ntex` rows): tokio-postgres or rusqlite, fat LTO, mimalloc, a single-threaded runtime
  ([Rust's page](wiki/subsystem-rust.md)).

#### Go

- **Fiber over `net/http` if CPU is the limit:** on a lookup, `net/http` + pgx costs 22% more CPU than Fiber + pgx on Postgres, and `net/http` +
  zombiezen 23% more than Fiber + zombiezen on SQLite, and 21% more on a SQLite write. The other list and write gaps are smaller.
- **Memory is no reason to choose:** both servers stay around 20 MB.
- **On SQLite, zombiezen over mattn (cgo) if you return lists:** mattn costs 19% more CPU there. Writes tie.

#### TypeScript and JavaScript

**Before you pick on numbers alone:** Bun, Node and Deno ship stable releases, but Deno's team has joined Cloudflare and will end its development of the runtime after another year of fixes, around October 2027; it stays open source. scriptc looks promising, with the least memory of any runtime measured here (its Postgres figure uses this repo's own driver), but its makers call it experimental and it supports only a subset of JavaScript, TypeScript and Node.js APIs. In the makers' words, as of 30 December 2026:

| Runtime (version measured) | In its makers' words | Source |
|---|---|---|
| Bun (1.5.0) | "stable and production-ready" | [Bun 1.0 announcement, 2023](https://bun.com/blog/bun-v1.0) |
| Bun's `--aot` compiler (1.5.0) | "Experimental"; the [1.5 post](https://bun.com/blog/bun-v1.5) says it is "already in production", compiling Claude Code | [bundler docs](https://bun.com/docs/bundler) |
| Node (26.15.1) | the 26.x line is "Active LTS" | [release schedule](https://github.com/nodejs/release#release-schedule) |
| Deno (2.9.10) | "After that year we will end our development of the Deno runtime." | [Deno is joining Cloudflare, 9 October 2026](https://deno.com/blog/cloudflare) |
| tsn (0.7.0) | no stability statement found; it "is under active development" | [README](https://github.com/typenoon/tsn#roadmap) |
| scriptc (0.6.0) | "experimental" | [README](https://github.com/vercel-labs/scriptc#readme) |
| Perry (main at e8516c3) | "pre-1.0 and changes quickly" | [perryts.com](https://www.perryts.com/) |

- **On a lookup, CPU rarely decides the runtime.** The best builds of Deno, Node (uWebSockets.js), Bun, scriptc and tsn are within about 15% of each other
  on Postgres (tsn's and scriptc's, and Bun's lowest row, use the own driver). Perry is the exception.
- **Memory does differ:** on Postgres, scriptc about 5 MB (own driver), tsn about 13 (own driver), Bun about 30, Node about 100, Deno about 125.

**Bun**

- **Use `Bun.serve` with `Bun.SQL` or `bun:sqlite`** (the `Bun AOT (experimental): Bun.serve` rows): built in, and on Postgres 70% less memory than Node's best.
- **`--aot` is a size choice:** it ties on lookup CPU and makes the binary 73% smaller.
- **`postgres` (npm), Hono and Elysia:** none costs enough CPU to decide on. Pick on the API you want.

**Node**

- **The popular default, `node:http`, costs CPU:** 19% more than uWebSockets.js per Postgres lookup and 26% more on SQLite, with the same
  driver. Memory is about the same, around 100 MB on Postgres.
- **`postgres` (npm) over `pg`:** even with pipelining on, `pg` costs 22% more CPU on a lookup, 28% more on a write and 60% more on a list
  (`Node: node:http + pg`).
- **Try:** switch `pg` to `postgres` first, then the server to uWebSockets.js if CPU is still the limit.

**Deno**

- **Use `Deno.serve`:** the `node:http` row costs 49% more CPU on a Postgres lookup, though it also runs a different driver (own driver).
- **Budget for memory:** 4.1x Bun's on Postgres.
- **On SQLite, check your lists:** `node:sqlite` on Deno costs 69% more CPU than Bun on a list of 20.

**tsn**

- **Small memory:** about 20 MB on Postgres with `postgres` (npm), 79% less than Node's best.
- **Its own-driver row flatters it:** `postgres` (npm) costs 22% more CPU than `pg-wire.ts` (own driver). Use `postgres` for anything real,
  since the own driver has no passwords or TLS.

**scriptc**

- **The least memory of any row:** about 5 MB on Postgres (own driver) and 9 MB on SQLite, against Bun's 30.
- **Postgres is the catch:** it can't compile `pg` or `postgres` yet, so its only build uses the own driver.
- **On SQLite, lists cost 31% more CPU than Bun's.** A small service that mostly reads and writes single rows is the thing to try.

**Perry**

- **Not yet for CPU-bound services:** on a lookup its best build costs 85% more CPU than Bun's on Postgres (own driver) and 2.4x Bun's on SQLite, and
  4.1x with a published Postgres driver.
- **With a published driver, use `pg` if you return lists:** `postgres` (npm) costs 2.4x as much on a list. Lookups tie.
- **Try the latest release next to a build of main:** an [18 December SQLite experiment](docs/api-benchmark.md#sqlite-tuning-experiments-on-the-servers) found the November
  release using 35% to 40% less CPU than that day's main. The two have not been compared since.

#### Blood

**Where it is strong**

- **Memory on Postgres:** about 9 MB, 49% less than Go's best and 70% less than Bun's. Only scriptc is clearly lower (own driver); Rust's axum uses 11 MB.
- **The HTTP server:** the no-database route ties Rust and Node on uWebSockets.js.
- **SQLite reads:** lookups tie Bun, and lists tie Go Fiber.

**Where it trails, and the likely cause** (none of these causes has been isolated on the servers)

- **Postgres database routes:** 2.2x the CPU of Rust on a lookup, 2.0x on a list and 92% more on a write (`Rust: ntex`, `Rust: axum`). Against Go Fiber it is 60% more
  on a lookup, 26% more on a list and 48% more on a write.
  `sql.pg` gives each query a connection to itself, waits for the answer and hands the request to a worker thread. tokio-postgres keeps several requests'
  queries in flight on one connection.
- **SQLite writes:** 56% more CPU than Rust's and 27% more than Go Fiber's. `bsqlite` is SQLite rewritten in Blood, where the others run C SQLite.
- **SQLite memory:** about 27 MB after load, 2.0x Rust's axum.
- **Overflow checks** stay on in Blood's release builds and are off in the Rust and Go builds. The cost is not measured.
- **io_uring:** Blood's HTTP server prefers it, but [Docker's default seccomp profile](https://github.com/moby/profiles/blob/main/seccomp/default.json) blocks
  it, so the Blood rows fall back to polling. Separate "seccomp off" rows allow it, and are not like for like with any other row.
- **The code has moved on since these tables:** the service now builds with v0.0.30 and calls `bsqlite` directly on SQLite. In a
  [2 January 2027 run against Rust's axum](docs/api-benchmark.md#blood-v0030-on-servers-2-january-2027) the Postgres gap on a lookup fell from 118% to 73%,
  and a SQLite lookup went from 9% behind to 5% ahead.

**What would help most**

- **Connection sharing with pipelining in `sql.pg`.** `pkg/pg` can already pipeline one caller's batch (`pg.Pipeline`); what is missing is several requests
  sharing a connection. Running queries on the server thread without that is not a shortcut: it cost 51% more CPU on a lookup in a
  [laptop experiment](wiki/subsystem-blood.md#what-was-tried).
- **A profile of the SQLite write path** against C SQLite.

## Supporting the runs

The server runs are paid out of pocket. [Buy me a coffee](https://www.buymeacoffee.com/keonik) to fund more of them; multi-core runs will only
happen if support covers them. [What each run cost](docs/costs.md).

## Licence

MIT

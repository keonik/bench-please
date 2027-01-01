# Adding results

Every run the site shows is a file in `runs/<project>/`, in the format of [ADR 0001](adr/0001-one-run-format-for-every-project.md). Importers write them. Never edit one by hand.
Only public repos are imported, and a results file must be committed in its repo so the run can name the commit.

## A new run of the API benchmark

1. Run `./bench.sh` (and `./bench.sh --db sqlite`), or `./tries.sh`. They write `results/<run>.tsv` and `.json`.
   For [install size and build time](api-benchmark.md#image-install-and-build-figures), the `results/builds*.jsonl` of the images it measures must be there too.
2. Commit those files, then run `bun scripts/results/build.js`. It converts them into `runs/bench-please/`, rebuilds the page and rewrites the generated tables in the README and docs.
3. Fix what it reports. A new full server run makes the text written about the previous one stale: reread it, then update its `written-from` marker.

Published server numbers come only from the owner's runs. [CONTRIBUTING.md](../CONTRIBUTING.md) says what to send instead.

## A new run of an imported project

Clone its public repo and run its importer, which only reads the clone, then rebuild:

```sh
bun scripts/import/fibrin.js <clone of keonik/aloha-html>
bun scripts/import/eel.js <clone of keonik/eel>
bun scripts/import/tiny-captcha-reader.js <clone of keonik/tiny-captcha-reader>
bun scripts/results/build.js
```

Each importer reads particular files. An aloha-html run is picked up from `bench/results/<date>-v<version>.json` in its repo, with versions read from `bench/RESULTS.md` at that commit, and `unrecorded` means that report does not name one. A `<date>-wide.json.gz` run there is read as four suites: full HTML5 tree builders, other tree builders, parsers that build no tree and command line tools. Its `-wide-conformance.json` is not imported. For the others, the paths are at the top of the importer.
A run with a new suite or file name may need a change to the importer.
aloha-html was called Marrow, then Fibrin. Its project id, run folder, importer and view names stay `fibrin`, so that old links keep working.

## A new project

1. Write `scripts/import/<project>.js`. Export `PROJECT` (title, repo, and a view per category and kind of measure, with a `caveat` and a `headlineCase`) and `importRuns`, and end with `main(import.meta, PROJECT, importRuns)` from `scripts/import/source.js`. `scripts/import/tiny-captcha-reader.js` is the smallest example.
2. Mark a run `unequal` when its subjects do not do the same job. It then never makes a headline.
3. Run the importer on a clone, then `bun scripts/results/build.js`. The project appears on the page and in the generated tables; nothing else registers it.
4. Add it to `scripts/results/projects.test.js` and, above, to the importer commands.

## A new category

Only when a run answers none of the existing questions. Follow "Adding a category" in [ADR 0001](adr/0001-one-run-format-for-every-project.md#categories-and-tags).

## Generated sections

Text between `<!-- generated: ... -->` and `<!-- /generated -->` comes from `runs/`. `bun scripts/results/docs.js` rewrites it, and so does `bun scripts/results/build.js`.
`<!-- written-from: ... -->` names the runs a hand-written part describes. CI runs `bun scripts/results/docs.js --check`, which fails on a stale table, on text written from a run that is no longer the newest, and on a link or path that does not exist.

# Docs

Result tables and headlines in the README and docs are generated from `runs/`: run `bun scripts/results/docs.js`, never edit between `generated` markers. When a change moves a file, adds a project or changes the page, update the docs in the same pull request, then run `bun scripts/results/docs.js --check`.

# Comments

No new comments. A reason goes in a name, a test name, an ADR or a `wiki/decision-*.md` page.

`scripts/comments.sh check` fails on any comment above the per-file count in `comment-baseline.json`. When it reports a stale baseline, run `scripts/comments.sh baseline`. A renamed file carries its entry by hand.

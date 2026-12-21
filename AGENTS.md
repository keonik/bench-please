# Comments

No new comments. A reason goes in a name, a test name, an ADR or a `wiki/decision-*.md` page.

`scripts/comments.sh check` fails on any comment above the per-file count in `comment-baseline.json`. When it reports a stale baseline, run `scripts/comments.sh baseline`. A renamed file carries its entry by hand.

# Diff two texts faster — a faster drop-in for makefun-diff 1.0.0

[![make.fun](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/szh1113/diff-speed-20261127/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/szh1113/diff-speed-20261127/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

A faster drop-in for make.fun's own makefun-diff 1.0.0, built for the
[make.fun diff-speed bounty](https://make.fun/bounty/diff-speed-01-run-20261126).
`solve.js` returns exactly makefun-diff 1.0.0's patch for every `{ old, new }` pair —
same lines, same Myers tie-break (the deletion wins ties), same hunks — but runs the
search over interned line ids and one `Int32Array` V-array per edit distance instead of
linked-list path objects, so it answers the same and gets there much sooner. `main.ts` is the harness
driver: it reads every case from `/input/cases.json`, answers each with `run`, and writes
`/output/answers.json`.

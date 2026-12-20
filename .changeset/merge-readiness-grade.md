---
"humanity-plus-commons": minor
---

`review-pr` now grades merge readiness. Every report carries a `high` / `medium` / `low` grade answering "how likely is this to break after merge?", built from what the run actually exercised (the checks that cover the changed files, tests seen failing without the change, probes, verify-skill runs, adversaries) and not from how short the findings list is. The grade has hard caps, always says what would raise it, and replaces the verdict's confidence label in the report, the findings file and the published review.

What changes for you without doing anything:

- **The findings file.** `verdict.confidence` is gone; read `readiness.grade` instead. A findings file written by an earlier version still renders and publishes, without a grade.
- **Adversaries run by default.** On a behavioural change at the medium tier or larger, on your own checkout or under the repo's `## Trust`, adversary seats now execute the change in scratch worktrees without the `interrogate` arg, in `review-fix` too. That costs a few more agent runs per review. `interrogate[=N]` still forces it on a smaller change; `interrogate=0` turns it off. A repo that opted into `execution: collaborators` gets these seats on collaborators' PRs as well.
- **Update every install together.** A findings file written by this version and rendered or published by an older copy of the skill prints "undefined confidence".
- **No vendor gets a seat for being installed.** An adversary seat used to go to the Codex CLI when it was on your `PATH`. Now a seat goes to another vendor only when you name it: add `second: codex` under `## Review roles` in `REVIEW.md`, or pass `second=codex`, to keep that seat.

New: the `second=<runner>[:<model>]` arg, or a `second:` line under `## Review roles`, brings in one other model family. On a behavioural change it grades readiness independently from the same evidence, with the lower of the two grades standing and the reason for the gap on the card; from the medium tier up it reads the change once; and it takes one adversary seat when adversaries run. Antigravity's `agy` can now take that adversary seat. It runs commands on your machine under your own login, the way a Claude adversary seat does; its sandbox flag did not keep a probe from writing outside the seat's folder, so what bounds the seat is the trust gate and its brief.

`render.ts <findings.json> --check` checks a findings file without writing a page; findings-only runs (`review-fix`) now call it, so a readiness block that breaks a rule is refused there too.

Also fixed, in the primitives lens and its report: a broken invariant that was also listed as touched printed twice, a string in place of a list printed one line per character, and the lens now says how to classify a new writer outside a primitive's `sources` and a deleted guard test.

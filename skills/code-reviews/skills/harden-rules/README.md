# harden-rules

Replaces a repo's rule prose with executable guards, and proves nothing was
lost on the way. `fix-the-class` raises one rule to a guard; `harden-rules` is
the loop around it for a whole `AGENTS.md` and its convention docs, with the
bookkeeping a rewrite of that size needs.

## What it does

1. **Inventory**: lists every file that states rules (`AGENTS.md` and
   `CLAUDE.md` at any depth, `REVIEW.md`, `docs/conventions/**`,
   `.cursor/rules/**`) and splits each into claims, one ledger row per claim
   with its source line and how strongly the source binds (`hard` or `soft`).
2. **Decides** one destination per row: a `guard` (a type, lint rule, test, or
   check), a `prose only` row in the rules table with the reason nothing can
   enforce it, `delete` with a reason, or `keep` for text that is not a rule.
3. **Converts**: each `guard` row goes through `fix-the-class`; each
   `prose only` row is written into `## Rules and what enforces them`.
4. **Proves** every rule that moved with one planted violation in a scratch
   worktree. A guard passes when the repo's check command passes without the
   plant and fails on it.
   A prose rule passes when the `conventions` lens, given the new rule files
   and the planted diff, reports it in both of two runs, at a severity that
   matches the source's emphasis.
5. **Gates**: `check-ledger.ts` reads the ledger and exits non-zero when a
   line of the old text is in no row, a row has no destination or holds more
   than one claim, a moved row has no passing proof, a hard rule is now graded lower with no recorded
   reason, or the files about to ship still hold a line the ledger moved or have lost one it kept.
   The old prose is deleted only after it passes.
6. **Reports** what could not be proven, what was lowered, what moved where,
   what was deleted and why, and the rules-table diff.

## When to run it

On evidence, not on a schedule: when `review-pr` has marked the same rule a
class for resting on prose in two reviews, or when more than ten rows of the
rules table say `prose only`. For one rule corrected just now, use
`/fix-the-class`.

Skills and overview prose are out of scope. Whether they earn their place is a
question about tasks, which a planted violation cannot answer.

## Safety: this skill rewrites your agent instructions

It runs **only on a repo and branch you own**: it runs the repo's checks,
commits, and deletes from the instruction files every later session reads.
Plants are made in a scratch worktree and never reach the branch. Nothing is
deleted on the agent's own judgment: the gate script decides, and the files
that were proven are the files that ship.

## Installing

It needs `fix-the-class` and `review-pr` beside it:

```sh
npx skills add Humanity-Plus/commons --skill harden-rules --skill fix-the-class --skill review-pr -g
```

Or run `npx skills add Humanity-Plus/commons` without `--skill` to pick from the
whole toolkit; Claude Code users can instead install the toolkit as the
`hp-review-toolkit` plugin (see the repo README). Pick one lane, not both. The
gate script needs [bun](https://bun.sh).

## Usage

- **`/harden-rules`**: run the whole pass on the current branch. See
  `SKILL.md` for the procedure and the ledger's shape.
- **`bun check-ledger.ts [ledger] [--shipped <commit>]`**: the gate on its own, from inside the
  repository. Default ledger: `review-report/rules-ledger.json`. `--shipped` also holds the rule
  files at that commit to the ledger, line by line.

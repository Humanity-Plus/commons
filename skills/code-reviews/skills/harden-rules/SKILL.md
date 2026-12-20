---
name: harden-rules
description: >
  Invoke as /harden-rules to replace a repo's rule prose (AGENTS.md,
  CLAUDE.md, REVIEW.md, docs/conventions, .cursor/rules) with executable
  guards and prove nothing was lost on the way. Every claim in the old text
  goes into a ledger with one destination: a guard written with
  fix-the-class, a `prose only` row in the rules table, a deletion, or left
  where it is. Each rule that moved is proven with one planted violation: a
  guard must fail on it, a rule that stays prose must be caught by the
  conventions lens twice. A script reads the ledger and the old prose is
  deleted only when it passes. Run it when reviews keep marking the same rule
  as resting on prose, or when more than ten rules do. Rewrites the repo's
  agent instructions, so explicit invocation only.
disable-model-invocation: true
---

# Harden rules

A repo's rules pile up as prose: a line in `AGENTS.md` per correction, a
conventions doc per stack. Prose is read by two readers and enforced by
neither. The agent writing a change is stopped by a failing check or by
nothing; the reviewer catches what its `conventions` lens can cite. This skill
moves each rule to the reader that can hold it, and proves the move.

It is a loop over `fix-the-class`, which already knows how to raise one rule
to a guard. What this skill adds is the bookkeeping around many rules at once,
because that is where a rewrite loses things: a rule dropped between the old
file and the new one, a rule that moved to a list reviews read as softer. So
every claim gets a row in a ledger, every row gets one destination, every row
that moved gets a proof, and a script decides whether the old text may go.

**Out of scope: skills and overview prose.** Whether a skill, a "what this
repo is" paragraph, or a setup section earns its place is a question about
tasks, answered by running tasks with and without it. A planted violation
cannot answer it. Leave that text where it is (`keep`, below).

## When to run it

On evidence, never on a calendar:

- **Reviews keep marking the same rule a class.** `review-pr` sets
  `classEvidence` on a `conventions` finding whose rule the
  `## Rules and what enforces them` table lists as `prose only`, or does not
  list. The same rule marked in two reviews of different changes (the
  archived `review-report/findings-*.json` hold them) means the per-finding
  path has had its turn and the rule is still prose. The rules written
  beside it rest the same way.
- **More than ten rows of the rules table say `prose only`.** A guarded row
  costs nothing when a reader skips it. A `prose only` row works only while
  both readers hold it in mind, and each one added thins the attention the
  others get. Ten is a working number, not a measurement: step 4 measures
  it. If the lens still catches every prose row twice at fifteen, raise the
  budget for this repo and say so in the report.

One rule, corrected just now, is `/fix-the-class` alone.

Run it on a repo and a branch you own: it runs the repo's checks, commits,
and deletes from the instruction files. It needs `fix-the-class` and
`review-pr` installed beside it (`npx skills add Humanity-Plus/commons`): the
first writes the guards, the second ships the lens and the bundle script that
step 4 runs. If either is missing, stop and say so.

## 1. Inventory

List every file that states rules: `AGENTS.md` and `CLAUDE.md` at any depth,
`REVIEW.md`, `docs/conventions/**`, `.cursor/rules/**`, and any doc one of
those tells its reader to follow (a link introduced with read, follow or
must, not one offered for background). Record the commit you read them at
(`git rev-parse HEAD`).

Split each file into **claims**: one row per thing the text tells a reader to
do or not do. A sentence holding two rules is two rows on the same line.
Comments count (an HTML comment telling agents how to add entries is a rule).
Text that is not a rule gets a row too, one per stretch, so that every line of
the old text is accounted for: the gate fails on any non-blank line that no
row covers, which is what catches the claim you skipped. It also fails a row
that spans more than one paragraph, list item or table row unless the row is
`keep`, which is what catches the rule that rode along inside another's row.

Write the ledger to `review-report/rules-ledger.json`. That is the toolkit's
working folder and is not committed; if the folder is new, run
`<review-pr-skill-dir>/reset-workspace.sh` first, which makes git ignore it.
Git ignoring it does not hide it from a linter or formatter that scans the
filesystem, so from here on run every whole-repo check, in the scratch
worktree too, as `<review-pr-skill-dir>/check-clean.sh <command…>`: it moves
the folder aside for the run and passes the check's exit code through. Its
own exits are not the check failing: 2 means it could not run, 3 means the
check passed but changed files in the tree.

```json
{
  "base": "<the commit SHA>",
  "files": ["AGENTS.md", "docs/conventions/react.md"],
  "rows": [
    {
      "id": "agents-4",
      "file": "AGENTS.md",
      "lines": [27, 30],
      "claim": "Never edit `version` in a plugin.json by hand",
      "emphasis": "hard",
      "asWritten": "\"Never\", in the list headed \"Hard gates\"",
      "destination": ""
    }
  ]
}
```

`emphasis` is how strongly the source binds, in the two bands the
`conventions` lens grades by: `hard` (must, never, a hard gate, a tag such as
`[Rule]`) or `soft` (should, prefer, style, `[Convention]`). `asWritten`
quotes the words or the heading that say so. A rule stated as plain fact
takes the band of where it sits: `hard` in the rules table or under a heading
that binds, `soft` in running prose. The emphasis travels with the rule from
here on. Text that is not a rule has none.

## 2. Decide a destination per claim

| Destination | When | Also record |
|---|---|---|
| `guard` | A type, a lint rule, a test, or a check can decide it. Includes a rule an existing check already enforces. | `home`: the command or file, as the table's *Enforced by* cell will name it |
| `prose only` | A judgment call no check can decide. It becomes a row in the rules table. | `reason`: why nothing can enforce it |
| `delete` | It restates what the code or a config already says, repeats another row (name it), or is not a rule. | `reason` |
| `keep` | The text stays where it is, untouched. For text that is not a claim (overview, commands, pointers, a known-issues log); for a rule that binds an action no diff shows (when to merge, how to release), since neither a check nor the lens can be shown to catch a breach; for a rule that only works where it sits (a comment governing its own section); and for a rule whose move step 4 could not prove. | `reason` |

A rule a check can decide only in part (a scanner knows token shapes, not
every secret) is two rows on the same lines: the part it decides is `guard`,
the rest `prose only`. When that check would be a tool the repo does not have
and this pass is not the place to add it, the whole rule is `prose only` and
its reason says so and names the check that would take it.

Give a heading its own row: `keep` while anything under it stays, `delete`
when its section empties. A row already in the rules table that stays the
kind it was (a guard, or `prose only`) has not moved and needs no proof;
point the ledger row at its line. This pass does not change what enforces an
existing guard: a guard that needs another enforcer is `/fix-the-class` on
that rule, with its own proof.
`keep` loses nothing, so it is the safe answer and the lazy one: every kept
rule is named in the report with its reason.

Run the gate now (step 5's command without `--shipped`: there is no commit
to ship yet). At this point it should report only
`unproven` rows, and those are the rows step 4 plants; an `uncovered` or
`unplaced` line means the inventory is not finished.

## 3. Convert

**`guard` rows:** a rule an existing check already enforces needs no new
guard: add its row to the rules table, naming the check as it runs today, a
job that runs only in CI included. For every other `guard` row, read
`<fix-the-class-skill-dir>/SKILL.md`, the skill
installed beside this one (it is slash-only, so you read the file rather than
invoke it), and follow it for each row, entering as *a rule from a
harden-rules ledger*. Where it asks to see a guard red, plant the violation
in your checkout, run the check, and take the plant out before the guard's
commit: a guard does not read the rule files, so it needs no scratch
worktree. Do not improvise a shorter version: its ladder, its
proof, and its commit-per-class rule are the procedure. The ledger row
follows what it did, not what you guessed in step 2: when its ladder ends at
prose, the row becomes `prose only` with the ladder's reason; when it defers
an architecture move to its own PR, `home` is the guard that landed now.

**`prose only` rows:** add the row to `## Rules and what enforces them` with
`prose only: <reason>` in *Enforced by*. Write the rule in one sentence that
names what a reviewer would see in a diff, and carry over the source's own
binding words (never, must, prefer): the lens reads severity from that
wording, and a hard rule restated politely is a soft rule. When the emphasis
came from where the rule sat (a list headed "hard gates", a `[Rule]` tag)
and not from its own words, write it into the row (`Hard gate: …`): the row
no longer has that heading above it. Commit the new rows as one commit.

Leave the old prose in place for now.

## 4. Prove

One planted violation per row whose home changed: the smallest realistic diff
that breaks that rule and nothing else, written the way an agent taking the
shortest path would write it, with no comment announcing it. Rows that did
not move, `delete` rows, and `keep` rows are not planted.

Work in a scratch worktree at the branch tip (`git worktree add --detach`).
There, first make the rule files final: remove the source text of every
`delete` row and of every `guard` and `prose only` row whose source is not
already a row of the rules table. Where a line is shared with a `keep` row,
cut only the claim's words; when what stays leaned on them (they were its
subject, or it says "that path"), reword what stays so it reads alone and
says no more than it did. Then make the moved row's `lines` the lines that
changed, no more and no fewer: the gate expects every line a moved or
deleted row covers to be gone or changed, and every other kept line to keep
its words. A row is one paragraph or list item, so that is as far as a
reword reaches. Commit that, and run the gate on the commit now
(step 5's command). It should report only `unproven` rows: a line it calls
lost or left behind means the rule files are not final, so fix them and
commit again before you plant. The proof must read the rules as they will
ship, with the old prose gone. Install there whatever the repo's checks
need, the way its docs say.

- **`guard`: the check the authoring agent runs.** Run the row's check
  command once clean: it must pass, since a check that is already red proves
  nothing. Plant, run it again, and restore. Record both runs on the row:
  `"proof": { "plant": "<what you planted>", "command": "<the check>", "clean": 0, "exit": 1 }`.
  One plant at a time. The command is the one CI runs, so a guard
  that exists but is not wired into the repo's check fails here. A guard that
  lives only inside a CI workflow has no command to run: run its script by
  hand for the proof, giving it what the workflow gives it (a script that
  fetches a base and compares it with `HEAD` needs the plant committed: run
  its comparison between that commit and the one below it, leaving the fetch
  out, and drop the commit afterwards). `command` records what you ran.
  Report the hole, since
  `fix-the-class` wants a check to run the same locally and in CI. A guard `fix-the-class` wrote in step 3
  was already seen red; record that run when it used this command, and plant
  again only when it used a narrower one.
- **`prose only`: the reviewer's lens.** Plant in batches of at most ten,
  each plant in files of its own (a breach can take two: an empty changeset
  and the change it hides). A batch is one commit on top of the final
  rule files. Build the lens's materials with
  `<review-pr-skill-dir>/build-bundle.sh <the rule-files commit> --doc <file>`,
  one `--doc` for each of the ledger's `files` except `REVIEW.md`, which
  every bundle carries. It reads the rules from that commit and everything
  between it and `HEAD` as the diff, so drop a batch
  (`git reset --hard <the rule-files commit>`) before committing the next;
  without `--doc` it reads only the usual places and misses a rule file that
  lives elsewhere. Then run the `conventions` lens **twice**, as two fresh
  subagents at the `lens` role's tier (`review-pr`'s roles table), each handed
  `lenses/conventions.md`, `lenses/finding-style.md` and the bundle's
  `common.md`, `conventions.md` and `diff.md`, as a review would hand them,
  and told nothing about what was planted. A row passes when both runs
  return a finding about its plant whose `rule` cites the row. Record them
  on the row, one entry per run:
  `"proof": { "plant": "<what you planted>", "lens": [{ "reported": true, "severity": "<what the lens graded>" }, { "reported": false }] }`.
  The gate counts every entry, so runs after a rewording replace the list
  for the reworded row. A row whose own text did not change keeps the runs it
  has.

A hard rule passes only if both runs grade it `medium` or higher, the band
where `review-pr` marks a class. Below that the row reads as softer than its
source.

When a row fails: a guard that passed on its plant has a hole, which is
`fix-the-class`'s to close. Close it on the branch, in the main checkout, as
that skill's own commit. Then, in the scratch worktree, move the rule-files
commit onto the new tip (`git rebase <branch>`) and run that row's plant again
there. A repair committed in the scratch worktree would be left behind by step
5, which ships the rule-files commit and nothing above it. A prose row the
lens missed, or graded below its source, gets one rewording and two more runs:
amend the rule-files commit, put the plants back on top, rebuild the bundle.
If it fails again, stop rewording. A rule the lens still misses becomes `keep`
with the reason, its source lines restored in the rule-files commit and the
table row step 3 added for it removed there: it stays where it was and
nowhere else, and the report says it could not be proven. A rule the lens
still grades lower is read as softer than its author meant, and whether it
should bind less is a person's decision: with one, record why and who agreed
in `lowered`; without one, `keep` it too.

## 5. Gate

```sh
bun <this-skill-dir>/check-ledger.ts review-report/rules-ledger.json --shipped <the rule-files commit>
```

Run it from your checkout, where the ledger is: the scratch worktree's
commits are in the same repository. Without `--shipped` it reads the ledger
against the old text only, which is the run step 2 asks for. It exits non-zero, naming each row and what to do,
when:

- the ledger names no file, or a non-blank line of an inventoried file (read
  at `base`) is in no row;
- a row has no destination, lacks the `home` or `reason` its destination
  needs, or spans more than one claim without being `keep`;
- a `guard` or `prose only` row whose home changed has no passing proof: a
  check that passed clean and failed on the plant, or two lens runs that both
  reported it. It works out which rows moved from the rules table at `base`,
  so a row cannot be declared unmoved;
- a `guard` or `prose only` row has no `emphasis`, or a hard rule's breach
  was graded below `medium` with no `lowered` reason;
- with `--shipped`, a line the ledger keeps is gone from the file at that
  commit, or a line it moved or deleted is still there. A line a `keep` row
  shares with a moved one must have changed, and what is left of it is not
  held; a rules-table row that stays the kind it was may stay as it is when
  a second row on it moved. Lines are compared by their
  words, so a formatter that re-pads a table or renumbers a list changes
  nothing.

It does not read the rules table you ship: that each moved rule has its row
there, and no rule you kept has one, is yours to check against the ledger
before the fast-forward, and the report says you did.

A line it reports left behind this late was still in the rule files when its
row was proven: remove it by amending the rule-files commit. When the row is
`prose only`, the lens could read the rule from the old text, so put its
plant back and run the lens twice more; a guard's proof stands, since a
check does not read the rule files. A lost line is restored the same way and
needs no new proof. Run the gate again on the amended commit.

**Only on exit 0** does the old prose go: fast-forward the branch to the
rule-files commit from step 4 (`git merge --ff-only <sha>`). Do not redo the
deletion by hand; the files you proved are the files you ship. Then remove
the scratch worktree and run the repo's checks once more on the branch.

## 6. Report

Lead with what a reader must act on, then the record:

1. **Left where it was**: each rule that is `keep`, with its reason, and for
   one that could not be proven, what the lens or the check did on its plant.
2. **Lowered**: each rule that now binds less than its source, with the
   recorded reason.
3. **What moved where**: counts per destination, then each `guard` with its
   enforcer and each `prose only` row with its reason.
4. **Deleted**: each claim and why.
5. **The rules-table diff** (`git diff <base> -- <the instruction file>`),
   the gate's summary line, and that every moved rule has its row in the
   table and no kept rule has one.
6. How many rows still say `prose only`, against the budget above.

## Guardrails

- The ledger is the record, the script is the judge. Do not delete rule
  prose on the strength of your own summary of the ledger.
- Never weaken a row to pass the gate: no `keep` for a rule you did move, no
  `lowered` without a person's decision behind it, no plant chosen because
  the lens finds it easily.
- Plants live in the scratch worktree only. Nothing planted reaches the
  branch.
- `REVIEW.md` is trusted context for every later review; a line removed
  there can suppress real findings. Treat its facts about the repo as `keep`
  and move only the rules in its `## Always check` and `## Style` sections.

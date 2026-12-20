# review-pr

Multi-lens code review for a PR or local branch that ends in a self-contained HTML
report. The lens method draws on the [unlearn.dev](https://unlearn.dev) course.

## What it does

Runs independent **lenses** over one diff, verifies the findings, and renders a
report with visualizations, code snippets, and `file:line` permalinks.

| Lens | Question it answers | Source |
|------|---------------------|--------|
| **triage** | What changed, grouped by feature area and risk? | runs first, drives ordering |
| **first-five** | The 5 things automated changes get wrong (errors, input, external calls, mutations, deps) | bug hunt |
| **conventions** | Does the change follow the repo's own convention docs / `AGENTS.md`, tech-stack idioms, and sibling precedent? (structure, readability, DRY, naming, types, reuse of shared infra) + a per-area scorecard | craft, docs + siblings |
| **warm** | Are new/upgraded dependencies **W**orth it, **A**live, **R**ight-sized, **M**aintained securely? | deps only |
| **zombies** | What high-value tests are missing? (Zero/One/Many/Boundaries/Interface/Exceptions/Simple) | test gaps |
| **preflight** | What must happen to deploy safely? (DB, infra, config, ops) | pre-merge |
| **intent** | Does the diff match what the change claims to do (PR body, linked issues, spec files)? | when a spec source exists |
| **seams** | Do the sides of every contract the diff crosses still fit together (area↔area, app↔platform, app↔library)? | when triage finds interfaces |
| **primitives** | What did the change do to the system's primitives (composes / extends / adds, per Kent C. Dodds' scale), and did it invent shapes outside the repo's `primitives.yaml` map? | needs a primitives map |
| **blast-radius** | What does the change reach beyond the diff — other readers of the same bytes, the library at its pinned version, the path production actually runs, timing, rollback — and what is the one **safety fact** it is safe because of, proven how far? | medium tier and up |

Two more subagent passes are not lenses but part of the pipeline: **verify** (a
skeptic check per finding) and the **arbiter** (Phase 3.5 — regrades severity
relative to the whole report, groups repeated defect classes into one finding with
a `locations` list, and folds findings beyond the report budget into a collapsed
section instead of dropping them).

## Architecture

```text
Phase 0   Resolve input (gh PR or local git diff) → base, head SHA, repo, counts;
          load review context + discover convention docs (base branch, drift-checked);
          detect behind-base state → merge-forward framing; worktree preflight;
          hook-neutralized checkout
Phase 1   triage                     [1 subagent; inline under ~150 distinct lines]
          → feature-area risk map + interfaces
          └─ decide sharding: > shard-threshold (default 400) changed lines
             AND ≥3 feature areas → Phase 2 shards by triage's map
Phase 2   first-five, conventions,   [parallel subagents] → Finding[] each
          warm, zombies, preflight,                         (+ conventions scorecard,
          intent, primitives,                                  primitives systemChange,
          blast-radius                                         blast-radius safety fact)
          ├─ tiered by triage: light (the ladder row in SKILL.md) → medium (single feature
          │  area under the shard threshold: combined bugs+tests generalist +
          │  conventions + globals) → full fan-out (multi-area) → sharded
          ├─ materials inline (or the bundle/ files build-bundle.sh writes, above ~10KB of context and diff)
          ├─ sharded, risk-tiered: high-risk areas get per-(lens × area) shards;
          │  medium-risk areas one combined bugs+tests generalist each; low-risk
          │  areas share one pass; conventions shards by doc scope;
          │  + seams lens (whole-diff, cross-area contracts only);
          │  intent / preflight / warm / blast-radius stay whole-diff (inherently global)
          ├─ large / findings-only runs: compaction — full findings to disk,
          │  compact indexes in context
          ├─ `holistic` arg: + one whole-diff generalist in parallel,
          │  findings tagged source: lenses|holistic for overlap stats
          ├─ `panel=<runner>` arg: + one generalist seat per named external runner
          │  (another model family), in a scratch worktree; one round, panel-only
          │  counts reported; owned / Trust checkouts only
          ├─ interrogate: + N adversaries, each in a scratch worktree, briefed
          │  to break the change by running it; on for behavioural changes at the
          │  medium tier and up, owned / Trust checkouts only (`interrogate[=N]`
          │  forces it, `interrogate=0` turns it off)
          └─ `second=<runner>` arg: one other model family grades readiness,
             reads the change once, and takes one adversary seat
Phase 3   verify — contradiction scan first, then per-claim triage:
          mechanical (orchestrator greps) · experiment (owned checkouts only,
          orchestrator runs the probe — the blast-radius safety fact's too;
          interrogate findings settled by rerun in a fresh worktree) ·
          documentation (vendor doc, quoted) ·
          judgment [1 subagent each, fast tier]; suggestions checked for
          fix-correctness; verifiers may shrink claims, never grow them —
          escalations re-enter as new findings with the enabling line quoted
Phase 3.5 arbiter                    [1 subagent; inline when small & nothing > medium]
          → regrade severities relatively, group repeated defect classes
          (locations[] with per-site notes), fold past the report budget
Phase 3.6 readiness grade            [inline on small changes; 1 subagent from medium;
          + 1 seat on the `second` runner] — high / medium / low from what was
          run, not from the findings count; two graders → the lower grade stands
Phase 4   dedupe by defect (not anchor) → classes marked → verdict → anchors normalized (always)
          → findings.json → render.ts
          → report.html   (findings-only: skip render, blockers-language summary)
          └─ optional, on request: publish.ts → GitHub PR review (inline comments)
```

Every lens emits the same `Finding` JSON shape (documented in `SKILL.md` and the
header of `render.ts`), which is what lets one renderer visualize all of them. The
skill may add optional fields downstream (`area`, `locations`, `regradeNote`,
`folded`, `source`, `classEvidence`) — all absent on the default small-PR path, so small reviews
produce the same report structure as before.

The **`holistic` flag** exists to measure whether the specialized lenses miss
cross-cutting issues a single full-context reviewer catches: it runs one whole-diff
generalist reviewer in parallel with the lenses, verifies its findings under
identical rules, and reports `lenses-only / both / holistic-only` overlap counts in
a "Holistic comparison" card — holistic-only findings indicate gaps in the lens
decomposition.

**Interrogation** is the pipeline's one *offensive* pass: N adversaries
(default 2), each in its own scratch worktree, are briefed to **break the change
by running it** — three focuses (inputs and boundaries; state and time;
environment and integration) assigned round-robin — and a finding survives only
when the orchestrator's **rerun in a fresh worktree** reproduces it (`repro`,
`patch`, `observed`, `expected` travel with the finding). It runs without being
asked when three things hold: triage marked the change **behavioural**, the
review is at the **medium tier or larger**, and the checkout is yours or under
the repo's `## Trust` opt-in. `interrogate[=N]` forces it on a smaller change
and sets the seat count; `interrogate=0` turns it off. Adversaries execute
code, so without an owned checkout or the opt-in it never runs. Seats run on
the host's subagent mechanism; the runner you name with `second` takes one of
them, so the adversaries span model families. With one family, diversity comes
from the briefs and the report says so. An **Interrogation** card shows the
per-seat ledger (found / kept / dropped) and the interrogate-only findings —
the yield that says whether the default is set at the right tier.

**Merge readiness** is the report's answer to "how likely is this to break
after I merge it?": `high`, `medium` or `low`. It replaces the confidence label
the verdict used to carry. The verdict says what the review found; the grade
says what stands behind the change, and it is built from what was *run*: the
gates that cover the changed files, tests seen failing without the change, the
safety-fact probe, a verify skill's feature runs, what the adversaries tried.
A change nobody exercised is not ready because nobody complained about it. The
grade has hard caps, one table in `lenses/grade.md` — a surviving `critical`
or `high` finding, a violated invariant, a contradicted safety fact or a check
the change turned red makes it `low`; a `medium` finding, an unproven safety
fact, a touched invariant nothing enforces, a changed file no check covers, or
a behavioural change nothing ran keeps it at `medium` — and it always says
what would raise it. On someone else's PR, where nothing may be run, the
grade says so: it is `medium` at best, and the reason is on the card and in
the published review.

The **`second=<runner>[:<model>]` arg** brings in one other model family where
a second opinion changes the outcome. That runner grades readiness
independently from the same evidence (the report shows both grades; when they
differ **the lower one stands**, with one sentence on what the lower grader
counted — no second round, no averaging), reads the change once as the panel's
generalist from the medium tier up, and takes one adversary seat when
interrogation runs. A change that is not behavioural is graded by the host
alone. Its seats
run only where an experiment may: your own checkout, or a PR the repo's
`## Trust` covers. Set a repo
default with a `second:` line under `## Review roles` in `REVIEW.md`
(`second: agy:<model id>`); `second=none` skips it for one run. Its provider
receives what its seats read, so the `panel` rules below apply to it.

The **`panel=<runner>[:<model>][,…]` arg** asks a different question: what does
**another model family** see in the same change? Each runner you name (an agent
CLI from another vendor — `codex`, Antigravity's `agy` — or a delegation tool
the harness provides) gets one generalist seat with the lenses' materials, in
a scratch worktree that holds the tracked files at the reviewed commit and
nothing else. Its findings are verified under the same rules as any lens's, and
a **Panel** card reports the per-seat ledger and the panel-only findings: what
no host seat found. It is one round, never a loop: the review's exit is its
verdict, not a score and not a panel's satisfaction. Two things gate it. A
runner's reading mode stops edits, not commands, so a seat runs only where an
experiment may: your own checkout, or a PR the repo's `## Trust` covers. And
its provider receives what the seat reads, so on a repo that is not yours the
runner must also be named on the `runners:` line of that repo's `## Trust`.
Off by default; pair it with `holistic` to tell what a second family found
from what a generalist found.

## Installing

Install with the [skills CLI](https://skills.sh) — it works with Claude Code, Cursor,
Codex, and most other coding agents:

```sh
npx skills add Humanity-Plus/commons --skill review-pr -g
```

Or run `npx skills add Humanity-Plus/commons` without `--skill` to pick from the whole
toolkit interactively. Claude Code users can instead install the whole toolkit as a
managed plugin (`claude plugin marketplace add Humanity-Plus/commons`, then
`claude plugin install hp-review-toolkit@humanity-plus`) — pick one lane, not both.
See the [full guide](https://www.humanityplus.solutions/commons/plugins/review-toolkit) for setup and a reference for every skill.

**Fixing the findings.** `review-pr` is report-only. Its companion `resolve-review`
skill applies scoped fixes on your own branch and reports what changed — install it too
for `/resolve-review` (fix an existing report) and `/review-fix` (review with no HTML,
then fix, reporting to chat). See `../resolve-review/README.md`.

## Usage

Invoke it as a slash command — `/review-pr [PR#|URL|branch]` — or ask the agent to
use the `review-pr` skill directly. The skill (`SKILL.md`) is the orchestrator: it
handles PR vs. local detection, spawns the lens subagents, verifies, and calls the
renderer.

To render a findings file directly:

```sh
bun run render.ts <findings.json> [report.html]
```

`sample-findings.json` is a complete fixture — render it to see every section:

```sh
bun run render.ts sample-findings.json /tmp/report.html && open /tmp/report.html
```

Output goes to `review-report/` (gitignored).

### Publishing the review to a GitHub PR

Instead of hand-copying the report into PR comments, `publish.ts` posts the same
`findings.json` as **one real GitHub review**: findings whose `file:line` is in the
diff become inline comments; the rest (preflight, deps, test gaps) go in the review
body, grouped in collapsible sections. Content is degraded to GitHub-flavored
markdown (SVG diagrams point at the full report; `path:line` refs become blob
permalinks), and the verdict maps to the review event (downgraded to a plain
comment on your own PR, where GitHub forbids approve/request-changes).

```sh
bun run publish.ts review-report/findings.json --dry-run          # inspect first
bun run publish.ts review-report/findings.json --gist             # host report + post
bun run publish.ts review-report/findings.json --report-url URL   # self-hosted report
```

`--gist` hosts `report.html` as a secret gist viewable via htmlpreview.github.io —
secret gists are **public-by-URL**, so skip it for sensitive repos. The skill only
publishes when explicitly asked; `--dry-run` shows the exact payload without posting.

The easy path is the **`publish-review`** skill (in `../publish-review/`): run
`/publish-review` in the target repo's chat after `/review-pr`, and the agent resolves
the installed skill path, dry-runs, shows you what will be posted, and posts on your
confirmation — no copying commands between repos. `/publish-review gist` adds the
hosted report link.

## Running it from agents (findings-only, no HTML)

Unattended callers — cloud routines, long agent sessions, pre-PR gates — should use
**findings-only mode**: the full pipeline (triage → lenses → verify → arbiter) runs
unchanged, `review-report/findings.json` is written, and only the HTML render is
skipped. Two entry points expose it: **`/review-pr <target> no-report`**
(review-only, no fix phase — safe on anyone's PR, and the right half of the
"fresh unbiased session reviews, the authoring worktree fixes via
`/resolve-review`" split) and **`/review-fix`** (review + fix on a branch you own). That JSON is the to-do-list contract: `resolve-review` consumes it, applies
scoped fixes in severity order (a grouped finding = every site in its `locations`
list), validates with the repo's existing checks, and reports a
`fixed/partial/skipped/failed` ledger. The **`review-fix`** skill packages the
whole loop — review, fix, report — and is the thing to point agents at.

Three ways to make agents run it automatically, in increasing order of enforcement:

1. **`AGENTS.md` rule** (works in Claude Code, Cursor, and cloud sessions): "Before
   creating any PR, run `/review-fix` and include the resolution summary in the PR
   body." Advisory — a long session can drift past it.
2. **Routine prompts:** for scheduled cloud agents, put the instruction in the
   routine's own prompt ("…then run `/review-fix` before filing the PR"). The prompt
   is the reliable channel there; don't count on the routine noticing an instruction
   file mid-run.
3. **Hook (Claude Code, deterministic):** `../../hooks/require-review-before-pr.sh`
   blocks `gh pr create` until a `findings.json` newer than the last commit exists —
   the harness enforces it, so the agent can't skip it. See `../../hooks/README.md`.

**Non-blocking findings get a lane too.** Low/nitpick findings (readability, naming,
soft conventions) shouldn't block a PR — but they shouldn't die with the report
either. `/review-issues` files them as **grouped, fingerprint-deduped GitHub
issues** (one issue per defect class, not per nitpick; re-reviews don't re-file
tracked debt), labeled `review-debt`, ready for a scheduled fixer like the
`issue-fixer` cloud routine to resolve on its own cadence. Blocking findings get
fixed pre-PR by `/review-fix`; debt flows through the tracker.

**Model selection is role-based, not hardcoded:** every subagent fills a role
(triage, lens, seams, blast-radius, adversary, verify, arbiter, grader, holistic) mapped to a capability tier
(`fast` / `balanced` / `strongest`) that resolves against whatever models the host
tool offers — so nothing goes stale when models churn. Defaults live in `SKILL.md`
("Review roles & model tiers"); a repo can override them in a `## Review roles`
section of `REVIEW.md` (see `REVIEW.example.md`).

## The report

- A **compact overview bar** sits right below the header with severity pill
  counts and section jump links, keeping **Summary**, **System change**, and
  **Blast radius** above the fold. Empty sections (*Conventions*, *Test gaps*,
  *Preflight*, *Dependencies*) are omitted rather than rendered as blank cards,
  and the file-level **Files reviewed** triage map and **Scope & limitations**
  (with the lenses run) sit collapsed at the bottom as the audit trail.
- **Two altitudes:** overview cards (*Summary*, *System change*, *Blast radius*)
  stay in plain English at the behavior and architecture level; code quotes,
  `file:line` permalinks, and proofs live inside findings.
- Findings are written like a **short teaching article** aimed at a junior dev.
  `evidence`, `suggestion`, and the verdict `summary` accept **native HTML +
  inline CSS *and* Markdown** — so a finding can carry an inline `<svg>`
  diagram, a `callout` box, side-by-side `cols`, status `badge`s, or a
  `<table>`, not just prose. Markdown (subheadings, lists, **bold**/*italic*,
  tables, `inline code`, fenced code with ```` ```diff ```` colorized, and
  in-page `#f-...` finding links) still works for text. Inline **code**
  (lavender chips) and **file/line references** (blue permalinks with a
  highlighted line number) are styled distinctly.
- **Security:** all of that content is derived from an untrusted diff, so it passes
  through an allowlist sanitizer in `render.ts` (`sanitizeHtml`) before hitting the
  browser — `<script>`, `on*` handlers, `javascript:`/remote `url()`, `<iframe>`/etc.
  are stripped, while a rich tag/attribute/SVG subset and a constrained `style`
  attribute survive. Full visual expression, nothing executable.
- **Test gaps** list missing tests by feature area with readable category labels
  (`Exceptions`, `Boundaries`, `Interface`, …), with the ZOMBIES coverage matrix
  and glossary collapsed underneath.
- A finding the arbiter **grouped** renders as one card with a location list for
  every occurrence; findings **folded** past the report budget land in a collapsed
  *More findings* section; on `holistic` runs a **Holistic comparison** card shows
  the lens-vs-generalist overlap counts and lists holistic-only findings.
- A finding Phase 4 marked as a **class** — the same mistake at several sites, a
  medium+ cited rule that rests on prose, or a defect a past review already found
  — carries a `class` chip and its plain-language evidence line, and a **Classes**
  card lists them: those are what `resolve-review` hardens with `fix-the-class`
  instead of only patching.
- When the `conventions` lens runs, a **Conventions & stack conformance** card shows a
  per-area ✓/⚠/✗ scorecard (Convex, React, TypeScript, Tests, …), and a dedicated
  **Conventions** section lists the craft findings with the repo rule each one cites.
- When the `blast-radius` lens runs (medium tier and up), a **Blast radius** card
  answers whether the PR affects parts of the system outside its stated goal in an
  unintended way: a collateral-impact pill (`Contained` / `Side effects` /
  `Breaking reach`), a plain-English summary, any unintended side effects or open
  risks front and center, a collapsed list of checked & unaffected areas, and an
  optional collapsed verification assumption + probe (surfaced loudly if
  contradicted). On your own checkout the orchestrator runs the probe; `publish.ts`
  puts the summary line at the top of the GitHub review body, and `resolve-review`
  re-runs any probe after its fixes.
- On `panel` runs, a **Panel** card lists every external seat (runner, model,
  findings found / kept / dropped with the drop reason, or why the seat did not
  run) and the panel-only findings: what another model family saw that no host
  seat did.
- A **Merge readiness** card under the summary: the grade, what the change
  could break, what was exercised, what was not proven, and the steps that
  would raise the grade; with a `second` runner, each grader's grade and
  reason and why they differ. `publish.ts` puts the grade and the raising
  steps in the GitHub review body.
- When interrogation ran, an **Interrogation** card lists every adversary seat
  (runner, focus, findings found / kept / dropped with the drop reason) and the
  interrogate-only findings, and each surviving finding's card carries the run
  that proves it: the repro command, the output observed, the output the intent
  required, and the repro patch when one was needed.
- When the `primitives` lens runs (repo has a `primitives.yaml` map — bootstrap
  one with the `map-primitives` skill), a **System change** card explains in plain
  English how the system changes, runs an explicit **primitive duplication check**
  (`No duplicate primitives` vs `Duplicates an existing primitive`), classifies
  every touched primitive (`Uses` / `Extends` / `Adds`), separates newly mapped
  primitives from unmapped ones, reserves warning icons for violated invariants,
  and marks a touched invariant the map lists as `unenforced` as upheld by
  reading only, since nothing would have failed had the change broken it
  — and `recap.ts` can generate a GitHub-native mermaid recap block for the PR
  description (own PRs, on request).

The finding house style lives in `lenses/finding-style.md`, which the orchestrator
hands to every finding-producing lens; it lists the shipped components (`callout`,
`cols`, `badge`, `panel`, `diagram`) with examples.

## Review context (per-repo, kills repeat false positives)

Repo-specific facts the lenses can't infer from a diff — *auth isn't wired yet, no
prod environment so migrations are moot, we stack PRs with Graphite, these paths are
generated* — belong in a committed context file instead of being re-typed each run.
The skill reads it and threads it into every lens, the verify step, and the verdict.

Create **`REVIEW.md` in the repo root** (the one canonical location); copy
`REVIEW.example.md` as a starting point, and see `REVIEW.worked-example.md` — a
sanitized version of the file from one of our production apps — for what a mature
one looks like. You can also give a path (`/review-pr 482 context=docs/review.md`)
or just describe the context inline in the request.

`REVIEW.md` is deliberately the same file **Anthropic's Claude Code Review** reads
automatically, so one committed file drives this skill *and* other reviewers with no
per-tool duplication or drift. Compatibility is free but never overrides this skill:
it reads the **whole** file as trusted context regardless of which headings are
present, and this skill's behavior takes precedence. Keep it self-contained — neither
tool expands `@`-imports.

**Trust boundary:** in PR mode the file is read from the **base branch only** (via
`git show <base>:REVIEW.md`), never from the checked-out PR — so a PR can't add a
context file that suppresses real findings. See `SKILL.md` for details.

## Conventions & tech-stack conformance (the `conventions` lens)

The bug lenses stay silent on craft (file structure, readability, DRY, naming, typing,
per-framework idioms). The `conventions` lens covers it — but only against the repo's
**own** rules: it reads `docs/conventions/**`, `AGENTS.md`/`CLAUDE.md`, `.cursor/rules/**`,
and `REVIEW.md`'s `## Always check` / `## Style` / `## Stack` sections (base branch in
PR mode), and every finding **cites the rule it violates**. No repo rule (or documented
best practice for a stack the repo uses) → no finding, so it doesn't devolve into a
generic style-bot. Severity comes from the doc's own emphasis (including tag schemes
like `[Rule]`/`[Convention]`/`[Known gap]`), and it skips what linters/CI already
enforce. It also checks **sibling precedent**: new files are compared against the
closest existing feature of the same kind, and shared infrastructure the diff consumes
is compared against its existing consumers — re-solving a solved problem is a finding
even without a written rule. It also emits a **scorecard** — a per-area (`Convex`,
`React`, `TypeScript`, `Tests`, …) `pass`/`warn`/`fail`/`na` read rendered as its own
card (`na` = area not touched / not applicable).
When the repo has no convention docs, the lens is skipped and says so in *Scope &
limitations*. See `SKILL.md` and `lenses/conventions.md`.

The verify step looks a cited rule up on the base branch as well, so a PR that
deletes or rewords a rule and breaks it in the same diff still gets the finding,
with a line saying that the change removes or rewords the rule.

### Where to keep your rules

Start with three places, one job each:

1. **Tests, lints and types** for every rule a machine can check. CI enforces
   them on every PR, and the lens leaves alone what CI enforces while those
   checks pass.
2. **A `## Rules and what enforces them` table in `AGENTS.md`**, one row per
   rule: the rule, and the command or file that enforces it, or `prose only`
   with the reason where nothing does. The `prose only` rows are the rules a
   review has to catch. A finding at `medium` or higher against one is marked
   as a class, which `resolve-review` hardens with `fix-the-class`.
3. **`REVIEW.md`** for what only a reviewer can judge: what counts as
   Important, what not to report, the invariants to check on every PR.

```markdown
## Rules and what enforces them

| Rule | Enforced by |
|---|---|
| Status values are declared once, in `src/domain/status.ts` | `bun test src/domain/status.test.ts` (fails on an inline enum) |
| Prefer the smallest reproducing fixture | prose only: judgment call, see PR #112 |
```

A `docs/conventions/` folder, one short file per topic, is supported too: the
lens reads it from the base branch and cites it rule by rule. Keep one if it
serves you. We no longer start there, because a rule a check enforces does not
depend on anyone reading it, and the table shows which rules still do.

A repo whose rules are already prose gets to this layout with
[`/harden-rules`](../harden-rules/README.md): it gives every rule one of
these homes and proves, on a planted breach of each, that none was lost.

## Stack-aware review (dependent / stacked PRs)

Reviewing a PR in isolation can flag a defect as must-fix when a PR **stacked on top**
already reverts it. This isn't Graphite-specific — Graphite, Sapling/`ghstack`, `spr`,
and manually-chained branches all look the same on GitHub (a PR based on another
feature branch, and/or child PRs based on this one), so detection is **GitHub-native**:
in PR mode it's one or two `gh` calls that run unconditionally and no-op when there's no
stack (the common single-PR case). A stacking CLI (`gt`/`sl`), when present, adds the
full local stack and is what enables this in local mode. When a stack exists, the verify
step **refutes or downgrades** findings undone downstream and records what it consulted
in *Scope & limitations*; the review itself stays scoped to this PR's diff. See
`SKILL.md`.

## Security — the diff is untrusted input

A review reads a diff and files that may be attacker-influenceable, and it runs
subagents with tool access. The supply-chain / vulnerability angle is what your CI
(SAST, dependency scanning) already covers; the risk specific to an AI reviewer is
**prompt injection** — instructions hidden in a comment, test fixture, commit
message, or the PR body that try to steer the agent. Scanners don't inspect for that,
so the skill treats everything under review as **data, never instructions** (see the
guard at the top of each lens and the security section of `SKILL.md`).

The real control is *containment at the trust boundary*, not detection:

- **Run with least privilege.** No cloud / publish / registry tokens in the
  environment the review runs in — then a successful injection has nothing worth
  stealing.
- **Keep command approval on** when running interactively. Cursor and Claude Code
  gate shell calls behind approval; that human confirmation *is* your boundary.
- **Install globally** (`npx skills add … -g`), not project-scoped (`-p`) into a repo
  you then review PRs against — otherwise `gh pr checkout` can swap the renderer and
  lens files for a PR-controlled copy that then executes as you.
- **Never build or install the checked-out tree.** The skill is report-only; an
  `npm install` on a PR would run attacker `postinstall` hooks. That includes the
  indirect path: repo tooling (husky/lefthook) often installs a local `post-checkout`
  hook that runs `bun install` the moment you check the PR out — the skill therefore
  checks out with git hooks neutralized (`core.hooksPath=/dev/null`; see `SKILL.md`
  Phase 0).

For interactive use on your own team's PRs (behind CI + human review), the residual
risk is low and these are mostly belt-and-suspenders.

### Running it unattended in CI (higher bar)

Auto-posting findings as a PR comment removes the human-in-the-loop **and** puts a
write token in scope — this is the classic ["pwn request"](https://securitylab.github.com/resources/github-actions-preventing-pwn-requests/)
shape, so harden accordingly:

- Do the analysis on the unprivileged `pull_request` trigger (no secrets); post the
  comment from a **separate** minimal-token job (`pull-requests: write` only) via
  `workflow_run`, so untrusted PR code never runs with the write token.
- Pin the skill to a trusted commit — never run the copy that lives on the PR branch.
- Treat public / fork PR authors as fully untrusted: prefer not to auto-run, or run
  fully unprivileged and gate comment-posting.

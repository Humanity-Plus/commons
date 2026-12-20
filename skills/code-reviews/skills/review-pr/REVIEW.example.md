# Review instructions

Copy this to **`REVIEW.md` in your repo root** and commit it. One file, two readers:

- The **`review-pr` skill** reads the whole file (from the **base branch** in PR mode)
  and threads it into every lens, the verify pass, and the verdict.
- **Claude Code Review** reads a root `REVIEW.md` automatically and injects it into its
  review agents.

So the same brief drives both — no per-tool duplication or drift. Keep it factual,
specific, and **self-contained** (neither tool expands `@`-imports — put rules inline).
It is guidance about the repo, **not** a place to blanket-approve PRs or suppress whole
classes of real bugs. Delete the sections you don't need; length dilutes the rest.

Put here only what a reviewer has to judge. A rule a test, a lint or a type can
check belongs there, and `AGENTS.md` lists every rule beside what enforces it
(the skill's README, "Where to keep your rules").

## What Important means here

Reserve high-severity ("Important") for findings that break behavior, leak data, or
block a rollback: incorrect logic, unscoped/unbounded queries, PII in logs or error
messages, auth/authz holes on a real trust boundary. Structure, readability, naming,
and refactoring suggestions are low/nit at most.

## Do not report

- **Greenfield — no production environment yet.** No live database or prod deploy, so
  "missing migration / no backward-compatible fallback / breaking data-format change"
  is moot. Note at most as informational.
- **Auth is not wired up yet.** Endpoints/functions intentionally run without authn/authz
  for now; "missing auth check" is expected and tracked separately.
- **Anything CI already enforces** — lint, formatting, import order, type errors —
  **as long as those checks pass on the branch under review**. If the branch
  currently fails a CI-enforced rule (common on stale branches), that's a merge
  blocker, not noise.
- **Generated code** under `packages/backend/convex/_generated/` — always skip.
- **We stack PRs** (Graphite here — Sapling/`ghstack`/`spr`/manual chains are the same).
  A gap in this PR may already be handled by another PR in the stack — before flagging,
  check the descendant/parent PRs for a revert or fix. (The skill auto-detects stacks
  from GitHub base branches; this note just guarantees it and helps in local mode.)

## Always check

Rules this repo commits to (the `conventions` lens flags violations, citing the source):

- **Money** is stored in integer minor units — a "float amount" is always a bug.
- `ctx.db.get` throws on a malformed id — treat that as a real defect, not a nitpick.
- Backend logic is covered with `convex-test`; prefer asserting on thrown-error
  messages (e.g. `/invalid or expired/i`) over just the happy path.
- **Where the rules live.** Mechanical rules are tests, lints and types, and CI
  reports those. `AGENTS.md` lists every rule under `## Rules and what enforces
  them`: a row that says `prose only` has no check behind it, so a breach of it
  is yours to find. Frame findings against those actual rules and cite them,
  not generic advice.
- If you also keep a `docs/conventions/` folder, name it here and say which file
  covers which area (e.g. web UI → `react.md`; backend → `convex.md`), so those
  files are read **fully** before reviewing; prefer its `[Convention]` /
  `[Known gap]` framing where the docs use one. Delete this bullet otherwise.
- **Reference consumers of shared infrastructure** — name them so reviews compare
  against them instead of accepting a re-implementation (e.g. `identity_control` is
  the reference consumer of the shared image-upload stack; a new consumer must reuse
  it, not re-solve it). List the high-signal rules reviews keep missing here too —
  this section is the positive rubric, not just the false-positive filter above.

## Stack

Areas the `conventions` scorecard grades (only those a PR touches show up): Convex,
Better Auth, TanStack Start, React, TypeScript, Security, Performance, Tests.

## Repo facts

- Internal service-to-service calls behind the gateway are trusted; only validate input
  that crosses a true trust boundary (user → API).
- Folder/file naming is `snake_case` under `packages/backend/convex/`.

## Style

Soft preferences (low/nit — don't block on these): keep React files under ~350 lines and
promote reusable sibling components to their own files; keep logic out of `.map()` JSX
callbacks; avoid unchecked `as` casts outside a validation boundary.

## Review roles

<!--
  Optional: reassign the review-pr skill's subagent roles to model capability tiers
  (fast | balanced | strongest). Roles: triage, lens, seams, blast-radius, adversary,
  verify, arbiter, grader, holistic — defaults and what each does are in the skill's SKILL.md. Tiers resolve to whatever
  models the host tool offers, so this survives model churn; an exact model id also
  works but will go stale. Delete this section to use the defaults.

  One line here is not a role: `second: <runner>[:<model>]` names another vendor's
  agent CLI (for example `second: agy`) as this repo's second model family. It then
  grades merge readiness beside the host, reads each change once, and takes one
  adversary seat, and that vendor receives what those seats read.
-->

- arbiter: strongest
- verify: fast

## Trust

<!--
  Optional, and a real security decision: `execution: collaborators` lets the
  review skill EXECUTE this repo's PRs on reviewers' machines (baseline checks,
  experiments, merged-tree gates, and adversary seats on behavioural changes
  of medium size and up) when the PR author has write access here and
  the head branch lives in this repo — never forks. For teams reviewing each
  other's PRs in a private org. The skill reads this from the base branch only,
  so a PR can't grant itself trust. To opt in, move the line below out of its
  comment. Left as it is, the default holds: execution only on your own PRs.
-->

<!-- execution: collaborators -->

<!--
  A second, separate decision: `runners: agy, codex` names the other vendors'
  agent runners that may read this repo's code as review seats (the review
  skill's `panel` and `second` args: a reading seat, a readiness grader, and an
  adversary seat that also runs the code). Each
  name is a provider that receives what its seat reads. Reviewers on their own
  repos need no line; on this repo, a reviewer who is not its owner gets such a
  seat only when the runner is named here. Read from the base branch only.
  `execution:` does not imply it. To opt in, move the line below out of its
  comment and keep only the runners you accept.
-->

<!-- runners: agy, codex -->

---
name: map-primitives
description: >
  Map a product repo's system primitives into a canonical docs/primitives.md
  (+ machine-readable primitives.yaml) and detect primitive drift — the same
  concept re-declared in multiple shapes across schema, validators, API
  surfaces, and UI. Covers all seven primitive areas (data, API, auth,
  workflows, agent tools, UI, infra), with data primitives as the deep
  default. Use when asked to "map primitives", bootstrap or refresh a
  primitives doc, audit a repo for primitive drift, or before building review
  tooling that needs a domain-model ground truth. Two modes: bootstrap (no map
  yet → inventory, drift report, write the map + AGENTS.md rule) and refresh
  (map exists → verify it against code, update it, report new drift). Both
  modes also mine each primitive's invariants, the implicit ones included, try
  to break them through the real entry points, record what enforces each one,
  and feed the functions that take outside input the values they mishandle.
  Documents honestly ("Known loose ends") rather than silently fixing.
---

# Map primitives

A **primitive** is the smallest unit of meaning a system exposes — a
composable piece other code (and agents) build with instead of re-implementing
(Kent C. Dodds' framing). That is broader than the data model. Primitives live
in seven areas, and the failure mode of each missing area is different:

| Area | Examples | Without it, agents… |
|---|---|---|
| **Data** | entities, relationships, status enums, lifecycles | guess at shapes and relationships; ad-hoc duplicates |
| **API / backend** | resources + the verbs on them (approve, cancel, commit) | re-implement logic per call site; drifting duplicates |
| **Auth & trust** | roles, permissions, ownership guards, audit trail | hand out god-mode paths; skip guards inconsistently |
| **Workflows** | retriable/transactional capabilities, handshakes, schedulers | hand-roll orchestration differently every time |
| **Agent tools** | callable tools (MCP), skills, scripts | write one-off bash; irreproducible actions |
| **UI / design** | components, tokens, spacing, confirm/report patterns | invent colors, spacing, and dialog patterns per screen |
| **Infra / platform** | deploy targets, secrets, storage, cron, release flow | guess at operations; touch things they shouldn't |

**Default depth:** map the **data primitives** deeply (they anchor everything
else and suffer the worst drift), and cover the other six areas as an explicit
index — each area names its primitives, source-of-truth locations, and
invariants, even if only a few lines each. An area with no entry reads as
"unmapped", never as "doesn't exist".

Agents work by pattern-matching: when a primitive's canonical shape isn't
cheap to find, every session re-invents it slightly differently. This skill
produces the artifact that stops that: one canonical map, backed by single
source-of-truth modules in code.

**The end state this skill drives toward:**

1. Every primitive's *values* (statuses, categories, kinds, tiers) are defined
   exactly once in code, and every surface (schema, mutation/route validators,
   API tool schemas, UI types) derives from that definition by import.
2. `docs/primitives.md` (or `docs/project/primitives.md` if the repo has a
   `docs/project/`) maps every primitive: definition, source-of-truth file,
   lifecycle, relationships, surfaces, and each invariant with what enforces
   it — and lists known deviations honestly.
3. `docs/primitives.yaml` — the machine-readable companion review tooling
   consumes (see *Machine-readable map* below). Optional on first pass;
   required before wiring primitives into PR review.
4. The repo's agent instructions (AGENTS.md / CLAUDE.md) carry the standing
   rule: *extend the source-of-truth module, never re-declare primitive
   values inline; update the map in the same PR that changes or introduces
   a primitive.*

**What this skill does NOT do by default:** consolidate the drift it finds.
The doc PR documents reality, including the ugly parts, under *Known loose
ends*. Consolidation is separate follow-up work (file issues / task chips /
propose PRs) unless the user explicitly asks for fix-and-document in one pass.
Reason: consolidation changes runtime behavior (validators reject what they
used to accept) and often needs data migrations; the map should not be held
hostage by that.

## Mode selection

- No primitives doc in the repo → **bootstrap**.
- Doc exists → **refresh**: verify every claim against code (file paths,
  enum values, lifecycle states), update what changed, and report drift that
  appeared since. Never trust the existing doc — code wins.

## Step 1 — Inventory (parallel exploration)

Spawn parallel Explore subagents rather than reading serially. Cover four
angles; each reports with file:line references:

**a. Storage schema** — wherever entity shapes are declared:
- Convex: `convex/schema.ts` (tables, `v.union(v.literal(...))` enums,
  `v.string()` fields whose values live in a *comment* — a top drift signal).
- Prisma: `schema.prisma` (models, native enums).
- Drizzle / SQL: table definitions, `pgEnum`, CHECK constraints, migrations.
- Mongoose/other: model definitions.

**b. Shared vocabulary modules** — where the healthy pattern already lives:
`shared*.ts`, `constants/`, `enums/`, zod schemas reused across layers. These
are the existing sources of truth; the map points at them, and drifted
concepts should eventually move into this pattern.

**c. Surfaces** — every place a primitive is exposed or re-typed:
MCP tool JSON schemas, HTTP/tRPC/GraphQL route validators, frontend types and
hand-written unions, select/dropdown option lists, badge/label config maps,
identifier generators.

**d. Existing docs** — README, AGENTS.md/CLAUDE.md, docs/ (architecture,
reference, glossary, ADRs). Note where docs contradict code.

**e. Area sweep (breadth pass)** — one pass over the six non-data areas, each
answering "what are the named primitives, where do they live, what are the
invariants": auth (roles, guard helpers, permission checks), API verbs
(named operations beyond CRUD — approve, commit, cancel), workflows
(handshakes, schedulers, retry/transaction helpers), agent tools (MCP tools,
skills, scripts), UI (token system, component library, mandated patterns like
the repo's confirm-dialog rule), infra (deploy target, secrets, cron, release
automation). A few bullets per area is enough; the goal is that nothing
load-bearing is unnamed.

## Step 2 — Drift detection

Check each primitive against this list of drift shapes (all observed in real
repos). Report every hit with file:line for each declaration site:

1. **Re-declared value sets** — the same status/category union written out in
   N places (schema + mutation args + API schema + frontend union). Grep for
   a distinctive literal (e.g. `"in_review"`) across the whole repo; more
   than one *declaration* site (ignore comparisons/usages) is drift.
2. **Untyped-with-comment** — a plain string field whose legal values exist
   only in a comment or in UI config. Worst case: different surfaces disagree
   on the value count (backend knows 4, UI renders 5).
3. **Duplicated view-model / entity types** — the same shape independently
   declared in backend and frontend, free to diverge silently.
4. **Identifier-format drift** — the format in comments/docs vs. what
   generators actually produce.
5. **Doc-vs-code drift** — reference docs listing entities or values that
   don't match the schema, or missing entire subsystems.
6. **Derived-vs-stored confusion** — a computed status (derived from
   children) that some code path stores or shadows.
7. **Retired values still accepted** — legacy literals kept for old rows;
   fine if documented with a migration exit, drift if silent.

Severity-rank the findings: value-set *disagreement between surfaces* (a
writer can produce what a reader can't handle) is a latent bug, above mere
duplication.

## Step 2b — Invariants: mine them, try to break them, record what holds them

An **invariant** is a statement about a primitive that must stay true whatever
code runs: "at most one active session per user", "a derived status is never
stored". The ones the docs state are the easy half. The ones that cost the
most are **implicit**: true today only because every writer happens to behave,
written nowhere, with nothing that fails when one stops. The next writer —
often an agent that never saw the convention — breaks it without one red check.

**Mine candidates** per primitive, each with the `file:line` that suggests it:

- **What the code states.** Schema constraints (unique, non-null, CHECK, enum),
  validators, guard helpers, assertions, tests that pin a property, and
  comments or docs that say "always", "never" or "only".
- **What the code only implies.** Read **every** writer and every reader of
  the primitive side by side; the invariant is what they agree on without
  saying. Shapes that recur: a field set only in one status; something every
  reader assumes and no writer checks (non-null, sorted, unique, same tenant);
  a derived value that must agree with its inputs; two records that must change
  together; an order of calls every caller follows; a terminal state with no
  path back.

**Two words this step leans on.** An **entry point** is anything a caller
outside the codebase can invoke: a public function, a route, a tool, a
scheduled job, a function an operator runs by hand. A function only other
code can call is not one, and neither is a fixture or seed writer that exists
for tests. A **write path** is one route from an entry point to a write of
the primitive — count routes, not `insert`/`update` call sites.

**Say what holds each one**, by looking, never by assuming:

| Held by | It counts when |
|---|---|
| a **type** | the compiler rejects the violating program |
| a **test** | a named test asserts the property (not one example of it) and fails when it breaks. Reading the test is enough to say so; where you may execute (below) and you doubt it, break the guarded code in the scratch worktree, watch the test fail, and put the code back |
| a **runtime check** | on **every** write path that exists today, a constraint, validator or guard refuses the violating write or normalises it away — wherever on the path it sits, and whether one guard covers them all or several cover them between them |
| **nothing** | it holds by convention: at least one write path runs no such check (name it), even if what that path writes today happens to be valid — because it only writes a value it just made, or because another rule keeps it from the violating state |

The question is always about the write paths that exist: a guard each writer
calls, or a test that lists the writers by name, holds the invariant today and
counts. It does not cover the writer added next; the review's primitives lens
reads every new writer of a mapped primitive against its invariants for that
reason. If you doubt a classification, it is not held — treat it as nothing.

**Try to break each one that nothing holds.** Mine them all first, then spend
the attempts where a break costs most — data integrity, money, access — and
stop at about five per invariant. This step installs dependencies, runs the
repo's tests and tests you write, and may edit code in a scratch copy, so it
runs only where the repo is yours **and** the commit
you are mapping is your own work or your automation's; a colleague's branch or
a fork checked out in your repo is neither, and when in doubt you skip the
attempts. Work in a scratch worktree at that commit, where your harness keeps
worktrees (`git worktree add --detach <scratch> <that commit>`), and install
there with the repo's lockfile-frozen install; a stale checkout's
`node_modules` is not the dependency set of the commit you are testing. Write
the smallest test that drives the **entry points** toward the violating state:
the boundary value, the two calls in the other order, the same call twice, the
call from the wrong role or tenant, the write path the guard is not on. Set
up what the attempt needs the way the repo's own tests do; the violating
state itself has to come from an entry point. Run it with the repo's own test
command, narrowed to the package and the file you wrote where the runner
allows. Four outcomes:

- **Reached** — the violating state exists after the calls. This is not an
  invariant, it is a **defect**. The failing test is the counterexample: copy
  its full text, the command and the failing lines into your notes for Step 5
  the moment it goes red, because the worktree is removed before the report.
- **Reached on an assumed input** — the entry point reads from an outside
  service the test fakes, or runs on the emulator the tests use, and the state
  is reached only for something the fake sends or does (an answer that never
  arrives counts). Report it as a
  defect that is unconfirmed live, and name the input: whether the real
  service ever behaves that way is the open question.
- **Rejected** — every attempt is refused or normalised away. Look at what
  refused it. If every write path that exists runs a check that refuses the
  write or normalises it away, that is a runtime check you missed: reclassify
  the invariant as held.
  If an attempt failed for another reason — the test could not build the
  input, an unrelated validator fired first — nothing holds it. When that
  other rule is what keeps an unguarded path from the violating state today,
  name the rule in the report: the invariant leans on it, and nothing says
  so.
- **Not drivable** — no test setup reaches the entry point, or it needs live
  data. The invariant stays **argued**; say what blocked the attempt.

A state only a fixture or seed writer can reach is not a defect. Note the
loose fixture input in the report and move on.

Keep the scratch worktree for Step 2c, which removes it.

Where you may not execute — not your repo, not your commit, no test command —
skip the attempts and say so; every invariant no check holds is then recorded
as unenforced.

**A reasoned argument is not a proof.** What holds an invariant is in the
table above: a compiler, a test that asserts it, a check every write path
runs. "I read every writer and none of them does this" is true until the next
writer, so that invariant is recorded as unenforced however careful the
reading was — and so is one that survived five honest attempts with no check
behind it. That it is unenforced is the finding.

What each outcome becomes:

| Outcome | In the map | In the report (Step 5) |
|---|---|---|
| held by a type, test or check | listed under `invariants`; the file that defines what holds it — the type, the test, the helper or constraint, not each caller — is in the primitive's `sources`, and the prose map names it beside the invariant | counted |
| held by nothing, attempts rejected or not drivable | listed under `invariants` **and** repeated under `unenforced`; a guard that covers some of its write paths still goes in `sources`, since a diff that loosens it weakens the invariant | a follow-up that adds the guard, smallest first |
| reached, or reached on an assumed input | **not** listed as an invariant; a *Known loose ends* entry | a defect, ranked above drift, with the counterexample test and, where one was assumed, the input |

Step 2c's defects are recorded the same way as the last row.

Tests written in the scratch worktree are not committed with the mapping PR.
A counterexample travels in the report and into the fix: correcting a reached
defect is `fix-the-class`'s *one correction* entry point, with the
counterexample as the test that must go red before the fix and green after. A
guard for an unenforced invariant is an ordinary follow-up — a type, a test or
a check, seen failing on a violating write before it is trusted — and the
change that lands it takes the invariant out of `unenforced` and adds the
guard's file to `sources`.

## Step 2c — Inputs: feed each function what its author didn't picture

Step 2b asks whether a primitive's state can go wrong. This step asks whether
a **function** goes wrong on part of the input it accepts. Step 2b cannot see
that: no state is broken until the function is handed the value. (Field: a
whole-repo hunt for broken invariants in one product reported some thirty
defects, and about half were single functions mishandling part of their
input. Run blind on four areas of that repo, at the commit before the fixes,
this step reached seven of the twelve later fixed there and two that were
not, sweeping 16 of the 49 functions it listed.)

**Which functions.** Start at each mapped primitive's entry points (Step 2b's
definition) and follow each value that comes from outside inward: the caller's
arguments, headers and URLs, an outside service's answer, the clock and the
time zone. Stop following a value where something restricts it to values
someone chose: an enum, an integer from 1 to 50, an object parsed against a
schema. A check on the type alone restricts nothing: `NaN` is a number and
`""` is a string. Every function a value passes through unrestricted is a
candidate: a parser, a normaliser, date or range arithmetic, a cursor or token
codec, a limit or page size, a guard. List them from their signatures, with
`file:line`; read a body when you sweep it. Then read the names of the tests
that cover each one, and skip a shape the repo's tests already feed that
function; the test's name is enough to say so.

**Sweep in two passes**, each in order of what a wrong answer costs: access
and money, then lost or corrupted data, then a crash or a hang. First give
each candidate one input, the shape most likely to break it, to as many
candidates as you can afford: a function that fails on its first input is the
cheapest defect to find, even where a wrong answer from it costs little. Then
go back with the other shapes that fit, to about five inputs a function in
all. An input is one call, or one sequence of calls where the function keeps
state; a call that feeds several candidates counts for each. A candidate that
got at least one input is swept; name in the report the ones that got none.
In refresh mode the candidates whose code, or a check in front of them,
changed since the commit that last touched either map file come first in each
pass.

**What to feed them.** All of these were found in real repos.

1. **Non-finite and out-of-range numbers**: `NaN`, `Infinity`, a negative, zero,
   a fraction where a count is expected, one past the stated maximum. `NaN`
   fails every comparison, so `value > max` lets it through; a negative page
   size walks under a cap.
2. **Duplicates and disorder**: the same id twice in one list, intervals that
   overlap or arrive unsorted, where the code assumes unique or sorted.
3. **A spelling the guard doesn't normalise**: padded with spaces, in another
   case, blank once trimmed, a URL with userinfo, the same value encoded
   another way. The guard compares before the normalisation later code
   applies. Also the value left out, `null` or empty, where the guard runs
   only when it is present.
4. **Names the language already owns**: a key called `toString`, `constructor`
   or `__proto__` where a plain object serves as a map.
5. **Dates away from the host**: a user in another zone than the server, a day
   with no midnight (clocks go forward at 00:00 in `America/Santiago` and
   `Africa/Cairo`; a zone whose clocks change at 02:00 has a midnight every
   day and shows nothing), a day of 23 or 25 hours, a week or year boundary, a
   zone name that is not one, an invalid date that still tests as truthy, and
   a host outside UTC where the code reads local time (`new Date(y, m, d)`,
   `getDay()`).
6. **Input the parser never expected**: valid syntax of the wrong top-level
   type, cut off halfway, nested thousands deep, far larger than usual.
7. **Its own output handed back**: a cursor, token or id the code issued must
   be accepted by the call it is documented to feed, the same function or
   another, at every page, and must not be longer than that call accepts; a
   tampered one must be refused with the code's own error.
8. **A check after its effect**: the write, send or charge happens before the
   validation that refuses the input, or a failure halfway leaves what it
   wrote: a queue that never drains again, a counter that never resets.
9. **The same call again**: twice in a row or twice at once, where the guard
   reads state the first call has not committed.

**What counts as broken.** There is no spec to compare against, so a result
that only surprises you is not a defect. One of these is:

- It throws something other than its own refusal, or it does not return. Its
  own refusal is an error the code raises on purpose for that input; a
  `RangeError` from the runtime, a failed property read or a stack overflow is
  not. A guard its sibling functions run on the same argument and this one
  lacks is evidence the crash is a defect.
- A value its guard exists to refuse gets through, in another spelling or
  because the guard was skipped.
- It passes a limit it states.
- A round trip fails: what the code issued is refused where it is documented
  to go, or does not come back as it went in.
- Two answers that must agree do not: the pages of a list and the whole list
  (every row once), two functions documented to compute the same thing.
- It answers for an input it cannot have understood: a result computed from
  `NaN`, an invalid date or an unknown zone, returned as if it were real.
- The result contradicts the function's own name, doc comment or tests.

A behaviour one of the repo's tests asserts is decided, not broken. Put it,
and anything else that looks wrong and meets none of these, in the report as a
question for the owner. A test that only passes through the behaviour, as
setup, decides nothing: report the defect and name that test. What you find
may be a broken state that takes several calls to reach, with no one input at
fault, such as a stored value that disagrees with its recount. Count it once,
as a broken invariant of its primitive (Step 2b).

**Run it as Step 2b runs its attempts**: under the same rule for where you may
execute, in the same scratch worktree (make it and install as Step 2b says if
no attempt needed one), with the repo's own test command. Give every run a
time limit: a function that never returns is a finding, and a test left
hanging is a process you must stop. Where you may not execute, skip this
step, the listing included, and say so. Judge a function where callers
reach it: one reached only through an entry point is judged at that entry
point, so an exception the entry point turns into its own refusal is no
defect, and an input no caller can deliver is no defect either. Say in the
report who can deliver the input: the product's own clients, or only a caller
of the API. If the repo's tests already generate inputs, with a
property-testing library or their own generator, use that for shapes 1, 2 and
6; do not add a library. Where the test setup pins something an input needs,
such as the host's own time zone, that input is not drivable: say so, and feed
the rest of the shape.

Outcomes use Step 2b's words. **Reached** is a defect, and the failing test is
the counterexample: copy its text, the command and the failing lines into your
notes at once. **Reached on an assumed input** is one that needs something a
fake does, whether a faked service or the emulator the tests run on, such as
its scheduler: name what the real one would have to do. **Not drivable** is
named in the report with what blocked it. A function that refuses or handles
every input you fed it is counted in the report and needs no entry in the
map. When the sweep shows a rule
callers rely on that the map does not list (a maximum, an accepted range,
"this cursor is opaque"), add it to that primitive's `invariants` and classify
it with Step 2b's table.

If you made a scratch worktree, remove it when both steps are done:
`git worktree remove --force <scratch>`, whatever happened in it, and say in
the report that you did.

## Step 3 — Write / refresh the map

Follow this template — all repos should converge on the same shape. Sections,
in order:

1. **Header + the rule.** State the never-re-declare rule and the code-wins
   clause: *"When code and this document disagree, code wins — and the
   disagreement is a bug in this document; fix it."*
2. **Primitive index table.** Columns: `Primitive | Table(s)/Model(s) |
   Source of truth for values | Surfaces` (UI / API / MCP / internal). Every
   entity in the schema appears — no "partial snapshot" maps.
3. **Relationship diagram(s).** ASCII tree or mermaid for the containment
   hierarchy; one per major cluster.
4. **Per-cluster sections.** For each primitive with real behavior: one-line
   definition, lifecycle as a mermaid `stateDiagram-v2` (only if it has one),
   invariants ("at most one active session per user", "feature status is
   derived, never stored — do not add a column"), each with the file that
   enforces it or the words *nothing enforces this* (Step 2b), identifier
   formats, and
   which agent-facing guardrails exist (e.g. "agents may set draft/in_review,
   never approve").
5. **Other primitive areas.** One short section per non-data area from the
   area sweep (auth & trust, API verbs, workflows, agent tools, UI, infra):
   named primitives, source locations, invariants. Brief is fine; absent is
   not.
6. **Known loose ends.** Every drift finding you are *not* fixing in this PR,
   phrased as "don't copy this" with the tracked exit (migration needed,
   follow-up filed).

Style rules for the doc:
- **Point, don't duplicate.** Name the constant and its module; only inline
  the values where it genuinely aids comprehension, and always beneath a
  named code source. A doc that re-enumerates everything rots like the code
  did.
- Keep it one file, skimmable, under ~200 lines. It's a map, not a spec.

## Machine-readable map (`docs/primitives.yaml`)

The markdown map is for humans and agents reading prose; review tooling needs
structure. Alongside the doc (first pass optional, required before wiring
primitives into PR review), emit `docs/primitives.yaml`:

```yaml
primitives:
  - id: prd            # stable slug, referenced by review tooling
    area: data          # data | api | auth | workflows | agent-tools | ui | infra
    name: PRD
    sources:            # source-of-truth files for the primitive's shape,
                        # values, derived vocabulary, and the guards that
                        # enforce it — not files that merely consume it
      - convex/sharedPrds.ts
      - convex/schema.ts
      - convex/prds.test.ts
    invariants:
      - Agents may set draft/in_review but never approve.
      - Approval requires every section ready or n/a, at least one ready.
    # Optional. The invariants above, copied word for word, that no type, test
    # or runtime check holds. An empty list says every one is enforced. One
    # string, one claim: split a string that holds two when only one of
    # them is unenforced.
    unenforced:
      - Agents may set draft/in_review but never approve.
    relates_to: [product, requirement, feature]
```

**`unenforced` is how the map says "nothing fails when this breaks".** It is
written by Step 2b and holds a subset of `invariants`, each copied word for
word. A primitive **without the key** has not been through Step 2b: its
invariants' enforcement is unknown, not absent, and refresh mode adds the key.
`invariants` stays a list of plain strings, so every existing reader of the
map — and any check a repo runs over its own map — keeps working. The review
lens reads the key: a diff that touches an unenforced invariant is flagged as
checked by reading alone, because nothing would have failed had it broken.

**The `sources` contract — this map's one load-bearing definition.** The
review lens that consumes this file classifies anything primitive-shaped
*outside* every `sources` list as an `adds` (highest risk), so what belongs in
`sources` must match what the lens counts as primitive-shaped: the shape and
values, yes, but also **derived vocabulary** (an option order or label list
computed from the values) and **the guards that enforce the primitive** (a
validator module, a test the docs cite as the enforcement, an import
boundary — including every file Step 2b found holding an invariant, so a diff
that deletes or loosens one reaches the lens). Files that merely *consume* the primitive stay out. A narrower list
isn't a tidier map — it's a map that flags its own repo forever (field: four
of five PRs in one run had their most important file map to zero primitives,
each a guard or derived vocabulary the map's author didn't think of as
"shape + values").

Keep ids stable — downstream review recaps (Kent C. Dodds' `visual-recap`
pattern) map changed file paths onto these ids via `sources`, classify each
touched primitive as **composes** (uses existing primitives — low risk),
**extends** (changes one — medium), or **adds** (introduces a new one — high;
in an agent-written PR this is also the "did it just invent a shape?" alarm),
and call out any touched `invariants` explicitly. The yaml duplicates the
doc's *pointers*, never the primitive *values* — values stay in code.

## Step 4 — Wire it into agent instructions

Add to AGENTS.md (or CLAUDE.md if that's the repo's convention), under its
hard-gates/requirements section:

> Domain primitives (entities, status enums, lifecycles) are mapped in
> docs/primitives.md. Before adding or typing a domain concept, check the map
> and extend its source-of-truth module — never re-declare a primitive's
> values inline in schema fields, mutation args, API schemas, or frontend
> types. When a primitive changes — or a new one is introduced — update the
> map in the same PR, or state in the PR why it stays unmapped.

If an existing reference/architecture doc overlaps, add a pointer from it to
the map ("authoritative domain map: …") rather than maintaining two.

## Step 5 — Report and hand off

Deliver to the user, in this order:
1. **Broken invariants and mishandled inputs** (*reached* in Step 2b or 2c):
   each with the entry points driven, the state or result reached, and the
   counterexample test in full. These are defects that exist today; they lead.
   One reached on an assumed input says which input, and that the real service
   was not asked. A mishandled input says who can deliver it: the product's
   own clients, or only a caller of the API.
2. The drift findings, severity-ranked, each with its declaration sites.
3. **The invariant ledger**: how many are held by a type, a test, a runtime
   check, and by nothing; which were argued without an attempt and why. Then
   Step 2c's count: the functions swept, the ones listed and not swept, the
   shapes that were not drivable, and the questions for the owner.
4. What the map documents as loose ends vs. what's clean.
5. Proposed follow-ups (one per defect, one per consolidation, one per
   unenforced invariant worth a guard; smallest first) — file them as
   issues/task chips per the repo's workflow; recommend which to do first
   (usually: the broken invariants and mishandled inputs, then the
   surface-disagreement bugs).
6. The PR with the doc + instructions rule (docs-only, safe to merge ahead of
   any consolidation).

## Guardrails

- Code wins over any doc, including the one you're writing.
- Don't invent primitives that aren't in code, and don't editorialize the
  domain model — map what exists.
- Schema-tightening is never part of the mapping PR: validating stored fields
  against live data can fail deploys; that path needs a migration first.
- Refresh mode must re-verify file paths and values it inherits — a map that
  confidently points at moved files is worse than no map. That includes what
  holds each invariant: the file still exists and still asserts the property,
  or the invariant goes under `unenforced`.
- Never write "proven" about an invariant. Say what enforces it, or that
  nothing does.
- Step 2b's attempts and Step 2c's sweep run in a scratch worktree against
  local test infrastructure only — never a shared or production deployment, and never
  with data that is not a fixture.

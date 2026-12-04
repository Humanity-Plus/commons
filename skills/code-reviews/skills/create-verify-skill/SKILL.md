---
name: create-verify-skill
description: >
  Generate — or refresh — a repo-local `verify-<app>` skill that drives the real
  app the way a user does and proves a feature by its observable end state:
  launch, doctor, drive, evidence, cleanup, plus a feature map (one file per
  user-facing feature, with the source paths that implement it and the seeded
  personas it needs). The review toolkit consumes it: review-pr's experiment
  bucket, resolve-review's post-fix verification, and loops built on them
  drive the features a change touched. Use when asked to "create a verify skill", "make a
  verification skill for this repo", "map the features", or when a repo has no
  scripted way to prove UI, CLI, or service behavior; in refresh mode when asked
  to "refresh the verify skill" or "audit the feature map". Two modes: bootstrap
  (no verify skill yet → interview the repo, generate, prove it end to end once)
  and refresh (exists → source readers per feature, one live pass, corrections
  only — never product code).
---

# Create a verify skill

`review-pr` reads the diff. A **verify skill runs the app.** The toolkit has
had no scripted way to do the second thing, so every experiment, probe, and
post-fix check reinvented "how do I start this app and get to that screen" from
scratch, mid-task, in an agent that had never seen the app. This skill writes
that knowledge down once, as a repo-local skill tailored to the repo, and the
rest of the toolkit consumes it:

- `review-pr`'s experiment bucket and the blast-radius probe use its launch
  and drive recipes on owned checkouts instead of ad-hoc `node -e`.
- `resolve-review` drives the features a review touched after its fixes land
  and attaches the evidence to the resolution ledger.
- Loops built on those two (a PR queue, for instance) drive the affected
  features before landing a PR.

You write the generated skill **for the next agent, not for a human**: it is
read cold, mid-task, by an agent that has never seen the app. Every line must
be executable as written — real commands, real selectors, real paths, no
placeholders.

## Mode selection

- No verify skill in the repo → **bootstrap** (sections 1–5).
- One exists → **refresh** (section 6). Several distinct ones → ask which; the
  user names the app.
- An explicit `refresh` argument forces refresh mode; with no verify skill
  present it stops and says so instead of bootstrapping.

**Detection — one rule, shared with every consumer.** A verify skill is a
`SKILL.md` found by

```sh
find . -path '*/skills/verify-*/SKILL.md' -not -path '*/node_modules/*'
```

with a sibling `features/README.md`. It is `find -path`, not a shell glob:
the host skill directories start with a dot, and a `*` glob skips those.
Resolve symlinks and dedupe by real path (several hosts may point at one
skill); several *distinct* matches means several apps — ask which one.

## Preconditions

- **Your own checkout only.** Bootstrap builds, seeds, and starts the app and
  may touch the tree to make it start; refresh drives it. That is the same
  execution trust `resolve-review` demands: a branch you own, never a
  colleague's PR checkout or one from a forked repo (`gh pr view --json
  author` against `gh api user` when in doubt). The recipes you write become
  "the sanctioned way to run the app" for `review-pr`, so they must come from
  a tree you trust.
- **A local or disposable instance only.** The generated Launch starts an
  instance from the repo's own seed (or an environment the repo documents
  as disposable), and Drive signs in only as seeded test personas, through
  the same sign-in form a user fills. A repo with no local run path gets a
  skill that says its features are unprovable locally — never one that
  drives a shared, staging, or production deployment. A Skegmada fork
  counts as disposable: an isolated dev environment whose app and
  self-hosted backend only that fork uses, which the generated skill drives
  in its fork mode (section 2).

**Where the skill lives — the host's project skill directory, detected not
assumed.** Each agent host discovers project skills at its own path:
`.claude/skills/` (Claude Code), `.cursor/skills/` (Cursor), `.codex/skills/`
(Codex), `.agents/skills/` (the skills CLI's shared location). Write to the
directory the repo **already has**; when it has none, write to the current
host's and say so; when it has several, write once and symlink the others so
one map stays the source of truth (the detection rule dedupes by real path).

## 1. Interview the repo, not the user

Answer these from the codebase; ask the user only what the repo can't tell you:

- **Surface.** What does a user touch — a web UI, a CLI or TUI, a desktop app,
  an API, a mobile app, a library? Pick the primary surface; note the rest.
- **Run.** How does the app start locally? The repo's own documented dev
  command first (`package.json` scripts, `Makefile`, the README quickstart).
  Ports, env vars, seed data, auth, migrations. And what a **fresh worktree**
  lacks: a worktree materializes tracked files only, so gitignored env files,
  per-checkout deployments, and caches the main checkout has are missing
  there — find the repo's own worktree setup script, or the copy step, that
  provides them.
- **Seed and personas.** Where does seed data come from (`seed.ts`, fixtures,
  a `db:seed` script, a snapshot)? Which **users** does it create, in which
  **states** — a plain user, an admin, a user with an empty account, a user
  mid-workflow, an expired trial, an edge case the code special-cases? Those
  are the **personas**: a feature can only be proven for the states the seed
  makes reachable, so the personas are part of the feature map, not an
  afterthought. Read credentials from the repo's seed or example-config files
  by reference; never write a credential value into the skill. Find how a
  user signs in, too: the form they fill and what it submits to. Every
  journey signs in through that form; a dev-only test-login route the repo
  has may set up personas, never sign one in (section 2's Drive).
- **Drive.** How can an agent interact programmatically? Existing harnesses
  first — Playwright or Cypress specs, expect scripts, PTY helpers, curl-able
  endpoints, a debug port. Only then a generic recipe: a browser-automation
  harness or the host's own browser tools for web and Electron, a tmux or PTY
  session for CLI and TUI, plain HTTP for services. A journey behind a
  password sign-in needs a scripted harness: every fill through the host's
  browser tools is a tool call, and its value lands in the transcript.
- **Observe.** What evidence can be captured? Screenshots, terminal
  transcripts, response bodies, logs, exit codes, database state.
- **Isolate.** Can two instances run side by side (ports, data dirs,
  profiles)? If not, the generated skill says so and refuses to double-drive
  a shared instance — corrupting the user's session is worse than skipping.
- **Fork.** A `fork.config.json` or `fork.config.ts` at the root means agents
  also work in Skegmada forks, where the app already runs at a preview URL.
  Read the manifest and the repo's fork setup script: the public services,
  the backend, the test account setup creates, the flags it sets, and the
  dev-only routes a fork closes. Compare the manifest's `secrets` and what
  fork setup sets against the keys and settings the app's features read in
  the local run (its env files, the backend's variables), leaving out what
  names the instance (a deployment name or deploy key, URLs, ports), which
  fork mode takes from the fork's own variables: one local dev has and the
  fork lacks is a fork-setup gap. Such a repo gets a fork mode (section 2).

If the checkout doesn't build or start as-is, fix that first or report it
precisely before generating; a skill written against a broken base teaches
wrong steps. When an irrelevant missing asset blocks startup (a static
directory the API never serves, a sample config), the generated skill may
create it, labeled as verification scaffolding, and remove it in cleanup.

## 2. Generate the skill

Write `verify-<app>/SKILL.md` with YAML frontmatter — `name: verify-<app>` and
a `description` naming the app, the surface, and when to reach for it; without
frontmatter the skill never registers in any host — and these sections, each
grounded in what the interview found:

- **Launch.** The exact command that starts the app for verification and how
  to tell it is **usable**, not merely answering: the log line or prompt that
  means migrations and seed ran. A database health check passes while its init
  scripts are still running; wait for the real signal. Launch reaches a usable
  state from an empty data dir. Shell state does not survive between an
  agent's tool calls, so Launch starts the instance in the background and
  **records every pid it started in `$(git rev-parse --git-dir)/verify/.pids`**,
  and the readiness wait is **bounded** —
  a stated timeout after which Launch runs Cleanup and reports the instance
  never became usable, instead of a hand-rolled sleep loop. For a short-lived
  CLI or TUI there is no server: launch means build once, then each drive
  starts in its own isolated session. Any identifier Launch **derives** from
  the environment — a deployment or database name, a port, a cache key built
  from the checkout path or branch — is sanitized to the target's allowed
  charset before use. Worktree and temporary-directory names carry
  underscores, dots, and mixed case that deployment names reject (field: an
  underscore in a temp dir failed Launch before the process started).

  **Runtime state lives in the git dir, never under `review-report/`.** The
  pid file, the port, the head the instance was built from, its log, and any
  registered client an external service rate-limits all go in
  `$(git rev-parse --git-dir)/verify/` — per worktree, never committed, and
  outside the directory the review toolkit moves aside for checks and
  archives between runs. State that must outlive a worktree (a registered
  OAuth client, when registration is limited per hour) goes one level up in
  `$(git rev-parse --git-common-dir)/verify/`, shared by every worktree of
  the repo. `review-report/verify/` holds **evidence only** (field: a pid
  file kept beside the evidence was archived with another PR's findings
  while its instance was still running, so Doctor and Cleanup lost the
  server and the next run re-registered the client).

  **Launch works from a fresh worktree.** The toolkit runs in worktrees, and a
  worktree materializes tracked files only. Launch names what a fresh worktree
  lacks — gitignored env files, a per-checkout deployment or database, caches —
  and runs the repo's own command that provides them before the first start (a
  worktree setup script when the repo has one, a documented copy step
  otherwise), so a run in a worktree no setup hook touched still reaches
  usable (field: a repo's worktree setup script existed and its verify skill
  never named it, so every fresh-worktree run had to rediscover it).
- **Doctor.** One read-only check that answers "is this instance worth
  driving?" — process up, right build, port owned by us, auth valid, seed
  present — and it prints every identifier Launch derived, so a refusal
  reads as one. "Right build" is checked two ways: the commit the instance
  was launched from (the head Launch recorded) is the commit being driven,
  and an edit on disk reaches the running instance. A backing deployment
  that outlives a branch keeps the older branch's schema and data, and a
  watcher can sit idle without picking a file up (field: an instance
  launched on an older PR's branch failed a later schema push and lacked
  seed data; another's watcher never started watching). When either check
  fails, Doctor names the command that resets or re-pushes. An agent runs
  it first whenever anything looks off.
- **Personas.** One entry per seeded user state: a name, what state the seed
  puts them in, the credentials they sign in with (the seed file and key, by
  reference), and what they are for. The empty-state persona and the
  edge-case persona earn their place here; a feature map that only knows the
  happy-path user proves only happy paths.
- **Drive.** The harness recipe with this repo's real selectors, commands, and
  routes. Prefer stable handles — ARIA labels, data attributes, prompt strings,
  route paths — over coordinates and tab order. Journeys take every origin
  and backend URL from the driver; never build a host from a cloud
  deployment name (field: two journeys rewrote the backend's HTTP-actions
  host into its client host, a cloud naming scheme a fork's self-hosted
  backend doesn't follow).

  **Sign in the way a user does**, in every mode: fill the app's real
  sign-in form and submit it. A dev-only test route may create personas or
  seed their state; it never signs a persona in for a journey, because a
  journey that skips the form keeps passing while sign-in is broken, and
  the break surfaces in production. The credential stays out of everything
  a run leaves behind. A helper reads it by reference (from the seed
  outside a fork, from what fork setup sets inside one) and fills the
  field, so the value never travels through an agent's tool call into a
  transcript. No screenshot, trace, or video records the filled form: sign
  in in a browser context that records nothing, then open the recording
  context from its saved session (Playwright's `storageState`, a file kept
  with the runtime state in the git dir, never under `review-report/`),
  overriding any trace, video, or screenshot setting the repo's harness
  config turns on. The helper catches a failed fill and throws a new error
  that names only the field and carries nothing from the original (no
  message, no `cause`): Playwright's call log quotes the value a failed
  `fill` was given.

  An app with no password sign-in (OAuth or magic link only) gets the
  closest real path, named as a gap under Personas and in the handover: a
  magic link requested through the form and opened from the local run's
  mail outbox, or the provider's own sign-in with a test account the repo
  documents. Never add a route that hands out a session; when no real path
  finishes locally, the journeys behind it are `unreachable` with that
  prerequisite.
- **Evidence.** What to capture for a proof and where it goes:
  `review-report/verify/<feature>/<phase>-<sha7>/`, where `<phase>` names who
  ran it (`bootstrap`, `refresh`, `review`, `resolve`, `queue`) and `<sha7>`
  is the head the run proved — so a later phase can compare against an
  earlier one instead of overwriting it, and the ledger's evidence path is
  unambiguous. Evidence survives cleanup. **Before the first write, make sure
  `review-report/` is ignored** — the review toolkit does it in its workspace
  reset, but a bootstrap is often the first toolkit run in a clone:

  ```sh
  git check-ignore -q review-report || echo "review-report/" >> "$(git rev-parse --git-common-dir)/info/exclude"
  ```

  The proof standards: exercise the real user path, not internal setters or
  test-only endpoints; capture the action and the resulting state, not just
  the final screen; verify side effects (rows written, files created, messages
  sent) alongside what is visible; mocks only where a production boundary
  already isolates the external system. When the safe path is a dry-run or
  test mode, verify what it actually skips by observing files, network, and
  git refs, rather than trusting its name. **Redact what evidence may carry**:
  never capture the credential-entry step itself (Drive's sign-in rule says
  how), and strip `Authorization`, `Set-Cookie`, and token fields from saved
  response bodies and transcripts — evidence is read by people and agents
  long after the run.
- **Cleanup.** Tear down what the run created: read the pid file Launch
  wrote, confirm each pid is still the process you started, kill those, and
  remove the file. Never kill by process name or port. Cleanup removes
  instances and the per-run scratch state in the git dir, never the evidence
  and never the shared, rate-limited registrations.
- **Fork mode**, when the repo has a fork manifest. Every command checks
  `SKEGMADA_FORK_ID`; when it is set, the command reads the fork's variables
  instead of the instance Launch recorded, and a missing variable fails by
  name rather than falling back to Launch. The origin is the app service's
  `SKEGMADA_<SERVICE>_PUBLIC_URL`, the service name upper-cased with hyphens
  as underscores (`SKEGMADA_WEB_PUBLIC_URL` for `web`). For a Convex
  backend, the CLI takes `SKEGMADA_BACKEND_URL` and
  `SKEGMADA_BACKEND_ADMIN_KEY` as `CONVEX_SELF_HOSTED_URL` and
  `CONVEX_SELF_HOSTED_ADMIN_KEY`, with `CONVEX_DEPLOYMENT` and
  `CONVEX_DEPLOY_KEY` removed from its environment: a deploy key outranks
  the self-hosted pair and would aim the command at a cloud deployment. What
  the browser reaches is `SKEGMADA_BACKEND_PUBLIC_URL` (the client) and
  `SKEGMADA_BACKEND_SITE_URL` (HTTP actions). In a fork:
  - **Launch** starts no process and **Cleanup** stops nothing: Skegmada
    owns the fork's services. Launch at most pushes this checkout's backend
    functions to the fork, seeds, and sets the default persona.
  - **Doctor** checks the preview and the backend instead of pids and ports:
    the app answers, the default persona signs in through the form, the
    backend has what the personas need. Right build still holds: Doctor
    fails when it runs from a checkout other than the one the fork serves,
    or when the backend's functions are older than the checkout's, and
    names the repo's command that pushes them.
  - **Drive** signs in through the same form as outside a fork, as the
    test account fork setup created, read by reference.
  - **Personas** set through a test-helper route the fork closes call the
    route's backend functions themselves, as the signed-in user. Never
    widen a gate that exists because a server is reachable beyond
    loopback, which a fork's dev server is; forks commonly close
    loopback-only test routes for that reason. Whatever those functions
    require, such as a flag on the deployment, the repo's fork setup must
    enable on the fork's own backend, which only that fork uses; the
    functions still run behind the signed-in user. Bootstrap adds that to
    the fork setup script and reports the edit; refresh reports it as a
    prerequisite and marks the features that need those personas
    `unreachable` in a fork.
  - **Every key and setting local dev has**, the fork has too, apart from
    what names the instance: the manifest's `secrets` pass it through and
    fork setup sets it where the app reads it. A feature never skips
    because the fork lacks one; that is a fork-setup gap. Bootstrap adds
    the variable's name to the manifest's `secrets` and fork setup, and
    reports the edit and the variable the fork host must supply, never its
    value;
    refresh reports the gap and marks the features that need the key
    `unreachable` in a fork until it is fixed.
  - **A feature that can't run in a fork** because of a platform limit (it
    needs Docker or a desktop) is skipped with its reason, never counted as
    passed.

  Fork mode replaces only the instance Launch would start. Outside a fork,
  the refusals that keep the skill off shared cloud deployments still apply.
- **Helpers.** Any script the skill ships is executable and its invocation
  appears in the skill body. A helper the reader has to reverse-engineer is
  not a helper.

## 3. Write the feature map

Create `verify-<app>/features/README.md` — an index, one line per feature —
plus one file per user-facing feature, from routes, commands, menus, and docs.
Start with the top three to five; the map grows in refresh mode. Each feature
file has exactly these H2s, in this order:

1. **Paths** — the source files and directories that implement the feature,
   repo-root-relative, one per line, no globs; a directory entry matches
   every path under it (the same rule as the primitives map's `sources`).
   This is the join key the toolkit uses: a change's file list intersects
   these paths — a changed file matches when it equals an entry or lies under
   a directory entry — to find the features the change touched. A feature
   with no paths is unreachable to every consumer; name at least the entry
   points.

   **A file listed by several features narrows by symbol.** Shared modules (a
   users table, an auth helper) sit under many features' Paths, and a plain
   file join drives every one of them for a change most cannot observe (field:
   a three-file refactor of a shared helper selected eight journeys). When a
   changed file is listed by more than one feature **and exports symbols**, a
   feature stays only when
   another of its changed Paths matched directly, or one of its Paths
   references an export the diff changed — the changed export itself, or an
   export of the same file whose body calls it (`grep -l` the names across the
   feature's other Paths entries). The rest are recorded as `not-affected`,
   with the file and the exports checked, so the record shows what was skipped
   and why. A changed file with no exports to reference — seed data, a
   migration, a stylesheet, config — can break every feature that lists it, so
   it drives them all; and a file listed by one feature always drives it. This
   paragraph is the rule's one statement: consumers cite it, never restate it.
2. **Personas** — which personas (from the skill's Personas section) this
   feature needs, and which state each must be in. A journey that needs a
   state the seed doesn't provide **fails and says why** in Gotchas; never
   weaken the journey to make it pass.
3. **How to get to it (user POV)** — the route a user takes, in user terms.
4. **Driving it with ‹harness›** — the exact commands or selectors, per
   persona where they differ.
5. **Proof** — the observable end state that proves it works: what is on
   screen, what was written, what was sent. Not "no error".
6. **Gotchas** — preconditions, flakiness, seed limits, what a failed journey
   reported and why.

A proof that drives one convenient entry point is incomplete when the map
lists others. The map is the repo's maintained verification source.

## 4. Prove the generated skill before handing it over

Run its own instructions end to end once: launch, doctor, sign in as one
persona through the sign-in form, drive **one** mapped feature (one is
enough — the map exists so later runs cover the rest), capture evidence,
clean up. After cleanup confirm the
evidence still exists at its named location; a cleanup that eats the proof
fails this step. Fix what fails, and run the generated cleanup after every
failed iteration too, so broken attempts don't strand processes and ports.
**A generated skill that was never executed is a draft, not a deliverable.**
If you proved it in a stand-in for the real target (a container for a fresh
VM, a local stack for a remote one), list every setup step the stand-in did
that the target will not; those stay unverified until a run on the target
covers them. A run proves only the mode it ran in. A laptop is a stand-in
for a fork: prove a fork mode with the same run from a real fork's agent,
and the local Launch path on a checkout outside a fork; a mode with no run
is handed over as unverified (field: a fork mode's first run in a fork
failed two journeys that passed on the laptop, because they built the
backend's host from a cloud deployment name).

## 5. Hand over

Report: where the skill lives, the personas found, the features mapped (and
the user-facing surfaces you saw but didn't map yet), the feature you drove
and where its evidence is, which modes were proven and where (a fork, a local
checkout), and anything the repo made unprovable (no seed for a state, no way
to isolate instances, a sign-in path with no real route to the end locally,
and the closest path the skill drives instead). Name every fork-setup gap
found and the edit that closes it. Tell the user the review toolkit now
consumes the skill — `resolve-review` drives touched features after its
fixes, `review-pr` uses the recipes on owned checkouts, and loops built on
them (a PR queue) drive the rest of a change's reach — and that a refresh run
keeps the map honest as the app changes. Offer the AGENTS.md rule *"when a
PR adds or changes a user-facing feature, update its file under
`verify-<app>/features/` in the same PR"*; the review's `conventions` lens
then cites it, and the fixer repairs drift its own branch caused in that same
PR (pre-existing drift goes to a refresh).

## 6. Refresh mode

A feature map rots the moment the app changes. The unit of rigor is the
feature, not every sentence: cover every feature file from source, exercise
every feature live, prepare at most one set of proven corrections. The
Preconditions above apply: your own checkout, a local or disposable
instance (a Skegmada fork counts). A `clean` outcome names the modes the
live pass ran in.

**Edit scope: the verify skill's own directory only.** Never edit product code
during a refresh. A behavior the map describes that the app no longer does is
either doc drift (fix the map) or a product regression (report it to the user;
keep it out of the corrections).

1. **Index hygiene.** Read `features/README.md` and glob its siblings. Fix
   missing, extra, duplicate, or dead entries.
2. **Source wave.** One read-only subagent per feature file, in parallel. Each
   explains how the feature works from source, checks the file's **Paths**
   against where the code actually lives, flags likely drift with citations,
   and returns one live-verification recipe. Readers never drive the app and
   never edit files.
3. **Reconcile.** Every feature file has a returned summary. Spot-check cited
   drift; don't re-prove clean claims. Sweep recent churn (`git log` since the
   last refresh) for user-facing surfaces missing from the map — a concrete
   source path is required before calling one missing. Check the seed for
   personas added or removed since the map was written. Re-read the skill's
   own Launch, Doctor, Cleanup, and journeys against section 2's contract —
   pid file and runtime state in the git dir, bounded wait, the fresh-worktree
   setup step, derived identifiers sanitized and printed by Doctor, Doctor's
   launched-from-this-commit and edits-reach-the-instance checks, journeys
   that take their URLs from the driver and sign in through the real form
   rather than a test route, a fork mode when the repo has a fork manifest
   and one that skips no feature for a key local dev has — a section
   written before a contract rule existed is harness drift, fixed under the
   helpers rule (field: a generated Launch kept deriving a deployment name
   from the raw checkout path after the generator learned to sanitize it).
4. **Live pass — required even when source looks clean.** Follow the skill's
   own launch model, or its fork mode when you run in a fork. Doctor before
   the first drive, after any failed drive, and on each fresh session where
   sessions are the unit. Exercise every feature at least once, with the
   personas its file names. Evidence survives every cleanup, checked at its
   location. Nothing a drive started outlives the drive. A feature that can't
   be reached is `unreachable` only with the concrete prerequisite and the
   route attempted; a prerequisite the map omits is drift. Final teardown
   after the last drive.
5. **Triage.** Wrong or missing user-POV description or paths → doc drift,
   fix it. Working behavior the harness can't drive → harness gap, fix it
   under the helpers rule. A key or setting local dev has and the fork lacks
   → fork-setup gap: report it with the edit that closes it. App behavior
   that is broken → product gap: record it for the user, keep it out of
   this PR.
6. **Outcome, one of three, stated:** `clean` (every feature covered from
   source and live, nothing to change), `changed` (the proven corrections
   applied in the working tree, every changed file re-read, reported as a
   diff — a branch, commit, or PR only when the invocation asked for one;
   opening a PR is a visible action, so it is never the default), `blocked`
   (coverage could not finish or a proven fix could not land safely — say
   exactly what blocked it).

## Rules

- **Executable as written.** No placeholders survive into the generated
  skill; every command, selector, and path came from this repo.
- **Credentials by reference.** The skill names the seed file and key that
  holds a persona's login; it never contains the value, and neither does
  any screenshot, trace, log, error, or transcript a run leaves.
- **Sign in the way users do.** Every journey signs in through the app's
  real sign-in form, in every mode; test routes set personas up, never sign
  them in.
- **Never weaken a journey to make it pass.** A failed journey with its reason
  in Gotchas is the honest output.
- **Stop what you start.** Every instance the generator or the generated
  skill launches is torn down by pid before the run ends, evidence intact.
- **Local or disposable instances, seeded personas, your own checkout** — the
  Preconditions are rules for the generated skill too; it refuses a live
  target rather than driving one.
- **Product code is out of scope** in refresh mode, and in bootstrap it is
  touched only to make a broken checkout start or to let fork setup provide
  what the fork mode needs (a persona's flag, a key local dev has), reported
  as such.

# humanity-plus-commons

## 0.7.0

### Minor Changes

- [#66](https://github.com/Humanity-Plus/commons/pull/66) [`398ff9d`](https://github.com/Humanity-Plus/commons/commit/398ff9d82ea70c21130011ce3da36131aca3e775) Thanks [@Paalt](https://github.com/Paalt)! - `resolve-review` (and so `review-fix`) now fixes `conventions` findings that cite one of your repo's own written rules (a file in the repo, such as `AGENTS.md` or a doc under `docs/`) at any severity, not only at `medium` and above. Severity says how much a finding matters if it ships; it no longer decides whether a breach of your repo's own rules gets fixed on a branch you own. Before this, a repo whose `REVIEW.md` caps craft findings at `low` so they never block a merge had none of them fixed by default: they were all left for `review-issues`. The `low` and `nitpick` findings none of those rules backs (readability, naming, a named code smell, divergence from a sibling file) are still left unless you ask. A threshold you name is exact: `/resolve-review medium` gives the old behavior.

### Patch Changes

- [#65](https://github.com/Humanity-Plus/commons/pull/65) [`a41c25b`](https://github.com/Humanity-Plus/commons/commit/a41c25b8bec6c8953ade01f250dc56e20032ed20) Thanks [@Paalt](https://github.com/Paalt)! - `create-pr` now defaults to opening pull requests as drafts (`--draft`) while review-fix or iteration is still ahead, opening a ready PR when `review-fix` has already resolved findings (such as during `ship-it`), when bots require a non-draft PR, or when the user asks for one. `review-fix` now notes (or runs `gh pr ready` when asked to push and ready) marking an owned draft PR ready for review once blocking and should-fix findings are resolved and local checks pass, so CI runs once on the clean head instead of on every intermediate review-fix push.

- [#64](https://github.com/Humanity-Plus/commons/pull/64) [`be9cd3f`](https://github.com/Humanity-Plus/commons/commit/be9cd3f06e21d4792239b5286b13c584738f57a6) Thanks [@Paalt](https://github.com/Paalt)! - `review-pr`'s `publish.ts` now posts reviews on pull requests whose diff passes 20,000 lines. GitHub refuses to serve a diff that large, and the script used to stop before posting anything, even with `--body-only`. It now finds the commentable lines in the PR's files listing, which works at any size: a file GitHub sends no patch for simply gets no inline comments, and its findings go in the review body. `--body-only` no longer fetches a diff or files listing. Phase 0 of the skill now takes the review diff from git alone instead of running `gh pr diff`. The diff parser also follows each hunk's line counts, so an added line that reads like a file header (`+++ …`, `diff --git …`) no longer cuts the rest of that file's inline anchors.

- [#63](https://github.com/Humanity-Plus/commons/pull/63) [`5e710b9`](https://github.com/Humanity-Plus/commons/commit/5e710b9075624f5fb274a7b61b2683f37e80c703) Thanks [@Paalt](https://github.com/Paalt)! - `review-pr`'s skeptic verifier (`verify.md`) now explicitly recognizes `REVIEW.md`, `AGENTS.md`/`CLAUDE.md`, `.cursor/rules/**`, any other doc the lens was handed, sibling precedent, and Fowler smell citations alongside `docs/conventions/**` when verifying `conventions` findings, and says what refutes each, so repos that replace `docs/conventions/` with executable guards plus a slim `REVIEW.md` do not have valid `conventions` findings refuted.

- [#62](https://github.com/Humanity-Plus/commons/pull/62) [`fee1c3c`](https://github.com/Humanity-Plus/commons/commit/fee1c3c737e902553d326adf55c9c87f6c553305) Thanks [@Paalt](https://github.com/Paalt)! - `create-verify-skill` now has generated verify skills sign in the way users do: every journey fills and submits the app's real sign-in form. A dev-only test route may still create personas or seed their state, but never signs one in, so a broken sign-in fails the run instead of reaching production. Credentials stay out of screenshots, traces, evidence, transcripts, and errors: a scripted helper fills the field by reference, sign-in runs in a browser context that records nothing (persisting `storageState` in the git dir), and a failed fill throws an error that names only the field because Playwright's call log quotes the filled value. Journeys also take every origin and backend URL from the driver rather than deriving hosts from a cloud deployment name. Refresh treats a journey that signs in through a test route as harness drift.

## 0.6.1

### Patch Changes

- [#54](https://github.com/Humanity-Plus/commons/pull/54) [`7c86984`](https://github.com/Humanity-Plus/commons/commit/7c86984d3cf0ef124925eb167924d65e239824b2) Thanks [@PaalTB](https://github.com/PaalTB)! - `map-primitives` now installs with the skills CLI. Its description wasn't valid YAML, so `npx skills add Humanity-Plus/commons` silently left it out, while the Claude Code plugin loaded it fine. CI now checks that every skill's frontmatter parses.

- [#56](https://github.com/Humanity-Plus/commons/pull/56) [`6c7e5b0`](https://github.com/Humanity-Plus/commons/commit/6c7e5b0721f242589cfd95d4a03e0dd83a47415e) Thanks [@Paalt](https://github.com/Paalt)! - `review-issues` now gives every review-debt issue a **Search** line: the structural pattern that finds the defect class, run before filing. A fixer reruns it rather than trusting a locations list that is out of date by the time the issue is picked up. A recipe now cites each rule it relies on by `path:line`. A step that would turn an existing test red is filed as a question for the owner, not as an instruction.

## 0.6.0

### Minor Changes

- [#49](https://github.com/Humanity-Plus/commons/pull/49) [`eff02d4`](https://github.com/Humanity-Plus/commons/commit/eff02d4fe4fb1861597a215505a54d3f850bec98) Thanks [@Paalt](https://github.com/Paalt)! - `review-pr` can ask another vendor's model to read the same change: the `panel` arg.

  - **`panel=<runner>`** (for example `panel=agy`, or `panel=codex,agy`) starts one extra reviewer per runner you name, on that vendor's own agent CLI, with the same materials the lenses get. Its findings are verified under the same rules as any lens's, and a **Panel** card reports what each runner found, what survived, and the panel-only findings: what no reviewer on your usual model found. Off by default. It needs that CLI installed and signed in (`codex`, or Antigravity's `agy`), or a delegation tool your harness provides; a runner that is not available is reported as not run.
  - **One round, never a loop.** The review's exit is still its verdict, never a score and never a panel's satisfaction.
  - **What leaves, and when.** The extra reviewer runs in a scratch copy holding only the tracked files at the reviewed commit, and its provider receives what it reads there. A runner's reading mode stops edits, not commands, so `panel` runs only where the review may already execute code: your own checkouts, or collaborators' PRs when the repo's `REVIEW.md` opts in under `## Trust`. On a repo that is not yours, the runner must also be named on a new `runners:` line in that section. The same line now governs `interrogate`'s seat on an external runner. A vendor is always named: bare `panel` is refused.

- [#51](https://github.com/Humanity-Plus/commons/pull/51) [`71df9bc`](https://github.com/Humanity-Plus/commons/commit/71df9bcb49a5dffcb8203a731288e852a221089d) Thanks [@Paalt](https://github.com/Paalt)! - Three PR-queue runs' worth of feedback: cheaper small reviews, a shipped bundle builder, and a review record that can describe a merged tree.

  - **Small reviews cost less.** A test file counts with the source file it tests toward the light tier's two files. At the medium tier `intent`, `preflight`, and `primitives` may share one agent, each with its own output; `seams` and `blast-radius` keep their own. The primitives lens is skipped on test-only and docs-only changes.
  - **`build-bundle.sh`** writes the lenses' materials to `review-report/bundle/`, one file per section (`common.md`, `diff.md`, `conventions.md`, `intent.md`, `primitives.md`), reading the repo's rules from the base branch. It replaces the single bundle file, which reached 187 KB on a repo with a large primitives map. Fence lines carry a per-run token so diff or PR text cannot pose as a trusted block, and a `--spec` file must be tracked or sit under `review-report/`. File names are passed to git as literal paths, never as pathspec patterns.
  - **`meta.reviewedSha`** records the commit the lenses read when it is not the PR's pushed head, as when a loop merges the base branch in first. The fixer's freshness check and the workspace reset follow it. For such a review the report and the published body link no line, and `publish.ts` refuses to post unless you push the merge and re-run the review, or pass `--body-only`.
  - **`check-clean.sh` changes behaviour.** Files written into `review-report/` during a check are merged back into the restored folder; it stops with exit 2, deleting no file, when a path exists on both sides, cannot be moved, or `review-report` came back as something other than a folder. It finds `review-report/` at the repository root from any folder. It exits 3 when a passing check changed the working tree, by status or by content, which is how a stale generated file shows. Treat 3 as "regenerate and commit", not as a failed gate, and run whole-repo checks before the lenses start.
  - **`reset-workspace.sh`** archives the resolution log with its findings (`resolution-<label>.md`), and a log with no findings beside it as `resolution-old.md`. `jq` is needed to recognise a findings file that still describes the checkout.
  - **Stricter reports.** A severity is trimmed and lower-cased, and `nit` is read as `nitpick`; any other value, or a missing severity, is refused by `render.ts` and `publish.ts` with the finding named. An older saved report with such a value needs that field fixed before it renders again. The compact index carries each finding's lens.
  - Lenses may write probe files under `review-report/lenses/probes/`; the review copies a referenced probe into its record. A PR body's mutation table that matches the fix phase's ledger is spot-checked, not re-run in full.
  - `fix-the-class` names the fallback for data already stored under an old rule: an always-check entry and a backfill issue. The verify-skill Doctor checks that the instance was launched from the commit being driven and that edits reach it.

- [#52](https://github.com/Humanity-Plus/commons/pull/52) [`d6bad7c`](https://github.com/Humanity-Plus/commons/commit/d6bad7ce3071f598737ee172dc8a56ddc555878a) Thanks [@PaalTB](https://github.com/PaalTB)! - Redesign the `review-pr` HTML report and tighten the `blast-radius` and `primitives` lenses around plain-language review decisions.

  - **Blast radius focuses on unintended collateral impact, not runtime lectures.** The `blast-radius` lens now reports an explicit collateral-impact rating (`contained` / `side-effects` / `breaking`) and plain-language `sideEffects`, keeping `cleared` items to one sentence and making `safetyFact` optional. In `report.html`, unintended effects lead the card while checked-and-unaffected areas and non-contradicted verification probes collapse by default; contradicted assumptions still surface loudly.
  - **System change explains how the system changes and checks for primitive duplication.** The `primitives` lens now emits a plain-language `summary`, an explicit `duplicationCheck` (`clean` / `duplicated`), a `mapped` flag on newly added primitives, and separate `invariantsViolated` vs. `invariantsTouched`. `render.ts` and `recap.ts` no longer flag newly mapped primitives as unmapped warnings, never report `Composes` when `added` is non-empty, and reserve warning styling for violated invariants.
  - **Cleaner report hierarchy and renderer bugfixes.** A compact inline overview bar (severity pills + section jump links) replaces the bulky donut/section/heatmap cards so Summary, System change, and Blast radius sit above the fold. Empty sections are omitted, `Test gaps` uses readable category names with the ZOMBIES matrix collapsed underneath, `Lenses` moves into the collapsed `Scope & limitations` audit trail, `verdict.summary` supports in-page `#f-...` anchor links, `Preflight` hides empty confidence pills, and `Files reviewed` handles string file lists, `scope` descriptions, and object `skipped` entries without rendering empty rows or `[object Object]`.
  - **Visual polish & automatic light/dark themes.** Switches the report to an editorial layout (`Instrument Sans` + `JetBrains Mono`, fluid type scale, 68ch prose measure with full-width code blocks, luminance-matched tinted pills instead of solid neon badges, nested border radii, hairline-divided lists, crisp CSS severity dots, and a full-bleed top verdict rail) with automatic `prefers-color-scheme: light` and `@media print` support, and fixes long file paths overflowing the `Classes` card.
  - **Two-altitude writing rule.** `finding-style.md` and `SKILL.md` instruct lenses and synthesis to keep overview cards in plain English at the behavior/architecture level while keeping code quotes and mechanical proofs inside findings, and to keep nitpicks and raw internal labels out of the `Classes` card.

### Patch Changes

- [`e96366f`](https://github.com/Humanity-Plus/commons/commit/e96366f8b2ad8d361b70747e835869a0fe17b1d0) Thanks [@Paalt](https://github.com/Paalt)! - `create-pr`: the Problem section opens with the harm and who suffers it, before the mechanism. A security fix states who can trigger it, what breaks or leaks, and who is affected, and says what does not happen when the likely misreading is worse than the truth. A new self-check asks whether a reviewer who has not opened the linked issue would describe the problem the way the issue does.

## 0.5.0

### Minor Changes

- [#44](https://github.com/Humanity-Plus/commons/pull/44) [`67c41a6`](https://github.com/Humanity-Plus/commons/commit/67c41a63378b4323e314dcce009afc5c52bda6ac) Thanks [@Paalt](https://github.com/Paalt)! - The review flow now detects mistake classes and hardens them instead of patching them again, and the feature-map join stops over-selecting journeys.

  - **`fix-the-class` joins the toolkit** (adapted from pstack's `correct`): after a correction the repo has seen before, or as a hardening pass, find the mistake classes from the repo's own record and make each impossible at the highest level that works — architecture, types, a check whose error names the fix, a test, prose last — proven red on a real past instance, with an `AGENTS.md` table of rules and what enforces them.
  - **`review-pr` marks classes mechanically** (Phase 4, after the arbiter): a finding gets `classEvidence` when it has several sites in the diff, cites a rule the rules table marks `prose only` or does not list, or matches a defect an archived review or an open `review-debt` issue already recorded. The report gains a `class` chip and a **Classes** card; the published review body lists the classes before the sections.
  - **`resolve-review` hardens class findings** instead of only patching them: every site fixed, then `fix-the-class` at the guard levels (types, check, test) proven red on the instance just fixed, a rules-table row added or raised, architecture moves handed back as their own PR, and every sibling left outside the branch's scope named by `file:line`. The ledger gains a Classes block.
  - **The feature-map join narrows by symbol.** A changed file listed by several features keeps a feature only when another of its changed Paths matched directly or one of its Paths references an export the diff changed; a file with no exports drives every feature that lists it (field: a three-file refactor of a shared helper selected eight journeys). Features set aside are recorded as `not-affected`; the Driven-features block gains that word.
  - **Launch works from a fresh worktree.** `create-verify-skill` requires Launch to name what a worktree lacks (gitignored env files, per-checkout deployments, caches) and the repo's own setup command that provides them; refresh re-audits it.
  - Contract tests pin the `classEvidence` field name, the rules-table heading, and the narrowing phrase across producers and consumers.

- [#47](https://github.com/Humanity-Plus/commons/pull/47) [`2f92589`](https://github.com/Humanity-Plus/commons/commit/2f92589aa9f1f9a65f2c06a2c038e0e099fb8f4e) Thanks [@Paalt](https://github.com/Paalt)! - **The plugins are renamed `hp-review-toolkit` and `hp-code-publish`, and their home is now [humanityplus.solutions/commons/plugins](https://www.humanityplus.solutions/commons/plugins).** The Claude directory listing the `humanity-plus-*` names were made for isn't happening, so the plugins are published through this repo's marketplace. If you installed either plugin, swap it:

  ```bash
  claude plugin uninstall humanity-plus-review@humanity-plus
  claude plugin marketplace update humanity-plus
  claude plugin install hp-review-toolkit@humanity-plus
  ```

  Do the same for `humanity-plus-publish@humanity-plus` → `hp-code-publish@humanity-plus`. If you are still on the names before those (`review-toolkit@humanity-plus`, `code-publish@humanity-plus`), uninstall those instead. Add `--scope project` (or `local`) to the uninstall if you installed there. If your settings list the plugins under `enabledPlugins`, rename those keys. Slash commands move too, for example `/hp-review-toolkit:review-pr`. The skills CLI lane is unchanged.

  The Review Toolkit's full guide moves from `review-toolkit.html` in this repo to [its own page](https://www.humanityplus.solutions/commons/plugins/review-toolkit), and the READMEs link there. The toolkit README's "What it runs and sends" now covers the verify skill, which reviews and fixes on your own checkouts use to start your app, and `interrogate`, whose external seat (today Codex) sends its brief to that provider under your own login. The bundle READMEs go back to the two-step marketplace install.

### Patch Changes

- [#46](https://github.com/Humanity-Plus/commons/pull/46) [`0e81d10`](https://github.com/Humanity-Plus/commons/commit/0e81d10cc6a090281bdf940ddf350f48b58e4fda) Thanks [@Paalt](https://github.com/Paalt)! - Gate selection proves coverage, and every lens has a materials recipe.

  - **Pick gates from CI, and prove each one covers the changed files.** The baseline and the fix phase take the gate set from the CI workflow, by name, never the nearest-sounding package script, and record which changed files each gate reaches — the tool's globs and the workflow's own path filters and job conditions, so a job that did not run covers nothing (field: a workspace `lint` passed while CI's `lint:ci` caught script formatting it never scanned). A green CI run still stands in for running the gates, never for that pairing; a changed file no gate covers is recorded as a hole in the review's limitations and the fixer's over-to-you list. Stated once in `review-pr`; `resolve-review` and `review-fix` cite it, and a contract test keeps the three in step and refuses any return to script-name discovery.
  - **Per-lens materials recipe.** `review-pr` states in one table what every lens, and a generalist carrying several lenses, is handed beyond the common set; the context bundle is fenced by section so a doc-heavy bundle costs the bug lenses nothing and a small review spawns mechanically.
  - Contract phrase checks match on whitespace-collapsed text; the strings an agent copies into a shell still must sit on one line.

## 0.4.0

### Minor Changes

- [#38](https://github.com/Humanity-Plus/commons/pull/38) [`1bb2a68`](https://github.com/Humanity-Plus/commons/commit/1bb2a68432cce55f3f847cb618d0c59f1064dee8) Thanks [@Paalt](https://github.com/Paalt)! - New `blast-radius` lens in `review-pr`, for changes that ship to production. It names the one **safety fact** the change rests on, proves it as far as reading allows on an evidence ladder (asserted → documented → traced → command-settled → observed, the same names as `verifiedBy`), writes the probe that settles it by execution, walks the change's reach past grep (other readers of the same bytes, the library at its pinned version, the path production actually runs, timing, rollback), and reports what it **cleared** as first-class output. On your own checkout the orchestrator runs the probe, so the fact arrives proven or contradicted. The report leads with a Blast radius card, `publish.ts` puts the fact at the top of the GitHub review body, and `resolve-review` re-runs the probe after its fixes. Runs from the medium tier up; trivial and light diffs skip it. The method adapts the `blast-radius` skill in Lauren Tan's (poteto) MIT-licensed pstack, credited in the toolkit README.

- [#41](https://github.com/Humanity-Plus/commons/pull/41) [`b5389a5`](https://github.com/Humanity-Plus/commons/commit/b5389a548cd427d360cf78107b944cab330cfc93) Thanks [@Paalt](https://github.com/Paalt)! - New `create-verify-skill` skill: generates — or refreshes — a repo-local `verify-<app>` skill that drives the real app the way a user does (launch, doctor, personas, drive, evidence, cleanup) plus a feature map with one file per user-facing feature, its source **Paths** and the seeded **Personas** it needs, proven by an observable end state. The generator interviews the repo, writes the skill into the host's project skill directory, and drives one feature end to end before handing over; refresh mode runs source readers per feature and one live pass and leaves only proven corrections in the working tree (a PR when asked). Both modes run on your own checkout against a local or disposable instance. The toolkit consumes the skill by shape: `review-pr` runs experiment claims and the blast-radius probe through its recipes on owned checkouts, and `resolve-review` drives the features a review touched after its fixes land, with the outcome in the resolution ledger. The method adapts the `create-verification-skill` and `maintain-verification-skill` skills in Lauren Tan's (poteto) MIT-licensed pstack, credited in the toolkit README.

- [#40](https://github.com/Humanity-Plus/commons/pull/40) [`fef7ba8`](https://github.com/Humanity-Plus/commons/commit/fef7ba8e57511921be71c74f2454eb4f4de8ae3d) Thanks [@Paalt](https://github.com/Paalt)! - New `interrogate[=N]` arg for `review-pr`: the pipeline's one offensive pass. N adversaries (default 2), each in its own scratch worktree, are briefed to break the change by running it — three focuses, inputs and boundaries / state and time / environment and integration, assigned round-robin — and a finding survives only when the orchestrator's rerun in a fresh worktree reproduces it; the repro command, patch, observed and expected output travel with the finding and render on its card. Adversaries execute code, so the arg is honored only on an owned checkout or under `REVIEW.md`'s `## Trust`. Runners are detected, never assumed: seats run on the host's subagents, and when the Codex CLI is on `PATH` one seat runs there so the adversaries span model families; with one family the report says diversity came from the briefs. An Interrogation card shows each seat's found / kept / dropped ledger and the interrogate-only findings. Off by default, like `holistic`. The method adapts the `interrogate` and `arena` skills in Lauren Tan's (poteto) MIT-licensed pstack, credited in the toolkit README.

### Patch Changes

- [#43](https://github.com/Humanity-Plus/commons/pull/43) [`5dcaca0`](https://github.com/Humanity-Plus/commons/commit/5dcaca00f1063d9ee529ea2084aeb7b58c8da9fb) Thanks [@Paalt](https://github.com/Paalt)! - Field round from a five-PR queue run. `review-pr`: a repeated mechanical substitution (the same literal, rename, or import swap in every hunk) takes the light tier however many files it touches, and the light-tier text now defers to the ladder row instead of restating it; when the conflict probe hits most of a PR's files and base replaced what the PR edits, the review asks whether the PR is superseded — goal met on base by reading and measurement — before planning any merge. The `intent` lens compares equivalence and duplication claims (keys, resolved values, exports) instead of accepting them. `recap.ts` emits a one-line classification-only block when no mapped primitive was touched, instead of an empty diagram and table. `reset-workspace.sh` leaves `review-report/verify/` in place when it archives stale findings — evidence dirs are keyed by phase and SHA, and moving them dangled every link the findings recorded. A running verify instance and the review scripts no longer collide: the generator now mandates runtime state (pids, port, head, log, registered clients) in the git dir — `$(git rev-parse --git-dir)/verify/`, shared registrations one level up in the common dir — so `review-report/verify/` holds evidence only; `check-clean.sh` refuses while those pids are alive and fails loudly, leaving the original where it names, instead of nesting `review-report/review-report` when a launch recreated the directory mid-check; a contract test pins the pid-file path across generator and script. Existing generated skills pick the layout up on their next refresh. `create-verify-skill`: identifiers a generated Launch derives from the checkout path are sanitized to the target's charset, Doctor prints them, and refresh mode re-reads Launch, Doctor, and Cleanup against the generator's contract so existing skills pick the rule up. Review-fix on this round added: a superseded verdict is always `comment`, never `approve`; the review-pr README defers to the ladder row and a contract test keeps the light-tier predicate stated once; the light generalist owes a substituted token the hidden-reader grep that blast-radius would have done at a higher tier.

## 0.3.5

### Patch Changes

- [#36](https://github.com/Humanity-Plus/commons/pull/36) [`74a45c6`](https://github.com/Humanity-Plus/commons/commit/74a45c6e6472b8576b4db001b52da5ad25d2ffca) Thanks [@Paalt](https://github.com/Paalt)! - Both plugins now link their directory listing to a setup guide at humanityplus.solutions/commons/plugins, which covers the `REVIEW.md`, convention docs, and primitives map the Review Toolkit reads, and the repo files Code Publish checks. The listings now declare their icons and link to support (GitHub issues) and a privacy notice stating that the plugins collect nothing. The plugin READMEs point to the same guide, and the Review Toolkit's setup list now includes the convention docs step it was missing.

## 0.3.4

### Patch Changes

- [#34](https://github.com/Humanity-Plus/commons/pull/34) [`955add9`](https://github.com/Humanity-Plus/commons/commit/955add9dca87c300b620bf1b9c3d5ec87444de44) Thanks [@Paalt](https://github.com/Paalt)! - Rewrapped one sentence in the `primitives` lens so the plugin directory's security scan stops reading a line that began with `set;` as the shell builtin that dumps the environment. Lens behavior is unchanged.

## 0.3.3

### Patch Changes

- [#32](https://github.com/Humanity-Plus/commons/pull/32) [`2376465`](https://github.com/Humanity-Plus/commons/commit/237646538add185de3f7e5a7693a9c6fc983c7d7) Thanks [@Paalt](https://github.com/Paalt)! - Reworded a few docs, error messages, and the sample report so the directory's security scan stops reading the word "pass" as the `pass` password manager and the sample's `STRIPE_SECRET_KEY` as a credential the plugin reads. The skills' behavior is unchanged.

## 0.3.2

### Patch Changes

- [#29](https://github.com/Humanity-Plus/commons/pull/29) [`1347b5f`](https://github.com/Humanity-Plus/commons/commit/1347b5fe48182137ef750d5c9034e2eff9af4b28) Thanks [@Paalt](https://github.com/Paalt)! - Both plugins now ship an icon: the Humanity Plus leaf. The review toolkit guide links to Bun's install page instead of showing a download-and-run command, and both READMEs state that the skills never read a token or key.

- [#31](https://github.com/Humanity-Plus/commons/pull/31) [`7e31583`](https://github.com/Humanity-Plus/commons/commit/7e31583671192d532c020e7bac6e8449be92ec0a) Thanks [@Paalt](https://github.com/Paalt)! - `humanity-plus-publish` gets its own icon, the Humanity Plus leaf with a publish badge, so the two plugins are easy to tell apart in the directory.

## 0.3.1

### Patch Changes

- [#27](https://github.com/Humanity-Plus/commons/pull/27) [`945391e`](https://github.com/Humanity-Plus/commons/commit/945391e8765bc7b552600d6f87794edbd66a6333) Thanks [@Paalt](https://github.com/Paalt)! - Three lens definitions reworded in 0.3.0 had quietly narrowed what they check; they're restored to full breadth in our own phrasing. `zombies` Boundaries covers time edges again (expiry at the boundary, clock rollover, DST — not only timeouts), Many covers concurrency again (async interleaving and ordering races — not only parallel access), and `triage`'s always-high rule covers any authentication (API keys and service-to-service auth included — not only user sign-in and sessions).

## 0.3.0

### Minor Changes

- [#24](https://github.com/Humanity-Plus/commons/pull/24) [`3d80f7f`](https://github.com/Humanity-Plus/commons/commit/3d80f7fff32f94f4e866e82da6a9ea91cf1101cc) Thanks [@Paalt](https://github.com/Paalt)! - **The plugins are renamed for the Claude directory:** `review-toolkit` is now `humanity-plus-review` and `code-publish` is now `humanity-plus-publish`. The old names stop resolving once you update the marketplace, so if you installed either plugin, swap it for the new name:

  ```bash
  claude plugin uninstall review-toolkit@humanity-plus
  claude plugin install humanity-plus-review@humanity-plus
  ```

  Do the same for `code-publish@humanity-plus` → `humanity-plus-publish@humanity-plus`, and add `--scope project` (or `local`) to the uninstall if you installed there. If your settings list the plugins under `enabledPlugins`, rename those keys rather than adding new ones. Slash commands move with the plugin, for example `/humanity-plus-review:review-pr`. The skills CLI lane is unchanged.

  Each bundle README now has a one-step install line, says the skills are built for Claude Code, and lists everything the skills run and send. A few lens instructions in `review-pr` (triage, preflight, first-five, zombies) are reworded without changing what they check.

### Patch Changes

- [#26](https://github.com/Humanity-Plus/commons/pull/26) [`6250553`](https://github.com/Humanity-Plus/commons/commit/625055301690abdce9b22cc7c2d452effc392a8a) Thanks [@Paalt](https://github.com/Paalt)! - **`review-pr` and `resolve-review` fixes, from a CodeRabbit review of a repo that vendored the skills:**

  - A `findings.json` from an earlier commit no longer survives new commits on the same PR. `reset-workspace.sh` keeps it only when it describes the checked-out commit, and `resolve-review` stops and asks before editing from findings about different code ([#19](https://github.com/Humanity-Plus/commons/issues/19)).
  - Finding text can no longer close the report's own containers to render a spoofed verdict outside its card ([#20](https://github.com/Humanity-Plus/commons/issues/20)).
  - Copying `REVIEW.example.md` no longer opts you into running colleagues' PRs: the `execution: collaborators` line ships commented out ([#21](https://github.com/Humanity-Plus/commons/issues/21)). If you copied the template before this release, check your `REVIEW.md`'s `## Trust` section.
  - `check-clean.sh` no longer runs the check when it can't move `review-report/` aside ([#22](https://github.com/Humanity-Plus/commons/issues/22)).
  - `SKILL.md` gives one rule for when the `seams` lens runs: whenever triage finds interfaces between areas ([#23](https://github.com/Humanity-Plus/commons/issues/23)).

## 0.2.0

### Minor Changes

- [#15](https://github.com/Humanity-Plus/commons/pull/15) [`8cfe5f2`](https://github.com/Humanity-Plus/commons/commit/8cfe5f2728d8ebabd33a65168fa493dc2a9c9f69) Thanks [@Paalt](https://github.com/Paalt)! - Team/org reviews: repos can opt colleagues' PRs into execution trust (`## Trust` in REVIEW.md, `execution: collaborators` — collaborator-authored, same-repo-head PRs get baseline checks, experiments, and merged-tree gates in a disposable worktree), the seams lens traces migrated grants through every authorization consumer, skeptic verification can reframe a finding to the lesser defect that survives instead of discarding it, and resolve-review states reviewed-SHA vs current head and recommends a re-review after substantial security fixes. Publishing on private repos: `publish.ts --pages owner/name` hosts the HTML report via a Pages-publishing repo (Enterprise access-controlled Pages) and `--recap` puts the system-recap block in the review body for PRs whose description you don't own; the review footer timestamp is now human-readable (DD.MM.YYYY - HH:MM). create-pr includes the system-recap block at PR creation when a primitives map exists, and gains a retrofit mode that rewrites an existing PR's title and body to the same standard.

### Patch Changes

- [#16](https://github.com/Humanity-Plus/commons/pull/16) [`b9e1e8f`](https://github.com/Humanity-Plus/commons/commit/b9e1e8f49c4e3cf83cd25cd31ea65c63e8d6b63a) Thanks [@Paalt](https://github.com/Paalt)! - Report fix: the Dependencies (WARM) table no longer overflows its card. Long unbreakable content in the Notes column — 40-char commit SHAs, command strings in inline code, embedded markdown tables — used to set the column width, pushing the table past the card edge and crushing the Package column to one word per line. The table now uses fixed layout with proportional columns, and inline code and embedded tables wrap inside the Notes cell.

## 0.1.1

### Patch Changes

- [#12](https://github.com/Humanity-Plus/commons/pull/12) [`6e983d7`](https://github.com/Humanity-Plus/commons/commit/6e983d726e56397f4d090fa630adf308473ae82d) Thanks [@Paalt](https://github.com/Paalt)! - Midnight redesign ([#11](https://github.com/Humanity-Plus/commons/pull/11)): the toolkit guide and the review report now share one visual language — near-black indigo-tinted surfaces, hairline borders, Inter + JetBrains Mono. The report renderer (`render.ts`, `recap.ts`) and the finding-style lens were updated to match, so reviews produced by `review-pr` pick up the new look.

- [#9](https://github.com/Humanity-Plus/commons/pull/9) [`4b113c7`](https://github.com/Humanity-Plus/commons/commit/4b113c7068efb2f3a81770b0e3bf37f7d9b60fc0) Thanks [@Paalt](https://github.com/Paalt)! - Add a unified release pipeline with changesets. The version in `package.json` is now the repo's release version; `scripts/sync-plugin-version.mjs` stamps it into every `skills/*/.claude-plugin/plugin.json`, the release workflow maintains a version PR and tags a GitHub Release on merge, and CI fails PRs whose plugin versions drift out of sync. The README documents how each install lane receives updates.

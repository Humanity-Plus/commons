# AGENTS.md

# What "Humanity Plus Commons" is

The public repo where Humanity Plus publishes the skills, frameworks, and
processes we use to build our own products, under MIT. It distributes through
two lanes that must both keep working: the skills CLI (`npx skills add
Humanity-Plus/commons`, which copies editable skill files) and self-hosted
Claude Code plugins (`.claude-plugin/marketplace.json` at the root, one plugin
per bundle under `skills/<bundle>/`). Releases are driven by changesets — see
the Releasing section in `README.md`.

## Requirements

<!-- Hard gates. Every task must satisfy these. Keep this list under 10 items. -->

- Any PR that changes skill content under `skills/**` includes a changeset
  (`bunx changeset`) with human-readable release notes — that text becomes the
  CHANGELOG entry plugin users read. Use `bunx changeset --empty` only for a
  skill change that shouldn't appear in release notes. CI's "Changeset present
  for skill changes" job fails otherwise.
- Never merge a PR while any check is failing, pending, or not yet started.
  The required `check` job bundles plugin manifest validation, skill tests,
  and the changeset gate. A red ✗ or a spinner on any check still means stop
  and resolve first.
- Never edit `version` in any `plugin.json` by hand. It is stamped from
  `package.json` by `scripts/sync-plugin-version.mjs` during a release, and CI
  fails PRs where the two drift.
- The plugins are published from humanityplus.solutions/commons/plugins, with
  the review guide at `/commons/plugins/review-toolkit`; the site keeps its
  plugin list in `lib/plugins.ts` in the website repo. A PR that adds, renames,
  or removes a skill or plugin needs that list changed too: open the PR here,
  merge and deploy the website change, re-run this PR's "Website" workflow, and
  merge straight away. Between the two merges, other PRs that touch skills
  fail that workflow.
- Every distributable skill lives at `skills/<bundle>/skills/<name>/SKILL.md`.
  Both lanes discover skills at that path (the plugin loader from each
  bundle's root, the skills CLI by walking `skills/`) — don't move or rename
  skill folders without checking both.
- Plugins ship no `hooks/hooks.json`. Plugin hooks activate silently on
  install, which would ambush public users; the pre-PR review hook stays
  opt-in via `skills/code-reviews/hooks/README.md`.
- Everything merged here is public. No internal product details, credentials,
  or unsanitized examples from private repos — worked examples are genericized
  before they land (see `REVIEW.worked-example.md` for the pattern).
- Don't add comments for obvious content; focus on non-obvious,
  decision-relevant context that readers cannot infer from the diff.

## Rules and what enforces them

<!--
  One row per rule agents have been corrected on, paired with what makes the
  mistake impossible. "prose only" carries a reason and marks a repeat risk;
  the fix-the-class skill is the procedure for raising it.
-->

| Rule | Enforced by |
|---|---|
| The website's plugins page and guide list every skill directory and name only plugins the marketplace lists | `.github/workflows/website.yml` (`bun run check-website-plugins` against the live site on PRs that touch skills or plugin manifests, and weekly; `WEBSITE_URL` for another deployment) |
| What the READMEs and the website say runs your code, and where it sends it, matches the skills: `interrogate` and the safety-fact probe run on owned checkouts or under `## Trust`, the verify skill only on owned checkouts, and a seat on another vendor's runner (the `panel` and `second` args: a reading seat, a readiness grader, an adversary seat) runs under that same trust, in a scratch worktree, with the runner named on `## Trust`'s `runners:` line when the repo is not the reviewer's | prose only: the execution gates are prose in `review-pr`'s SKILL.md, with nothing machine-readable to check against (PR #47 and the website's privacy notice both said "only on your own checkouts")
| Every SKILL.md's frontmatter is strict YAML with a string `name` and `description` (the skills CLI silently skips a skill whose header fails to parse, while the plugin loader accepts it; `map-primitives` shipped in the plugin but never reached `npx skills add`) | `bun run check-skills` in CI's "Plugin manifests in sync" job |
| Every tracked SKILL.md, in any letter case and anywhere in the repo, sits at `skills/<bundle>/skills/<name>/SKILL.md`, the path both install lanes and the Website workflow read (the skills CLI also picks up a `skill.md` at the root or under agent folders such as `.claude/skills/`; `naming-tokens` sat at `skills/design-systems/naming-tokens/`, outside the Website workflow's `skills/*/skills/**` trigger) | `bun run check-skills` in CI's "Plugin manifests in sync" job |
| A contract a change replaces is gone from every doc that stated it: the bundle's file names, the compact index shape, the reviewed commit, the resolution log's archived name, a verify journey signing in through a test route | `bun test skills/code-reviews/skills/review-pr/contracts.test.ts` (the bundle, reviewed-commit, and index-and-log tests read the sibling docs, not only `SKILL.md`) |
| A test added for a review finding is seen red under the mutation that names its regression, never only a coarser one | prose only: no mutation runner here; `resolve-review` Phase 3 step 2 is the procedure (PR #44: three class-mark tests stayed green under the fine mutations after passing coarse ones) |
| `catch-up` settles a thread only when nothing is left behind, and each cleanup step it runs without asking still works when git's state is unusual: a detached worktree, a branch already deleted, a squash-merged branch | prose only: the steps are instructions an agent follows, with nothing to run them against; each git claim in them is proven in a scratch repo when it is written (PR #72: `git branch -d` refused a squash-merged branch and blocked settling; its trial-run follow-up: a detached worktree's branch was left behind, and a deleted branch failed the delete after the worktree was gone) |
| Whatever `catch-up` stops without asking, it leaves running when the user asked to keep it, and it reports the handle instead | prose only: whether the user asked is in the transcript, which no check can read (PR #72 stopped processes the user kept; its trial-run follow-up stopped host watches and tasks with no such exception) |

## Known Issues

<!--
  Entries here represent things that CANNOT be fixed by improving the codebase.
  If an issue can be resolved by refactoring, renaming, or restructuring — do that
  instead and don't add an entry.

  Format: [YYYY-MM-DD agent] One to three sentences.
  Add new entries at the bottom. Don't remove others' entries; amend if outdated.
-->

- [2026-08-27 agent] The changesets version PR ("chore: version plugins") is
  pushed with the default `GITHUB_TOKEN`, so GitHub never triggers CI on it —
  "no checks reported" on that PR is expected. A human-initiated close/reopen
  (`gh pr close <n> && gh pr reopen <n>`) must trigger the required CI before
  merging.

## Agent Notes

<!--
  When you encounter something surprising, confusing, or that caused you to waste
  time, do NOT silently work around it. Instead:

  1. Flag it to the developer in your response.
  2. Add a short entry below describing what confused you and why.

  The developer will evaluate whether to fix the codebase (and remove your entry)
  or keep the entry for future agents. Most entries here are temporary.

  Format: [YYYY-MM-DD agent] One to three sentences.
-->

## Cloud-specific instructions

Running in a cloud environment? Environment bootstrap and key commands are in
[docs/cloud.md](docs/cloud.md). Local agents can ignore that doc.

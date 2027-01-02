# Humanity Plus Commons

[![skills.sh](https://skills.sh/b/humanity-plus/commons)](https://skills.sh/humanity-plus/commons)

The Humanity Plus Commons is where we publish the frameworks, skills, and processes
we use to build our own products, openly and under MIT. Take them as they are, or
adapt them to your team.

## Installation

Two ways in, two philosophies, **pick one**. The skills CLI copies editable skill
files into your agent, so you can hack on them and make them your own; the Claude
Code plugins install the Review Toolkit, Code Publish, and Agentic Workflows
bundles as managed plugins. Installing both lanes leaves you with the same skills twice.

### Option 1: skills CLI (any agent, editable files)

Works with Claude Code, Cursor, Codex, and most other coding agents:

```bash
npx skills add Humanity-Plus/commons
```

The installer lists every skill in this repo and lets you pick which ones to take
and which agents to install them to. Useful variants:

```bash
npx skills add Humanity-Plus/commons --list             # see what's available
npx skills add Humanity-Plus/commons --skill review-pr  # take one specific skill
npx skills add Humanity-Plus/commons -g                 # install globally, not per-project
```

Skills are installed as ordinary files you own and can edit. Nothing updates behind
your back — pull our latest changes when you want them with `npx skills update`
(add `-g` if you installed globally). This lane tracks the `main` branch directly,
so an update gives you every merged change; the
[releases page](https://github.com/Humanity-Plus/commons/releases) tells you
what shipped when.

### Option 2: Claude Code plugins (managed bundles)

Claude Code only. Add the marketplace once, then install the bundles you want:

```bash
claude plugin marketplace add Humanity-Plus/commons
```

```bash
claude plugin install hp-review-toolkit@humanity-plus
```

```bash
claude plugin install hp-code-publish@humanity-plus
```

```bash
claude plugin install hp-agentic-workflows@humanity-plus
```

(Inside a session: `/plugin marketplace add Humanity-Plus/commons`, then
`/plugin install <name>@humanity-plus`.) Plugin skills are namespaced, invoke
them as `/hp-review-toolkit:review-pr`, `/hp-code-publish:create-pr`, and so on.
The design systems skills are CLI-only for now.

Plugins are versioned: installed plugins stay on their version until we cut a
release (a version bump plus notes on the
[releases page](https://github.com/Humanity-Plus/commons/releases)). To pick up
new releases, run:

```bash
claude plugin marketplace update humanity-plus
```

That manual command is the default update path. True auto-update for a
third-party marketplace like this one needs the marketplace pre-approved in
**managed settings** (Team and Enterprise plans):

```json
{
  "enabledPlugins": {
    "hp-agentic-workflows@humanity-plus": true,
    "hp-code-publish@humanity-plus": true,
    "hp-review-toolkit@humanity-plus": true
  },
  "extraKnownMarketplaces": {
    "humanity-plus": {
      "autoUpdate": true,
      "source": { "source": "github", "repo": "Humanity-Plus/commons" }
    }
  }
}
```

With that in place, **CLI** sessions pick up new releases on their own shortly
after they start. Field-verified caveat: the **desktop app doesn't run the
background marketplace refresh** even with `autoUpdate` configured — there,
run the update command yourself, or open a CLI session first and let it fetch
the release. On plans without managed settings, the manual command is the only
update path.

> **Installing review skills with the CLI? Use `-g` (global).** Review skills
> installed into a project you then review other people's PRs in can be swapped
> out by a malicious PR checkout, the
> [security model](skills/code-reviews/skills/review-pr/README.md#security--the-diff-is-untrusted-input)
> explains why. The plugin lane is always global, so it's safe by default.

## Skills

### The Review Toolkit

An AI code-review loop for pull requests and branches. Point it at a PR, a branch,
or your current work, and it reviews the change from several independent angles at
once, hunting bugs, missing tests, risky new dependencies, deploy hazards, and
violations of your repo's own written conventions, and checking that the diff
actually does what the PR description claims. Every finding is then re-examined by
a skeptic pass so false positives are killed before you see them, severities are
weighed against the whole review, and the result lands as a self-contained HTML
report with evidence, suggested fixes, and clickable `file:line` links. Companion
skills close the loop: fix the verified findings on your own branch, review and fix
in one pass before opening a PR, publish the review to GitHub as inline comments,
or file the leftover nitpicks as tracked issues so they get fixed later instead of
dying with the report.

**[Read the full guide](https://www.humanityplus.solutions/commons/plugins/review-toolkit)**:
setup, how a review runs, and
a reference for every skill.

| Skill | What it does |
|---|---|
| [review-pr](skills/code-reviews/skills/review-pr/SKILL.md) | The reviewer: full multi-angle review ending in an HTML report. Report-only, never edits code. |
| [resolve-review](skills/code-reviews/skills/resolve-review/SKILL.md) | The fixer: applies scoped fixes for a review's findings on your own branch, validates each one, and reports what changed. |
| [review-fix](skills/code-reviews/skills/review-fix/SKILL.md) | Review + fix in one pass, results in chat, no HTML. The fast loop before opening a PR, and the thing to point agents at. |
| [publish-review](skills/code-reviews/skills/publish-review/SKILL.md) | Posts a finished review to the GitHub PR as one real review with inline comments. Always dry-runs and confirms first. |
| [review-issues](skills/code-reviews/skills/review-issues/SKILL.md) | Files a review's non-blocking nitpicks as grouped, deduplicated GitHub issues for a scheduled fixer to drain. |
| [map-primitives](skills/code-reviews/skills/map-primitives/SKILL.md) | Maps your system's building blocks into `docs/primitives.md` + `primitives.yaml`, the config the review uses to spot when a change re-invents an existing shape. |
| [create-verify-skill](skills/code-reviews/skills/create-verify-skill/SKILL.md) | Generates a repo-local `verify-<app>` skill that drives the real app the way a user does, plus a feature map with source paths and seeded personas; the review, the fixer, and loops built on them then drive the features a change touched. Refresh mode keeps the map honest. |
| [fix-the-class](skills/code-reviews/skills/fix-the-class/SKILL.md) | Makes a repeated agent mistake impossible at the highest level that works — architecture, types, a check whose error names the fix, a test, prose last — proven red on a past instance, with a table in AGENTS.md of each rule and what enforces it. `resolve-review` runs it for the findings a review marked as a class. |
| [harden-rules](skills/code-reviews/skills/harden-rules/SKILL.md) | Replaces a repo's rule prose with executable guards and proves nothing was lost. Every claim in the old text gets a ledger row and one destination; each rule that moved is proven on a planted violation (a guard must fail on it, the conventions lens must catch a prose rule twice); a script decides when the old prose may be deleted. A loop over `fix-the-class`. |

**Make it yours.** The toolkit works out of the box, but its real configuration is
four repo-owned artifacts: a `REVIEW.md` with the facts a diff can't tell a reviewer,
written rules the review cites one by one (a rule table in `AGENTS.md`, or
convention docs), a `primitives.yaml` map
of your system's building blocks, and a `verify-<app>` skill that knows how to run
your app and prove its features. All four can be drafted by an agent, then
**review and curate them yourself**; they're trusted context, and a wrong line
suppresses real findings. The
[guide's configuration section](https://www.humanityplus.solutions/commons/plugins/review-toolkit#configure)
walks through each file.

Requires [bun](https://bun.sh) to render the HTML report, and the
[GitHub CLI](https://cli.github.com) for PR mode and publishing (local-branch
review works without it). The toolkit also ships a
[Claude Code hook](skills/code-reviews/hooks/README.md) that blocks `gh pr create`
until a fresh review has run against the code being PR'd.

### Code publish

Four skills for the moment work leaves your machine and lands on GitHub. They
share one philosophy: **disclose who wrote it, and make what was written easy to
read** — the opposite of skills that try to make agent output pass as human.
Also installable as the `hp-code-publish` plugin
([bundle README](skills/code-publish/README.md)).

**[write-clearly](skills/code-publish/skills/write-clearly/SKILL.md)**
Clarity rules for prose deliverables — PR bodies, issue text, docs, reports.
Cuts filler and hedging, names sources, prefers mechanism or number over vibes.

**[create-pr](skills/code-publish/skills/create-pr/SKILL.md)**
Opens or updates a pull request with an outcome-led title in the repo's own
convention and a problem-first description a reviewer can understand without
reconstructing the motivation from the diff.

**[screenshots](skills/code-publish/skills/screenshots/SKILL.md)**
Takes screenshots of a visible change, checks them for private data, and uploads
them to the PR or issue with `gh`, so nobody drags files into a browser.

**[github-comment-attribution](skills/code-publish/skills/github-comment-attribution/SKILL.md)**
Prepends a one-line attribution header to agent-authored GitHub comments, issues,
and replies so humans and agents can tell them apart from the account owner's own
words.

### Agentic workflows

Skills for working with coding agents across threads, when the work outlives
your memory of it. Also installable as the `hp-agentic-workflows` plugin
([bundle README](skills/agentic-workflows/README.md)).

**[catch-up](skills/agentic-workflows/skills/catch-up/SKILL.md)**
Say "catch me up" in a thread you no longer remember. It rebuilds the goal, the
decisions that still matter, and who is waiting on whom; re-checks what the
thread claimed against live git and GitHub state; closes out finished work and
settles the thread; and ends with one next step.

### Design systems

**[naming-tokens](skills/design-systems/skills/naming-tokens/SKILL.md)**
Names and structures design tokens across primitive, semantic, and component layers
so names stay clear, stable, and maintainable as the system grows.

## Releasing (maintainers)

Versioning is unified through
[changesets](https://github.com/changesets/changesets): the `version` in
`package.json` is the repo's release version, and
`scripts/sync-plugin-version.mjs` stamps it into every plugin manifest so the
two can't drift (CI checks this on every PR).

- A PR that changes a skill or plugin includes a changeset (`bunx changeset`)
  with human-readable release notes. CI fails a PR that changes skill content
  without one; use `bunx changeset --empty` for a change that shouldn't appear
  in release notes.
- On every push to `main`, the release workflow maintains a
  "chore: version plugins" PR that accumulates pending changesets.
- Merging that PR is the release: the version bumps everywhere, `CHANGELOG.md`
  updates, and a GitHub Release is tagged. Plugin users receive changes at that
  moment; skills CLI users track `main` and get each change as it merges. A
  renamed or removed plugin is the exception: the marketplace reads its list
  from `main`, so that change reaches plugin users on merge. Merge the version
  PR right after it, so its release notes arrive with it.

## License

[MIT](LICENSE)

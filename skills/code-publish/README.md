# Code publish

Four skills for the moment work leaves your machine and lands on GitHub —
where it stops being code and starts being communication:

| Skill | What it does |
|---|---|
| [write-clearly](skills/write-clearly/SKILL.md) | Clarity rules for prose deliverables — PR bodies, issue text, docs, reports. Cuts filler and hedging, names sources, prefers mechanism or number over vibes. Explicitly **not** authorship camouflage. |
| [create-pr](skills/create-pr/SKILL.md) | Opens or updates a pull request with an outcome-led title in the repo's own convention and a problem-first description a reviewer can follow without reconstructing the motivation from the diff. |
| [screenshots](skills/screenshots/SKILL.md) | Takes screenshots of a visible change, checks them for private data, and uploads them to the PR or issue with `gh`, so nobody drags files into a browser. |
| [github-comment-attribution](skills/github-comment-attribution/SKILL.md) | Prepends a one-line attribution header to agent-authored GitHub comments, issues, and replies, so humans and agents can tell them apart from the account owner's own words. |

They share one philosophy: **disclose who wrote it, and make what was written
easy to read.** Attribution and clarity are complements — the opposite of
skills that try to make agent output pass as human.

Built for Claude Code: `create-pr`, `screenshots` and `github-comment-attribution`
run `git` and `gh` in your local checkout. `write-clearly` works anywhere.

## Install

As a Claude Code plugin (managed bundle, skills namespaced as
`/hp-code-publish:create-pr` etc.):

```bash
claude plugin marketplace add Humanity-Plus/commons
claude plugin install hp-code-publish@humanity-plus
```

Or as editable files via the skills CLI (any agent):

```bash
npx skills add Humanity-Plus/commons --skill write-clearly --skill create-pr --skill screenshots --skill github-comment-attribution
```

Pick one lane — installing both gives you every skill twice.

## Setup

The skills read your repo as they work, so setup is short: sign in with
`gh auth login`, write what a PR must satisfy into `AGENTS.md`, `CLAUDE.md`, or
`CONTRIBUTING.md`, and make attribution a rule in your agent instructions. The
[setup guide](https://www.humanityplus.solutions/commons/plugins#publish-setup) has the details.

## What it runs and sends

- **On your machine:** `git` and `gh` to read the branch, its diff, and the repo's
  PR history; `bun` only for the optional system-recap block, which `create-pr`
  adds when the review toolkit and a primitives map are present, and for
  `screenshots`, which runs your app and opens it in a Chromium that Playwright
  drives. Bun fetches Playwright from npm the first time, and Playwright downloads
  Chromium from its own server if it's missing.
- **To GitHub, through your `gh` login, only when you ask:** pull requests,
  comments, issues, and replies. `create-pr` updates an existing PR on the same
  branch instead of opening a duplicate, and rewrites an existing PR's title and
  body only after showing you the change and getting your confirmation.
- **Screenshots of a visible change** go to GitHub too, with the PR, issue or comment
  they belong to, after a check for secrets and real people's data. In a private
  repository only people with access can open them; in a public one anyone can. If
  `gh` can't upload them and your repo's instructions name an image host, they go
  there instead.
- **Nowhere else.** No telemetry and no other servers. GitHub access goes through
  your existing `gh` login, and the plugin never reads a token or key.

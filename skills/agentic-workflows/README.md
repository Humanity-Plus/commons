# Agentic workflows

Skills for working with coding agents across threads, when the work outlives
your memory of it.

| Skill | What it does |
|---|---|
| [catch-up](skills/catch-up/SKILL.md) | Run it in a thread you no longer remember. It rebuilds the goal, the decisions that still matter, and who is waiting on whom from the transcript; re-checks every claim the thread made against live git and GitHub state; closes out finished work (stops leftover processes, closes superseded PRs, removes the worktree, settles the thread); and reports back: a short receipt when it settled the thread, otherwise a report that opens with one sentence you can read in about 15 seconds, the verdict and the next step. |

Built for coding agents that run `git` and `gh` in your local checkout. The
skill names no host's tools: where your host can read a thread's full history,
list a thread's PRs, or settle a thread, it uses that; where it can't, it falls
back to `git` and `gh`.

## Install

As a Claude Code plugin (managed bundle, skills namespaced as
`/hp-agentic-workflows:catch-up`):

```bash
claude plugin marketplace add Humanity-Plus/commons
claude plugin install hp-agentic-workflows@humanity-plus
```

Or as editable files via the skills CLI (any agent):

```bash
npx skills add Humanity-Plus/commons --skill catch-up
```

Pick one lane — installing both gives you every skill twice.

## Setup

None beyond `gh auth login`. Say "catch me up" in a thread you've come back to.

## What it runs and sends

- **On your machine:** `git` to fetch and read the thread's branch and
  worktree, `ps` to check the processes the thread started, and `gh` to read
  the thread's pull requests and issues.
- **Changes it makes without asking**, and only to what the thread itself
  started and you own: it stops the thread's leftover processes (by their
  recorded PID) and the PR watches and tasks your agent host keeps for it,
  unless you asked to keep them running; when the work is done, it closes
  your own PRs and issues that other work made redundant, removes the
  worktrees the thread made (its own and its helpers') if they hold nothing
  uncommitted, unpushed, or gitignored beyond dependency and build output,
  deletes the merged local branches, and settles the thread. It never
  switches a checkout another session shares. It never merges, rebases, pushes, discards
  uncommitted work, or touches anything someone else owns.
- **To GitHub, through your `gh` login:** the close of a superseded PR or issue,
  with a one-line comment saying what replaced it. Nothing else is posted.
- **Nowhere else.** No telemetry and no other servers, and no token or key is
  ever read: GitHub access goes through your existing `gh` login.

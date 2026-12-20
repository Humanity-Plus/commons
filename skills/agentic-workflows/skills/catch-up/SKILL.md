---
name: catch-up
description: >
  Use when the user comes back to an agent thread whose context they've lost
  and asks to catch up: "catch me up", "where were we", "what was this
  about", "remind me what we're doing here". Rebuilds the thread's goal, the
  decisions that shape what's left, and who is waiting on whom; checks every
  claim the thread made against live state; does the follow-ups that need no
  judgment, such as closing out finished work and settling the thread; opens
  its report with the verdict and one next step.
---

# Catch up

The user is opening a thread they haven't touched in a while and no longer
remembers why it exists. Give the context back in a report whose first
sentence they can read in about 15 seconds, so they can decide what to do
without scrolling the transcript. Clear away what needs no decision first,
so the report is only about what does.

## 1. Rebuild the story from the transcript

The transcript is the primary source. Read it for:

- **The original ask.** The user's first message, in their words, plus any
  later turn of theirs that changed it; that later turn wins. Only turns the
  user wrote count. A message the agent wrote in the user's name, such as a
  handoff's continuation prompt, is the agent restating the plan, and it can
  drop steps. You can tell one by its shape: it summarises earlier work and
  lists what to do next, often naming the thread it came from. The user's
  ask is then earlier in this thread or in that one: read its history if
  the host can, otherwise say the original ask is unavailable. When the agent narrowed or
  skipped part of the ask on its own, the ask still stands, and the report
  names what was left out.
- **Decisions that shape what's left.** Choices the user made or approved,
  and approaches that were tried and dropped, with the reason for each. Skip
  decisions that no longer affect anything.
- **The last exchange.** Who spoke last, and what they were waiting for. A
  thread usually stalls on one of four things: a question the agent asked
  that the user never answered, a result the user never checked, a blocker
  outside the thread (CI, a review, another PR), or work that finished and
  was never closed out.
- **What the thread started.** Branches, worktrees (its own and any it
  made for helpers), PRs, issues, background processes, and anything the host keeps running for it (PR
  watches, scheduled or background tasks), with the handle for each: PR
  number, branch name, PID. Files it wrote outside the repo, with their
  path; flag any that is the only record of the work.
- **What it changed that it doesn't own.** Commits on, or resets of,
  another session's branch; files changed in a shared checkout. Step 2
  checks whether anything was lost.

Read the conversation first. Then scan the commands the thread ran, without
their output, for anything that started a process or touched a branch or
checkout the thread doesn't own; the closing summary often leaves those
out. Open tool output only to answer a specific question, such as whether a
step the ask named actually ran. If the early turns were compacted
into a summary, the summary is all you have of them. Say so rather than
filling the gap by inference. If the host can read a thread's full history,
read it there instead.

## 2. Check every claim against live state

Whatever the thread says about the outside world was true when it was
written. "CI is green", "the PR is open", "main doesn't have this yet": check
each one again before repeating it.

- **The branch.** Run `git fetch`, then look at commits ahead of and behind
  the default branch, uncommitted or unpushed changes, and whether the
  worktree still exists.
- **The thread's PRs and issues.** Open, merged, or closed; CI state;
  unresolved review comments. Use the host's list of the thread's linked PRs
  if it has one, otherwise find them by branch
  (`gh pr list --head <branch> --state all`).
- **Whether the problem still exists.** The default branch may have fixed it
  in another thread or made it moot. Check recent commits and merged PRs that
  touch the same files or issue. When the ask covered many items, check the
  ones the thread left alone, a sample if there are many, and say how many
  you checked.
- **Processes, watches, and tasks the thread started.** Check each process
  by its recorded PID and command line, never by port or process name, and
  each watch or task through the host.
- **Work it changed that it doesn't own.** For a reset or rewrite of another
  session's branch, find the commits of that session's it dropped: compare
  the branch's tip before the thread touched it (from the transcript or
  `git reflog show <branch>`) with where the thread left it, and ignore the
  thread's own commits. A dropped commit is lost only when no branch holds
  it (`git branch -a --contains <commit>` prints nothing) and its change
  isn't on the default branch either: a squash merge lands the same change
  as a different commit. For a file it changed in a shared checkout,
  check whether the change it overwrote survives anywhere.

Then call it: the work is **done** when the latest ask landed in full,
nothing from step 1 still waits on the user, such as a question they never
answered, and the thread lost no one else's work. In full means every PR
it needed merged (or the default branch no longer has the problem), every
step it named actually ran (a review, a deploy), and any part the thread
didn't do was dropped by the user or is tracked in an issue or task the
report links. An item you didn't check is not done. The thread's closing
summary is a claim like any other: check it against the work. Otherwise it
is **open**. Call it done only on clear evidence. A borderline
case stays open, and the report names the doubt.

## 3. Do the follow-ups that need no judgment

A follow-up is obvious when it decides nothing about the code or the
product, belongs to this thread, and is the user's own to do. Do those now;
everything else becomes the next step.

Always:

- **Stop processes, watches, and tasks the thread started and left
  running.** A dev server, a PR watch, or a scheduled task from a stale
  thread is orphaned; the next step can start a fresh one. Stop each
  process by its PID, and only when its command line is still the one the
  thread recorded; stop each watch or task through the host. One the user
  asked to keep running stays up, and so does one the host can't stop:
  report its handle instead (PID and port for a process).

When the work is done, also:

- **Close what it superseded.** An open PR or issue from this thread whose
  author is the signed-in user (`gh api user --jq .login`), made redundant by
  a PR or commit that merged elsewhere: close it with a one-line reason that
  links that PR or commit. If the user's setup marks agent-written GitHub
  comments (for example the `github-comment-attribution` skill), mark this
  one too.
- **Remove the worktrees and branches.** Each worktree the thread made, its
  own and any for helpers, once it holds nothing to lose:
  - Nothing uncommitted, and nothing ignored beyond dependency and build
    output such as `node_modules/` or a build cache. Check with
    `git status --porcelain --ignored` inside it: plain `git status` hides
    ignored files like `.env` or a local database, and
    `git worktree remove` deletes them without asking.
  - Nothing unpushed. A commit counts as pushed when a remote branch has it
    or it is the merged PR's head (`gh pr view <n> --json state,headRefOid`).
    After a squash merge the remote branch is often deleted, so that second
    case is the common one.

  Before removing anything, read the branch from the worktree itself:
  `git -C <path> symbolic-ref -q --short HEAD`. If that prints nothing, the
  worktree is detached; use the branch the transcript shows the thread
  working on, not the host's record of the thread, which can be stale.
  If there is none, or `git show-ref --verify -q refs/heads/<branch>` fails,
  there is no branch to delete: leave out the `git branch` step, which would
  fail after the worktree is removed and hold up settling. Then run both
  steps as one command from the main checkout, and make it the last shell
  command of the run, since the session may be standing in the worktree it
  removes:
  `cd <main checkout> && git worktree remove <path> && git branch -d <branch>`.
  Use `-D` in place of `-d` only when the local tip is the merged PR's
  `headRefOid`: `-d` refuses a squash-merged branch once its remote branch
  is gone. When the thread worked on a branch in a checkout it shares
  instead, delete only the branch, by the same rule, and only once that
  checkout is on another branch: switching a shared checkout is the user's
  call. Anything that fails a check stays in place, and the report says
  what's in it.
- **Settle the thread, last.** If the host can mark a thread done (settle,
  archive, resolve), do it as the final action, and only after every
  follow-up above succeeded. A settled thread tells the user the work is
  finished, so it must never be settled with anything left behind: a
  worktree, branch, process, watch, or task left in place keeps it open.

Never, as a follow-up: merge, rebase, push, force anything (beyond the
`git branch -D` case above), discard uncommitted work, or close, comment on,
or clean up anything someone else owns. Those are next steps for the user to
approve.

## 4. Report

When the thread was settled, a short receipt is the whole report: what the
work was, where it landed (link), what the follow-ups cleaned up, and the
issue or task that tracks any part left undone.

Otherwise open with one sentence that gives the verdict and the next step:
one concrete action, or one decision with your recommendation first. That
sentence is the 15-second read. Below it, in plain English with no commit
logs and no play-by-play, and under about 120 words:

- **What this is:** one or two sentences on the problem and why it mattered.
- **Decided so far:** up to three decisions that constrain what's left, each
  with its reason. Leave the line out if there are none.
- **Where it stands:** the branch and PR link, what's built, live CI and
  review state, uncommitted work, processes, watches, and tasks still
  running (PID and port for a process), and how far the default branch has
  moved. Name the path of any file outside the repo that is the only record
  of what's left, and any work of another session's that the thread lost.
- **Cleaned up:** the follow-ups done in step 3. Leave the line out if there
  were none.
- **Waiting on:** you (quote the unanswered question, or name the decision
  nobody asked you for, such as scope the thread left undone), me, or
  something outside the thread.

Then stop and wait for the user.

---
name: catch-up
description: >
  Use when the user comes back to an agent thread whose context they've lost
  and asks to catch up: "catch me up", "where were we", "what was this
  about", "remind me what we're doing here". Rebuilds the thread's goal, the
  decisions that shape what's left, and who is waiting on whom; checks every
  claim the thread made against live state; does the follow-ups that need no
  judgment, such as closing out finished work and settling the thread; ends
  with one next step.
---

# Catch up

The user is opening a thread they haven't touched in a while and no longer
remembers why it exists. Give the context back in a report they can read in
about 15 seconds, so they can decide what to do without scrolling the
transcript. Clear away what needs no decision first, so the report is only
about what does.

## 1. Rebuild the story from the transcript

The transcript is the primary source. Read it for:

- **The original ask.** The user's first message, in their words, plus any
  later turn that changed it. When the work drifted from the ask, the later
  turn wins, and the report says it drifted.
- **Decisions that shape what's left.** Choices the user made or approved,
  and approaches that were tried and dropped, with the reason for each. Skip
  decisions that no longer affect anything.
- **The last exchange.** Who spoke last, and what they were waiting for. A
  thread usually stalls on one of four things: a question the agent asked
  that the user never answered, a result the user never checked, a blocker
  outside the thread (CI, a review, another PR), or work that finished and
  was never closed out.
- **What the thread started.** Branches, worktrees, PRs, issues, and
  background processes, with the handle for each: PR number, branch name,
  PID.

If the early turns were compacted into a summary, the summary is all you
have of them. Say so rather than filling the gap by inference. If the host
can read a thread's full history, read it there instead.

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
  touch the same files or issue.
- **Processes the thread started.** Check each one by its recorded PID and
  command line, never by port or process name.

Then call it: the work is **done** when its PR merged or the default branch
no longer has the problem, and **open** otherwise. Call it done only on
clear evidence. A borderline case stays open, and the report names the
doubt.

## 3. Do the follow-ups that need no judgment

A follow-up is obvious when it decides nothing about the code or the
product, belongs to this thread, and is the user's own to do. Do those now;
everything else becomes the next step.

Always:

- **Stop processes the thread started and left running.** A dev server or
  watcher from a stale thread is orphaned; the next step can start a fresh
  one. Stop each by its PID, after checking its command line still matches.

When the work is done, also:

- **Close what it superseded.** An open PR or issue from this thread that
  the user authored, made redundant by work that landed elsewhere: close it
  with a one-line reason that links what replaced it. If the user's setup
  marks agent-written GitHub comments (for example the
  `github-comment-attribution` skill), mark this one too.
- **Remove the worktree and branch.** If the thread worked in its own
  worktree and it holds no uncommitted or unpushed work, remove it with
  `git worktree remove` and delete the merged local branch with
  `git branch -d`. Leave a dirty worktree in place and report what's in it.
- **Settle the thread, last.** If the host can mark a thread done (settle,
  archive, resolve), do it as the final action, and only after every
  follow-up above succeeded. A settled thread tells the user the work is
  finished, so it must never be settled with anything left behind.

Never, as a follow-up: merge, rebase, push, force anything, discard
uncommitted work, or close, comment on, or clean up anything someone else
owns. Those are next steps for the user to approve.

## 4. Report

When the thread was settled, a short receipt is the whole report: what the
work was, where it landed (link), and what the follow-ups cleaned up.

Otherwise write plain English, with no commit logs and no play-by-play:

- **What this is:** one or two sentences on the problem and why it mattered.
- **Decided so far:** up to three decisions that constrain what's left, each
  with its reason. Leave the line out if there are none.
- **Where it stands:** the branch and PR link, what's built, live CI and
  review state, uncommitted work, and how far the default branch has moved.
- **Cleaned up:** the follow-ups done in step 3. Leave the line out if there
  were none.
- **Waiting on:** you (quote the unanswered question), me, or something
  outside the thread.
- **Next step:** one concrete action, or one decision with your
  recommendation first.

Then stop and wait for the user.

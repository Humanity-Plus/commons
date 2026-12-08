---
"humanity-plus-commons": patch
---

`review-pr`'s `publish.ts` now posts reviews on pull requests whose diff passes 20,000 lines. GitHub refuses to serve a diff that large, and the script used to stop before posting anything, even with `--body-only`. It now finds the commentable lines in the PR's files listing, which works at any size: a file GitHub sends no patch for simply gets no inline comments, and its findings go in the review body. `--body-only` no longer fetches a diff or files listing. Phase 0 of the skill now takes the review diff from git alone instead of running `gh pr diff`. The diff parser also follows each hunk's line counts, so an added line that reads like a file header (`+++ …`, `diff --git …`) no longer cuts the rest of that file's inline anchors.

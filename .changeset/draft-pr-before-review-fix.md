---
"humanity-plus-commons": patch
---

`create-pr` now defaults to opening pull requests as drafts (`--draft`) while review-fix or iteration is still ahead, opening a ready PR when `review-fix` has already resolved findings (such as during `ship-it`), when bots require a non-draft PR, or when the user asks for one. `review-fix` now notes (or runs `gh pr ready` when asked to push and ready) marking an owned draft PR ready for review once blocking and should-fix findings are resolved and local checks pass, so CI runs once on the clean head instead of on every intermediate review-fix push.

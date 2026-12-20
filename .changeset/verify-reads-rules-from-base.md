---
"humanity-plus-commons": patch
---

`review-pr`'s skeptic pass now looks a cited rule up on the base branch before the checkout (`git show <base>:<path>`), and each verify subagent is handed the base ref. A pull request that deletes or rewords a rule and breaks it in the same diff used to have the `conventions` finding refuted, because the verifier read the checkout and found no rule. A finding is now refuted for a missing rule only when the rule is in neither copy. When the rule is only on base, the finding's evidence says that the change removes or rewords it, and `resolve-review` checks where the rule went before it applies the fix: a rule the branch dropped with nothing in its place is handed back as a decision, not edited back in.

The setup guidance (`review-pr`'s README, `REVIEW.example.md`, `REVIEW.worked-example.md` and the toolkit README) now recommends one layout for a repo's rules: tests, lints and types for what a machine can check, a "Rules and what enforces them" table in `AGENTS.md` that says `prose only` where nothing enforces a rule, and `REVIEW.md` for what only a reviewer can judge. A `docs/conventions/` folder is still read and cited as before.

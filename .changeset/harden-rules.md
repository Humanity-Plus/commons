---
"humanity-plus-commons": minor
---

**`harden-rules` joins the Review Toolkit**: replace a repo's rule prose with executable guards, and prove nothing was lost on the way.

- Every claim in the old text (`AGENTS.md`, `CLAUDE.md`, `REVIEW.md`, `docs/conventions/**`, `.cursor/rules/**`) gets a row in a ledger with one destination: a `guard` written with `fix-the-class`, a `prose only` row in the rules table, `delete` with a reason, or `keep` for text that is not a rule or a rule no diff can show.
- Each rule that moved is proven with one planted violation in a scratch worktree. A guard passes when the repo's check command passes without the plant and fails on it; a rule that stays prose passes when the `conventions` lens reports the plant in both of two runs.
- A rule's emphasis travels with it. A hard rule the lens now grades below `medium` fails the gate unless the lowering is recorded with a reason.
- `check-ledger.ts` is the gate: it fails when a line of the old text is in no row, a row has no destination or holds more than one claim, a moved row has no passing proof, or a rule was lowered silently. Given the commit about to ship, it also fails when a line the ledger keeps is gone from the rule files or a line it moved or deleted is still there. The old prose is deleted only after it passes.
- Run it on evidence: when reviews have marked the same rule a class for resting on prose twice, or when more than ten rows of the rules table say `prose only`. `review-fix` points at it when a run shows classes that rest on prose, and `fix-the-class` gains an entry point for a rule from a ledger.

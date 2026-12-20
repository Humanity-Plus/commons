---
"humanity-plus-commons": patch
---

`review-pr`'s skeptic verifier (`verify.md`) now explicitly recognizes `REVIEW.md`, `AGENTS.md`/`CLAUDE.md`, `.cursor/rules/**`, any other doc the lens was handed, sibling precedent, and Fowler smell citations alongside `docs/conventions/**` when verifying `conventions` findings, and says what refutes each, so repos that replace `docs/conventions/` with executable guards plus a slim `REVIEW.md` do not have valid `conventions` findings refuted.

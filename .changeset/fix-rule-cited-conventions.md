---
"humanity-plus-commons": minor
---

`resolve-review` (and so `review-fix`) now fixes `conventions` findings that cite a written rule at any severity, not only at `medium` and above. Severity says how much a finding matters if it ships; it no longer decides whether a breach of your repo's own rules gets fixed on a branch you own. Before this, a repo whose `REVIEW.md` caps craft findings at `low` so they never block a merge had none of them fixed by default: they were all left for `review-issues`. The `low` and `nitpick` findings no written rule backs (readability, naming, divergence from a sibling file) are still left unless you ask. A threshold you name is exact: `/resolve-review medium` gives the old behavior.

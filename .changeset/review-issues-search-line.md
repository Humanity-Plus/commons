---
"humanity-plus-commons": patch
---

`review-issues` now gives every review-debt issue a **Search** line: the structural pattern that finds the defect class, run before filing. A fixer reruns it rather than trusting a locations list that is out of date by the time the issue is picked up. A recipe now cites each rule it relies on by `path:line`. A step that would turn an existing test red is filed as a question for the owner, not as an instruction.

---
"humanity-plus-commons": minor
---

`map-primitives` now finds the invariants nobody wrote down. For each primitive it mines candidates from the code (what every writer and reader agrees on without saying), says what holds each one (a type, a test, a runtime check, or nothing), and on a checkout you own tries to break the unguarded ones through the real entry points in a scratch worktree. A state it reaches is reported as a defect with the failing test; an invariant nothing enforces is written to `primitives.yaml` as `enforced_by: prose only`. Plain-string invariants in existing maps still work. In `review-pr`, the System change card now marks a touched invariant that nothing enforces as "upheld by reading only" instead of giving it the same tick as one a test holds.

---
"humanity-plus-commons": minor
---

`map-primitives` now finds the invariants nobody wrote down. For each primitive it mines candidates from the code (what every writer and reader agrees on without saying), says what holds each one (a type, a test, a runtime check, or nothing), and, on a repo and commit that are yours, tries to break the unguarded ones through the real entry points in a scratch worktree. A state it reaches is reported as a defect with the failing test. An invariant nothing enforces is listed under a new optional `unenforced` key in `primitives.yaml`; `invariants` stays a list of plain strings, so existing maps and any check a repo runs over its map keep working. In `review-pr`, the System change card and the PR recap now mark a touched invariant that nothing enforces as upheld by reading only, the primitives lens reads a newly added writer against every invariant, and a test-only change to a test the map lists as a guard no longer skips the lens.

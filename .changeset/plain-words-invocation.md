---
"humanity-plus-commons": patch
---

**`fix-the-class` and `harden-rules` run when you ask in plain words.** Both set `disable-model-invocation: true`, so Claude Code ran them only when a message held `/fix-the-class` or `/harden-rules`. A request in plain words did not reach them, and a skill that sends work to `fix-the-class` could not start it.

- The flag is gone from both. Each description now says when to run it: `harden-rules` only when you ask for it (it may suggest itself when reviews keep finding rules that rest on prose), and a `fix-the-class` hardening pass only when you ask for one.
- `resolve-review` and `harden-rules` no longer describe `fix-the-class` as slash-only.
- Codex does not act on the flag (observed on 0.169.0), so nothing changes there.

---
"humanity-plus-commons": patch
---

`naming-tokens` now lives at `skills/design-systems/skills/naming-tokens/`, the same layout as every other skill. If you installed it with the skills CLI, run `npx skills update` once: it finds the skill by name at its new path and records that path in your lock file. Until you do, restoring a project from an older `skills-lock.json` entry that pins no commit looks for the old folder and doesn't find it. CI now fails any skill file outside `skills/<bundle>/skills/<name>/SKILL.md`, the path both install lanes and the website check read.

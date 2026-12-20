import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isSkillFile, layoutError } from "./check-skills.mjs";

describe("skill layout", () => {
  it("accepts a skill at skills/<bundle>/skills/<name>/SKILL.md", () => {
    assert.equal(layoutError("skills/code-publish/skills/create-pr/SKILL.md"), null);
  });

  it("rejects the old design-systems shape, one folder short", () => {
    assert.match(layoutError("skills/design-systems/naming-tokens/SKILL.md"), /Move its folder there/);
  });

  it("rejects a skill in an agent folder or at the root", () => {
    assert.notEqual(layoutError(".claude/skills/probe/SKILL.md"), null);
    assert.notEqual(layoutError("SKILL.md"), null);
  });

  it("finds a lowercase skill.md and rejects its name", () => {
    const path = "skills/design-systems/skills/probe/skill.md";
    assert.equal(isSkillFile(path), true);
    assert.match(layoutError(path), /name the file SKILL\.md/);
  });

  it("ignores files that only end like a skill file", () => {
    assert.equal(isSkillFile("docs/writing-a-skill.md"), false);
  });
});

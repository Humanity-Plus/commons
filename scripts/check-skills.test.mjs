import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { descriptionLengthError, isSkillFile, layoutError, MAX_DESCRIPTION_LENGTH, skillFilesIn } from "./check-skills.mjs";

describe("description length", () => {
  const path = "skills/a/skills/probe/SKILL.md";

  it("accepts a description at the format's limit", () => {
    assert.equal(descriptionLengthError(path, "x".repeat(MAX_DESCRIPTION_LENGTH)), null);
  });

  it("rejects one character more, and says how long it is", () => {
    assert.match(descriptionLengthError(path, "x".repeat(MAX_DESCRIPTION_LENGTH + 1)), /is 1025 characters; the Agent Skills format allows 1024/);
  });
});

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

describe("which skill files are checked", () => {
  it("lists a skill before it is staged, and leaves out one git ignores", (t) => {
    const dir = mkdtempSync(join(tmpdir(), "check-skills-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const write = (path, text) => {
      mkdirSync(join(dir, path, ".."), { recursive: true });
      writeFileSync(join(dir, path), text);
    };
    execFileSync("git", ["init", "-q"], { cwd: dir });
    write(".gitignore", "scratch/\n");
    write("skills/a/skills/tracked/SKILL.md", "---\n---\n");
    execFileSync("git", ["add", "."], { cwd: dir });
    write("skills/a/new/SKILL.md", "---\n---\n");
    write("scratch/copy/SKILL.md", "---\n---\n");

    assert.deepEqual(skillFilesIn(dir).sort(), ["skills/a/new/SKILL.md", "skills/a/skills/tracked/SKILL.md"]);
  });
});

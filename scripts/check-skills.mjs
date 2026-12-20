#!/usr/bin/env bun
// Fails when a skill file sits outside skills/<bundle>/skills/<name>/SKILL.md,
// the one path both install lanes and the Website workflow read, or when its
// frontmatter isn't strict YAML with a string `name` and `description`. Every
// tracked skill.md is checked, in any letter case and anywhere in the repo,
// because the skills CLI finds those too: at the root and in agent folders
// such as .claude/skills/. Claude Code's plugin loader tolerates loose
// frontmatter, but the skills CLI parses it strictly and silently skips a
// skill that fails, so a bad header ships in the plugin while `npx skills add`
// never offers it. Runs under Bun for its built-in YAML parser.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repo } from "./plugins.mjs";

const skillFiles = execFileSync("git", ["ls-files"], { cwd: repo, encoding: "utf8" })
  .split("\n")
  .filter((path) => /(^|\/)skill\.md$/i.test(path));

const errors = [];

for (const path of skillFiles) {
  if (!/^skills\/[^/]+\/skills\/[^/]+\/SKILL\.md$/.test(path)) {
    errors.push(
      `${path} is not at skills/<bundle>/skills/<name>/SKILL.md. Move its folder there and name the file SKILL.md.`,
    );
  }
  const match = readFileSync(join(repo, path), "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) {
    errors.push(`${path} has no frontmatter block.`);
    continue;
  }
  let data;
  try {
    data = Bun.YAML.parse(match[1]);
  } catch (error) {
    errors.push(
      `${path} frontmatter isn't valid YAML (${error.message}). Use a folded block (description: >) for text that contains ": ".`,
    );
    continue;
  }
  for (const field of ["name", "description"]) {
    if (typeof data?.[field] !== "string" || data[field].trim() === "") {
      errors.push(`${path} frontmatter needs a non-empty string \`${field}\`.`);
    }
  }
}

if (errors.length > 0) {
  for (const error of errors) console.error(error);
  process.exit(1);
}
console.log(`${skillFiles.length} skills sit at skills/<bundle>/skills/<name>/ and their frontmatter parses.`);

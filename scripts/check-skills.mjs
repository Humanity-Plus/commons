#!/usr/bin/env bun
// Fails when a skill file sits outside skills/<bundle>/skills/<name>/SKILL.md,
// the one path both install lanes and the Website workflow read, or when its
// frontmatter isn't strict YAML with a string `name` and a `description` of at
// most 1,024 characters, the Agent Skills format's limit. Every skill.md git
// does not ignore is checked, staged or not, in any letter case
// and anywhere in the repo, because the skills CLI finds those too: at the
// root and in agent folders such as .claude/skills/. Claude Code's plugin loader tolerates loose
// frontmatter, but the skills CLI parses it strictly and silently skips a
// skill that fails, so a bad header ships in the plugin while `npx skills add`
// never offers it. Runs under Bun for its built-in YAML parser.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { repo } from "./plugins.mjs";

/** Whether a path is a skill file the skills CLI would pick up, in any letter case. */
export const isSkillFile = (path) => /(^|\/)skill\.md$/i.test(path);

/** The error for a skill file outside skills/<bundle>/skills/<name>/SKILL.md, or null. */
export function layoutError(path) {
  return /^skills\/[^/]+\/skills\/[^/]+\/SKILL\.md$/.test(path)
    ? null
    : `${path} is not at skills/<bundle>/skills/<name>/SKILL.md. Move its folder there and name the file SKILL.md.`;
}

/** From agentskills.io/specification: a client that enforces it cuts a longer description or refuses the skill. */
export const MAX_DESCRIPTION_LENGTH = 1024;

/** The error for a description over the Agent Skills format's limit, or null. */
export function descriptionLengthError(path, description) {
  return description.length <= MAX_DESCRIPTION_LENGTH
    ? null
    : `${path} description is ${description.length} characters; the Agent Skills format allows ${MAX_DESCRIPTION_LENGTH}. Shorten it, and move the detail into the skill's body.`;
}

/**
 * The skill files in a checkout: tracked ones, and new ones not yet staged
 * (a skill written a minute ago passed this check until `git add`, then
 * failed in CI). Ignored files are left out.
 */
export function skillFilesIn(cwd) {
  return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd, encoding: "utf8" })
    .split("\n")
    .filter(isSkillFile);
}

function main() {
  const skillFiles = skillFilesIn(repo);

  const errors = [];

  for (const path of skillFiles) {
    const misplaced = layoutError(path);
    if (misplaced) errors.push(misplaced);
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
    const tooLong = typeof data?.description === "string" ? descriptionLengthError(path, data.description) : null;
    if (tooLong) errors.push(tooLong);
  }

  if (errors.length > 0) {
    for (const error of errors) console.error(error);
    process.exit(1);
  }
  console.log(`${skillFiles.length} skills sit at skills/<bundle>/skills/<name>/ and their frontmatter parses.`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();

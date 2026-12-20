#!/usr/bin/env node
// Fails when a plugin name drifts: a marketplace entry whose name differs from
// its plugin.json, or a tracked doc that installs, enables, or invokes a plugin
// the marketplace doesn't list. Release history (CHANGELOG.md, .changeset/) is
// exempt, since it records names as they were. Also fails when a plugin.json
// names an icon that isn't a file inside the plugin whose bytes are the image
// type its extension names.

import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { installRef as installRefFor, namespacedSkill, readPlugins, repo } from "./plugins.mjs";

const ascii = (bytes, start, end) => bytes.subarray(start, end).toString("latin1");
// The image types Anthropic's plugin pre-submission checklist lets a plugin carry.
const IMAGE_TYPES = {
  ".png": (b) => ascii(b, 0, 8) === "\x89PNG\r\n\x1a\n",
  ".jpg": (b) => ascii(b, 0, 3) === "\xff\xd8\xff",
  ".jpeg": (b) => ascii(b, 0, 3) === "\xff\xd8\xff",
  ".gif": (b) => ascii(b, 0, 4) === "GIF8",
  ".webp": (b) => ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP",
  ".svg": (b) => /<svg[\s>]/.test(b.toString("utf8")),
};

const isInside = (root, path) => {
  const rel = relative(root, path);
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
};

/**
 * Why a plugin.json `icon` isn't an image file inside the plugin at
 * `pluginRoot`, of the type its extension names, or null. Containment is checked on real paths too, so neither
 * an absolute path nor a symlink can point the icon outside the plugin.
 */
export function iconError(pluginRoot, icon) {
  if (typeof icon !== "string") return "which isn't a path to an image file.";
  const outside = "which is outside the plugin's own folder. Keep it inside the plugin.";
  const iconPath = resolve(pluginRoot, icon);
  if (!isInside(pluginRoot, iconPath)) return outside;
  const stat = statSync(iconPath, { throwIfNoEntry: false });
  if (!stat) return "which doesn't exist.";
  if (!stat.isFile()) return "which isn't a file.";
  if (!isInside(realpathSync(pluginRoot), realpathSync(iconPath))) return outside;
  const isType = IMAGE_TYPES[extname(icon).toLowerCase()];
  if (!isType) return "which isn't a .png, .jpg, .gif, .webp or .svg file.";
  if (!isType(readFileSync(iconPath))) {
    return `whose bytes aren't a ${extname(icon).slice(1).toUpperCase()} image. Render the source in assets/ to it, don't copy it.`;
  }
  return null;
}

function main() {
  const { marketplace, plugins: entries } = readPlugins();
  const errors = [];
  const plugins = new Map();

  for (const { entry, manifest, skills } of entries) {
    if (manifest.name !== entry.name) {
      errors.push(
        `.claude-plugin/marketplace.json lists "${entry.name}", but ${entry.source}/.claude-plugin/plugin.json is named "${manifest.name}".`,
      );
    }
    plugins.set(entry.name, new Set(skills));

    if (manifest.icon !== undefined) {
      const problem = iconError(join(repo, entry.source), manifest.icon);
      if (problem) {
        errors.push(`${entry.source}/.claude-plugin/plugin.json names icon ${JSON.stringify(manifest.icon)}, ${problem}`);
      }
    }
  }

  const allSkills = new Set([...plugins.values()].flatMap((skills) => [...skills]));
  const installRef = installRefFor(marketplace.name);

  const docs = execFileSync("git", ["ls-files", "*.md", "*.html", "*.json"], {
    cwd: repo,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean)
    .filter((path) => !path.endsWith("CHANGELOG.md") && !path.startsWith(".changeset/"));

  for (const path of docs) {
    const lines = readFileSync(join(repo, path), "utf8").split("\n");
    lines.forEach((line, index) => {
      const where = `${path}:${index + 1}`;
      for (const [, name] of line.matchAll(installRef)) {
        if (!plugins.has(name)) {
          errors.push(`${where} refers to "${name}@${marketplace.name}", which the marketplace doesn't list.`);
        }
      }
      for (const [, name, skill] of line.matchAll(namespacedSkill)) {
        if (!allSkills.has(skill)) continue;
        if (!plugins.get(name)?.has(skill)) {
          errors.push(`${where} invokes "/${name}:${skill}", but no listed plugin named "${name}" ships "${skill}".`);
        }
      }
    });
  }

  if (errors.length > 0) {
    for (const error of errors) console.error(error);
    process.exit(1);
  }
  console.log(`Plugin names consistent and icons valid: ${[...plugins.keys()].join(", ")}.`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();

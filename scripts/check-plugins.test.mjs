import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { iconError } from "./check-plugins.mjs";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');

describe("plugin icon", () => {
  let dir;
  let plugin;

  before(() => {
    dir = mkdtempSync(join(tmpdir(), "check-plugins-"));
    plugin = join(dir, "plugin");
    mkdirSync(join(plugin, ".claude-plugin"), { recursive: true });
    writeFileSync(join(plugin, ".claude-plugin/icon.png"), PNG);
    writeFileSync(join(plugin, ".claude-plugin/icon.jpg"), JPEG);
    writeFileSync(join(plugin, ".claude-plugin/svg.png"), SVG);
    writeFileSync(join(plugin, ".claude-plugin/icon.svg"), SVG);
    writeFileSync(join(plugin, ".claude-plugin/icon.ico"), PNG);
    writeFileSync(join(dir, "outside.png"), PNG);
    symlinkSync("../../outside.png", join(plugin, ".claude-plugin/link.png"));
  });

  after(() => rmSync(dir, { recursive: true, force: true }));

  it("accepts an image whose bytes match its extension, whatever the root's trailing slash", () => {
    assert.equal(iconError(plugin, "./.claude-plugin/icon.png"), null);
    assert.equal(iconError(plugin, "./.claude-plugin/icon.jpg"), null);
    assert.equal(iconError(plugin, "./.claude-plugin/icon.svg"), null);
    assert.equal(iconError(`${plugin}/`, "./.claude-plugin/icon.png"), null);
  });

  it("rejects a missing file", () => {
    assert.match(iconError(plugin, "./.claude-plugin/gone.png"), /doesn't exist/);
  });

  it("rejects SVG bytes named .png", () => {
    assert.match(iconError(plugin, "./.claude-plugin/svg.png"), /bytes aren't a PNG image/);
  });

  it("rejects an extension the directory doesn't take", () => {
    assert.match(iconError(plugin, "./.claude-plugin/icon.ico"), /isn't a \.png, \.jpg/);
  });

  it("rejects a path, absolute path, or symlink that leaves the plugin", () => {
    assert.match(iconError(plugin, "../outside.png"), /outside the plugin/);
    assert.match(iconError(plugin, "/.claude-plugin/icon.png"), /outside the plugin/);
    assert.match(iconError(plugin, "./.claude-plugin/link.png"), /outside the plugin/);
  });

  it("reports a directory or a non-string icon instead of throwing", () => {
    assert.match(iconError(plugin, "./.claude-plugin"), /isn't a file/);
    assert.match(iconError(plugin, null), /isn't a path/);
  });
});

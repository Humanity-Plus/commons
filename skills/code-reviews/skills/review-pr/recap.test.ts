// System-recap block generator tests.
// Run: bun test  (from this directory)
import { test, expect } from "bun:test";
import { buildBlock, upsert } from "./recap.ts";

const report = {
  meta: { headSha: "abc1234def" },
  verdict: { decision: "comment" },
  systemChange: {
    mapPath: "docs/project/primitives.yaml",
    overall: "extends",
    mapUpdated: true,
    primitives: [
      {
        id: "prd",
        name: "PRD",
        area: "data",
        classification: "extends",
        files: ["convex/sharedPrds.ts"],
        invariantsTouched: ["Agents may set draft/in_review but never approve."],
        relatesTo: ["kano-category"],
      },
      {
        id: "kano-category",
        name: "Kano category",
        area: "data",
        classification: "composes",
        files: ["src/components/kano/kano-badge.tsx"],
      },
    ],
    added: [],
  },
};

test("buildBlock produces a marker-wrapped details block with mermaid and table", () => {
  const block = buildBlock(report);
  expect(block.startsWith("<!-- system-recap:start -->")).toBe(true);
  expect(block.endsWith("<!-- system-recap:end -->")).toBe(true);
  expect(block).toContain("```mermaid");
  expect(block).toContain('prd["PRD"]:::extends');
  expect(block).toContain("kano-category --- prd");
  expect(block.match(/ --- /g)?.length).toBe(1);
  expect(block).toContain("</summary>\n\n```mermaid");
  expect(block).toContain("| PRD | data | extends |");
  expect(block).toContain("never approve");
  expect(block).toContain("EXTENDS");
});

test("buildBlock neutralizes hostile names in mermaid and table cells", () => {
  const hostile = JSON.parse(JSON.stringify(report));
  hostile.systemChange.primitives[0].name = 'x"]; click evil "<script>';
  const block = buildBlock(hostile);
  expect(block).not.toContain("<script>");
  expect(block).not.toContain('"];');
});

test("long invariants clip on a word boundary with an ellipsis, not mid-word", () => {
  const original =
    "Agents may set draft or in review but never approve because approval requires every section ready or not applicable with at least one ready and the guard lives in isPrdApprovable which every writer must call";
  const long = JSON.parse(JSON.stringify(report));
  long.systemChange.primitives[0].invariantsTouched = [original];
  const block = buildBlock(long);
  const line = block.split("\n").find((l) => l.includes("Agents may set"))!;
  expect(line).toContain("…"); // clipped with ellipsis
  const prefix = line.slice(line.indexOf("Agents"), line.indexOf("…"));
  // The kept text must be a prefix of the original that ends exactly at a word
  // boundary — i.e. the next character in the original is a space (not mid-word).
  expect(original.startsWith(prefix)).toBe(true);
  expect(original[prefix.length]).toBe(" ");
  expect(prefix.endsWith(" ")).toBe(false); // no dangling space before the ellipsis
  expect(prefix.length).toBeLessThanOrEqual(160);
});

test("an invariant nothing enforces is marked, a broken one is never also marked upheld", () => {
  const r = JSON.parse(JSON.stringify(report));
  const prd = r.systemChange.primitives[0];
  prd.invariantsTouched = ["Enforced by a test.", "Held by convention."];
  prd.invariantsUnenforced = ["Held by convention.", "Listed only as unenforced.", "Broken here."];
  prd.invariantsViolated = ["Broken here."];
  const block = buildBlock(r as any);
  expect(block).toContain("> ⚠ **PRD**: Enforced by a test.\n");
  expect(block).toContain("**PRD**: Held by convention. _(nothing enforces it)_");
  expect(block).toContain("**PRD**: Listed only as unenforced. _(nothing enforces it)_");
  expect(block.match(/Broken here\./g)?.length).toBe(1);
  expect(block).not.toContain("Broken here. _(nothing enforces it)_");

  // Found by an adversary seat running the change: a violated invariant the
  // lens also listed as touched printed twice, and a string where a list
  // belongs printed one line per character.
  prd.invariantsTouched = ["Broken here.", "Enforced by a test."];
  expect(buildBlock(r as any).match(/Broken here\./g)?.length).toBe(1);
  prd.invariantsTouched = "Not a list.";
  expect(buildBlock(r as any)).not.toContain("**PRD**: N\n");
});

test("buildBlock with nothing touched emits a one-line recap, no diagram, no table", () => {
  const empty = { ...report, systemChange: { ...report.systemChange, overall: "composes", primitives: [], added: [] } };
  const block = buildBlock(empty);
  expect(block).not.toContain("```mermaid");
  expect(block).not.toContain("| Primitive |");
  expect(block).toContain("0 primitives touched");
  expect(block).toContain("classification only");
  expect(block.endsWith("<!-- system-recap:end -->")).toBe(true);
});

test("buildBlock with only unmapped additions keeps the diagram and the adds row", () => {
  const addsOnly = {
    ...report,
    systemChange: { ...report.systemChange, overall: "adds", primitives: [], added: [{ name: "Sounding", files: ["convex/soundings.ts"] }] },
  };
  const block = buildBlock(addsOnly);
  expect(block).toContain("```mermaid");
  expect(block).toContain('new_0["Sounding (new)"]:::adds');
  expect(block).toContain("| Sounding | — | **adds (unmapped)** | convex/soundings.ts |");
  expect(block).not.toContain("classification only");
});

test("buildBlock reflects mapped additions, duplication check, and derives ADDS overall when added is non-empty", () => {
  const mapped = {
    ...report,
    systemChange: {
      ...report.systemChange,
      overall: "composes",
      mapUpdated: true,
      summary: "Adds carrier rate lookup using existing shipping options.",
      duplicationCheck: { status: "clean", summary: "Reuses existing shipping tiers." },
      added: [{ name: "Rate lookup", mapped: true, files: ["convex/rates.ts"] }],
    },
  };
  const block = buildBlock(mapped);
  expect(block).toContain("<b>ADDS</b>");
  expect(block).toContain("Adds carrier rate lookup using existing shipping options.");
  expect(block).toContain("✓ **No duplicate primitives**: Reuses existing shipping tiers.");
  expect(block).toContain("| Rate lookup | — | **adds (mapped)** | convex/rates.ts |");
  expect(block).not.toContain("adds (unmapped)");
});

test("buildBlock throws without a systemChange section", () => {
  expect(() => buildBlock({ verdict: { decision: "comment" } })).toThrow("no systemChange");
});

test("buildBlock footer: attributed with full identity, plain stamp otherwise", () => {
  const attributed = buildBlock(
    { ...report, meta: { ...report.meta, model: "Claude Fable 5", harness: "Claude Code" } },
    "octo"
  );
  expect(attributed).toContain(
    "<sub>🤖 Written on behalf of @octo by Claude Fable 5 via Claude Code · review-pr · abc1234</sub>"
  );
  // login without meta identity (older findings files) falls back, no variant marker
  expect(buildBlock(report, "octo")).toContain("<sub>generated by review-pr · abc1234</sub>");
  expect(buildBlock(report)).toContain("<sub>generated by review-pr · abc1234</sub>");
});

test("upsert replaces an existing block in place and appends when absent", () => {
  const block = buildBlock(report);
  const body = `Intro text\n\n${block}\n\nOutro`;
  const nextBlock = buildBlock({ ...report, verdict: { decision: "approve" } });
  const replaced = upsert(body, nextBlock);
  expect(replaced).toContain("review: approve");
  expect(replaced).not.toContain("review: comment");
  expect(replaced.match(/system-recap:start/g)?.length).toBe(1);
  expect(replaced).toContain("Intro text");
  expect(replaced).toContain("Outro");

  const appended = upsert("Plain body", block);
  expect(appended.startsWith("Plain body")).toBe(true);
  expect(appended).toContain("system-recap:start");
});

// Tests for check-ledger.ts, the gate harden-rules runs before deleting rule prose.
// Run: bun test  (from this directory)
import { test, expect, afterEach } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkLedger } from "./check-ledger";

const AGENTS = [
  "# Agents", // 1
  "",
  "This repo builds the widget.", // 3
  "",
  "- Never import from `internal/`.", // 5
  "- Prefer small fixtures.", // 6
  "- The build uses bun.", // 7
  "",
  "## Rules and what enforces them", // 9
  "",
  "| Rule | Enforced by |", // 11
  "|---|---|",
  "| Status values are declared once | `bun test status.test.ts` |", // 13
  "| Name the persona in every feature file | prose only: judgment call |", // 14
].join("\n");

type Row = Record<string, unknown>;
const lens = (...severities: string[]) => severities.map((severity) => ({ reported: true, severity }));

/** A ledger that passes; `patch` replaces fields of one row, `drop` removes rows. */
function ledger(patch: Record<string, Row> = {}, drop: string[] = []) {
  const rows: Row[] = [
    { id: "overview", file: "AGENTS.md", lines: [1, 3], claim: "what the repo is", destination: "keep", reason: "not a rule" },
    {
      id: "import",
      file: "AGENTS.md",
      lines: [5, 5],
      claim: "Never import from internal/",
      emphasis: "hard",
      destination: "guard",
      home: "bun run lint",
      proof: { plant: "src/a.ts imports internal/db", command: "bun run lint", clean: 0, exit: 1 },
    },
    {
      id: "fixtures",
      file: "AGENTS.md",
      lines: [6, 6],
      claim: "Prefer small fixtures",
      emphasis: "soft",
      destination: "prose only",
      reason: "judgment call",
      proof: { plant: "a 400-line fixture for a one-field test", lens: lens("low", "nitpick") },
    },
    { id: "bun", file: "AGENTS.md", lines: [7, 7], claim: "The build uses bun", emphasis: "soft", destination: "delete", reason: "restates package.json" },
    { id: "table", file: "AGENTS.md", lines: [9, 12], claim: "the rules table's heading", destination: "keep", reason: "not a rule" },
    { id: "status", file: "AGENTS.md", lines: [13, 13], claim: "Status values are declared once", emphasis: "hard", destination: "guard", home: "bun test status.test.ts" },
    { id: "persona", file: "AGENTS.md", lines: [14, 14], claim: "Name the persona", emphasis: "hard", destination: "prose only", reason: "judgment call" },
  ];
  return {
    base: "0123abc",
    files: ["AGENTS.md"],
    rows: rows.filter((row) => !drop.includes(String(row.id))).map((row) => ({ ...row, ...patch[String(row.id)] })),
  };
}

const check = (input: unknown) => checkLedger(input, (file) => (file === "AGENTS.md" ? AGENTS : null));
const found = (input: unknown) => check(input).problems.map(({ kind, where }) => `${kind} ${where}`);

test("a ledger that places and proves everything passes, and rows already in the rules table need no proof", () => {
  const result = check(ledger());
  expect(result.problems).toEqual([]);
  expect(result.summary).toBe("7 rows over 1 files: 2 guard, 2 prose only, 1 delete, 2 keep; 2 changed home, 2 proven");
});

test("a claim with no destination fails", () => {
  expect(found(ledger({ bun: { destination: "" } }))).toEqual(["unplaced bun (AGENTS.md:7)"]);
  expect(found(ledger({ bun: { destination: "soft style list" } }))).toEqual(["unplaced bun (AGENTS.md:7)"]);
});

test("a line of the old text that no row covers fails: the claim that never reached the ledger", () => {
  const result = check(ledger({}, ["fixtures", "bun"]));
  expect(result.problems.map(({ kind, where }) => `${kind} ${where}`)).toEqual(["uncovered AGENTS.md:6-7"]);
  expect(result.problems[0]?.message).toContain("Prefer small fixtures");
  expect(found(ledger({}, ["persona"]))).toEqual(["uncovered AGENTS.md:14"]);
});

test("a row that spans two claims fails, whatever its destination, unless it is kept", () => {
  expect(found(ledger({ import: { lines: [5, 6] } }, ["fixtures"]))).toEqual(["unplaced import (AGENTS.md:5)"]);
  expect(found(ledger({ bun: { lines: [6, 7] } }, ["fixtures"]))).toEqual(["unplaced bun (AGENTS.md:6)"]);
  expect(found(ledger({ bun: { lines: [7, 9] } }))).toEqual(["unplaced bun (AGENTS.md:7)"]);
  expect(found(ledger({ status: { lines: [13, 14] } }, ["persona"]))).toEqual(["unplaced status (AGENTS.md:13)"]);
  expect(found(ledger({ bun: { lines: [6, 7], destination: "keep" } }, ["fixtures"]))).toEqual([]);
});

test("a destination without its reason, or a guard without its enforcer, fails", () => {
  expect(found(ledger({ bun: { reason: " " }, import: { home: undefined } }))).toEqual(["unplaced import (AGENTS.md:5)", "unplaced bun (AGENTS.md:7)"]);
});

test("a row whose home changed fails without a proof, and a proof says what was planted", () => {
  expect(found(ledger({ import: { proof: undefined } }))).toEqual(["unproven import (AGENTS.md:5)"]);
  expect(found(ledger({ fixtures: { proof: undefined } }))).toEqual(["unproven fixtures (AGENTS.md:6)"]);
  const unplanted = check(ledger({ import: { proof: { command: "bun run lint", clean: 0, exit: 1 } } }));
  expect(unplanted.problems.map(({ kind, message }) => `${kind}: ${message}`)).toEqual(["unproven: its proof does not say what was planted: record it in `proof.plant`"]);
});

test("a guard that passed on the plant, or was red before it, is not a proof", () => {
  const proof = { plant: "src/a.ts imports internal/db", command: "bun run lint", clean: 0, exit: 1 };
  const passed = check(ledger({ import: { proof: { ...proof, exit: 0 } } }));
  expect(passed.problems.map(({ kind }) => kind)).toEqual(["unproven"]);
  expect(passed.problems[0]?.message).toContain("`bun run lint` passed on the plant");

  const alreadyRed = check(ledger({ import: { proof: { ...proof, clean: 127, exit: 127 } } }));
  expect(alreadyRed.problems.map(({ kind }) => kind)).toEqual(["unproven"]);
  expect(alreadyRed.problems[0]?.message).toContain("was already failing without the plant");

  for (const incomplete of [{ command: "" }, { clean: undefined }, { exit: "1" }]) {
    const { problems } = check(ledger({ import: { proof: { ...proof, ...incomplete } } }));
    expect(problems.map(({ kind, message }) => `${kind}: ${message}`)).toEqual([
      "unproven: its proof needs the check `command` and its exit code without the plant (`clean`) and on it (`exit`)",
    ]);
  }
});

test("a prose-only rule needs the lens to report the plant in both of two runs", () => {
  const once = { plant: "a 400-line fixture", lens: lens("low") };
  const missed = { plant: "a 400-line fixture", lens: [{ reported: true, severity: "low" }, { reported: false }] };
  expect(found(ledger({ fixtures: { proof: once } }))).toEqual(["unproven fixtures (AGENTS.md:6)"]);
  expect(found(ledger({ fixtures: { proof: missed } }))).toEqual(["unproven fixtures (AGENTS.md:6)"]);
});

test("a rules-table row that changes what it rests on has moved and needs a proof", () => {
  expect(found(ledger({ persona: { destination: "guard", home: "bun test features.test.ts" } }))).toEqual(["unproven persona (AGENTS.md:14)"]);
  expect(found(ledger({ status: { destination: "prose only", reason: "the test was deleted" } }))).toEqual(["unproven status (AGENTS.md:13)"]);
});

test("a hard rule the lens now grades below medium fails unless the lowering is recorded", () => {
  const hard = { emphasis: "hard", proof: { plant: "a 400-line fixture", lens: lens("medium", "low") } };
  expect(found(ledger({ fixtures: hard }))).toEqual(["lowered fixtures (AGENTS.md:6)"]);
  expect(found(ledger({ fixtures: { ...hard, lowered: "the owner agreed it is a preference (PR 12)" } }))).toEqual([]);
  expect(found(ledger({ fixtures: { emphasis: "hard", proof: { plant: "a 400-line fixture", lens: lens("medium", "high") } } }))).toEqual([]);
});

test("a rule without its source emphasis fails, since a lowering could not be seen; deleted text needs none", () => {
  expect(found(ledger({ persona: { emphasis: undefined }, fixtures: { emphasis: "important" } }))).toEqual(["lowered fixtures (AGENTS.md:6)", "lowered persona (AGENTS.md:14)"]);
  expect(found(ledger({ bun: { emphasis: undefined } }))).toEqual([]);
});

test("rows that point outside their file, repeat an id, or name an uninventoried file are malformed", () => {
  expect(found(ledger({ bun: { lines: [7, 99] } }))).toContain("malformed bun (AGENTS.md:7)");
  expect(found(ledger({ bun: { id: "import" } }))).toContain("malformed import (AGENTS.md:7)");
  expect(found(ledger({ bun: { file: "docs/style.md" } }))).toContain("malformed bun (docs/style.md:7)");
  expect(found({ files: ["AGENTS.md"], rows: [] })).toEqual(["malformed ledger"]);
  expect(found({ base: "0123abc", files: [], rows: [] })).toEqual(["malformed ledger"]);
  expect(found({ ...ledger(), base: "--output=x" })).toEqual(["malformed ledger"]);
});

// A rules file written the way real ones are: a wrapped list item with
// sub-points, cells with markdown in them, a line stuck to the table, and a
// second table that is not the rules table.
const RULES = [
  "# Rules", // 1
  "",
  "- Never ship on a Friday,", // 3
  "  unless the release is:",
  "  - a security fix",
  "  - a revert", // 6
  "",
  "## Rules and what enforces them", // 8
  "",
  "| Rule | Enforced by |", // 10
  "|:---|---:|",
  "| Unions are spelled out | prose only: `a \\| b` is judged by eye |", // 12
  "| Name things plainly | **Prose only**: taste |", // 13
  "Never rename a public export.", // 14
  "",
  "## Commands", // 16
  "",
  "| Command | Does |", // 18
  "|---|---|",
  "| `bun test` | runs the tests |", // 20
].join("\n");

function rules(patch: Record<string, Row> = {}, files = ["RULES.md"]) {
  const proof = { plant: "a breach", command: "bun run lint", clean: 0, exit: 1 };
  const rows: Row[] = [
    { id: "title", lines: [1, 1], destination: "keep", reason: "not a rule" },
    { id: "friday", lines: [3, 6], emphasis: "hard", destination: "guard", home: "bun run lint", proof },
    { id: "heading", lines: [8, 11], destination: "keep", reason: "not a rule" },
    { id: "unions", lines: [12, 12], emphasis: "hard", destination: "prose only", reason: "judged by eye" },
    { id: "names", lines: [13, 13], emphasis: "soft", destination: "prose only", reason: "taste" },
    { id: "rename", lines: [14, 14], emphasis: "hard", destination: "guard", home: "bun run lint", proof },
    { id: "commands", lines: [16, 20], destination: "keep", reason: "not a rule" },
  ];
  const input = { base: "0123abc", files, rows: rows.map((row) => ({ file: "RULES.md", claim: row.id, ...row, ...patch[String(row.id)] })) };
  return checkLedger(input, () => RULES).problems.map(({ kind, where }) => `${kind} ${where}`);
}

test("only a body row of the rules table counts as a rule that has not moved", () => {
  expect(rules()).toEqual([]);
  const unmoved = { emphasis: "hard", destination: "guard", home: "bun run lint", proof: undefined };
  expect(rules({ heading: { ...unmoved, lines: [10, 10] } })).toContain("unproven heading (RULES.md:10)");
  expect(rules({ heading: { ...unmoved, lines: [11, 11] } })).toContain("unproven heading (RULES.md:11)");
  expect(rules({ commands: { ...unmoved, lines: [20, 20] } })).toContain("unproven commands (RULES.md:20)");
  expect(rules({ names: { lines: [13, 14] } })).toContain("unproven names (RULES.md:13)");
});

test("each inventoried file is covered by its own rows", () => {
  expect(rules({}, ["RULES.md", "docs/RULES.md"])).toEqual(["uncovered docs/RULES.md:1-20"]);
});

// The command line: the inventoried files are read from the ledger's base
// commit, because by the time the gate runs the conversion has moved their lines.
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function scratchRepo() {
  const dir = mkdtempSync(join(tmpdir(), "harden-rules-"));
  dirs.push(dir);
  const git = (...args: string[]) => Bun.spawnSync(["git", "-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd: dir });
  git("init", "-q");
  writeFileSync(join(dir, "AGENTS.md"), AGENTS);
  git("add", "AGENTS.md");
  git("commit", "-q", "-m", "rules");
  const base = git("rev-parse", "HEAD").stdout.toString().trim();
  const run = (input: unknown) => {
    writeFileSync(join(dir, "ledger.json"), typeof input === "string" ? input : JSON.stringify(input));
    return Bun.spawnSync(["bun", join(import.meta.dir, "check-ledger.ts"), "ledger.json"], { cwd: dir });
  };
  return { dir, base, run };
}

test("the command reads the files at the ledger's base, exits 0 on a clean ledger and 1 with each problem named", () => {
  const { dir, base, run } = scratchRepo();
  writeFileSync(join(dir, "AGENTS.md"), "# Agents\n\nrewritten since the inventory\n");

  const clean = run({ ...ledger(), base });
  expect(clean.stdout.toString()).toContain("rules ledger passes. 7 rows over 1 files");
  expect(clean.exitCode).toBe(0);

  const failing = run({ ...ledger({ import: { proof: undefined }, bun: { destination: "" } }), base });
  expect(failing.exitCode).toBe(1);
  const stderr = failing.stderr.toString();
  expect(stderr).toContain("import (AGENTS.md:5) its home changed and it has no proof");
  expect(stderr).toContain("bun (AGENTS.md:7) has no destination");
  expect(stderr).toContain("2 problems (0 uncovered, 1 unplaced, 1 unproven, 0 lowered, 0 malformed). The old prose stays.");
});

test("the command exits 2 when the ledger is not JSON, and 1 when a file is not in the base commit", () => {
  const { base, run } = scratchRepo();
  expect(run("{ not json").exitCode).toBe(2);
  const missing = run({ ...ledger(), base, files: ["AGENTS.md", "CLAUDE.md"] });
  expect(missing.exitCode).toBe(1);
  expect(missing.stderr.toString()).toContain(`CLAUDE.md cannot be read at base ${base}`);
});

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

/** AGENTS.md as the passing ledger ships it: lines 5 to 7 gone, two rows added to the table. */
const SHIPPED = [
  ...AGENTS.split("\n").filter((_, index) => ![5, 6, 7].includes(index + 1)),
  "| Never import from `internal/` | `bun run lint` |",
  "| Prefer small fixtures | prose only: judgment call |",
];
const shippedWith = (edit: (lines: string[]) => string[]) => (input: unknown) =>
  checkLedger(
    input,
    (file) => (file === "AGENTS.md" ? AGENTS : null),
    (file) => (file === "AGENTS.md" ? edit([...SHIPPED]).join("\n") : null),
  ).problems.map(({ kind, where }) => `${kind} ${where}`);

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
  expect(found({ ...ledger(), base: "--output=0123abc" })).toEqual(["malformed ledger"]);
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
  const cli = (...args: string[]) => Bun.spawnSync(["bun", join(import.meta.dir, "check-ledger.ts"), ...args], { cwd: dir });
  const run = (input: unknown, shipped?: string) => {
    writeFileSync(join(dir, "ledger.json"), typeof input === "string" ? input : JSON.stringify(input));
    return cli("ledger.json", ...(shipped === undefined ? [] : ["--shipped", shipped]));
  };
  return { dir, base, run, cli };
}

test("with the files about to ship, a kept line that is gone fails, and so does a moved or deleted line left behind", () => {
  expect(shippedWith((lines) => lines)(ledger())).toEqual([]);
  // the overview is `keep`: a rewrite that dropped it lost a rule's worth of text
  expect(shippedWith((lines) => lines.filter((line) => line !== "This repo builds the widget."))(ledger())).toEqual(["lost AGENTS.md:3"]);
  // an unmoved table row is as kept as a `keep` row
  expect(shippedWith((lines) => lines.filter((line) => !line.startsWith("| Status values")))(ledger())).toEqual(["lost AGENTS.md:13"]);
  // the guard landed and its old bullet was never removed; the deleted line likewise
  expect(shippedWith((lines) => [...lines, "- Never import from `internal/`.", "- The build uses bun."])(ledger())).toEqual([
    "leftover AGENTS.md:5",
    "leftover AGENTS.md:7",
  ]);
});

test("a line shared by a kept claim and a moved one must change, and a deleted repeat leaves the line it repeated", () => {
  // two claims on line 5: one stays where it is, one became a guard and its words are cut
  const shared = ledger({ import: { lines: [5, 5] } });
  shared.rows.push({ id: "aside", file: "AGENTS.md", lines: [5, 5], claim: "a second claim on the line", destination: "keep", reason: "binds no diff" });
  expect(shippedWith((lines) => lines)(shared)).toEqual([]);
  expect(shippedWith((lines) => [...lines, "- Never import from `internal/`, which changes without notice."])(shared)).toEqual([]);
  expect(shippedWith((lines) => [...lines, "- Never import from `internal/`."])(shared)).toEqual(["leftover AGENTS.md:5"]);
  // a `keep` row over the whole file switches nothing off
  const blanket = ledger();
  blanket.rows.push({ id: "all", file: "AGENTS.md", lines: [1, 14], claim: "the whole file", destination: "keep", reason: "not a rule" });
  expect(shippedWith(() => AGENTS.split("\n"))(blanket)).toEqual(["leftover AGENTS.md:5", "leftover AGENTS.md:6", "leftover AGENTS.md:7"]);

  // line 7 repeated at the end of the file: the repeat is deleted, the original kept
  const twice = `${AGENTS}\n- The build uses bun.`;
  const repeat = ledger({ bun: { destination: "keep", reason: "a command, not a rule" } });
  repeat.rows.push({ id: "bun-again", file: "AGENTS.md", lines: [15, 15], claim: "The build uses bun", destination: "delete", reason: "repeats bun" });
  const run = (shipped: string[]) =>
    checkLedger(repeat, () => twice, () => shipped.join("\n")).problems.map(({ kind, where }) => `${kind} ${where}`);
  expect(run([...SHIPPED, "- The build uses bun."])).toEqual([]);
  expect(run([...SHIPPED, "- The build uses bun.", "- The build uses bun."])).toEqual(["leftover AGENTS.md:15"]);
  expect(run(SHIPPED)).toEqual(["lost AGENTS.md:7"]);
});

test("lines are compared by their words: a re-padded table, a renumbered list and line endings lose nothing", () => {
  // what a Markdown formatter does to every row of a table when a longer row joins it
  const padded = (lines: string[]) => lines.map((line) => line.replace(/ \| /g, "      | ").replace("|---|---|", "| ------ | ------ |"));
  expect(shippedWith(padded)(ledger())).toEqual([]);
  expect(shippedWith((lines) => lines.map((line) => `${line}  \r`))(ledger())).toEqual([]);

  const list = ["1. Keep the changelog.", "2. Never push on a Friday.", "3. Tag the release."];
  const rows = [
    { id: "changelog", file: "RELEASE.md", lines: [1, 1], claim: "keep the changelog", destination: "keep", reason: "binds no diff" },
    { id: "friday", file: "RELEASE.md", lines: [2, 2], claim: "never push on a Friday", destination: "delete", reason: "restates the CI schedule" },
    { id: "tag", file: "RELEASE.md", lines: [3, 3], claim: "tag the release", destination: "keep", reason: "binds no diff" },
  ];
  const run = (base: string[], shipped: string[]) =>
    checkLedger({ base: "0123abc", files: ["RELEASE.md"], rows }, () => base.join("\n"), () => shipped.join("\n")).problems.map(({ kind, where }) => `${kind} ${where}`);
  expect(run(list, ["1. Keep the changelog.", "2. Tag the release."])).toEqual([]);
  expect(run(list.map((line) => `${line}\r`), ["1. Keep the changelog.", "   2. Tag the release."])).toEqual([]);
  // the words are what is held: a kept line that says something else is lost
  expect(run(list, ["1. Keep the changelog.", "2. Tag a release."])).toEqual(["lost RELEASE.md:3"]);
});

test("a kept line reworded along with a cut is lost, until the moved row covers it", () => {
  const base = ["# Agents", "", "Never import from `internal/`. That path changes without", "notice, so pin nothing to it."].join("\n");
  const shipped = ["# Agents", "", "`internal/` changes without notice, so pin nothing to it."].join("\n");
  const proof = { plant: "src/a.ts imports internal/db", command: "bun run lint", clean: 0, exit: 1 };
  const run = (lines: [number, number]) =>
    checkLedger(
      {
        base: "0123abc",
        files: ["AGENTS.md"],
        rows: [
          { id: "title", file: "AGENTS.md", lines: [1, 1], claim: "title", destination: "keep", reason: "not a rule" },
          { id: "import", file: "AGENTS.md", lines, claim: "Never import from internal/", emphasis: "hard", destination: "guard", home: "bun run lint", proof },
          { id: "why", file: "AGENTS.md", lines: [3, 4], claim: "why internal/ is unstable", destination: "keep", reason: "explains, binds no diff" },
        ],
      },
      () => base,
      () => shipped,
    ).problems;
  const [lost, ...rest] = run([3, 3]);
  expect(`${lost?.kind} ${lost?.where}`).toBe("lost AGENTS.md:4");
  expect(lost?.message).toContain("widen that claim's `lines` over it");
  expect(rest).toEqual([]);
  expect(run([3, 4])).toEqual([]);
});

test("repeated lines are counted, not just found, and each file is held to its own lines", () => {
  const row = (id: string, file: string, lines: [number, number], destination: string) => ({ id, file, lines, claim: id, emphasis: "soft", destination, reason: "a reason" });
  const DUP = ["- Use bun.", "- Use bun.", "- Never push on a Friday.", "- Never push on a Friday.", "- Never push on a Friday.", "- Tag by hand.", "- Tag by hand."];
  const counted = {
    base: "0123abc",
    files: ["DUP.md"],
    rows: [
      row("kept", "DUP.md", [1, 2], "keep"),
      row("friday", "DUP.md", [3, 3], "delete"),
      row("friday-again", "DUP.md", [4, 4], "delete"),
      row("friday-thrice", "DUP.md", [5, 5], "delete"),
      row("tag", "DUP.md", [6, 6], "delete"),
      row("tag-again", "DUP.md", [7, 7], "delete"),
    ],
  };
  const run = (...shipped: number[]) =>
    checkLedger(counted, () => DUP.join("\n"), () => shipped.map((n) => DUP[n - 1]).join("\n")).problems.map(({ kind, where }) => `${kind} ${where}`);
  expect(run(1, 2)).toEqual([]);
  expect(run(1)).toEqual(["lost DUP.md:2"]);
  expect(run(1, 2, 3)).toEqual(["leftover DUP.md:3"]);
  expect(run(1, 2, 6)).toEqual(["leftover DUP.md:6"]);

  // a rules-table row a check now decides in part stays as it was; the copy under another heading goes
  const secrets = "| No secrets in the repo | prose only: judged by eye |";
  const TABLES = ["## Old rules", "", secrets, "", "## Rules and what enforces them", "", "| Rule | Enforced by |", "|---|---|", secrets];
  const part = {
    base: "0123abc",
    files: ["T.md"],
    rows: [
      row("old", "T.md", [1, 1], "delete"),
      row("copy", "T.md", [3, 3], "delete"),
      row("table", "T.md", [5, 8], "keep"),
      { ...row("judged", "T.md", [9, 9], "prose only"), emphasis: "hard" },
      { ...row("scanned", "T.md", [9, 9], "guard"), emphasis: "hard", home: "bun run scan", proof: { plant: "a token", command: "bun run scan", clean: 0, exit: 1 } },
    ],
  };
  const tables = (...shipped: number[]) =>
    checkLedger(part, () => TABLES.join("\n"), () => shipped.map((n) => TABLES[n - 1]).join("\n")).problems.map(({ kind, where }) => `${kind} ${where}`);
  expect(tables(5, 7, 8, 9)).toEqual([]);
  expect(tables(3, 5, 7, 8, 9)).toEqual(["leftover T.md:3"]);

  // the same words are kept in one file and deleted from the other
  const twoFiles = { base: "0123abc", files: ["A.md", "B.md"], rows: [row("a", "A.md", [1, 1], "keep"), row("b", "B.md", [1, 1], "delete")] };
  const both = (b: string) => checkLedger(twoFiles, () => "- Use bun.", (file) => (file === "A.md" ? "- Use bun." : b)).problems.map(({ kind, where }) => `${kind} ${where}`);
  expect(both("")).toEqual([]);
  expect(both("- Use bun.")).toEqual(["leftover B.md:1"]);
});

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
  expect(stderr).toContain("2 problems (0 uncovered, 1 unplaced, 1 unproven, 0 lowered, 0 malformed, 0 lost, 0 left behind). The old prose stays.");
});

test("--shipped reads the files at the commit about to ship, and a file that commit dropped holds no kept line", () => {
  const { dir, base, run } = scratchRepo();
  const git = (...args: string[]) => Bun.spawnSync(["git", ...args], { cwd: dir });
  const commit = (content: string | null) => {
    if (content === null) git("rm", "-q", "AGENTS.md");
    else writeFileSync(join(dir, "AGENTS.md"), content);
    git("add", "-A");
    git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "ship");
    return git("rev-parse", "HEAD").stdout.toString().trim();
  };

  const good = run({ ...ledger(), base }, commit(SHIPPED.join("\n")));
  expect(good.stdout.toString()).toContain("2 changed home, 2 proven; no kept line lost, no moved line left behind");
  expect(good.exitCode).toBe(0);

  const gone = run({ ...ledger(), base }, commit(null));
  expect(gone.exitCode).toBe(1);
  expect(gone.stderr.toString()).toContain('AGENTS.md:1 is kept in the ledger and gone from the file about to ship ("# Agents")');
  // six, not seven: the table's separator has no words to lose
  expect(gone.stderr.toString()).toContain("6 lost, 0 left behind). The old prose stays.");

  expect(run({ ...ledger(), base }, "not-a-sha").exitCode).toBe(2);
  // a SHA that names no commit would read as every file deleted
  const absent = run({ ...ledger(), base }, "0123abc0123abc");
  expect(absent.exitCode).toBe(2);
  expect(absent.stderr.toString()).toContain("0123abc0123abc is not a commit in this repository");
});

test("--shipped is read wherever it stands, and a command line the gate does not take stops the run", () => {
  // the base commit still holds every line the ledger moved or deleted
  const { base, run, cli } = scratchRepo();
  const left = run({ ...ledger(), base }, base);
  expect(left.exitCode).toBe(1);
  expect(left.stderr.toString()).toContain('AGENTS.md:5 moved or was deleted in the ledger and is still in the file about to ship ("- Never import from `internal/`.")');
  expect(left.stderr.toString()).toContain("0 lost, 3 left behind). The old prose stays.");
  expect(cli("--shipped", base, "ledger.json").stderr.toString()).toContain("0 lost, 3 left behind). The old prose stays.");

  // the first two once ran the gate without reading the commit, and passed
  for (const args of [[`--shipped=${base}`], ["--shiped", base], ["--shipped"]]) {
    const refused = cli("ledger.json", ...args);
    expect(`${args.join(" ")}: exit ${refused.exitCode}`).toBe(`${args.join(" ")}: exit 2`);
    expect(refused.stdout.toString()).toBe("");
  }
});

test("the command exits 2 when the ledger is not JSON, and 1 when a file is not in the base commit", () => {
  const { base, run } = scratchRepo();
  expect(run("{ not json").exitCode).toBe(2);
  const missing = run({ ...ledger(), base, files: ["AGENTS.md", "CLAUDE.md"] });
  expect(missing.exitCode).toBe(1);
  expect(missing.stderr.toString()).toContain(`CLAUDE.md cannot be read at base ${base}`);
});

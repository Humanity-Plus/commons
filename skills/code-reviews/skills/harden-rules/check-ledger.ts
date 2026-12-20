#!/usr/bin/env bun
// check-ledger.ts — the gate between proving a rules ledger and deleting the
// prose it replaces (harden-rules step 5). Field: rule prose was replaced by
// guards on the strength of a summary, and a planted-violation test run by
// hand afterwards found five rules with no home and a list of rules that
// reviews now graded lower, which nobody had decided. So the decision to
// delete is a script's.
//
// Usage:  bun check-ledger.ts [<ledger>]     default: review-report/rules-ledger.json
//         Run it inside the repository: the inventoried files are read from
//         the ledger's `base` commit, since the conversion moves their lines.
//
// Exit 0  every line is in a row, every row is one placed claim, every row
//         whose home changed is proven, and no rule was lowered without a reason
// Exit 1  problems, one per line on stderr, each naming what to do
// Exit 2  the ledger could not be read at all
//
// The ledger:
//   { "base": "<commit the inventory read>",
//     "files": ["AGENTS.md", …],
//     "rows": [{
//       "id": "agents-3", "file": "AGENTS.md", "lines": [27, 30],
//       "claim": "…", "emphasis": "hard" | "soft" (guard, prose only), "asWritten": "…",
//       "destination": "guard" | "prose only" | "delete" | "keep",
//       "home": "<guard: the command or file that enforces it>",
//       "reason": "<prose only, delete, keep: why>",
//       "lowered": "<prose only: why it now binds less than its source>",
//       "proof": { "plant": "…", "command": "…", "clean": 0, "exit": 1 }   guard
//              | { "plant": "…", "lens": [{ "reported": true, "severity": "medium" }, …] }   prose only
//     }] }
import { readFileSync } from "node:fs";

export const DESTINATIONS = ["guard", "prose only", "delete", "keep"] as const;
type Destination = (typeof DESTINATIONS)[number];

// The heading review-pr's class mark reads and fix-the-class writes.
const TABLE_HEADING = /^#+\s+Rules and what enforces them\s*$/;
// The conventions lens grades a hard rule `medium` or above; below that, the
// class mark never fires and the rule has become a style nudge.
const HARD_SEVERITIES = new Set(["medium", "high", "critical"]);
// `base` reaches git as an argument, so it is a SHA and nothing else.
const BASE = /^[0-9a-f]{7,40}$/;
const LIST_ITEM = /^(\s*)(?:[-*+]|\d+[.)])\s/;

export type ProblemKind = "malformed" | "uncovered" | "unplaced" | "unproven" | "lowered";
export interface Problem {
  kind: ProblemKind;
  where: string;
  message: string;
}
export interface Result {
  problems: Problem[];
  summary: string;
}

type Json = Record<string, unknown>;
const isRecord = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const isDestination = (v: string): v is Destination => (DESTINATIONS as readonly string[]).includes(v);

/**
 * The rules table's body rows in one file: line number → what the row rests on.
 * A ledger row that points at one of these and keeps that kind has not moved.
 */
function tableRows(lines: string[]): Map<number, "guard" | "prose only"> {
  const rows = new Map<number, "guard" | "prose only">();
  let inSection = false;
  let seen = 0;
  lines.forEach((line, index) => {
    if (/^#+\s/.test(line)) {
      inSection = TABLE_HEADING.test(line);
      seen = 0;
      return;
    }
    if (!inSection || !line.trimStart().startsWith("|")) return;
    seen += 1;
    const cells = line.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/);
    const isSeparator = cells.every((cell) => /^\s*:?-+:?\s*$/.test(cell));
    if (seen === 1 || isSeparator) return;
    rows.set(index + 1, /^\s*[`*_]*prose only\b/i.test(cells.at(-1) ?? "") ? "prose only" : "guard");
  });
  return rows;
}

/** Whether a row covers more than one paragraph, list item or table row: a second claim riding along unplaced. */
function spansClaims(block: string[]): boolean {
  const depths = block.map((line) => LIST_ITEM.exec(line)?.[1]?.length);
  const top = depths[0] ?? Infinity;
  const items = depths.filter((depth) => depth !== undefined && depth <= top);
  const tableLines = block.filter((line) => line.trimStart().startsWith("|"));
  return items.length > 1 || tableLines.length > 1 || block.some((line) => line.trim() === "");
}

function proofProblem(destination: "guard" | "prose only", proof: unknown): string | null {
  if (!isRecord(proof)) {
    return "its home changed and it has no proof: plant one violation in the scratch worktree and record what happened in `proof`";
  }
  if (!text(proof.plant)) return "its proof does not say what was planted: record it in `proof.plant`";
  if (destination === "guard") {
    if (!text(proof.command) || !Number.isInteger(proof.clean) || !Number.isInteger(proof.exit)) {
      return "its proof needs the check `command` and its exit code without the plant (`clean`) and on it (`exit`)";
    }
    if (proof.clean !== 0) {
      return `\`${text(proof.command)}\` was already failing without the plant, so its failure on the plant proves nothing: get it green first`;
    }
    return proof.exit === 0
      ? `\`${text(proof.command)}\` passed on the plant, so nothing enforces the rule yet: close the hole in the guard, or place the row elsewhere`
      : null;
  }
  const runs = Array.isArray(proof.lens) ? proof.lens : [];
  if (runs.length < 2) return "its proof needs two runs of the conventions lens on the plant, each recorded under `proof.lens`";
  const missed = runs.filter((run) => !isRecord(run) || run.reported !== true).length;
  return missed > 0
    ? `the conventions lens missed the plant in ${missed} of ${runs.length} runs: reword the row and run both again, or \`keep\` the rule where it was`
    : null;
}

/** Checks a parsed ledger. `readAtBase` returns a file's text at the ledger's base commit, or null. */
export function checkLedger(ledger: unknown, readAtBase: (file: string) => string | null): Result {
  const problems: Problem[] = [];
  const add = (kind: ProblemKind, where: string, message: string) => problems.push({ kind, where, message });

  if (!isRecord(ledger) || !Array.isArray(ledger.files) || ledger.files.length === 0 || !Array.isArray(ledger.rows) || !BASE.test(text(ledger.base))) {
    add("malformed", "ledger", "needs `base` (the commit SHA the inventory read, from `git rev-parse HEAD`), a `files` list naming at least one file, and a `rows` list");
    return { problems, summary: "" };
  }

  const sources = new Map<string, string[]>();
  for (const file of ledger.files) {
    const path = text(file);
    const content = path ? readAtBase(path) : null;
    if (content === null) add("malformed", path || "files", `cannot be read at base ${text(ledger.base)}`);
    else sources.set(path, content.split("\n"));
  }

  const covered = new Map<string, Set<number>>([...sources.keys()].map((file) => [file, new Set<number>()]));
  const tables = new Map([...sources].map(([file, lines]) => [file, tableRows(lines)]));
  const ids = new Set<string>();
  const counts = new Map<string, number>();
  let changed = 0;
  let proven = 0;

  ledger.rows.forEach((row, index) => {
    if (!isRecord(row)) return add("malformed", `rows[${index}]`, "is not an object");
    const id = text(row.id) || `rows[${index}]`;
    const file = text(row.file);
    const lines = sources.get(file);
    const range = Array.isArray(row.lines) ? row.lines : [];
    const [first, last] = range;
    const where = `${id} (${file || "?"}:${Number.isInteger(first) ? first : "?"})`;

    if (!text(row.id)) add("malformed", where, "has no `id`");
    else if (ids.has(id)) add("malformed", where, "repeats another row's `id`");
    ids.add(id);
    if (!text(row.claim)) add("malformed", where, "has no `claim`");
    if (!lines) return add("malformed", where, `names a file that is not in \`files\` (or could not be read): ${file || "(none)"}`);
    if (
      range.length !== 2 ||
      typeof first !== "number" ||
      typeof last !== "number" ||
      !Number.isInteger(first) ||
      !Number.isInteger(last) ||
      first < 1 ||
      last < first ||
      last > lines.length
    ) {
      return add("malformed", where, `needs \`lines\` as [first, last] inside ${file} (${lines.length} lines at base)`);
    }
    for (let n = first; n <= last; n++) covered.get(file)?.add(n);

    const destination = text(row.destination);
    if (!isDestination(destination)) {
      const said = destination ? `an unknown destination "${destination}"` : "no destination";
      return add("unplaced", where, `has ${said}: give it one of ${DESTINATIONS.join(", ")}`);
    }
    counts.set(destination, (counts.get(destination) ?? 0) + 1);

    if (destination === "guard" && !text(row.home)) {
      add("unplaced", where, "is a guard with no `home`: name the command or file that enforces it, as the rules table's Enforced by cell will");
    }
    if (destination !== "guard" && !text(row.reason)) add("unplaced", where, `is \`${destination}\` with no \`reason\``);
    if (destination === "keep") return;
    if (spansClaims(lines.slice(first - 1, last))) {
      return add("unplaced", where, `spans more than one paragraph, list item or table row, so a second claim has no destination of its own: split it, one row per claim (only a \`keep\` row covers a stretch)`);
    }

    if (destination === "delete") return;

    const emphasis = text(row.emphasis);
    if (emphasis !== "hard" && emphasis !== "soft") {
      add("lowered", where, "has no `emphasis` (hard or soft, as its source wrote it), so a lowering could not be seen");
    }

    const stays = first === last && tables.get(file)?.get(first) === destination;
    if (stays) return;
    changed += 1;
    const unproven = proofProblem(destination, row.proof);
    if (unproven) return add("unproven", where, unproven);
    proven += 1;

    if (destination === "prose only" && emphasis === "hard" && !text(row.lowered) && isRecord(row.proof) && Array.isArray(row.proof.lens)) {
      const severities = row.proof.lens.map((run) => (isRecord(run) ? text(run.severity) : ""));
      if (severities.some((severity) => !HARD_SEVERITIES.has(severity))) {
        add(
          "lowered",
          where,
          `was a hard rule and the lens now grades its breach ${severities.map((s) => s || "(none)").join(" and ")}: carry the source's wording into the row, or record why it binds less in \`lowered\``,
        );
      }
    }
  });

  for (const [file, lines] of sources) {
    let start = 0;
    const flush = (end: number) => {
      if (start === 0) return;
      const excerpt = (lines[start - 1] ?? "").trim().slice(0, 60);
      add("uncovered", `${file}:${start}${end > start ? `-${end}` : ""}`, `is in no row ("${excerpt}"): add the claim, or a \`keep\` row for text that is not a rule`);
      start = 0;
    };
    let previous = 0;
    lines.forEach((line, index) => {
      const n = index + 1;
      if (line.trim() === "") return;
      if (covered.get(file)?.has(n)) return flush(previous);
      if (start === 0) start = n;
      previous = n;
    });
    flush(previous);
  }

  const placed = DESTINATIONS.map((d) => `${counts.get(d) ?? 0} ${d}`).join(", ");
  const summary = `${ledger.rows.length} rows over ${sources.size} files: ${placed}; ${changed} changed home, ${proven} proven`;
  return { problems, summary };
}

if (import.meta.main) {
  const path = process.argv[2] ?? "review-report/rules-ledger.json";
  let ledger: unknown;
  try {
    ledger = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    console.error(`check-ledger: cannot read ${path} (${error instanceof Error ? error.message : String(error)})`);
    process.exit(2);
  }
  const base = isRecord(ledger) ? text(ledger.base) : "";
  const { problems, summary } = checkLedger(ledger, (file) => {
    const shown = Bun.spawnSync(["git", "show", `${base}:${file}`]);
    return shown.exitCode === 0 ? shown.stdout.toString() : null;
  });
  if (problems.length > 0) {
    for (const { where, message } of problems) console.error(`${where} ${message}`);
    const tally = (kind: ProblemKind) => problems.filter((problem) => problem.kind === kind).length;
    console.error(
      `rules ledger: ${problems.length} problems (${tally("uncovered")} uncovered, ${tally("unplaced")} unplaced, ${tally("unproven")} unproven, ${tally("lowered")} lowered, ${tally("malformed")} malformed). The old prose stays.`,
    );
    process.exit(1);
  }
  console.log(`rules ledger passes. ${summary}`);
}

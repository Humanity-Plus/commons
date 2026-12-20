#!/usr/bin/env bun
// check-ledger.ts — the gate between proving a rules ledger and deleting the
// prose it replaces (harden-rules step 5). Field: rule prose was replaced by
// guards on the strength of a summary, and a planted-violation test run by
// hand afterwards found five rules with no home and a list of rules that
// reviews now graded lower, which nobody had decided. So the decision to
// delete is a script's.
//
// Usage:  bun check-ledger.ts [<ledger>] [--shipped <commit>]
//         default ledger: review-report/rules-ledger.json
//         Run it inside the repository: the inventoried files are read from
//         the ledger's `base` commit, since the conversion moves their lines.
//         --shipped also reads them at the commit about to ship (field: the
//         gate passed a tip that still held the old prose, because it read
//         only the old text): a line the ledger keeps must still be there,
//         and a line it moved or deleted must be gone. Lines are compared by
//         their words, so re-padding a table changes nothing.
//
// Exit 0  every line is in a row, every row is one placed claim, every row
//         whose home changed is proven, no rule was lowered without a reason,
//         and with --shipped the files to ship hold every line the ledger
//         keeps and none it moved or deleted (the rules table that ships is
//         not read)
// Exit 1  problems, one per line on stderr, each naming what to do
// Exit 2  the ledger could not be read at all, or the command line is not
//         one the gate takes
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

export type ProblemKind = "malformed" | "uncovered" | "unplaced" | "unproven" | "lowered" | "lost" | "leftover";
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

/**
 * What a line says, apart from how it is laid out: a formatter re-pads every
 * row of a table when one row is added and renumbers a list when an item
 * goes, and neither moves a rule. Null for a line with no letter or digit
 * (blank, a table's separator, a fence, a comment's delimiter): it states
 * nothing, and the conversion writes such lines of its own.
 */
function lineKey(line: string): string | null {
  if (!/[\p{L}\p{N}]/u.test(line)) return null;
  return line.trim().replace(/^\d+(?=[.)]\s)/, "1").replace(/\s+/g, " ");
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

/**
 * Checks a parsed ledger. `readAtBase` returns a file's text at the ledger's
 * base commit, or null. `readShipped`, when given, returns it at the commit
 * about to ship (null for a file that commit no longer has), and the files
 * are then held to the ledger line by line.
 */
export function checkLedger(
  ledger: unknown,
  readAtBase: (file: string) => string | null,
  readShipped?: (file: string) => string | null,
): Result {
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
  // Per file, the lines some row leaves in place and the lines some row takes away.
  const staying = new Map<string, Set<number>>([...sources.keys()].map((file) => [file, new Set<number>()]));
  const going = new Map<string, Set<number>>([...sources.keys()].map((file) => [file, new Set<number>()]));
  // The lines a `keep` row holds: one a moved row shares had that row's words cut from it.
  const kept = new Map<string, Set<number>>([...sources.keys()].map((file) => [file, new Set<number>()]));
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
    const stays = destination === "keep" || (first === last && tables.get(file)?.get(first) === destination);
    for (let n = first; n <= last; n++) (stays ? staying : going).get(file)?.add(n);
    if (destination === "keep") {
      for (let n = first; n <= last; n++) kept.get(file)?.add(n);
      return;
    }
    if (spansClaims(lines.slice(first - 1, last))) {
      return add("unplaced", where, `spans more than one paragraph, list item or table row, so a second claim has no destination of its own: split it, one row per claim (only a \`keep\` row covers a stretch)`);
    }

    if (destination === "delete") return;

    const emphasis = text(row.emphasis);
    if (emphasis !== "hard" && emphasis !== "soft") {
      add("lowered", where, "has no `emphasis` (hard or soft, as its source wrote it), so a lowering could not be seen");
    }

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

  // A line is known by its words (`lineKey`), since the conversion moves line
  // numbers. A line a `keep` row shares with a going one must change, since
  // the going claim's words are cut from it by hand; what is left of it is not
  // held. A rules-table row that stays the kind it was may stay as it is when
  // a second row on it moved.
  if (readShipped) {
    for (const [file, lines] of sources) {
      const mustStay = new Map<string, number[]>();
      const mayStay = new Map<string, number>();
      const mustGo = new Map<string, number[]>();
      lines.forEach((line, index) => {
        const n = index + 1;
        const key = lineKey(line);
        if (key === null) return;
        const stays = staying.get(file)?.has(n) ?? false;
        const goes = going.get(file)?.has(n) ?? false;
        if (stays && goes && !kept.get(file)?.has(n)) mayStay.set(key, (mayStay.get(key) ?? 0) + 1);
        else if (goes) mustGo.set(key, [...(mustGo.get(key) ?? []), n]);
        else if (stays) mustStay.set(key, [...(mustStay.get(key) ?? []), n]);
      });
      const shipped = new Map<string, number>();
      for (const line of (readShipped(file) ?? "").split("\n")) {
        const key = lineKey(line);
        if (key !== null) shipped.set(key, (shipped.get(key) ?? 0) + 1);
      }
      const excerpt = (key: string) => key.slice(0, 60);
      for (const [key, at] of mustStay) {
        const missing = at.length - (shipped.get(key) ?? 0);
        if (missing > 0) {
          add("lost", `${file}:${at[at.length - missing]}`, `is kept in the ledger and gone from the file about to ship ("${excerpt(key)}"): restore the line, give its row the destination it really got, or, when cutting a moved claim reworded it, widen that claim's \`lines\` over it`);
        }
      }
      for (const [key, at] of mustGo) {
        const allowed = (mustStay.get(key)?.length ?? 0) + (mayStay.get(key) ?? 0);
        if ((shipped.get(key) ?? 0) > allowed) {
          add("leftover", `${file}:${at[0]}`, `moved or was deleted in the ledger and is still in the file about to ship ("${excerpt(key)}"): remove the line, so the rule is stated once; or, when a \`keep\` row holds it too and cutting the moved claim did not change it, take it out of the moved row's \`lines\``);
        }
      }
    }
  }

  const placed = DESTINATIONS.map((d) => `${counts.get(d) ?? 0} ${d}`).join(", ");
  const summary = `${ledger.rows.length} rows over ${sources.size} files: ${placed}; ${changed} changed home, ${proven} proven${readShipped ? "; no kept line lost, no moved line left behind" : ""}`;
  return { problems, summary };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const flag = args.indexOf("--shipped");
  const shipped = flag === -1 ? null : (args[flag + 1] ?? "");
  if (flag !== -1) args.splice(flag, 2);
  if (shipped !== null && !BASE.test(shipped)) {
    console.error("check-ledger: --shipped needs the commit SHA about to ship (from `git rev-parse HEAD` in the scratch worktree)");
    process.exit(2);
  }
  // `--shipped=<sha>` is not the flag: unrefused, it ran the gate without reading the commit, and passed.
  const unknown = args.find((arg, index) => index > 0 || arg.startsWith("-"));
  if (unknown !== undefined) {
    console.error(`check-ledger: unknown argument ${unknown} (usage: check-ledger.ts [<ledger>] [--shipped <commit>])`);
    process.exit(2);
  }
  // A SHA that names no commit reads as every rule file deleted, which a ledger with no kept line passes.
  if (shipped !== null && Bun.spawnSync(["git", "cat-file", "-e", `${shipped}^{commit}`]).exitCode !== 0) {
    console.error(`check-ledger: ${shipped} is not a commit in this repository`);
    process.exit(2);
  }
  const path = args[0] ?? "review-report/rules-ledger.json";
  let ledger: unknown;
  try {
    ledger = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    console.error(`check-ledger: cannot read ${path} (${error instanceof Error ? error.message : String(error)})`);
    process.exit(2);
  }
  const base = isRecord(ledger) ? text(ledger.base) : "";
  const readAt = (commit: string) => (file: string) => {
    const shown = Bun.spawnSync(["git", "show", `${commit}:${file}`]);
    return shown.exitCode === 0 ? shown.stdout.toString() : null;
  };
  const { problems, summary } = checkLedger(ledger, readAt(base), shipped === null ? undefined : readAt(shipped));
  if (problems.length > 0) {
    for (const { where, message } of problems) console.error(`${where} ${message}`);
    const tally = (kind: ProblemKind) => problems.filter((problem) => problem.kind === kind).length;
    console.error(
      `rules ledger: ${problems.length} problems (${tally("uncovered")} uncovered, ${tally("unplaced")} unplaced, ${tally("unproven")} unproven, ${tally("lowered")} lowered, ${tally("malformed")} malformed, ${tally("lost")} lost, ${tally("leftover")} left behind). The old prose stays.`,
    );
    process.exit(1);
  }
  console.log(`rules ledger passes. ${summary}`);
}

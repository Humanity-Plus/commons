#!/usr/bin/env bun
/**
 * render.ts — turn a review findings.json into a self-contained HTML report.
 *
 * Usage:  bun run render.ts <findings.json> [report.html]
 *
 * Input shape (findings.json):
 * {
 *   "meta": {
 *     "mode": "pr" | "local",
 *     "title": string, "author": string,
 *     "base": string, "head": string, "headSha": string,
 *     "reviewedSha"?: string,    // the commit the lenses read, when it is not headSha: a
 *                                //   merge-forward review reads a merged tree. Anchors and
 *                                //   resolve-review's freshness check follow it; permalinks
 *                                //   and the published review stay on headSha
 *     "repo": string,            // "owner/name", for permalinks ("" if unknown)
 *     "prNumber": number | null, "url": string,
 *     "filesChanged": number, "additions": number, "deletions": number,
 *     "generatedAt": string,     // ISO; the skill stamps this
 *     "lenses"?: [{ "name": string, "status": "ran"|"skipped", "note"?: string }],
 *     "sharding"?: { "sharded": boolean, "threshold": number, "areas": string[] },
 *                                // recorded when Phase 2 ran per-feature-area shards
 *     "holistic"?: { "lensesOnly": number, "holisticOnly": number, "both": number }
 *                                // overlap stats when the --holistic branch ran
 *     "interrogate"?: {          // per-seat ledger when the interrogate branch ran
 *       "adversaries": [{ "seat": string, "runner": string, "brief": string,
 *                         "findings": number, "kept": number, "dropped": number, "droppedWhy"?: string }],
 *       "interrogateOnly"?: number, "both"?: number,
 *       "why"?: "predicate" | "arg" },  // what turned the branch on
 *     "panel"?: {                // per-seat ledger when the panel branch ran: one read-only
 *                                // generalist seat per external runner (another model family)
 *       "seats": [{ "runner": string, "model"?: string, "findings": number,
 *                   "kept": number, "dropped": number, "droppedWhy"?: string,
 *                   "failed"?: string }],  // failed = why a seat produced nothing
 *       "panelOnly"?: number, "both"?: number }  // panelOnly = found by no host seat
 *   },
 *   "verdict": { "decision": "approve"|"comment"|"request-changes", "summary": string },
 *   "readiness"?: {            // merge-readiness grade (Phase 3.6): how far the change can
 *                              // be trusted once merged, from what was run
 *     "grade": "high"|"medium"|"low",            // the lower grader's
 *     "couldBreak"?: string, "exercised"?: string[], "unproven"?: string[], "raiseBy"?: string[],
 *     "graders"?: [{ "runner": string, "model"?: string, "grade"?: string, "reason"?: string,
 *                    "capped"?: string, "failed"?: string }],
 *     "gap"?: string },        // what the lower grader counted that the other did not
 *   "triage": {
 *     "groups": [{ "name": string, "risk": "high"|"medium"|"low",
 *                  "reason": string, "files": [{ "path": string, "status": string }] }],
 *     "skipped": string[]
 *   },
 *   "scorecard"?: [{ "area": string, "status": "pass"|"warn"|"fail"|"na",
 *                    "note": string, "findingIds"?: string[] }],  // conventions lens
 *   "systemChange"?: {                                    // primitives lens
 *     "mapPath"?: string, "overall"?: "composes"|"extends"|"adds",
 *     "mapUpdated"?: boolean,
 *     "summary"?: string,                                 // plain-English system-change overview
 *     "duplicationCheck"?: { "status": "clean"|"duplicated", "summary"?: string, "duplicates"?: string[] },
 *     "primitives": [{ "id", "name", "area"?, "classification",
 *                      "files"?, "invariantsTouched"?, "invariantsViolated"?,
 *                      "invariantsUnenforced"?,           // touched, upheld, and `prose only` in the map
 *                      "relatesTo"?, "note"? }],
 *     "added"?: [{ "name", "mapped"?, "files"?, "note"? }]
 *   },
 *   "blastRadius"?: {                                     // blast-radius lens
 *     "impact"?: "contained"|"side-effects"|"breaking",   // collateral impact on existing system
 *     "summary"?: string,                                 // the intended change in behavior terms
 *     "sideEffects"?: [{ "area": string, "effect": string, "severity"?: "high"|"medium"|"low", "findingId"?: string }],
 *     "safetyFact"?: { "claim": string,                   // optional load-bearing assumption + probe
 *                      "evidence": "advisory"|"documentation"|"skeptic"|"mechanical"|"experiment",
 *                      "status": "proven"|"unproven"|"contradicted",
 *                      "proof"?: string, "probe"?: string },
 *     "cleared"?: [{ "what": string, "how"?: string }],   // areas checked and confirmed unaffected
 *     "preMerge"?: string                                 // the cheapest check before merge
 *   },
 *   "findings": Finding[],       // standard schema + lens-specific extras
 *   "limitations": string[]
 * }
 *
 * A Finding: { id, lens, severity, category, file, line, title, evidence,
 *   suggestion, featureArea, verified? } — lens is one of: triage | first-five |
 *   conventions | warm | zombies | preflight | intent | seams | blast-radius | interrogate |
 *   holistic | panel | merge (merge = Phase 0 conflict-probe findings; unlisted lens names render in the
 *   generic Findings section). Plus, per lens:
 *   warm:        { warm:{worth,alive,rightSized,secure}, ecosystem, changeType, packageVerdict }
 *   zombies:     { zombiesLetter, partial }
 *   preflight:   { confidence }
 *   blast-radius: { likelihood }  // how likely the condition occurs in production
 *   interrogate: { repro, patch?, observed, expected }  // the run that proves it: command,
 *                              // optional unified diff it needs, output seen, output required
 *   any lens:    { verifiable? }  // the exact command/query/place that settles
 *                              // the finding (vs. a pure human judgment call,
 *                              // which omits it)
 *   conventions: { rule }   // cited repo rule as one "path: gist" string
 * Optional skill-added fields (absent on the default small-PR path — the skill,
 * not the lenses, sets these):
 *   area?:        string                  // feature-area shard that produced it (sharded runs)
 *   locations?:   [{ file, line, note? }] // a grouped finding's every occurrence (arbiter);
 *                                         //   rendered as one card with a location list.
 *                                         //   note = optional one-line per-site gap/fix
 *   regradeNote?: string                  // arbiter's justification for a severity regrade
 *   folded?:      boolean                 // beyond the report budget — rendered in the
 *                                         //   collapsed "More findings" section, never dropped
 *   source?:      "lenses"|"holistic"|"interrogate"|"panel"|"both"  // origin on holistic / interrogate / panel runs
 *   trackedIssue?: string                 // URL of the review-debt issue /review-issues
 *                                         //   filed for it — rendered as a linked chip;
 *                                         //   publish.ts posts a one-liner instead of prose
 *   verifiedBy?:  "mechanical"|"experiment"|"documentation"|"skeptic"|"advisory"
 *                                         // which verify bucket settled it (pass-through
 *                                         //   for resolve-review; not rendered)
 *   classEvidence?: string                // Phase 4's class mark: the same mistake at
 *                                         //   several sites, a cited rule resting on
 *                                         //   prose, or a defect a past review found —
 *                                         //   one line naming the evidence. Rendered as a
 *                                         //   chip + line on the card and a Classes card;
 *                                         //   resolve-review hardens these with fix-the-class
 *
 * Rich content: `evidence`, `suggestion`, and `verdict.summary` accept **native
 * HTML + inline CSS** (including inline `<svg>` for diagrams) AND a Markdown
 * convenience layer (paragraphs, `#`/`##`/`###` headings, `-`/`1.` lists,
 * **bold**, *italic*, `inline code`, pipe tables, [links](https://…), and
 * ```fenced``` code — ```diff blocks are +/- colorized). Reusable component
 * classes are shipped in CSS: `callout note|warn|danger|ok`, `cols`/`cols-3`,
 * `panel`, `badge red|green|amber|blue`, `diagram`.
 *
 * SECURITY: this text is derived from an UNTRUSTED diff and the report opens in a
 * browser, so ALL of it passes through an allowlist sanitizer (`sanitizeHtml`):
 * unknown tags are dropped, dangerous subtrees (script/style/iframe/…) are removed
 * whole, and event handlers + `javascript:`/remote-`url()` values are stripped.
 * The agent gets full visual expression; nothing from the diff can execute.
 * `title` and other short fields stay plain text.
 */

type Sev = "critical" | "high" | "medium" | "low" | "nitpick";

interface Finding {
  id: string;
  lens: string;
  severity: Sev;
  category: string;
  file: string;
  line: number;
  title: string;
  evidence: string;
  suggestion: string;
  featureArea: string;
  verified?: boolean;
  // extras
  warm?: { worth: Mark; alive: Mark; rightSized: Mark; secure: Mark };
  ecosystem?: string;
  changeType?: string;
  packageVerdict?: string;
  zombiesLetter?: string;
  partial?: boolean;
  confidence?: string;
  likelihood?: string;
  repro?: string;
  patch?: string;
  observed?: string;
  expected?: string;
  verifiable?: string;
  rule?: string;
  // skill-added optionals (absent on the default path)
  area?: string;
  locations?: Array<{ file: string; line: number; note?: string }>;
  regradeNote?: string;
  folded?: boolean;
  source?: "lenses" | "holistic" | "interrogate" | "panel" | "both";
  trackedIssue?: string;
  verifiedBy?: "mechanical" | "experiment" | "documentation" | "skeptic" | "advisory";
  classEvidence?: string;
}
// One predicate for "this finding is a class", shared with publish.ts: a blank
// mark must read the same to the chip, the card, and the review body.
export const isClass = (f: { classEvidence?: unknown }): f is { classEvidence: string } =>
  typeof f.classEvidence === "string" && f.classEvidence.trim() !== "";
type Mark = "pass" | "warn" | "fail" | "unknown";
type ScoreStatus = "pass" | "warn" | "fail" | "na";
interface ScoreItem {
  area: string;
  status: ScoreStatus;
  note: string;
  findingIds?: string[];
}

interface Meta {
  mode?: "pr" | "local";
  title?: string;
  author?: string;
  base?: string;
  head?: string;
  headSha?: string;
  reviewedSha?: string;
  repo?: string; // "owner/name", for permalinks ("" / undefined if unknown)
  prNumber?: number | null;
  url?: string;
  filesChanged?: number;
  additions?: number;
  deletions?: number;
  generatedAt?: string;
  lenses?: Array<{ name: string; status: "ran" | "skipped"; note?: string }>;
  sharding?: { sharded: boolean; threshold?: number; areas?: string[] };
  holistic?: { lensesOnly: number; holisticOnly: number; both: number };
  interrogate?: {
    adversaries?: Array<{
      seat: string;
      runner?: string;
      brief?: string;
      findings?: number;
      kept?: number;
      dropped?: number;
      droppedWhy?: string;
    }>;
    interrogateOnly?: number;
    both?: number;
    why?: string;
  };
  panel?: {
    seats?: Array<{ runner: string; model?: string; findings?: number; kept?: number; dropped?: number; droppedWhy?: string; failed?: string }>;
    panelOnly?: number;
    both?: number;
  };
}

type Classification = "composes" | "extends" | "adds";

interface SystemChangePrimitive {
  id: string;
  name: string;
  area?: string;
  classification: Classification;
  files?: string[];
  invariantsTouched?: string[];
  invariantsViolated?: string[];
  invariantsUnenforced?: string[];
  relatesTo?: string[];
  note?: string;
}

interface SystemChange {
  mapPath?: string;
  overall?: Classification;
  mapUpdated?: boolean;
  summary?: string;
  duplicationCheck?: {
    status: "clean" | "duplicated";
    summary?: string;
    duplicates?: string[];
  };
  primitives: SystemChangePrimitive[];
  added?: Array<{ name: string; mapped?: boolean; files?: string[]; note?: string }>;
}

type Evidence = "advisory" | "documentation" | "skeptic" | "mechanical" | "experiment";
type FactStatus = "proven" | "unproven" | "contradicted";
type BlastImpact = "contained" | "side-effects" | "breaking";
interface BlastSideEffect {
  area: string;
  effect: string;
  severity?: "high" | "medium" | "low";
  findingId?: string;
}
interface BlastRadius {
  impact?: BlastImpact;
  summary?: string;
  sideEffects?: BlastSideEffect[];
  safetyFact?: { claim: string; evidence?: Evidence; status?: FactStatus; proof?: string; probe?: string };
  cleared?: Array<{ what: string; how?: string }>;
  preMerge?: string;
}

interface Grader {
  runner: string;
  model?: string;
  grade?: string;
  reason?: string;
  capped?: string;
  failed?: string;
}

interface Readiness {
  grade: string;
  couldBreak?: string;
  exercised?: string[];
  unproven?: string[];
  raiseBy?: string[];
  graders?: Grader[];
  gap?: string;
}

interface Report {
  meta: Meta;
  verdict: { decision: string; summary: string };
  readiness?: Readiness;
  triage: { groups: any[]; skipped: string[] };
  scorecard?: ScoreItem[];
  systemChange?: SystemChange;
  blastRadius?: BlastRadius;
  findings: Finding[];
  limitations?: string[];
}

// ---------- input validation ----------
// Fail LOUDLY on a structurally malformed report. The defensive defaults in main
// are for genuinely ABSENT sections; silently "repairing" wrong shapes (e.g. a
// flat string `verdict`) renders "undefined" in the header instead of an
// error — a field-reported failure mode. Returns a list of problems; empty = ok.
export function validateReport(r: any): string[] {
  const isObj = (v: any) => v !== null && typeof v === "object" && !Array.isArray(v);
  if (!isObj(r)) return ["report root must be a JSON object"];
  const errs: string[] = [];
  if (r.meta !== undefined && !isObj(r.meta)) errs.push("meta must be an object");
  if (r.verdict !== undefined) {
    if (!isObj(r.verdict))
      errs.push(
        `verdict must be an object { decision, summary } — got ${Array.isArray(r.verdict) ? "array" : typeof r.verdict}`
      );
    else if (typeof r.verdict.decision !== "string" || !r.verdict.decision)
      errs.push('verdict.decision is missing — expected "approve" | "comment" | "request-changes"');
  }
  if (r.readiness !== undefined) {
    const grades = Object.keys(READINESS).join(" | ");
    if (!isObj(r.readiness)) errs.push("readiness must be an object { grade, … }");
    else {
      const rd = r.readiness;
      if (!readinessOf(rd.grade)) errs.push(`readiness.grade "${rd.grade}" is not one of ${grades}`);
      // The card and the published line call string methods on these, so a
      // wrong type or a blank is refused here, by name, before either reads it.
      const text = (v: unknown) => typeof v === "string" && v.trim() !== "";
      for (const k of ["exercised", "unproven", "raiseBy"])
        if (rd[k] !== undefined && !(Array.isArray(rd[k]) && rd[k].every(text)))
          errs.push(`readiness.${k} must be an array of non-empty strings`);
      for (const k of ["couldBreak", "gap"])
        if (rd[k] !== undefined && !text(rd[k])) errs.push(`readiness.${k} must be a non-empty string`);
      if (rd.graders !== undefined && !Array.isArray(rd.graders)) errs.push("readiness.graders must be an array");
      else
        for (const g of rd.graders ?? []) {
          if (!isObj(g) || !text(g.runner)) {
            errs.push("readiness.graders: each entry is an object with a runner");
            continue;
          }
          for (const k of ["model", "reason", "capped", "failed"])
            if (g[k] !== undefined && !text(g[k])) errs.push(`readiness.graders: ${g.runner}'s ${k} must be a non-empty string`);
          // A failed seat gave no grade, whatever its entry carries.
          if (g.failed) continue;
          if (g.grade === undefined) errs.push(`readiness.graders: ${g.runner} has neither a grade nor a failed reason`);
          else if (!readinessOf(g.grade)) errs.push(`readiness.graders: ${g.runner}'s grade "${g.grade}" is not one of ${grades}`);
        }
      // Two rules of the grade a model can forget and a reader cannot see broken:
      // the lowest grader's grade stands, and a grade below high says what raises it.
      const rank = Object.keys(READINESS); // high, medium, low
      const given = (Array.isArray(rd.graders) ? rd.graders : [])
        .filter((g: any) => isObj(g) && !g.failed && readinessOf(g.grade))
        .map((g: any) => rank.indexOf(g.grade));
      if (readinessOf(rd.grade) && given.length && rank.indexOf(rd.grade) !== Math.max(...given))
        errs.push(`readiness.grade "${rd.grade}" is not the lowest grader's ("${rank[Math.max(...given)]}")`);
      if (readinessOf(rd.grade) && rd.grade !== "high" && !(Array.isArray(rd.raiseBy) && rd.raiseBy.length))
        errs.push(`readiness.raiseBy is empty: a "${rd.grade}" grade says what would raise it`);
    }
  }
  if (r.findings !== undefined && !Array.isArray(r.findings)) errs.push("findings must be an array");
  else
    for (const f of r.findings ?? []) {
      const sev = normalizeSeverity(f?.severity);
      if (!SEV_ORDER.includes(sev as Sev))
        errs.push(`finding ${f?.id ?? "(no id)"}: severity "${f?.severity}" is not one of ${SEV_ORDER.join(" | ")}`);
    }
  if (r.triage !== undefined && (!isObj(r.triage) || (r.triage.groups !== undefined && !Array.isArray(r.triage.groups))))
    errs.push("triage must be an object whose groups (if present) is an array");
  if (r.scorecard !== undefined && !Array.isArray(r.scorecard)) errs.push("scorecard must be an array");
  if (r.systemChange !== undefined) {
    if (!isObj(r.systemChange) || !Array.isArray(r.systemChange.primitives))
      errs.push("systemChange must be an object whose primitives is an array");
  }
  if (r.blastRadius !== undefined) {
    if (!isObj(r.blastRadius))
      errs.push("blastRadius must be an object");
    else if (r.blastRadius.safetyFact !== undefined) {
      if (!isObj(r.blastRadius.safetyFact) || typeof r.blastRadius.safetyFact.claim !== "string")
        errs.push("blastRadius.safetyFact must be an object with a string claim");
    } else if (
      r.blastRadius.impact === undefined &&
      r.blastRadius.summary === undefined &&
      !Array.isArray(r.blastRadius.sideEffects) &&
      !Array.isArray(r.blastRadius.cleared)
    ) {
      errs.push("blastRadius must include impact, summary, sideEffects, cleared, or safetyFact");
    }
  }
  return errs;
}

// ---------- constants ----------
const SEV_ORDER: Sev[] = ["critical", "high", "medium", "low", "nitpick"];

// Lenses drift on the one enum everything downstream switches on (field: "nit"
// for "nitpick", which rendered as medium). Unambiguous spellings are mapped;
// anything else is left for validateReport to refuse.
const SEV_ALIASES: Record<string, Sev> = { nit: "nitpick", nitpicks: "nitpick" };
function normalizeSeverity(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const v = value.trim().toLowerCase();
  return SEV_ALIASES[v] ?? v;
}
/** Applies the mechanical normalizations a report needs before anything reads it. */
export function normalizeReport<T extends { findings?: unknown }>(report: T): T {
  if (Array.isArray(report?.findings))
    for (const f of report.findings) if (f && typeof f === "object") f.severity = normalizeSeverity(f.severity);
  return report;
}
const SEV: Record<Sev, { label: string; color: string; dot: string }> = {
  critical: { label: "Critical", color: "var(--danger)", dot: "🔴" },
  high: { label: "High", color: "var(--high)", dot: "🟠" },
  medium: { label: "Medium", color: "var(--warn)", dot: "🟡" },
  low: { label: "Low", color: "var(--info)", dot: "🔵" },
  nitpick: { label: "Nitpick", color: "var(--muted)", dot: "⚪" },
};
const sevDot = (color: string): string =>
  `<span class="sev-dot" style="background:${color}" aria-hidden="true"></span>`;
const RISK: Record<string, string> = { high: "var(--danger)", medium: "var(--warn)", low: "var(--ok)" };
// System-change classification (primitives lens): adds > extends > composes.
const CLASSIFICATION: Record<Classification, { label: string; color: string }> = {
  adds: { label: "Adds", color: "var(--danger)" },
  extends: { label: "Extends", color: "var(--warn)" },
  composes: { label: "Composes", color: "var(--ok)" },
};
// Blast-radius evidence ladder (same names as a finding's verifiedBy) and the
// safety fact's status: proven only when command output or a run settled it.
const EVIDENCE: Record<Evidence, { rung: number; label: string }> = {
  advisory: { rung: 1, label: "asserted" },
  documentation: { rung: 2, label: "documented" },
  skeptic: { rung: 3, label: "traced" },
  mechanical: { rung: 4, label: "command-settled" },
  experiment: { rung: 5, label: "observed" },
};
const FACT_STATUS: Record<FactStatus, { label: string; color: string }> = {
  proven: { label: "Proven", color: "var(--ok)" },
  unproven: { label: "Unproven", color: "var(--warn)" },
  contradicted: { label: "Contradicted", color: "var(--danger)" },
};
const BLAST_IMPACT: Record<BlastImpact, { label: string; color: string }> = {
  contained: { label: "Contained", color: "var(--ok)" },
  "side-effects": { label: "Side effects", color: "var(--warn)" },
  breaking: { label: "Breaking reach", color: "var(--danger)" },
};
const MARK: Record<Mark, { g: string; c: string }> = {
  pass: { g: "✓", c: "var(--ok)" },
  warn: { g: "!", c: "var(--warn)" },
  fail: { g: "✕", c: "var(--danger)" },
  unknown: { g: "?", c: "var(--muted)" },
};
const ZLET = ["Z", "O", "M", "B", "I", "E", "S"];
const VERDICT: Record<string, { label: string; color: string }> = {
  "request-changes": { label: "Request Changes", color: "var(--danger)" },
  comment: { label: "Comment", color: "var(--warn)" },
  approve: { label: "Approve", color: "var(--ok)" },
};

const READINESS: Record<string, { label: string; color: string }> = {
  high: { label: "High", color: "var(--ok)" },
  medium: { label: "Medium", color: "var(--warn)" },
  low: { label: "Low", color: "var(--danger)" },
};
export const readinessOf = (grade: unknown) =>
  typeof grade === "string" && Object.hasOwn(READINESS, grade) ? READINESS[grade] : undefined;

// ---------- helpers ----------
const esc = (s: unknown): string =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// Only allow http(s) URLs into href attributes. esc() prevents attribute breakout
// but not dangerous schemes (javascript:, data:, vbscript:), which stay clickable.
const safeUrl = (u: unknown): string => {
  const s = String(u ?? "").trim();
  return /^https?:\/\//i.test(s) ? s : "";
};

// True when the lenses read a commit other than the PR's head (a merge-forward
// review). Line numbers then describe a tree no pushed commit has, so nothing
// may link a line: the reference stays, the link goes. Shared with publish.ts.
// An abbreviated SHA names the same commit as its full form, as it does for
// reset-workspace.sh.
export const offHead = (m: { headSha?: string; reviewedSha?: string }): boolean =>
  !!m.reviewedSha && !!m.headSha && !m.reviewedSha.startsWith(m.headSha) && !m.headSha.startsWith(m.reviewedSha);

function permalink(m: Meta, file: string, line: number): string {
  if (!file || !m.repo || !m.headSha || offHead(m)) return "";
  const anchor = line > 0 ? `#L${line}` : "";
  return `https://github.com/${m.repo}/blob/${m.headSha}/${file}${anchor}`;
}

function fileRef(m: Meta, file: string, line: number): string {
  if (!file) return "";
  const label = line > 0 ? `${file}:${line}` : file;
  const url = safeUrl(permalink(m, file, line));
  return url
    ? `<a class="ref" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>`
    : `<span class="ref">${esc(label)}</span>`;
}

// ---------- rich content (sanitized HTML + Markdown convenience) ----------
// `evidence`, `suggestion`, and the verdict summary may contain **native HTML +
// inline CSS** (incl. SVG for diagrams) so the agent has real visual expression,
// AND Markdown for convenience. Because that text is derived from an UNTRUSTED diff
// and the report opens in a browser, everything is run through an allowlist
// sanitizer: unknown tags are dropped, dangerous ones (script/style/iframe/…) are
// removed with their content, event handlers and javascript:/remote-url values are
// stripped. So the agent can express anything visual, but nothing can execute.

// ----- HTML sanitizer -----
// Immutable allowlists — typed ReadonlySet so accidental add/delete is a compile error.
const OK_TAGS: ReadonlySet<string> = new Set(
  ("p br hr div span section article aside header footer main nav " +
    "h1 h2 h3 h4 h5 h6 ul ol li dl dt dd blockquote pre code kbd samp var tt " +
    "strong b em i u s del ins mark sub sup small abbr cite q time wbr bdi bdo " +
    "a figure figcaption details summary caption label progress meter " +
    "table thead tbody tfoot tr th td colgroup col " +
    // SVG subset for diagrams (no use/image/foreignObject/script/animate)
    "svg g path rect circle ellipse line polyline polygon text tspan textpath " +
    "defs marker lineargradient radialgradient stop clippath pattern title desc")
    .split(" ")
);
// HTML void elements — emitted self-closing.
const VOID: ReadonlySet<string> = new Set("br hr col wbr".split(" "));
// Elements whose *entire subtree* is discarded (never just unwrapped).
const DROP_TREE: ReadonlySet<string> = new Set(
  ("script style iframe object embed noscript template form input textarea select " +
    "option button link meta base foreignobject use image animate animatetransform " +
    "animatemotion set audio video source track applet param")
    .split(" ")
);
// Global attribute allowlist (lowercased). `href` (on <a>) and data-/aria-* handled separately.
const OK_ATTR: ReadonlySet<string> = new Set(
  ("class id title role style dir lang tabindex colspan rowspan headers scope value max " +
    "datetime cite " +
    // SVG geometry / presentation
    "viewbox xmlns x y x1 y1 x2 y2 cx cy r rx ry d points fill stroke stroke-width " +
    "stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset opacity " +
    "fill-opacity stroke-opacity fill-rule transform text-anchor dominant-baseline " +
    "alignment-baseline font-size font-family font-weight letter-spacing offset " +
    "stop-color stop-opacity gradientunits gradienttransform spreadmethod " +
    "clippathunits patternunits marker-end marker-start marker-mid orient markerwidth " +
    "markerheight refx refy preserveaspectratio patterncontentunits width height")
    .split(" ")
);
const STYLE_BAD = /(url\s*\(|image-set|-webkit-image-set|element\s*\(|expression|javascript:|@import|<|>)/i;
function sanitizeStyle(v: string): string {
  return v
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((decl) => {
      const idx = decl.indexOf(":");
      if (idx < 1) return false;
      const prop = decl.slice(0, idx).trim().toLowerCase();
      const val = decl.slice(idx + 1).trim();
      if (!/^-?[a-z][a-z-]*$/.test(prop)) return false;
      if (/^(behavior|-moz-binding|-o-link|-o-link-source)$/.test(prop)) return false;
      // Block layout-escape: only static/relative positioning stays inside the card.
      if (prop === "position" && !/^(static|relative)$/i.test(val)) return false;
      if (STYLE_BAD.test(val)) return false;
      return true;
    })
    .join("; ");
}
// A value that names a URL: allow only a local SVG fragment `url(#id)`; block remote.
const badGenericVal = (v: string) => /javascript:/i.test(v) || (/url\(/i.test(v) && !/^url\(#[\w-]+\)$/i.test(v.trim()));
function sanitizeAttrs(raw: string, tag: string): string {
  const out: string[] = [];
  const re = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'=<>`]+))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const orig = m[1]; // preserve case so SVG camelCase (viewBox, markerWidth) survives
    const name = orig.toLowerCase();
    let val = m[2] ?? "";
    if (val.startsWith('"') || val.startsWith("'")) val = val.slice(1, -1);
    if (name.startsWith("on")) continue; // never allow event handlers
    if (name === "href") {
      if (tag !== "a") continue;
      const isHash = /^#[\w-]+$/.test(val);
      const u = isHash ? val : safeUrl(val.replace(/&amp;/g, "&"));
      if (u) out.push(isHash ? `href="${esc(u)}"` : `href="${esc(u)}" target="_blank" rel="noopener nofollow"`);
      continue;
    }
    const ok = OK_ATTR.has(name) || /^(data|aria)-[a-z][\w-]*$/.test(name);
    if (!ok) continue;
    if (name === "style") {
      const st = sanitizeStyle(val);
      if (st) out.push(`style="${esc(st)}"`);
      continue;
    }
    if (badGenericVal(val)) continue;
    out.push(val === "" ? orig : `${orig}="${esc(val)}"`);
  }
  return out.length ? " " + out.join(" ") : "";
}
// Turn arbitrary HTML into a safe subset: escape text, allowlist tags+attrs, drop
// dangerous subtrees. The core security guarantee of the rich-content pipeline.
function sanitizeHtml(input: string): string {
  let s = String(input ?? "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "")
    .replace(/<!DOCTYPE[^>]*>/gi, "")
    .replace(/<\?[\s\S]*?\?>/g, "");
  const out: string[] = [];
  const dropStack: string[] = [];
  // Tags this input opened. A closing tag may only close one of these, so finding
  // text can't close the report's own containers and add markup outside its card.
  const open: { name: string; tag: string }[] = [];
  const re = /<\/?([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)\/?>/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    const full = m[0];
    const name = m[1].toLowerCase();
    if (!dropStack.length) out.push(esc(s.slice(last, m.index)));
    last = re.lastIndex;
    const isClose = full.startsWith("</");
    const selfClose = /\/\s*>$/.test(full) || VOID.has(name);
    if (dropStack.length) {
      if (isClose && name === dropStack[dropStack.length - 1]) dropStack.pop();
      else if (!isClose && !selfClose && name === dropStack[dropStack.length - 1]) dropStack.push(name);
      continue; // inside a dropped subtree: emit nothing
    }
    if (DROP_TREE.has(name)) {
      if (!isClose && !selfClose) dropStack.push(name);
      continue;
    }
    if (!OK_TAGS.has(name)) continue; // unknown tag: drop tag, keep inner text
    if (isClose) {
      const at = open.map((t) => t.name).lastIndexOf(name);
      if (at === -1) continue;
      while (open.length > at) out.push(`</${open.pop()!.tag}>`);
      continue;
    }
    out.push(`<${m[1]}${sanitizeAttrs(m[2] || "", name)}${selfClose ? " />" : ">"}`);
    if (!selfClose) open.push({ name, tag: m[1] });
  }
  if (!dropStack.length) out.push(esc(s.slice(last)));
  while (open.length) out.push(`</${open.pop()!.tag}>`);
  return out.join("");
}

// ----- file/line references & code -----
// Source-file extensions we recognise, so a backticked `foo.get` (member access)
// isn't mistaken for a filename while `charge.ts` / `a/b.js:42` are.
const CODE_EXT = new Set(
  ("ts tsx js jsx mjs cjs json jsonc md mdx sql py go rs rb java kt swift c h cc cpp hpp cs php " +
    "css scss sass less html htm vue svelte yml yaml toml ini env sh bash zsh txt lock gradle xml proto graphql prisma")
    .split(" ")
);
function classifyRef(token: string): { path: string; line: number } | null {
  const mm = token.match(/^([\w./@-]+?\.[A-Za-z][\w]{0,9})(?::(\d+)(?:-\d+)?)?$/);
  if (!mm) return null;
  const path = mm[1];
  const ext = (path.split(".").pop() || "").toLowerCase();
  const isFile = !!mm[2] || path.includes("/") || CODE_EXT.has(ext);
  return isFile ? { path, line: mm[2] ? parseInt(mm[2], 10) : 0 } : null;
}
// Render backtick content: a file/line ref (linked, blue) or an inline code chip.
// `content` is ALREADY html-escaped. Result is trusted (bypasses the sanitizer).
function inlineCode(escaped: string, m: Meta): string {
  const ref = classifyRef(escaped);
  if (ref) {
    const ln = ref.line > 0 ? `<span class="ln">:${ref.line}</span>` : "";
    const url = ref.path.includes("/") ? safeUrl(permalink(m, ref.path, ref.line)) : "";
    const label = `${ref.path.split("/").pop()}${ln}`;
    return url
      ? `<a class="md-file" href="${esc(url)}" target="_blank" rel="noopener" title="${esc(ref.path)}">${label}</a>`
      : `<span class="md-file" title="${esc(ref.path)}">${label}</span>`;
  }
  return `<code class="md-code">${escaped}</code>`;
}
function codeBlock(escapedCode: string, lang: string): string {
  if (lang === "diff") {
    const rows = escapedCode
      .split("\n")
      .map((l) => {
        const cls = l.startsWith("+") ? "diff-add" : l.startsWith("-") ? "diff-del" : l.startsWith("@@") ? "diff-hunk" : "";
        return `<span class="dl ${cls}">${l || " "}</span>`;
      })
      // No "\n" separator: the spans are display:block, so a literal newline inside
      // the white-space:pre <code> would render as an extra blank (unstyled) line.
      .join("");
    return `<pre class="md-pre md-diff"><code>${rows}</code></pre>`;
  }
  const tag = lang ? ` data-lang="${esc(lang)}"` : "";
  return `<pre class="md-pre"${tag}><code>${escapedCode}</code></pre>`;
}

// ----- Markdown convenience layer -----
// Emits HTML tags WITHOUT escaping so author raw HTML survives to the sanitizer.
// Code (fenced + inline) is tokenized out via `tok` and reinserted post-sanitize.
type Tok = (html: string) => string;
const isTableSep = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(l);
const splitRow = (l: string) =>
  l.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());

function mdInlineFmt(raw: string, m: Meta, tok: Tok): string {
  return raw
    .split("`")
    .map((seg, i) => {
      if (i % 2 === 1) return tok(inlineCode(esc(seg), m)); // code span: escaped + protected
      let out = seg.replace(/\*\*([^*]+)\*\*/g, (_x, c) => `<strong>${c}</strong>`);
      out = out.replace(/\*([^*\n]+)\*/g, (_x, c) => `<em>${c}</em>`);
      out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_x, t, u) => {
        const s = String(u);
        if (/^#[\w-]+$/.test(s)) return `<a href="${esc(s)}">${t}</a>`;
        return safeUrl(s) ? `<a href="${safeUrl(s)}">${t}</a>` : `[${t}](${u})`;
      });
      return out;
    })
    .join("");
}

// End index (exclusive) of a raw HTML block starting at `start`. Tracks the depth of
// the block's root tag so a multi-line diagram/figure with INTERNAL BLANK LINES and
// nested same-name tags (e.g. `<div class="cols"><div>…</div></div>`) is captured
// verbatim instead of being split at the first blank line.
function endOfHtmlBlock(lines: string[], start: number): number {
  const open = lines[start].match(/^\s*<([a-zA-Z][\w:-]*)/);
  const root = open ? open[1].toLowerCase() : "";
  // Closing tag, void root, or unparseable start: fall back to blank-line delimiting.
  if (!root || VOID.has(root) || /^\s*<\//.test(lines[start])) {
    let j = start;
    while (j < lines.length && !/^\s*$/.test(lines[j])) j++;
    return j;
  }
  const openRe = new RegExp(`<${root}(?=[\\s/>])`, "gi");
  const closeRe = new RegExp(`</${root}(?=[\\s>])`, "gi");
  const selfRe = new RegExp(`<${root}\\b[^>]*/>`, "gi");
  let depth = 0;
  let j = start;
  do {
    const l = lines[j++];
    depth += (l.match(openRe) || []).length - (l.match(selfRe) || []).length - (l.match(closeRe) || []).length;
  } while (j < lines.length && depth > 0);
  return j;
}

function mdToHtml(text: string, m: Meta, tok: Tok): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let i = 0;
  const blank = (l: string) => /^\s*$/.test(l);
  const table = (n: number) => !!lines[n] && lines[n].includes("|") && n + 1 < lines.length && isTableSep(lines[n + 1]);
  const htmlBlock = (l: string) => /^\s*<\/?[a-zA-Z][\w:-]*(\s|>|\/>|$)/.test(l);
  const startsBlock = (n: number) =>
    /^\s*```/.test(lines[n]) ||
    /^#{1,3}\s/.test(lines[n]) ||
    /^\s*[-*]\s+/.test(lines[n]) ||
    /^\s*\d+\.\s+/.test(lines[n]) ||
    table(n) ||
    htmlBlock(lines[n]);
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^\s*```(\w+)?\s*$/);
    if (fence) {
      const lang = (fence[1] || "").toLowerCase();
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(tok(codeBlock(esc(buf.join("\n")), lang)));
      continue;
    }
    if (htmlBlock(line)) {
      // Author raw HTML block — passes through verbatim to the sanitizer (no md inside).
      // Consume the whole element (incl. internal blank lines) so diagrams stay intact.
      const end = endOfHtmlBlock(lines, i);
      out.push(lines.slice(i, end).join("\n"));
      i = end;
      continue;
    }
    if (table(i)) {
      const head = splitRow(line).map((c) => `<th>${mdInlineFmt(c, m, tok)}</th>`).join("");
      i += 2;
      const body: string[] = [];
      while (i < lines.length && lines[i].includes("|") && !blank(lines[i]))
        body.push(`<tr>${splitRow(lines[i++]).map((c) => `<td>${mdInlineFmt(c, m, tok)}</td>`).join("")}</tr>`);
      out.push(`<table class="md-table"><thead><tr>${head}</tr></thead><tbody>${body.join("")}</tbody></table>`);
      continue;
    }
    const h = line.match(/^(#{1,3})\s+(.*)$/);
    if (h) {
      out.push(`<div class="md-h md-h${h[1].length}">${mdInlineFmt(h[2], m, tok)}</div>`);
      i++;
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i]))
        items.push(`<li>${mdInlineFmt(lines[i++].replace(/^\s*[-*]\s+/, ""), m, tok)}</li>`);
      out.push(`<ul class="md-list">${items.join("")}</ul>`);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i]))
        items.push(`<li>${mdInlineFmt(lines[i++].replace(/^\s*\d+\.\s+/, ""), m, tok)}</li>`);
      out.push(`<ol class="md-list">${items.join("")}</ol>`);
      continue;
    }
    if (blank(line)) {
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && !blank(lines[i]) && !startsBlock(i)) para.push(lines[i++]);
    out.push(`<p>${mdInlineFmt(para.join(" "), m, tok)}</p>`);
  }
  return out.join("\n");
}

function withTokens(fn: (tok: Tok) => string): string {
  const store: string[] = [];
  const html = fn((h) => `\uE000${store.push(h) - 1}\uE001`);
  return sanitizeHtml(html).replace(/\uE000(\d+)\uE001/g, (_x, n) => store[Number(n)] ?? "");
}
// Block-level field: Markdown + author HTML/SVG, sanitized. Pass `m` for permalinks.
function renderRich(src: unknown, m: Meta = {}): string {
  const text = String(src ?? "");
  return text.trim() ? withTokens((tok) => mdToHtml(text, m, tok)) : "";
}
// Inline field (table cells, notes): inline Markdown + author HTML, sanitized.
function renderInline(src: unknown, m: Meta = {}): string {
  const text = String(src ?? "");
  return text.trim() ? withTokens((tok) => mdInlineFmt(text, m, tok)) : "";
}

// ---------- section taxonomy ----------
// Which report section a finding belongs to, keyed by lens. Drives the
// composition breakdown, section anchors, and per-section counts.
type SectionKey = "findings" | "conventions" | "tests" | "preflight" | "deps";
const SECTIONS: Record<SectionKey, { label: string; anchor: string; tag: string; desc: string }> = {
  findings: { label: "Findings", anchor: "findings", tag: "", desc: "code issues & bugs" },
  conventions: { label: "Conventions", anchor: "conventions", tag: "CRAFT", desc: "convention & craft issues" },
  tests: { label: "Test gaps", anchor: "tests", tag: "ZOMBIES", desc: "missing high-value tests" },
  preflight: { label: "Preflight", anchor: "preflight", tag: "before merge", desc: "deploy checklist items" },
  deps: { label: "Dependencies", anchor: "deps", tag: "WARM", desc: "new / upgraded packages" },
};
// Lens → section. Unlisted lenses (first-five, intent, …) fall back to "findings",
// so adding a new lens's section is a one-line change here.
const LENS_SECTION: Record<string, SectionKey> = {
  warm: "deps",
  zombies: "tests",
  preflight: "preflight",
  conventions: "conventions",
};
const sectionOf = (f: Finding): SectionKey => LENS_SECTION[f.lens] ?? "findings";

// Compact inline overview bar: severity pills on the left, jump links to
// non-empty sections on the right — keeps Summary, System change, and Blast
// radius above the fold instead of burying them under dashboard charts.
function statsBar(r: Report, counts: Record<Sev, number>): string {
  const total = r.findings.length;
  const sevPills = SEV_ORDER.filter((s) => counts[s] > 0)
    .map(
      (s) =>
        `<span class="stat-pill" style="--sc:${SEV[s].color}">${sevDot(SEV[s].color)}<b>${counts[s]}</b> ${SEV[s].label.toLowerCase()}</span>`
    )
    .join("");
  const sevPart = sevPills
    ? `<div class="stat-sevs"><span class="stat-total"><b>${total}</b> finding${total === 1 ? "" : "s"}</span>${sevPills}</div>`
    : `<div class="stat-sevs"><span class="stat-total stat-clean">✓ 0 findings</span></div>`;

  const jumps = (Object.keys(SECTIONS) as SectionKey[])
    .map((key) => {
      const meta = SECTIONS[key];
      const n = r.findings.filter((f) => sectionOf(f) === key && !f.folded).length;
      if (!n) return "";
      return `<a class="stat-jump" href="#${meta.anchor}">${meta.label} <span>${n}</span></a>`;
    })
    .filter(Boolean)
    .join("");

  return `<nav class="stats-bar" aria-label="Review summary">${sevPart}${
    jumps ? `<div class="stat-jumps">${jumps}</div>` : ""
  }</nav>`;
}

// small pill showing a section's finding count next to its <h2>
const countBadge = (n: number): string =>
  `<span class="head-count"${n ? "" : ` data-zero="1"`}>${n}</span>`;

function zombiesMatrix(findings: Finding[], groups: any[]): string {
  const zf = findings.filter((f) => f.lens === "zombies" && !f.folded);
  if (!zf.length) return "";
  const areas = groups.length
    ? groups.map((g) => g.name)
    : [...new Set(zf.map((f) => f.featureArea || "General"))];
  const cell = (area: string, letter: string) => {
    const hits = zf.filter(
      (f) => (f.featureArea || "General") === area && (f.zombiesLetter || "").toUpperCase() === letter
    );
    if (!hits.length) return `<td class="zc"></td>`;
    const partial = hits.some((h) => h.partial);
    return `<td class="zc zc-on${partial ? " zc-partial" : ""}" title="${esc(
      hits.map((h) => h.title).join("; ")
    )}">${hits.length}</td>`;
  };
  return `<table class="zmatrix">
    <thead><tr><th>Feature area</th>${ZLET.map((l) => `<th title="${zName(l)}">${l}</th>`).join("")}</tr></thead>
    <tbody>${areas
      .map((a) => `<tr><td class="zarea">${esc(a)}</td>${ZLET.map((l) => cell(a, l)).join("")}</tr>`)
      .join("")}</tbody></table>
    <p class="matrix-key">Cells show suggested tests per category. <span class="zc-partial-key"></span> = partial coverage exists.</p>`;
}
const zName = (l: string) =>
  ({ Z: "Zero", O: "One", M: "Many", B: "Boundaries", I: "Interface", E: "Exceptions", S: "Simple" }[l] ?? l);
const zDesc: Record<string, string> = {
  Z: "absent / empty inputs",
  O: "single input, happy path",
  M: "multiples, ordering, concurrency",
  B: "limits & off-by-one",
  I: "public API contract & return types",
  E: "failures, invalid or expired state",
  S: "everyday paths real users follow",
};

function zombiesKey(): string {
  return `<dl class="zkey">${ZLET.map(
    (l) => `<div class="zkey-item"><dt>${l}</dt><dd><b>${zName(l)}</b> — ${esc(zDesc[l])}</dd></div>`
  ).join("")}</dl>`;
}

// ---------- sections ----------
function verdictBadge(r: Report): string {
  const v = r.verdict;
  const meta = VERDICT[v.decision] ?? { label: v.decision, color: "#8b8d98" };
  const grade = readinessOf(r.readiness?.grade);
  return `<div class="verdict" style="--vc:${meta.color}">
    <span class="verdict-label">${esc(meta.label)}</span>
    ${grade ? `<span class="verdict-readiness">Merge readiness: ${esc(grade.label)}</span>` : ""}
  </div>`;
}

// Merge readiness (Phase 3.6): how far the change can be trusted once merged,
// built from what the run exercised. The verdict says what the review found;
// this says what stands behind a change even when the review found nothing.
function readinessCard(r: Report): string {
  const rd = r.readiness;
  const m = r.meta;
  const g = readinessOf(rd?.grade);
  if (!rd || !g) return "";
  const list = (title: string, cls: string, mark: string, items?: string[]) =>
    items?.length
      ? `<div class="rd-col"><h3>${title}</h3><ul class="rd-list ${cls}">${items
          .map((i) => `<li><span class="rd-mark">${mark}</span><span>${renderInline(i, m)}</span></li>`)
          .join("")}</ul></div>`
      : "";
  const graders = (rd.graders ?? [])
    .map((x) => {
      const who = `${esc(x.runner)}${x.model ? ` · ${esc(x.model)}` : ""}`;
      const xg = readinessOf(x.grade);
      const said = x.failed
        ? `<span class="rd-failed">no grade — ${renderInline(x.failed, m)}</span>`
        : `<span class="sc-pill" style="--pc:${xg?.color ?? "var(--muted)"}">${esc(xg?.label ?? "?")}</span>${
            x.reason ? `<span class="rd-why">${renderInline(x.reason, m)}</span>` : ""
          }${x.capped ? `<span class="rd-capped">capped: ${renderInline(x.capped, m)}</span>` : ""}`;
      return `<li><span class="rd-who">${who}</span>${said}</li>`;
    })
    .join("");
  return `<section class="card rd-card" style="--pc:${g.color}"><h2>Merge readiness
    <span class="sc-pill" style="--pc:${g.color}">${esc(g.label)}</span>
    <span class="head-total">how likely this is to break after merge, from what was run</span></h2>
    ${rd.couldBreak ? `<p class="rd-break"><b>What it could break.</b> ${renderInline(rd.couldBreak, m)}</p>` : ""}
    <div class="rd-cols">${list("Exercised", "rd-ok", "✓", rd.exercised)}${list("Not proven", "rd-open", "○", rd.unproven)}${list(
      "Would raise it",
      "rd-next",
      "→",
      rd.raiseBy
    )}</div>
    ${graders ? `<ul class="rd-graders">${graders}</ul>` : ""}
    ${rd.gap ? `<p class="rd-gap"><b>Why the graders differ.</b> ${renderInline(rd.gap, m)}</p>` : ""}
  </section>`;
}

// System change (primitives lens): plain-language summary of how the system
// changes, an explicit primitive duplication check, and the touched/added
// primitives. Keeps satisfied invariants quiet and distinguishes newly mapped
// primitives from unmapped ones.
function systemChangeCard(r: Report): string {
  const sc = r.systemChange;
  if (!sc) return "";
  const m = r.meta;
  const prims = Array.isArray(sc.primitives) ? sc.primitives : [];
  const added = Array.isArray(sc.added) ? sc.added : [];
  const order: Classification[] = ["adds", "extends", "composes"];

  // Overall classification is never weaker than what is actually in the lists.
  const worstRank = Math.min(
    sc.overall && order.includes(sc.overall) ? order.indexOf(sc.overall) : 2,
    added.length ? 0 : 2,
    ...prims.map((p) => (order.includes(p.classification) ? order.indexOf(p.classification) : 2))
  );
  const overallKey = order[worstRank] ?? "composes";
  const overall = CLASSIFICATION[overallKey];

  const pillLabel: Record<Classification, string> = {
    composes: "Uses",
    extends: "Extends",
    adds: "Adds",
  };
  const pill = (c: Classification, labelOverride?: string) => {
    const k = CLASSIFICATION[c] ?? CLASSIFICATION.composes;
    return `<span class="sc-pill" style="--pc:${k.color}">${esc(labelOverride ?? pillLabel[c] ?? k.label)}</span>`;
  };

  // Explicit duplication check — prefer lens-authored check, else infer cleanly from findings.
  const dupFindings = r.findings.filter(
    (f) => f.lens === "primitives" && /re-?declared|duplicat/i.test(f.category || "")
  );
  const dup = sc.duplicationCheck ?? {
    status: dupFindings.length ? ("duplicated" as const) : ("clean" as const),
    summary: dupFindings.length
      ? `${dupFindings.length} existing primitive${dupFindings.length === 1 ? "" : "s"} re-declared inline instead of reused.`
      : "No duplicate primitives detected — existing domain shapes are reused.",
    duplicates: dupFindings.map((f) => f.title),
  };
  const dupClean = dup.status !== "duplicated";
  const dupList =
    !dupClean && dup.duplicates?.length
      ? `<ul class="sc-dup-list">${dup.duplicates.map((d) => `<li>${renderInline(d, m)}</li>`).join("")}</ul>`
      : "";
  const dupBanner = `<div class="sc-dup ${dupClean ? "sc-dup-ok" : "sc-dup-bad"}">
    <div class="sc-dup-head">${dupClean ? "✓ No duplicate primitives" : "⚠ Duplicates an existing primitive"}</div>
    ${dup.summary ? `<div class="sc-dup-text">${renderInline(dup.summary, m)}</div>` : ""}${dupList}
  </div>`;

  const renderFiles = (files?: string[]) => {
    if (!files?.length) return "";
    const joined = files.map(esc).join(" · ");
    if (files.length <= 2) return `<div class="sc-files-line">${joined}</div>`;
    return `<details class="sc-files-fold"><summary>${files.length} files</summary><div class="sc-files-line">${joined}</div></details>`;
  };

  const rows = [...prims]
    .sort((a, b) => order.indexOf(a.classification) - order.indexOf(b.classification))
    .map((p) => {
      // A list that is not an array is dropped, never spread: a bare string
      // would become one line per character.
      const list = (v: unknown): string[] => (Array.isArray(v) ? v : []);
      const violated = list(p.invariantsViolated)
        .map((i) => `<li class="sc-inv sc-inv-warn">⚠ ${esc(i)}</li>`)
        .join("");
      // An unenforced invariant is one the map marks `prose only`: the lens read
      // the diff against it and nothing else would have failed, so it must not
      // look as settled as one a test holds.
      const broken = new Set(list(p.invariantsViolated));
      const unenforced = new Set(list(p.invariantsUnenforced).filter((i) => !broken.has(i)));
      const touched = [...new Set([...list(p.invariantsTouched), ...unenforced])]
        .filter((i) => !broken.has(i))
        .map((i) =>
          unenforced.has(i)
            ? `<li class="sc-inv sc-inv-open">○ Upheld by reading only, nothing enforces it: ${esc(i)}</li>`
            : `<li class="sc-inv sc-inv-ok">✓ Checked invariant: ${esc(i)}</li>`
        )
        .join("");
      return `<div class="sc-row" style="--pc:${(CLASSIFICATION[p.classification] ?? CLASSIFICATION.composes).color}">
        <div class="sc-head">${pill(p.classification)}<span class="sc-name">${esc(p.name || p.id)}</span>
          ${p.area ? `<span class="comp-tag">${esc(p.area)}</span>` : ""}</div>
        ${p.note ? `<div class="sc-note">${renderInline(p.note, m)}</div>` : ""}
        ${violated || touched ? `<ul class="sc-invs">${violated}${touched}</ul>` : ""}
        ${renderFiles(p.files)}
      </div>`;
    })
    .join("");

  // Split new primitives into mapped (informational) vs unmapped (warning).
  const hasUnmappedFinding = r.findings.some(
    (f) => f.lens === "primitives" && /unmapped/i.test(f.category || "")
  );
  const isMapped = (a: { mapped?: boolean }) =>
    a.mapped !== undefined ? a.mapped : sc.mapUpdated === true && !hasUnmappedFinding;
  const mappedAdded = added.filter(isMapped);
  const unmappedAdded = added.filter((a) => !isMapped(a));

  const mappedAddedBlock = mappedAdded.length
    ? `<div class="sc-added sc-added-mapped"><div class="sc-added-head sc-added-head-ok">New primitives (mapped in this PR)</div><div class="sc-list">
       ${mappedAdded
         .map(
           (a) => `<div class="sc-row" style="--pc:var(--info)">
             <div class="sc-head"><span class="sc-pill" style="--pc:var(--info)">New · mapped</span><span class="sc-name">${esc(a.name)}</span></div>
             ${a.note ? `<div class="sc-note">${renderInline(a.note, m)}</div>` : ""}
             ${renderFiles(a.files)}</div>`
         )
         .join("")}</div></div>`
    : "";

  const unmappedAddedBlock = unmappedAdded.length
    ? `<div class="sc-added"><div class="sc-added-head">⚠ New primitives not in the map</div><div class="sc-list sc-list-warn">
       ${unmappedAdded
         .map(
           (a) => `<div class="sc-row" style="--pc:${CLASSIFICATION.adds.color}">
             <div class="sc-head">${pill("adds", "Adds · unmapped")}<span class="sc-name">${esc(a.name)}</span></div>
             ${a.note ? `<div class="sc-note">${renderInline(a.note, m)}</div>` : ""}
             ${renderFiles(a.files)}</div>`
         )
         .join("")}</div></div>`
    : "";

  const mapBadge =
    sc.mapUpdated === undefined
      ? ""
      : sc.mapUpdated
        ? `<span class="chip chip-ok">map updated</span>`
        : prims.some((p) => p.classification !== "composes") || unmappedAdded.length
          ? `<span class="chip sc-stale">map NOT updated</span>`
          : "";

  const primList = rows ? `<div class="sc-list">${rows}</div>` : "";
  const body =
    prims.length || added.length
      ? `${primList}${mappedAddedBlock}${unmappedAddedBlock}`
      : `<div class="empty">No mapped primitive touched — the change stays outside existing system primitives.</div>`;

  return `<section class="card"><h2>System change
    <span class="sc-pill sc-overall" style="--pc:${overall.color}">${overall.label}</span>
    ${mapBadge}
    ${sc.mapPath ? `<span class="head-total">${esc(sc.mapPath)}</span>` : ""}</h2>
    ${sc.summary ? `<p class="sc-summary">${renderInline(sc.summary, m)}</p>` : ""}
    ${dupBanner}
    ${body}</section>`;
}

// Classes (Phase 4's class mark): the findings the repo will make again unless
// something stops it — several sites in one diff, a rule resting on prose, or a
// defect a past review already found. Listed in one place because the reader
// who decides what to harden has not read the code; the agent that did has.
function classesCard(r: Report): string {
  const classes = r.findings.filter(isClass);
  if (!classes.length) return "";
  const m = r.meta;
  const items = classes
    .map((f) => {
      const sev = SEV[f.severity] ?? SEV.medium;
      return `<li><a class="cls-title" href="#f-${esc(f.id)}">${sevDot(sev.color)}<span>${esc(f.title)}</span></a>${
        f.file ? `<span class="cls-where">${fileRef(m, f.file, f.line)}</span>` : ""
      }<span class="cls-why">${renderInline(f.classEvidence, m)}</span></li>`;
    })
    .join("");
  return `<section class="card cls-card"><h2>Classes
    <span class="head-total">${classes.length} to fix as a class, not an instance</span></h2>
    <ul class="cls-list">${items}</ul></section>`;
}

// Blast radius (blast-radius lens): answers whether this PR affects parts of
// the system outside its stated goal in an unintended way. Unintended effects
// lead the card; cleared checks and any optional runtime assumption/probe stay
// collapsed unless contradicted.
function blastRadiusCard(r: Report): string {
  const br = r.blastRadius;
  if (!br) return "";
  const m = r.meta;
  const sf = br.safetyFact;
  const sfContradicted = sf?.status === "contradicted";
  const risks = r.findings.filter((f) => f.lens === "blast-radius");
  const sideEffects = Array.isArray(br.sideEffects) ? br.sideEffects : [];
  const linkedFindingIds = new Set(sideEffects.map((s) => s.findingId).filter(Boolean));
  const extraRisks = risks.filter((f) => !linkedFindingIds.has(f.id));
  const totalEffects = sideEffects.length + extraRisks.length;

  // Collateral impact headline: Contained | Side effects | Breaking reach.
  const derivedImpact: BlastImpact = sfContradicted
    ? "breaking"
    : br.impact && br.impact in BLAST_IMPACT
      ? br.impact
      : risks.some((f) => f.severity === "critical" || f.severity === "high") ||
          sideEffects.some((s) => s.severity === "high")
        ? "breaking"
        : totalEffects > 0
          ? "side-effects"
          : "contained";
  const impact = BLAST_IMPACT[derivedImpact];

  const effectItems = [
    ...sideEffects.map((s) => {
      const sev = SEV[(s.severity ?? "medium") as Sev] ?? SEV.medium;
      const link = s.findingId ? ` <a class="br-link" href="#f-${esc(s.findingId)}">details ↓</a>` : "";
      return `<li><span class="br-effect-area">${sevDot(sev.color)}<b>${esc(s.area)}</b></span> — ${renderInline(s.effect, m)}${link}</li>`;
    }),
    ...extraRisks.map((f) => {
      const sev = SEV[f.severity] ?? SEV.medium;
      return `<li><a class="br-risk-link" href="#f-${esc(f.id)}">${sevDot(sev.color)}<span>${esc(f.title)}</span></a>${
        f.likelihood ? `<span class="br-like">likelihood ${esc(f.likelihood)}</span>` : ""
      }</li>`;
    }),
  ];

  const effectsBlock = effectItems.length
    ? `<div class="br-effects"><div class="br-tag">Unintended effects &amp; open risks</div><ul class="br-list">${effectItems.join("")}</ul></div>`
    : `<div class="br-contained">✓ No unintended effects on existing system behavior.</div>`;

  // Safety fact / runtime assumption: loud when contradicted, collapsed otherwise.
  let factBlock = "";
  if (sf?.claim) {
    const status = FACT_STATUS[(sf.status ?? "unproven") as FactStatus] ?? FACT_STATUS.unproven;
    const ev = EVIDENCE[(sf.evidence ?? "advisory") as Evidence] ?? EVIDENCE.advisory;
    const ladder = [1, 2, 3, 4, 5]
      .map((n) => `<span class="br-rung${n <= ev.rung ? " br-rung-on" : ""}"></span>`)
      .join("");
    const inner = `<div class="br-fact" style="--pc:${status.color}">
      <div class="br-fact-head"><span class="br-tag">Verification assumption${
        sfContradicted ? ` <span class="sc-pill sc-pill-sm" style="--pc:${status.color}">${status.label}</span>` : ""
      }</span>
        <span class="br-ladder" title="evidence rung ${ev.rung} of 5 — ${esc(ev.label)}">${ladder}<span class="br-rung-lbl">${esc(ev.label)}</span></span></div>
      <div class="br-claim">${renderInline(sf.claim, m)}</div>
      ${sf.proof ? `<div class="br-proof md">${renderRich(sf.proof, m)}</div>` : ""}
      ${sf.probe ? `<div class="pf-verify"><span class="pf-verify-tag">probe</span><code>${esc(sf.probe)}</code></div>` : ""}
    </div>`;
    factBlock = sfContradicted
      ? inner
      : `<details class="br-details"><summary>Verification assumption <span class="sc-pill sc-pill-sm" style="--pc:${status.color}">${status.label}</span> <span class="br-det-hint">${esc(ev.label)}</span></summary>${inner}</details>`;
  }

  const cleared = Array.isArray(br.cleared) ? br.cleared : [];
  const clearedBlock = cleared.length
    ? `<details class="br-details"><summary>Checked &amp; unaffected <span class="head-count">${cleared.length}</span></summary>
        <ul class="br-list br-cleared">${cleared
          .map(
            (c) =>
              `<li>✓ <b>${renderInline(c.what, m)}</b>${c.how ? `<span class="br-how">${renderInline(c.how, m)}</span>` : ""}</li>`
          )
          .join("")}</ul></details>`
    : "";

  const headerMeta = `${totalEffects ? `${totalEffects} unintended effect${totalEffects === 1 ? "" : "s"}` : "no unintended effects"}${
    cleared.length ? ` · ${cleared.length} checked &amp; unaffected` : ""
  }`;

  return `<section class="card br-card"><h2>Blast radius
    <span class="sc-pill" style="--pc:${impact.color}">${impact.label}</span>
    <span class="head-total">${headerMeta}</span></h2>
    ${br.summary ? `<p class="br-summary">${renderInline(br.summary, m)}</p>` : ""}
    ${sfContradicted ? factBlock : ""}
    ${effectsBlock}
    ${clearedBlock}
    ${!sfContradicted ? factBlock : ""}
    ${br.preMerge ? `<div class="br-premerge"><span class="br-tag">Before merge</span>${renderInline(br.preMerge, m)}</div>` : ""}
  </section>`;
}

function findingCard(m: Meta, f: Finding): string {
  const s = SEV[f.severity] ?? SEV.medium;
  const badges = [
    `<span class="chip chip-sev" style="--cc:${s.color}">${sevDot(s.color)}${s.label}</span>`,
    `<span class="chip chip-lens">${esc(f.lens)}</span>`,
    f.category ? `<span class="chip chip-cat">${esc(f.category)}</span>` : "",
    f.verified ? `<span class="chip chip-ok">✓ verified</span>` : "",
    // blast-radius lens: how likely the condition is to occur in production
    f.likelihood ? `<span class="chip chip-like">likelihood ${esc(f.likelihood)}</span>` : "",
    // origin chip on holistic, interrogate, and panel runs (source absent otherwise)
    f.source && f.source !== "lenses" ? `<span class="chip chip-src">${esc(f.source)}</span>` : "",
    f.locations?.length ? `<span class="chip chip-group">×${f.locations.length} occurrences</span>` : "",
    // Phase 4 class mark: the fix phase hardens this one, not just patches it
    isClass(f) ? `<span class="chip chip-class">class</span>` : "",
    // linked chip when /review-issues filed this finding as a review-debt issue
    f.trackedIssue && safeUrl(f.trackedIssue)
      ? `<a class="chip chip-tracked" href="${esc(safeUrl(f.trackedIssue))}" target="_blank" rel="noopener">tracked ↗</a>`
      : "",
  ].join("");
  // A grouped finding (arbiter swarm-collapse) lists every occurrence, each with
  // its optional one-line per-site note (the site-specific gap/fix).
  const locations = f.locations?.length
    ? `<ul class="loc-list">${f.locations
        .map(
          (l) =>
            `<li>${fileRef(m, l.file, l.line)}${
              l.note ? `<span class="loc-note">${renderInline(l.note, m)}</span>` : ""
            }</li>`
        )
        .join("")}</ul>`
    : "";
  // id anchor so external links (e.g. publish.ts's PR comments) can deep-link a finding
  return `<article class="finding" id="f-${esc(f.id)}" style="--sc:${s.color}">
    <header class="finding-head">
      <div class="chips">${badges}</div>
      ${f.file ? `<div class="finding-ref">${fileRef(m, f.file, f.line)}</div>` : ""}
    </header>
    <h4 class="finding-title">${esc(f.title)}</h4>
    ${f.rule ? `<div class="finding-rule"><span class="rule-tag">Rule</span>${renderInline(f.rule, m)}</div>` : ""}${
      f.regradeNote
        ? `<div class="finding-regrade"><span class="regrade-tag">Regraded</span>${renderInline(f.regradeNote, m)}</div>`
        : ""
    }${
      isClass(f)
        ? `<div class="finding-class"><span class="class-tag">Class</span>${renderInline(f.classEvidence, m)}</div>`
        : ""
    }${locations}
    ${f.evidence ? `<div class="finding-evidence md">${renderRich(f.evidence, m)}</div>` : ""}
    ${
      f.suggestion
        ? `<div class="finding-fix"><div class="fix-tag">Fix</div><div class="md">${renderRich(f.suggestion, m)}</div></div>`
        : ""
    }${
      f.repro
        ? `
    <div class="repro"><div class="pf-verify"><span class="pf-verify-tag">repro</span><code>${esc(f.repro)}</code></div>${
      f.observed ? `<pre class="repro-out"><code>${esc(f.observed)}</code></pre>` : ""
    }${f.expected ? `<div class="repro-expected"><span class="repro-lbl">expected</span>${esc(f.expected)}</div>` : ""}${
      f.patch ? `<details class="repro-patch"><summary>repro patch</summary><pre><code>${esc(f.patch)}</code></pre></details>` : ""
    }</div>`
        : ""
    }${
      f.verifiable
        ? `
    <div class="pf-verify"><span class="pf-verify-tag">verify</span><code>${esc(f.verifiable)}</code></div>`
        : ""
    }
  </article>`;
}

// Group findings by severity (high → low) and render each non-empty tier as a
// list of finding cards. Shared by the Findings and Conventions sections, which
// differ only in their heading and empty-state copy.
function severityGroups(m: Meta, findings: Finding[]): string {
  return SEV_ORDER.map((sev) => {
    const group = findings.filter((f) => f.severity === sev);
    if (!group.length) return "";
    return `<div class="sev-group">
      <h3 class="sev-head" style="--sc:${SEV[sev].color}">${sevDot(SEV[sev].color)}${SEV[sev].label}
        <span class="count">${group.length}</span></h3>
      ${group.map((f) => findingCard(m, f)).join("")}
    </div>`;
  }).join("");
}

function findingsSection(m: Meta, findings: Finding[]): string {
  // only findings that belong in this section (first-five, intent, seams, …);
  // folded findings render in the collapsed "More findings" section instead
  const core = findings.filter((f) => sectionOf(f) === "findings" && !f.folded);
  const body = !core.length
    ? `<p class="empty">✅ No code-quality findings — no bugs, unsafe inputs, or mismatched intent surfaced.</p>`
    : severityGroups(m, core);
  return `<section id="findings" class="card"><h2>Findings ${countBadge(core.length)}</h2>${body}</section>`;
}

const SCORE: Record<ScoreStatus, { g: string; c: string; label: string }> = {
  pass: { g: "✓", c: "var(--ok)", label: "conforms" },
  warn: { g: "!", c: "var(--warn)", label: "minor issues" },
  fail: { g: "✕", c: "var(--danger)", label: "violations" },
  na: { g: "–", c: "#8b8d98", label: "not applicable" },
};

// Per-area conventions / tech-stack conformance grid. Only rendered when the
// conventions lens supplied a scorecard.
function scorecardCard(r: Report): string {
  const items = Array.isArray(r.scorecard) ? r.scorecard : [];
  if (!items.length) return "";
  const cells = items
    .map((it) => {
      const s = SCORE[it.status] ?? SCORE.na;
      return `<div class="score-cell" style="--sq:${s.c}">
        <div class="score-head"><span class="score-mark">${s.g}</span>
          <span class="score-area">${esc(it.area)}</span></div>
        <div class="score-note">${renderInline(it.note, r.meta)}</div>
      </div>`;
    })
    .join("");
  return `<section class="card"><h2>Conventions &amp; stack conformance
    <span class="section-tag">CRAFT</span></h2>
    <div class="scorecard">${cells}</div></section>`;
}

function conventionsSection(m: Meta, findings: Finding[]): string {
  const conv = findings.filter((f) => sectionOf(f) === "conventions" && !f.folded);
  if (!conv.length) return "";
  const head = `<h2>Conventions ${countBadge(conv.length)} <span class="section-tag">CRAFT</span></h2>`;
  return `<section id="conventions" class="card">${head}${severityGroups(m, conv)}</section>`;
}

function dependencySection(m: Meta, findings: Finding[]): string {
  const deps = findings.filter((f) => f.lens === "warm" && !f.folded);
  if (!deps.length) return "";
  const head = `<h2>Dependencies ${countBadge(deps.length)} <span class="section-tag">WARM</span></h2>`;
  const mk = (x?: Mark) => {
    const d = MARK[x ?? "unknown"];
    return `<span class="mark" style="--mc:${d.c}">${d.g}</span>`;
  };
  const rows = deps
    .map(
      (d) => `<tr>
      <td class="dep-name">${esc(d.title)}<span class="dep-eco">${esc(d.ecosystem ?? "")} · ${esc(
        d.changeType ?? ""
      )}</span></td>
      <td>${mk(d.warm?.worth)}</td><td>${mk(d.warm?.alive)}</td>
      <td>${mk(d.warm?.rightSized)}</td><td>${mk(d.warm?.secure)}</td>
      <td class="dep-verdict">${esc(d.packageVerdict ?? "")}</td>
      <td class="dep-note md">${renderInline(d.evidence, m)}${
        d.suggestion ? `<div class="dep-suggestion">${renderRich(d.suggestion, m)}</div>` : ""
      }</td>
    </tr>`
    )
    .join("");
  return `<section id="deps" class="card">${head}
    <table class="deptable">
      <thead><tr><th>Package</th><th title="Worth it">W</th><th title="Alive">A</th>
        <th title="Right-sized">R</th><th title="Maintained securely">M</th>
        <th>Verdict</th><th>Notes</th></tr></thead>
      <tbody>${rows}</tbody></table></section>`;
}

function zombiesSection(m: Meta, findings: Finding[], groups: any[]): string {
  const zf = findings.filter((f) => f.lens === "zombies" && !f.folded);
  if (!zf.length) return "";
  const head = `<h2>Test gaps ${countBadge(zf.length)}</h2>`;
  const byArea = new Map<string, Finding[]>();
  for (const f of zf) {
    const a = f.featureArea || "General";
    if (!byArea.has(a)) byArea.set(a, []);
    byArea.get(a)!.push(f);
  }
  const blocks = [...byArea.entries()]
    .map(([area, items]) => {
      items.sort((a, b) => ZLET.indexOf((a.zombiesLetter || "").toUpperCase()) - ZLET.indexOf((b.zombiesLetter || "").toUpperCase()));
      return `<div class="test-group"><h3>${esc(area)}</h3>
        ${items
          .map((f) => {
            const letter = (f.zombiesLetter || "").toUpperCase();
            const catLabel = zName(letter) !== letter ? zName(letter) : f.category || "Test";
            return `<div class="test-item">
          <span class="zcat" title="${esc(zDesc[letter] ?? catLabel)}">${esc(catLabel)}</span>
          <div class="test-body">
            <div class="test-title">${esc(f.title)}${
              f.partial ? ` <span class="partial-tag">partial</span>` : ""
            }</div>
            <div class="test-fix md">${renderRich(f.suggestion, m)}</div>
            ${f.file ? `<div class="test-ref">${fileRef(m, f.file, f.line)}</div>` : ""}
          </div></div>`;
          })
          .join("")}
      </div>`;
    })
    .join("");
  return `<section id="tests" class="card">${head}
    ${blocks}
    <details class="br-details"><summary>Coverage matrix <span class="section-tag">ZOMBIES</span></summary>
      ${zombiesKey()}
      ${zombiesMatrix(findings, groups)}
    </details></section>`;
}

function preflightSection(m: Meta, findings: Finding[]): string {
  const pf = findings.filter((f) => f.lens === "preflight" && !f.folded);
  if (!pf.length) return "";
  const head = `<h2>Preflight checklist ${countBadge(pf.length)} <span class="section-tag">before merge</span></h2>`;
  const byCat = new Map<string, Finding[]>();
  for (const f of pf) {
    if (!byCat.has(f.category)) byCat.set(f.category, []);
    byCat.get(f.category)!.push(f);
  }
  const blocks = [...byCat.entries()]
    .map(
      ([cat, items]) => `<div class="pf-group"><h3>${esc(cat)}</h3>
      <ul class="checklist">${items
        .map(
          (f, i) => `<li>
        <input type="checkbox" id="pf-${esc(cat)}-${i}">
        <div class="pf-main">
          <label for="pf-${esc(cat)}-${i}">
            ${f.confidence ? `<span class="pf-conf pf-${esc(f.confidence)}">${esc(f.confidence)}</span>` : ""}
            <span class="pf-title">${esc(f.title)}</span>
            ${f.file ? `<span class="pf-ref">${fileRef(m, f.file, f.line)}</span>` : ""}
          </label>
          ${f.suggestion ? `<div class="pf-note md">${renderRich(f.suggestion, m)}</div>` : ""}${
            f.verifiable
              ? `<div class="pf-verify"><span class="pf-verify-tag">verify</span><code>${esc(f.verifiable)}</code></div>`
              : ""
          }
        </div></li>`
        )
        .join("")}</ul></div>`
    )
    .join("");
  return `<section id="preflight" class="card">${head}
    ${blocks}</section>`;
}

function triageSection(m: Meta, triage: Report["triage"]): string {
  if (!triage.groups?.length && !triage.skipped?.length) return "";
  const totalFiles =
    (triage.groups ?? []).reduce((n, g) => n + (Array.isArray(g.files) ? g.files.length : 0), 0) +
    (triage.skipped?.length ?? 0);
  const renderTriageFile = (f: any) => {
    if (typeof f === "string") return `<li>${fileRef(m, f, 0)}</li>`;
    const p = f?.path ?? f?.file ?? "";
    const st = f?.status ?? "";
    return `<li>${st ? `<span class="status status-${esc(st)}">${esc(st)}</span> ` : ""}${fileRef(m, p, 0)}</li>`;
  };
  const renderSkipped = (s: any) => {
    if (typeof s === "string") return `<li><code>${esc(s)}</code></li>`;
    const p = s?.file ?? s?.path ?? "";
    const reason = s?.reason ? ` <span class="loc-note">${esc(s.reason)}</span>` : "";
    return `<li><code>${esc(p)}</code>${reason}</li>`;
  };
  const groups = (triage.groups ?? [])
    .map((g) => {
      const desc = g.reason || g.scope || "";
      const files = Array.isArray(g.files) ? g.files : [];
      return `<details class="tri-group">
      <summary><span class="tri-risk" style="--rc:${RISK[g.risk] ?? "var(--muted)"}">${esc(
        g.risk
      )}</span> <span class="tri-name">${esc(g.name)}</span>
        <span class="tri-count">${files.length}</span></summary>
      ${desc ? `<p class="tri-reason">${renderInline(desc, m)}</p>` : ""}
      <ul class="tri-files">${files.map(renderTriageFile).join("")}</ul></details>`;
    })
    .join("");
  const skipped = triage.skipped?.length
    ? `<details class="tri-group"><summary><span class="tri-risk" style="--rc:var(--muted)">skip</span>
        <span class="tri-name">Auto-generated</span><span class="tri-count">${triage.skipped.length}</span></summary>
        <ul class="tri-files">${triage.skipped.map(renderSkipped).join("")}</ul></details>`
    : "";
  return `<section class="card"><details class="fold-details">
    <summary>Files reviewed ${countBadge(totalFiles)}
      <span class="fold-hint">${triage.groups?.length ?? 0} area${triage.groups?.length === 1 ? "" : "s"} — click to expand</span></summary>
    ${groups}${skipped}</details></section>`;
}

const ALL_LENSES = ["triage", "first-five", "conventions", "intent", "warm", "zombies", "preflight"] as const;

// A visible strip of which lenses ran vs. were skipped. Uses meta.lenses when the
// orchestrator provides it; otherwise infers "ran" from findings present.
// Conditional passes (seams, arbiter, holistic) only get a chip when
// meta.lenses names them — the default small-PR strip is unchanged.
function lensesStrip(r: Report): string {
  const provided: Array<{ name: string; status: string; note?: string }> = Array.isArray(r.meta?.lenses)
    ? r.meta.lenses
    : [];
  const byName = new Map(provided.map((l) => [l.name, l]));
  const seen = new Set(r.findings.map((f) => f.lens));
  const chip = (name: string, ran: boolean, note?: string) =>
    `<span class="lens-chip ${ran ? "lens-on" : "lens-off"}" title="${ran ? "ran" : "skipped"}${note ? ` — ${esc(note)}` : ""}">
      <span class="lens-dot"></span>${esc(name)}</span>`;
  const chips = ALL_LENSES.map((name) => {
    const info = byName.get(name);
    const ran = info ? info.status !== "skipped" : name === "triage" || seen.has(name);
    return chip(name, ran, info?.note);
  }).join("");
  const extras = provided
    .filter((l) => !(ALL_LENSES as readonly string[]).includes(l.name))
    .map((l) => chip(l.name, l.status !== "skipped", l.note))
    .join("");
  return `<div class="lenses-strip"><span class="lenses-lbl">Lenses</span>${chips}${extras}</div>`;
}

function limitationsCard(r: Report): string {
  // When Phase 2 sharded, say so here even if the orchestrator wrote no limitations —
  // the reader should always learn the review ran per-area rather than whole-diff.
  const shardNote = r.meta?.sharding?.sharded
    ? `Sharded review: lenses ran per feature area (threshold ${esc(
        r.meta.sharding.threshold ?? "?"
      )} changed lines)${
        r.meta.sharding.areas?.length ? ` — areas: ${esc(r.meta.sharding.areas.join(", "))}` : ""
      }; the seams lens covered cross-area contracts.`
    : "";
  const items = [...(shardNote ? [shardNote] : []), ...(r.limitations ?? [])];
  const hasLenses = Array.isArray(r.meta?.lenses) && r.meta.lenses.length > 0;
  if (!items.length && !hasLenses) return "";
  const listHtml = items.length
    ? `<ul class="limits">${items.map((l) => `<li>${renderInline(l, r.meta)}</li>`).join("")}</ul>`
    : "";
  return `<section class="card limits-card"><details class="fold-details">
    <summary>Scope &amp; limitations ${items.length ? countBadge(items.length) : ""}
      <span class="fold-hint">audit trail &amp; lenses run — click to expand</span></summary>
    ${listHtml}${hasLenses ? lensesStrip(r) : ""}</details></section>`;
}

// Findings the arbiter marked `folded: true` (beyond the report budget) — shown in
// a collapsed section for completeness rather than being omitted from the report.
function foldedSection(m: Meta, findings: Finding[]): string {
  const folded = findings.filter((f) => f.folded);
  if (!folded.length) return "";
  return `<section id="more-findings" class="card">
    <details class="fold-details">
      <summary>More findings ${countBadge(folded.length)}
        <span class="section-tag">beyond report budget</span>
        <span class="fold-hint">folded by the severity arbiter — click to expand</span></summary>
      ${severityGroups(m, folded)}
    </details></section>`;
}

// The eval cards (holistic, interrogate, panel) share two pieces: a headline
// number, and the list of findings only that branch produced.
const evalStat = (n: unknown, lbl: string): string =>
  `<div class="holi-stat"><div class="holi-num">${esc(n)}</div><div class="holi-lbl">${esc(lbl)}</div></div>`;
const onlyList = (head: string, only: Finding[], empty: string): string =>
  only.length
    ? `<div class="holi-only"><div class="holi-only-head">${esc(head)}</div>
      <ul class="holi-list">${only.map((f) => `<li><a href="#f-${esc(f.id)}">${esc(f.title)}</a></li>`).join("")}</ul></div>`
    : `<p class="empty">${esc(empty)}</p>`;

// Small comparison card rendered only when meta.holistic exists (--holistic runs):
// how much the lens decomposition and a single full-context pass overlapped, and
// which findings only the holistic pass caught (the lens-gap indicators).
function holisticCard(r: Report): string {
  const h = r.meta?.holistic;
  if (!h) return "";
  const list = onlyList(
    "Holistic-only findings (lens-decomposition gaps)",
    r.findings.filter((f) => f.source === "holistic"),
    "No holistic-only findings — the lens decomposition covered everything the full-context pass caught."
  );
  return `<section class="card"><h2>Holistic comparison <span class="section-tag">eval</span></h2>
    <div class="holi-stats">${evalStat(h.lensesOnly, "lenses only")}${evalStat(h.both, "both")}${evalStat(
      h.holisticOnly,
      "holistic only"
    )}</div>${list}</section>`;
}

// Interrogation (the interrogate arg): one row per adversary seat — runner,
// focus, findings returned vs kept after the orchestrator's rerun — plus the
// overlap with the lenses. Like the holistic card it reports the branch's
// yield, which is what decides whether the arg earns a tier.
function interrogateCard(r: Report): string {
  const ig = r.meta?.interrogate;
  if (!ig) return "";
  const seats = Array.isArray(ig.adversaries) ? ig.adversaries : [];
  const rows = seats
    .map(
      (a) => `<tr><td class="irg-seat">${esc(a.seat)}</td><td>${esc(a.runner ?? "")}</td><td>${esc(a.brief ?? "")}</td>
        <td class="irg-n">${esc(a.findings ?? 0)}</td><td class="irg-n">${esc(a.kept ?? 0)}</td>
        <td class="irg-n">${esc(a.dropped ?? 0)}${a.droppedWhy ? `<span class="irg-why">${esc(a.droppedWhy)}</span>` : ""}</td></tr>`
    )
    .join("");
  const table = seats.length
    ? `<div class="table-scroll"><table class="irg-table"><thead><tr><th>Seat</th><th>Runner</th><th>Focus</th><th>Found</th><th>Kept</th><th>Dropped</th></tr></thead><tbody>${rows}</tbody></table></div>`
    : `<p class="empty">No adversary seats recorded.</p>`;
  const only = r.findings.filter((f) => f.source === "interrogate");
  const list = onlyList(
    "Interrogate-only findings (proven by a run, missed by every lens)",
    only,
    "No interrogate-only findings — everything the adversaries proved, a lens had already found."
  );
  const families = new Set(seats.map((a) => (a.runner ?? "").split(/[\s:/]/)[0]).filter(Boolean));
  const why = ig.why === "predicate" ? "ran by default" : ig.why === "arg" ? "asked for" : "eval";
  return `<section class="card"><h2>Interrogation <span class="section-tag">${why}</span>
    <span class="head-total">${seats.length} seat${seats.length === 1 ? "" : "s"} · ${families.size} runner famil${families.size === 1 ? "y" : "ies"}</span></h2>
    <div class="holi-stats irg-stats">${evalStat(ig.interrogateOnly ?? only.length, "interrogate only")}${evalStat(ig.both ?? 0, "both")}</div>
    ${table}${list}</section>`;
}

// Panel (the panel arg): one row per external seat — the runner, its model,
// findings returned vs kept after verify, or why the seat produced nothing —
// plus what only the other family found. That count is the arg's whole point.
// A panel finding a host seat also found carries that seat's source, so the
// only-list is exactly the findings still tagged "panel".
function panelCard(r: Report): string {
  const p = r.meta?.panel;
  if (!p) return "";
  const seats = Array.isArray(p.seats) ? p.seats : [];
  const rows = seats
    .map((s) => {
      const counts = s.failed
        ? `<td colspan="3" class="irg-why">did not run: ${esc(s.failed)}</td>`
        : `<td class="irg-n">${esc(s.findings ?? 0)}</td><td class="irg-n">${esc(s.kept ?? 0)}</td>
        <td class="irg-n">${esc(s.dropped ?? 0)}${s.droppedWhy ? `<span class="irg-why">${esc(s.droppedWhy)}</span>` : ""}</td>`;
      return `<tr><td class="irg-seat">${esc(s.runner)}</td><td>${esc(s.model ?? "")}</td>${counts}</tr>`;
    })
    .join("");
  const table = seats.length
    ? `<div class="table-scroll"><table class="irg-table"><thead><tr><th>Runner</th><th>Model</th><th>Found</th><th>Kept</th><th>Dropped</th></tr></thead><tbody>${rows}</tbody></table></div>`
    : `<p class="empty">No panel seats recorded.</p>`;
  const only = r.findings.filter((f) => f.source === "panel");
  const list = onlyList(
    "Panel-only findings (seen by another model family, by no host seat)",
    only,
    "No panel-only findings — everything the other family reported, a host seat had already found."
  );
  const ran = seats.filter((s) => !s.failed).length;
  return `<section class="card"><h2>Panel <span class="section-tag">eval</span>
    <span class="head-total">${ran} of ${seats.length} seat${seats.length === 1 ? "" : "s"} ran, on another model family</span></h2>
    <div class="holi-stats irg-stats">${evalStat(p.panelOnly ?? only.length, "panel only")}${evalStat(p.both ?? 0, "both")}</div>
    ${table}${list}</section>`;
}

// ---------- page ----------
function page(r: Report): string {
  const m = r.meta;
  // Donut spans EVERY finding (all lenses) so its center total equals the sum of
  // the by-section breakdown — no more "7 in the wheel but 1 in Findings".
  const counts = SEV_ORDER.reduce((acc, s) => {
    acc[s] = r.findings.filter((f) => f.severity === s).length;
    return acc;
  }, {} as Record<Sev, number>);

  const subtitle =
    m.mode === "pr" && m.prNumber
      ? `PR #${esc(m.prNumber)}`
      : `${esc(m.base)} → ${esc(m.head)}`;
  const shaShort = (m.headSha || "").slice(0, 7);
  const prUrl = safeUrl(m.url);

  const vMeta = VERDICT[r.verdict.decision] ?? { label: r.verdict.decision, color: "#8b8d98" };

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Review — ${esc(m.title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
<style>
  /* Editorial Engineering Dossier — obsidian dark default, warm-paper light mode. */
  :root{
    --bg:#0c0e12; --panel:#12151b; --panel2:#171b23; --code-bg:#0a0c10;
    --border:rgba(255,255,255,.075); --border2:rgba(255,255,255,.135);
    --text:#cfd4df; --head:#f2f4f8; --muted:#8b92a3;
    --accent:#8b95ff; --link:#7cc4fa; --link-hover:#a8d8ff;
    --ok:#59c993; --warn:#e5be67; --high:#f29e63; --danger:#f07178; --info:#70b0f5;
    --r-card:14px; --r-inset:10px; --r-inner:6px;
    --measure:68ch;
    --mono:"JetBrains Mono",ui-monospace,SFMono-Regular,"SF Mono",Menlo,monospace;
    --sans:"Instrument Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
    color-scheme:dark light;
  }
  @media(prefers-color-scheme:light){
    :root{
      --bg:#f6f5f1; --panel:#ffffff; --panel2:#f2f0ea; --code-bg:#f4f2ec;
      --border:rgba(20,24,31,.09); --border2:rgba(20,24,31,.16);
      --text:#2c323f; --head:#13161e; --muted:#5e6677;
      --accent:#4f5bd5; --link:#1b6ec2; --link-hover:#14569b;
      --ok:#187a4e; --warn:#8f5d00; --high:#b85214; --danger:#be303d; --info:#1d62ad;
    }
  }
  *{box-sizing:border-box}
  html{scroll-behavior:smooth}
  body{margin:0;background:var(--bg);color:var(--text);font-family:var(--sans);
    line-height:1.62;font-size:15px;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
  body::before{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;
    background:radial-gradient(65% 36% at 50% -6%,color-mix(in srgb,var(--vc,#8b95ff) 11%,transparent),transparent 72%),var(--bg)}
  .verdict-rail{height:3px;width:100%;background:linear-gradient(90deg,var(--vc),color-mix(in srgb,var(--vc) 35%,transparent) 75%,transparent)}
  a{color:inherit}
  .wrap{max-width:920px;margin:0 auto;padding:36px 24px 88px}
  .ref{font-family:var(--mono);font-size:12px;color:var(--link);text-decoration:none;white-space:nowrap}
  .ref:hover{color:var(--link-hover);text-decoration:underline}
  code{font-family:var(--mono);font-size:12px;color:var(--muted)}
  .empty{color:var(--muted);font-style:italic;padding:6px 0;font-size:14px}
  .sev-dot{display:inline-block;width:7px;height:7px;border-radius:50%;flex:none}

  @media(prefers-reduced-motion:no-preference){
    @keyframes rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
    .top,.stats-bar,.card{animation:rise .24s ease-out both}
    .stats-bar{animation-delay:35ms}
    .summary-card{animation-delay:65ms}
  }

  /* header */
  .top{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;
    padding-bottom:24px;border-bottom:1px solid var(--border);margin-bottom:20px}
  .top-main{min-width:0;flex:1}
  .top h1{margin:0 0 8px;font-size:clamp(1.4rem,1.18rem + .85vw,1.88rem);font-weight:600;
    line-height:1.18;letter-spacing:-.025em;color:var(--head);overflow-wrap:anywhere}
  .top .sub{color:var(--muted);font-size:13.5px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .top .sub a{color:var(--link);text-decoration:none;font-weight:500}
  .top .sub a:hover{text-decoration:underline}
  .meta-row{display:flex;gap:8px 16px;margin-top:12px;font-size:12.5px;color:var(--muted);flex-wrap:wrap;
    font-variant-numeric:tabular-nums}
  .meta-row b{color:var(--text);font-weight:500}
  .diffstat{font-family:var(--mono);font-size:12px}
  .diffstat .add{color:var(--ok)}
  .diffstat .del{color:var(--danger)}
  .verdict{display:flex;flex-direction:column;align-items:flex-end;gap:3px;
    padding:11px 16px;border-radius:var(--r-inset);
    border:1px solid color-mix(in srgb,var(--vc) 34%,var(--border));
    background:color-mix(in srgb,var(--vc) 10%,var(--panel));white-space:nowrap}
  .verdict-label{font-weight:600;font-size:15px;letter-spacing:-.01em;
    color:color-mix(in srgb,var(--vc) 88%,var(--head))}
  .verdict-readiness{font-size:10.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.07em}

  /* compact stats bar */
  .stats-bar{display:flex;justify-content:space-between;align-items:center;gap:10px 18px;flex-wrap:wrap;
    background:var(--panel);border:1px solid var(--border);border-radius:var(--r-card);
    padding:12px 18px;margin-bottom:20px}
  .stat-sevs{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px;font-variant-numeric:tabular-nums}
  .stat-total{color:var(--head);font-weight:500;margin-right:4px}
  .stat-total b{font-weight:600}
  .stat-clean{color:var(--ok)}
  .stat-pill{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--text);
    background:color-mix(in srgb,var(--sc) 9%,var(--panel2));
    border:1px solid color-mix(in srgb,var(--sc) 24%,var(--border));
    border-radius:999px;padding:2px 10px}
  .stat-pill b{font-weight:600;color:var(--head)}
  .stat-jumps{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .stat-jump{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);
    text-decoration:none;background:transparent;border:1px solid var(--border);
    border-radius:999px;padding:3px 10px;transition:border-color .14s,color .14s,background .14s}
  .stat-jump:hover{border-color:color-mix(in srgb,var(--accent) 50%,var(--border));
    background:color-mix(in srgb,var(--accent) 8%,transparent);color:var(--head)}
  .stat-jump span{font-weight:600;color:var(--text);font-variant-numeric:tabular-nums}

  /* cards */
  .card{background:var(--panel);border:1px solid var(--border);border-radius:var(--r-card);
    padding:24px 28px;margin-bottom:18px;transition:border-color .15s}
  .card:hover{border-color:var(--border2)}
  .card h2{margin:0 0 18px;font-size:15.5px;font-weight:600;letter-spacing:-.01em;display:flex;
    align-items:center;gap:10px;color:var(--head);flex-wrap:wrap}
  .section-tag{font-size:10px;font-weight:600;color:var(--muted);background:var(--panel2);
    border:1px solid var(--border);padding:2px 8px;border-radius:999px;
    text-transform:uppercase;letter-spacing:.07em}
  .summary-card .summary-body{max-width:var(--measure)}
  .summary-card p{margin:0 0 12px;color:var(--text)}

  /* section heading badges */
  .head-count{font-size:11.5px;font-weight:600;color:var(--muted);background:var(--panel2);
    border:1px solid var(--border);border-radius:999px;padding:1px 9px;min-width:24px;
    text-align:center;font-variant-numeric:tabular-nums}
  .head-count[data-zero]{opacity:.5}
  .head-total{font-size:11px;font-weight:500;color:var(--muted);letter-spacing:.02em;margin-left:auto}

  /* luminance-matched tinted pills (no neon solid fills) */
  .sc-pill{display:inline-flex;align-items:center;font-size:10.5px;font-weight:600;
    text-transform:uppercase;letter-spacing:.06em;border-radius:999px;padding:2px 10px;flex:none;
    color:color-mix(in srgb,var(--pc) 88%,var(--head));
    background:color-mix(in srgb,var(--pc) 14%,transparent);
    border:1px solid color-mix(in srgb,var(--pc) 32%,var(--border))}
  .sc-pill-sm{font-size:9.5px;padding:1px 8px}
  .sc-overall{font-size:10.5px}
  .sc-stale{color:color-mix(in srgb,var(--danger) 90%,var(--head));
    border-color:color-mix(in srgb,var(--danger) 35%,var(--border));
    background:color-mix(in srgb,var(--danger) 10%,transparent)}

  /* system change (primitives lens) */
  .sc-summary{margin:0 0 14px;font-size:14.5px;line-height:1.6;color:var(--text);max-width:var(--measure)}
  .sc-dup{display:flex;flex-direction:column;gap:3px;border:1px solid var(--border);
    border-radius:var(--r-inset);padding:12px 16px;margin-bottom:16px}
  .sc-dup-ok{background:color-mix(in srgb,var(--ok) 7%,var(--panel2));
    border-color:color-mix(in srgb,var(--ok) 24%,var(--border))}
  .sc-dup-ok .sc-dup-head{color:color-mix(in srgb,var(--ok) 88%,var(--head))}
  .sc-dup-bad{background:color-mix(in srgb,var(--danger) 9%,var(--panel2));
    border-color:color-mix(in srgb,var(--danger) 32%,var(--border))}
  .sc-dup-bad .sc-dup-head{color:color-mix(in srgb,var(--danger) 88%,var(--head))}
  .sc-dup-head{font-size:13px;font-weight:600;letter-spacing:-.005em}
  .sc-dup-text{font-size:13px;color:var(--muted);max-width:var(--measure)}
  .sc-dup-list{margin:6px 0 0;padding-left:18px;font-size:12.5px;color:var(--text)}
  .sc-list{border:1px solid var(--border);border-radius:var(--r-inset);background:var(--panel2);overflow:hidden}
  .sc-list-warn{border-color:color-mix(in srgb,var(--danger) 30%,var(--border))}
  .sc-row{padding:14px 16px;border-top:1px solid var(--border)}
  .sc-row:first-child{border-top:none}
  .sc-head{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
  .sc-name{font-weight:600;font-size:14px;color:var(--head);letter-spacing:-.01em}
  .comp-tag{font-size:10px;font-weight:500;color:var(--muted);background:var(--panel);
    border:1px solid var(--border);border-radius:999px;padding:1px 8px;
    text-transform:uppercase;letter-spacing:.06em}
  .sc-note{color:var(--text);font-size:13.5px;line-height:1.58;margin-top:6px;max-width:var(--measure)}
  .sc-invs{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:4px;max-width:var(--measure)}
  .sc-inv{font-size:12px;line-height:1.5}
  .sc-inv-warn{color:color-mix(in srgb,var(--warn) 90%,var(--head));font-weight:500}
  .sc-inv-ok{color:var(--muted)}
  .sc-inv-open{color:color-mix(in srgb,var(--info) 85%,var(--head))}
  .sc-files-line{font-family:var(--mono);font-size:11px;color:var(--muted);margin-top:8px;overflow-wrap:anywhere}
  .sc-files-fold{margin-top:7px;font-size:11.5px;color:var(--muted)}
  .sc-files-fold summary{cursor:pointer;list-style:none;display:inline-flex;align-items:center;gap:5px;
    padding:2px 0;transition:color .12s}
  .sc-files-fold summary:hover{color:var(--text)}
  .sc-files-fold summary::-webkit-details-marker{display:none}
  .sc-files-fold summary::before{content:"▸";font-size:10px}
  .sc-files-fold[open] summary::before{content:"▾"}
  .sc-added{margin-top:16px}
  .sc-added-head{font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;
    color:color-mix(in srgb,var(--danger) 88%,var(--head));margin-bottom:8px}
  .sc-added-head-ok{color:var(--muted)}

  /* blast radius (blast-radius lens) */
  .br-summary{margin:0 0 14px;font-size:14.5px;line-height:1.62;color:var(--text);max-width:var(--measure)}
  .br-tag{font-size:10.5px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;
    color:var(--muted);margin-bottom:8px}
  .br-effects{margin-bottom:14px;padding:14px 16px;border-radius:var(--r-inset);
    background:var(--panel2);border:1px solid var(--border)}
  .br-contained{font-size:13.5px;font-weight:500;color:color-mix(in srgb,var(--ok) 88%,var(--head));
    padding:11px 15px;border-radius:var(--r-inset);
    background:color-mix(in srgb,var(--ok) 7%,var(--panel2));
    border:1px solid color-mix(in srgb,var(--ok) 24%,var(--border));margin-bottom:12px}
  .br-effect-area{display:inline-flex;align-items:center;gap:7px}
  .br-effect-area b{color:var(--head);font-weight:600}
  .br-risk-link{display:inline-flex;align-items:baseline;gap:8px}
  .br-risk-link .sev-dot{transform:translateY(-1px)}
  .br-link{margin-left:6px;font-size:12px;color:var(--link)}
  .br-details{margin-top:10px;border:1px solid var(--border);border-radius:var(--r-inset);
    background:var(--panel2);padding:10px 15px;transition:border-color .14s}
  .br-details:hover{border-color:var(--border2)}
  .br-details summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px;
    font-size:13px;font-weight:500;color:var(--muted)}
  .br-details summary:hover{color:var(--text)}
  .br-details summary::-webkit-details-marker{display:none}
  .br-details summary::before{content:"▸";font-size:11px;color:var(--muted);width:10px}
  .br-details[open] summary::before{content:"▾"}
  .br-details[open] summary{margin-bottom:12px;color:var(--head)}
  .br-det-hint{font-weight:400;font-size:11.5px;color:var(--muted)}
  .br-fact{border:1px solid color-mix(in srgb,var(--pc) 26%,var(--border));
    border-radius:var(--r-inner);background:var(--panel);padding:14px 16px;margin-bottom:4px}
  .br-fact-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px}
  .br-fact-head .br-tag{margin:0;display:inline-flex;align-items:center;gap:8px}
  .br-ladder{display:inline-flex;align-items:center;gap:4px}
  .br-rung{width:7px;height:7px;border-radius:50%;background:var(--border2)}
  .br-rung-on{background:var(--accent)}
  .br-rung-lbl{font-size:11px;color:var(--muted);margin-left:5px}
  .br-claim{font-size:14px;font-weight:500;line-height:1.5;margin:0 0 8px;color:var(--head);max-width:var(--measure)}
  .br-proof{font-size:13px;color:var(--muted);max-width:var(--measure)}
  .br-list{list-style:none;margin:0;padding:0;display:grid;gap:10px}
  .br-list li{font-size:13.5px;line-height:1.55;max-width:var(--measure)}
  .br-list a{color:var(--link);text-decoration:none}
  .br-list a:hover{color:var(--link-hover);text-decoration:underline}
  .br-like,.br-how{display:block;font-size:12.5px;color:var(--muted);margin:3px 0 0 15px;line-height:1.5}
  .br-cleared{gap:10px}
  .br-cleared li{color:color-mix(in srgb,var(--ok) 82%,var(--text));font-size:13px}
  .br-cleared li b{color:var(--head);font-weight:500}
  .br-cleared .br-how{color:var(--muted)}
  .br-premerge{margin-top:14px;padding-top:12px;border-top:1px solid var(--border);font-size:13px;
    color:var(--text);max-width:var(--measure)}
  .br-premerge .br-tag{display:inline;margin-right:8px}

  /* classes card — wrapping path on its own line so long paths never clip */
  .rd-break{margin:0;font-size:14.5px;line-height:1.6;max-width:var(--measure)}
  .rd-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:4px 22px;padding:12px 0 12px}
  .rd-col h3{margin:6px 0 4px;font-size:10.5px;font-weight:600;text-transform:uppercase;letter-spacing:.07em;color:var(--muted)}
  .rd-list{list-style:none;margin:0;padding:0;display:grid;gap:5px;font-size:13px;line-height:1.5}
  .rd-list li{display:grid;grid-template-columns:16px 1fr;gap:4px}
  .rd-ok .rd-mark{color:var(--ok)}
  .rd-open .rd-mark{color:var(--warn)}
  .rd-next .rd-mark{color:var(--info)}
  .rd-graders{list-style:none;margin:0;padding:12px 0 0;border-top:1px solid var(--border);display:grid;gap:6px;font-size:12.5px}
  .rd-graders li{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 10px}
  .rd-who{font-family:var(--mono);font-size:11.5px;color:var(--muted)}
  .rd-why{color:var(--text)}
  .rd-capped,.rd-failed{color:var(--muted);font-style:italic}
  .rd-gap{margin:0;padding:10px 0 0;font-size:13px;line-height:1.55;max-width:var(--measure)}
  .cls-list{list-style:none;margin:0;padding:0;display:grid;gap:0;
    border:1px solid var(--border);border-radius:var(--r-inset);background:var(--panel2);overflow:hidden}
  .cls-list li{padding:12px 16px;border-top:1px solid var(--border);font-size:13.5px}
  .cls-list li:first-child{border-top:none}
  .cls-title{display:inline-flex;align-items:baseline;gap:8px;color:var(--head);font-weight:500;
    text-decoration:none;line-height:1.4}
  .cls-title .sev-dot{transform:translateY(-1px)}
  .cls-title:hover{color:var(--link);text-decoration:underline}
  .cls-where{display:block;margin:4px 0 0 15px;min-width:0}
  .cls-where .ref{white-space:normal;overflow-wrap:anywhere;font-size:11.5px;color:var(--muted)}
  .cls-where a.ref:hover{color:var(--link)}
  .cls-why{display:block;font-size:12px;color:var(--muted);margin:3px 0 0 15px}

  /* findings */
  .sev-group{margin-bottom:26px}
  .sev-group:last-child{margin-bottom:0}
  .sev-head{font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.07em;
    margin:0 0 12px;display:flex;align-items:center;gap:8px;
    color:color-mix(in srgb,var(--sc) 88%,var(--head))}
  .sev-head .count{background:var(--panel2);color:var(--muted);font-size:11px;border:1px solid var(--border);
    padding:0 8px;border-radius:999px;font-weight:600;font-variant-numeric:tabular-nums}
  .finding{background:var(--panel2);border:1px solid var(--border);
    border-left:2.5px solid color-mix(in srgb,var(--sc) 75%,var(--border));
    border-radius:0 var(--r-inset) var(--r-inset) 0;padding:20px 22px;margin-bottom:14px}
  .finding:last-child{margin-bottom:0}
  .finding-head{display:flex;justify-content:space-between;gap:10px 14px;align-items:flex-start;flex-wrap:wrap}
  .finding-ref{min-width:0;max-width:100%}
  .finding-ref .ref{white-space:normal;overflow-wrap:anywhere;font-size:11.5px;color:var(--muted);
    background:var(--panel);border:1px solid var(--border);border-radius:var(--r-inner);
    padding:2px 8px;display:inline-block}
  .finding-ref a.ref:hover{color:var(--link);border-color:color-mix(in srgb,var(--link) 40%,var(--border));text-decoration:none}
  .chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
  .chip{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:500;
    padding:2px 9px;border-radius:999px;background:var(--panel);color:var(--muted);
    white-space:nowrap;border:1px solid var(--border)}
  .chip[style*="--cc"]{color:color-mix(in srgb,var(--cc) 88%,var(--head));
    background:color-mix(in srgb,var(--cc) 11%,var(--panel));
    border-color:color-mix(in srgb,var(--cc) 28%,var(--border))}
  .chip-ok{color:color-mix(in srgb,var(--ok) 88%,var(--head));
    border-color:color-mix(in srgb,var(--ok) 28%,var(--border));
    background:color-mix(in srgb,var(--ok) 8%,var(--panel))}
  .chip-like{color:color-mix(in srgb,var(--warn) 88%,var(--head));
    border-color:color-mix(in srgb,var(--warn) 28%,var(--border))}
  .chip-group{color:color-mix(in srgb,var(--accent) 85%,var(--head));
    border-color:color-mix(in srgb,var(--accent) 32%,var(--border))}
  .chip-class{color:color-mix(in srgb,var(--warn) 88%,var(--head));
    border-color:color-mix(in srgb,var(--warn) 32%,var(--border))}
  .chip-src{color:color-mix(in srgb,var(--info) 88%,var(--head));
    border-color:color-mix(in srgb,var(--info) 32%,var(--border))}
  a.chip-tracked{color:color-mix(in srgb,var(--ok) 88%,var(--head));
    border-color:color-mix(in srgb,var(--ok) 32%,var(--border));text-decoration:none}
  a.chip-tracked:hover{border-color:var(--ok)}
  .finding-title{margin:14px 0 12px;font-size:clamp(1rem,.95rem + .22vw,1.1rem);font-weight:600;
    line-height:1.34;letter-spacing:-.015em;color:var(--head);max-width:var(--measure)}
  .finding-evidence{margin:0 0 14px}
  .finding-fix{background:var(--panel);border:1px solid var(--border);border-radius:var(--r-inner);
    padding:14px 16px;margin-top:14px}
  .fix-tag{color:var(--accent);font-weight:600;font-size:10.5px;text-transform:uppercase;
    letter-spacing:.07em;margin-bottom:8px}
  /* cited rule / regrade / class lines */
  .finding-rule,.finding-regrade,.finding-class{display:flex;align-items:baseline;gap:8px;
    margin:0 0 12px;font-size:12.5px;color:var(--muted);line-height:1.5;overflow-wrap:anywhere}
  .rule-tag,.regrade-tag,.class-tag{flex:none;font-size:9.5px;font-weight:600;text-transform:uppercase;
    letter-spacing:.06em;border-radius:999px;padding:1px 8px}
  .rule-tag,.class-tag{color:color-mix(in srgb,var(--warn) 88%,var(--head));
    background:color-mix(in srgb,var(--warn) 12%,var(--panel));
    border:1px solid color-mix(in srgb,var(--warn) 28%,var(--border))}
  .regrade-tag{color:color-mix(in srgb,var(--info) 88%,var(--head));
    background:color-mix(in srgb,var(--info) 12%,var(--panel));
    border:1px solid color-mix(in srgb,var(--info) 28%,var(--border))}
  .finding-rule code{color:var(--accent)}
  /* grouped finding locations */
  .loc-list{list-style:none;margin:0 0 14px;padding:10px 14px;display:grid;gap:5px;
    background:var(--panel);border:1px solid var(--border);border-radius:var(--r-inner)}
  .loc-list li{font-size:12.5px}
  .loc-list .loc-note{color:var(--muted);margin-left:8px}

  /* folded sections */
  .fold-details summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:10px;
    font-size:14.5px;font-weight:600;letter-spacing:-.01em;color:var(--head);flex-wrap:wrap}
  .fold-details summary::-webkit-details-marker{display:none}
  .fold-details summary::before{content:"▸";color:var(--muted);font-size:11px;transition:transform .12s}
  .fold-details[open] summary::before{transform:rotate(90deg)}
  .fold-details[open] summary{margin-bottom:16px}
  .fold-hint{font-size:12px;font-weight:400;color:var(--muted)}

  /* eval cards (holistic / interrogate / panel) */
  .holi-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px}
  .irg-stats{grid-template-columns:repeat(2,1fr)}
  .holi-stat{border:1px solid var(--border);border-radius:var(--r-inset);background:var(--panel2);
    padding:12px;text-align:center}
  .holi-num{font-size:22px;font-weight:600;color:var(--head);font-variant-numeric:tabular-nums}
  .holi-lbl{font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin-top:2px}
  .holi-only-head{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);
    font-weight:600;margin-bottom:8px}
  .holi-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
  .holi-list li{font-size:13.5px}
  .holi-list a{color:var(--link);text-decoration:none}
  .holi-list a:hover{text-decoration:underline}

  /* conventions / stack scorecard */
  .scorecard{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
  .score-cell{border-radius:var(--r-inset);padding:13px 15px;border:1px solid var(--border);
    background:var(--panel2)}
  .score-head{display:flex;align-items:center;gap:9px;margin-bottom:5px}
  .score-mark{width:20px;height:20px;flex:none;border-radius:50%;display:inline-flex;align-items:center;
    justify-content:center;font-weight:600;font-size:11.5px;color:var(--sq);
    background:color-mix(in srgb,var(--sq) 15%,transparent)}
  .score-area{font-weight:600;font-size:13.5px;color:var(--head)}
  .score-note{color:var(--muted);font-size:12.5px;line-height:1.5}
  .score-note code{font-size:11.5px}

  /* dependency table */
  .deptable,.zmatrix{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
  .deptable{table-layout:fixed}
  .deptable th:first-child{width:19%}
  .deptable th:nth-child(6){width:10%}
  .dep-name,.dep-note{overflow-wrap:anywhere}
  td.dep-note code.md-code{white-space:normal}
  .dep-note .md-table,.dep-note table{table-layout:fixed}
  .deptable th,.deptable td{padding:10px;text-align:left;border-bottom:1px solid var(--border);vertical-align:top}
  .deptable th{color:var(--muted);font-weight:600;font-size:10.5px;text-transform:uppercase;letter-spacing:.06em}
  .deptable td:nth-child(2),.deptable td:nth-child(3),.deptable td:nth-child(4),.deptable td:nth-child(5),
  .deptable th:nth-child(2),.deptable th:nth-child(3),.deptable th:nth-child(4),.deptable th:nth-child(5){text-align:center;width:34px}
  .dep-name{font-weight:600;color:var(--head)}
  .dep-eco{display:block;font-weight:400;color:var(--muted);font-size:11px;margin-top:2px}
  .mark{display:inline-flex;width:20px;height:20px;align-items:center;justify-content:center;
    border-radius:50%;font-weight:600;font-size:11.5px;color:var(--mc);
    background:color-mix(in srgb,var(--mc) 15%,transparent)}
  .dep-verdict{text-transform:capitalize;font-weight:600;color:var(--head)}
  .dep-note{color:var(--muted);font-size:12.5px}
  .dep-suggestion{margin-top:6px;color:var(--text)}
  .dep-note .dep-suggestion p{margin:0}
  .dep-note .dep-suggestion .md-pre{margin:6px 0 0}

  /* test gaps */
  .zmatrix{margin-bottom:14px}
  .zmatrix th,.zmatrix td{border:1px solid var(--border);padding:7px;text-align:center}
  .zmatrix th:first-child,.zarea{text-align:left;font-weight:600}
  .zarea{color:var(--text)}
  .zc{color:var(--muted)}
  .zc-on{background:color-mix(in srgb,var(--accent) 18%,transparent);color:var(--head);font-weight:600}
  .zc-partial{background:color-mix(in srgb,var(--warn) 18%,transparent)}
  .matrix-key{font-size:12px;color:var(--muted);margin:0 0 4px}
  .zc-partial-key{display:inline-block;width:11px;height:11px;border-radius:3px;vertical-align:middle;
    background:color-mix(in srgb,var(--warn) 40%,transparent)}
  .test-group{margin-top:18px}
  .test-group:first-of-type{margin-top:0}
  .test-group h3,.pf-group h3{font-size:11px;font-weight:600;color:var(--muted);
    text-transform:uppercase;letter-spacing:.07em;margin:0 0 8px}
  .test-item{display:flex;gap:14px;padding:12px 0;border-top:1px solid var(--border);align-items:flex-start}
  .zcat{flex:none;font-size:10.5px;font-weight:600;text-transform:uppercase;letter-spacing:.05em;
    color:color-mix(in srgb,var(--accent) 88%,var(--head));
    background:color-mix(in srgb,var(--accent) 11%,var(--panel2));
    border:1px solid color-mix(in srgb,var(--accent) 26%,var(--border));
    border-radius:var(--r-inner);padding:3px 9px;min-width:86px;text-align:center}
  .test-body{min-width:0;flex:1}
  .test-title{font-weight:600;font-size:14px;color:var(--head);line-height:1.4;max-width:var(--measure)}
  .partial-tag{font-size:10px;font-weight:600;background:color-mix(in srgb,var(--warn) 14%,transparent);
    color:color-mix(in srgb,var(--warn) 88%,var(--head));border:1px solid color-mix(in srgb,var(--warn) 28%,var(--border));
    padding:1px 7px;border-radius:999px;margin-left:6px;vertical-align:1px}
  .test-fix{color:var(--muted);font-size:13px;margin:4px 0 0;max-width:var(--measure)}
  .test-fix.md p{margin:0}
  .test-fix.md .md-pre{margin:8px 0 0}
  .test-ref{margin-top:6px}
  .test-ref .ref{white-space:normal;overflow-wrap:anywhere;font-size:11.5px;color:var(--muted)}
  .test-ref a.ref:hover{color:var(--link)}

  /* preflight */
  .pf-group{margin-bottom:16px}
  .pf-group:last-child{margin-bottom:0}
  .checklist{list-style:none;margin:0;padding:0}
  .checklist li{display:flex;gap:11px;padding:11px 0;border-top:1px solid var(--border);align-items:flex-start}
  .checklist input{margin-top:3px;accent-color:var(--accent);width:16px;height:16px;flex:none;cursor:pointer}
  .pf-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px}
  .checklist label{display:flex;gap:8px;flex-wrap:wrap;align-items:baseline;cursor:pointer}
  .checklist input:checked + .pf-main .pf-title{text-decoration:line-through;color:var(--muted)}
  .pf-conf{font-size:10px;text-transform:uppercase;letter-spacing:.05em;padding:1px 8px;
    border-radius:999px;font-weight:600}
  .pf-high{background:color-mix(in srgb,var(--danger) 14%,transparent);
    color:color-mix(in srgb,var(--danger) 88%,var(--head));border:1px solid color-mix(in srgb,var(--danger) 30%,var(--border))}
  .pf-medium{background:color-mix(in srgb,var(--warn) 14%,transparent);
    color:color-mix(in srgb,var(--warn) 88%,var(--head));border:1px solid color-mix(in srgb,var(--warn) 30%,var(--border))}
  .pf-low{background:color-mix(in srgb,var(--info) 14%,transparent);
    color:color-mix(in srgb,var(--info) 88%,var(--head));border:1px solid color-mix(in srgb,var(--info) 30%,var(--border))}
  .pf-title{font-weight:600;font-size:14px;color:var(--head)}
  .pf-ref .ref{white-space:normal;overflow-wrap:anywhere;font-size:11.5px}
  .pf-note{color:var(--muted);font-size:13px;max-width:var(--measure)}
  .pf-verify{display:flex;align-items:baseline;gap:8px;margin-top:6px;padding:8px 11px;
    border-radius:var(--r-inner);background:var(--code-bg);border:1px solid var(--border)}
  .pf-verify-tag{flex:none;font-size:9.5px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;
    color:color-mix(in srgb,var(--ok) 88%,var(--head));
    background:color-mix(in srgb,var(--ok) 12%,transparent);
    border:1px solid color-mix(in srgb,var(--ok) 28%,var(--border));border-radius:999px;padding:1px 8px}
  /* a flex item will not shrink below its longest token: a probe or repro command with a long path overflowed the page */
  .pf-verify code{font-size:11.5px;color:var(--text);min-width:0;overflow-wrap:anywhere}
  .pf-note.md p{margin:0}
  .pf-note.md .md-pre{margin:8px 0 0}

  /* interrogate repro */
  .repro{margin-top:14px;border:1px solid var(--border);border-radius:var(--r-inner);
    padding:12px 14px;background:var(--panel)}
  .repro .pf-verify{margin-top:0}
  .repro-out{margin:8px 0 0;padding:10px 12px;background:var(--code-bg);border:1px solid var(--border);
    border-radius:var(--r-inner);font-size:11.5px;line-height:1.5;overflow-x:auto;
    color:color-mix(in srgb,var(--danger) 88%,var(--head))}
  .repro-expected{margin-top:8px;font-size:12.5px;color:var(--text)}
  .repro-lbl{font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;
    color:color-mix(in srgb,var(--ok) 88%,var(--head));margin-right:8px}
  .repro-patch{margin-top:8px;font-size:12px}
  .repro-patch summary{cursor:pointer;color:var(--muted)}
  .repro-patch pre{margin:6px 0 0;padding:10px 12px;background:var(--code-bg);border:1px solid var(--border);
    border-radius:var(--r-inner);font-size:11.5px;overflow-x:auto}
  .irg-table{width:100%;border-collapse:collapse;font-size:12.5px;margin:0 0 14px;font-variant-numeric:tabular-nums}
  .irg-table th,.irg-table td{padding:8px 10px;text-align:left;border-bottom:1px solid var(--border);vertical-align:top}
  .irg-table th{font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:600}
  .irg-seat{font-family:var(--mono)}
  .irg-n{text-align:right}
  .irg-why{display:block;font-size:11.5px;color:var(--muted);text-align:left;min-width:220px}
  .table-scroll{overflow-x:auto}

  /* triage (Files reviewed) */
  .tri-group{background:var(--panel2);border:1px solid var(--border);border-radius:var(--r-inset);
    padding:4px 14px;margin-bottom:8px}
  .tri-group:last-child{margin-bottom:0}
  .tri-group summary{cursor:pointer;display:flex;align-items:center;gap:10px;padding:8px 0;list-style:none}
  .tri-group summary::-webkit-details-marker{display:none}
  .tri-risk{font-size:10px;text-transform:uppercase;letter-spacing:.06em;padding:2px 8px;
    border-radius:999px;font-weight:600;
    color:color-mix(in srgb,var(--rc) 88%,var(--head));
    background:color-mix(in srgb,var(--rc) 13%,transparent);
    border:1px solid color-mix(in srgb,var(--rc) 30%,var(--border))}
  .tri-name{font-weight:600;flex:1;color:var(--head);font-size:13.5px}
  .tri-count{color:var(--muted);font-size:12px;font-variant-numeric:tabular-nums}
  .tri-reason{color:var(--muted);font-size:13px;margin:2px 0 10px;max-width:var(--measure)}
  .tri-files{list-style:none;margin:0 0 10px;padding:0;display:grid;gap:5px}
  .tri-files li{display:flex;gap:8px;align-items:baseline;font-size:12.5px;min-width:0}
  .tri-files .ref{white-space:normal;overflow-wrap:anywhere}
  .status{font-size:9.5px;text-transform:uppercase;letter-spacing:.05em;padding:1px 6px;
    border-radius:4px;font-weight:600;flex:none}
  .status-added{background:color-mix(in srgb,var(--ok) 14%,transparent);color:var(--ok)}
  .status-modified{background:color-mix(in srgb,var(--warn) 14%,transparent);color:var(--warn)}
  .status-deleted{background:color-mix(in srgb,var(--danger) 14%,transparent);color:var(--danger)}

  /* lenses strip inside audit trail */
  .summary-body p:first-child{margin-top:0}
  .summary-body p:last-child{margin-bottom:0}
  .lenses-strip{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:14px;
    padding-top:14px;border-top:1px solid var(--border)}
  .lenses-lbl{font-size:10px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);font-weight:600}
  .lens-chip{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;padding:2px 9px;border-radius:999px;
    border:1px solid var(--border);background:var(--panel2)}
  .lens-dot{width:6px;height:6px;border-radius:50%;flex:none}
  .lens-on{color:var(--text)}.lens-on .lens-dot{background:var(--ok)}
  .lens-off{color:var(--muted);text-decoration:line-through;opacity:.7}.lens-off .lens-dot{background:var(--border2)}

  /* markdown-rendered content — constrained prose measure, roomy code/tables */
  .md{font-size:14px;line-height:1.66;color:var(--text)}
  .md > :first-child{margin-top:0}
  .md > :last-child{margin-bottom:0}
  .md p,.md .md-list,.md blockquote{max-width:var(--measure)}
  .md p{margin:0 0 12px}
  .md .md-h{font-weight:600;letter-spacing:-.005em;color:var(--head)}
  .md .md-h1{font-size:15.5px;margin:22px 0 9px;padding-bottom:6px;border-bottom:1px solid var(--border)}
  .md .md-h2{font-size:13.5px;margin:20px 0 8px;display:flex;align-items:center;gap:8px}
  .md .md-h2::before{content:"";width:2.5px;height:13px;border-radius:2px;background:var(--accent);flex:none}
  .md .md-h3{font-size:11px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);margin:16px 0 6px}
  .md .md-h:first-child{margin-top:0}
  .md .md-list{margin:0 0 12px;padding-left:20px}
  .md .md-list li{margin:5px 0}
  .md strong{color:var(--head);font-weight:600}
  .md em{color:var(--text);font-style:italic}
  .md a{color:var(--link);text-decoration:none}
  .md a:hover{color:var(--link-hover);text-decoration:underline}
  .md code.md-code{font-family:var(--mono);font-size:11.8px;font-weight:500;
    color:color-mix(in srgb,var(--accent) 82%,var(--head));
    background:color-mix(in srgb,var(--accent) 10%,var(--panel));
    border:1px solid color-mix(in srgb,var(--accent) 22%,var(--border));
    padding:1px 5px;border-radius:5px;white-space:nowrap}
  .md .md-file{font-family:var(--mono);font-size:11.8px;font-weight:500;color:var(--link);
    text-decoration:none;white-space:nowrap;border-bottom:1px dotted color-mix(in srgb,var(--link) 45%,transparent)}
  a.md-file:hover{color:var(--link-hover);border-bottom-style:solid}
  .md .md-file .ln{color:var(--warn);font-weight:600}
  .md-pre{background:var(--code-bg);border:1px solid var(--border);border-radius:var(--r-inner);
    padding:13px 15px;overflow-x:auto;margin:0 0 14px;position:relative}
  .md-pre code{background:none;border:none;padding:0;color:var(--text);font-size:12px;line-height:1.58;white-space:pre;font-weight:400}
  .md-pre[data-lang]::before{content:attr(data-lang);position:absolute;top:0;right:0;font-family:var(--mono);
    font-size:9.5px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);
    background:var(--panel2);border-bottom-left-radius:var(--r-inner);
    border:1px solid var(--border);border-top:none;border-right:none;padding:2px 8px}
  .md-diff code .dl{display:block}
  .md-diff .diff-add{background:color-mix(in srgb,var(--ok) 14%,transparent);color:color-mix(in srgb,var(--ok) 88%,var(--head))}
  .md-diff .diff-del{background:color-mix(in srgb,var(--danger) 14%,transparent);color:color-mix(in srgb,var(--danger) 88%,var(--head))}
  .md-diff .diff-hunk{color:var(--link)}
  .md-table,.md table{width:100%;border-collapse:collapse;font-size:12.5px;margin:0 0 14px;
    border:1px solid var(--border);border-radius:var(--r-inner);overflow:hidden;font-variant-numeric:tabular-nums}
  .md-table th,.md-table td,.md table th,.md table td{padding:8px 12px;text-align:left;
    border-bottom:1px solid var(--border);vertical-align:top;color:var(--text)}
  .md-table th,.md table th{background:var(--panel2);color:var(--muted);font-weight:600;
    font-size:10.5px;text-transform:uppercase;letter-spacing:.06em}
  .md-table tr:last-child td,.md table tr:last-child td{border-bottom:none}
  .md blockquote{margin:0 0 14px;padding:9px 14px;border-left:2.5px solid var(--accent);
    background:color-mix(in srgb,var(--accent) 6%,var(--panel));border-radius:0 var(--r-inner) var(--r-inner) 0;color:var(--muted)}
  .md figure{margin:0 0 16px}
  .md figcaption{font-size:11.5px;color:var(--muted);margin-top:8px;text-align:center}
  .md details{margin:0 0 12px;border:1px solid var(--border);border-radius:var(--r-inner);background:var(--panel);padding:0 14px}
  .md summary{cursor:pointer;padding:10px 0;font-weight:600;color:var(--head)}
  .md details[open] summary{border-bottom:1px solid var(--border);margin-bottom:10px}
  .md hr{border:none;border-top:1px solid var(--border);margin:18px 0}
  .md svg{max-width:100%;height:auto;display:block}
  .md kbd{font-family:var(--mono);font-size:11px;background:var(--panel2);border:1px solid var(--border);
    border-bottom-width:2px;border-radius:5px;padding:1px 6px;color:var(--text)}
  .md mark{background:color-mix(in srgb,var(--warn) 26%,transparent);color:inherit;border-radius:3px;padding:0 3px}

  /* reusable author HTML components */
  .md .callout{margin:0 0 14px;padding:12px 15px;border:1px solid var(--border);border-left-width:3px;
    border-radius:0 var(--r-inner) var(--r-inner) 0;background:var(--panel)}
  .md .callout > :last-child{margin-bottom:0}
  .md .callout .callout-title{font-weight:600;font-size:11px;text-transform:uppercase;
    letter-spacing:.06em;margin:0 0 5px;display:flex;align-items:center;gap:7px}
  .md .callout.note{border-left-color:var(--info)}.md .callout.note .callout-title{color:var(--info)}
  .md .callout.warn{border-left-color:var(--warn)}.md .callout.warn .callout-title{color:var(--warn)}
  .md .callout.danger{border-left-color:var(--danger)}.md .callout.danger .callout-title{color:var(--danger)}
  .md .callout.ok{border-left-color:var(--ok)}.md .callout.ok .callout-title{color:var(--ok)}
  .md .cols{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:0 0 14px;align-items:start}
  .md .cols-3{grid-template-columns:repeat(3,1fr)}
  .md .cols > *{margin:0}
  @media(max-width:640px){.md .cols,.md .cols-3{grid-template-columns:1fr}}
  .md .panel{border:1px solid var(--border);border-radius:var(--r-inner);padding:13px 15px;background:var(--panel)}
  .md .panel > :last-child{margin-bottom:0}
  .md .badge{display:inline-block;font-family:var(--mono);font-size:10.5px;font-weight:600;text-transform:uppercase;
    letter-spacing:.05em;padding:2px 8px;border-radius:999px;border:1px solid var(--border);
    background:var(--panel2);color:var(--muted);white-space:nowrap}
  .md .badge.red{color:color-mix(in srgb,var(--danger) 88%,var(--head));border-color:color-mix(in srgb,var(--danger) 35%,var(--border));background:color-mix(in srgb,var(--danger) 12%,transparent)}
  .md .badge.green{color:color-mix(in srgb,var(--ok) 88%,var(--head));border-color:color-mix(in srgb,var(--ok) 35%,var(--border));background:color-mix(in srgb,var(--ok) 12%,transparent)}
  .md .badge.amber{color:color-mix(in srgb,var(--warn) 88%,var(--head));border-color:color-mix(in srgb,var(--warn) 35%,var(--border));background:color-mix(in srgb,var(--warn) 12%,transparent)}
  .md .badge.blue{color:color-mix(in srgb,var(--info) 88%,var(--head));border-color:color-mix(in srgb,var(--info) 35%,var(--border));background:color-mix(in srgb,var(--info) 12%,transparent)}
  .md .diagram{background:var(--panel);border:1px solid var(--border);border-radius:var(--r-inner);padding:16px}

  /* zombies legend inside collapsed matrix */
  .zkey{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:6px 16px;margin:0 0 14px;
    padding:12px 14px;background:var(--panel);border:1px solid var(--border);border-radius:var(--r-inner)}
  .zkey-item{display:flex;gap:9px;align-items:baseline;margin:0}
  .zkey dt{font-family:var(--mono);font-weight:600;color:var(--accent);width:14px;flex:none;font-size:12.5px}
  .zkey dd{margin:0;font-size:12px;color:var(--muted)}
  .zkey dd b{color:var(--text);font-weight:500}

  /* limitations */
  .limits{list-style:none;margin:0;padding:0;display:grid;gap:8px;max-width:var(--measure)}
  .limits li{position:relative;padding-left:18px;color:var(--muted);font-size:13px;line-height:1.55}
  .limits li::before{content:"›";position:absolute;left:3px;top:-1px;color:var(--accent);font-weight:600}

  footer{margin-top:40px;padding-top:18px;border-top:1px solid var(--border);color:var(--muted);
    font-size:12px;display:flex;gap:10px 14px;align-items:center;flex-wrap:wrap}
  .foot-brand{font-family:var(--mono);font-weight:600;font-size:11px;color:var(--text);
    background:var(--panel);border:1px solid var(--border);border-radius:var(--r-inner);padding:2px 8px}

  @media print{
    body{background:#fff;color:#18191d;font-size:12pt}
    body::before,.verdict-rail{display:none}
    .card,.finding{break-inside:avoid;border-color:#d4d6dc;background:#fff}
  }
  /* narrow screens — kept last so it wins over the nowrap rules above at equal specificity:
     tokens kept on one line on desktop wrap inside instead of widening the page */
  @media(max-width:720px){
    .wrap{padding:24px 16px 64px}
    .top{flex-direction:column;gap:16px}
    .verdict{align-items:flex-start}
    .card{padding:18px 18px}
    .head-total{margin-left:0}
    .md code.md-code,.md .md-file,.head-total{white-space:normal;overflow-wrap:anywhere}
    /* file references outside .md (a finding's header, a test gap's ref): a long path must wrap, and its flex parent must be allowed to shrink */
    a.ref{white-space:normal;overflow-wrap:anywhere}
    .test-body,.finding-ref{min-width:0}
    .test-item{flex-direction:column;gap:8px}
    .card h2{flex-wrap:wrap}
    /* flex rows with a pill + text: the text is an anonymous flex item, so its longest token must be allowed to break */
    .finding-rule,.finding-regrade,.finding-class{overflow-wrap:anywhere}
    /* tables scroll sideways instead; their chips stay whole so cells don't break mid-token */
    .md-table,.md table{display:block;overflow-x:auto}
    .md-table code.md-code,.md table code.md-code,.md-table .md-file,.md table .md-file{white-space:nowrap}}
</style></head>
<body style="--vc:${vMeta.color}"><div class="verdict-rail" style="--vc:${vMeta.color}"></div><div class="wrap">

  <div class="top">
    <div class="top-main">
      <h1>${esc(m.title)}</h1>
      <div class="sub">${subtitle}${
    prUrl ? ` · <a href="${esc(prUrl)}" target="_blank" rel="noopener">open on GitHub ↗</a>` : ""
  }</div>
      <div class="meta-row">
        ${m.author ? `<span>by <b>${esc(m.author)}</b></span>` : ""}
        ${shaShort ? `<span><b>${esc(shaShort)}</b></span>` : ""}
        ${offHead(m) ? `<span>reviewed as merged at <b>${esc((m.reviewedSha || "").slice(0, 7))}</b> — line numbers are that tree's, so references are not links</span>` : ""}
        <span><b>${esc(m.filesChanged)}</b> files</span>
        <span class="diffstat"><span class="add">+${esc(m.additions)}</span> <span class="del">−${esc(
    m.deletions
  )}</span></span>
      </div>
    </div>
    ${verdictBadge(r)}
  </div>

  ${statsBar(r, counts)}
  <section class="card summary-card"><h2>Summary</h2><div class="md summary-body">${renderRich(
    r.verdict.summary,
    m
  )}</div></section>
  ${readinessCard(r)}${systemChangeCard(r)}${blastRadiusCard(r)}${classesCard(r)}

  ${findingsSection(m, r.findings)}
  ${preflightSection(m, r.findings)}
  ${conventionsSection(m, r.findings)}
  ${zombiesSection(m, r.findings, r.triage.groups)}
  ${dependencySection(m, r.findings)}${foldedSection(m, r.findings)}
  ${scorecardCard(r)}${holisticCard(r)}${interrogateCard(r)}${panelCard(r)}
  ${triageSection(m, r.triage)}
  ${limitationsCard(r)}

  <footer>
    <span class="foot-brand">review-pr</span>
    <span>Generated ${esc(m.generatedAt)}</span>
    <span>${esc(m.repo || "")}${m.prNumber ? ` · PR #${esc(m.prNumber)}` : ""}</span>
  </footer>
</div></body></html>`;
}

// Exported for the test suite (render.test.ts) — lets it exercise the sanitizer and
// rich-content pipeline directly. The CLI below only runs when invoked as a script.
export { sanitizeHtml, sanitizeAttrs, renderInline, renderRich, page };
// (validateReport is exported at its definition above.)

// ---------- main ----------
if (import.meta.main) {
  const [, , inPath, outPath = "review-report/report.html"] = process.argv;
  if (!inPath) {
    console.error("usage: bun run render.ts <findings.json> [report.html | --check]");
    process.exit(1);
  }
  const raw = await Bun.file(inPath).text();
  let report: Report;
  try {
    report = JSON.parse(raw);
  } catch (e) {
    console.error(`Failed to parse ${inPath}: ${(e as Error).message}`);
    process.exit(1);
  }
  // Malformed-but-present shapes fail loudly; only genuinely absent sections
  // get the defensive defaults below.
  normalizeReport(report);
  const problems = validateReport(report);
  if (problems.length) {
    console.error(`✗ ${inPath} is structurally malformed:`);
    for (const p of problems) console.error(`  - ${p}`);
    console.error("  See the top-level schema in this file's header (and SKILL.md Phase 4).");
    process.exit(1);
  }
  // Findings-only runs write no page, and their callers still read the file.
  if (outPath === "--check") {
    console.log(`✓ ${inPath} is well-formed`);
    process.exit(0);
  }
  // defensive defaults
  report.meta ??= {};
  report.verdict ??= { decision: "comment", summary: "" };
  report.triage ??= { groups: [], skipped: [] };
  report.triage.groups ??= [];
  report.triage.skipped ??= [];
  report.findings ??= [];

  await Bun.write(outPath, page(report));
  console.log(`✓ wrote ${outPath} (${report.findings.length} findings)`);
}

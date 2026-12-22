// Guards the prose contracts between create-verify-skill (the producer) and its
// consumers (resolve-review, review-pr): the detection rule must be the same
// text everywhere, and every feature-file section a consumer cites must be one
// the generator mandates. A rename in one file fails here instead of in the field.
// Run: bun test  (from this directory)
import { test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DESTINATIONS } from "../harden-rules/check-ledger";

const skills = join(import.meta.dir, "..");
const read = (p: string) => readFileSync(join(skills, p), "utf8");
// Prose reflows: a contract phrase that wraps across a line break is still the
// same text (field: three phrase checks went red on a wrapped line, twice), so
// phrase checks — positive and negative — match on whitespace-collapsed text.
// Strings an agent copies into a shell (the detection command, the pid path, the
// evidence roots) and regexes over line structure (the ladder row) read the raw
// file: there a line break is a defect.
const flat = (s: string) => s.replace(/\s+/g, " ");
const generator = read("create-verify-skill/SKILL.md");
const consumers = { "resolve-review": read("resolve-review/SKILL.md"), "review-pr": read("review-pr/SKILL.md") };

const DETECTION = "find . -path '*/skills/verify-*/SKILL.md' -not -path '*/node_modules/*'";

test("the verify-skill detection rule is one text, in the generator and every consumer", () => {
  expect(generator).toContain(DETECTION);
  for (const [name, text] of Object.entries(consumers)) {
    expect(text, name).toContain(DETECTION);
    expect(flat(text), `${name} must not fall back to a shell glob`).not.toMatch(/at `\*\/skills\/verify-\*\/SKILL\.md`/);
  }
});

test("every feature-file section a consumer cites is one the generator mandates", () => {
  const featureMap = generator.slice(generator.indexOf("## 3. Write the feature map"), generator.indexOf("## 4."));
  const mandated = [...featureMap.matchAll(/^\d+\. \*\*([^*]+)\*\*/gm)].map((m) => m[1]);
  expect(mandated).toEqual(["Paths", "Personas", "How to get to it (user POV)", "Driving it with ‹harness›", "Proof", "Gotchas"]);
  for (const [name, text] of Object.entries(consumers)) {
    const cited = [...text.matchAll(/\*\*(Paths|Personas|Proof|Gotchas)\*\*/g)].map((m) => m[1]);
    expect(cited.length, `${name} cites no section`).toBeGreaterThan(0);
    for (const c of cited) expect(mandated, `${name} cites ${c}`).toContain(c);
  }
});

test("the evidence root and the phase-scoped layout are shared text", () => {
  expect(generator).toContain("review-report/verify/<feature>/<phase>-<sha7>/");
  expect(consumers["resolve-review"]).toContain("review-report/verify/<feature>/resolve-<sha7>/");
  expect(consumers["review-pr"]).toContain("review-report/verify/<feature>/review-<sha7>/");
});

// The light-tier predicate lives in exactly one place: the ladder row. Every
// restatement has drifted (field: "single file" beside a row that allowed two,
// then a README still saying "1 file" after the paragraph was fixed).
test("the light-tier predicate is stated once, in the ladder row", () => {
  const skill = consumers["review-pr"];
  expect(skill.match(/^\| \*\*light\*\* \|/gm)?.length).toBe(1);
  const restated = /light \(\d+ files?|single file under|one file under/i;
  for (const rel of ["review-pr/README.md", "../README.md", "../../../README.md", "review-fix/SKILL.md"]) {
    expect(read(rel), rel).not.toMatch(restated);
  }
  expect(skill.replace(/^\| \*\*light\*\* \|.*$/m, "")).not.toMatch(restated);
});

// Where a running instance keeps its pid file is a contract between the
// generator (which tells Launch where to write it) and check-clean.sh (which
// refuses to move review-report/ aside while those pids are alive). Field: the
// pid file lived under review-report/verify/ and a workspace reset archived it
// with another PR's findings while the server was still up.
test("the verify-skill runtime-state path is one text, in the generator and check-clean.sh", () => {
  const PIDS = "$(git rev-parse --git-dir)/verify/.pids";
  expect(generator).toContain(PIDS);
  expect(read("review-pr/check-clean.sh")).toContain(PIDS);
  expect(flat(generator)).not.toContain("review-report/verify/.pids");
});

// The shared-file rule narrows the Paths join by symbol. It is the generator's
// rule and every consumer cites it by that phrase (field: a three-file refactor
// of a shared helper selected eight journeys under the plain file join).
test("the shared-file narrowing rule is the generator's, cited by every consumer", () => {
  expect(flat(generator)).toContain("**A file listed by several features narrows by symbol.**");
  expect(generator).toContain("`not-affected`");
  for (const [name, text] of Object.entries(consumers)) expect(flat(text), name).toContain("narrows by symbol");
  expect(consumers["resolve-review"]).toContain("`not-affected`");
});

// The class mark is one field name across the reviewer, the renderer, the
// publisher, the fixer, and the hardener; the rule table it reads is one heading
// across the skill that keeps it and the two that consult it.
test("the class mark and the rule-table tokens are one text across producers and consumers", () => {
  // the producer sets the field by that name (anchored to the setting sentence,
  // so a rename that leaves a stray mention elsewhere still fails here)
  expect(flat(consumers["review-pr"])).toContain("sets `classEvidence`");
  expect(read("review-pr/render.ts")).toContain("classEvidence?: string");
  expect(read("review-pr/publish.ts")).toContain("classEvidence?: string");
  expect(flat(consumers["resolve-review"])).toContain("`classEvidence` (string)");
  expect(read("fix-the-class/SKILL.md")).toContain("`classEvidence`");
  // the rule table review-pr reads and fix-the-class/resolve-review/harden-rules
  // write: one heading, one column name, one prose-only token
  for (const token of ["## Rules and what enforces them", "Enforced by", "`prose only`"]) {
    for (const rel of ["fix-the-class/SKILL.md", "review-pr/SKILL.md", "resolve-review/SKILL.md", "harden-rules/SKILL.md"]) {
      expect(flat(read(rel)), `${rel} lacks ${token}`).toContain(token);
    }
  }
});

// harden-rules is a loop over fix-the-class and a gate script: the entry point
// it sends an agent to must exist there, and the destinations and the severity
// band its prose teaches must be the ones the script accepts.
test("harden-rules names fix-the-class's entry point, and its prose and its gate agree", () => {
  const skill = flat(read("harden-rules/SKILL.md"));
  expect(skill).toContain("entering as *a rule from a harden-rules ledger*");
  expect(flat(read("fix-the-class/SKILL.md"))).toContain("**A rule from a `harden-rules` ledger.**");
  const taught = [...read("harden-rules/SKILL.md").matchAll(/^\| `([a-z ]+)` \|/gm)].map((row) => row[1]);
  expect(taught).toEqual([...DESTINATIONS]);
  // every key the gate reads on a proof is one the prose shows on a row
  const gate = read("harden-rules/check-ledger.ts");
  const proofKeys = [...new Set([...gate.matchAll(/\b(?:proof|run)\.([a-z]+)/g)].map((use) => use[1]))].sort();
  expect(proofKeys).toEqual(["clean", "command", "exit", "lens", "plant", "reported", "severity"]);
  for (const key of proofKeys) expect(skill).toContain(`"${key}":`);
  // a hard rule is one the lens grades where review-pr marks a class
  const band = "`medium` or higher";
  expect(skill).toContain(band);
  expect(flat(consumers["review-pr"])).toContain(`**${band}**`);
  expect(gate).toContain('new Set(["medium", "high", "critical"])');
  expect(gate).toContain("Rules and what enforces them");
  // the flag step 5 passes is one the gate takes, and the README shows it
  // (field: the gate passed a tip that still held the old prose, reading only the base)
  expect(read("harden-rules/SKILL.md")).toContain("check-ledger.ts review-report/rules-ledger.json --shipped <the rule-files commit>");
  expect(gate).toContain('args.indexOf("--shipped")');
  expect(read("harden-rules/README.md")).toContain("check-ledger.ts [ledger] [--shipped <commit>]");
});

// Gate selection is one rule: CI's set, each gate shown to cover the changed
// files (field: a workspace `lint` passed while CI's `lint:ci` failed on script
// formatting it never scanned). review-pr states it once; the fix phase and the
// one-pass loop cite it by its opening words, and nobody still discovers gates
// by package-script name.
test("the gate-selection rule is review-pr's one statement, cited by the fix phase and review-fix", () => {
  const RULE = "pick gates from CI, and prove each one covers the changed files";
  const heading = `**${RULE[0].toUpperCase()}${RULE.slice(1)}.**`;
  const all = { ...consumers, "review-fix": read("review-fix/SKILL.md") };
  const statements = Object.values(all).map(flat).join("\n").split(heading).length - 1;
  expect(statements, "the rule is stated once, in review-pr").toBe(1);
  const pr = flat(consumers["review-pr"]);
  expect(pr).toContain(heading);
  for (const clause of ["never the nearest-sounding `package.json` script", "A changed file no gate covers is a hole", 'per "pick gates from CI" below']) {
    expect(pr, clause).toContain(clause);
  }
  for (const rel of ["resolve-review/SKILL.md", "review-fix/SKILL.md"]) expect(flat(read(rel)), rel).toContain(`**${RULE}**`);
  for (const [name, text] of Object.entries(all)) {
    expect(flat(text), `${name} still discovers gates by script name`).not.toMatch(/discover(ed)? (them )?from (its own )?`package\.json`/);
  }
});

// External runners are one rule for both branches that seat them, and the rule
// is a safety gate: a runner's reading mode stops edits, not commands, and its
// provider receives what the seat reads. Each sentence below is one a careless
// edit could soften without any behaviour test noticing.
test("the external-runner gate is stated once, both branches cite it, and its sentences hold", () => {
  const raw = consumers["review-pr"];
  const pr = flat(raw);
  expect(pr.split("**Runners are detected, never assumed.**").length - 1).toBe(1);
  const section = (heading: string) => {
    const from = raw.indexOf(heading);
    expect(from, `${heading} is missing`).toBeGreaterThan(-1);
    const next = raw.slice(from + heading.length).search(/\n#{2,4} /);
    expect(next, `${heading} has no following heading`).toBeGreaterThan(-1);
    return flat(raw.slice(from, from + heading.length + next));
  };
  const runners = section("#### External runners");
  for (const sentence of [
    "**A reading form stops edits, not commands.**",
    "An external seat runs only where an experiment may: an **owned checkout**, or a PR the repo's `## Trust` section covers",
    "the seat also needs its runner named on a `runners:` line in the base branch's `## Trust` section",
    "the seat is refused and noted",
    "**Each seat gets a scratch worktree, never the review checkout.**",
    "**A reading seat's brief carries the report-only lines itself**",
    "says the seat **has no shell**",
    "never quietly rerun on the host",
    "a reading seat is never handed a writing mode",
  ]) expect(runners, sentence).toContain(sentence);
  const panel = section("#### Panel branch");
  const interrogate = section("#### Interrogate branch");
  for (const [name, text] of [["Panel", panel], ["Interrogate", interrogate]] as const) expect(text, name).toContain('"External runners"');
  expect(panel).toContain("**One round, never a loop.**");
  expect(panel).toContain("bare `panel` is refused");
  // the table rows, whole: each reading form carries its no-edit switch and says where the answer is
  const row = (runner: string) => raw.split("\n").find((l) => l.startsWith(`| \`${runner}\``)) ?? "";
  expect(row("codex")).toContain('`codex exec -C <seat-dir> -s read-only [-m <model>] -o <answer-file> "<prompt>"` — the answer is `<answer-file>`');
  expect(row("agy")).toContain('`agy --print "<prompt>" --mode plan --sandbox [--model <id>] --print-timeout <seconds>s --output-format json`');
  expect(row("agy")).toContain("only when its `status` is `SUCCESS` and there is no `denied_actions` entry");
  // agy's writing form is its reading form without `--mode`: nothing else differs, and the sandbox stays
  expect(row("agy")).toContain("| the reading form **without `--mode`** (the CLI's default mode), still with `--sandbox`; the same answer rule |");
  // the template and both READMEs carry the owner's line
  for (const rel of ["review-pr/README.md", "../README.md"]) expect(read(rel), rel).toContain("`runners:`");
  expect(read("review-pr/REVIEW.example.md")).toMatch(/^<!-- runners: [a-z, ]+ -->$/m); // shipped commented out, like `execution:`
});

// The bundle's file names are a contract between the script that writes them
// and the text that tells each lens which to read. Checked in both directions,
// and across every doc that describes the materials: a contract this toolkit
// replaces has outlived its replacement in a sibling doc three times in one
// change (the bundle file, the index shape, the resolution log's name).
test("the bundle files are the same set in the script and the skill, and no doc keeps the single-file bundle", () => {
  const script = read("review-pr/build-bundle.sh");
  const written = [...script.matchAll(/>"\$out\/([a-z0-9-]+)\.md"/g)].map((m) => `${m[1]}.md`).sort();
  expect(written).toEqual(["common.md", "conventions.md", "diff.md", "intent.md", "primitives.md"]);
  const pr = flat(consumers["review-pr"]);
  for (const file of written) expect(pr, `the skill never names ${file}`).toContain(`\`${file}\``);
  const named = [...new Set([...pr.matchAll(/`bundle\/([a-z0-9-]+\.md)`/g)].map((m) => m[1]))];
  expect(named.length).toBeGreaterThan(0);
  for (const file of named) expect(written, `the skill names bundle/${file}, which the script does not write`).toContain(file);
  expect(pr).toContain("<this-skill-dir>/build-bundle.sh");
  for (const rel of ["review-pr/SKILL.md", "review-pr/README.md", "../README.md", "review-fix/SKILL.md", "resolve-review/SKILL.md", "review-pr/lenses/finding-style.md"]) {
    const text = flat(read(rel));
    for (const gone of ["context-bundle.md", "=== section:", "one bundle file"]) expect(text, `${rel} still says "${gone}"`).not.toContain(gone);
  }
});

// The commit the lenses read has one name and one meaning in every reader.
test("the reviewed commit is one term across the skill, the fixer, and the scripts", () => {
  const pr = flat(consumers["review-pr"]);
  expect(pr).toContain("Record it as `meta.reviewedSha`");
  expect(pr, "a seat or rerun worktree must be cut at the reviewed commit").not.toMatch(/git worktree add <[a-z-]+> <headSha>/);
  expect(pr).toContain("the commit it reviewed (`meta.reviewedSha`, else `meta.headSha`)"); // the manual reset fallback
  expect(pr, "the anchor rule names the commit the lenses read").not.toContain("Anchor to the head SHA**");
  expect(flat(read("review-pr/lenses/interrogate.md")), "a seat's worktree is cut at the reviewed commit").not.toContain("checked out at the head SHA");
  expect(flat(read("review-issues/SKILL.md"))).toContain("a review that recorded another `meta.reviewedSha` read a merged tree");
  const fixer = flat(consumers["resolve-review"]);
  expect(fixer).toContain("`meta.reviewedSha` when the review recorded one, else `meta.headSha`");
  expect(fixer).toContain("the commit the review read (`meta.reviewedSha`, else `meta.headSha`)");
  expect(read("review-pr/reset-workspace.sh")).toContain(".meta.reviewedSha // .meta.headSha");
  expect(read("review-pr/publish.ts")).toContain("checkReviewedSha(report.meta, "); // wired into main, not only defined
  expect(read("review-pr/render.ts")).toContain("|| offHead(m)) return \"\";"); // no line link off-head
});

// Two more contracts with readers outside SKILL.md.
test("the compact index shape and the archived resolution log are stated the same by every doc that uses them", () => {
  const INDEX = "`{ id, lens, severity, category, file, line, title, claim, mechanism, fix }`";
  for (const rel of ["review-pr/SKILL.md", "review-pr/lenses/finding-style.md"]) expect(flat(read(rel)), rel).toContain(INDEX);
  for (const rel of ["review-pr/SKILL.md", "resolve-review/SKILL.md", "review-issues/SKILL.md"]) {
    expect(flat(read(rel)), rel).toContain("`resolution-<label>.md`");
  }
  expect(read("review-pr/reset-workspace.sh")).toContain('"review-report/resolution-${label}.md"');
});

// What the guard's exit 3 compares is stated by the script and by both skills
// that tell an agent how to read it.
test("check-clean's tree comparison is described as status and content wherever it is described", () => {
  expect(read("review-pr/check-clean.sh")).toContain("xargs -0 cksum --");
  for (const rel of ["review-pr/SKILL.md", "resolve-review/SKILL.md"]) {
    const text = flat(read(rel));
    expect(text, rel).not.toContain("compares `git status --porcelain` before and after");
    expect(text, rel).toMatch(/compares the tree before and after[^.]*content/);
  }
});

// A journey proves sign-in only when it signs in the way a user does. Generated
// skills used to allow dev-only test routes for sign-in, which keep passing
// while the real sign-in is broken. No doc may state that replaced contract.
test("journeys sign in through the real form, and no doc keeps test-route sign-in", () => {
  const text = flat(generator);
  expect(text).toContain("**Sign in the way a user does**: fill the app's real sign-in form and submit it.");
  expect(text).toContain("**Sign in the way users do.**");
  const replaced = /dev-only test sign-in|the test sign-in works|agents can't sign in themselves/i;
  for (const rel of [
    "create-verify-skill/SKILL.md",
    "resolve-review/SKILL.md",
    "review-pr/SKILL.md",
    "review-pr/README.md",
    "review-pr/REVIEW.worked-example.md",
    "../README.md",
  ]) {
    expect(flat(read(rel)), rel).not.toMatch(replaced);
  }
});

// Repos that keep judgment-only rules in REVIEW.md instead of docs/conventions/
// still feed the conventions lens; verify.md must accept every citation the
// lens may write rather than refuting one as missing from docs/.
test("verify.md accepts every citation form the conventions lens writes", () => {
  const verify = flat(read("review-pr/verify.md"));
  for (const source of [
    "`REVIEW.md`",
    "`AGENTS.md`/`CLAUDE.md`",
    "`docs/conventions/**`",
    "`.cursor/rules/**`",
    "any other doc the orchestrator passed it",
    "a `Precedent` finding (`sibling: …`)",
    "a smell finding (`Fowler, …`)",
  ]) {
    expect(verify, source).toContain(source);
  }
});

// map-primitives lists the invariants nothing enforces, the primitives lens
// reads that list from the base map, and the report and the PR recap show its
// result. Four files, one vocabulary: a rename in any of them silently drops
// the "nothing enforces this" signal from every review.
test("an unenforced invariant means the same in the map, the lens, the report and the recap", () => {
  const map = flat(read("map-primitives/SKILL.md"));
  const lens = flat(read("review-pr/lenses/primitives.md"));
  expect(read("map-primitives/SKILL.md")).toMatch(/^    unenforced:$/m);
  expect(map).toContain("its invariants' enforcement is unknown, not absent");
  expect(lens).toContain("the base map lists under the primitive's `unenforced` key");
  expect(lens).toContain("its enforcement is unknown");
  expect(lens).toContain("`invariantsUnenforced`");
  for (const reader of ["render.ts", "recap.ts"]) {
    expect(read(`review-pr/${reader}`), reader).toContain("invariantsUnenforced");
  }
  // The orchestrator's skip rule and the lens's own copy of it agree that a
  // test the map names as a guard is not a "test-only" change.
  expect(lens).toContain("none of them is in a primitive's `sources`");
  expect(flat(read("review-pr/SKILL.md"))).toContain("none of them is in a primitive's `sources`");
});

// map-primitives sweeps a whole repo for the input shapes functions mishandle;
// the adversaries look for the same shapes in one change. The list has two
// copies because an adversary is handed its brief alone, so a shape added to
// one and not the other is a class only half the toolkit hunts.
test("map-primitives and the adversary brief name the same input shapes", () => {
  const section = (path: string, heading: RegExp) => read(path).split(heading)[1]?.split(/^## /m)[0] ?? "";
  const names = (text: string, item: RegExp) => [...text.matchAll(item)].map((match) => flat(match[1]));
  const step = section("map-primitives/SKILL.md", /^## Step 2c\b.*$/m);
  const swept = names(step, /^\d+\. \*\*([^*]+)\*\*:/gm);
  // A numbered item written another way (no bold name, no colon) would leave
  // the comparison without failing it.
  expect(swept.length, "every numbered item in Step 2c opens with **name**:").toBe(step.match(/^\d+\. /gm)?.length ?? 0);
  expect(swept.length).toBeGreaterThan(0);
  const briefed = names(section("review-pr/lenses/interrogate.md", /^## The brief$/m), /^- \*\*([^*]+)\*\*:/gm);
  expect(briefed.sort()).toEqual([...swept].sort());
});

test("the primitives lens classifies a new writer and a deleted guard, and lists a broken invariant once", () => {
  const lens = flat(read("review-pr/lenses/primitives.md"));
  // Each sentence closes a choice a live run of the lens had to make on its own.
  expect(lens).toContain("A new writer in a file outside `sources` (step 1's exception) is `composes` too");
  expect(lens).toContain("a test or guard deleted or loosened");
  expect(lens).toContain("one you put in `invariantsViolated` goes in no other list");
});

// The readiness grade has one definition (lenses/grade.md) and three places
// that must agree with it: the phase that runs it, the report shape, and the
// two scripts that print it. The caps are the part a grader may not soften.
test("the readiness grade is defined once and its caps, shape and readers agree", () => {
  const raw = consumers["review-pr"];
  const pr = flat(raw);
  const grade = flat(read("review-pr/lenses/grade.md"));
  for (const cap of [
    "a surviving `critical` or `high` finding",
    "a violated invariant",
    "a surviving `medium` finding",
    "a safety fact whose `status` is `unproven`",
    "a touched invariant in `invariantsUnenforced`",
    "a behavioural change that nothing in `exercised` ran",
    "Each cap reads one field of the packet",
    "A test with `seenRed: false` does not count",
    "**Unproven is not fine.**",
    "**Say what would raise it.**",
  ]) expect(grade, cap).toContain(cap);
  for (const field of ['"grade"', '"reason"', '"couldBreak"', '"exercised"', '"unproven"', '"raiseBy"']) {
    expect(read("review-pr/lenses/grade.md"), field).toContain(field);
    if (field !== '"reason"') expect(raw, field).toContain(field);
  }
  expect(pr).toContain("### Phase 3.6 — Readiness grade");
  expect(pr).toContain("**Two graders, one grade: the lower one stands.**");
  expect(pr).toContain("Do not send the answers back for a second round and do not average them");
  expect(pr).toContain("a grade above its cap is lowered to the cap");
  // Seen red means a test that passed with the change failed an assertion without it, not a file that stopped loading.
  expect(pr).toContain("Only a test that **passes here** is a candidate");
  expect(pr).toContain("Mark `seenRed: true` for each candidate that now **fails an assertion**");
  // Findings-only runs write no page, so they check the file the callers read.
  expect(pr).toContain("render.ts review-report/findings.json --check");
  expect(read("review-pr/render.ts")).toContain('outPath === "--check"');
  expect(pr).toContain("The verdict carries no confidence label");
  expect(raw).not.toContain('"confidence": "high" | "medium" | "low", "summary"');
  for (const reader of ["render.ts", "publish.ts"]) {
    expect(read(`review-pr/${reader}`), reader).toContain("readiness");
    expect(read(`review-pr/${reader}`), reader).not.toMatch(/(verdict|\bv)\??\.confidence/); // a preflight finding's own `confidence` stays
  }
  // the packet's fields are what the grader's brief says it is handed: every
  // key the brief names is in the packet's own block, not merely somewhere in the file
  const packet = raw.slice(raw.indexOf("**Assemble the evidence packet yourself"), raw.indexOf("`gates` and `uncovered` come from"));
  for (const key of ["triage", "blastRadius", "systemChange", "gates", "uncovered", "exercised", "findings", "lenses", "limitations"]) {
    expect(grade, key).toContain(`\`${key}\``);
    expect(packet, key).toContain(`"${key}"`);
  }
  // the lens returns its invariant lists per primitive; the packet says how they are joined
  expect(pr).toContain("`systemChange`'s two lists are the lens's per-primitive lists joined");
  // graded on what the report will carry, and the last run's packet never survives a reset
  expect(pr).toContain("**Then run Phase 3.6**");
  expect(read("review-pr/reset-workspace.sh")).toContain("rm -rf review-report/lenses review-report/bundle review-report/evidence.json");
  // every role in the table is in the README's list and the example's
  const roles = [...raw.matchAll(/^\| `([a-z-]+)` \| .* \| `(?:fast|balanced|strongest)` \|$/gm)].map((m) => m[1]);
  expect(roles).toContain("grader");
  const listed = (text: string, re: RegExp) => (text.match(re)?.[1] ?? "").split(/[\s,]+/);
  const inReadme = listed(read("review-pr/README.md"), /fills a role\s*\(([^)]*)\) mapped/);
  const inExample = listed(read("review-pr/REVIEW.example.md"), /Roles: ([^—]*)—/);
  for (const role of roles) {
    expect(inReadme, `README: ${role}`).toContain(role);
    expect(inExample, `REVIEW.example.md: ${role}`).toContain(role);
  }
  // the two callers that fix findings repeat the grade as one given before the fixes
  expect(flat(read("review-fix/SKILL.md"))).toContain("readiness as reviewed: <grade>");
  expect(flat(consumers["resolve-review"])).toContain("repeat it as *readiness as reviewed*");
});

// Interrogation runs by predicate, and the predicate reads a flag triage sets.
// `second` names the one other vendor that may receive a seat.
test("interrogate's default, the triage flag it reads, and the second-family arg are stated consistently", () => {
  const raw = consumers["review-pr"];
  const pr = flat(raw);
  // the small-diff path triages inline and still has to set the flag the predicate reads
  expect(pr).toContain("the `behavioural` flag as `lenses/triage.md` defines it");
  // a branch cannot name a vendor for its own review, and a runner's sandbox is not what bounds a writing seat
  expect(pr).toContain("so a branch cannot name a vendor for its own review");
  expect(pr).toContain("**`--sandbox` is not a boundary.**");
  expect(pr).toContain("**An adversary seat is the one writing seat.**");
  expect(flat(read("review-pr/lenses/triage.md"))).toContain("`behavioural` is `true` when the diff changes what the software does when it runs");
  expect(read("review-pr/lenses/triage.md")).toContain('"behavioural": true');
  expect(pr).toContain("triage set `behavioural: true`, the ladder picked the **medium tier or larger**, and the trust gate below passes");
  expect(pr).toContain("`interrogate=0` turns it off");
  expect(pr).toContain("- `second=<runner>[:<model>]`");
  expect(pr).toContain("a vendor receives a seat's materials only when it was named");
  expect(pr).toContain("on one that is not, the runner must also be on the `runners:` line of `## Trust`");
  expect(pr).not.toContain("only with the `interrogate[=N]` arg");
});

// The lenses read the repo's rules from the base ref, and a change can delete
// or reword the rule it breaks (a repo turning rule prose into tests does it
// in one diff). A skeptic that reads only the checkout finds no rule and
// refutes a valid finding, so the brief hands over the base ref and verify.md
// says to read the rule's file from it. Both must hold: one without the other
// is a ref nobody uses, or a command with nothing to fill it in.
test("a cited rule is looked up on the base ref: the brief hands it over and verify.md reads from it", () => {
  const LOOKUP = "`git show <base>:<path>`";
  const verify = flat(read("review-pr/verify.md"));
  expect(verify).toContain("and the **base ref** the review's rules were read from");
  expect(verify).toContain(`with ${LOOKUP}, before the checkout's copy`);
  expect(verify).toContain("a rule that is on base counts when the checkout no longer has it");
  expect(verify).toContain("the rule is in neither the base copy nor the checkout's");
  expect(verify, "a rule missing from the checkout alone must not refute").not.toContain("the rule is not in the file");
  const raw = consumers["review-pr"];
  const phase3 = flat(raw.slice(raw.indexOf("### Phase 3 — Verify"), raw.indexOf("### Phase 3.5")));
  expect(phase3).toContain("**A cited rule is looked up on base, whoever checks it.**");
  expect(phase3).toContain(`answered with ${LOOKUP} before the checkout's copy`);
  expect(phase3).toContain("the **base ref** (`<base>`)");
  expect(phase3).toContain("The citation fails only when the rule is in neither copy.");
});

// A finding kept alive by a rule the change removed looks like any other
// breach, and a verdict's note travels in no field. So the fact is one line of
// the finding's evidence: review-pr writes it and keeps it through dedupe,
// resolve-review finds it wherever it sits and asks where the rule went before
// it edits code back toward a rule the author may have retired.
test("a rule the change removes is said in the finding's evidence, and the fixer acts on that line", () => {
  const raw = consumers["review-pr"];
  const phase3 = flat(raw.slice(raw.indexOf("### Phase 3 — Verify"), raw.indexOf("### Phase 3.5")));
  const LINE = '*"Rule read from `<base>`; this change removes or rewords it."*';
  expect(phase3).toContain(`append one line to the finding's \`evidence\`, with the ref's name in place of \`<base>\`: ${LINE}`);
  expect(phase3).toContain("when Phase 4's dedupe merges it into another, carry the line over");
  const fixer = flat(consumers["resolve-review"]);
  expect(fixer).toContain(`whose \`evidence\` carries the line \`review-pr\` adds, ${LINE}`);
  expect(fixer, "dedupe appends lines after it, so the line is not always last").not.toContain("ends with the line");
  expect(fixer).toContain("**A rule this branch removes — check before you apply.**");
  // The verify pass that writes the line skips low/nitpick findings, which is
  // every conventions finding in a repo that caps craft at `low`. So the fixer
  // selects them without `verified` and reads the cited file itself.
  expect(flat(raw)).toContain("(skip `low`/`nitpick` to save budget)");
  expect(fixer).toContain("they carry no `verified` field: the second bullet, and a threshold of `low` or `nitpick`, select them without it");
  expect(fixer).toContain("So does one whose `rule` names a file that no longer holds that rule in your checkout");
});

// A tier, a threshold and a brief each have one statement the others point
// at. Whole-review runs found these read two ways (field: a diff over the
// shard threshold whose gate failed matched no ladder row; 6KB of context
// beside a 77KB diff read as "paste it"; a panel seat guessed which lens
// definitions to carry).
test("the ladder, the bundle threshold and a generalist's definitions are each stated once and pointed at", () => {
  const raw = consumers["review-pr"];
  const pr = flat(raw);
  // sharding names three conditions, and the row for what does not shard covers each way of failing them
  expect(pr).toContain("only when **all three** hold:");
  expect(raw).toMatch(/^\| \*\*full fan-out\*\* \| anything larger that does not shard: several areas under the shard threshold — or over it with fewer than 3 areas, or with the interfaces gate failing \|/m);
  // the bundle threshold counts the diff, here and in the README's diagram
  expect(pr).toContain("**Above ~10KB of materials — the trusted context and the diff together — bundle instead of inlining.**");
  expect(read("review-pr/README.md")).toContain("above ~10KB of context and diff");
  // every seat told to carry "the concatenated lens definitions" can find which ones
  expect(pr).toContain("**Which definitions a generalist carries.**");
  expect(pr).toContain('(the ones "Which definitions a generalist carries" below names)');
  // a base given as a commit, the verification note and a branch with no PR each have a rule
  expect(pr).toContain("**A base the user named as a commit**");
  expect(pr).toContain("has no field of its own: append it to the finding's `evidence` as a last paragraph that starts `Verified:`");
  expect(pr).toContain("(5) only when the first four found nothing, what the change says about itself");
});


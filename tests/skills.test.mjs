import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { findOversizedLines, findOversizedParagraphs, scanSkills } from './lint-lines.mjs';
import { EXPECTED_SKILLS, ROOT, SKILLS_DIR, locateSection, runAxis, skillDirectories, withAxisDir } from './helpers.mjs';

function hasFrontmatterFlag(lines) {
  const closingIndex = lines.findIndex((line, index) => index > 0 && line === '---');
  return lines.slice(0, closingIndex + 1).includes('disable-model-invocation: true');
}

test('findOversizedLines flags only long non-table non-fence lines', () => {
  const plain = ['short', 'a'.repeat(301)].join('\n');
  assert.deepEqual(findOversizedLines(plain), [{ line: 2, length: 301 }]);
  assert.deepEqual(findOversizedLines('|' + 'a'.repeat(300)), []);
  assert.deepEqual(findOversizedLines(['```', 'a'.repeat(301), '```'].join('\n')), []);
});
test('findOversizedParagraphs flags only long non-table non-fence blocks', () => {
  const plain = ['a'.repeat(401), 'b'.repeat(401)].join('\n');
  assert.deepEqual(findOversizedParagraphs(plain), [{ startLine: 1, length: 803 }]);
  const listItems = ['- ' + 'a'.repeat(500), '- ' + 'b'.repeat(500)].join('\n');
  assert.deepEqual(findOversizedParagraphs(listItems), []);
  const fenced = ['```', 'a'.repeat(801), '```'].join('\n');
  assert.deepEqual(findOversizedParagraphs(fenced), []);
});
test('lint-lines scanSkills flags planted long lines', () => {
  const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-lint-lines-test-'));
  try {
    const skillDir = path.join(fixtureRoot, '.agents', 'skills', 'ax-test');
    fs.mkdirSync(skillDir, { recursive: true });
    fs.writeFileSync(path.join(skillDir, 'SKILL.md'), 'short\n' + 'a'.repeat(301) + '\n');
    assert.deepEqual(scanSkills(fixtureRoot), [
      { file: '.agents/skills/ax-test/SKILL.md', kind: 'line', line: 2, length: 301 },
    ]);
  } finally {
    fs.rmSync(fixtureRoot, { recursive: true, force: true });
  }
});
test('skill set is exactly EXPECTED_SKILLS', () => {
  const actual = skillDirectories().sort();
  const expected = [...EXPECTED_SKILLS].sort();

  for (const directory of actual) {
    assert.ok(expected.includes(directory), `unexpected skill: ${directory}`);
  }
  for (const name of expected) {
    assert.ok(actual.includes(name), `missing skill: ${name}`);
  }
  assert.deepEqual(actual, expected);
});
test('each skill has valid frontmatter', () => {
  for (const name of EXPECTED_SKILLS) {
    const directory = path.join(SKILLS_DIR, name);
    assert.ok(fs.existsSync(directory), `${name}: missing skill directory`);

    const skillFile = path.join(directory, 'SKILL.md');
    assert.ok(fs.existsSync(skillFile), `${name}: missing SKILL.md`);

    const lines = fs.readFileSync(skillFile, 'utf8').split(/\r?\n/);
    assert.equal(lines[0], '---', `${name}: frontmatter must start with ---`);

    const closingIndex = lines.findIndex((line, index) => index > 0 && line === '---');
    assert.ok(closingIndex !== -1 && closingIndex < 10, `${name}: frontmatter must close within first 10 lines`);

    const frontmatter = lines.slice(1, closingIndex);
    assert.ok(frontmatter.includes(`name: ${name}`), `${name}: name must equal ${name}`);
    assert.ok(
      frontmatter.some((line) => /^description:\s*\S/.test(line)),
      `${name}: description must be non-empty`,
    );
    assert.ok(
      frontmatter.some((line) => line.startsWith('description:') && line.includes('Use when')),
      `${name}: description must contain trigger phrases`,
    );
  }
});
test('ax-code resumes only a READY-origin implementation', () => {
  const skill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.match(skill, /A new implementation requires `\*\*Status:\*\* READY`/);
  assert.match(skill, /An explicitly selected resume requires `\*\*Status:\*\* IN_PROGRESS` and `\*\*Implementation started from:\*\* READY`/);
  assert.match(skill, /verify `\*\*Status:\*\* READY`, then run `node <axis_root>\/\.axis\/axis\.mjs set-status <selected plan path> IN_PROGRESS --marker-ready`/);
  assert.match(skill, /Never add the marker to an existing `IN_PROGRESS` plan/);
  assert.ok(skill.includes('for S work print the selected brief path instead'), 'ax-code: S brief path handoff pin missing');
  assert.ok(skill.includes('for S work run `node <axis_root>/.axis/axis.mjs set-status <selected brief path> LOCKED`'), 'ax-code: S fix-first LOCKED pullback missing');
  assert.ok(review.includes('For an S brief: run `node <axis_root>/.axis/axis.mjs set-status <linked brief path> LOCKED`'), 'ax-review: S fix-loop no-status pin missing');
  assert.ok(review.includes('S brief verification passes -> run set-status <linked brief path> READY_FOR_REVIEW, then re-run review from step 2'), 'ax-review: S re-review pin missing');
  assert.ok(review.includes('Exception: S-brief fix-loop re-reviews'), 'ax-review: S re-review delegation exception pin missing');
  assert.ok(review.includes('inline by the main agent (no subagent; devil\'s-advocate record mandatory)'), 'ax-review: S re-review inline pin missing');
  assert.ok(review.includes('(never inline, except S-brief fix-loop re-reviews per the Hard Gates exception)'), 'ax-review: Step 3 header exception pin missing');
  assert.ok(review.includes('For pre-loop DONE: run no set-status command'), 'ax-review: pre-loop DONE no-status pin missing');
  assert.ok(review.includes('Pre-loop DONE -> set-status nothing'), 'ax-review: pre-loop DONE fix-loop pin missing');
  assert.ok(skill.includes('S brief is `LOCKED`'), 'ax-code: S stop loop LOCKED pin missing');
  assert.ok(!skill.includes('brief stays READY_FOR_REVIEW'), 'ax-code: stale S READY_FOR_REVIEW text remains');
  assert.ok(review.includes('set-status <linked brief path> LOCKED'), 'ax-review: S fix-start LOCKED command pin missing');
  assert.ok(review.includes('S brief verification fails -> brief is `LOCKED`'), 'ax-review: S verification failure LOCKED pin missing');
  assert.ok(!review.includes('brief stays READY_FOR_REVIEW'), 'ax-review: stale S READY_FOR_REVIEW text remains');
  assert.ok(review.includes('explicit LOCKED S brief -> stop, route to `/ax-code`'), 'ax-review: explicit LOCKED S brief route pin missing');
});
test('ax-code records baseline and caps fix attempts', () => {
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  assert.ok(code.includes('Baseline: PASS'), 'ax-code: baseline record missing');
  assert.ok(code.includes('maximum 3 attempts'), 'ax-code: retry cap missing');
  assert.ok(code.includes('never create a branch'), 'ax-code: no-branch gate missing');
  const stepsStart = plan.indexOf('## Atomic Steps');
  const testsAt = plan.indexOf('**Write Unit Tests**', stepsStart);
  const stepAt = plan.indexOf('**<Step Name>**', stepsStart);
  assert.ok(testsAt >= 0 && stepAt > testsAt, 'ax-plan template: Write Unit Tests must precede Step Name');
});
test('ax-grill triages S work and word caps are gone', () => {
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  const resolve = fs.readFileSync(path.join(SKILLS_DIR, 'ax-resolve', 'SKILL.md'), 'utf8');
  assert.ok(grill.includes('S short path (Recommended)'), 'ax-grill: S triage missing');
  assert.ok(grill.includes('## Implementation Steps'), 'ax-grill: S brief section missing');
  assert.ok(!grill.includes('25 words'), 'ax-grill: word cap remains');
  assert.ok(!plan.includes('<=40 words'), 'ax-plan: context word cap remains');
  assert.ok(!plan.includes('each <=25 words'), 'ax-plan: change word cap remains');
  assert.ok(code.includes('S brief explicitly selected with `**Status:** LOCKED` and an Implementation Steps section -> proceed without a plan'), 'ax-code: S gate phrase missing');
  assert.ok(grill.includes('M path (Recommended)'), 'ax-grill: M triage missing');
  assert.ok(grill.includes('**Size:**'), 'ax-grill: Size field missing');
  assert.ok(plan.includes('**Size:**'), 'ax-plan: Size field missing');
  const mLoad = plan.split('\n').find((line) => line.includes('**Size:** M') && line.includes('without asking'));
  assert.ok(mLoad && mLoad.includes('without asking'), 'ax-plan: M auto-load condition missing');
  assert.ok(resolve.includes('Continue with ax-code in this chat (Recommended)'), 'ax-resolve: M option missing');
  assert.ok(code.includes('M criteria exceeded'), 'ax-code: M exceed bullet missing');
});
test('no skill sets disable-model-invocation', () => {
  for (const name of EXPECTED_SKILLS) {
    const lines = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8').split(/\r?\n/);
    assert.equal(hasFrontmatterFlag(lines), false, `${name}: disable-model-invocation must not be set`);
  }
  assert.equal(hasFrontmatterFlag(['---', ...Array(11).fill('key: v'), 'disable-model-invocation: true', '---', 'body']), true);
  assert.equal(hasFrontmatterFlag(['---', 'name: x', '---', ...Array(9).fill('body'), 'disable-model-invocation: true']), false);
  assert.equal(hasFrontmatterFlag(['---', 'name: x', '---', 'disable-model-invocation: true']), false);
  assert.equal(hasFrontmatterFlag(['---', 'name: x', 'disable-model-invocation: true']), false);
});
test('ax-init resolves Work Dir relative to axis_root for root and child setups', () => {
  const init = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'SKILL.md'), 'utf8');
  assert.ok(init.includes('For any new setup (root or child), record `Work Dir: .axis/work` (relative to `<axis_root>`).'), 'ax-init: unified root/child Work Dir rule missing');
  assert.ok(init.includes('resolve absolute paths as-is and relative paths from `<axis_root>`.'), 'ax-init: axis_root relative resolution missing');
  assert.ok(!init.includes('<child-path>/.axis/work'), 'ax-init: stale child-path Work Dir remains');
  assert.ok(!init.includes('relative paths from workspace root'), 'ax-init: stale workspace-root relative resolution remains');
  assert.ok(!init.includes('For a new single-repository root setup, record `.axis/work`.'), 'ax-init: redundant root-only Work Dir bullet remains');
  assert.ok(init.includes('git -C <axis_root> check-ignore -q -- <work_dir>'), 'ax-init: ignored work-dir check missing');
  assert.ok(init.includes('Leave work dir ignored (Recommended)'), 'ax-init: leave ignored option missing');
  assert.ok(init.includes('Add gitignore exception so work is tracked'), 'ax-init: gitignore exception option missing');
  assert.ok(init.includes('Approve .gitignore write (Recommended)'), 'ax-init: gitignore write approval option missing');
});
test('ax-grill destination check rejects DONE resume', () => {
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  assert.ok(grill.includes('do not offer resume; say DONE briefs are terminal'), 'ax-grill: DONE resume rejection missing');
  assert.ok(grill.includes('never downgrade `PLANNED` to `LOCKED`'), 'ax-grill: preserve-status metadata pin missing');
  assert.ok(grill.includes('each linked plan at READY'), 'ax-grill: linked READY demotion pin missing');
  assert.ok(grill.includes('set-status <plan path> DRAFT'), 'ax-grill: DRAFT demotion command pin missing');
  assert.ok(grill.includes('stale-plan warning naming it'), 'ax-grill: IN_PROGRESS stale warning pin missing');
  assert.ok(grill.includes('DRAFT/DONE plans untouched'), 'ax-grill: DRAFT/DONE untouched pin missing');
  assert.ok(grill.includes('No content change -> no demotion, no warning'), 'ax-grill: no-change resume pin missing');
  assert.ok(grill.includes('capture the brief body as read at resume start'), 'ax-grill: resume body capture pin missing');
});
test('ax-review gates archive on brief DONE rollup', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(review.includes('Non-DONE sibling plan remains -> skip both `archive --dry-run` and `archive`; leave brief `PLANNED`.'), 'ax-review: non-DONE sibling skip rule missing');
  assert.ok(review.includes('archive --dry-run <linked brief path>'), 'ax-review: S brief dry-run pre-check missing');
  assert.ok(review.includes('only when this `DONE` transition completes brief `DONE` rollup'), 'ax-review: rollup gate on dry-run missing');
  assert.ok(review.includes('S brief prior `READY_FOR_REVIEW` (zero Plan lines case) -> run `node <axis_root>/.axis/axis.mjs archive --dry-run <linked brief path>` first'), 'ax-review: S brief LOW-only Finish DONE missing');
  assert.ok(review.includes('Under those same conditions (S exception to the else clause above)'), 'ax-review: S brief LOW-only Finish guard missing');
  assert.ok(review.includes('via the S PASSED branch or LOW-only Finish'), 'ax-review: S LOW-only Finish commit-question condition missing');
  const dryRunAt = review.indexOf('archive --dry-run <selected plan path>');
  const planDoneAt = review.indexOf('set-status <reviewed plan path> DONE');
  assert.ok(dryRunAt >= 0 && planDoneAt > dryRunAt, 'ax-review: archive --dry-run must precede set-status DONE on plan');
});
test('ax-code reports S-brief baseline and fix attempts in chat only', () => {
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  assert.ok(code.includes('S briefs run the baseline check and enforce the 3-attempt fix cap, reporting `Baseline:` and `Fix attempts: N/3` in chat output without editing the `LOCKED` S brief'), 'ax-code: S-brief chat-only verification reporting rule missing');
  assert.ok(code.includes('reset to 0/3 at each round start'), 'ax-code: per-round fix counter reset missing');
  assert.ok(code.includes('3-attempt cap applied per round'), 'ax-code: per-round 3-attempt cap wording missing');
  assert.ok(code.includes('At round start reset Fix attempts to 0/3'), 'ax-code: fix-first round-start reset missing');
  assert.ok(!code.includes('Loop may repeat any times with full status reset + re-run'), 'ax-code: unqualified repeat loop text remains');
});
test('brief template has Test Waiver section and ax-plan reads it', () => {
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  assert.ok(grill.includes('## Test Waiver'), 'ax-grill: Test Waiver section missing');
  assert.ok(grill.includes('- <reason unit tests are waived for this brief, or "None">'), 'ax-grill: Test Waiver placeholder missing');
  assert.ok(plan.includes('unless the selected brief\'s `## Test Waiver` section gives a reason other than the exact `None` (case-sensitive)'), 'ax-plan: Test Waiver gate missing');
  assert.ok(!plan.includes('unless explicitly waived in selected brief'), 'ax-plan: stale undefined waiver phrase remains');
});
test('lifecycle recovery rules are documented', () => {
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  const resolve = fs.readFileSync(path.join(SKILLS_DIR, 'ax-resolve', 'SKILL.md'), 'utf8');
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  assert.ok(plan.includes('Write the plan file before editing the brief'));
  assert.ok(plan.includes('sole silent-repair case'));
  assert.ok(plan.includes('do NOT rewrite the plan file'));
  assert.ok(plan.includes('no such crash window exists'));
  assert.ok(review.includes('run `node <axis_root>/.axis/axis.mjs set-status <reviewed plan path> DONE` only when prior `**Status:**` is `READY_FOR_REVIEW`'));
  assert.ok(review.includes('PASSED: DONE not set — prior status is not READY_FOR_REVIEW.'));
  assert.ok(review.includes('`DONE` → `/ax-grill`'));
  assert.ok(review.includes('PASSED: status already DONE.'));
  assert.ok(review.includes('Next step for new work:'));
  assert.ok(review.includes('READY -> /ax-code to implement'));
  assert.ok(review.includes('IN_PROGRESS -> /ax-code resume'));
  assert.ok(review.includes('DRAFT -> /ax-resolve'));
  assert.ok(review.includes('missing/unrecognized -> report the exact status and direct to the artifact\'s owning skill'));
  assert.ok(review.includes('report that `/ax-code` is still required'));
  assert.ok(review.includes('Commit (Recommended)'));
  assert.ok(!review.includes('Commit & Push (Recommended)'));
  assert.ok(review.includes('Brief Acceptance Criteria:** audit every brief Acceptance Criterion'));
  assert.ok(review.includes('Host without a subagent tool -> inspect inline yourself'));
  assert.ok(resolve.includes('Host without a subagent tool -> audit inline yourself'));
  assert.ok(resolve.includes("devil's-advocate section"));
  assert.ok(review.includes("devil's-advocate section"));
  assert.ok(resolve.includes('At least 2 counted challenges'));
  assert.ok(review.includes('At least 2 counted challenges'));
  assert.ok(resolve.includes('half-specified contract'));
  assert.ok(review.includes('fake-green test'));
  assert.ok(review.includes('node <axis_root>/.axis/axis.mjs archive <selected plan path>'));
  assert.ok(review.includes('Do nothing'));
  assert.ok(review.includes('only when tracked'));
  assert.ok(review.includes('do not ask; end'));
  assert.ok(code.includes('Before any selection, list every'));
  assert.ok(resolve.includes('`READY_FOR_REVIEW` → `/ax-review`'));
  assert.ok(plan.includes('Split `Change:` items into numbered sub-items'));
  assert.ok(plan.includes('over 2 sentences'));
  assert.ok(grill.includes('One assertion per Acceptance Criteria item'));
  assert.ok(grill.includes('| Condition | Decision | Exception |'));
  assert.ok(plan.includes('Write each outcome on its own line'));
  assert.ok(grill.includes('Write each outcome on its own line'));
});
test('Locate AXIS blocks are identical across skills', () => {
  const names = ['ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review'];
  const blocks = names.map((name) => locateSection(name));
  for (let i = 1; i < blocks.length; i++) assert.deepEqual(blocks[i], blocks[0], `${names[i]} Locate AXIS block differs from ${names[0]}`);
});
test('Locate AXIS blocks search ancestors and prioritize nearest match', () => {
  const names = ['ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review'];
  const block = locateSection('ax-grill').join('\n');
  for (const phrase of ['every ancestor to filesystem root', 'nearest-to-current-folder', 'Zero matches']) {
    assert.ok(block.includes(phrase), `Locate AXIS: missing "${phrase}"`);
  }
  for (const name of names) {
    const section = locateSection(name).join('\n');
    assert.ok(!section.includes('_shared/locate.md'), `${name}: Locate AXIS shared-file reference remains`);
  }
});
test('installed skills carry complete Locate section without shared file', () => {
  const names = ['ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review'];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-install-test-'));
  try {
    for (const name of names) {
      fs.cpSync(path.join(SKILLS_DIR, name), path.join(dir, name), { recursive: true });
    }
    const grill = fs.readFileSync(path.join(dir, 'ax-grill', 'SKILL.md'), 'utf8');
    assert.ok(grill.includes('Collect `.axis/context.md` matches'));
    assert.ok(grill.includes('Stored **Brief:**/**Plan:** links are filenames only'));
    const lines = grill.split(/\r?\n/);
    const start = lines.findIndex((line) => line.trim() === '## Locate AXIS');
    assert.ok(start >= 0, 'installed ax-grill: Locate AXIS heading missing');
    const next = lines.findIndex((line, index) => index > start && line.startsWith('## '));
    assert.deepEqual(lines.slice(start, next < 0 ? lines.length : next), locateSection('ax-grill'));
    for (const name of names) {
      const content = fs.readFileSync(path.join(dir, name, 'SKILL.md'), 'utf8');
      assert.ok(!content.includes('_shared/locate.md'), `${name}: installed skill references shared file`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test('skill guard coverage matches skillDirectories', () => {
  const guardedSkills = ['ax-init', 'ax-resolve', 'ax-grill', 'ax-plan', 'ax-code', 'ax-review'];
  assert.deepEqual(guardedSkills.sort(), skillDirectories().sort());
  const guardedFiles = guardedSkills.map((name) => path.join(SKILLS_DIR, name, 'SKILL.md'));
  assert.equal(guardedFiles.length, skillDirectories().length);
  for (const file of guardedFiles) assert.ok(fs.existsSync(file), `guard target missing: ${file}`);
});
test('Locate AXIS blocks select ADRs via the context ADR Index', () => {
  const block = locateSection('ax-grill').join('\n');
  assert.ok(block.includes('## ADR Index'), 'Locate AXIS: ADR Index rule missing');
  assert.ok(block.includes('when relevance is uncertain, read it'), 'Locate AXIS: uncertain relevance rule missing');
  assert.ok(block.includes('fall back to reading all ADRs'), 'Locate AXIS: fallback rule missing');
  assert.ok(block.includes('generate it on this call'), 'Locate AXIS: missing-index generation rule missing');
  assert.ok(block.includes('index line count differs'), 'Locate AXIS: index refresh rule missing');
  assert.ok(!block.includes('and `<axis_root>/docs/adr/`.'), 'Locate AXIS: whole ADR directory read remains');
  const init = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'SKILL.md'), 'utf8');
  assert.ok(init.includes('an empty `## ADR Index` section'), 'ax-init context must include empty ADR Index section');
  assert.ok(init.includes('**ADR index:**'));
  assert.ok(init.includes('ADR Index in `<axis_path>/.axis/context.md`'), 'ax-init AGENTS template must select ADRs via index');
});
test('brief and plan links are filename-only', () => {
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  const resolve = fs.readFileSync(path.join(SKILLS_DIR, 'ax-resolve', 'SKILL.md'), 'utf8');
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(!plan.includes('Keep absolute paths absolute'), 'ax-plan: absolute-path instruction remains');
  assert.ok(!plan.includes('**Brief:** <exact resolved'), 'ax-plan: exact resolved brief placeholder remains');
  assert.ok(!plan.includes('**Plan:** <exact resolved plan path>'), 'ax-plan: exact resolved plan placeholder remains');
  assert.ok(!resolve.includes('**Plan:** <exact resolved plan path>'), 'ax-resolve: exact resolved plan placeholder remains');
  assert.ok(plan.includes('**Brief:** <selected brief filename>'), 'ax-plan: filename-only brief placeholder missing');
  assert.ok(plan.includes('**Plan:** <plan filename>'), 'ax-plan: filename-only plan placeholder missing');
  assert.ok(resolve.includes('**Plan:** <plan filename>'), 'ax-resolve: filename-only plan repair missing');
  assert.ok(!resolve.includes('legacy absolute'), 'ax-resolve: legacy absolute wording remains');
  assert.ok(plan.includes('**Depends-On:** <prerequisite plan filename'), 'ax-plan: Depends-On placeholder missing');
  assert.ok(plan.includes('<brief-topic>-<subtopic>-plan.md'), 'ax-plan: sub-plan naming missing');
  assert.ok(plan.includes('Split as proposed (Recommended)'), 'ax-plan: split proposal missing');
  assert.ok(code.includes('NEVER start a sub-plan whose `**Depends-On:**` prerequisite is not DONE'), 'ax-code: Depends-On gate missing');
  assert.ok(code.includes('Depends-On sibling missing from `<work_dir>` root or its `**Status:**` line unreadable'), 'ax-code: Depends-On missing/unreadable gate missing');
  assert.ok(code.includes('a repeated filename (a plan depending on itself repeats immediately) -> stop, report the cycle chain by filename'), 'ax-code: Depends-On cycle gate missing');
  assert.ok(review.includes('if every `**Plan:**` line resolves in `<work_dir>` to a plan with `**Status:** DONE`'), 'ax-review: brief DONE rollup missing');
});
test('ax-init adds host pointers only to existing CLAUDE.md and GEMINI.md', () => {
  const init = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'SKILL.md'), 'utf8');
  assert.ok(init.includes('Host pointers (same approval)'), 'ax-init: host pointers under same approval missing');
  assert.ok(init.includes('`@AGENTS.md`'), 'ax-init: CLAUDE.md pointer line missing');
  assert.ok(init.includes('Read and follow the instructions in AGENTS.md in this directory.'), 'ax-init: GEMINI.md pointer sentence missing');
  assert.ok(init.includes('Pointer files that do not exist are not created'), 'ax-init: absent pointer files rule missing');
  assert.ok(init.includes('leaves pointer files byte-unchanged'), 'ax-init: denied approval pointer untouched rule missing');
  assert.ok(init.includes('has no line equal to `@AGENTS.md`'), 'ax-init: idempotence CLAUDE.md check missing');
  assert.ok(init.includes('include in the shown diff one appended final line `@AGENTS.md`'), 'ax-init: CLAUDE.md append instruction missing');
  assert.ok(init.includes('include in the shown diff one appended final line `@AGENTS.md` (insert a newline first when the file does not end with one)'), 'ax-init: combined CLAUDE.md newline-guard instruction missing');
  assert.ok(init.includes('including the workspace-root target when a child repository is selected'), 'ax-init: workspace-root pointer target missing');
  assert.ok(init.includes('insert a newline first when the file does not end with one'), 'ax-init: pointer newline guard missing');
  assert.ok(init.indexOf('Host pointers (same approval)') < init.indexOf('Approve AGENTS.md writes (Recommended)'), 'ax-init: pointer diff must precede approval ask');
});
test('Locate AXIS blocks document filename-only links without legacy recovery', () => {
  const block = locateSection('ax-grill').join('\n');
  assert.ok(block.includes('## Locate AXIS'), 'Locate AXIS: heading missing');
  assert.ok(block.includes('links are filenames only'), 'Locate AXIS: filename-only rule missing');
  assert.ok(!block.includes('Legacy absolute'), 'Locate AXIS: legacy recovery remains');
  assert.ok(!block.includes('basename'), 'Locate AXIS: basename wording remains');
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  assert.ok(code.includes('not found -> stop, no listing fallback'), 'ax-code: not-found stop wording missing');
});
test('ax-review offers working-tree scope when File Map is dirty', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(review.includes('Scope selection gate, per affected repository: compute in-scope dirty paths from the plan File Map via git diff --cached --name-only, git diff --name-only, git ls-files --others --exclude-standard, each scoped to File Map paths.'));
  assert.ok(review.includes('ask via native question tool: Full review (committed + working tree) (Recommended) / Review working-tree changes only (excludes committed changes).'));
  assert.ok(review.includes('review_scope = working-tree: skip all base verification below (show-ref, cat-file, merge-base, committed comparison)'));
  assert.ok(review.includes('review_scope = committed+working-tree:'));
  assert.ok(!review.includes('review_scope = committed:'));
  assert.ok(review.includes('committed excluded (note in report)'));
  assert.ok(review.includes('Inspect working tree without setting DONE (keep status incomplete)'));
  assert.ok(review.includes('Record the choice as review_scope for this run; re-runs from step 2 reuse it without asking.'));
  assert.ok(review.includes('reusing stored `review_scope` without re-asking the scope question'));
  assert.ok(review.includes('Scope question canceled -> stop, report REVIEW INCOMPLETE, never PASS.'));
  for (const phrase of ['refs/remotes/origin/HEAD', 'refs/heads/main', 'merge-base']) {
    assert.ok(review.includes(phrase), `ax-review: missing "${phrase}"`);
  }
});
test('ax-grill asks frontier rounds without a per-turn cap', () => {
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  for (const phrase of [
    'frontier is every open decision',
    'belongs to a later round',
    'no per-round question limit',
    'governs every ax-grill question',
  ]) {
    assert.ok(grill.includes(phrase), `ax-grill: missing "${phrase}"`);
  }
  assert.ok(!grill.includes('3-4 high-impact questions'), 'ax-grill: per-turn cap still present');
});
test('ax-grill specifies Turkish transliteration mapping matching ax-plan', () => {
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  assert.ok(grill.includes('ç→c, ğ→g, ı→i, İ→i, ö→o, ş→s, ü→u'), 'ax-grill: missing Turkish transliteration mapping');
});
test('ax-review Step 2 and Step 6 use compact decision tables', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  const step2Start = review.indexOf('2. **Choose and Verify Base Per Repository:**');
  const step3Start = review.indexOf('3. **Inspect Every Change Source Separately**');
  const step6Start = review.indexOf('6. **Handoff:**');
  assert.ok(step2Start >= 0 && step3Start > step2Start && step6Start > step3Start, 'ax-review: step markers missing');
  assert.ok(review.slice(step2Start, step3Start).includes('| :--- |'), 'ax-review: Step 2 missing decision table');
  assert.ok(review.slice(step6Start).includes('| :--- |'), 'ax-review: Step 6 missing decision table');
  assert.ok(Buffer.byteLength(review, 'utf8') < 23438, `ax-review: size ${Buffer.byteLength(review, 'utf8')} not smaller than 23438`);
});
test('Locate AXIS block is strictly shorter than pre-change 1645-char baseline', () => {
  const len = locateSection('ax-grill').join('\n').length;
  assert.ok(len < 1645, `Locate AXIS length ${len} not smaller than 1645`);
});
test('installed ax-init carries axis.mjs beside SKILL.md', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-init-install-test-'));
  try {
    const installed = path.join(dir, 'ax-init');
    fs.cpSync(path.join(SKILLS_DIR, 'ax-init'), installed, { recursive: true });
    const installedScript = path.join(installed, 'axis.mjs');
    const canonical = path.join(SKILLS_DIR, 'ax-init', 'axis.mjs');
    const normalize = (text) => text.replace(/\r\n?/g, '\n');
    assert.ok(fs.existsSync(installedScript), 'installed ax-init: axis.mjs missing beside SKILL.md');
    assert.equal(
      normalize(fs.readFileSync(installedScript, 'utf8')),
      normalize(fs.readFileSync(canonical, 'utf8')),
      'installed axis.mjs differs from canonical file',
    );
    const workDir = path.join(dir, 'work');
    fs.mkdirSync(workDir);
    const result = spawnSync(process.execPath, [installedScript, 'status', workDir], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, `installed axis.mjs status failed: ${result.stderr}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test('axis.mjs sync checks use normalized comparison and approval-gated updates', () => {
  const init = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'SKILL.md'), 'utf8');
  assert.ok(init.includes('Exception: approved `<axis_root>/.axis/axis.mjs` update under Workflow step 6.'), 'ax-init: Hard Gate exception missing');
  assert.ok(!init.includes('an existing file is preserved untouched'), 'ax-init: stale untouched rule remains');
  assert.ok(init.includes('Sibling missing/unreadable -> stop, report exact expected path and earlier writes; never invent content.'), 'ax-init: missing-sibling stop rule missing');
  assert.ok(init.includes('copy sibling verbatim'), 'ax-init: verbatim copy rule missing');
  assert.ok(init.includes('normalizing `\\r\\n` -> `\\n`'), 'ax-init: normalized comparison rule missing');
  assert.ok(init.includes('`Update axis.mjs (Recommended)`, `Show diff`, `Keep existing`'), 'ax-init: three-option approval prompt missing');
  assert.ok(init.includes('`Show diff` -> print unified diff, re-ask `Update axis.mjs (Recommended)` / `Keep existing`'), 'ax-init: Show diff re-ask missing');
  assert.ok(init.includes('`Update axis.mjs` -> write sibling verbatim, report `UPDATED` (write error -> stop, report path/error).'), 'ax-init: Update verbatim/write-error rule missing');
  assert.ok(init.includes('Missing target -> copy sibling verbatim, report `CREATED`.'), 'ax-init: CREATED status report missing');

  for (const name of ['ax-plan', 'ax-resolve', 'ax-code', 'ax-review']) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    const locate = locateSection(name).join('\n');
    assert.ok(!locate.includes('../ax-init/axis.mjs'), `${name}: sync check must stay outside Locate AXIS`);
    assert.ok(content.includes('Once per run before invoking `axis.mjs`, compare `<axis_root>/.axis/axis.mjs` against sibling `../ax-init/axis.mjs`'), `${name}: once-per-run sync check missing`);
    assert.ok(content.includes('normalizing `\\r\\n` -> `\\n`'), `${name}: normalized comparison missing`);
    assert.ok(content.includes('skip silently if sibling missing/unreadable; match -> no prompt, no write'), `${name}: missing-sibling/match rule missing`);
    assert.ok(content.includes('`Update axis.mjs (Recommended)`, `Show diff`, `Keep existing`'), `${name}: three-option prompt missing`);
    assert.ok(content.includes('`Show diff` prints unified diff and re-asks `Update axis.mjs (Recommended)` / `Keep existing`'), `${name}: Show diff re-ask missing`);
    assert.ok(content.includes('`Update axis.mjs` -> write sibling verbatim (write error -> stop, report exact path/error)'), `${name}: Update verbatim/write-error rule missing`);
    assert.ok(content.includes('`Keep existing`/unanswered -> leave untouched and continue using existing local copy'), `${name}: Keep existing fallback missing`);
  }

  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  assert.ok(!grill.includes('../ax-init/axis.mjs') && !grill.includes('Once per run before invoking'), 'ax-grill: sync ritual must stay out; only demotion set-status may reference axis.mjs');
  assert.ok(grill.includes('ADR 0016 exception for this one demotion command'), 'ax-grill: ADR 0016 demotion exception missing');

  const script = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'axis.mjs'), 'utf8');
  assert.ok(!/\bVERSION\b/.test(script), 'ax-init/axis.mjs: must not define VERSION constant');
  assert.ok(!script.includes('--version'), 'ax-init/axis.mjs: must not add --version flag');
});
test('ax-code and ax-review auto-discover eligible LOCKED S briefs alongside plans', () => {
  const filterPhrase = 'Also enumerate eligible `LOCKED` S briefs (`01-YYYY-MM-DD-<topic>-brief.md` in `<work_dir>` root, `archive/` excluded, `**Status:** LOCKED`, `**Size:** S` or `**Size:** S (approved exception)`, `## Implementation Steps`, zero `**Plan:**` lines)';
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  assert.ok(code.includes(filterPhrase), 'ax-code: eligible LOCKED S-brief filter missing');
  assert.ok(code.includes('same candidate pool as READY plans'), 'ax-code: combined pool wording missing');
  assert.ok(code.includes('Zero READY plans or eligible LOCKED S briefs'), 'ax-code: zero-candidate wording missing');
  assert.ok(code.includes('S brief selected (explicitly or auto-discovered eligible LOCKED S brief) -> proceed to S execution below.'), 'ax-code: Hard Gate S-brief wording missing');
  assert.ok(code.includes('S brief explicitly selected with `**Status:** LOCKED` and an Implementation Steps section -> proceed without a plan; invalid/missing/outside-work-dir selection -> stop, report exact path; multiple LOCKED S briefs -> question listing every exact path, never auto-select.'), 'ax-code: explicit-selection sentence must stay intact');
  assert.ok(code.includes('brief without `(approved exception)`'), 'ax-code: S-boundary stop marker exclusion missing');
  assert.ok(code.includes('skip the S-boundary stop'), 'ax-code: approved-exception bypass missing');
  assert.ok(code.includes('then load `/ax-plan` for the same brief'), 'ax-code: full-flow route to /ax-plan missing');
  assert.ok(code.includes('otherwise **Size:** L'), 'ax-code: full-flow L size fallback missing');
  assert.ok(code.includes('keep **Status:** LOCKED'), 'ax-code: full-flow LOCKED status preservation missing');
  assert.ok(code.includes('Post-pass fix-loop verification failure or stop before re-pass'), 'ax-code: post-pass failure LOCKED sub-bullet missing');

  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  assert.ok(grill.includes('**Size:** S (approved exception)'), 'ax-grill: Record rule approved-exception marker missing');
  assert.ok(grill.includes('append " (approved exception)"'), 'ax-grill: Output Template Size descriptor missing');
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  assert.ok(plan.includes('strip the marker before the copy check'), 'ax-plan: approved-exception Size strip missing');

  const reviewFilterPhrase = 'Also enumerate eligible `READY_FOR_REVIEW` S briefs (`01-YYYY-MM-DD-<topic>-brief.md` in `<work_dir>` root, `archive/` excluded, `**Status:** READY_FOR_REVIEW`, `**Size:** S` or `**Size:** S (approved exception)`, `## Implementation Steps`, zero `**Plan:**` lines)';
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(review.includes(reviewFilterPhrase), 'ax-review: eligible READY_FOR_REVIEW S-brief filter missing');
  assert.ok(review.includes('same candidate pool as READY_FOR_REVIEW plans'), 'ax-review: combined pool wording missing');
  assert.ok(review.includes('Zero reviewable plans or eligible READY_FOR_REVIEW S briefs'), 'ax-review: zero-candidate wording missing');
  assert.ok(review.includes('explicit LOCKED S brief -> stop, route to `/ax-code`'), 'ax-review: explicit LOCKED S-brief route missing');
  assert.ok(review.includes('and nothing explicitly selected'), 'ax-review: zero-candidate non-explicit qualifier missing');
  assert.ok(review.indexOf('Inspection mode: skip this handoff entirely') < review.indexOf('Stale context facts flagged'), 'ax-review: inspection guard must precede stale-ask handoff');
});
test('ax-review commit step includes tracked archived artifacts and non-ignored destinations', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(review.includes('Archived artifacts (plan, linked brief, listed sibling plans, or S brief) checked in `<axis_root>` repo'), 'ax-review: archived artifact check missing');
  assert.ok(review.includes('git -C <repo> ls-files --error-unmatch -- <old-path>'), 'ax-review: tracked old-path check missing');
  assert.ok(review.includes('git -C <repo> check-ignore -q -- <archive-path>'), 'ax-review: ignored archive-path check missing');
  assert.ok(review.includes('Include tracked deletions, skip archive destination (Recommended)'), 'ax-review: ask-before-excluding option missing');
  assert.ok(review.includes('ask once per commit run via native question tool before commit'), 'ax-review: ignored archive-path report note missing');
  assert.ok(!review.includes('remove `<old-path>` from `in-scope paths`'), 'ax-review: skip old-path deletion when archive ignored missing');
});
test('ax-review supports explicit waive for MEDIUM findings while blocking CRITICAL/HIGH', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(review.includes('Finish review (waive MEDIUM)'), 'ax-review: waive MEDIUM option missing');
  assert.ok(review.includes('`CRITICAL`/`HIGH` never DONE'), 'ax-review: CRITICAL/HIGH non-waivable rule missing');
  assert.ok(!review.includes('`MEDIUM`+ never DONE'), 'ax-review: stale MEDIUM+ never DONE rule remains');
  assert.ok(review.includes('CRITICAL/HIGH -> first; else any MEDIUM -> second; else `Finish review`'), 'ax-review: recommendation priority missing');
  assert.ok(review.includes('`Finish review` or `Finish review (waive MEDIUM)` chosen + transitioned to `DONE`'), 'ax-review: waive commit trigger missing');
});
test('M-bounds escalation notifies and switches to L without hard-stopping', () => {
  const grillLine = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8').split(/\r?\n/).find((l) => l.includes('M exceeds M bounds')) || '';
  const planLine = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8').split(/\r?\n/).find((l) => l.includes('exceed M bounds')) || '';
  const resolveLine = fs.readFileSync(path.join(SKILLS_DIR, 'ax-resolve', 'SKILL.md'), 'utf8').split(/\r?\n/).find((l) => l.includes('exceeds M bounds')) || '';
  const codeLine = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8').split(/\r?\n/).find((l) => l.includes('M criteria exceeded')) || '';
  assert.ok(grillLine.includes('print a 1-line note and switch to `L`') && grillLine.includes('; do not stop or ask.') && !grillLine.includes('Continue as full flow'));
  assert.ok(planLine.includes('print a 1-line note and write `**Size:** L`') && planLine.includes('; do not stop or ask.') && !planLine.includes('Continue as full flow'));
  assert.ok(resolveLine.includes('print a 1-line note, update `**Size:** L`') && resolveLine.includes('`L` handoff') && resolveLine.includes('; do not stop or ask.'));
  assert.ok(codeLine.includes('M criteria exceeded mid-flight') && codeLine.includes('continue under `L` handoff; do not stop or ask.') && !codeLine.includes('ask full-flow'));
});
test('ax-grill clarifies what S exception skips', () => {
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  assert.ok(grill.includes('`S exception (skips ax-plan and ax-resolve)`'), 'ax-grill: clarified S exception label missing');
  assert.ok(!grill.includes('`S exception`'), 'ax-grill: bare S exception label remains');
});
test('planned ADRs append one index line to context ADR Index via ax-code', () => {
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  assert.ok(plan.includes('appending one index line (`path — title [keywords]`) to `## ADR Index` in `<axis_root>/.axis/context.md`'));
  const locate = locateSection('ax-code').join('\n');
  assert.ok(locate.includes('`ax-grill` (when recording an ADR) and `ax-code` (when creating a planned ADR) append to it'));
});
test('workflow handoffs recommend fresh chat by task size', () => {
  const resolveLines = fs.readFileSync(path.join(SKILLS_DIR, 'ax-resolve', 'SKILL.md'), 'utf8').split(/\r?\n/);
  const codeLines = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8').split(/\r?\n/);
  const resolveM = resolveLines.find((line) => line.includes('If the plan `**Size:** M`'));
  const resolveOther = resolveLines.find((line) => line.includes('Otherwise, ask via the native question tool:') && line.includes('Plan is `READY`'));
  const codeS = codeLines.find((line) => line.includes('For an `S` brief'));
  const codePlan = codeLines.find((line) => line.includes('For a plan'));
  assert.ok(resolveM && resolveM.includes('Continue with ax-code in this chat (Recommended)'), 'ax-resolve: M plan must recommend same chat');
  assert.ok(resolveOther && resolveOther.includes('Start fresh chat & run ax-code (Recommended)'), 'ax-resolve: non-M plan must recommend fresh chat');
  assert.ok(!resolveOther.includes('Continue with ax-code in this chat (Recommended)'), 'ax-resolve: non-M plan must not recommend same chat');
  assert.ok(codeS && codeS.includes('Continue with ax-review in this chat (Recommended)'), 'ax-code: S brief must recommend same chat');
  assert.ok(codePlan && codePlan.includes('Start fresh chat & run ax-review (Recommended)'), 'ax-code: plan must recommend fresh chat');
  assert.ok(!codePlan.includes('Continue with ax-review in this chat (Recommended)'), 'ax-code: plan must not recommend same chat');
});
test('ax-code reuses valid existing baseline when no edits occurred since', () => {
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  assert.ok(code.includes('non-placeholder `- Baseline: PASS|FAIL ...` recorded at current `HEAD` with no edits since, reuse it instead of re-running baseline.'));
  assert.ok(code.includes('exact context test commands already passed in this chat with no edits since, reuse that result as `Baseline:` instead of re-running.'));
});
test('ax-resolve step 5 verifies brief link and inspection record before set-status READY', () => {
  const resolve = fs.readFileSync(path.join(SKILLS_DIR, 'ax-resolve', 'SKILL.md'), 'utf8');
  const briefCheck = resolve.indexOf('verify the linked brief link');
  const recordCheck = resolve.indexOf("subagent's inspection record is present");
  const setReady = resolve.indexOf('set-status <selected plan path> READY');
  assert.ok(briefCheck > 0 && recordCheck > 0 && setReady > 0, 'ax-resolve: step 5 anchors missing');
  assert.ok(briefCheck < setReady, 'ax-resolve: brief check must precede set-status READY');
  assert.ok(recordCheck < setReady, 'ax-resolve: inspection record check must precede set-status READY');
});
test('ax-plan split handoff lists sub-plans in Depends-On order', () => {
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  const handoff = plan.slice(plan.indexOf('5. **Handoff:**'));
  assert.ok(handoff.includes('Depends-On` order'), 'ax-plan: split handoff must list Depends-On order');
  assert.ok(handoff.includes('<first_sub_plan_path>'), 'ax-plan: split handoff must target <first_sub_plan_path>');
});
test('skills auto-invoke ax-init on missing context or axis.mjs and ax-init syncs ADR README', () => {
  const locate = locateSection('ax-grill').join('\n');
  assert.ok(locate.includes('load `ax-init` via the `skill` tool and initialize'), 'Locate AXIS: missing auto ax-init rule');
  for (const name of ['ax-plan', 'ax-resolve', 'ax-code', 'ax-review']) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    assert.ok(content.includes('load `ax-init` via the `skill` tool to create it'), `${name}: missing auto ax-init on missing axis.mjs`);
    assert.ok(content.includes('Exit nonzero -> stop, report exact path/command/exit'), `${name}: missing nonzero exit stop`);
  }
  const init = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'SKILL.md'), 'utf8');
  assert.ok(init.includes('Update ADR README (Recommended)'), 'ax-init: missing ADR README sync prompt');
  assert.ok(init.includes('approved `<axis_root>/docs/adr/README.md` update'), 'ax-init: missing ADR README Hard Gate exception');
  assert.ok(init.includes('Initialize these files (Recommended)'), 'ax-init: missing create-if-missing approval option');
  assert.ok(init.includes('Cancel -> write nothing from step 4 onward'), 'ax-init: missing create-if-missing Cancel semantics');
  assert.ok(init.includes('compute the missing set'), 'ax-init: missing create-if-missing set computation');
  assert.ok(init.includes('If that set is non-empty, list it'), 'ax-init: missing create-if-missing listing condition');
});
test('ax-review restores pre-loop status when markerless fix loop verification fails', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(review.includes('marker present -> restore nothing: leave `IN_PROGRESS`'), 'ax-review: marker-present branch missing');
  assert.ok(review.includes('marker absent -> `set-status` recorded pre-loop value'), 'ax-review: markerless restore branch missing');
});
test('subagent error recovery and ax-code fix-cap return to ax-resolve', () => {
  for (const name of ['ax-resolve', 'ax-review']) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    assert.ok(content.includes('retry once'), `${name}: missing subagent retry rule`);
    assert.ok(content.includes('Fall back to inline adversarial audit (Recommended)'), `${name}: missing inline adversarial fallback option`);
    assert.ok(content.includes("devil's-advocate rules below mandatory"), `${name}: missing mandatory devil's-advocate note`);
    assert.ok(content.includes('`Stop here`'), `${name}: missing Stop here outcome`);
  }
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  assert.ok(code.includes('Return plan to DRAFT and run ax-resolve'), 'ax-code: missing DRAFT return option');
  assert.ok(code.includes('set-status <selected plan path> DRAFT --clear-marker'), 'ax-code: missing DRAFT --clear-marker command');
  assert.ok(code.includes('load skill `ax-resolve` via the `skill` tool'), 'ax-code: missing ax-resolve skill load');
  assert.ok(code.includes('`S` brief options: `Stop here (Recommended)`, `Try one more fix`.'), 'ax-code: missing S brief exclusion');
  const draftClear = runAxis(['set-status', 'plan.md', 'DRAFT', '--clear-marker'], {
    'plan.md': '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n',
  });
  assert.equal(draftClear.result.status, 0, draftClear.result.stderr);
  assert.equal(draftClear.files['plan.md'], '**Status:** DRAFT\n');
});
test('ax-review guards Commit & Push on default branch', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(review.includes('Default-branch guard:'), 'ax-review: default-branch guard missing');
  assert.ok(review.includes('`main`, `master`, or matches `origin/HEAD`'), 'ax-review: default-branch check missing');
  assert.ok(review.includes('Keep local commit only (Recommended)'), 'ax-review: keep local commit option missing');
  assert.ok(review.includes('Push to <branch> anyway'), 'ax-review: push override option missing');
  assert.ok(review.includes('push=skipped: default branch'), 'ax-review: skip report missing');
});
test('workflow friction improvements are documented across skills', () => {
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(plan.includes('new files/interfaces whose types do not yet exist'), 'ax-plan: test-order exception missing');
  assert.ok(grill.includes('Confirmed M: interrogate until zero open points remain'), 'ax-grill: M zero-open-points rule missing');
  assert.ok(grill.includes('Eliminate all ambiguity before planning'), 'ax-grill: Objective all-ambiguity rule missing');
  assert.ok(!grill.includes('Eliminate all critical ambiguity'), 'ax-grill: stale critical-only Objective remains');
  assert.ok(grill.includes('Confirmed S: interrogate until zero open points remain'), 'ax-grill: S zero-open-points rule missing');
  assert.ok(grill.includes('Once zero open points remain (or the user explicitly says lock)'), 'ax-grill: Lock Brief zero-open-points trigger missing');
  assert.ok(!grill.includes('interrogate critical ambiguity only'), 'ax-grill: stale critical-only shortcut remains');
  assert.ok(grill.includes('Skip (Recommended)'), 'ax-grill: glossary Skip (Recommended) missing');
  assert.ok(code.includes('scoped/targeted baseline command'), 'ax-code: scoped baseline option missing');
  assert.ok(!review.includes('remove `<old-path>` from `in-scope paths`'), 'ax-review: skip old-path deletion missing');
});
test('ax-review inspection mode is explicit-READY-only', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(review.includes('except an explicitly selected READY plan, which enters inspection mode'), 'ax-review: explicit READY inspection mode missing');
  assert.ok(review.includes('Inspection mode: skip this handoff entirely'), 'ax-review: inspection mode commit handoff guard missing');
  assert.ok(review.includes('offer only `**Status:** READY_FOR_REVIEW`'), 'ax-review: enumeration unchanged missing');
  assert.ok(!review.includes('Inspection mode handoff: report findings only'), 'ax-review: stale inspection mode handoff text remains');
});

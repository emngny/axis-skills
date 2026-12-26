import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { DEFAULT_SKILL_BYTE_LIMIT, SKILL_BYTE_LIMITS, findOversizedFileBytes, findOversizedLines, findOversizedParagraphs, scanSkills } from './lint-lines.mjs';
import { EXPECTED_SKILLS, ROOT, SKILLS_DIR, locateSection, runAxis, sharedLocateSection, sharedSection, sharedText, skillDirectories, withAxisDir } from './helpers.mjs';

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
test('lint-lines enforces per-skill byte budgets', () => {
  assert.equal(SKILL_BYTE_LIMITS['ax-review'], 18432);
  assert.equal(DEFAULT_SKILL_BYTE_LIMIT, 16384);
  assert.equal(findOversizedFileBytes('ax-review', 'a'.repeat(18432)), null);
  assert.deepEqual(findOversizedFileBytes('ax-review', 'a'.repeat(18433)), { bytes: 18433, limit: 18432 });
  assert.equal(SKILL_BYTE_LIMITS['ax-code'], 16535);
  assert.equal(findOversizedFileBytes('ax-code', 'a'.repeat(16535)), null);
  assert.deepEqual(findOversizedFileBytes('ax-code', 'a'.repeat(16536)), { bytes: 16536, limit: 16535 });
  const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-lint-bytes-test-'));
  try {
    const reviewDir = path.join(fixtureRoot, '.agents', 'skills', 'ax-review');
    fs.mkdirSync(reviewDir, { recursive: true });
    fs.writeFileSync(path.join(reviewDir, 'SKILL.md'), ('- ' + 'a'.repeat(98) + '\n').repeat(183));
    assert.deepEqual(scanSkills(fixtureRoot), [
      { file: '.agents/skills/ax-review/SKILL.md', kind: 'bytes', bytes: 18483, limit: 18432 },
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
  const resolve = fs.readFileSync(path.join(SKILLS_DIR, 'ax-resolve', 'SKILL.md'), 'utf8');
  assert.match(skill, /A new implementation requires `\*\*Status:\*\* READY`/);
  assert.match(skill, /An explicitly selected resume requires `\*\*Status:\*\* IN_PROGRESS` and `\*\*Implementation started from:\*\* READY`/);
  assert.match(skill, /verify `\*\*Status:\*\* READY`, then run `node <axis_root>\/\.axis\/axis\.mjs set-status <selected plan path> IN_PROGRESS --marker-ready`/);
  assert.match(skill, /Never add the marker to an existing `IN_PROGRESS` plan/);
  assert.ok(skill.includes('S work') && skill.includes('selected brief path'), 'ax-code: S brief path handoff missing');
  assert.ok(skill.includes('set-status <selected brief path> IN_PROGRESS'), 'ax-code: S fix-first IN_PROGRESS missing');
  assert.ok(review.includes('set-status <linked brief path> IN_PROGRESS'), 'ax-review: S fix-loop IN_PROGRESS missing');
  assert.ok(review.includes('set-status <linked brief path> READY_FOR_REVIEW'), 'ax-review: S re-review READY_FOR_REVIEW missing');
  assert.ok(review.includes('fix-loop re-reviews (Step 6, plan and S brief)'), 'ax-review: fix-loop inline exception missing');
  assert.ok(review.includes('| Plan | `READY_FOR_REVIEW` | `set-status READY_FOR_REVIEW` -> re-run review from step 2 inline by the main agent'), 'ax-review: Plan row inline re-review missing');
  assert.ok(resolve.includes('Audit again re-audits run inline by the main agent'), 'ax-resolve: Audit again inline exception missing');
  assert.ok(resolve.includes('return to step 2 inline (no new subagent; devil\'s-advocate record mandatory)'), 'ax-resolve: Audit again inline return missing');
  assert.ok(review.includes('inline by the main agent'), 'ax-review: S re-review inline missing');
  assert.ok(review.includes("devil's-advocate record mandatory"), 'ax-review: S re-review devil\'s-advocate missing');
  assert.ok(!review.includes('For pre-loop DONE'), 'ax-review: dead pre-loop DONE branch remains');
  assert.ok(!review.includes('Pre-loop DONE ->'), 'ax-review: dead DONE table row remains');
  assert.ok(!review.includes('| Plan | `READY` |') && !review.includes('| Plan | `DONE` |') && !review.includes('| Plan | `Other` |') && !review.includes('IN_PROGRESS` w/ marker'), 'ax-review: dead fix-loop rows remain');
  assert.ok(skill.includes('S brief stays IN_PROGRESS'), 'ax-code: S stop loop IN_PROGRESS missing');
  assert.ok(review.includes('S brief verification fails') && review.includes('brief stays IN_PROGRESS'), 'ax-review: S verification failure IN_PROGRESS missing');
  assert.ok(review.includes('explicit LOCKED S brief -> stop, route to `/ax-code`'), 'ax-review: explicit LOCKED S brief route missing');
});
test('ax-code records baseline and caps fix attempts', () => {
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  assert.ok(code.includes('Baseline: PASS'), 'ax-code: baseline record missing');
  assert.ok(code.includes('maximum 3 attempts'), 'ax-code: retry cap missing');
  assert.ok(code.includes('rewrite each `Unknown—ask at review` cell'), 'ax-code: starting-HEAD base recording missing');
  assert.ok(code.includes('explicit `Branch:`/`Commit:` rows stay'), 'ax-code: explicit base rows must stay untouched');
  assert.ok(code.includes('failure -> leave `Unknown`, report in chat'), 'ax-code: HEAD failure fallback missing');
  assert.ok(code.includes('record first bullet under plan `## Verification`'), 'ax-code: baseline bullet wording pin missing');
  assert.ok(code.includes('(note scope in `- Baseline:`)'), 'ax-code: scoped baseline note wording pin missing');
  assert.ok(code.includes('- Stop here -> end.'), 'ax-code: Stop here end pin missing');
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
  assert.ok(code.includes('LOCKED') && code.includes('Implementation Steps') && code.includes('proceed without a plan'), 'ax-code: S gate missing');
  assert.ok(grill.includes('M path (<=5 files, <=8 steps; plan+resolve in one chat) (Recommended)'), 'ax-grill: M triage missing');
  assert.ok(grill.includes('**Size:**'), 'ax-grill: Size field missing');
  assert.ok(plan.includes('**Size:**'), 'ax-plan: Size field missing');
  const mLoad = plan.split('\n').find((line) => line.includes('**Size:** M') && line.includes('without asking'));
  assert.ok(mLoad, 'ax-plan: M auto-load condition missing');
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
  assert.ok(init.includes('Work Dir: .axis/work'), 'ax-init: default Work Dir missing');
  assert.ok(init.includes('relative paths from `<axis_root>`'), 'ax-init: axis_root relative resolution missing');
  assert.ok(init.includes('git -C <axis_root> check-ignore -q -- <work_dir>'), 'ax-init: ignored work-dir check missing');
  assert.ok(init.includes('Add gitignore exception for shared AXIS files (Recommended)'), 'ax-init: shared-files exception option missing');
  assert.ok(init.includes('!.axis/context.md'), 'ax-init: context.md negation missing');
  assert.ok(init.includes('!.axis/GLOSSARY.md'), 'ax-init: GLOSSARY.md negation missing');
  assert.ok(init.includes('!.axis/axis.mjs'), 'ax-init: axis.mjs negation missing');
  assert.ok(init.includes('Leave shared AXIS files ignored'), 'ax-init: leave shared files ignored option missing');
  assert.ok(!init.includes('.axis/context.md`) stays ignored (exit 0)'), 'ax-init: stale sibling-stays-ignored claim remains');
  assert.ok(init.indexOf('!.axis/') < init.indexOf('/.axis/*') && init.indexOf('/.axis/*') < init.indexOf('!.axis/context.md'), 'ax-init: gitignore pattern order missing');
  assert.ok(init.includes('Leave work dir ignored (Recommended)'), 'ax-init: leave ignored option missing');
  assert.ok(init.includes('Add gitignore exception so work is tracked'), 'ax-init: gitignore exception option missing');
  assert.ok(init.includes('Approve bundled init writes (Recommended)'), 'ax-init: bundled write approval option missing');
  assert.ok(init.includes('Skip bundled init writes'), 'ax-init: bundled write skip option missing');
  assert.ok(init.includes('CANCELLED'), 'ax-init: bundled denial CANCELLED report missing');
  assert.ok(!init.includes('Approve .gitignore write (Recommended)'), 'ax-init: stale per-target gitignore approval remains');
  assert.ok(!init.includes('Approve AGENTS.md writes (Recommended)'), 'ax-init: stale per-target AGENTS approval remains');
  assert.ok(!init.includes('Initialize these files (Recommended)'), 'ax-init: stale initialize write gate remains');
  assert.ok(init.includes('template body (everything except the `## ADR Index` section) strictly under 250 tokens'), 'ax-init: body-only budget scope missing');
  assert.ok(init.includes('`Work Dir:`, empty `## Preferences` after it, an empty `## ADR Index` section'), 'ax-init: context section order missing');
  assert.ok(init.includes('ADR Index growth is exempt from this budget'), 'ax-init: index growth exemption missing');
  assert.ok(!init.includes('Keep it strictly under 250 tokens;'), 'ax-init: stale unscoped budget rule remains');
  assert.ok(init.includes('Explicit selection:** User-named resolved path in this chat'), 'ax-init: explicit selection definition missing');
  assert.ok(init.includes('handoff block'), 'ax-init: handoff block selection clause missing');
  assert.ok(init.includes('cannot be committed or backed up via Git from this folder'), 'ax-init: unversioned no-commit/no-backup wording pin missing');
  assert.ok(init.includes('report exact expected path and earlier writes'), 'ax-init: exact expected path wording pin missing');
  assert.ok(fs.readFileSync(path.join(SKILLS_DIR, 'ax-resolve', 'SKILL.md'), 'utf8').includes('Hosts without slash commands'), 'ax-resolve: slashless fallback missing');
  assert.ok(fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8').includes('Hosts without slash commands'), 'ax-code: slashless fallback missing');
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
  assert.ok(grill.includes('carrying `<selected_brief_path>`'), 'ax-grill: Revise return path carry missing');
  assert.ok(grill.includes('skip this check and rewrite that brief'), 'ax-grill: Revise destination-check skip missing');
  assert.ok(grill.includes('counts as resume for `**Status:**`/`**Plan:**` preservation and demotion'), 'ax-grill: carried-path resume binding missing');
  assert.ok(grill.includes('`<work_dir>/archive/<filename>`'), 'ax-grill: archive destination check missing');
  assert.ok(grill.includes('treat it as a DONE brief'), 'ax-grill: archive DONE treatment missing');
});
test('ax-review gates archive on brief DONE rollup', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(review.includes('- Run `node <axis_root>/.axis/axis.mjs complete --dry-run <selected plan or S-brief path>`.'), 'ax-review: complete --dry-run pre-check missing');
  assert.ok(review.includes('- Then run `node <axis_root>/.axis/axis.mjs complete <selected plan or S-brief path>`.'), 'ax-review: complete command missing');
  assert.ok(!review.includes('(validates rollup') && !review.includes('rolls up brief') && !review.includes('archives on all-siblings') && !review.includes('Archived artifacts are terminal'), 'ax-review: stale complete prose remains');
  const dryRunAt = review.indexOf('complete --dry-run <selected plan or S-brief path>');
  const completeAt = review.indexOf('complete <selected plan or S-brief path>');
  assert.ok(dryRunAt >= 0 && completeAt > dryRunAt, 'ax-review: complete --dry-run must precede complete');
});
test('ax-code reports S-brief baseline in chat and fix attempts in brief header', () => {
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  assert.ok(code.includes('Fix attempts: N/3') && code.includes('chat output'), 'ax-code: S-brief chat-only reporting missing');
  assert.ok(code.includes('0/3') && code.includes('per round'), 'ax-code: per-round fix counter reset missing');
  assert.ok(code.includes('**Fix attempts:**'), 'ax-code: S header counter missing');
  assert.ok(!code.includes('trailing brief-end line') && !code.includes('update trailing brief line') && !code.includes('trailing brief line'), 'ax-code: stale trailing counter wording remains');
  assert.ok(review.includes('**Fix attempts:**') && !review.includes('trailing brief-end line') && !review.includes('trailing brief line'), 'ax-review: header fix attempts missing or stale trailing wording remains');
  assert.ok(grill.includes('**Fix attempts:**'), 'ax-grill: Fix attempts template line missing');
  assert.ok(code.includes('set-status <selected brief path> IN_PROGRESS'), 'ax-code: S-start IN_PROGRESS missing');
  assert.ok(code.includes('Partial code'), 'ax-code: Partial code header missing');
  assert.ok(!code.includes('without editing the `LOCKED` S brief'), 'ax-code: stale chat-only counter rule remains');
  assert.ok(code.includes('BEFORE asking'), 'ax-code: Partial code written before ask missing');
  assert.ok(code.includes('Continue as full flow (Recommended)'), 'ax-code: full-flow option missing');
  assert.ok(code.includes('Stop here'), 'ax-code: stop-here option missing');
  assert.ok(code.includes('Keep written code (Recommended)'), 'ax-code: keep-code option missing');
  assert.ok(code.includes('Revert written code'), 'ax-code: revert option missing');
  for (const phrase of ['staged -> skip + warn', 'unstaged stays', 'pre-session-dirty tracked', 'per-file approval', 'unapproved stays + warn', 'listed once', 'show list, remove only approved', '(pre-existing untracked untouched)']) {
    assert.ok(code.includes(phrase), `ax-code: safe-revert phrase missing: ${phrase}`);
  }
  const sBriefLine = code.split('\n').find((l) => l.startsWith('  - S brief ->'));
  assert.ok(sBriefLine && !sBriefLine.includes('(no code written)'), 'ax-code: S-brief recovery option still claims no code written');
  assert.ok(sBriefLine && sBriefLine.includes('Reset brief to LOCKED (code may be written; Partial code header if present)'), 'ax-code: S-brief recovery qualified reset missing');
  assert.ok(code.includes('- Stop here -> ask `Keep written code (Recommended)`, `Revert written code`; Keep -> end.'), 'ax-code: Stop-here Abort bullet missing');
});
test('brief template has Test Waiver section and ax-plan reads it', () => {
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  const resolve = fs.readFileSync(path.join(SKILLS_DIR, 'ax-resolve', 'SKILL.md'), 'utf8');
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(grill.includes('## Test Waiver'), 'ax-grill: Test Waiver section missing');
  assert.ok(plan.includes('## Test Waiver') && plan.includes('`None`'), 'ax-plan: Test Waiver gate missing');
  assert.ok(code.includes('unless the linked brief') && code.includes('## Test Waiver has a reason other than exact `None`'), 'ax-code: Test Waiver gate missing');
  assert.ok(resolve.includes('skip if linked brief') && resolve.includes('## Test Waiver has reason other than exact `None`'), 'ax-resolve: Test Waiver gate missing');
  assert.ok(review.includes('(waived brief: missing-unit-tests HIGH suppressed)') && review.includes('waived-Test-Waiver absence is not a finding'), 'ax-review: Test Waiver suppression missing');
  assert.ok(plan.includes('Selected brief carries `**Partial code:**` -> read its listed paths first; map each into File Map/Atomic Steps as existing partial code to reuse or complete, never plan a blind rewrite of a listed file.'), 'ax-plan: Partial code accounting missing');
  assert.ok(grill.includes('**Partial code:** <comma-separated paths suffixed (modified)/(created)'), 'ax-grill: Partial code template field missing');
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
  assert.ok(review.includes('node <axis_root>/.axis/axis.mjs complete <selected plan or S-brief path>'));
  assert.ok(review.includes('when prior `**Status:**` is `READY_FOR_REVIEW`'));
  assert.ok(review.includes('PASSED: DONE not set') && review.includes('READY_FOR_REVIEW'));
  assert.ok(review.includes('output `PASSED: status already DONE. Next step for new work: /ax-grill.`'));
  assert.ok(review.includes('PASSED: status already DONE.'));
  assert.ok(review.includes('Next step for new work:'));
  assert.ok(review.includes('route by status: READY/IN_PROGRESS -> `/ax-code`, DRAFT -> `/ax-resolve`, missing/unrecognized -> report exact status, direct to owning skill.'));
  assert.ok(review.includes('DRAFT -> `/ax-resolve`'));
  assert.ok(review.includes('missing/unrecognized') && review.includes('owning skill'));
  assert.ok(!review.includes('report that `/ax-code` is still required'), 'ax-review: dead READY row text remains');
  assert.ok(review.includes('Commit (Recommended)'));
  assert.ok(!review.includes('Commit & Push (Recommended)'));
  assert.ok(review.includes('Brief Acceptance Criteria') && review.includes('Acceptance Criterion'));
  assert.ok(review.includes('Host without a subagent tool -> inspect inline yourself'));
  assert.ok(resolve.includes('Host without a subagent tool -> audit inline yourself'));
  assert.ok(!resolve.includes('If no subagent is available'), 'ax-resolve: stale no-subagent INCOMPLETE rule remains');
  assert.ok(resolve.includes('After retry/fallback is declined'), 'ax-resolve: declined-fallback rule missing');
  assert.ok(resolve.includes('RESOLVE INCOMPLETE'), 'ax-resolve: RESOLVE INCOMPLETE missing');
  assert.ok(!review.includes('no subagent or retry/fallback declined'), 'ax-review: stale no-subagent INCOMPLETE rule remains');
  assert.ok(review.includes('retry/fallback declined (`Stop here`) -> `REVIEW INCOMPLETE`'), 'ax-review: declined-fallback rule missing');
  assert.ok(resolve.includes('inspection record (subagent or inline)'), 'ax-resolve: generalized record rule missing');
  assert.ok(review.includes('inspection record (subagent or inline)'), 'ax-review: generalized record rule missing');
  assert.ok(resolve.includes('(sole exception: step 5 brief-link repair)'), 'ax-resolve: patch-only exception missing');
  assert.ok(resolve.includes('never inline when a subagent tool exists'), 'ax-resolve: unqualified never-inline remains');
  assert.ok(review.includes('-> subagent (when a subagent tool exists)'), 'ax-review: unqualified follow-up delegation remains');
  assert.ok(review.includes('absent -> REVIEW INCOMPLETE'), 'ax-review: bare INCOMPLETE shorthand remains');
  assert.ok(review.includes('node <axis_root>/.axis/axis.mjs complete --dry-run <selected plan or S-brief path>'));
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
test('shared Locate block and mini-Locate stay consistent across skills', () => {
  const names = ['ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review'];
  const shared = sharedSection('Locate').join('\n');
  for (const token of [/## Locate/, /Collect `\.axis\/context\.md` matches/, /1 match -> `<axis_root>`/, /Multiple -> ask exact path/, /`Work Dir:`/]) {
    assert.match(shared, token, `shared Locate: missing ${token}`);
  }
  const blocks = names.map((name) => locateSection(name));
  for (let i = 1; i < blocks.length; i++) assert.deepEqual(blocks[i], blocks[0], `${names[i]} Locate AXIS block differs from ${names[0]}`);
  for (const name of names) {
    assert.match(locateSection(name).join('\n'), /shared\.md`? §Locate/, `${name}: Shared Locate pointer token missing`);
  }
  const mini = blocks[0].join('\n');
  for (const token of [/Collect `\.axis\/context\.md` matches/, /1 match -> `<axis_root>`/, /Multiple -> ask exact path/, /`Work Dir:`/]) {
    assert.match(mini, token, `mini-Locate: missing shared rule ${token}`);
  }
});
test('Skill loading chain canonical contract lives in shared.md', () => {
  const shared = sharedText();
  for (const phrase of ['## Skill loading', 'host equivalent', 'read installed', 'handoff block', 'Skill loading fallback: <name> via <step>', '.agents/skills/', '~/.agents/skills/']) {
    assert.ok(shared.includes(phrase), `shared Skill loading: missing "${phrase}"`);
  }
  const loading = sharedSection('Skill loading').join('\n');
  for (const token of ['native question tool', '(Recommended)', 'plain text']) {
    assert.ok(loading.includes(token), `shared Skill loading: ask-user token missing "${token}"`);
  }
  for (const name of ['ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review']) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    assert.match(content, /ALWAYS ask user questions per \.\.\/ax-init\/shared\.md §Skill loading/, `${name}: ask-user shared pointer missing`);
    assert.ok(!content.includes('Fall back to plain text only if no such tool exists'), `${name}: ask-user fallback must stay in shared.md`);
    if (name === 'ax-resolve') {
      const askLine = content.split(/\r?\n/).find((line) => line.includes('ALWAYS ask user questions per'));
      assert.match(askLine ?? '', /same-chat-Recommended handoffs only/, 'ax-resolve: ask-line auto-continue exception missing');
    }
  }
});
test('host-adaptive loading pointers replace skill-tool mandates in skills', () => {
  for (const name of EXPECTED_SKILLS) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    assert.ok(!/via (the )?`?skill`? tool/.test(content), `${name}: unconditional skill tool mandate remains`);
    for (const line of content.split(/\r?\n/)) {
      for (const match of line.matchAll(/load (skill )?`?\/?ax-[a-z]+`?/g)) {
        assert.ok(line.includes('§Skill loading'), `${name}: unconditional load mandate remains: ${match[0]}`);
      }
    }
    assert.match(content, /§Skill loading/, `${name}: Skill loading pointer missing`);
  }
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  assert.match(code, /then load `ax-plan` per \.\.\/ax-init\/shared\.md §Skill loading/, 'ax-code: full-flow ax-plan load pointer missing');
  for (const name of ['ax-resolve', 'ax-code']) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    const slashless = content.split(/\r?\n/).find((line) => line.includes('Hosts without slash commands'));
    assert.match(slashless ?? '', /§Skill loading/, `${name}: slashless handoff missing Skill loading chain pointer`);
  }
  for (const name of ['ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review']) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    for (const token of [
      /Collect `\.axis\/context\.md` matches cwd, ancestors to root, child repos/,
      /uniq/,
      /0-> load `ax-init` \(§Skill loading\)/,
      /host skill tool\/equivalent/,
      /read installed `ax-init/,
      /\.agents\/skills\//,
      /~\/\.agents\/skills\//,
    ]) {
      assert.match(content, token, `${name}: mini-Locate zero line missing ${token}`);
    }
  }
});
test('shared Locate file carries the full Locate AXIS block moved from skills', () => {
  const shared = sharedLocateSection().join('\n');
  for (const phrase of [
    'Collect `.axis/context.md` matches',
    'Question canceled or dismissed -> stop: no location selected, modify no files.',
    'Stored **Brief:**/**Plan:** links are filenames only',
    'links are filenames only',
    'every ancestor to filesystem root',
    'nearest-to-current-folder',
    'Zero matches',
    'load `ax-init` via §Skill loading and initialize',
    'append to it',
    'refresh (add missing, drop stale) before selecting',
    '(1 line/ADR: path — title [keywords])',
  ]) {
    assert.ok(shared.includes(phrase), `shared Locate: missing "${phrase}"`);
  }
  assert.ok(!shared.includes('Legacy absolute'), 'shared Locate: legacy recovery remains');
  assert.ok(!shared.includes('basename'), 'shared Locate: basename wording remains');
  for (const name of ['ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review']) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    assert.ok(!content.includes('Stored **Brief:**/**Plan:** links are filenames only'), `${name}: old full Locate tail remains`);
  }
});
test('mini-Locate fallback and shared pointer are identical across the five Locate skills', () => {
  const names = ['ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review'];
  const blocks = names.map((name) => locateSection(name));
  for (let i = 1; i < blocks.length; i++) assert.deepEqual(blocks[i], blocks[0], `${names[i]} Locate AXIS block differs from ${names[0]}`);
  // Verbatim mini-Locate pin -> regex token (1:1):
  // 'Collect `.axis/context.md` matches' -> /Collect `\.axis\/context\.md` matches/
  // '1 match -> `<axis_root>`' -> /1 match -> `<axis_root>`/
  // 'nearest `(Recommended)`' -> /nearest `\(Recommended\)`/
  // '(self, ancestors upward, children)' -> /self, ancestors upward, children/
  // 'In-chat reuse' -> /In-chat reuse/
  // 'cancel -> stop, modify no files' -> /cancel -> stop, modify no files/
  // 'load `ax-init`' -> /load `ax-init`/
  // 'Preferences: read `## Preferences` in `.axis/context.md`; stored applies unasked (announce); absent/unknown -> ask' -> /Preferences: read `## Preferences` in `\.axis\/context\.md`; stored applies unasked \(announce\); absent\/unknown -> ask/
  // 'In memory only here' -> /In memory only here/
  // 'links are filenames only' -> /links are filenames only/
  // '`## ADR Index`' -> /`## ADR Index`/
  // '`Work Dir:` preserve' -> /`Work Dir:` preserve/
  const tokens = [
    /Collect `\.axis\/context\.md` matches/,
    /1 match -> `<axis_root>`/,
    /nearest `\(Recommended\)`/,
    /self, ancestors upward, children/,
    /In-chat reuse/,
    /cancel -> stop, modify no files/,
    /load `ax-init`/,
    /Preferences: read `## Preferences` in `\.axis\/context\.md`; stored applies unasked \(announce\); absent\/unknown -> ask/,
    /In memory only here/,
    /links are filenames only/,
    /`## ADR Index`/,
    /`Work Dir:` preserve/,
  ];
  assert.ok(sharedSection('Locate').length > 0, 'shared.md: Locate section missing');
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    const section = blocks[i].join('\n');
    assert.match(section, /Shared Locate: .*shared\.md`? §Locate/, `${name}: shared Locate pointer missing`);
    assert.ok(section.includes('shared.md missing; using mini-Locate'), `${name}: shared.md warn missing`);
    assert.ok(section.includes('shared.md §Locate absent; using mini-Locate'), `${name}: shared.md absent warn missing`);
    const miniStart = section.indexOf('### Mini-Locate');
    assert.ok(miniStart >= 0, `${name}: mini-Locate heading missing`);
    const mini = section.slice(miniStart);
    assert.ok(!mini.includes('../ax-init/shared.md'), `${name}: mini-Locate references shared.md`);
    const miniBytes = Buffer.byteLength(mini, 'utf8');
    assert.ok(miniBytes > 0 && miniBytes <= 800, `${name}: mini-Locate size ${miniBytes} outside 1..800`);
    for (const token of tokens) assert.match(mini, token, `${name}: mini-Locate missing ${token}`);
  }
});
test('stage precedence line sits directly under each skill title', () => {
  for (const name of EXPECTED_SKILLS) {
    const lines = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8').split(/\r?\n/);
    const title = lines.findIndex((l) => l.startsWith('# Skill: '));
    assert.ok(title >= 0, `${name}: skill title missing`);
    const line = lines[title + 1] ?? '';
    for (const token of ['Stage precedence', 'supersedes', 'gates expire', 'Safety stops']) {
      assert.ok(line.includes(token), `${name}: stage precedence line missing "${token}"`);
    }
  }
  const shared = sharedSection('Stage precedence').join('\n');
  for (const token of ['Stage precedence', 'supersedes', 'gates expire', 'Safety stops']) {
    assert.ok(shared.includes(token), `shared Stage precedence: missing "${token}"`);
  }
});
test('shared Locate pointer appears at ax-init step 2 with own-step fallback', () => {
  const init = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'SKILL.md'), 'utf8');
  assert.ok(init.includes('Shared Locate: first need this chat -> read `../ax-init/shared.md` §Locate once; reuse in chain, never re-read'), 'ax-init: shared Locate pointer missing');
  assert.ok(init.includes('missing/unreadable/§Locate absent -> ax-init\'s own steps below (no mini-Locate)'), 'ax-init: shared Locate fallback missing');
  assert.ok(!init.includes('### Mini-Locate'), 'ax-init: must not embed mini-Locate');
});
test('ax-init restores HEAD wording and Locate guard pins', () => {
  const init = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'SKILL.md'), 'utf8');
  for (const token of [
    /Request only a concise summary of stack, manifests, directories, and relevant constraints/,
    /Treat current directory as provisional workspace root/,
    /Inspect relevant manifests.*top-level directories \(max depth 2\)/,
    /Absent section\/key\/value or unknown -> `ask`; malformed duplicate key lines -> first wins/,
    /update\/insert one key line under `## Preferences` after `Work Dir:`, before `## ADR Index`/,
    /without `Work Dir:`, before `## ADR Index`/,
    /announce `Preference saved: <key>=<value>`.*apply once, write nothing/,
    /block appends in step 9 only if user approves exact proposed diff/,
    /location\/root, sync \(`Show diff`\), ADR README, Step 8 exceptions pre-bundle/,
  ]) {
    assert.match(init, token, `ax-init restored token missing: ${token}`);
  }
  for (const name of ['ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review']) {
    const section = locateSection(name).join('\n');
    assert.match(section, /Preferences: read `## Preferences` in `\.axis\/context\.md`; stored applies unasked \(announce\); absent\/unknown -> ask/, `${name}: mini Preferences line missing`);
  }
});
test('Locate AXIS blocks search ancestors and prioritize nearest match', () => {
  const names = ['ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review'];
  const block = sharedLocateSection().join('\n');
  for (const phrase of ['every ancestor to filesystem root', 'nearest-to-current-folder', 'Zero matches']) {
    assert.ok(block.includes(phrase), `shared Locate: missing "${phrase}"`);
  }
  for (const name of names) {
    const section = locateSection(name).join('\n');
    assert.ok(!section.includes('_shared/locate.md'), `${name}: Locate AXIS shared-file reference remains`);
  }
});
test('installed skills carry pointer and mini-Locate fallback without shared file', () => {
  const names = ['ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review'];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-install-test-'));
  try {
    for (const name of names) {
      fs.cpSync(path.join(SKILLS_DIR, name), path.join(dir, name), { recursive: true });
    }
    assert.ok(!fs.existsSync(path.join(dir, 'ax-init', 'shared.md')), 'install fixture must omit shared.md');
    for (const name of names) {
      const content = fs.readFileSync(path.join(dir, name, 'SKILL.md'), 'utf8');
      assert.ok(content.includes('../ax-init/shared.md'), `${name}: installed skill shared pointer missing`);
      assert.ok(content.includes('### Mini-Locate'), `${name}: installed skill mini-Locate fallback missing`);
      assert.ok(content.includes('shared.md missing; using mini-Locate'), `${name}: installed skill shared.md warn missing`);
      assert.ok(!content.includes('_shared/locate.md'), `${name}: installed skill references legacy shared file`);
    }
    const shared = sharedLocateSection().join('\n');
    assert.ok(shared.includes('Collect `.axis/context.md` matches'));
    assert.ok(shared.includes('Stored **Brief:**/**Plan:** links are filenames only'));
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
  const block = sharedLocateSection().join('\n');
  assert.ok(block.includes('## ADR Index'), 'shared Locate: ADR Index rule missing');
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
  assert.ok(plan.includes('directly under the `**Size:**` line'), 'ax-plan: Plan line must go under Size line');
  assert.equal(resolve.split('directly under the `**Size:**` line').length - 1, 2, 'ax-resolve: Plan line must go under Size line in both repair branches');
  assert.ok(!plan.includes('**Plan:** <plan filename>` directly under `**Status:**`'), 'ax-plan: stale Status placement remains');
  assert.ok(!resolve.includes('**Plan:** <plan filename>` directly under `**Status:**`'), 'ax-resolve: stale Status placement remains');
  assert.ok(!resolve.includes('legacy absolute'), 'ax-resolve: legacy absolute wording remains');
  assert.ok(plan.includes('**Depends-On:** <prerequisite plan filename'), 'ax-plan: Depends-On placeholder missing');
  assert.ok(plan.includes('<brief-topic>-<subtopic>-plan.md'), 'ax-plan: sub-plan naming missing');
  assert.ok(plan.includes('Split as proposed (Recommended)'), 'ax-plan: split proposal missing');
  assert.ok(plan.includes('`<work_dir>/archive/<target-filename>`'), 'ax-plan: archive target check missing');
  assert.ok(plan.includes('`<work_dir>/archive/<selected-brief-filename>`'), 'ax-plan: archive brief check missing');
  assert.ok(plan.includes('do not offer resume; start a distinct job via `/ax-grill`'), 'ax-plan: archive-only no-resume rule missing');
  assert.ok(code.includes('NEVER') && code.includes('**Depends-On:**') && code.includes('not DONE'), 'ax-code: Depends-On gate missing');
  assert.ok(code.includes('node <axis_root>/.axis/axis.mjs check-deps <selected plan path>'), 'ax-code: check-deps command missing');
  assert.ok(code.includes('Nonzero exit -> stop, report exact stderr output'), 'ax-code: check-deps nonzero gate missing');
  assert.ok(review.includes('- Then run `node <axis_root>/.axis/axis.mjs complete <selected plan or S-brief path>`.'), 'ax-review: complete command missing');
});
test('ax-init adds host pointers only to existing CLAUDE.md and GEMINI.md', () => {
  const init = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'SKILL.md'), 'utf8');
  assert.ok(init.includes('Host pointers'), 'ax-init: host pointers section missing');
  assert.ok(init.includes('`@AGENTS.md`'), 'ax-init: CLAUDE.md pointer line missing');
  assert.ok(init.includes('Read and follow the instructions in AGENTS.md in this directory.'), 'ax-init: GEMINI.md pointer sentence missing');
  assert.ok(init.includes('not created'), 'ax-init: absent pointer files rule missing');
  assert.ok(init.includes('byte-unchanged'), 'ax-init: denied approval pointer untouched rule missing');
  assert.ok(init.includes('step 10 reports each pointer target SKIPPED'), 'ax-init: denied pointer SKIPPED report pin missing');
  assert.ok(init.includes('workspace-root target'), 'ax-init: workspace-root pointer target missing');
  assert.ok(init.includes('newline'), 'ax-init: pointer newline guard missing');
  assert.ok(init.includes('Host pointers') && init.includes('Add these AGENTS.md/pointer diffs to bundle before asking.'), 'ax-init: pointer diff must join bundle before ask');
});
test('Locate AXIS blocks document filename-only links without legacy recovery', () => {
  const block = sharedLocateSection().join('\n');
  assert.ok(block.includes('## Locate'), 'shared Locate: heading missing');
  assert.ok(block.includes('links are filenames only'), 'shared Locate: filename-only rule missing');
  assert.ok(!block.includes('Legacy absolute'), 'shared Locate: legacy recovery remains');
  assert.ok(!block.includes('basename'), 'shared Locate: basename wording remains');
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  assert.ok(code.includes('not found -> stop, no listing fallback'), 'ax-code: not-found stop wording missing');
});
test('ax-review offers working-tree scope when File Map is dirty', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(review.includes('Scope selection gate'), 'ax-review: scope gate missing');
  assert.ok(review.includes('git diff --cached --name-only') && review.includes('git ls-files --others --exclude-standard'), 'ax-review: dirty path commands missing');
  assert.ok(review.includes('Full review (committed + working tree) (Recommended)'), 'ax-review: full review option missing');
  assert.ok(review.includes('Review working-tree changes only'), 'ax-review: working-tree option missing');
  assert.ok(review.includes('review_scope = working-tree'), 'ax-review: working-tree branch missing');
  assert.ok(review.includes('review_scope = committed+working-tree'), 'ax-review: combined branch missing');
  assert.ok(review.includes('committed excluded'), 'ax-review: committed excluded note missing');
  assert.ok(review.includes('Inspect working tree without setting DONE'), 'ax-review: incomplete inspection option missing');
  assert.ok(review.includes('reusing stored `review_scope`'), 'ax-review: review_scope reuse missing');
  assert.ok(review.includes('Scope question canceled'), 'ax-review: cancel handling missing');
  for (const phrase of ['refs/remotes/origin/HEAD', 'refs/heads/main', 'merge-base']) {
    assert.ok(review.includes(phrase), `ax-review: missing "${phrase}"`);
  }
  assert.ok(review.includes('Skip scope prompt; review_scope = committed+working-tree'), 'ax-review: Commit base scope skip missing');
  assert.ok(review.includes('Include out-of-scope files'), 'ax-review: out-of-scope include option missing');
  assert.ok(review.includes('Leave them (Recommended)'), 'ax-review: out-of-scope leave option missing');
});
test('ax-review filters Steps 2-3 collection by File Map pathspec and supports unborn HEAD', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  const step2Start = review.indexOf('2. **Choose and Verify Base Per Repository:**');
  const step3Start = review.indexOf('3. **Inspect Every Change Source Separately**');
  const step4Start = review.indexOf('4. **Audit 6 Dimensions:**');
  const step2 = review.slice(step2Start, step3Start);
  const step3 = review.slice(step3Start, step4Start);
  for (const phrase of [
    '-- <pathspec>',
    'plan File Map paths (S briefs: Implementation Steps paths)',
    'Every collection and base-verification command in Steps 2-3',
    'current plan File Map paths (S briefs: Implementation Steps paths) verbatim; no subtraction from it',
    'read transitive prereq File Maps via **Depends-On:** chain, checking **Status:** DONE, in `<work_dir>` root then `<work_dir>/archive/`',
    'prereq-only paths = prereq File Map paths not in current File Map',
    'missing/unreadable/non-DONE prereq -> no filter, normal warning, review continues',
    '`git rev-parse --verify -q HEAD` nonzero',
    'Committed source empty; skip base verification regardless of base row; keep working-tree sources',
    'PASSED reachable',
    'git diff <merge-base> HEAD -- <pathspec>',
    'git diff <id> HEAD -- <pathspec>',
    'git diff <empty-tree> HEAD -- <pathspec>',
    'git rev-parse --verify --quiet HEAD^',
  ]) {
    assert.ok(step2.includes(phrase), `ax-review Step 2: missing "${phrase}"`);
  }
  for (const gone of [
    'minus transitive DONE Depends-On prereq File Map paths',
    'note exclusions in report',
    'stay excluded even on `Include out-of-scope files`',
  ]) {
    assert.ok(!review.includes(gone), `ax-review: stale prereq wording remains "${gone}"`);
  }
  for (const phrase of [
    'git diff <base> HEAD -- <pathspec>',
    'git diff --cached -- <pathspec>',
    'git diff -- <pathspec>',
    'git ls-files --others --exclude-standard -- <pathspec>',
  ]) {
    assert.ok(step3.includes(phrase), `ax-review Step 3: missing "${phrase}"`);
  }
  assert.ok(review.includes('filtered to `<pathspec>` (File Map/reviewed paths; S brief: Implementation Steps)'), 'ax-review: Step 6 commit scope pathspec inconsistent');
});
test('ax-review preserves exact guard wording against byte-budget trims', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  for (const phrase of [
    'discover --json <work_dir>` once',
    'report name and `no matching entry`',
    'no status change/DONE/archive/fix-loop',
    'list exact paths with kinds and route by status',
    'still failing/incomplete',
    'ask once per commit run via native question tool before commit:',
    'marker presence; reset and record `- Fix attempts: 0/3` in plan `## Verification`',
    'read transitive prereq File Maps via **Depends-On:** chain, checking **Status:** DONE, in `<work_dir>` root then `<work_dir>/archive/`',
    'unborn HEAD -> committed source empty, committed diff skipped',
    'Every command required (except unborn-HEAD committed diff)',
    'Prereq-only paths: no ask, left uncommitted, report-listed as excluded DONE-prereq; Include (asked for other paths) appends them too',
    'Else do not ask; end.',
    'Else `git -C <repo> push origin <branch>`.',
    'or correct and rerun failed Git checks (Recommended)',
  ]) {
    assert.ok(review.includes(phrase), `ax-review: guard phrase "${phrase}" missing`);
  }
  assert.ok(sharedText().includes('sync-warn-issued'), 'shared Sync gate: sync-warn-issued warn-once flag missing');
  assert.ok(!sharedText().includes('skip silently'), 'shared Sync gate: silent skip wording remains');
});
test('shared.md canonical resolution defines candidate order and sync check skipped warn-once', () => {
  const shared = sharedText();
  for (const token of [
    /Canonical <file> resolved via <path>/,
    /sync check skipped: canonical axis\.mjs not found/,
    /sync-warn-issued/,
    /\.\.\/ax-init\/<file>/,
    /<axis_root>\/\.agents\/skills\/ax-init\//,
    /~\/\.agents\/skills\/ax-init\//,
    /First existing/,
  ]) {
    assert.match(shared, token, `shared.md: canonical resolution token missing ${token}`);
  }
  assert.ok(!shared.includes('../ax-init/axis.mjs'), 'shared.md: literal sibling axis path must stay skill-side');
  const files = [path.join(SKILLS_DIR, 'ax-init', 'shared.md'), ...EXPECTED_SKILLS.map((name) => path.join(SKILLS_DIR, name, 'SKILL.md'))];
  for (const file of files) {
    assert.ok(!fs.readFileSync(file, 'utf8').includes('skip silently'), `${file}: silent skip wording remains`);
  }
});
test('sync invocation lines use canonical resolution token', () => {
  for (const name of ['ax-plan', 'ax-resolve', 'ax-code', 'ax-review']) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    for (const token of [/node <canonical> sync --diff <axis_root>\/\.axis\/axis\.mjs <canonical>/, /`<canonical>` = first existing candidate/, /§Sync gate/]) {
      assert.match(content, token, `${name}: missing ${token}`);
    }
  }
});
test('ax-grill asks frontier rounds up to the host question limit', () => {
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  for (const phrase of [
    'frontier is every open decision',
    'belongs to a later round',
    'governs every ax-grill question',
  ]) {
    assert.ok(grill.includes(phrase), `ax-grill: missing "${phrase}"`);
  }
  assert.ok(grill.includes('<N> open points remain'), 'ax-grill: visible open-point count missing');
  assert.ok(grill.includes('typing "lock" locks the brief with remaining ambiguity'), 'ax-grill: visible lock escape missing');
  assert.ok(grill.includes('up to the host question-tool limit per round'), 'ax-grill: host-adaptive frontier limit missing');
  assert.ok(!grill.includes('no per-round question limit'), 'ax-grill: stale unlimited frontier rule remains');
  assert.ok(!grill.includes('3-4 high-impact questions'), 'ax-grill: stale fixed question count remains');
  assert.ok(!grill.includes('yes accepts the recommended answer'), 'ax-grill: stale yes-accepts rule remains');
});
test('ax-grill interrogation rounds offer Lock brief as-is within the host cap', () => {
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  for (const phrase of [
    'Last question of each interrogation round gains option `Lock brief as-is`',
    'the counted cap is questions per round (host question-tool limit), and the lock option is an extra option on the last question, not an extra question',
    'At the cap with more than one question, one frontier question spills to the next round so the option stays within the cap',
    'at cap=1, append the lock option to the single question instead of spilling (never zero questions)',
    'S-bounds stop (`Continue as full flow`/`Stop here`) questions are unchanged.',
    'Each interrogation round: prefix the question set with remaining open points',
    'Picking `Lock brief as-is` -> lock immediately; discard the round\'s other answers',
    '| <condition> | UNRESOLVED | user locked with ambiguity remaining |',
    'When locking with ambiguity remaining, write one Decisions row per remaining open point',
  ]) {
    assert.ok(grill.includes(phrase), `ax-grill: missing "${phrase}"`);
  }
});
test('ax-resolve escalation rounds follow the host question limit', () => {
  const resolve = fs.readFileSync(path.join(SKILLS_DIR, 'ax-resolve', 'SKILL.md'), 'utf8');
  assert.ok(resolve.includes('up to the host question-tool limit per round'), 'ax-resolve: host-adaptive round limit missing');
  assert.ok(!resolve.includes('at most 3 critical decision questions per round'), 'ax-resolve: stale fixed max-3 rule remains');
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
  const len = sharedLocateSection().join('\n').length;
  assert.ok(len < 1645, `shared Locate length ${len} not smaller than 1645`);
});
test('Locate AXIS reuse line is identical across skills and follows Multiple bullet', () => {
  const names = ['ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review'];
  const reuse = '- `<axis_root>` already resolved earlier in this chat and still present -> reuse it; do not re-ask.';
  const block = sharedLocateSection();
  assert.ok(block[2].includes('Multiple -> ask exact path'), 'shared Locate: Multiple bullet out of place');
  assert.equal(block[3], reuse, 'shared Locate: reuse line missing or misplaced');
  assert.ok(block.join('\n').includes('already resolved earlier in this chat'), 'shared Locate: reuse phrase missing');
  for (const name of names) {
    const section = locateSection(name).join('\n');
    assert.ok(section.includes('reuse in chain, never re-read'), `${name}: shared Locate reuse pointer missing`);
  }
});
test('axis.mjs sync checks ask once per chat and reuse unchanged earlier decisions', () => {
  const shared = sharedText();
  assert.match(shared, /Once per chat/, 'shared Sync gate: Once per chat missing');
  assert.ok(!shared.includes('Once per run before'), 'shared Sync gate: Once per run before remains');
  assert.match(shared, /Earlier chat decision/, 'shared Sync gate: Earlier chat decision reuse missing');
  assert.match(shared, /pair changed/, 'shared Sync gate: pair changed re-ask branch missing');
  for (const name of ['ax-plan', 'ax-resolve', 'ax-code', 'ax-review']) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    assert.match(content, /§Sync gate/, `${name}: sync gate pointer missing`);
  }
});
test('shared Sync gate canonical contract moves to shared.md', () => {
  const shared = sharedText();
  assert.ok(shared.includes('## Sync gate'), 'shared Sync gate: heading missing');
  assert.ok(!shared.includes('../ax-init/axis.mjs'), 'shared Sync gate: axis path must stay skill-side');
  for (const token of [
    /Once per chat/,
    /short summary \+/,
    /Earlier chat decision/,
    /pair changed/,
    /MATCH/,
    /unified diff/,
    /verbatim/,
    /local copy/,
    /Update axis\.mjs and remember \(Recommended\)/,
    /Update axis\.mjs \(once\)/,
    /Keep existing and remember/,
    /Keep existing \(once\)/,
    /Preference applied: axis-sync=update/,
    /Preference saved: <key>=<value>/,
  ]) assert.match(shared, token, `shared Sync gate: missing ${token}`);
  const pointer = /Sync gate contract: `\.\.\/ax-init\/shared\.md` §Sync gate \(read once per chat, reuse in chain, never re-read\)/;
  for (const name of ['ax-plan', 'ax-resolve', 'ax-code', 'ax-review']) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    for (const token of [/node <canonical> sync --diff <axis_root>\/\.axis\/axis\.mjs <canonical>/, pointer]) {
      assert.match(content, token, `${name}: missing ${token}`);
    }
    assert.ok(!content.includes('<sibling-path>'), `${name}: stale sibling-path token remains`);
    assert.ok(!content.includes('Update axis.mjs and remember (Recommended)'), `${name}: full sync option list must move to shared.md`);
    assert.ok(!content.includes('Update axis.mjs (once)'), `${name}: full sync option list must move to shared.md`);
    assert.ok(!content.includes('Keep existing and remember'), `${name}: full sync option list must move to shared.md`);
  }
});
test('shared Adversarial audit core moves to shared.md with per-skill pointers', () => {
  const shared = sharedSection('Adversarial audit').join('\n');
  assert.ok(shared.includes('## Adversarial audit'), 'shared Adversarial audit: heading missing');
  assert.ok(!sharedText().includes('../ax-init/axis.mjs'), 'shared Adversarial audit: axis path must stay skill-side');
  for (const token of [
    /devil's-advocate section/,
    /Count record lines with file:line \+ outcome/,
    /headings alone do not count/,
    /At least 2 counted challenges/,
    /at least 2 different categories/,
    /half-specified contract/,
    /fake-green test/,
  ]) assert.match(shared, token, `shared Adversarial audit: missing ${token}`);
  const expected = { 'ax-resolve': 'RESOLVE INCOMPLETE, keep DRAFT', 'ax-review': 'REVIEW INCOMPLETE' };
  for (const [name, status] of Object.entries(expected)) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    assert.ok(content.includes('§Adversarial audit'), `${name}: Adversarial audit pointer missing`);
    assert.ok(content.includes('shared.md missing; using embedded audit core'), `${name}: embedded audit core warning missing`);
    assert.ok(content.includes("devil's-advocate section mandatory"), `${name}: fallback devil's-advocate rule missing`);
    assert.ok(content.includes('counted lines file:line+outcome'), `${name}: fallback counted-lines rule missing`);
    assert.ok(content.includes('>=2 challenges from >=2 categories'), `${name}: fallback category rule missing`);
    assert.ok(content.includes(`missing/short -> ${status}`), `${name}: fallback status consequence missing`);
    assert.ok(!content.includes('At least 2 counted challenges'), `${name}: full adversarial core must move to shared.md`);
  }
});
test('embedded sync gate fallback stays self-contained in every sync skill', () => {
  const ordered = /Update axis\.mjs \(Recommended\), Show diff, Keep existing \(diff: Update axis\.mjs \(Recommended\) \/ Keep existing\);[\s\S]*Preference applied: axis-sync=update; error -> stop, report path\/error[\s\S]*Preference saved: <key>=<value>/;
  for (const name of ['ax-plan', 'ax-resolve', 'ax-code', 'ax-review']) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    assert.match(content, /shared\.md missing; using embedded sync gate/, `${name}: embedded sync gate warning missing`);
    assert.match(content, ordered, `${name}: fallback option order or announcements missing`);
  }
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
  assert.ok(init.includes('axis.mjs` update') && init.includes('Workflow step 6'), 'ax-init: Hard Gate exception missing');
  assert.ok(init.includes('copy sibling verbatim'), 'ax-init: verbatim copy rule missing');
  assert.ok(init.includes('`\\r\\n` -> `\\n`'), 'ax-init: normalized comparison rule missing');
  assert.ok(init.includes('Update axis.mjs (Recommended)') && init.includes('Show diff') && init.includes('Keep existing'), 'ax-init: three-option prompt missing');
  assert.ok(init.includes('CREATED'), 'ax-init: CREATED status report missing');

  assert.ok(!sharedText().includes('../ax-init/axis.mjs'), 'shared.md: sync invocation path must stay skill-side');
  const shared = sharedText();
  assert.match(shared, /MATCH/, 'shared Sync gate: match rule missing');
  for (const token of [/Update axis\.mjs and remember \(Recommended\)/, /Show diff/, /Keep existing/, /unified diff/, /verbatim/, /local copy/]) {
    assert.match(shared, token, `shared Sync gate: token missing ${token}`);
  }
  for (const name of ['ax-plan', 'ax-resolve', 'ax-code', 'ax-review']) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    for (const token of [/node <canonical> sync --diff <axis_root>\/\.axis\/axis\.mjs <canonical>/, /using embedded sync gate/]) {
      assert.match(content, token, `${name}: missing ${token}`);
    }
    assert.ok(!content.includes('../ax-init/axis.mjs'), `${name}: stale literal sibling axis path remains`);
  }

  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  assert.ok(!grill.includes('../ax-init/axis.mjs'), 'ax-grill: sync ritual must stay out');
  assert.ok(grill.includes('ADR 0016'), 'ax-grill: ADR 0016 demotion exception missing');

  const script = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'axis.mjs'), 'utf8');
  assert.ok(!/\bVERSION\b/.test(script), 'ax-init/axis.mjs: must not define VERSION constant');
  assert.ok(!script.includes('--version'), 'ax-init/axis.mjs: must not add --version flag');
});
test('ax-code and ax-review select via axis.mjs discover --json records', () => {
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  assert.ok(code.includes('axis.mjs discover --json'), 'ax-code: discover --json invocation missing');
  assert.ok(code.includes('LOCKED_S_BRIEF') && code.includes('READY_PLAN'), 'ax-code: accepted kinds missing');
  assert.ok(code.includes('Candidate pool = records with kind'), 'ax-code: candidate pool phrase missing');
  assert.ok(code.includes('a single `LOCKED_S_BRIEF` auto-selects like `READY_PLAN`'), 'ax-code: single LOCKED_S_BRIEF auto-select rule missing');
  assert.ok(!code.includes('(resume-only)'), 'ax-code: stale resume-only pool remains');
  assert.ok(code.includes('(approved exception)'), 'ax-code: approved-exception marker missing');
  assert.ok(code.includes('/ax-plan'), 'ax-code: full-flow route missing');

  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  assert.ok(grill.includes('S (approved exception)'), 'ax-grill: approved-exception marker missing');
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  assert.ok(plan.includes('strip the marker'), 'ax-plan: approved-exception Size strip missing');

  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(review.includes('axis.mjs discover --json'), 'ax-review: discover --json invocation missing');
  assert.ok(review.includes('READY_FOR_REVIEW_PLAN') && review.includes('READY_FOR_REVIEW_S_BRIEF'), 'ax-review: reviewable kinds missing');
  assert.ok(review.includes('explicit LOCKED S brief') && review.includes('/ax-code'), 'ax-review: explicit LOCKED S-brief route missing');
  assert.ok(review.indexOf('Inspection mode: skip this handoff entirely') < review.indexOf('Stale context facts flagged'), 'ax-review: inspection guard must precede stale-ask handoff');
});
test('ax-review commit step includes tracked archived artifacts and non-ignored destinations', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(review.includes('Archived artifacts'), 'ax-review: archived artifact check missing');
  assert.ok(review.includes('ls-files --error-unmatch'), 'ax-review: tracked old-path check missing');
  assert.ok(review.includes('check-ignore -q'), 'ax-review: ignored archive-path check missing');
  assert.ok(review.includes('tracked deletions') && review.includes('skip archive destination') && review.includes('(Recommended)'), 'ax-review: ask-before-excluding option missing');
});
test('ax-review supports explicit waive for MEDIUM/HIGH findings while blocking CRITICAL', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(review.includes('Finish review (waive MEDIUM)'), 'ax-review: waive MEDIUM option missing');
  assert.ok(review.includes('Finish review (waive HIGH)'), 'ax-review: waive HIGH option missing');
  assert.ok(review.includes('when no `CRITICAL` and any `HIGH`'), 'ax-review: waive HIGH CRITICAL guard missing');
  assert.ok(review.includes('`CRITICAL` never DONE'), 'ax-review: CRITICAL non-waivable rule missing');
  assert.ok(!review.includes('`CRITICAL`/`HIGH` never DONE'), 'ax-review: stale CRITICAL/HIGH never DONE rule remains');
  assert.ok(review.includes('waived listed in report, no plain `PASSED`'), 'ax-review: waived reporting rule missing');
  assert.ok(review.includes('evidence=command+result in record -> covered'), 'ax-review: evidence-verified AC exception missing');
  assert.ok(!review.includes('`MEDIUM`+ never DONE'), 'ax-review: stale MEDIUM+ never DONE rule remains');
  assert.ok(review.includes('CRITICAL/HIGH') && review.includes('MEDIUM') && review.includes('`Finish review`'), 'ax-review: recommendation priority missing');
  assert.ok(review.includes('`Finish review`') && review.includes('waive MEDIUM') && review.includes('`DONE`'), 'ax-review: waive commit trigger missing');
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
  for (const line of [grillLine, planLine, resolveLine, codeLine]) {
    assert.ok(line.includes('(>5 files or >8 steps)'), 'M-bounds: canonical exceed form missing');
  }
  const planSkill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  const codeSkill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  assert.ok(planSkill.includes('(<=5 files and <=8 steps)'), 'ax-plan: canonical inclusion form missing');
  assert.ok(codeSkill.includes('(<=5 files and <=8 steps)'), 'ax-code: canonical inclusion form missing');
  for (const name of ['ax-grill', 'ax-plan', 'ax-resolve', 'ax-code']) {
    const skill = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    assert.ok(skill.includes('(<=5 files and <=8 steps)'), `${name}: canonical inclusion form missing`);
    assert.ok(!skill.includes('(3-5 files and <=8 steps)'), `${name}: stale lower-bound inclusion remains`);
  }
  const grillSkill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  assert.ok(grillSkill.includes('exceeds the S bounds but is within M bounds'), 'ax-grill: M triage must exclude S-sized work');
  assert.ok(grillSkill.includes('`Full flow (Recommended)`'), 'ax-grill: large-branch Full flow recommendation missing');
  assert.ok(!fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8').includes('(3-5 files'), 'README: stale M lower bound remains');
  for (const name of ['ax-grill', 'ax-plan', 'ax-resolve', 'ax-code']) {
    const skill = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    assert.ok(!skill.includes('3-5 files or <=8 steps'), `${name}: stale M inclusion form remains`);
  }
});
test('ax-grill clarifies what S exception skips', () => {
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  assert.ok(grill.includes('`S exception (skips ax-plan and ax-resolve)`'), 'ax-grill: clarified S exception label missing');
  assert.ok(!grill.includes('`S exception`'), 'ax-grill: bare S exception label remains');
});
test('planned ADRs append one index line to context ADR Index via ax-code', () => {
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  assert.ok(plan.includes('path — title [keywords]') && plan.includes('## ADR Index') && plan.includes('context.md'));
  const locate = sharedLocateSection().join('\n');
  assert.ok(locate.includes('`ax-grill` (when recording an ADR) and `ax-code` (when creating a planned ADR) append to it'));
});
test('workflow handoffs recommend fresh chat by task size', () => {
  const resolveLines = fs.readFileSync(path.join(SKILLS_DIR, 'ax-resolve', 'SKILL.md'), 'utf8').split(/\r?\n/);
  const codeLines = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8').split(/\r?\n/);
  const resolveM = resolveLines.find((line) => line.includes('If the plan `**Size:** M`'));
  const resolveOther = resolveLines.find((line) => line.includes('Otherwise, ask via the native question tool:') && line.includes('Plan is `READY`'));
  const codeS = codeLines.find((line) => line.includes('For an `S` brief'));
  const codePlan = codeLines.find((line) => line.includes('For a plan: native question tool'));
  assert.ok(resolveM && resolveM.includes('Continue with ax-code in this chat (Recommended)'), 'ax-resolve: M plan must recommend same chat');
  assert.ok(resolveOther && resolveOther.includes('Start fresh chat & run ax-code (Recommended)'), 'ax-resolve: non-M plan must recommend fresh chat');
  assert.ok(!resolveOther.includes('Continue with ax-code in this chat (Recommended)'), 'ax-resolve: non-M plan must not recommend same chat');
  assert.ok(codeS && codeS.includes('Continue with ax-review in this chat (Recommended)'), 'ax-code: S brief must recommend same chat');
  assert.ok(codePlan && codePlan.includes('Start fresh chat & run ax-review (Recommended)'), 'ax-code: plan must recommend fresh chat');
  assert.ok(!codePlan.includes('Continue with ax-review in this chat (Recommended)'), 'ax-code: plan must not recommend same chat');
  assert.ok(codeLines.some((line) => line.includes('then selected reviewed plan path next line')), 'ax-code: handoff path wording pin missing');
});
test('ax-code reuses valid existing baseline when no edits occurred since', () => {
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  assert.ok(code.includes('Baseline: PASS|FAIL') && code.includes('reuse it'), 'ax-code: plan baseline reuse missing');
  assert.ok(code.includes('already passed') && code.includes('reuse that result'), 'ax-code: S baseline reuse missing');
});
test('ax-resolve step 5 verifies brief link and inspection record before set-status READY', () => {
  const resolve = fs.readFileSync(path.join(SKILLS_DIR, 'ax-resolve', 'SKILL.md'), 'utf8');
  const briefCheck = resolve.indexOf('verify the linked brief link');
  const recordCheck = resolve.indexOf("subagent's inspection record is present");
  const setReady = resolve.indexOf('set-status <selected plan path> READY');
  assert.ok(briefCheck > 0 && recordCheck > 0 && setReady > 0, 'ax-resolve: step 5 anchors missing');
  assert.ok(resolve.indexOf('Brief link bad') < resolve.indexOf('Brief `**Status:**` is `LOCKED`'), 'ax-resolve: bad-link candidate search must precede status branches');
  assert.ok(resolve.includes('never offer (except repair-only admission below)'), 'ax-resolve: eligible:false carve-out missing');
  assert.ok(resolve.includes('(except PAIRING EXCEPTION entries above: step 5 candidate search instead)'), 'ax-resolve: missing-brief pairing-exception carve-out missing');
  assert.ok(recordCheck < setReady, 'ax-resolve: inspection record check must precede set-status READY');
});
test('ax-plan split handoff lists sub-plans in Depends-On order', () => {
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  const handoff = plan.slice(plan.indexOf('5. **Handoff:**'));
  assert.ok(handoff.includes('Depends-On` order'), 'ax-plan: split handoff must list Depends-On order');
  assert.ok(handoff.includes('<first_sub_plan_path>'), 'ax-plan: split handoff must target <first_sub_plan_path>');
  assert.ok(plan.includes('- `Stop here` -> end.'), 'ax-plan: Stop here end pin missing');
});
test('skills auto-invoke ax-init on missing context or axis.mjs and ax-init syncs ADR README', () => {
  const locate = sharedLocateSection().join('\n');
  assert.ok(locate.includes('load `ax-init` via §Skill loading and initialize'), 'shared Locate: missing auto ax-init rule');
  const sync = sharedSection('Sync gate').join('\n');
  for (const token of ['Script missing', 'create it', 'exit nonzero -> stop', 'report exact path/command/exit', 'edit nothing further']) {
    assert.ok(sync.includes(token), `shared Sync gate: missing "${token}"`);
  }
  for (const name of ['ax-plan', 'ax-resolve', 'ax-code', 'ax-review']) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    assert.match(content, /Script missing -> \.\.\/ax-init\/shared\.md §Sync gate\./, `${name}: missing Sync gate script-missing pointer`);
  }
  const init = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'SKILL.md'), 'utf8');
  assert.ok(init.includes('Update ADR README (Recommended)'), 'ax-init: missing ADR README sync prompt');
  assert.ok(init.includes('approved `<axis_root>/docs/adr/README.md` update'), 'ax-init: missing ADR README Hard Gate exception');
  assert.ok(init.includes('Approve bundled init writes (Recommended)'), 'ax-init: missing bundled approval option');
  assert.ok(init.includes('Cancel -> write nothing from step 4 onward'), 'ax-init: missing create-if-missing Cancel semantics');
  assert.ok(init.includes('compute the missing set'), 'ax-init: missing create-if-missing set computation');
  assert.ok(init.includes('If that set is non-empty, list it'), 'ax-init: missing create-if-missing listing condition');
});
test('ax-init Step 10 returns to calling skill after auto ax-init', () => {
  const init = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'SKILL.md'), 'utf8');
  assert.ok(init.includes('Continue with <caller> in this chat (Recommended)'), 'ax-init: known-caller option missing');
  assert.ok(init.includes('Which skill should continue?'), 'ax-init: unknown-caller ask missing');
  assert.ok(init.includes('re-runs Locate/selection') && init.includes('Determine calling skill'), 'ax-init: caller reload and determination missing');
  assert.ok(!init.includes('On the continue option, load skill'), 'ax-init: stale unconditional continue action remains');
  assert.ok(init.includes('the calling skill does not proceed'), 'ax-init: cancel regression pin missing');
  assert.ok(init.includes('- On `Stop here`, end.'), 'ax-init: Stop here end pin missing');
});
test('ax-review leaves markerless plan IN_PROGRESS on fix verification failure', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(review.includes('never restore READY_FOR_REVIEW'), 'ax-review: no-restore rule missing');
  assert.ok(review.includes('leave IN_PROGRESS (marker present or absent'), 'ax-review: IN_PROGRESS leave rule missing');
  assert.ok(!review.includes('marker absent -> `set-status` recorded pre-loop value'), 'ax-review: stale markerless restore remains');
  assert.ok(!review.includes('marker present -> restore nothing'), 'ax-review: stale marker-present restore remains');
  assert.ok(review.includes('Fix loop exhausted after 3 attempts.'), 'ax-review: attempt cap missing');
  assert.ok(review.includes('- Fix attempts: N/3'), 'ax-review: counter recording missing');
  assert.ok(review.includes('Try one more fix'), 'ax-review: retry-reset option missing');
  assert.ok(review.includes('Return plan to DRAFT and run ax-resolve'), 'ax-review: DRAFT return option missing');
  assert.ok(review.includes('set-status <reviewed plan path> DRAFT --clear-marker'), 'ax-review: DRAFT return command missing');
  assert.ok(!review.includes('increment Fix attempts'), 'ax-review: stale Plan fail increment directive remains');
  assert.ok(!review.includes('increment **Fix attempts:** header'), 'ax-review: stale S fail increment directive remains');
  assert.ok(review.includes('see post-loop increment once'), 'ax-review: fail cells must point to post-loop increment');
  const postLoop = review.split(/\r?\n/).find((line) => line.trimStart().startsWith('- Post-loop fail:'));
  assert.ok(postLoop && postLoop.includes('increment') && postLoop.includes('once per failure'), 'ax-review: post-loop increment wording missing');
  assert.ok(!review.includes('ask handoff again, then STOP'), 'ax-review: stale unconditional STOP remains');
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
  assert.ok(code.includes('load `ax-resolve` per ../ax-init/shared.md §Skill loading'), 'ax-code: missing ax-resolve skill load');
  assert.ok(code.includes('Stop here (Recommended)') && code.includes('Try one more fix'), 'ax-code: missing S brief exclusion');
  const draftPlan = '02-2026-01-01-target-plan.md';
  const draftClear = runAxis(['set-status', draftPlan, 'DRAFT', '--clear-marker'], {
    [draftPlan]: '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n',
  });
  assert.equal(draftClear.result.status, 0, draftClear.result.stderr);
  assert.equal(draftClear.files[draftPlan], '**Status:** DRAFT\n');
});
test('ax-code step 4 defines blocker escalation options and DRAFT exit', () => {
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  const step4 = code.slice(code.indexOf('4. **Blocker Escalation:**'), code.indexOf('5. **Report & Handoff:**'));
  assert.ok(step4.includes('`Return plan to DRAFT and run ax-resolve`'), 'ax-code step 4: missing DRAFT return option');
  assert.ok(step4.includes('`Continue despite contradiction`'), 'ax-code step 4: missing continue-despite-contradiction option');
  assert.ok(step4.includes('`- Deviation: <contradiction + touched files>`'), 'ax-code step 4: missing Deviation record');
  assert.ok(step4.includes('code stays in tree (no revert)'), 'ax-code step 4: missing no-revert rule');
  assert.ok(step4.includes('reports the deviation in chat only (brief body unchanged)'), 'ax-code step 4: missing S brief chat-only deviation rule');
  assert.ok(code.includes('never offer `Reset to READY`; resume it and use step 4'), 'ax-code: missing code-written reset guidance');
});
test('ax-code markerless recovery offers DRAFT exit, path-then-action, selection-as-declaration', () => {
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  assert.ok(code.includes('MARKERLESS_IN_PROGRESS'), 'ax-code: markerless record kind missing');
  assert.ok(code.includes('eligible:false') && code.includes('never resume'), 'ax-code: markerless ineligible stop missing');
  assert.ok(code.includes('Multiple markerless plans -> first ask which exact path'), 'ax-code: missing markerless path-then-action flow');
  assert.ok(code.includes('Markerless `IN_PROGRESS` plan with code already written -> recovery prompt'), 'ax-code: missing markerless code-written branch');
  assert.ok(!code.includes('(resume requires the marker)'), 'ax-code: stale marker rule remains');
  assert.ok(code.includes('selection itself is the no-code declaration (no git check'), 'ax-code: missing selection-as-declaration rule');
  assert.ok(!code.includes('confirm no implementation code was written'), 'ax-code: stale confirm rule remains');
  assert.ok(code.includes('is never sent to `/ax-resolve` directly'), 'ax-code: gate missing direct-send distinction');
  const recovery = code.slice(code.indexOf('MARKERLESS_IN_PROGRESS'), code.indexOf('## Hard Gates'));
  assert.ok(recovery.includes('`Stop here (Recommended)`, `Reset to READY (no code written)`, `Return plan to DRAFT and run ax-resolve`'), 'ax-code: recovery prompt options missing');
  assert.ok(recovery.includes('set-status <selected plan path> DRAFT --clear-marker'), 'ax-code: recovery DRAFT command missing');
  assert.ok(recovery.includes('(no `- Deviation:` record; written code stays)'), 'ax-code: recovery no-Deviation rule missing');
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
  assert.ok(plan.includes('types do not yet exist'), 'ax-plan: test-order exception missing');
  assert.ok(grill.includes('zero open points'), 'ax-grill: zero-open-points rule missing');
  assert.ok(grill.includes('all ambiguity'), 'ax-grill: Objective all-ambiguity rule missing');
  assert.ok(grill.includes('Skip (Recommended)'), 'ax-grill: glossary Skip (Recommended) missing');
  assert.ok(code.includes('scoped/targeted baseline'), 'ax-code: scoped baseline option missing');
});
test('ax-code excludes BLOCKED_READY_PLAN from candidate pool and ax-resolve repairs Depends-On', () => {
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  const resolve = fs.readFileSync(path.join(SKILLS_DIR, 'ax-resolve', 'SKILL.md'), 'utf8');
  assert.ok(code.includes('BLOCKED_READY_PLAN') && code.includes('eligible:false'), 'ax-code: blocked record missing');
  assert.ok(code.includes('never enters selection'), 'ax-code: blocked exclusion missing');
  assert.ok(code.includes('print record `reason` verbatim'), 'ax-code: blocked reason report missing');
  assert.ok(code.includes('/ax-resolve') && code.includes('Stop here'), 'ax-code: broken routing missing');
  assert.ok(code.includes('NEVER') && code.includes('**Depends-On:**') && code.includes('not DONE'), 'ax-code: Depends-On gate missing');
  assert.ok(code.includes('node <axis_root>/.axis/axis.mjs check-deps <selected plan path>'), 'ax-code: check-deps command missing');
  assert.ok(code.includes('Nonzero exit -> stop, report exact stderr output'), 'ax-code: check-deps nonzero gate missing');
  assert.ok(code.includes('axis.mjs discover --json') && code.includes('Candidate pool'), 'ax-code: discover pool missing');
  assert.ok(code.includes('IN_PROGRESS_PLAN'), 'ax-code: IN_PROGRESS_PLAN classification missing');
  assert.ok(resolve.includes('- Depends-On repair: on a `DRAFT` or `READY` plan'), 'ax-resolve: Depends-On repair authority missing');
  assert.ok(resolve.includes("repair only the selected plan file, never set another plan's status"), 'ax-resolve: repair scope missing');
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  assert.ok(plan.includes('record `PLANNED_BRIEF` `eligible:true` -> explicit selection proceeds to gain missing sub-plans'), 'ax-plan: PLANNED_BRIEF explicit-selection admission missing');
  assert.ok(plan.indexOf('record `PLANNED_BRIEF`') < plan.indexOf('record `eligible:false`'), 'ax-plan: PLANNED_BRIEF admission must precede eligible:false clause');
  assert.ok(plan.includes('Plannable briefs = `LOCKED_BRIEF`'), 'ax-plan: LOCKED_BRIEF candidate pin missing');
  assert.ok(!plan.slice(plan.indexOf('Plannable briefs ='), plan.indexOf('\n', plan.indexOf('Plannable briefs ='))).includes('PLANNED_BRIEF'), 'ax-plan: PLANNED_BRIEF must not be a fresh-plan candidate');
  assert.ok(resolve.includes('explicit `BLOCKED_READY_PLAN` -> admitted repair-only'), 'ax-resolve: BLOCKED repair-only admission missing');
  assert.ok(resolve.includes('explicit `STALE_READY_PLAN`') && resolve.includes('next starts with `/ax-resolve` -> admitted repair-only (step 5 candidate search)'), 'ax-resolve: STALE bad-link repair admission missing');
  assert.ok(resolve.includes('next starts with `/ax-grill` -> stop, direct to `/ax-grill`'), 'ax-resolve: STALE missing-brief /ax-grill stop missing');
  assert.ok(resolve.includes('PAIRING EXCEPTION'), 'ax-resolve: pairing exception for STALE repair entry missing');
  assert.ok(resolve.includes('Exactly one in the chosen set -> fix plan `**Brief:**` line'), 'ax-resolve: unique-candidate link-fix rule missing');
  assert.ok(code.includes('follow record `next` (`/ax-resolve` broken Depends-On; prereq owner by status), else stop'), 'ax-code: BLOCKED routing must follow record next');
  assert.ok(!code.includes('route `/ax-resolve` or stop'), 'ax-code: hardcoded BLOCKED route must be gone');
});
test('ax-review inspection mode is explicit-READY-only', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  assert.ok(review.includes('inspection mode') && review.includes('READY plan'), 'ax-review: explicit READY inspection mode missing');
  assert.ok(review.includes('skip this handoff entirely'), 'ax-review: inspection mode commit handoff guard missing');
  assert.ok(review.includes('READY_FOR_REVIEW'), 'ax-review: READY_FOR_REVIEW filter missing');
});
test('skills honor persistent preferences from context.md', () => {
  const texts = Object.fromEntries(EXPECTED_SKILLS.map((name) => [name, fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8')]));
  assert.ok(sharedText().includes('- Preferences: read `## Preferences` in `.axis/context.md`; stored key applies unasked (announce); absent/unknown -> ask; remember-variant writes per ax-init.'), 'shared Locate: Preferences read pointer missing');
  assert.ok(texts['ax-init'].includes('read `<axis_root>/.axis/context.md` `## Preferences`'), 'ax-init: Preferences read missing');
  for (const name of EXPECTED_SKILLS) {
    assert.ok(texts[name].includes('Preference saved: <key>=<value>'), `${name}: Preference saved announcement missing`);
    assert.ok(!texts[name].includes('chat-only'), `${name}: stale chat-only preference wording`);
  }
  const init = texts['ax-init'];
  for (const key of [
    '- **axis-sync:** ask|update|keep',
    '- **review-scope:** ask|full|working-tree',
    '- **commit:** ask|commit|commit-push|never',
    '- **push-default-branch:** ask|allowed|blocked',
    '- **auto-continue:** ask|on|off',
    '- **grill-triage:** ask|S|M|L',
  ]) {
    assert.ok(init.includes(key), `ax-init: preference key "${key}" missing`);
  }
  assert.ok(init.includes('## Preferences'), 'ax-init: template Preferences heading missing');
  assert.ok(texts['ax-grill'].includes('grill-triage=S') && texts['ax-grill'].includes('auto-continue=on'), 'ax-grill: triage-skip and auto-continue wording missing');
  assert.ok(texts['ax-init'].includes('(on = same-chat-Recommended handoffs only)'), 'ax-init: auto-continue scope missing');
  assert.ok(texts['ax-resolve'].includes('`auto-continue=on` + plan `Size:** M`'), 'ax-resolve: M-scoped auto-continue missing');
  assert.ok(texts['ax-resolve'].includes('auto-continue ignored for fresh-chat handoff` only when stored on, then ask below'), 'ax-resolve: fresh-chat notice must still ask');
  assert.ok(texts['ax-code'].includes('`auto-continue=on` + S brief ->'), 'ax-code: S-scoped auto-continue missing');
  assert.ok(texts['ax-code'].includes('+ plan (any Size, or missing/unrecognized)'), 'ax-code: any-plan fresh-chat scope missing');
  assert.ok(texts['ax-code'].includes('auto-continue ignored for fresh-chat handoff` only when stored on'), 'ax-code: fresh-chat notice missing');
  const resolveAuto = texts['ax-resolve'].indexOf('`auto-continue=on` + plan `Size:** M`');
  const resolveL = texts['ax-resolve'].indexOf('Otherwise (Size L');
  assert.ok(resolveL > -1 && texts['ax-resolve'].split('Otherwise (Size L').length === 2, 'ax-resolve: Size L branch missing or not unique');
  assert.ok(resolveL > resolveAuto, 'ax-resolve: Size L branch must follow M-scoped auto-continue bullet');
  const codeNotice = texts['ax-code'].indexOf('auto-continue ignored for fresh-chat handoff');
  const codePlanQ = texts['ax-code'].indexOf('For a plan: native question tool');
  assert.ok(codePlanQ > -1 && texts['ax-code'].split('For a plan: native question tool').length === 2, 'ax-code: plan question missing or not unique');
  assert.ok(codePlanQ > codeNotice, 'ax-code: plan question must follow fresh-chat notice bullet');
  assert.ok(texts['ax-code'].indexOf('- For a plan: read `Size:**`') > -1 && texts['ax-code'].indexOf('- For a plan: read `Size:**`') < codeNotice, 'ax-code: plan Size reading must be first step-5 bullet');
  for (const key of ['review-scope', 'commit', 'push-default-branch']) {
    assert.ok(texts['ax-review'].includes(key), `ax-review: ${key} preference missing`);
  }
});
test('ax-init bundled init approval shows one combined diff and denies cleanly', () => {
  const init = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'SKILL.md'), 'utf8');
  assert.ok(init.includes('Approve bundled init writes (Recommended)'), 'ax-init: bundled approval option missing');
  assert.ok(init.includes('Skip bundled init writes'), 'ax-init: bundled skip option missing');
  assert.ok(init.includes('CREATED DIR <path>'), 'ax-init: created Work Dir bundle line missing');
  assert.ok(init.includes('CANCELLED'), 'ax-init: bundled denial CANCELLED missing');
  assert.ok(init.includes('step 10 reports each pointer target SKIPPED'), 'ax-init: pointer SKIPPED pin missing');
  assert.ok(init.includes('the calling skill does not proceed'), 'ax-init: cancel regression pin missing');
  assert.ok(init.includes('compute the missing set') && init.includes('If that set is non-empty, list it'), 'ax-init: missing-set listing pins missing');
  assert.ok(!init.includes('Approve .gitignore write (Recommended)'), 'ax-init: stale per-target gitignore approval remains');
  assert.ok(!init.includes('Approve AGENTS.md writes (Recommended)'), 'ax-init: stale per-target AGENTS approval remains');
  assert.ok(!init.includes('Initialize these files (Recommended)'), 'ax-init: stale initialize write gate remains');
  assert.ok(init.includes('Step 8 verification probes') || init.includes('verification probes immediately after'), 'ax-init: post-write probe ordering missing');
});
test('single-candidate auto-select announces only candidate in plan resolve code review', () => {
  for (const name of ['ax-plan', 'ax-resolve', 'ax-code', 'ax-review']) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    assert.ok(content.includes('Auto-selected only candidate: <exact path>'), `${name}: single-candidate announcement missing`);
  }
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  assert.ok(code.includes('a single `LOCKED_S_BRIEF` auto-selects like `READY_PLAN`'), 'ax-code: single LOCKED_S_BRIEF auto-select rule missing');
  assert.ok(!code.includes('even a single `LOCKED_S_BRIEF`'), 'ax-code: stale explicit LOCKED_S_BRIEF must-ask rule remains');
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  assert.ok(grill.includes('1 match -> `<axis_root>`'), 'ax-grill: single location auto-select wording missing');
});

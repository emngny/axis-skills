import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { spawn, spawnSync } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { findOversizedLines, findOversizedParagraphs, scanSkills } from './lint-lines.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPECTED_SKILLS = ['ax-code', 'ax-grill', 'ax-init', 'ax-plan', 'ax-resolve', 'ax-review'];
const SKILLS_DIR = path.join(ROOT, '.agents', 'skills');
// Forbidden terms are stored only as [length, SHA-256 of normalized term] pairs, so this
// public file names no employer, username, or local path. A term is found when some
// normalized substring (tags stripped, entities decoded, five zero-width characters
// removed, then scanned as CR/LF-removed, whitespace-collapsed, and whitespace-removed
// NFC/lowercase copies with U+0307 dropped) matches a stored digest. Encoded tags are literal text (ADR 0010).
const FORBIDDEN_DIGESTS = [
  [8, 'b1fdd9fb306fcd910a30a9aa4718c710f6d7386c7ad9cf6bbc046224c2b33a47'],
  [6, 'cc6d7cb4421504e940652a362b6f3ce48eee51a51082e08539b05bc5d6ed0812'],
  [9, 'c024fe03b2a9d3f3cf33a8bd768314e3b3190a9e2f2f0a65ddc355b269ce8c23'],
  [9, '490414ac86e4c55e14cef6327f283f8cfd68dfb38e5c849214e32115e1170808'],
  [4, '1e32847769dc4a1588004a1dfdf10041407a3494ae910bc76783917fffea7789'],
  [10, '9c1c934e33089936612ec2b89ad42da2b6b32a2bdd12e07069a4c26683f7c2d5'],
  [3, '1836262184c1d1a391699fcbae3c32ce4a776932c2c4b1931877f2d3b4904796'],
  [8, 'df8fb33d1f45146593070b03c053e07ba5a2c30f2b74c94360ee2ec657ec6f45'],
];

// SHA-256 of a substring does not depend on the target digest set, copy, or
// file, so memoize it: clean text repeats most short substrings across the six
// copies and across files, and hashing only distinct substrings finds the same hits.
const substringSha256 = new Map();
function sha256OfSubstring(value) {
  let digest = substringSha256.get(value);
  if (digest === undefined) {
    digest = createHash('sha256').update(value, 'utf8').digest('hex');
    substringSha256.set(value, digest);
  }
  return digest;
}

function forbiddenDigestsInText(text, digests = FORBIDDEN_DIGESTS) {
  const namedEntities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', commat: '@', period: '.', semi: ';', num: '#', ast: '*', excl: '!', quest: '?', sol: '/', equals: '=', plus: '+', lpar: '(', rpar: ')', hyphen: '-', lowbar: '_' };
  const entityPattern = /&#(\d+);?|&#[xX]([0-9a-fA-F]+);?|&(amp|lt|gt|quot|apos|colon|commat|period|semi|num|ast|excl|quest|sol|equals|plus|lpar|rpar|hyphen|lowbar);?/g;
  const decodeEntities = (value) => {
    let decoded = value;
    for (;;) {
      const next = decoded.replace(entityPattern, (match, dec, hex, named) => {
        if (named) return namedEntities[named];
        const code = dec !== undefined ? parseInt(dec, 10) : parseInt(hex, 16);
        return code > 0x10FFFF ? match : String.fromCodePoint(code);
      });
      if (next === decoded) break;
      decoded = next;
    }
    return decoded;
  };
  const normalize = (value) => value.replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').normalize('NFC').toLowerCase().replace(/\u0307/g, '');
  const stripped = normalize(decodeEntities(text.replace(/<\/?[a-zA-Z][^<>]*>/g, '')));
  const unstripped = normalize(decodeEntities(text));
  const copies = [
    stripped.replace(/[\r\n]/g, ''),
    stripped.replace(/\s+/g, ' '),
    stripped.replace(/\s+/g, ''),
    unstripped.replace(/[\r\n]/g, ''),
    unstripped.replace(/\s+/g, ' '),
    unstripped.replace(/\s+/g, ''),
  ];
  const grouped = new Map();
  for (const [length, digest] of digests) {
    if (!grouped.has(length)) grouped.set(length, new Set());
    grouped.get(length).add(digest);
  }
  const found = new Set();
  const totalDistinct = [...grouped.values()].reduce((total, expected) => total + expected.size, 0);
  copiesLoop: for (const copy of [...new Set(copies)]) {
    for (const [length, expected] of grouped) {
      if ([...expected].every((digest) => found.has(digest))) continue;
      for (let start = 0; start + length <= copy.length; start++) {
        const candidate = sha256OfSubstring(copy.slice(start, start + length));
        if (expected.has(candidate)) {
          found.add(candidate);
          if (found.size === totalDistinct) break copiesLoop;
          if ([...expected].every((digest) => found.has(digest))) break;
        }
      }
    }
  }
  return [...found].map((digest) => digest.slice(0, 8));
}

function scanWorkerSource() {
  return [
    "const { createHash } = require('node:crypto');",
    "const { parentPort } = require('node:worker_threads');",
    'const substringSha256 = new Map();',
    String(sha256OfSubstring),
    String(forbiddenDigestsInText),
    "parentPort.on('message', (tasks) => {",
    '  const prefixes = [];',
    '  for (const { texts, digests } of tasks) {',
    '    for (const text of texts) {',
    '      if (!text) continue;',
    '      prefixes.push(...forbiddenDigestsInText(text, digests));',
    '    }',
    '  }',
    '  parentPort.postMessage(prefixes);',
    '});',
  ].join('\n');
}

function charBalancedChunks(texts, chunkCount) {
  const nonEmpty = texts.filter(Boolean);
  if (!nonEmpty.length) return [];
  const totalChars = nonEmpty.reduce((total, text) => total + text.length, 0);
  const targetChars = totalChars / chunkCount;
  const chunks = [[]];
  let currentChars = 0;
  for (const text of nonEmpty) {
    if (chunks.length < chunkCount && chunks[chunks.length - 1].length > 0 && currentChars >= targetChars) {
      chunks.push([]);
      currentChars = 0;
    }
    chunks[chunks.length - 1].push(text);
    currentChars += text.length;
  }
  return chunks;
}

async function forbiddenDigestsInCorpus(texts, digests = FORBIDDEN_DIGESTS) {
  const workerCount = Math.min(os.cpus().length, 8);
  const totalChars = texts.reduce((total, text) => total + text.length, 0);
  if (workerCount < 2 || totalChars < 10000) {
    const found = new Set();
    for (const text of texts) {
      if (!text) continue;
      for (const prefix of forbiddenDigestsInText(text, digests)) found.add(prefix);
    }
    return [...found].sort();
  }
  const grouped = new Map();
  for (const [length, digest] of digests) {
    if (!grouped.has(length)) grouped.set(length, new Set());
    grouped.get(length).add(digest);
  }
  const tasks = [];
  for (const length of [...grouped.keys()].sort((a, b) => b - a)) {
    const chunkCount = length === 9 || length === 10 ? 2 : 1;
    const lengthDigests = [...grouped.get(length)].map((digest) => [length, digest]);
    for (const chunk of charBalancedChunks(texts, chunkCount)) {
      tasks.push({ length, texts: chunk, digests: lengthDigests });
    }
  }
  const assignments = Array.from({ length: workerCount }, () => []);
  tasks.forEach((task, index) => assignments[index % workerCount].push(task));
  const active = assignments.filter((assigned) => assigned.length > 0);
  const source = scanWorkerSource();
  const workers = [];
  try {
    const results = await Promise.all(active.map((assigned) => new Promise((resolve, reject) => {
      const worker = new Worker(source, { eval: true });
      workers.push(worker);
      worker.once('message', resolve);
      worker.once('error', reject);
      worker.once('exit', (code) => {
        if (code !== 0) reject(new Error(`scan worker exited with code ${code}`));
      });
      worker.postMessage(assigned.map(({ texts: taskTexts, digests: taskDigests }) => ({ texts: taskTexts, digests: taskDigests })));
    })));
    return [...new Set(results.flat())].sort();
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
  }
}

function skillDirectories() {
  assert.ok(fs.existsSync(SKILLS_DIR), 'skills: missing skill directory');
  return fs.readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

function locateSection(skillName) {
  const lines = fs.readFileSync(path.join(SKILLS_DIR, skillName, 'SKILL.md'), 'utf8').split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === '## Locate AXIS');
  assert.ok(start >= 0, `${skillName}: Locate AXIS heading missing`);
  const next = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  return lines.slice(start, next < 0 ? lines.length : next);
}

function filesRecursively(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    return entry.isDirectory() ? filesRecursively(entryPath) : [entryPath];
  });
}

function runGit(args) {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  assert.notEqual(result.status, null, 'git not found in PATH: cannot run git ' + args.join(' ') + ' (spawn error: ' + (result.error ? result.error.code : 'unknown') + ')');
  return result;
}

function runAxis(args, files = {}) {
  return withAxisDir(files, (dir, axis) => {
    const result = axis(args);
    const after = Object.fromEntries(Object.keys(files).map((name) => [name, fs.readFileSync(path.join(dir, name), 'utf8')]));
    return { result, files: after };
  });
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

function guideTextElementTexts(content, tag) {
  return [...content.matchAll(new RegExp('<' + tag + '\\b[^>]*>(.*?)</' + tag + '>', 'gs'))]
    .map(([, inner]) => inner.replace(/<[^>]*>/g, '').trim());
}

function guideSectionParagraphCounts(content) {
  return content.split(/(?=<h2[\s>])/).map((section) => (section.match(/<p[\s>]/g) || []).length);
}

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

test('docs examples exist and are labeled', () => {
  for (const name of ['example-brief.md', 'example-plan.md']) {
    const content = fs.readFileSync(path.join(ROOT, 'docs', 'examples', name), 'utf8');
    assert.ok(content.includes('EXAMPLE ONLY'), `${name}: example label missing`);
  }
  const brief = fs.readFileSync(path.join(ROOT, 'docs', 'examples', 'example-brief.md'), 'utf8').replace(/\r\n?/g, '\n');
  const plan = fs.readFileSync(path.join(ROOT, 'docs', 'examples', 'example-plan.md'), 'utf8').replace(/\r\n?/g, '\n');
  assert.ok(brief.includes('**Status:** LOCKED\n**Size:** M'), 'example-brief.md: Size field missing or misplaced');
  assert.ok(brief.includes('## Test Waiver\n- None'), 'example-brief.md: Test Waiver section missing');
  assert.ok(!brief.includes('| -> '), 'example-brief.md: stray -> prefix in table cell');
  assert.ok(plan.includes('**Status:** DRAFT\n**Brief:** example-brief.md'), 'example-plan.md: Status/Brief header drift');
  assert.ok(plan.includes('**Brief:** example-brief.md\n**Size:** M'), 'example-plan.md: Size field missing or misplaced');
  assert.ok(plan.includes('- Baseline: PASS 12/12'), 'example-plan.md: Baseline example value missing');
  assert.ok(!plan.includes('<PASS'), 'example-plan.md: raw Baseline placeholder remains');
  assert.ok(!plan.includes('passed/total'), 'example-plan.md: raw Baseline placeholder remains');
});

test('Turkish and English guides exist', () => {
  for (const guide of ['axis-howto.tr.html', 'axis-howto.en.html']) {
    const guidePath = path.join(ROOT, guide);
    assert.ok(fs.existsSync(guidePath), `${guide}: missing`);
    assert.ok(fs.readFileSync(guidePath, 'utf8').length > 0, `${guide}: is empty`);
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

test('no forbidden identifiers', async () => {
  const skillFiles = filesRecursively(SKILLS_DIR);
  const filesToScan = [
    ...skillFiles,
    path.join(ROOT, '.gitignore'),
    path.join(ROOT, 'README.md'),
    path.join(ROOT, 'LICENSE'),
    path.join(ROOT, 'axis-howto.en.html'),
    path.join(ROOT, 'axis-howto.tr.html'),
    ...filesRecursively(path.join(ROOT, 'docs', 'adr')),
    ...filesRecursively(path.join(ROOT, 'docs', 'examples')),
    path.join(ROOT, 'tests', 'validate-skills.test.mjs'),
    path.join(ROOT, 'tests', 'lint-lines.mjs'),
    path.join(ROOT, '.github', 'workflows', 'test.yml'),
  ];
  const texts = [];

  for (const filePath of filesToScan) {
    texts.push(fs.readFileSync(filePath, 'utf8'));
  }
  // Tracked filenames are scanned; untracked and ignored contents (.axis/, AGENTS.md) are not scanned.
  const lsFiles = runGit(['-C', ROOT, 'ls-files']);
  assert.equal(lsFiles.status, 0, 'git ls-files failed with exit ' + lsFiles.status);
  for (const name of lsFiles.stdout.split('\n').filter(Boolean)) {
    texts.push(name);
  }

  assert.deepEqual(await forbiddenDigestsInCorpus(texts), []);
});

test('forbidden scan detects a planted digest', () => {
  const planted = createHash('sha256').update('zzz', 'utf8').digest('hex');
  const hit = [planted.slice(0, 8)];
  assert.deepEqual(forbiddenDigestsInText('fake zzz line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('docs/zzz-note.md', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake zzz line', []), []);
  assert.deepEqual(forbiddenDigestsInText('fake zz' + 'z line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake qqq line', [[3, planted]]), []);
  assert.deepEqual(forbiddenDigestsInText('fake zz<strong>z</strong> line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake zz&#122; line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake zz&#x7a; line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake z&#122z line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake z&#x7az line', [[3, planted]]), hit);
  const plantedAt = createHash('sha256').update('z@z', 'utf8').digest('hex');
  assert.deepEqual(forbiddenDigestsInText('fake z&commat;z line', [[3, plantedAt]]), [plantedAt.slice(0, 8)]);
  assert.deepEqual(forbiddenDigestsInText('fake z&commatz line', [[3, plantedAt]]), [plantedAt.slice(0, 8)]);
  const plantedColon = createHash('sha256').update('z:z', 'utf8').digest('hex');
  assert.deepEqual(forbiddenDigestsInText('fake z&colon;z line', [[3, plantedColon]]), [plantedColon.slice(0, 8)]);
  const plantedPeriod = createHash('sha256').update('z.z', 'utf8').digest('hex');
  assert.deepEqual(forbiddenDigestsInText('fake z&period;z line', [[3, plantedPeriod]]), [plantedPeriod.slice(0, 8)]);
  assert.deepEqual(forbiddenDigestsInText('fake z&amp;#122;z line', [[3, planted]]), hit);
  const plantedTurkish = createHash('sha256').update('ziz', 'utf8').digest('hex');
  assert.deepEqual(forbiddenDigestsInText('fake Z\u0130Z line', [[3, plantedTurkish]]), [plantedTurkish.slice(0, 8)]);
  const plantedcomposed = createHash('sha256').update('z\u00e9z', 'utf8').digest('hex');
  assert.deepEqual(forbiddenDigestsInText('fake ze\u0301z line', [[3, plantedcomposed]]), [plantedcomposed.slice(0, 8)]);
  const plantedAccented = createHash('sha256').update('é', 'utf8').digest('hex');
  assert.deepEqual(forbiddenDigestsInText('fake e\u200B\u0301 line', [[1, plantedAccented]]), [plantedAccented.slice(0, 8)]);
  assert.deepEqual(forbiddenDigestsInText('fake z < zzz > line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake &lt;zzz&gt; line', [[3, planted]]), hit);
  // Encoded tags are literal text (ADR 0010): a term split by one is not joined.
  assert.deepEqual(forbiddenDigestsInText('fake zz&lt;b&gt;z line', [[3, planted]]), []);
  assert.deepEqual(forbiddenDigestsInText('fake <zzz> line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake <zzz>/x line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake <code>zzz</code> line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake <zzz>x</zzz> line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake z\nz\nz line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake z\n zz line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake z\tzz line', [[3, planted]]), hit);
  for (const zeroWidth of ['\u200B', '\u200C', '\u200D', '\u2060', '\uFEFF']) {
    assert.deepEqual(forbiddenDigestsInText(`fake z${zeroWidth}zz line`, [[3, planted]]), hit);
  }
  const spaced = createHash('sha256').update('a b', 'utf8').digest('hex');
  assert.deepEqual(forbiddenDigestsInText('fake a  b line', [[3, spaced]]), [spaced.slice(0, 8)]);
  const plantedAmp = createHash('sha256').update('z&z', 'utf8').digest('hex');
  assert.deepEqual(forbiddenDigestsInText('fake z&amp;z line', [[3, plantedAmp]]), [plantedAmp.slice(0, 8)]);
  assert.deepEqual(forbiddenDigestsInText('fake zz z line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake z q z q line', [[3, planted]]), []);
});

test('forbidden scan parallel corpus matches synchronous scan', async () => {
  const digests = [[3, sha256OfSubstring('zzz')], [3, sha256OfSubstring('qqq')]];
  const filler = 'padding words only '.repeat(700);
  const texts = ['fake zzz line', 'fake zz<strong>z</strong> line', 'fake zz z line', 'fake qq q line', 'clean line', filler];
  const expected = [...new Set(texts.flatMap((text) => forbiddenDigestsInText(text, digests)))].sort();
  assert.deepEqual(await forbiddenDigestsInCorpus(texts, digests), expected);
  assert.deepEqual(await forbiddenDigestsInCorpus([], digests), []);
  assert.deepEqual(await forbiddenDigestsInCorpus([texts[0]], digests), forbiddenDigestsInText(texts[0], digests));
});

test('gitignore re-ignores stray files in opened folders', () => {
  const strayPaths = [
    'assets/notes.txt',
    '.axis/context.md',
    '.agents/skills/ax-code/draft.md',
    '.agents/skills/ax-grill/extra.md',
    '.agents/skills/ax-init/x.md',
    '.agents/skills/ax-plan/x.md',
    '.agents/skills/ax-resolve/x.md',
    '.agents/skills/ax-review/x.md',
    '.agents/skills/ax-code/nested/foo.md',
  ];
  const adrPaths = fs.readdirSync(path.join(ROOT, 'docs', 'adr')).filter((n) => n.endsWith('.md')).map((n) => `docs/adr/${n}`); const wantedPaths = ['AGENTS.md', 'assets/axis-logo.png', ...adrPaths, ...EXPECTED_SKILLS.map((name) => `.agents/skills/${name}/SKILL.md`)];
  const result = spawnSync('git', ['-C', ROOT, 'check-ignore', '-z', '--no-index', '--stdin'], { encoding: 'utf8', input: [...strayPaths, ...wantedPaths].join('\0') + '\0' });
  assert.notEqual(result.status, null, 'git not found in PATH: cannot run git check-ignore');
  assert.ok(result.status === 0 || result.status === 1, 'git check-ignore batch failed with exit ' + result.status + ' ' + result.stderr);
  const ignored = new Set(result.stdout.split('\0').filter(Boolean));
  for (const p of strayPaths) {
    assert.ok(ignored.has(p), `${p}: expected ignored`);
  }
  for (const p of wantedPaths) {
    assert.ok(!ignored.has(p), `${p}: expected not ignored`);
  }
});

test('LICENSE is MIT', () => {
  const license = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
  assert.equal(license.split(/\r?\n/, 1)[0], 'MIT License');
});

test('README references visual workflow SVG and file exists', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('assets/axis-workflow.svg'), 'README: missing reference to assets/axis-workflow.svg');
  assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'axis-workflow.svg')), 'assets/axis-workflow.svg: missing');
});

test('README heading order and npx commands are exact', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const trimmed = readme.split(/\r?\n/).map((line) => line.trim());
  const headings = trimmed.filter((line) => /^#{1,6}\s/.test(line));
  assert.deepEqual(headings, ['# axis-skills', '## Workflow', '## Install', '## Update', '## Supported environments', '## Skills', '## What we did well', '## How AXIS compares', '## License'], 'README: heading sequence differs');
  for (const command of ['npx skills add emngny/axis-skills', 'npx skills update --source emngny/axis-skills -p', 'npx skills update --source emngny/axis-skills -g']) {
    assert.ok(trimmed.includes(command), `README: missing exact command line: ${command}`);
  }
});

test('README links full guide and the guide exists', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('axis-howto.en.html'), 'README: missing link to axis-howto.en.html');
  assert.ok(fs.existsSync(path.join(ROOT, 'axis-howto.en.html')), 'axis-howto.en.html: missing');
});

function hasFrontmatterFlag(lines) {
  const closingIndex = lines.findIndex((line, index) => index > 0 && line === '---');
  return lines.slice(0, closingIndex + 1).includes('disable-model-invocation: true');
}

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

test('guides do not claim all skills are flagged', () => {
  const guides = [
    path.join(ROOT, 'axis-howto.en.html'),
    path.join(ROOT, 'axis-howto.tr.html'),
  ];
  const ALL_RE = /\ball\b[^.]*\bskills?\b/; const EVERY_RE = /\bevery\b[^.]*\bskills?\b/; const TUM_RE = /(tüm|bütün)\s+skill/; const CLAIM_RE = /\b(flagged|marked|disable-model-invocation|updates?|updated)\b|işaretli|güncellen/;
  const hasClaim = (s, re) => s.split('.').some((sentence) => re.test(sentence) && CLAIM_RE.test(sentence));
  assert.ok(hasClaim('all six skills are flagged', ALL_RE)); assert.ok(hasClaim('all skills update automatically', ALL_RE)); assert.ok(hasClaim('every axis skill updates', EVERY_RE)); assert.ok(hasClaim('tüm skill işaretli', TUM_RE)); assert.ok(hasClaim('all of the six AXIS workflow skills that are currently installed are marked disable-model-invocation', ALL_RE)); assert.ok(hasClaim("bütün skill'ler işaretli", TUM_RE)); assert.ok(!hasClaim('all six skills are installed', ALL_RE)); assert.ok(!hasClaim('some skills are flagged', ALL_RE));
  for (const guide of guides) {
    const content = fs.readFileSync(guide, 'utf8').toLowerCase().replace(/’/g, "'");
    const normalized = content.replace(/\s+/g, ' ');
    assert.ok(!hasClaim(normalized, ALL_RE), `${path.basename(guide)}: contains an "all ... skills" claim`);
    assert.ok(!hasClaim(normalized, EVERY_RE), `${path.basename(guide)}: contains an "every ... skill" claim`);
    assert.ok(!hasClaim(normalized, TUM_RE), `${path.basename(guide)}: contains a "tüm skill" claim`);
  }
});

test('EN/TR guides have identical tag sequences', () => {
  const guides = [path.join(ROOT, 'axis-howto.en.html'), path.join(ROOT, 'axis-howto.tr.html')];
  const [en, tr] = guides.map((guide) => fs.readFileSync(guide, 'utf8'));
  const tags = (content) => [...content.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*>/g)]
    .map(([match, name]) => (match.startsWith('</') ? '/' : '') + name.toLowerCase());
  assert.deepEqual(tags(tr), tags(en), 'guide tag sequences differ');
  assert.deepEqual(guideSectionParagraphCounts('<p>a</p><h2>x</h2><p>b</p><p>c</p>'), [1, 2]);
  assert.deepEqual(guideTextElementTexts('<p> <strong>x</strong> </p><p> </p>', 'p'), ['x', '']);
  for (const [i, content] of [en, tr].entries()) {
    for (const tag of ['p', 'li', 'h1', 'h2', 'h3']) {
      assert.ok(guideTextElementTexts(content, tag).every((text) => text.length > 0), `${path.basename(guides[i])}: empty <${tag}> text`);
    }
  }
  assert.deepEqual(guideSectionParagraphCounts(tr), guideSectionParagraphCounts(en), 'guide section paragraph counts differ');
  assert.ok(en.includes('>Auto &amp; Manual Invocation</h3>'), 'EN guide: Auto & Manual Invocation heading missing');
  assert.ok(tr.includes('>Otomatik &amp; Manuel Çağrı</h3>'), 'TR guide: Otomatik & Manuel Çağrı heading missing');
  assert.ok(en.includes('>Context Reset</h3>'), 'EN guide: Context Reset heading missing');
  assert.ok(tr.includes('>Bağlam Sıfırlama (Context Reset)</h3>'), 'TR guide: Bağlam Sıfırlama heading missing');
  assert.ok(en.includes('>Subagent Delegation</h3>'), 'EN guide: Subagent Delegation heading missing');
  assert.ok(tr.includes('>Subagent Delegasyonu</h3>'), 'TR guide: Subagent Delegasyonu heading missing');
  assert.ok(en.includes('>Fast Multiple-Choice Flow</h3>'), 'EN guide: Fast Multiple-Choice Flow heading missing');
  assert.ok(tr.includes('>Hızlı Çoktan Seçmeli Akış</h3>'), 'TR guide: Hızlı Çoktan Seçmeli Akış heading missing');
  assert.ok(en.includes('None of the six skills carry <code>disable-model-invocation: true</code>'), 'EN guide: six-skills claim missing');
  assert.ok(tr.includes('hiçbirinde <code>disable-model-invocation: true</code>'), 'TR guide: six-skills claim missing');
  assert.ok(en.includes('<div class="role">Audit & READY</div>'), 'EN guide: Audit & READY role missing');
  assert.ok(en.includes('>Zero-Context Plan</div>'), 'EN guide: Zero-Context Plan role missing');
  assert.ok(tr.includes('<div class="role">Denetim & READY</div>'), 'TR guide: Denetim & READY role missing');
  assert.ok(tr.includes('>Zero-Context Plan</div>'), 'TR guide: Zero-Context Plan role missing');
});

test('guides carry exact update commands', () => {
  const guides = [path.join(ROOT, 'axis-howto.en.html'), path.join(ROOT, 'axis-howto.tr.html')];
  for (const guide of guides) {
    const content = fs.readFileSync(guide, 'utf8');
    assert.ok(content.includes('npx skills update --source emngny/axis-skills -p'), `${path.basename(guide)}: missing update command -p`);
    assert.ok(content.includes('npx skills update --source emngny/axis-skills -g'), `${path.basename(guide)}: missing update command -g`);
  }
});

// shortcut: tab script (activateTab + Arrow/Home/End handler) is never executed by tests, upgrade when a DOM test setup exists
test('guides name ax-init auto/manual, axis.mjs archive and tree outputs', () => {
  const en = fs.readFileSync(path.join(ROOT, 'axis-howto.en.html'), 'utf8');
  const tr = fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8');
  assert.ok(en.includes('ax-init: Auto &amp; Manual'), 'EN guide: missing ax-init auto/manual pill');
  assert.ok(tr.includes('ax-init: Otomatik &amp; Manuel'), 'TR guide: missing ax-init auto/manual pill');
  assert.ok(!en.includes('ax-init: Manual Only'), 'EN guide: old ax-init: Manual Only pill still present');
  assert.ok(!tr.includes('ax-init: Manuel'), 'TR guide: old ax-init: Manuel pill still present');
  for (const [name, content] of [['EN', en], ['TR', tr]]) {
    assert.ok(content.includes('axis.mjs archive'), `${name} guide: missing axis.mjs archive note`);
    assert.ok(content.includes('ax-init/axis.mjs'), `${name} guide: missing ax-init/axis.mjs tree entry`);
  }
  assert.ok(!en.includes('<span class="pill">Manual Trigger</span>'), 'EN guide: old Manual Trigger pill still present');
  assert.ok(!tr.includes('<span class="pill">Manuel Tetikleme</span>'), 'TR guide: old Manuel Tetikleme pill still present');
});

test('guides sc-bug flows match S short path and M stay-in-chat rules', () => {
  const guides = [
    ['EN', fs.readFileSync(path.join(ROOT, 'axis-howto.en.html'), 'utf8')],
    ['TR', fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8')],
  ];
  for (const [name, content] of guides) {
    const start = content.indexOf('<div id="sc-bug"');
    const end = content.indexOf('<div id="sc-handoff"', start);
    assert.ok(start >= 0 && end > start, `${name} guide: sc-bug panel not found`);
    const panel = content.slice(start, end);
    const flows = [...panel.matchAll(/<div class="scenario-flow">([\s\S]*?)<\/div>/g)].map(([, body]) => body);
    assert.equal(flows.length, 3, `${name} guide: expected 3 flows in sc-bug`);
    assert.ok(flows[0].includes('S short path') && flows[0].includes('/ax-code') && flows[0].includes('/ax-review'), `${name} guide: S short path must include /ax-review`);
    assert.ok(flows[1].includes('M path'), `${name} guide: M path row missing`);
    const beforeCode = flows[1].slice(0, flows[1].indexOf('/ax-code'));
    assert.ok(!beforeCode.includes('reset-badge'), `${name} guide: M path must not recommend New Chat before /ax-code`);
    const afterCode = flows[1].slice(flows[1].indexOf('/ax-code'));
    assert.ok(afterCode.includes('reset-badge') && afterCode.includes('/ax-review'), `${name} guide: M path must keep New Chat before /ax-review`);
    const lBetweenResolveAndCode = flows[2].slice(flows[2].indexOf('/ax-resolve'), flows[2].indexOf('/ax-code'));
    assert.ok(lBetweenResolveAndCode.includes('reset-badge'), `${name} guide: L full flow must include New Chat between /ax-resolve and /ax-code`);
    const lBetweenCodeAndReview = flows[2].slice(flows[2].indexOf('/ax-code'), flows[2].indexOf('/ax-review'));
    assert.ok(lBetweenCodeAndReview.includes('reset-badge'), `${name} guide: L full flow must include New Chat between /ax-code and /ax-review`);
    const tip = panel.slice(panel.indexOf('<p class="scenario-note">'));
    assert.ok(tip.includes('LOCKED'), `${name} guide: sc-bug tip must mention LOCKED S briefs`);
  }
});

test('guides align main badges, reset card M sentence and review categories', () => {
  const guides = [
    ['EN', fs.readFileSync(path.join(ROOT, 'axis-howto.en.html'), 'utf8')],
    ['TR', fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8')],
  ];
  const expected = {
    EN: {
      badges: ['↻ New Chat (L recommended; S/M stay)', '↻ New Chat (recommended)'],
      mSentence: 'For M work, stay in the same chat from /ax-resolve through /ax-code; a new chat is recommended only between /ax-code and /ax-review.',
      categories: ['fake-green test', 'missed change source'],
    },
    TR: {
      badges: ['↻ Yeni Sohbet (L önerilir; S/M kalır)', '↻ Yeni Sohbet (önerilen)'],
      mSentence: 'M işinde /ax-resolve ile /ax-code arasında aynı sohbette kalınır; yeni sohbet yalnızca /ax-code ile /ax-review arasında önerilir.',
      categories: ['sahte-yeşil test', 'kaçırılan değişim kaynağı'],
    },
  };
  for (const [name, content] of guides) {
    const marker = content.indexOf('<!-- 2. GOLDEN RULES -->');
    assert.ok(marker >= 0, `${name} guide: GOLDEN RULES marker not found`);
    const mainRegion = content.slice(0, marker);
    const badges = [...mainRegion.matchAll(/<span class="reset-badge">(.*?)<\/span>/g)].map(([, t]) => t);
    assert.deepEqual(badges, expected[name].badges, `${name} guide: main-diagram badges mismatch`);
    assert.ok(content.includes(expected[name].mSentence), `${name} guide: Context Reset card M sentence missing`);
    for (const category of expected[name].categories) {
      assert.ok(content.includes(category), `${name} guide: missing review category ${category}`);
    }
  }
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

test('ADR 0018 records ask-before-excluding archive behavior', () => {
  const adr = fs.readFileSync(path.join(ROOT, 'docs', 'adr', '0018-commit-archived-artifacts-when-tracked.md'), 'utf8');
  assert.ok(adr.includes('asks the user before commit whether tracked old paths are committed as deletions'), 'ADR 0018: ask-before-excluding clause missing');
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

test('guide tab targets match panel ids', () => {
  const guides = [
    path.join(ROOT, 'axis-howto.en.html'),
    path.join(ROOT, 'axis-howto.tr.html'),
  ];
  for (const guide of guides) {
    const content = fs.readFileSync(guide, 'utf8');
    const targets = [...content.matchAll(/data-target="([^"]+)"/g)].map(([, id]) => id);
    const panelIds = [...content.matchAll(/<[^>]+\bclass="[^"]*\bscenario-panel\b[^"]*"[^>]*>/g)]
      .map(([tag]) => tag.match(/\bid="([^"]+)"/)?.[1])
      .filter(Boolean);
    assert.ok(targets.length > 0, `${path.basename(guide)}: no tab targets`);
    assert.ok(panelIds.length > 0, `${path.basename(guide)}: no scenario panels`);
    assert.equal(new Set(targets).size, targets.length, `${path.basename(guide)}: duplicate tab targets`);
    assert.equal(new Set(panelIds).size, panelIds.length, `${path.basename(guide)}: duplicate panel ids`);
    assert.deepEqual([...panelIds].sort(), [...targets].sort(), `${path.basename(guide)}: tab targets and panel ids differ`);
    const activeButtons = [...content.matchAll(/<button[^>]*\bdata-target="[^"]+"[^>]*>/g)].filter(([tag]) => /\bclass="[^"]*\bactive\b/.test(tag));
    assert.equal(activeButtons.length, 1, `${path.basename(guide)}: expected exactly one active tab`);
    const activePanels = [...content.matchAll(/<[^>]+\bclass="[^"]*\bscenario-panel\b[^"]*"[^>]*>/g)].filter(([tag]) => /\bclass="[^"]*\bactive\b/.test(tag));
    assert.equal(activePanels.length, 1, `${path.basename(guide)}: expected exactly one active panel`);
    const activeTarget = activeButtons[0][0].match(/\bdata-target="([^"]+)"/)?.[1];
    const activePanelId = activePanels[0][0].match(/\bid="([^"]+)"/)?.[1];
    assert.equal(activeTarget, activePanelId, `${path.basename(guide)}: active tab target (${activeTarget}) differs from active panel id (${activePanelId})`);
    const tabs = [...content.matchAll(/<button[^>]*\brole="tab"[^>]*>/g)].map(([tag]) => tag);
    const tabIds = tabs.map(tag => tag.match(/\bid="([^"]+)"/)?.[1]).filter(Boolean);
    const tabControls = tabs.map(tag => tag.match(/\baria-controls="([^"]+)"/)?.[1]).filter(Boolean);
    const selectedTabs = tabs.filter(tag => tag.match(/\baria-selected="([^"]+)"/)?.[1] === 'true');
    assert.deepEqual([...tabControls].sort(), [...panelIds].sort(), `${path.basename(guide)}: tab controls and panel ids differ`);
    assert.equal(selectedTabs.length, 1, `${path.basename(guide)}: expected exactly one selected tab`);
    assert.equal(selectedTabs[0]?.match(/\baria-controls="([^"]+)"/)?.[1], activeTarget, `${path.basename(guide)}: selected tab does not control active panel`);
    assert.equal(selectedTabs[0]?.match(/\btabindex="([^"]+)"/)?.[1], '0', `${path.basename(guide)}: selected tab must have tabindex 0`);
    assert.ok(tabs.filter(tag => !selectedTabs.includes(tag)).every(tag => tag.match(/\btabindex="([^"]+)"/)?.[1] === '-1'), `${path.basename(guide)}: inactive tabs must have tabindex -1`);
    const panelTags = [...content.matchAll(/<[^>]+\bclass="[^"]*\bscenario-panel\b[^"]*"[^>]*>/g)].map(([tag]) => tag);
    const labelledBy = panelTags.map(tag => tag.match(/\baria-labelledby="([^"]+)"/)?.[1]).filter(Boolean);
    assert.deepEqual([...labelledBy].sort(), [...tabIds].sort(), `${path.basename(guide)}: panel labels and tab ids differ`);
    assert.equal(panelTags.filter(tag => /\brole="tabpanel"/.test(tag)).length, panelIds.length, `${path.basename(guide)}: tabpanel count differs from panel count`);
    assert.equal(new Set(tabIds).size, tabIds.length, `${path.basename(guide)}: duplicate tab ids`);
  }
  const dupSample = '<button data-target="a"></button><button data-target="a"></button><div id="a" class="scenario-panel"></div>'; const dupTargets = [...dupSample.matchAll(/data-target="([^"]+)"/g)].map(([, id]) => id); assert.notDeepEqual([...dupTargets].sort(), ['a'], 'duplicate targets must not collapse');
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

test('guides use dated artifact names', () => {
  const guides = [path.join(ROOT, 'axis-howto.en.html'), path.join(ROOT, 'axis-howto.tr.html')];
  for (const guide of guides) {
    const content = fs.readFileSync(guide, 'utf8');
    const decoded = content.replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    assert.ok(decoded.includes('01-YYYY-MM-DD-<topic>-brief.md'), `${path.basename(guide)}: dated brief pattern missing`);
    assert.ok(decoded.includes('02-YYYY-MM-DD-<topic>-plan.md'), `${path.basename(guide)}: dated plan pattern missing`);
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

test('ax-init embedded ADR README matches source', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'docs', 'adr', 'README.md'), 'utf8').replace(/\r\n?/g, '\n');
  const syncIndex = readme.indexOf('\nSync:');
  assert.ok(syncIndex > 0, 'docs/adr/README.md: Sync: line missing');
  const body = readme.slice(0, syncIndex).trim();
  const init = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'SKILL.md'), 'utf8').replace(/\r\n?/g, '\n');
  const heading = '### `docs/adr/README.md`';
  const start = init.indexOf(heading);
  assert.ok(start >= 0, 'ax-init: embedded ADR README template heading missing');
  const rest = init.slice(start + heading.length);
  const next = ['\n### ', '\n## '].map((marker) => rest.indexOf(marker)).filter((index) => index >= 0);
  const section = rest.slice(0, next.length ? Math.min(...next) : rest.length);
  assert.ok(section.includes(body), 'ax-init embedded ADR copy stale vs docs/adr/README.md');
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

const AXIS_TRANSITIONS = {
  LOCKED: ['PLANNED', 'READY_FOR_REVIEW', 'DONE'],
  PLANNED: ['DONE'],
  DRAFT: ['READY'],
  READY: ['IN_PROGRESS', 'DRAFT'],
  IN_PROGRESS: ['READY_FOR_REVIEW', 'READY', 'DRAFT'],
  READY_FOR_REVIEW: ['IN_PROGRESS', 'DONE', 'LOCKED'],
};

function statusFixture(status) {
  return `# Fixture\n\n**Status:** ${status}\n`;
}

function quotedStatusFixture(bodyEol = '\n') {
  const preamble = '# Fixture\n\n**Status:** READY\n\n';
  const body = ['## Notes', '', '**Status:** DONE', ''].join(bodyEol);
  return { body, text: preamble + body };
}

test('axis.mjs allows every contract transition', () => {
  for (const [from, targets] of Object.entries(AXIS_TRANSITIONS)) {
    for (const to of targets) {
      const fixture = statusFixture(from);
      const { result, files } = runAxis(['set-status', 'plan.md', to], { 'plan.md': fixture });
      assert.equal(result.status, 0, `${from} -> ${to}: exit ${result.status}: ${result.stderr}`);
      assert.equal(result.stdout, `axis: plan.md -> ${to}\n`, `${from} -> ${to}: stdout`);
      assert.ok(files['plan.md'].includes(`**Status:** ${to}`), `${from} -> ${to}: status line not updated`);
    }
  }
});

test('axis.mjs rejects illegal transitions before writing', () => {
  for (const [from, to] of [
    ['DRAFT', 'DONE'],
    ['DONE', 'DRAFT'],
    ['LOCKED', 'IN_PROGRESS'],
    ['READY', 'DONE'],
    ['PLANNED', 'READY'],
    ['IN_PROGRESS', 'DONE'],
    ['DONE', 'IN_PROGRESS'],
  ]) {
    const fixture = statusFixture(from);
    const { result, files } = runAxis(['set-status', 'plan.md', to], { 'plan.md': fixture });
    assert.equal(result.status, 2, `${from} -> ${to}: exit ${result.status}: ${result.stderr}`);
    assert.ok(
      result.stderr.startsWith(`axis: illegal transition ${from} -> ${to} for `),
      `${from} -> ${to}: stderr ${JSON.stringify(result.stderr)}`,
    );
    assert.ok(result.stderr.includes('; legal targets: '), `${from} -> ${to}: missing legal targets`);
    assert.equal(files['plan.md'], fixture, `${from} -> ${to}: fixture changed`);
  }
});

test('axis.mjs illegal transition names legal targets', () => {
  const { result } = runAxis(['set-status', 'plan.md', 'DONE'], { 'plan.md': statusFixture('DRAFT') });
  assert.equal(result.status, 2);
  assert.ok(result.stderr.includes('legal targets: READY'), `stderr: ${result.stderr}`);
});

test('axis.mjs rejects direct IN_PROGRESS -> DONE', () => {
  const fixture = statusFixture('IN_PROGRESS');
  const { result, files } = runAxis(['set-status', 'plan.md', 'DONE'], { 'plan.md': fixture });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.includes('legal targets: READY_FOR_REVIEW, READY, DRAFT'), `stderr: ${result.stderr}`);
  assert.equal(files['plan.md'], fixture);
});

test('axis.mjs treats DONE as terminal', () => {
  const fixture = statusFixture('DONE');
  const rejected = runAxis(['set-status', 'plan.md', 'IN_PROGRESS'], { 'plan.md': fixture });
  assert.equal(rejected.result.status, 2, rejected.result.stderr);
  assert.ok(rejected.result.stderr.includes('axis: illegal transition DONE -> IN_PROGRESS for '), `stderr: ${rejected.result.stderr}`);
  assert.ok(rejected.result.stderr.includes('legal targets: none'), `stderr: ${rejected.result.stderr}`);
  assert.equal(rejected.files['plan.md'], fixture);
  const noop = runAxis(['set-status', 'plan.md', 'DONE'], { 'plan.md': fixture });
  assert.equal(noop.result.status, 0, noop.result.stderr);
  assert.equal(noop.files['plan.md'], fixture);
});

test('axis.mjs unknown current status lists no legal targets', () => {
  const fixture = statusFixture('BOGUS');
  const { result, files } = runAxis(['set-status', 'plan.md', 'READY'], { 'plan.md': fixture });
  assert.equal(result.status, 2);
  assert.ok(result.stderr.includes('axis: illegal transition BOGUS -> READY for '), `stderr: ${result.stderr}`);
  assert.ok(result.stderr.includes('legal targets: none'), `stderr: ${result.stderr}`);
  assert.equal(files['plan.md'], fixture);
});

test('axis.mjs same-status set is a no-op', () => {
  const fixture = statusFixture('READY');
  const { result, files } = runAxis(['set-status', 'plan.md', 'READY'], { 'plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(files['plan.md'], fixture);
});

test('axis.mjs inserts marker-ready exactly once', () => {
  const marker = '**Implementation started from:** READY';
  const first = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': statusFixture('READY') });
  assert.equal(first.result.status, 0, first.result.stderr);
  assert.equal(first.files['plan.md'].split(marker).length - 1, 1);
  const second = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': first.files['plan.md'] });
  assert.equal(second.result.status, 2, second.result.stderr);
  assert.ok(second.result.stderr.startsWith('axis: --marker-ready requires READY -> IN_PROGRESS'), `stderr: ${second.result.stderr}`);
  assert.equal(second.files['plan.md'].split(marker).length - 1, 1);
});

test('axis.mjs inserts marker-ready on a CRLF plan file', () => {
  const marker = '**Implementation started from:** READY';
  const crlfFixture = '# Fixture\r\n\r\n**Status:** READY\r\n';
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': crlfFixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['plan.md'].includes('**Status:** IN_PROGRESS\r\n**Implementation started from:** READY\r\n'), JSON.stringify(files['plan.md']));
  assert.ok(!/(?<!\r)\n/.test(files['plan.md']), `bare LF found in CRLF output: ${JSON.stringify(files['plan.md'])}`);
  assert.equal(files['plan.md'].split(marker).length - 1, 1);
  const second = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': files['plan.md'] });
  assert.equal(second.result.status, 2, second.result.stderr);
  assert.ok(second.result.stderr.startsWith('axis: --marker-ready requires READY -> IN_PROGRESS'), `stderr: ${second.result.stderr}`);
  assert.equal(second.files['plan.md'].split(marker).length - 1, 1);
});

test('axis.mjs marker-ready preserves LF trailing text and inserts marker once', () => {
  const marker = '**Implementation started from:** READY';
  const fixture = '# P\n\n**Status:** READY \n';
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['plan.md'].includes('**Status:** IN_PROGRESS \n'), JSON.stringify(files['plan.md']));
  assert.equal(files['plan.md'].split(marker).length - 1, 1);
});

test('axis.mjs marker-ready preserves CRLF trailing text without bare LF', () => {
  const marker = '**Implementation started from:** READY';
  const crlfFixture = '# Fixture\r\n\r\n**Status:** READY (approved)\r\n';
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': crlfFixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['plan.md'].includes('**Status:** IN_PROGRESS (approved)\r\n**Implementation started from:** READY\r\n'), JSON.stringify(files['plan.md']));
  assert.ok(!/(?<!\r)\n/.test(files['plan.md']), `bare LF found in CRLF output: ${JSON.stringify(files['plan.md'])}`);
  assert.equal(files['plan.md'].split(marker).length - 1, 1);
});

test('axis.mjs marker-ready inserts standalone marker when body quotes marker phrase', () => {
  const fixture = '# P\n\nBody quotes **Implementation started from:** READY mid-sentence.\n\n**Status:** READY \n';
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['plan.md'].includes('**Status:** IN_PROGRESS \n**Implementation started from:** READY\n'), JSON.stringify(files['plan.md']));
  assert.equal(files['plan.md'].match(/^\*\*Implementation started from:\*\* READY$/gm).length, 1);
});

test('axis.mjs marker-ready accepts pre-existing marker line with trailing space and does not duplicate', () => {
  const marker = '**Implementation started from:** READY';
  const fixture = '# P\n\n**Status:** READY\n**Implementation started from:** READY \n';
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['plan.md'].includes('**Status:** IN_PROGRESS\n'), JSON.stringify(files['plan.md']));
  assert.equal(files['plan.md'].split(marker).length - 1, 1);
});

test('axis.mjs marker-ready inserts CRLF separator when CRLF status line is last line without terminator', () => {
  const fixture = '# Fixture\r\n\r\n**Status:** READY';
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['plan.md'].includes('**Status:** IN_PROGRESS\r\n**Implementation started from:** READY'), JSON.stringify(files['plan.md']));
  assert.ok(!/(?<!\r)\n/.test(files['plan.md']), `bare LF found in CRLF output: ${JSON.stringify(files['plan.md'])}`);
});

test('axis.mjs marker-ready ignores standalone marker line before Status line', () => {
  const fixture = '# P\n\n**Implementation started from:** READY\n\n**Status:** READY \n';
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['plan.md'].includes('**Status:** IN_PROGRESS \n**Implementation started from:** READY\n'), JSON.stringify(files['plan.md']));
  assert.equal(files['plan.md'].match(/^\*\*Status:\*\* IN_PROGRESS[^\n]*\n\*\*Implementation started from:\*\* READY$/gm).length, 1);
});

test('axis.mjs marker-ready inserts adjacent marker when only blank-separated marker exists', () => {
  const fixture = '# P\n\n**Status:** READY\n\n**Implementation started from:** READY\n';
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  const lines = files['plan.md'].split('\n');
  const statusIndex = lines.findIndex((l) => l.startsWith('**Status:**'));
  assert.equal(lines[statusIndex + 1], '**Implementation started from:** READY', JSON.stringify(files['plan.md']));
  assert.equal(lines[statusIndex + 2], '');
  assert.equal(lines[statusIndex + 3], '**Implementation started from:** READY');
});

test('axis.mjs marker-ready accepts adjacent marker with trailing tab and does not duplicate', () => {
  const fixture = '# P\n\n**Status:** READY\n**Implementation started from:** READY\t\n';
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(files['plan.md'].split('**Implementation started from:**').length - 1, 1);
});

test('axis.mjs marker-ready inserts exact marker before adjacent annotated marker', () => {
  const fixture = '# P\n\n**Status:** READY\n**Implementation started from:** READY (manual)\n';
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  const lines = files['plan.md'].split('\n');
  const statusIndex = lines.findIndex((l) => l.startsWith('**Status:**'));
  assert.equal(lines[statusIndex + 1], '**Implementation started from:** READY', JSON.stringify(files['plan.md']));
  assert.equal(files['plan.md'].match(/^\*\*Implementation started from:\*\* READY$/gm).length, 1);
  assert.ok(files['plan.md'].includes('**Implementation started from:** READY (manual)'), JSON.stringify(files['plan.md']));
});

test('axis.mjs marker-ready accepts adjacent CR-only marker and does not duplicate', () => {
  const fixture = '# P\r\r**Status:** READY\r**Implementation started from:** READY\r';
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(files['plan.md'].split('**Implementation started from:**').length - 1, 1);
});

test('axis.mjs rejects unknown --marker_ready flag with usage and leaves file unchanged', () => {
  const fixture = '# P\n\n**Status:** READY\n';
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker_ready'], { 'plan.md': fixture });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.includes('axis: usage:'), `stderr: ${result.stderr}`);
  assert.equal(files['plan.md'], fixture);
});

test('axis.mjs rejects unknown flag beside --marker-ready with usage and leaves file unchanged', () => {
  const fixture = '# P\n\n**Status:** READY\n';
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready', '--bogus'], { 'plan.md': fixture });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.includes('axis: usage:'), `stderr: ${result.stderr}`);
  assert.equal(files['plan.md'], fixture);
});

test('axis.mjs accepts duplicate --marker-ready flag with exactly one adjacent marker', () => {
  const marker = '**Implementation started from:** READY';
  const fixture = '# P\n\n**Status:** READY\n';
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready', '--marker-ready'], { 'plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['plan.md'].includes('**Status:** IN_PROGRESS\n**Implementation started from:** READY\n'), JSON.stringify(files['plan.md']));
  assert.equal(files['plan.md'].split(marker).length - 1, 1);
});

test('axis.mjs rejects unknown flag before invalid status with usage', () => {
  const fixture = '# P\n\n**Status:** READY\n';
  const { result, files } = runAxis(['set-status', 'plan.md', 'BOGUS', '--bogus'], { 'plan.md': fixture });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.includes('axis: usage:'), `stderr: ${result.stderr}`);
  assert.ok(!result.stderr.includes('axis: invalid status'), `stderr: ${result.stderr}`);
  assert.equal(files['plan.md'], fixture);
});

test('axis.mjs rejects --marker-ready on READY -> READY', () => {
  const fixture = statusFixture('READY');
  const { result, files } = runAxis(['set-status', 'plan.md', 'READY', '--marker-ready'], { 'plan.md': fixture });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.startsWith('axis: --marker-ready requires READY -> IN_PROGRESS'), `stderr: ${result.stderr}`);
  assert.equal(files['plan.md'], fixture);
  assert.ok(!files['plan.md'].includes('Implementation started from'));
});

test('axis.mjs rejects --marker-ready on IN_PROGRESS -> READY_FOR_REVIEW', () => {
  const fixture = statusFixture('IN_PROGRESS');
  const { result, files } = runAxis(['set-status', 'plan.md', 'READY_FOR_REVIEW', '--marker-ready'], { 'plan.md': fixture });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.startsWith('axis: --marker-ready requires READY -> IN_PROGRESS'), `stderr: ${result.stderr}`);
  assert.ok(!files['plan.md'].includes('Implementation started from'));
  assert.ok(files['plan.md'].includes('**Status:** IN_PROGRESS'), files['plan.md']);
});

test('axis.mjs rejects --marker-ready on markerless IN_PROGRESS same-status', () => {
  const fixture = statusFixture('IN_PROGRESS');
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': fixture });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.startsWith('axis: --marker-ready requires READY -> IN_PROGRESS'), `stderr: ${result.stderr}`);
  assert.equal(files['plan.md'], fixture);
});

test('axis.mjs rejects invalid target status', () => {
  const { result } = runAxis(['set-status', 'plan.md', 'BOGUS'], { 'plan.md': statusFixture('READY') });
  assert.equal(result.status, 2);
  assert.ok(result.stderr.includes('axis: invalid status: BOGUS'), `stderr: ${result.stderr}`);
});

test('axis.mjs rejects missing file', () => {
  const { result } = runAxis(['set-status', 'missing.md', 'DONE']);
  assert.equal(result.status, 1);
  assert.ok(result.stderr.includes('axis: file not found: missing.md'), result.stderr);
});

test('axis.mjs rejects set-status on Status-less file', () => {
  const { result } = runAxis(['set-status', 'plan.md', 'DONE'], { 'plan.md': '# P\n\nNo status here.\n' });
  assert.equal(result.status, 1, result.stderr);
  assert.ok(result.stderr.includes('axis: no Status line:'), `stderr: ${result.stderr}`);
});

test('axis.mjs status reports preamble Status over quoted body Status', () => {
  const { text } = quotedStatusFixture();
  const { result } = runAxis(['status', '.'], { 'plan.md': text });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'plan.md: READY\n');
});

test('axis.mjs set-status changes only preamble Status and preserves quoted body', () => {
  const { body, text } = quotedStatusFixture('\r\n');
  const { result, files } = runAxis(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready'], { 'plan.md': text });
  assert.equal(result.status, 0, result.stderr);
  const expected = '# Fixture\n\n**Status:** IN_PROGRESS\n**Implementation started from:** READY\n\n' + body;
  assert.equal(files['plan.md'], expected);
  assert.equal(files['plan.md'].slice(files['plan.md'].indexOf('## Notes')), body);
});

test('axis.mjs illegal transition ignores quoted body Status', () => {
  const { text } = quotedStatusFixture();
  const { result, files } = runAxis(['set-status', 'plan.md', 'DONE'], { 'plan.md': text });
  assert.equal(result.status, 2);
  assert.ok(result.stderr.startsWith('axis: illegal transition READY -> DONE for '), result.stderr);
  assert.equal(files['plan.md'], text);
});

test('axis.mjs status prints fixtures sorted by name', () => {
  const { result } = runAxis(['status', '.'], {
    'b.md': statusFixture('DONE'),
    'a.md': statusFixture('READY'),
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'a.md: READY\nb.md: DONE\n');
});

test('axis.mjs status skips files without Status line', () => {
  const { result } = runAxis(['status', '.'], {
    'a.md': statusFixture('DONE'),
    'b.md': '# B\n\nNo status here.\n',
    'c.md': statusFixture('READY'),
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'a.md: DONE\nc.md: READY\n');
});

test('axis.mjs status skips directory named like a markdown file', () => {
  withAxisDir({ 'a.md': statusFixture('DONE') }, (dir, axis) => {
    fs.mkdirSync(path.join(dir, 'notes.md'));
    const result = axis(['status', '.']);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes('a.md: DONE'), result.stdout);
    assert.ok(!result.stdout.includes('notes.md'), result.stdout);
    assert.equal(result.stderr, '');
    const checkSkipped = (name) => {
      const run = axis(['status', '.']);
      assert.equal(run.status, 0, run.stderr);
      assert.ok(run.stdout.includes('a.md: DONE'), run.stdout);
      assert.ok(!run.stdout.includes(name), run.stdout);
      assert.equal(run.stderr, '');
    };
    try {
      fs.symlinkSync(path.join(dir, 'missing-target.md'), path.join(dir, 'broken.md'), 'file');
    } catch { /* symlink creation unsupported on this host */ }
    if (fs.lstatSync(path.join(dir, 'broken.md'), { throwIfNoEntry: false })) checkSkipped('broken.md');
    try {
      fs.symlinkSync(path.join(dir, 'notes.md'), path.join(dir, 'dirlink.md'), 'junction');
    } catch { /* symlink creation unsupported on this host */ }
    if (fs.lstatSync(path.join(dir, 'dirlink.md'), { throwIfNoEntry: false })) checkSkipped('dirlink.md');
    try {
      fs.symlinkSync(path.join(dir, 'a.md'), path.join(dir, 'link.md'), 'file');
    } catch { /* symlink creation unsupported on this host */ }
    if (fs.lstatSync(path.join(dir, 'link.md'), { throwIfNoEntry: false })) {
      const run = axis(['status', '.']);
      assert.equal(run.status, 0, run.stderr);
      assert.ok(run.stdout.includes('link.md: DONE'), run.stdout);
      assert.equal(run.stderr, '');
    }
  });
});

test('axis.mjs lifecycle walks brief and plan to DONE', () => {
  let files = { 'brief.md': statusFixture('LOCKED'), 'plan.md': statusFixture('DRAFT') };
  const step = (args) => {
    const run = runAxis(args, files);
    assert.equal(run.result.status, 0, `${args.join(' ')}: ${run.result.stderr}`);
    files = run.files;
    return run;
  };
  step(['set-status', 'brief.md', 'PLANNED']);
  step(['set-status', 'plan.md', 'READY']);
  let run = step(['status', '.']);
  assert.ok(run.result.stdout.includes('brief.md: PLANNED'), run.result.stdout);
  assert.ok(run.result.stdout.includes('plan.md: READY'), run.result.stdout);
  step(['set-status', 'plan.md', 'IN_PROGRESS', '--marker-ready']);
  assert.equal(files['plan.md'].split('**Implementation started from:** READY').length - 1, 1);
  step(['set-status', 'plan.md', 'READY_FOR_REVIEW']);
  run = step(['status', '.']);
  assert.ok(run.result.stdout.includes('brief.md: PLANNED'), run.result.stdout);
  assert.ok(run.result.stdout.includes('plan.md: READY_FOR_REVIEW'), run.result.stdout);
  step(['set-status', 'plan.md', 'DONE']);
  step(['set-status', 'brief.md', 'DONE']);
  assert.ok(files['brief.md'].includes('**Status:** DONE'));
  assert.ok(files['plan.md'].includes('**Status:** DONE'));
  assert.equal(files['plan.md'].split('**Implementation started from:** READY').length - 1, 1);
});

function withAxisDir(files, run, opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-mjs-test-'));
  try {
    const scriptPath = path.join(root, 'axis.mjs');
    fs.writeFileSync(scriptPath, fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'axis.mjs'), 'utf8'), 'utf8');
    for (const [name, content] of Object.entries(files)) {
      const target = path.join(root, name);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content, 'utf8');
    }
    const cwd = opts.cwdSubdir ? path.join(root, opts.cwdSubdir) : root;
    fs.mkdirSync(cwd, { recursive: true });
    return run(cwd, (args) => spawnSync(process.execPath, [scriptPath, ...args], { cwd, encoding: 'utf8' }));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function archiveBrief(planNames) {
  return '# Brief\n\n**Status:** DONE\n' + planNames.map((name) => `**Plan:** ${name}\n`).join('');
}

function archivePlan(briefName) {
  return `# Plan\n\n**Status:** DONE\n**Brief:** ${briefName}\n`;
}

test('axis.mjs archive moves DONE plan and brief', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const planName = '02-2026-12-19-demo-plan.md';
  const brief = archiveBrief([planName]);
  const plan = archivePlan(briefName);
  withAxisDir({ [briefName]: brief, [planName]: plan }, (dir, axis) => {
    const result = axis(['archive', planName]);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(fs.existsSync(path.join(dir, 'archive', planName)));
    assert.ok(fs.existsSync(path.join(dir, 'archive', briefName)));
    assert.ok(!fs.existsSync(path.join(dir, planName)));
    assert.ok(!fs.existsSync(path.join(dir, briefName)));
    assert.equal(fs.readFileSync(path.join(dir, 'archive', planName), 'utf8'), plan);
    assert.equal(fs.readFileSync(path.join(dir, 'archive', briefName), 'utf8'), brief);
    const lines = result.stdout.trim().split(/\r?\n/);
    assert.equal(lines.length, 2, result.stdout);
    assert.ok(lines[0].startsWith('axis: archived ') && lines[0].includes(planName), result.stdout);
    assert.ok(lines[1].startsWith('axis: archived ') && lines[1].includes(briefName), result.stdout);
  });
});

test('axis.mjs archive accepts self-referencing plan brief', () => {
  const name = 'p.md';
  const plan = '# Plan\n\n**Status:** DONE\n**Brief:** p.md\n**Plan:** p.md\n';
  withAxisDir({ [name]: plan }, (dir, axis) => {
    const result = axis(['archive', name]);
    assert.equal(result.status, 0, result.stderr);
    const archived = result.stdout.split(/\r?\n/).filter((line) => line.includes('axis: archived'));
    assert.equal(archived.length, 1, result.stdout);
    assert.ok(fs.existsSync(path.join(dir, 'archive', name)));
    assert.ok(!fs.existsSync(path.join(dir, name)));
  });
});

test('axis.mjs archive -dry-run accepts case-variant plan name on Windows', () => {
  if (process.platform !== 'win32') return;
  const briefName = 'b.md';
  const planName = 'stray.md';
  const brief = archiveBrief([planName]);
  const plan = archivePlan(briefName);
  withAxisDir({ [briefName]: brief, [planName]: plan }, (dir, axis) => {
    const result = axis(['archive', '--dry-run', 'STRAY.md']);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes('would archive'), result.stdout);
    const real = axis(['archive', 'STRAY.md']);
    assert.equal(real.status, 0, real.stderr);
    assert.ok(fs.existsSync(path.join(dir, 'archive', planName)));
    assert.ok(fs.existsSync(path.join(dir, 'archive', briefName)));
    assert.ok(!fs.existsSync(path.join(dir, planName)));
    assert.ok(!fs.existsSync(path.join(dir, briefName)));
    const lines = real.stdout.trim().split(/\r?\n/);
    assert.equal(lines.length, 2, real.stdout);
  });
});

test('axis.mjs archive moves brief and every listed plan', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const firstPlan = '02-2026-12-19-demo-plan.md';
  const secondPlan = '03-2026-12-19-other-plan.md';
  const brief = archiveBrief([firstPlan, secondPlan]);
  const first = archivePlan(briefName);
  const second = archivePlan(briefName);
  withAxisDir({ [briefName]: brief, [firstPlan]: first, [secondPlan]: second }, (dir, axis) => {
    const result = axis(['archive', firstPlan]);
    assert.equal(result.status, 0, result.stderr);
    for (const [name, content] of [[briefName, brief], [firstPlan, first], [secondPlan, second]]) {
      assert.ok(fs.existsSync(path.join(dir, 'archive', name)), name);
      assert.ok(!fs.existsSync(path.join(dir, name)), name);
      assert.equal(fs.readFileSync(path.join(dir, 'archive', name), 'utf8'), content, name);
    }
    const lines = result.stdout.trim().split(/\r?\n/);
    assert.equal(lines.length, 3, result.stdout);
    for (const [index, name] of [firstPlan, briefName, secondPlan].entries()) {
      assert.ok(lines[index].startsWith('axis: archived ') && lines[index].includes(name), result.stdout);
    }
  });
});

test('axis.mjs archive moves a DONE brief with no plans alone', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const brief = archiveBrief([]);
  withAxisDir({ [briefName]: brief }, (dir, axis) => {
    const result = axis(['archive', briefName]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'archive')), [briefName]);
    assert.ok(!fs.existsSync(path.join(dir, briefName)));
    assert.equal(fs.readFileSync(path.join(dir, 'archive', briefName), 'utf8'), brief);
    const lines = result.stdout.trim().split(/\r?\n/);
    assert.equal(lines.length, 1, result.stdout);
    assert.ok(lines[0].startsWith('axis: archived ') && lines[0].includes(briefName), result.stdout);
  });
});

test('axis.mjs archive refuses a plan that is not DONE', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const planName = '02-2026-12-19-demo-plan.md';
  const brief = archiveBrief([planName]);
  const plan = '# Plan\n\n**Status:** READY_FOR_REVIEW\n**Brief:** ' + briefName + '\n';
  withAxisDir({ [briefName]: brief, [planName]: plan }, (dir, axis) => {
    const result = axis(['archive', planName]);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('axis: not DONE: '), result.stderr);
    assert.ok(result.stderr.includes(planName) && result.stderr.includes('(READY_FOR_REVIEW)'), result.stderr);
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});

test('axis.mjs archive refuses a brief that is not DONE', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const planName = '02-2026-12-19-demo-plan.md';
  const brief = '# Brief\n\n**Status:** PLANNED\n**Plan:** ' + planName + '\n';
  const plan = archivePlan(briefName);
  withAxisDir({ [briefName]: brief, [planName]: plan }, (dir, axis) => {
    const result = axis(['archive', planName]);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('axis: not DONE: '), result.stderr);
    assert.ok(result.stderr.includes(briefName) && result.stderr.includes('(PLANNED)'), result.stderr);
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});

test('axis.mjs archive refuses an existing destination without moving anything', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const planName = '02-2026-12-19-demo-plan.md';
  const brief = archiveBrief([planName]);
  const plan = archivePlan(briefName);
  const sentinel = '# Existing archived plan\n';
  withAxisDir({ [briefName]: brief, [planName]: plan, [path.join('archive', planName)]: sentinel }, (dir, axis) => {
    const result = axis(['archive', planName]);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('axis: archive destination exists: '), result.stderr);
    assert.ok(result.stderr.includes(path.join('archive', planName)), result.stderr);
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    assert.equal(fs.readFileSync(path.join(dir, 'archive', planName), 'utf8'), sentinel);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'archive')), [planName]);
  });
});

test('axis.mjs archive collision names only the colliding plan', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const firstPlan = '02-2026-12-19-demo-plan.md';
  const secondPlan = '03-2026-12-19-other-plan.md';
  const brief = archiveBrief([firstPlan, secondPlan]);
  const first = archivePlan(briefName);
  const second = archivePlan(briefName);
  const sentinel = '# Existing archived second plan\n';
  withAxisDir({ [briefName]: brief, [firstPlan]: first, [secondPlan]: second, [path.join('archive', secondPlan)]: sentinel }, (dir, axis) => {
    const result = axis(['archive', firstPlan]);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('axis: archive destination exists: '), result.stderr);
    assert.ok(result.stderr.includes(path.join('archive', secondPlan)), result.stderr);
    assert.ok(!result.stderr.includes(path.join('archive', firstPlan)), result.stderr);
    assert.equal(fs.readFileSync(path.join(dir, firstPlan), 'utf8'), first);
    assert.equal(fs.readFileSync(path.join(dir, secondPlan), 'utf8'), second);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    assert.equal(fs.readFileSync(path.join(dir, 'archive', secondPlan), 'utf8'), sentinel);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'archive')), [secondPlan]);
  });
});

test('axis.mjs archive refuses a parent-relative Brief link without moving anything', () => {
  const planName = '02-2026-12-19-demo-plan.md';
  const outsideName = 'outside-brief.md';
  const briefLink = '../' + outsideName;
  const plan = archivePlan(briefLink);
  const outside = '# Brief\n\n**Status:** DONE\n';
  withAxisDir({ [path.join('work', planName)]: plan, [outsideName]: outside }, (dir, axis) => {
    const result = axis(['archive', planName]);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.startsWith('axis: link must be a plain filename: ' + briefLink), result.stderr);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
    assert.equal(fs.readFileSync(path.join(path.dirname(dir), outsideName), 'utf8'), outside);
  }, { cwdSubdir: 'work' });
});

test('axis.mjs archive refuses a parent-relative Plan link without moving anything', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const outsideName = 'outside-plan.md';
  const planLink = '../' + outsideName;
  const brief = archiveBrief([planLink]);
  const outside = archivePlan('01-2026-12-19-outside-brief.md');
  withAxisDir({ [path.join('work', briefName)]: brief, [outsideName]: outside }, (dir, axis) => {
    const result = axis(['archive', briefName]);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.startsWith('axis: link must be a plain filename: ' + planLink), result.stderr);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    assert.equal(fs.readFileSync(path.join(path.dirname(dir), outsideName), 'utf8'), outside);
  }, { cwdSubdir: 'work' });
});

test('axis.mjs archive refuses a bare dotdot Brief link without moving anything', () => {
  const planName = '02-2026-12-19-demo-plan.md';
  const plan = archivePlan('..');
  withAxisDir({ [path.join('work', planName)]: plan }, (dir, axis) => {
    const result = axis(['archive', planName]);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.startsWith('axis: link must be a plain filename: ..'), result.stderr);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
  }, { cwdSubdir: 'work' });
});

test('axis.mjs archive refuses a backslash Plan link without moving anything', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const outsideName = 'outside-plan.md';
  const planLink = '..\\' + outsideName;
  const brief = archiveBrief([planLink]);
  const outside = archivePlan('01-2026-12-19-outside-brief.md');
  withAxisDir({ [path.join('work', briefName)]: brief, [outsideName]: outside }, (dir, axis) => {
    const result = axis(['archive', briefName]);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.startsWith('axis: link must be a plain filename: ' + planLink), result.stderr);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    assert.equal(fs.readFileSync(path.join(path.dirname(dir), outsideName), 'utf8'), outside);
  }, { cwdSubdir: 'work' });
});

test('axis.mjs archive refuses a brief whose listed plan is missing', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const missingPlan = '02-2026-12-19-missing-plan.md';
  const brief = archiveBrief([missingPlan]);
  withAxisDir({ [briefName]: brief }, (dir, axis) => {
    const result = axis(['archive', briefName]);
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stderr.includes('axis: file not found: '), result.stderr);
    assert.ok(result.stderr.includes(missingPlan), result.stderr);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});

test('axis.mjs archive refuses a missing given file', () => {
  withAxisDir({}, (dir, axis) => {
    const result = axis(['archive', 'missing.md']);
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stderr.includes('axis: file not found: missing.md'), result.stderr);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});

test('axis.mjs archive --dry-run reports would-archive for DONE plan and brief without moving', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const planName = '02-2026-12-19-demo-plan.md';
  const brief = archiveBrief([planName]);
  const plan = archivePlan(briefName);
  withAxisDir({ [briefName]: brief, [planName]: plan }, (dir, axis) => {
    const result = axis(['archive', '--dry-run', planName]);
    assert.equal(result.status, 0, result.stderr);
    const lines = result.stdout.trim().split(/\r?\n/);
    assert.equal(lines.length, 2, result.stdout);
    assert.equal(lines[0], `axis: would archive ${planName} -> ${path.join('archive', planName)}`);
    assert.equal(lines[1], `axis: would archive ${briefName} -> ${path.join('archive', briefName)}`);
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});

test('axis.mjs archive accepts extra spaces and tabs after Brief/Plan links', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const planName = '02-2026-12-19-demo-plan.md';
  const cases = [
    {
      files: {
        [briefName]: '# Brief\n\n**Status:** DONE\n**Plan:**  ' + planName + '\n',
        [planName]: '# Plan\n\n**Status:** DONE\n**Brief:**  ' + briefName + '\n',
      },
      given: planName,
    },
    {
      files: {
        [briefName]: '# Brief\n\n**Status:** DONE\n**Plan:**\t' + planName + '\n',
        [planName]: archivePlan(briefName),
      },
      given: briefName,
    },
    {
      files: {
        [briefName]: '# Brief\n\n**Status:** DONE\n**Plan:**  ' + planName + '\n',
        [planName]: archivePlan(briefName),
      },
      given: briefName,
    },
  ];
  for (const { files, given } of cases) {
    withAxisDir(files, (dir, axis) => {
      const result = axis(['archive', given]);
      assert.equal(result.status, 0, result.stderr);
      for (const name of [briefName, planName]) {
        assert.ok(fs.existsSync(path.join(dir, 'archive', name)), name);
        assert.ok(!fs.existsSync(path.join(dir, name)), name);
        assert.equal(fs.readFileSync(path.join(dir, 'archive', name), 'utf8'), files[name], name);
      }
    });
  }
});

test('axis.mjs archive ignores Brief and Plan links after first ## heading', () => {
  const briefName = '01-2026-12-23-demo-brief.md';
  const planName = '02-2026-12-23-demo-plan.md';
  const cases = [
    {
      name: 'plan with Brief link in body only',
      files: {
        [planName]: '# Plan\n\n**Status:** DONE\n\n## Notes\n\n**Brief:** ../escape-or-missing.md\n',
      },
      given: planName,
      expectedArchived: [planName],
    },
    {
      name: 'brief with Plan link in body only',
      files: {
        [briefName]: '# Brief\n\n**Status:** DONE\n\n## Notes\n\n**Plan:** ../escape-or-missing.md\n',
      },
      given: briefName,
      expectedArchived: [briefName],
    },
    {
      name: 'brief with valid preamble Plan link and quoted body Plan link',
      files: {
        [briefName]: '# Brief\n\n**Status:** DONE\n**Plan:** ' + planName + '\n\n## Notes\n\n**Plan:** nonexistent-plan.md\n',
        [planName]: '# Plan\n\n**Status:** DONE\n**Brief:** ' + briefName + '\n',
      },
      given: briefName,
      expectedArchived: [briefName, planName],
    },
    {
      name: 'plan-given branch ignores quoted body Plan link in linked brief',
      files: {
        [briefName]: '# Brief\n\n**Status:** DONE\n**Plan:** ' + planName + '\n\n## Notes\n\n**Plan:** nonexistent-plan.md\n',
        [planName]: '# Plan\n\n**Status:** DONE\n**Brief:** ' + briefName + '\n',
      },
      given: planName,
      expectedArchived: [briefName, planName],
    },
  ];
  for (const { name, files, given, expectedArchived } of cases) {
    withAxisDir(files, (dir, axis) => {
      const result = axis(['archive', given]);
      assert.equal(result.status, 0, `${name}: ${result.stderr}`);
      for (const file of expectedArchived) {
        assert.ok(fs.existsSync(path.join(dir, 'archive', file)), `${name}: ${file} not archived`);
        assert.ok(!fs.existsSync(path.join(dir, file)), `${name}: ${file} still in work dir`);
      }
    });
  }
});

test('ax-grill specifies Turkish transliteration mapping matching ax-plan', () => {
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  assert.ok(grill.includes('ç→c, ğ→g, ı→i, İ→i, ö→o, ş→s, ü→u'), 'ax-grill: missing Turkish transliteration mapping');
});

test('.gitattributes pins LF for md and mjs and target files use LF', () => {
  const gitattributes = fs.readFileSync(path.join(ROOT, '.gitattributes'), 'utf8');
  assert.ok(gitattributes.includes('*.md text eol=lf'), '.gitattributes: missing *.md rule');
  assert.ok(gitattributes.includes('*.mjs text eol=lf'), '.gitattributes: missing *.mjs rule');
  const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  assert.ok(gitignore.split(/\r?\n/).includes('!/.gitattributes'), '.gitignore: missing !/.gitattributes');
  for (const rel of [
    '.agents/skills/ax-init/SKILL.md',
    '.agents/skills/ax-grill/SKILL.md',
    '.agents/skills/ax-resolve/SKILL.md',
    '.agents/skills/ax-code/SKILL.md',
    '.agents/skills/ax-init/axis.mjs',
  ]) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!content.includes('\r\n'), `${rel}: contains CRLF`);
  }
});

test('axis.mjs discover classifies active root artifacts and skips archive/DONE', () => {
  const briefPlanned = '01-2026-12-23-a-brief.md';
  const briefLockedOther = '01-2026-12-23-locked-other-brief.md';
  const briefUnlisted = '01-2026-12-23-unlisted-brief.md';
  const planReady = '02-2026-12-23-a-plan.md';
  const planStale = '02-2026-12-23-stale-plan.md';
  const planStaleStatus = '02-2026-12-23-stale-status-plan.md';
  const planStaleUnlisted = '02-2026-12-23-stale-unlisted-plan.md';
  const planStaleNonPlain = '02-2026-12-23-stale-nonplain-plan.md';
  const planReview = '02-2026-12-23-rev-plan.md';
  const planInProg = '02-2026-12-23-wip-plan.md';
  const planMarkedInProg = '02-2026-12-23-wip-marked-plan.md';
  const planDone = '02-2026-12-23-done-plan.md';
  const sLocked = '01-2026-12-23-s1-brief.md';
  const sExc = '01-2026-12-23-s2-brief.md';
  const sReview = '01-2026-12-23-s3-brief.md';
  const sWithPlan = '01-2026-12-23-s4-brief.md';
  const sNoSteps = '01-2026-12-23-s5-brief.md';
  withAxisDir({
    [briefPlanned]: `# Brief\n**Status:** PLANNED\n**Plan:** ${planReady}\n`,
    [briefLockedOther]: `# Brief\n**Status:** LOCKED\n**Size:** L\n`,
    [briefUnlisted]: `# Brief\n**Status:** PLANNED\n**Plan:** other-plan.md\n`,
    [planReady]: `# Plan\n**Status:** READY\n**Brief:** ${briefPlanned}\n`,
    [planStale]: `# Plan\n**Status:** READY\n**Brief:** missing-brief.md\n`,
    [planStaleStatus]: `# Plan\n**Status:** READY\n**Brief:** ${briefLockedOther}\n`,
    [planStaleUnlisted]: `# Plan\n**Status:** READY\n**Brief:** ${briefUnlisted}\n`,
    [planStaleNonPlain]: `# Plan\n**Status:** READY\n**Brief:** ../escape.md\n`,
    [planReview]: `# Plan\n**Status:** READY_FOR_REVIEW\n`,
    [planInProg]: `# Plan\n**Status:** IN_PROGRESS\n`,
    [planMarkedInProg]: `# Plan\n**Status:** IN_PROGRESS\n**Implementation started from:** READY\n`,
    [planDone]: `# Plan\n**Status:** DONE\n`,
    [sLocked]: `# Brief\n**Status:** LOCKED\n**Size:** S\n## Implementation Steps\n- x\n`,
    [sExc]: `# Brief\n**Status:** LOCKED\n**Size:** S (approved exception)\n## Implementation Steps\n- x\n`,
    [sReview]: `# Brief\n**Status:** READY_FOR_REVIEW\n**Size:** S\n## Implementation Steps\n- x\n`,
    [sWithPlan]: `# Brief\n**Status:** LOCKED\n**Size:** S\n**Plan:** ${planReady}\n## Implementation Steps\n- x\n`,
    [sNoSteps]: `# Brief\n**Status:** LOCKED\n**Size:** S\n`,
  }, (dir, axis) => {
    fs.mkdirSync(path.join(dir, '02-2026-12-23-dir-plan.md'));
    fs.mkdirSync(path.join(dir, 'archive'));
    fs.writeFileSync(path.join(dir, 'archive', '02-2026-12-23-old-plan.md'), '# Plan\n**Status:** READY\n');
    const r = axis(['discover', dir]);
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.trim().split(/\r?\n/);
    assert.deepEqual(lines, [
      `LOCKED_S_BRIEF: ${sLocked}`,
      `LOCKED_S_BRIEF: ${sExc}`,
      `READY_FOR_REVIEW_S_BRIEF: ${sReview}`,
      `READY_PLAN: ${planReady}`,
      `READY_FOR_REVIEW_PLAN: ${planReview}`,
      `STALE_READY_PLAN: ${planStaleNonPlain}`,
      `STALE_READY_PLAN: ${planStale}`,
      `STALE_READY_PLAN: ${planStaleStatus}`,
      `STALE_READY_PLAN: ${planStaleUnlisted}`,
      `MARKERLESS_IN_PROGRESS: ${planInProg}`,
    ]);
    assert.equal(axis(['discover']).status, 2);
    assert.equal(axis(['discover', path.join(dir, 'nope')]).status, 1);
  });
  withAxisDir({}, (dir, axis) => {
    const r = axis(['discover', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'NONE');
  });
});

test('axis.mjs check-deps validates missing-first, diamond DAGs, cycles, and non-DONE', () => {
  withAxisDir({
    'd.md': '# Plan\n**Status:** DONE\n',
    'b.md': '# Plan\n**Status:** DONE\n**Depends-On:** d.md\n',
    'c.md': '# Plan\n**Status:** DONE\n**Depends-On:** d.md\n',
    'a.md': '# Plan\n**Status:** READY\n**Depends-On:** b.md\n**Depends-On:** c.md\n**Depends-On:** b.md\n',
    'nodep.md': '# Plan\n**Status:** READY\n',
    'self.md': '# Plan\n**Status:** READY\n**Depends-On:** self.md\n',
    'cyc1.md': '# Plan\n**Status:** READY\n**Depends-On:** cyc2.md\n',
    'cyc2.md': '# Plan\n**Status:** READY\n**Depends-On:** cyc1.md\n',
    'cyc_miss_root.md': '# Plan\n**Status:** READY\n**Depends-On:** cyc1.md\n**Depends-On:** miss.md\n',
    'miss.md': '# Plan\n**Status:** READY\n**Depends-On:** absent.md\n',
    'badlink.md': '# Plan\n**Status:** READY\n**Depends-On:** ../escape.md\n',
    'nostat.md': '# Plan\nNo status here\n',
    'uses_nostat.md': '# Plan\n**Status:** READY\n**Depends-On:** nostat.md\n',
    'notdone.md': '# Plan\n**Status:** READY\n**Depends-On:** b.md\n',
    'uses_notdone.md': '# Plan\n**Status:** READY\n**Depends-On:** notdone.md\n',
    'dup_notdone.md': '# Plan\n**Status:** READY\n**Depends-On:** notdone.md\n**Depends-On:** notdone.md\n',
  }, (dir, axis) => {
    assert.equal(axis(['check-deps']).status, 2);
    assert.equal(axis(['check-deps', path.join(dir, 'nope.md')]).status, 1);
    assert.equal(axis(['check-deps', dir]).status, 1);
    assert.equal(axis(['check-deps', path.join(dir, 'nodep.md')]).stdout.trim(), 'OK');
    const diamond = axis(['check-deps', path.join(dir, 'a.md')]);
    assert.equal(diamond.status, 0, diamond.stderr);
    assert.equal(diamond.stdout.trim(), 'OK');
    assert.equal(axis(['check-deps', path.join(dir, 'self.md')]).status, 2);
    const cyc = axis(['check-deps', path.join(dir, 'cyc1.md')]);
    assert.equal(cyc.status, 2);
    assert.ok(cyc.stderr.includes('cycle'), cyc.stderr);
    const cycMiss = axis(['check-deps', path.join(dir, 'cyc_miss_root.md')]);
    assert.equal(cycMiss.status, 2);
    assert.ok(cycMiss.stderr.includes('missing dependency: absent.md'), cycMiss.stderr);
    const miss = axis(['check-deps', path.join(dir, 'miss.md')]);
    assert.equal(miss.status, 2);
    assert.ok(miss.stderr.includes('absent.md'), miss.stderr);
    const bad = axis(['check-deps', path.join(dir, 'badlink.md')]);
    assert.equal(bad.status, 2);
    assert.ok(bad.stderr.includes('axis: link must be a plain filename: ../escape.md'), bad.stderr);
    assert.equal(axis(['check-deps', path.join(dir, 'uses_nostat.md')]).status, 2);
    const nd = axis(['check-deps', path.join(dir, 'uses_notdone.md')]);
    assert.equal(nd.status, 2);
    assert.ok(nd.stderr.includes('notdone.md'), nd.stderr);
    const dupNd = axis(['check-deps', path.join(dir, 'dup_notdone.md')]);
    assert.equal(dupNd.status, 2);
    assert.equal((dupNd.stderr.match(/notdone\.md/g) || []).length, 1, dupNd.stderr);
  });
});

test('axis.mjs sync compares normalized contents without writing', () => {
  withAxisDir({
    'a.mjs': 'line1\nline2\n',
    'b.mjs': 'line1\r\nline2\r\n',
    'c.mjs': 'line1\nline3\n',
  }, (dir, axis) => {
    const m = axis(['sync', path.join(dir, 'a.mjs'), path.join(dir, 'b.mjs')]);
    assert.equal(m.status, 0, m.stderr);
    assert.equal(m.stdout.trim(), 'MATCH');
    const d = axis(['sync', path.join(dir, 'a.mjs'), path.join(dir, 'c.mjs')]);
    assert.equal(d.status, 3);
    assert.equal(d.stdout.trim(), 'DIFFER');
    assert.equal(fs.readFileSync(path.join(dir, 'c.mjs'), 'utf8'), 'line1\nline3\n');
    assert.equal(axis(['sync', path.join(dir, 'a.mjs')]).status, 2);
    assert.equal(axis(['sync', path.join(dir, 'a.mjs'), path.join(dir, 'nope.mjs')]).status, 1);
    assert.equal(axis(['sync', path.join(dir, 'a.mjs'), dir]).status, 1);
  });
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

test('axis.mjs archive --dry-run reports would-archive for a not-DONE chain without moving', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const planName = '02-2026-12-19-demo-plan.md';
  const brief = '# Brief\n\n**Status:** PLANNED\n**Plan:** ' + planName + '\n';
  const plan = '# Plan\n\n**Status:** READY_FOR_REVIEW\n**Brief:** ' + briefName + '\n';
  withAxisDir({ [briefName]: brief, [planName]: plan }, (dir, axis) => {
    const result = axis(['archive', '--dry-run', planName]);
    assert.equal(result.status, 0, result.stderr);
    const lines = result.stdout.trim().split(/\r?\n/);
    assert.equal(lines.length, 2, result.stdout);
    assert.ok(lines[0].startsWith('axis: would archive ') && lines[0].endsWith(path.join('archive', planName)), result.stdout);
    assert.ok(lines[1].startsWith('axis: would archive ') && lines[1].endsWith(path.join('archive', briefName)), result.stdout);
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});

test('axis.mjs archive refuses a given plan the brief does not list', () => {
  const brief = archiveBrief(['other.md']);
  const other = archivePlan('b.md');
  const stray = archivePlan('b.md');
  withAxisDir({ 'b.md': brief, 'other.md': other, 'stray.md': stray }, (dir, axis) => {
    const result = axis(['archive', 'stray.md']);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('does not list'), result.stderr);
    assert.ok(!result.stdout.includes('archived'), result.stdout);
    assert.ok(!result.stdout.includes('would archive'), result.stdout);
    for (const [name, content] of [['b.md', brief], ['other.md', other], ['stray.md', stray]]) {
      assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), content, name);
    }
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});

test('axis.mjs archive refuses given plan listed with non-plain entry', () => {
  const briefName = 'b.md';
  const brief = archiveBrief(['./plan.md']);
  const plan = archivePlan(briefName);
  withAxisDir({ [briefName]: brief, 'plan.md': plan }, (dir, axis) => {
    const result = axis(['archive', 'plan.md']);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('axis: link must be a plain filename:'), result.stderr);
    assert.ok(!result.stdout.includes('archived'), result.stdout);
  });
});

test('axis.mjs archive --dry-run refuses a given plan the brief does not list', () => {
  const brief = archiveBrief(['other.md']);
  const other = archivePlan('b.md');
  const stray = archivePlan('b.md');
  withAxisDir({ 'b.md': brief, 'other.md': other, 'stray.md': stray }, (dir, axis) => {
    const result = axis(['archive', '--dry-run', 'stray.md']);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('does not list'), result.stderr);
    assert.ok(!result.stdout.includes('would archive'), result.stdout);
    for (const [name, content] of [['b.md', brief], ['other.md', other], ['stray.md', stray]]) {
      assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), content, name);
    }
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});

test('axis.mjs archive accepts a given plan the brief lists', () => {
  const brief = archiveBrief(['stray.md']);
  const stray = archivePlan('b.md');
  withAxisDir({ 'b.md': brief, 'stray.md': stray }, (dir, axis) => {
    const dry = axis(['archive', '--dry-run', 'stray.md']);
    assert.equal(dry.status, 0, dry.stderr);
    const lines = dry.stdout.trim().split(/\r?\n/);
    assert.equal(lines.length, 2, dry.stdout);
    assert.ok(lines[0].startsWith('axis: would archive ') && lines[0].endsWith(path.join('archive', 'stray.md')), dry.stdout);
    assert.ok(lines[1].startsWith('axis: would archive ') && lines[1].endsWith(path.join('archive', 'b.md')), dry.stdout);
    assert.equal(fs.readFileSync(path.join(dir, 'stray.md'), 'utf8'), stray);
    assert.equal(fs.readFileSync(path.join(dir, 'b.md'), 'utf8'), brief);
    const result = axis(['archive', 'stray.md']);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.readFileSync(path.join(dir, 'archive', 'stray.md'), 'utf8'), stray);
    assert.equal(fs.readFileSync(path.join(dir, 'archive', 'b.md'), 'utf8'), brief);
    assert.ok(!fs.existsSync(path.join(dir, 'stray.md')));
    assert.ok(!fs.existsSync(path.join(dir, 'b.md')));
  });
});

test('axis.mjs archive --dry-run of a brief archives its listed plans', () => {
  const brief = archiveBrief(['other.md']);
  const other = archivePlan('b.md');
  const stray = archivePlan('b.md');
  withAxisDir({ 'b.md': brief, 'other.md': other, 'stray.md': stray }, (dir, axis) => {
    const result = axis(['archive', '--dry-run', 'b.md']);
    assert.equal(result.status, 0, result.stderr);
    const lines = result.stdout.trim().split(/\r?\n/);
    assert.equal(lines.length, 2, result.stdout);
    assert.ok(lines[0].startsWith('axis: would archive ') && lines[0].endsWith(path.join('archive', 'b.md')), result.stdout);
    assert.ok(lines[1].startsWith('axis: would archive ') && lines[1].endsWith(path.join('archive', 'other.md')), result.stdout);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});

test('axis.mjs archive refuses a plan whose brief lists no plans', () => {
  const brief = '# Brief\n\n**Status:** DONE\n';
  const stray = archivePlan('z.md');
  withAxisDir({ 'z.md': brief, 'stray.md': stray }, (dir, axis) => {
    const result = axis(['archive', 'stray.md']);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('does not list'), result.stderr);
    assert.ok(!result.stdout.includes('archived') && !result.stdout.includes('would archive'), result.stdout);
    assert.equal(fs.readFileSync(path.join(dir, 'z.md'), 'utf8'), brief);
    assert.equal(fs.readFileSync(path.join(dir, 'stray.md'), 'utf8'), stray);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
    const dry = axis(['archive', '--dry-run', 'stray.md']);
    assert.equal(dry.status, 2, dry.stderr);
    assert.ok(dry.stderr.includes('does not list'), dry.stderr);
    assert.ok(!dry.stdout.includes('archived') && !dry.stdout.includes('would archive'), dry.stdout);
    assert.equal(fs.readFileSync(path.join(dir, 'z.md'), 'utf8'), brief);
    assert.equal(fs.readFileSync(path.join(dir, 'stray.md'), 'utf8'), stray);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});

test('axis.mjs archive --dry-run refuses an existing destination without moving anything', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const planName = '02-2026-12-19-demo-plan.md';
  const brief = archiveBrief([planName]);
  const plan = archivePlan(briefName);
  const sentinel = '# Existing archived plan\n';
  withAxisDir({ [briefName]: brief, [planName]: plan, [path.join('archive', planName)]: sentinel }, (dir, axis) => {
    const result = axis(['archive', '--dry-run', planName]);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('axis: archive destination exists: '), result.stderr);
    assert.ok(result.stderr.includes(path.join('archive', planName)), result.stderr);
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    assert.equal(fs.readFileSync(path.join(dir, 'archive', planName), 'utf8'), sentinel);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'archive')), [planName]);
  });
});

test('axis.mjs archive --dry-run refuses a brief whose listed plan is missing', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const missingPlan = '02-2026-12-19-missing-plan.md';
  const brief = archiveBrief([missingPlan]);
  withAxisDir({ [briefName]: brief }, (dir, axis) => {
    const result = axis(['archive', '--dry-run', briefName]);
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stderr.includes('axis: file not found: '), result.stderr);
    assert.ok(result.stderr.includes(missingPlan), result.stderr);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});

test('axis.mjs archive --dry-run without a path prints usage', () => {
  withAxisDir({}, (dir, axis) => {
    const result = axis(['archive', '--dry-run']);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('[--dry-run]'), result.stderr);
  });
});

test('axis.mjs archive rejects trailing --dry-run after file without moving', () => {
  const planName = '02-2026-12-19-demo-plan.md';
  const plan = '# Plan\n\n**Status:** DONE\n';
  withAxisDir({ [planName]: plan }, (dir, axis) => {
    const result = axis(['archive', planName, '--dry-run']);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('[--dry-run]'), result.stderr);
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
    const extra = axis(['archive', planName, 'extra']);
    assert.equal(extra.status, 2, extra.stderr);
    assert.ok(extra.stderr.includes('[--dry-run]'), extra.stderr);
  });
});

test('axis.mjs archive --dry-run refuses an already archived file', () => {
  const planName = '02-2026-12-19-demo-plan.md';
  const plan = '# Plan\n\n**Status:** DONE\n';
  withAxisDir({ [path.join('archive', planName)]: plan }, (dir, axis) => {
    const archivedRel = path.join('archive', planName);
    const result = axis(['archive', '--dry-run', archivedRel]);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('axis: already archived: '), result.stderr);
    assert.ok(result.stderr.includes(archivedRel), result.stderr);
    assert.equal(fs.readFileSync(path.join(dir, 'archive', planName), 'utf8'), plan);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'archive')), [planName]);
  });
});

test('axis.mjs archive --dry-run refuses a parent-relative Plan link without creating archive', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const planLink = '../outside-plan.md';
  const brief = archiveBrief([planLink]);
  withAxisDir({ [briefName]: brief }, (dir, axis) => {
    const result = axis(['archive', '--dry-run', briefName]);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.startsWith('axis: link must be a plain filename: ' + planLink), result.stderr);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
  });
});

test('axis.mjs archive --dry-run refuses a missing given file', () => {
  withAxisDir({}, (dir, axis) => {
    const result = axis(['archive', '--dry-run', 'missing.md']);
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stderr.includes('axis: file not found: missing.md'), result.stderr);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});

test('axis.mjs archive --dry-run on a DONE brief reports brief then plan', () => {
  const briefName = '01-2026-12-19-demo-brief.md';
  const planName = '02-2026-12-19-demo-plan.md';
  const brief = archiveBrief([planName]);
  const plan = archivePlan(briefName);
  withAxisDir({ [briefName]: brief, [planName]: plan }, (dir, axis) => {
    const result = axis(['archive', '--dry-run', briefName]);
    assert.equal(result.status, 0, result.stderr);
    const lines = result.stdout.trim().split(/\r?\n/);
    assert.equal(lines.length, 2, result.stdout);
    assert.ok(lines[0].startsWith('axis: would archive ') && lines[0].endsWith(path.join('archive', briefName)), result.stdout);
    assert.ok(lines[1].startsWith('axis: would archive ') && lines[1].endsWith(path.join('archive', planName)), result.stdout);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});

test('axis.mjs archive rolls back moved files when a later rename fails', async () => {
  if (process.platform !== 'win32') return;
  const planName = 'plan.md';
  const briefName = 'b.md';
  const brief = archiveBrief([planName]);
  const plan = archivePlan(briefName);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-mjs-test-'));
  let child;
  try {
    const scriptPath = path.join(dir, 'axis.mjs');
    fs.writeFileSync(scriptPath, fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'axis.mjs'), 'utf8'), 'utf8');
    fs.writeFileSync(path.join(dir, planName), plan, 'utf8');
    fs.writeFileSync(path.join(dir, briefName), brief, 'utf8');
    const lockPath = path.join(dir, 'lock.ps1');
    fs.writeFileSync(lockPath, [
      'param([string]$Target, [string]$Ready)',
      "$s = [System.IO.FileStream]::new($Target, 'Open', 'Read', 'Read')",
      "Set-Content -Path $Ready -Value 'ready'",
      'Start-Sleep -Seconds 60',
      '$s.Close()',
    ].join('\n'), 'utf8');
    const ready = path.join(dir, 'ready.txt');
    child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', lockPath, path.join(dir, briefName), ready], { stdio: 'ignore' });
    for (let i = 0; i < 300 && !fs.existsSync(ready); i++) await new Promise((r) => setTimeout(r, 100));
    assert.ok(fs.existsSync(ready), 'helper did not signal ready in time');
    const result = spawnSync(process.execPath, [scriptPath, 'archive', planName], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stderr.includes('archive failed'), result.stderr);
    assert.ok(result.stderr.includes('rolled back 1 file(s)'), result.stderr);
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'archive')), []);
  } finally {
    if (child) {
      child.kill();
      await new Promise((r) => { if (child.exitCode !== null) r(); else child.once('exit', r); });
    }
    let removed = false;
    for (let i = 0; i < 5 && !removed; i++) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
        removed = !fs.existsSync(dir);
      } catch {}
      if (!removed && i < 4) await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(removed || !fs.existsSync(dir), `temp dir still present: ${dir}`);
  }
});

test('axis.mjs archive rolls back nothing when archive cannot be created', () => {
  const planName = 'plan.md';
  const briefName = 'b.md';
  const brief = archiveBrief([planName]);
  const plan = archivePlan(briefName);
  withAxisDir({ archive: 'not a directory\n', [planName]: plan, [briefName]: brief }, (dir, axis) => {
    const result = axis(['archive', planName]);
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stderr.includes('archive failed'), result.stderr);
    assert.ok(result.stderr.includes('rolled back 0 file(s)'), result.stderr);
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
  });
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

test('axis.mjs --clear-marker resets IN_PROGRESS -> READY and removes adjacent marker only', () => {
  const lf = runAxis(['set-status', 'plan.md', 'READY', '--clear-marker'], {
    'plan.md': '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n**Brief:** b.md\n',
  });
  assert.equal(lf.result.status, 0, lf.result.stderr);
  assert.equal(lf.files['plan.md'], '**Status:** READY\n**Brief:** b.md\n');

  const crlf = runAxis(['set-status', 'plan.md', 'READY', '--clear-marker'], {
    'plan.md': '**Status:** IN_PROGRESS\r\n**Implementation started from:** READY\r\n**Brief:** b.md\r\n',
  });
  assert.equal(crlf.result.status, 0, crlf.result.stderr);
  assert.equal(crlf.files['plan.md'], '**Status:** READY\r\n**Brief:** b.md\r\n');

  const noEof = runAxis(['set-status', 'plan.md', 'READY', '--clear-marker'], {
    'plan.md': '**Status:** IN_PROGRESS\n**Implementation started from:** READY   \t',
  });
  assert.equal(noEof.result.status, 0, noEof.result.stderr);
  assert.equal(noEof.files['plan.md'], '**Status:** READY');

  const markerless = runAxis(['set-status', 'plan.md', 'READY', '--clear-marker'], {
    'plan.md': '**Status:** IN_PROGRESS\n\n**Implementation started from:** READY\n**Brief:** b.md\n',
  });
  assert.equal(markerless.result.status, 0, markerless.result.stderr);
  assert.equal(markerless.files['plan.md'], '**Status:** READY\n\n**Implementation started from:** READY\n**Brief:** b.md\n');

  const dup = runAxis(['set-status', 'plan.md', 'READY', '--clear-marker', '--clear-marker'], {
    'plan.md': '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n',
  });
  assert.equal(dup.result.status, 0, dup.result.stderr);
  assert.equal(dup.files['plan.md'], '**Status:** READY\n');

  const crOnly = runAxis(['set-status', 'plan.md', 'READY', '--clear-marker'], {
    'plan.md': '**Status:** IN_PROGRESS\r**Implementation started from:** READY\r**Brief:** b.md\r',
  });
  assert.equal(crOnly.result.status, 0, crOnly.result.stderr);
  assert.equal(crOnly.files['plan.md'], '**Status:** READY\r**Brief:** b.md\r');

  const lsSep = runAxis(['set-status', 'plan.md', 'READY', '--clear-marker'], {
    'plan.md': '**Status:** IN_PROGRESS\u2028**Implementation started from:** READY\u2028**Brief:** b.md\n',
  });
  assert.equal(lsSep.result.status, 0, lsSep.result.stderr);
  assert.equal(lsSep.files['plan.md'], '**Status:** READY\u2028**Brief:** b.md\n');

  const bogus = runAxis(['set-status', 'plan.md', 'READY', '--clear-marker', '--bogus'], {
    'plan.md': '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n',
  });
  assert.equal(bogus.result.status, 2);
  assert.ok(bogus.result.stderr.includes('usage:'), bogus.result.stderr);
  assert.equal(bogus.files['plan.md'], '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n');

  const both = runAxis(['set-status', 'plan.md', 'READY', '--marker-ready', '--clear-marker'], {
    'plan.md': '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n',
  });
  assert.equal(both.result.status, 2);
  assert.ok(both.result.stderr.includes('usage:'), both.result.stderr);
  assert.equal(both.files['plan.md'], '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n');

  for (const [from, to] of [['READY', 'IN_PROGRESS'], ['IN_PROGRESS', 'IN_PROGRESS'], ['READY', 'READY'], ['IN_PROGRESS', 'READY_FOR_REVIEW']]) {
    const content = `**Status:** ${from}\n`;
    const bad = runAxis(['set-status', 'plan.md', to, '--clear-marker'], { 'plan.md': content });
    assert.equal(bad.result.status, 2, `${from} -> ${to}`);
    assert.ok(bad.result.stderr.includes('requires IN_PROGRESS -> READY'), bad.result.stderr);
    assert.equal(bad.files['plan.md'], content);
  }

  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  assert.ok(code.includes('`Resume this plan (Recommended)`, `Reset to READY (no code written)`, `Stop here`'));
  assert.ok(code.includes('`Stop here (Recommended)`, `Reset to READY (no code written)`'));
  assert.ok(code.includes('set-status <plan path> READY --clear-marker'));
});

test('axis.mjs archive unwraps single matching backtick pair while keeping guards', () => {
  withAxisDir({
    'b.md': '**Status:** DONE\n**Plan:** `p.md`\n',
    'p.md': '**Status:** DONE\n**Brief:** `b.md`\n',
  }, (dir, axis) => {
    const dry = axis(['archive', '--dry-run', 'p.md']);
    assert.equal(dry.status, 0, dry.stderr);
    const res = axis(['archive', 'p.md']);
    assert.equal(res.status, 0, res.stderr);
    assert.ok(fs.existsSync(path.join(dir, 'archive', 'b.md')));
    assert.ok(fs.existsSync(path.join(dir, 'archive', 'p.md')));
  });

  withAxisDir({
    'b.md': '**Status:** DONE\n**Plan:** `p.md`\n',
    'p.md': '**Status:** DONE\n**Brief:** `b.md`\n',
  }, (dir, axis) => {
    const res = axis(['archive', 'b.md']);
    assert.equal(res.status, 0, res.stderr);
    assert.ok(fs.existsSync(path.join(dir, 'archive', 'b.md')));
    assert.ok(fs.existsSync(path.join(dir, 'archive', 'p.md')));
  });

  const doubleBt = runAxis(['archive', 'p.md'], {
    'b.md': '**Status:** DONE\n**Plan:** p.md\n',
    'p.md': '**Status:** DONE\n**Brief:** ``b.md``\n',
  });
  assert.equal(doubleBt.result.status, 1);
  assert.ok(doubleBt.result.stderr.includes('file not found:'), doubleBt.result.stderr);

  const emptyBt = runAxis(['archive', 'p.md'], {
    'b.md': '**Status:** DONE\n**Plan:** p.md\n',
    'p.md': '**Status:** DONE\n**Brief:** ``\n',
  });
  assert.equal(emptyBt.result.status, 1);
  assert.ok(emptyBt.result.stderr.includes('file not found:'), emptyBt.result.stderr);

  const traversal = runAxis(['archive', 'p.md'], {
    'b.md': '**Status:** DONE\n**Plan:** p.md\n**Plan:** `../evil.md`\n',
    'p.md': '**Status:** DONE\n**Brief:** `b.md`\n',
  });
  assert.equal(traversal.result.status, 2);
  assert.ok(traversal.result.stderr.includes('link must be a plain filename: ../evil.md'), traversal.result.stderr);

  const unmatched = runAxis(['archive', 'p.md'], {
    'b.md': '**Status:** DONE\n**Plan:** `p.md\n',
    'p.md': '**Status:** DONE\n**Brief:** b.md\n',
  });
  assert.equal(unmatched.result.status, 2);
  assert.ok(unmatched.result.stderr.includes('does not list plan p.md'), unmatched.result.stderr);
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

test('axis.mjs accepts flexible whitespace and single backticks on Status line', () => {
  const { result: st, files: stFiles } = runAxis(['status', '.'], {
    'a.md': '**Status:**  READY\n',
    'b.md': '**Status:**\tDRAFT\n',
    'c.md': '**Status:** `READY`\n',
  });
  assert.equal(st.status, 0, st.stderr);
  assert.equal(st.stdout.trim(), 'a.md: READY\nb.md: DRAFT\nc.md: READY');
  assert.equal(stFiles['c.md'], '**Status:** `READY`\n');

  for (const line of ['**Status:**  READY\n', '**Status:**\tREADY\n', '**Status:** `READY`\n']) {
    const { result, files } = runAxis(['set-status', 'p.md', 'IN_PROGRESS', '--marker-ready'], { 'p.md': line });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(files['p.md'], '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n');
  }

  const { result: bad } = runAxis(['set-status', 'p.md', 'IN_PROGRESS'], { 'p.md': '**Status:** `READY\n' });
  assert.equal(bad.status, 2);
  assert.ok(bad.stderr.includes('illegal transition `READY -> IN_PROGRESS'));

  const { result: arch } = runAxis(['archive', '--dry-run', 'b.md'], {
    'b.md': '**Status:**  `DONE`\n**Plan:** p.md\n',
    'p.md': '**Status:**\t`DONE`\n**Brief:** b.md\n',
  });
  assert.equal(arch.status, 0, arch.stderr);
  assert.ok(arch.stdout.includes('would archive b.md'));
  assert.ok(arch.stdout.includes('would archive p.md'));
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

test('axis.mjs walks S brief LOCKED -> READY_FOR_REVIEW -> LOCKED -> READY_FOR_REVIEW -> DONE', () => {
  withAxisDir({ 's-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** S\n' }, (dir, axis) => {
    const r1 = axis(['set-status', 's-brief.md', 'READY_FOR_REVIEW']);
    assert.equal(r1.status, 0, r1.stderr);
    assert.ok(fs.readFileSync(path.join(dir, 's-brief.md'), 'utf8').includes('**Status:** READY_FOR_REVIEW'));
    const rLock = axis(['set-status', 's-brief.md', 'LOCKED']);
    assert.equal(rLock.status, 0, rLock.stderr);
    assert.ok(fs.readFileSync(path.join(dir, 's-brief.md'), 'utf8').includes('**Status:** LOCKED'));
    const rAgain = axis(['set-status', 's-brief.md', 'READY_FOR_REVIEW']);
    assert.equal(rAgain.status, 0, rAgain.stderr);
    assert.ok(fs.readFileSync(path.join(dir, 's-brief.md'), 'utf8').includes('**Status:** READY_FOR_REVIEW'));
    const r2 = axis(['set-status', 's-brief.md', 'DONE']);
    assert.equal(r2.status, 0, r2.stderr);
    assert.ok(fs.readFileSync(path.join(dir, 's-brief.md'), 'utf8').includes('**Status:** DONE'));
  });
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

test('guides describe READY inspection path in EN and TR', () => {
  const en = fs.readFileSync(path.join(ROOT, 'axis-howto.en.html'), 'utf8');
  const tr = fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8');
  assert.ok(en.includes('status-changing review the plan must be'), 'EN guide: READY inspection sentence missing');
  assert.ok(tr.includes('Durum değiştiren bir review için plan'), 'TR guide: READY inspection sentence missing');
  assert.ok(en.includes('<code>READY_FOR_REVIEW</code>; to inspect a <code>READY</code> plan'), 'EN guide: READY_FOR_REVIEW requirement or inspection path missing');
  assert.ok(en.includes('select that exact plan path explicitly'), 'EN guide: explicit selection clause missing');
  assert.ok(tr.includes('plan <code>READY_FOR_REVIEW</code> olmalıdır'), 'TR guide: READY_FOR_REVIEW şartı eksik');
  assert.ok(tr.includes('tam yolunu <code>/ax-review</code> ile açıkça seçin'), 'TR guide: açık seçim clause eksik');
  assert.ok(en.includes('Audit + Approved Fixes'), 'EN guide: review badge not renamed');
  assert.ok(!en.includes('Read-Only Audit'), 'EN guide: stale review badge remains');
  assert.ok(tr.includes('Denetim + Onaylı Düzeltmeler'), 'TR guide: review badge not renamed');
  assert.ok(!tr.includes('Salt Denetim'), 'TR guide: stale review badge remains');
});

test('ax-review missing-steps route, ax-init subdirectory root ask, and README bullet pins', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  const init = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'SKILL.md'), 'utf8');
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');

  assert.ok(review.includes('explicit READY_FOR_REVIEW S brief missing ## Implementation Steps -> stop, report exact path and missing section, route to `/ax-grill` (no status change); invalid selection -> stop, report exact path.'), 'ax-review: missing-steps -> /ax-grill branch pin missing');

  assert.ok(init.includes('If no strict-ancestor .axis/context.md match exists, the current folder is inside a Git work tree, and git rev-parse --show-toplevel resolves to a different folder'), 'ax-init: root ask condition pin missing');
  assert.ok(init.includes('repo root (Recommended)'), 'ax-init: repo root option pin missing');
  assert.ok(init.includes('repo root (Recommended) / current folder'), 'ax-init: root ask options pin missing');

  assert.ok(init.includes('inside no Git work tree (git rev-parse --show-toplevel fails there)'), 'ax-init: step 2 unversioned condition pin missing');
  assert.ok(init.includes('A `<axis_root>` inside no Git work tree'), 'ax-init: step 8 unversioned condition pin missing');
  assert.ok(init.includes('only when no ancestor Git work tree contains it'), 'ax-init: multi-repo root option unversioned gate pin missing');
  assert.ok(!init.includes('If the workspace root is not a Git repository, state plainly that AXIS files stay unversioned'), 'ax-init: stale unversioned sentence remains');
  assert.ok(init.includes('If the workspace root is not a Git repository, the first direct child Git repository'), 'ax-init: line ~45 detection condition must stay intact');

  assert.ok(readme.includes('- **Multi-repo aware** — `/ax-init` defaults to the Git top-level (asks repo root vs current folder when invoked from a subdirectory without reusable ancestor AXIS) and detects each immediate child Git repository (`.agents/skills/ax-init/SKILL.md`).'), 'README: multi-repo bullet pin missing');
  assert.ok(readme.includes('starts only from a `Status: READY` plan or an eligible `LOCKED` S brief'), 'README: ax-code LOCKED S brief entry pin missing');
  assert.ok(readme.includes('Implement a READY plan or locked S brief'), 'README: ax-code table LOCKED S brief entry pin missing');

  for (const name of ['ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review']) {
    const skill = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    assert.ok(skill.includes('Question canceled or dismissed -> stop: no location selected, modify no files.'), `${name}: Locate AXIS cancel-stop pin missing`);
  }
  assert.ok(init.includes('Question canceled or dismissed, or Stop here chosen -> stop init, create nothing.'), 'ax-init: location cancel-stop pin missing');
  const tr = fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8');
  assert.ok(tr.includes('<code>(Recommended)</code> (önerilen) işaretli'), 'TR guide: (Recommended) gloss pin missing');
});

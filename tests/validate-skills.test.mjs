import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPECTED_SKILLS = ['ax-code', 'ax-grill', 'ax-init', 'ax-plan', 'ax-resolve', 'ax-review'];
const SKILLS_DIR = path.join(ROOT, '.agents', 'skills');
// Forbidden terms are stored only as [length, SHA-256 of lowercased term] pairs, so this
// public file names no employer, username, or local path. A term is found when some
// lowercased substring of a scanned line has the same length and digest.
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

function forbiddenDigestsInLine(line, digests = FORBIDDEN_DIGESTS) {
  const lower = line.toLowerCase();
  const found = [];
  for (const [length, digest] of digests) {
    for (let start = 0; start + length <= lower.length; start++) {
      const candidate = createHash('sha256').update(lower.slice(start, start + length), 'utf8').digest('hex');
      if (candidate === digest) {
        found.push(digest.slice(0, 8));
        break;
      }
    }
  }
  return found;
}

function skillDirectories() {
  assert.ok(fs.existsSync(SKILLS_DIR), 'skills: missing skill directory');
  return fs.readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

function filesRecursively(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    return entry.isDirectory() ? filesRecursively(entryPath) : [entryPath];
  });
}

function checkIgnoreStatus(relativePath) {
  return spawnSync('git', ['-C', ROOT, 'check-ignore', '-q', '--no-index', '--', relativePath], { encoding: 'utf8' }).status;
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
  }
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
  assert.match(skill, /A new implementation requires `\*\*Status:\*\* READY`/);
  assert.match(skill, /An explicitly selected resume requires `\*\*Status:\*\* IN_PROGRESS` and `\*\*Implementation started from:\*\* READY`/);
  assert.match(skill, /verify `\*\*Status:\*\* READY`, then in the same plan edit set `\*\*Status:\*\* IN_PROGRESS` and add `\*\*Implementation started from:\*\* READY`/);
  assert.match(skill, /Never add the marker to an existing `IN_PROGRESS` plan/);
});

test('no forbidden identifiers', () => {
  const skillFiles = filesRecursively(SKILLS_DIR);
  const filesToScan = [
    ...skillFiles,
    path.join(ROOT, '.gitignore'),
    path.join(ROOT, 'README.md'),
    path.join(ROOT, 'LICENSE'),
    path.join(ROOT, 'axis-howto.en.html'),
    path.join(ROOT, 'axis-howto.tr.html'),
    ...filesRecursively(path.join(ROOT, 'docs', 'adr')),
    path.join(ROOT, 'tests', 'validate-skills.test.mjs'),
  ];
  const hits = [];

  for (const filePath of filesToScan) {
    const content = fs.readFileSync(filePath, 'utf8');
    const relativePath = path.relative(ROOT, filePath).split(path.sep).join('/');
    const lines = content.split(/\r?\n/);

    lines.forEach((line, index) => {
      for (const digestPrefix of forbiddenDigestsInLine(line)) {
        hits.push(`${relativePath}:${index + 1}: forbidden term (sha256 ${digestPrefix})`);
      }
    });
  }

  assert.equal(hits.length, 0, hits.join('\n'));
});

test('forbidden scan detects a planted digest', () => {
  const planted = createHash('sha256').update('zzz', 'utf8').digest('hex');
  assert.deepEqual(forbiddenDigestsInLine('fake zzz line', [[3, planted]]), [planted.slice(0, 8)]);
  assert.deepEqual(forbiddenDigestsInLine('fake zzz line', []), []);
});

test('gitignore re-ignores stray files in opened folders', () => {
  const strayPaths = [
    'assets/notes.txt',
    '.agents/skills/ax-code/draft.md',
    '.agents/skills/ax-grill/extra.md',
    '.agents/skills/ax-init/x.md',
    '.agents/skills/ax-plan/x.md',
    '.agents/skills/ax-resolve/x.md',
    '.agents/skills/ax-review/x.md',
    '.agents/skills/ax-code/nested/foo.md',
  ];
  for (const p of strayPaths) {
    const status = checkIgnoreStatus(p);
    assert.equal(status, 0, `${p}: expected ignored (exit 0), got exit ${status}`);
  }
  const adrPaths = fs.readdirSync(path.join(ROOT, 'docs', 'adr')).filter((n) => n.endsWith('.md')).map((n) => `docs/adr/${n}`); const wantedPaths = ['assets/axis-logo.png', ...adrPaths, ...EXPECTED_SKILLS.map((name) => `.agents/skills/${name}/SKILL.md`)];
  for (const p of wantedPaths) {
    const status = checkIgnoreStatus(p);
    assert.equal(status, 1, `${p}: expected not ignored (exit 1), got exit ${status}`);
  }
});

test('README install line', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.match(readme, /^npx skills add emngny\/axis-skills$/m, 'README must contain npx skills add emngny/axis-skills');
  assert.ok(!readme.includes('<OWNER>'), 'README must not contain <OWNER>');
});

test('LICENSE is MIT', () => {
  const license = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
  assert.equal(license.split(/\r?\n/, 1)[0], 'MIT License');
});

test('README has required sections in order', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const headings = ['# axis-skills', '## Workflow', '## Install', '## Skills', '## What we did well', '## License'];
  let previous = -1;
  for (const heading of headings) {
    const index = readme.split(/\r?\n/).findIndex((line) => line === heading);
    assert.ok(index !== -1, `README: missing section ${heading}`);
    assert.ok(index > previous, `README: section order (${heading})`);
    previous = index;
  }
});

test('README has Mermaid workflow block', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const count = readme.split('```mermaid').length - 1;
  assert.equal(count, 1, 'README: expected exactly one ```mermaid block');
});

test('README has Update section with both commands', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.split(/\r?\n/).includes('## Update'), 'README: missing ## Update section');
  assert.match(readme, /^npx skills update --source emngny\/axis-skills -p$/m, 'README: missing project update command');
  assert.match(readme, /^npx skills update --source emngny\/axis-skills -g$/m, 'README: missing global update command');
});

test('README Update section sits between Install and Skills', () => {
  const lines = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8').split(/\r?\n/);
  const install = lines.indexOf('## Install');
  const update = lines.indexOf('## Update');
  const skills = lines.indexOf('## Skills');
  assert.ok(install !== -1 && update !== -1 && skills !== -1, 'README: missing Install, Update or Skills heading');
  assert.ok(install < update && update < skills, 'README: ## Update must sit between ## Install and ## Skills');
});

test('howto guides mention skills update commands', () => {
  for (const guide of ['axis-howto.en.html', 'axis-howto.tr.html']) {
    const content = fs.readFileSync(path.join(ROOT, guide), 'utf8');
    assert.ok(content.includes('npx skills update --source emngny/axis-skills -p</code>'), `${guide}: missing project update command`);
    assert.ok(content.includes('npx skills update --source emngny/axis-skills -g</code>'), `${guide}: missing global update command`);
  }
});

test('README links full guide and the guide exists', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('axis-howto.en.html'), 'README: missing link to axis-howto.en.html');
  assert.ok(fs.existsSync(path.join(ROOT, 'axis-howto.en.html')), 'axis-howto.en.html: missing');
});

test('disable-model-invocation is set only on ax-init', () => {
  for (const name of EXPECTED_SKILLS) {
    const lines = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8').split(/\r?\n/).slice(0, 10);
    const flagged = lines.includes('disable-model-invocation: true');
    assert.equal(flagged, name === 'ax-init', `${name}: disable-model-invocation mismatch`);
  }
});

test('guides do not claim all skills are flagged', () => {
  const guides = [
    path.join(ROOT, 'axis-howto.en.html'),
    path.join(ROOT, 'axis-howto.tr.html'),
  ];
  const ALL_RE = /\ball\b[^.]{0,40}?\bskills?\b/; const EVERY_RE = /\bevery\b[^.]{0,40}?\bskills?\b/; const TUM_RE = /tüm\s+skill/;
  assert.ok(ALL_RE.test('all six skills update')); assert.ok(EVERY_RE.test('every axis skill')); assert.ok(TUM_RE.test('tüm  skill')); assert.ok(!ALL_RE.test('some skills are flagged'));
  for (const guide of guides) {
    const content = fs.readFileSync(guide, 'utf8').toLowerCase().replace(/’/g, "'");
    const normalized = content.replace(/\s+/g, ' ');
    assert.ok(!ALL_RE.test(normalized), `${path.basename(guide)}: contains an "all ... skills" claim`);
    assert.ok(!EVERY_RE.test(normalized), `${path.basename(guide)}: contains an "every ... skill" claim`);
    assert.ok(!TUM_RE.test(normalized), `${path.basename(guide)}: contains a "tüm skill" claim`);
  }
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
    assert.deepEqual([...panelIds].sort(), [...targets].sort(), `${path.basename(guide)}: tab targets and panel ids differ`);
    const activeButtons = [...content.matchAll(/<button[^>]*\bdata-target="[^"]+"[^>]*>/g)].filter(([tag]) => /\bclass="[^"]*\bactive\b/.test(tag));
    assert.equal(activeButtons.length, 1, `${path.basename(guide)}: expected exactly one active tab`);
    const activePanels = [...content.matchAll(/<[^>]+\bclass="[^"]*\bscenario-panel\b[^"]*"[^>]*>/g)].filter(([tag]) => /\bclass="[^"]*\bactive\b/.test(tag));
    assert.equal(activePanels.length, 1, `${path.basename(guide)}: expected exactly one active panel`);
  }
  const dupSample = '<button data-target="a"></button><button data-target="a"></button><div id="a" class="scenario-panel"></div>'; const dupTargets = [...dupSample.matchAll(/data-target="([^"]+)"/g)].map(([, id]) => id); assert.notDeepEqual([...dupTargets].sort(), ['a'], 'duplicate targets must not collapse');
});

test('lifecycle recovery rules are documented', () => {
  const plan = fs.readFileSync(path.join(SKILLS_DIR, 'ax-plan', 'SKILL.md'), 'utf8');
  const grill = fs.readFileSync(path.join(SKILLS_DIR, 'ax-grill', 'SKILL.md'), 'utf8');
  const init = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'SKILL.md'), 'utf8');
  const code = fs.readFileSync(path.join(SKILLS_DIR, 'ax-code', 'SKILL.md'), 'utf8');
  assert.ok(plan.includes('Exception: if the exact destination exists'));
  assert.ok(plan.includes('Write the plan file before editing the brief'));
  assert.ok(plan.includes('creating a new dated plan does not require an existing plan'));
  assert.ok(plan.includes('ö→o'));
  assert.ok(plan.includes('at plan time as the highest existing'));
  assert.ok(init.includes('Workspace root (outside version control'));
  assert.ok(init.includes('first direct child Git repository in alphabetical path order is `(Recommended)`'));
  assert.ok(init.includes('stay unversioned and cannot be committed or backed up via Git'));
  assert.ok(init.includes('only when `<axis_root>` is inside a Git repository'));
  assert.ok(code.includes('Interrupted plan found: <exact resolved plan path>. Select it explicitly to resume.'));
  assert.ok(code.includes('list every matching exact resolved path'));
  assert.ok(code.includes('map each Atomic Step to existing code'));
  assert.ok(code.includes('refuse `**Status:** READY_FOR_REVIEW`'));
  assert.ok(code.includes('this skill never performs that reset'));
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  const resolve = fs.readFileSync(path.join(SKILLS_DIR, 'ax-resolve', 'SKILL.md'), 'utf8');
  assert.ok(plan.includes('never fall back to listing candidates'));
  assert.ok(resolve.includes('never fall back to listing candidates'));
  assert.ok(code.includes('never fall back to listing candidates'));
  assert.ok(review.includes('never fall back to listing candidates'));
  assert.ok(grill.includes('never downgrade `PLANNED` to `LOCKED`'));
  assert.ok(plan.includes('already names a different plan that exists, stop and ask'));
  assert.ok(grill.includes('a PLANNED brief stays PLANNED even if it has no `**Plan:**` line'));
  assert.ok(grill.includes('include only when resuming a brief that already has one'));
  assert.ok(resolve.includes('repair the brief in place'));
  assert.ok(resolve.includes('keep `**Status:** DRAFT` and report the brief mismatch'));
  assert.ok(review.includes('has only `LOW` findings, and the user chooses `Finish review`'));
  assert.ok(review.includes('in the LOW-only case it sets the plan `**Status:**` to `DONE`'));
  assert.ok(review.includes('only if its prior `**Status:**` is `READY_FOR_REVIEW`'));
  assert.ok(review.includes('PASSED: DONE not set — prior status is not READY_FOR_REVIEW.'));
  assert.ok(review.includes('PASSED: status already DONE.'));
  assert.ok(review.includes('to `DONE` only when the prior status is `READY_FOR_REVIEW`'));
  assert.ok(review.includes('resolve `refs/remotes/origin/HEAD`'));
  assert.ok(review.includes('fall back to `refs/heads/main`'));
  assert.ok(review.includes('only if that also fails, ask the user for the exact default branch ref'))
  assert.ok(review.includes('is treated as absent'));
  assert.ok(review.includes('inspect staged, unstaged, and untracked changes, report findings, and keep the plan status unchanged'));
  assert.ok(code.includes('apply the requested fix, then re-run every verification command from step 3'));
  assert.ok(review.includes('fix the covered findings in this review session'));
  assert.ok(review.includes('re-run this review from step 1 in the same run'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8').includes('unless the brief explicitly waives it'));
});

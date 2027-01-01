import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { spawn, spawnSync } from 'node:child_process';
import { ROOT, SKILLS_DIR, AXIS_BRIEF_TRANSITIONS, AXIS_PLAN_TRANSITIONS, archiveBrief, archivePlan, quotedStatusFixture, runAxis, statusFixture, skillFullText, withAxisDir } from './helpers.mjs';

test('axis.mjs allows every dated plan transition', () => {
  const name = '02-2026-01-01-contract-plan.md';
  for (const [from, targets] of Object.entries(AXIS_PLAN_TRANSITIONS)) {
    for (const to of targets) {
      const fixture = statusFixture(from);
      const { result, files } = runAxis(['set-status', name, to], { [name]: fixture });
      assert.equal(result.status, 0, `${from} -> ${to}: exit ${result.status}: ${result.stderr}`);
      assert.equal(result.stdout, `axis: ${name} -> ${to}\n`, `${from} -> ${to}: stdout`);
      assert.ok(files[name].includes(`**Status:** ${to}`), `${from} -> ${to}: status line not updated`);
    }
  }
});
test('axis.mjs allows every dated brief transition', () => {
  const name = '01-2026-01-01-contract-brief.md';
  for (const [from, targets] of Object.entries(AXIS_BRIEF_TRANSITIONS)) {
    for (const to of targets) {
      const fixture = statusFixture(from);
      const { result, files } = runAxis(['set-status', name, to], { [name]: fixture });
      assert.equal(result.status, 0, `${from} -> ${to}: exit ${result.status}: ${result.stderr}`);
      assert.equal(result.stdout, `axis: ${name} -> ${to}\n`, `${from} -> ${to}: stdout`);
      assert.ok(files[name].includes(`**Status:** ${to}`), `${from} -> ${to}: status line not updated`);
    }
  }
});
test('axis.mjs rejects type-illegal transitions on dated briefs and plans', () => {
  const plan = '02-2026-01-01-illegal-plan.md';
  const brief = '01-2026-01-01-illegal-brief.md';
  const cases = [
    [plan, 'READY_FOR_REVIEW', 'LOCKED', 'IN_PROGRESS, DONE'],
    [plan, 'LOCKED', 'DONE', 'none'],
    [brief, 'LOCKED', 'DONE', 'PLANNED, READY_FOR_REVIEW, IN_PROGRESS'],
    [brief, 'PLANNED', 'DONE', 'none'],
    [brief, 'PLANNED', 'IN_PROGRESS', 'none'],
    [brief, 'PLANNED', 'LOCKED', 'none'],
    [brief, 'DONE', 'LOCKED', 'none'],
    [brief, 'READY_FOR_REVIEW', 'PLANNED', 'LOCKED, DONE, IN_PROGRESS'],
    [brief, 'IN_PROGRESS', 'PLANNED', 'LOCKED, READY_FOR_REVIEW'],
    [brief, 'IN_PROGRESS', 'DONE', 'LOCKED, READY_FOR_REVIEW'],
    [brief, 'DRAFT', 'READY', 'none'],
  ];
  for (const [name, from, to, legal] of cases) {
    const fixture = name.includes('-brief.md')
      ? `# Brief\n**Status:** ${from}\n**Size:** S\n## Implementation Steps\n- x\n`
      : statusFixture(from);
    const { result, files } = runAxis(['set-status', name, to], { [name]: fixture });
    assert.equal(result.status, 2, `${name} ${from} -> ${to}: ${result.stderr}`);
    assert.ok(result.stderr.includes('illegal transition'), result.stderr);
    assert.ok(result.stderr.includes(`legal targets: ${legal}`), result.stderr);
    assert.equal(files[name], fixture);
  }
  const plannedFixture = '# Brief\n**Status:** PLANNED\n';
  const noop = runAxis(['set-status', brief, 'PLANNED'], { [brief]: plannedFixture });
  assert.equal(noop.result.status, 0, noop.result.stderr);
  assert.equal(noop.files[brief], plannedFixture);
});
test('axis.mjs allows brief IN_PROGRESS legal edges', () => {
  const name = '01-2026-01-01-in-progress-brief.md';
  for (const [from, to] of [['LOCKED', 'IN_PROGRESS'], ['IN_PROGRESS', 'READY_FOR_REVIEW'], ['IN_PROGRESS', 'LOCKED']]) {
    const fixture = `# Brief\n**Status:** ${from}\n**Size:** S\n## Implementation Steps\n- x\n`;
    const { result, files } = runAxis(['set-status', name, to], { [name]: fixture });
    assert.equal(result.status, 0, `${from} -> ${to}: ${result.stderr}`);
    assert.equal(result.stdout, `axis: ${name} -> ${to}\n`);
    assert.ok(files[name].includes(`**Status:** ${to}`));
  }
});
test('axis.mjs rejects non-dated filenames in set-status', () => {
  const fixture = statusFixture('DRAFT');
  const { result, files } = runAxis(['set-status', 'plan.md', 'READY'], { 'plan.md': fixture });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.includes('requires a dated brief or plan filename'), result.stderr);
  assert.equal(files['plan.md'], fixture);
});
test('axis.mjs loose dated artifacts stay discoverable without renaming', () => {
  const brief = '01-2026-12-29-loose-brief.md';
  const plan = '02-2026-12-29-loose-freshplan.md';
  const files = {
    [brief]: `# Brief\n**Status:** PLANNED\n**Plan:** ${plan}\n`,
    [plan]: `# Plan\n**Status:** READY\n**Brief:** ${brief}\n`,
    '01-notes.md': '# Brief\n**Status:** LOCKED\n**Size:** S\n## Implementation Steps\n- x\n',
    '02-notes.md': '# Plan\n**Status:** DRAFT\n',
    '02-2026-12-29-.md': '# Plan\n**Status:** DRAFT\n',
  };
  withAxisDir(files, (dir, axis) => {
    const disc = JSON.parse(axis(['discover', '--json', dir]).stdout);
    assert.deepEqual(disc.map((r) => r.name), [brief, plan], 'loose brief+plan discover');
    assert.equal(disc.find((r) => r.name === plan).kind, 'READY_PLAN');
    assert.ok(!disc.some((r) => r.name.includes('notes') || r.name.endsWith('29-.md')), 'undated rejected');
    const sel = JSON.parse(axis(['select', '--json', 'code', dir, plan]).stdout);
    assert.equal(sel.action, 'proceed');
    assert.equal(sel.explicit.name, plan);
    const nx = JSON.parse(axis(['next', '--json', dir]).stdout);
    assert.equal(nx.name, plan);
    assert.equal(nx.kind, 'READY_PLAN');
    const st = axis(['set-status', plan, 'DRAFT']);
    assert.equal(st.status, 0, st.stderr);
    assert.ok(fs.readFileSync(path.join(dir, plan), 'utf8').includes('**Status:** DRAFT'));
  });
  const doneBrief = '01-2026-12-29-loose-brief.md';
  const donePlan = '02-2026-12-29-loose-freshplan.md';
  withAxisDir({
    [doneBrief]: `# Brief\n**Status:** DONE\n**Plan:** ${donePlan}\n`,
    [donePlan]: `# Plan\n**Status:** DONE\n**Brief:** ${doneBrief}\n`,
  }, (dir, axis) => {
    const r = axis(['archive', donePlan]);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(fs.existsSync(path.join(dir, 'archive', donePlan)), 'loose plan archived');
    assert.ok(fs.existsSync(path.join(dir, 'archive', doneBrief)), 'loose brief archived');
    assert.ok(!fs.existsSync(path.join(dir, donePlan)), 'loose plan moved not renamed');
  });
});
test('axis.mjs complete rejects dated plan without Brief link', () => {
  const briefName = '01-2026-01-01-demo-brief.md';
  const planName = '02-2026-01-01-demo-plan.md';
  const brief = `# Brief\n**Status:** PLANNED\n**Plan:** ${planName}\n`;
  const plan = '# Plan\n**Status:** READY_FOR_REVIEW\n';
  withAxisDir({ [briefName]: brief, [planName]: plan }, (dir, axis) => {
    const res = axis(['complete', planName]);
    assert.equal(res.status, 2, res.stderr);
    assert.ok(res.stderr.includes('complete requires a Brief link for plan files'), res.stderr);
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});
test('axis.mjs complete rejects non-dated branch-C filename', () => {
  const content = '# Doc\n**Status:** READY_FOR_REVIEW\n';
  withAxisDir({ 'doc.md': content }, (dir, axis) => {
    const res = axis(['complete', 'doc.md']);
    assert.equal(res.status, 2, res.stderr);
    assert.ok(res.stderr.includes('complete S-brief branch requires a dated brief filename'), res.stderr);
    assert.equal(fs.readFileSync(path.join(dir, 'doc.md'), 'utf8'), content);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});
test('axis.mjs preserves legal dated brief and plan walks', () => {
  const brief = '01-2026-01-01-legal-brief.md';
  withAxisDir({ [brief]: '# Brief\n**Status:** LOCKED\n**Size:** S\n## Implementation Steps\n- x\n' }, (dir, axis) => {
    assert.equal(axis(['set-status', brief, 'READY_FOR_REVIEW']).status, 0);
    assert.equal(axis(['set-status', brief, 'DONE']).status, 0);
  });
  const plan = '02-2026-01-01-legal-plan.md';
  withAxisDir({ [plan]: statusFixture('DRAFT') }, (dir, axis) => {
    assert.equal(axis(['set-status', plan, 'READY']).status, 0);
    assert.equal(axis(['set-status', plan, 'IN_PROGRESS', '--marker-ready']).status, 0);
    assert.ok(fs.readFileSync(path.join(dir, plan), 'utf8').includes('**Implementation started from:** READY'));
    assert.equal(axis(['set-status', plan, 'READY_FOR_REVIEW']).status, 0);
  });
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
    const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', to], { '02-2026-01-01-target-plan.md': fixture });
    assert.equal(result.status, 2, `${from} -> ${to}: exit ${result.status}: ${result.stderr}`);
    assert.ok(
      result.stderr.startsWith(`axis: illegal transition ${from} -> ${to} for `),
      `${from} -> ${to}: stderr ${JSON.stringify(result.stderr)}`,
    );
    assert.ok(result.stderr.includes('; legal targets: '), `${from} -> ${to}: missing legal targets`);
    assert.equal(files['02-2026-01-01-target-plan.md'], fixture, `${from} -> ${to}: fixture changed`);
  }
});
test('axis.mjs illegal transition names legal targets', () => {
  const { result } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'DONE'], { '02-2026-01-01-target-plan.md': statusFixture('DRAFT') });
  assert.equal(result.status, 2);
  assert.ok(result.stderr.includes('legal targets: READY'), `stderr: ${result.stderr}`);
});
test('axis.mjs rejects direct IN_PROGRESS -> DONE', () => {
  const fixture = statusFixture('IN_PROGRESS');
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'DONE'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.includes('legal targets: READY, READY_FOR_REVIEW, DRAFT'), `stderr: ${result.stderr}`);
  assert.equal(files['02-2026-01-01-target-plan.md'], fixture);
});
test('axis.mjs treats DONE as terminal', () => {
  const fixture = statusFixture('DONE');
  const rejected = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(rejected.result.status, 2, rejected.result.stderr);
  assert.ok(rejected.result.stderr.includes('axis: illegal transition DONE -> IN_PROGRESS for '), `stderr: ${rejected.result.stderr}`);
  assert.ok(rejected.result.stderr.includes('legal targets: none'), `stderr: ${rejected.result.stderr}`);
  assert.equal(rejected.files['02-2026-01-01-target-plan.md'], fixture);
  const noop = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'DONE'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(noop.result.status, 0, noop.result.stderr);
  assert.equal(noop.files['02-2026-01-01-target-plan.md'], fixture);
});
test('axis.mjs unknown current status lists no legal targets', () => {
  const fixture = statusFixture('BOGUS');
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'READY'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 2);
  assert.ok(result.stderr.includes('axis: illegal transition BOGUS -> READY for '), `stderr: ${result.stderr}`);
  assert.ok(result.stderr.includes('legal targets: none'), `stderr: ${result.stderr}`);
  assert.equal(files['02-2026-01-01-target-plan.md'], fixture);
});
test('axis.mjs same-status set is a no-op', () => {
  const fixture = statusFixture('READY');
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'READY'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(files['02-2026-01-01-target-plan.md'], fixture);
});
test('axis.mjs inserts marker-ready exactly once', () => {
  const marker = '**Implementation started from:** READY';
  const first = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': statusFixture('READY') });
  assert.equal(first.result.status, 0, first.result.stderr);
  assert.equal(first.files['02-2026-01-01-target-plan.md'].split(marker).length - 1, 1);
  const second = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': first.files['02-2026-01-01-target-plan.md'] });
  assert.equal(second.result.status, 2, second.result.stderr);
  assert.ok(second.result.stderr.startsWith('axis: --marker-ready requires READY -> IN_PROGRESS'), `stderr: ${second.result.stderr}`);
  assert.equal(second.files['02-2026-01-01-target-plan.md'].split(marker).length - 1, 1);
});
test('axis.mjs inserts marker-ready on a CRLF plan file', () => {
  const marker = '**Implementation started from:** READY';
  const crlfFixture = '# Fixture\r\n\r\n**Status:** READY\r\n';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': crlfFixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['02-2026-01-01-target-plan.md'].includes('**Status:** IN_PROGRESS\r\n**Implementation started from:** READY\r\n'), JSON.stringify(files['02-2026-01-01-target-plan.md']));
  assert.ok(!/(?<!\r)\n/.test(files['02-2026-01-01-target-plan.md']), `bare LF found in CRLF output: ${JSON.stringify(files['02-2026-01-01-target-plan.md'])}`);
  assert.equal(files['02-2026-01-01-target-plan.md'].split(marker).length - 1, 1);
  const second = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': files['02-2026-01-01-target-plan.md'] });
  assert.equal(second.result.status, 2, second.result.stderr);
  assert.ok(second.result.stderr.startsWith('axis: --marker-ready requires READY -> IN_PROGRESS'), `stderr: ${second.result.stderr}`);
  assert.equal(second.files['02-2026-01-01-target-plan.md'].split(marker).length - 1, 1);
});
test('axis.mjs marker-ready preserves LF trailing text and inserts marker once', () => {
  const marker = '**Implementation started from:** READY';
  const fixture = '# P\n\n**Status:** READY \n';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['02-2026-01-01-target-plan.md'].includes('**Status:** IN_PROGRESS \n'), JSON.stringify(files['02-2026-01-01-target-plan.md']));
  assert.equal(files['02-2026-01-01-target-plan.md'].split(marker).length - 1, 1);
});
test('axis.mjs marker-ready preserves CRLF trailing text without bare LF', () => {
  const marker = '**Implementation started from:** READY';
  const crlfFixture = '# Fixture\r\n\r\n**Status:** READY (approved)\r\n';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': crlfFixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['02-2026-01-01-target-plan.md'].includes('**Status:** IN_PROGRESS (approved)\r\n**Implementation started from:** READY\r\n'), JSON.stringify(files['02-2026-01-01-target-plan.md']));
  assert.ok(!/(?<!\r)\n/.test(files['02-2026-01-01-target-plan.md']), `bare LF found in CRLF output: ${JSON.stringify(files['02-2026-01-01-target-plan.md'])}`);
  assert.equal(files['02-2026-01-01-target-plan.md'].split(marker).length - 1, 1);
});
test('axis.mjs marker-ready inserts standalone marker when body quotes marker phrase', () => {
  const fixture = '# P\n\nBody quotes **Implementation started from:** READY mid-sentence.\n\n**Status:** READY \n';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['02-2026-01-01-target-plan.md'].includes('**Status:** IN_PROGRESS \n**Implementation started from:** READY\n'), JSON.stringify(files['02-2026-01-01-target-plan.md']));
  assert.equal(files['02-2026-01-01-target-plan.md'].match(/^\*\*Implementation started from:\*\* READY$/gm).length, 1);
});
test('axis.mjs marker-ready accepts pre-existing marker line with trailing space and does not duplicate', () => {
  const marker = '**Implementation started from:** READY';
  const fixture = '# P\n\n**Status:** READY\n**Implementation started from:** READY \n';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['02-2026-01-01-target-plan.md'].includes('**Status:** IN_PROGRESS\n'), JSON.stringify(files['02-2026-01-01-target-plan.md']));
  assert.equal(files['02-2026-01-01-target-plan.md'].split(marker).length - 1, 1);
});
test('axis.mjs marker-ready inserts CRLF separator when CRLF status line is last line without terminator', () => {
  const fixture = '# Fixture\r\n\r\n**Status:** READY';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['02-2026-01-01-target-plan.md'].includes('**Status:** IN_PROGRESS\r\n**Implementation started from:** READY'), JSON.stringify(files['02-2026-01-01-target-plan.md']));
  assert.ok(!/(?<!\r)\n/.test(files['02-2026-01-01-target-plan.md']), `bare LF found in CRLF output: ${JSON.stringify(files['02-2026-01-01-target-plan.md'])}`);
});
test('axis.mjs marker-ready ignores standalone marker line before Status line', () => {
  const fixture = '# P\n\n**Implementation started from:** READY\n\n**Status:** READY \n';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['02-2026-01-01-target-plan.md'].includes('**Status:** IN_PROGRESS \n**Implementation started from:** READY\n'), JSON.stringify(files['02-2026-01-01-target-plan.md']));
  assert.equal(files['02-2026-01-01-target-plan.md'].match(/^\*\*Status:\*\* IN_PROGRESS[^\n]*\n\*\*Implementation started from:\*\* READY$/gm).length, 1);
});
test('axis.mjs marker-ready inserts adjacent marker when only blank-separated marker exists', () => {
  const fixture = '# P\n\n**Status:** READY\n\n**Implementation started from:** READY\n';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  const lines = files['02-2026-01-01-target-plan.md'].split('\n');
  const statusIndex = lines.findIndex((l) => l.startsWith('**Status:**'));
  assert.equal(lines[statusIndex + 1], '**Implementation started from:** READY', JSON.stringify(files['02-2026-01-01-target-plan.md']));
  assert.equal(lines[statusIndex + 2], '');
  assert.equal(lines[statusIndex + 3], '**Implementation started from:** READY');
});
test('axis.mjs marker-ready accepts adjacent marker with trailing tab and does not duplicate', () => {
  const fixture = '# P\n\n**Status:** READY\n**Implementation started from:** READY\t\n';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(files['02-2026-01-01-target-plan.md'].split('**Implementation started from:**').length - 1, 1);
});
test('axis.mjs marker-ready inserts exact marker before adjacent annotated marker', () => {
  const fixture = '# P\n\n**Status:** READY\n**Implementation started from:** READY (manual)\n';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  const lines = files['02-2026-01-01-target-plan.md'].split('\n');
  const statusIndex = lines.findIndex((l) => l.startsWith('**Status:**'));
  assert.equal(lines[statusIndex + 1], '**Implementation started from:** READY', JSON.stringify(files['02-2026-01-01-target-plan.md']));
  assert.equal(files['02-2026-01-01-target-plan.md'].match(/^\*\*Implementation started from:\*\* READY$/gm).length, 1);
  assert.ok(files['02-2026-01-01-target-plan.md'].includes('**Implementation started from:** READY (manual)'), JSON.stringify(files['02-2026-01-01-target-plan.md']));
});
test('axis.mjs marker-ready accepts adjacent CR-only marker and does not duplicate', () => {
  const fixture = '# P\r\r**Status:** READY\r**Implementation started from:** READY\r';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(files['02-2026-01-01-target-plan.md'].split('**Implementation started from:**').length - 1, 1);
});
test('axis.mjs marker-ready inserts CR-only separator without introducing LF', () => {
  const fixture = '# P\r**Status:** READY\r## Notes\r';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  const expected = '# P\r**Status:** IN_PROGRESS\r**Implementation started from:** READY\r## Notes\r';
  assert.equal(files['02-2026-01-01-target-plan.md'], expected);
  assert.ok(!files['02-2026-01-01-target-plan.md'].split('## Notes')[0].includes('\n'));
});
test('axis.mjs marker-ready inserts CR separator in CR-only preamble when Status is followed by another line', () => {
  const fixture = '# P\r**Status:** READY\r**Brief:** 01-2026-01-01-x-brief.md\r## Notes\r';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  const expected = '# P\r**Status:** IN_PROGRESS\r**Implementation started from:** READY\r**Brief:** 01-2026-01-01-x-brief.md\r## Notes\r';
  assert.equal(files['02-2026-01-01-target-plan.md'], expected);
  assert.ok(!files['02-2026-01-01-target-plan.md'].split('## Notes')[0].includes('\n'));
});
test('axis.mjs rejects unknown --marker_ready flag with usage and leaves file unchanged', () => {
  const fixture = '# P\n\n**Status:** READY\n';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker_ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.includes('axis: usage:'), `stderr: ${result.stderr}`);
  assert.equal(files['02-2026-01-01-target-plan.md'], fixture);
});
test('axis.mjs rejects unknown flag beside --marker-ready with usage and leaves file unchanged', () => {
  const fixture = '# P\n\n**Status:** READY\n';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready', '--bogus'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.includes('axis: usage:'), `stderr: ${result.stderr}`);
  assert.equal(files['02-2026-01-01-target-plan.md'], fixture);
});
test('axis.mjs accepts duplicate --marker-ready flag with exactly one adjacent marker', () => {
  const marker = '**Implementation started from:** READY';
  const fixture = '# P\n\n**Status:** READY\n';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready', '--marker-ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(files['02-2026-01-01-target-plan.md'].includes('**Status:** IN_PROGRESS\n**Implementation started from:** READY\n'), JSON.stringify(files['02-2026-01-01-target-plan.md']));
  assert.equal(files['02-2026-01-01-target-plan.md'].split(marker).length - 1, 1);
});
test('axis.mjs rejects unknown flag before invalid status with usage', () => {
  const fixture = '# P\n\n**Status:** READY\n';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'BOGUS', '--bogus'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.includes('axis: usage:'), `stderr: ${result.stderr}`);
  assert.ok(!result.stderr.includes('axis: invalid status'), `stderr: ${result.stderr}`);
  assert.equal(files['02-2026-01-01-target-plan.md'], fixture);
});
test('axis.mjs rejects --marker-ready on READY -> READY', () => {
  const fixture = statusFixture('READY');
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'READY', '--marker-ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.startsWith('axis: --marker-ready requires READY -> IN_PROGRESS'), `stderr: ${result.stderr}`);
  assert.equal(files['02-2026-01-01-target-plan.md'], fixture);
  assert.ok(!files['02-2026-01-01-target-plan.md'].includes('Implementation started from'));
});
test('axis.mjs rejects --marker-ready on IN_PROGRESS -> READY_FOR_REVIEW', () => {
  const fixture = statusFixture('IN_PROGRESS');
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'READY_FOR_REVIEW', '--marker-ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.startsWith('axis: --marker-ready requires READY -> IN_PROGRESS'), `stderr: ${result.stderr}`);
  assert.ok(!files['02-2026-01-01-target-plan.md'].includes('Implementation started from'));
  assert.ok(files['02-2026-01-01-target-plan.md'].includes('**Status:** IN_PROGRESS'), files['02-2026-01-01-target-plan.md']);
});
test('axis.mjs rejects --marker-ready on markerless IN_PROGRESS same-status', () => {
  const fixture = statusFixture('IN_PROGRESS');
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': fixture });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.startsWith('axis: --marker-ready requires READY -> IN_PROGRESS'), `stderr: ${result.stderr}`);
  assert.equal(files['02-2026-01-01-target-plan.md'], fixture);
});
test('axis.mjs rejects invalid target status', () => {
  const { result } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'BOGUS'], { '02-2026-01-01-target-plan.md': statusFixture('READY') });
  assert.equal(result.status, 2);
  assert.ok(result.stderr.includes('axis: invalid status: BOGUS'), `stderr: ${result.stderr}`);
});
test('axis.mjs rejects missing file', () => {
  const { result } = runAxis(['set-status', '02-2026-01-01-missing-plan.md', 'DONE']);
  assert.equal(result.status, 1);
  assert.ok(result.stderr.includes('axis: file not found: 02-2026-01-01-missing-plan.md'), result.stderr);
});
test('axis.mjs rejects set-status on Status-less file', () => {
  const { result } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'DONE'], { '02-2026-01-01-target-plan.md': '# P\n\nNo status here.\n' });
  assert.equal(result.status, 1, result.stderr);
  assert.ok(result.stderr.includes('axis: no Status line:'), `stderr: ${result.stderr}`);
});
test('axis.mjs status reports preamble Status over quoted body Status', () => {
  const { text } = quotedStatusFixture();
  const planName = '02-2026-12-23-fixture-plan.md';
  const { result } = runAxis(['status', '.'], { [planName]: text });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, `${planName}: READY [8 words, ~10 tok]\n`);
});
test('axis.mjs set-status changes only preamble Status and preserves quoted body', () => {
  const { body, text } = quotedStatusFixture('\r\n');
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-target-plan.md': text });
  assert.equal(result.status, 0, result.stderr);
  const expected = '# Fixture\n\n**Status:** IN_PROGRESS\n**Implementation started from:** READY\n\n' + body;
  assert.equal(files['02-2026-01-01-target-plan.md'], expected);
  assert.equal(files['02-2026-01-01-target-plan.md'].slice(files['02-2026-01-01-target-plan.md'].indexOf('## Notes')), body);
});
test('axis.mjs illegal transition ignores quoted body Status', () => {
  const { text } = quotedStatusFixture();
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'DONE'], { '02-2026-01-01-target-plan.md': text });
  assert.equal(result.status, 2);
  assert.ok(result.stderr.startsWith('axis: illegal transition READY -> DONE for '), result.stderr);
  assert.equal(files['02-2026-01-01-target-plan.md'], text);
});
test('axis.mjs status prints fixtures sorted by name', () => {
  const { result } = runAxis(['status', '.'], {
    '02-2026-12-23-b-plan.md': statusFixture('DONE'),
    '02-2026-12-23-a-plan.md': statusFixture('READY'),
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '02-2026-12-23-a-plan.md: READY [4 words, ~5 tok]\n02-2026-12-23-b-plan.md: DONE [4 words, ~5 tok]\n');
});
test('axis.mjs status skips files without Status line', () => {
  const { result } = runAxis(['status', '.'], {
    '02-2026-12-23-a-plan.md': statusFixture('DONE'),
    '02-2026-12-23-b-plan.md': '# B\n\nNo status here.\n',
    '02-2026-12-23-c-plan.md': statusFixture('READY'),
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '02-2026-12-23-a-plan.md: DONE [4 words, ~5 tok]\n02-2026-12-23-c-plan.md: READY [4 words, ~5 tok]\n');
});
test('axis.mjs status reports token-budget usage', () => {
  const briefName = '01-2026-12-23-a-brief.md';
  const planName = '02-2026-12-23-a-plan.md';
  const atBrief = runAxis(['status', '.'], { [briefName]: statusFixture('READY') + ' w'.repeat(696) });
  assert.equal(atBrief.result.status, 0, atBrief.result.stderr);
  assert.equal(atBrief.result.stdout, `${briefName}: READY [700 words, ~910 tok]\n`);
  const overBrief = runAxis(['status', '.'], { [briefName]: statusFixture('READY') + ' w'.repeat(697) });
  assert.equal(overBrief.result.status, 0, overBrief.result.stderr);
  assert.equal(overBrief.result.stdout, `${briefName}: READY [701 words, ~911 tok], over brief target\n`);
  const atPlan = runAxis(['status', '.'], { [planName]: statusFixture('READY') + ' w'.repeat(1796) });
  assert.equal(atPlan.result.status, 0, atPlan.result.stderr);
  assert.equal(atPlan.result.stdout, `${planName}: READY [1800 words, ~2340 tok]\n`);
  const overPlan = runAxis(['status', '.'], { [planName]: statusFixture('READY') + ' w'.repeat(1797) });
  assert.equal(overPlan.result.status, 0, overPlan.result.stderr);
  assert.equal(overPlan.result.stdout, `${planName}: READY [1801 words, ~2341 tok], over plan target\n`);
  const archived = runAxis(['status', '.'], {
    [briefName]: statusFixture('READY'),
    'archive/01-2026-12-23-arch-brief.md': statusFixture('DONE') + ' w'.repeat(900),
  });
  assert.equal(archived.result.status, 0, archived.result.stderr);
  assert.equal(archived.result.stdout, `${briefName}: READY [4 words, ~5 tok]\n`);
  assert.ok(!archived.result.stdout.includes('arch-brief'), archived.result.stdout);
});
test('axis.mjs status skips directory named like a markdown file', () => {
  const a = '02-2026-12-23-a-plan.md';
  const dirName = '02-2026-12-23-notes-plan.md';
  const broken = '02-2026-12-23-broken-plan.md';
  const dirlink = '02-2026-12-23-dirlink-plan.md';
  const link = '02-2026-12-23-link-plan.md';
  withAxisDir({ [a]: statusFixture('DONE') }, (dir, axis) => {
    fs.mkdirSync(path.join(dir, dirName));
    const result = axis(['status', '.']);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes(`${a}: DONE`), result.stdout);
    assert.ok(!result.stdout.includes(dirName), result.stdout);
    assert.equal(result.stderr, '');
    const checkSkipped = (name) => {
      const run = axis(['status', '.']);
      assert.equal(run.status, 0, run.stderr);
      assert.ok(run.stdout.includes(`${a}: DONE`), run.stdout);
      assert.ok(!run.stdout.includes(name), run.stdout);
      assert.equal(run.stderr, '');
    };
    try {
      fs.symlinkSync(path.join(dir, 'missing-target.md'), path.join(dir, broken), 'file');
    } catch { /* symlink creation unsupported on this host */ }
    if (fs.lstatSync(path.join(dir, broken), { throwIfNoEntry: false })) checkSkipped(broken);
    try {
      fs.symlinkSync(path.join(dir, dirName), path.join(dir, dirlink), 'junction');
    } catch { /* symlink creation unsupported on this host */ }
    if (fs.lstatSync(path.join(dir, dirlink), { throwIfNoEntry: false })) checkSkipped(dirlink);
    try {
      fs.symlinkSync(path.join(dir, a), path.join(dir, link), 'file');
    } catch { /* symlink creation unsupported on this host */ }
    if (fs.lstatSync(path.join(dir, link), { throwIfNoEntry: false })) {
      const run = axis(['status', '.']);
      assert.equal(run.status, 0, run.stderr);
      assert.ok(run.stdout.includes(`${link}: DONE`), run.stdout);
      assert.equal(run.stderr, '');
    }
  });
});
test('axis.mjs lifecycle walks brief and plan to DONE', () => {
  const briefName = '01-2026-12-23-demo-brief.md';
  const planName = '02-2026-12-23-demo-plan.md';
  let files = {
    [briefName]: `# Brief
**Status:** LOCKED
**Plan:** ${planName}
`,
    [planName]: `# Plan
**Status:** DRAFT
**Brief:** ${briefName}
`,
  };
  const step = (args) => {
    const run = runAxis(args, files);
    assert.equal(run.result.status, 0, `${args.join(' ')}: ${run.result.stderr}`);
    files = run.files;
    return run;
  };
  step(['set-status', briefName, 'PLANNED']);
  step(['set-status', planName, 'READY']);
  let run = step(['status', '.']);
  assert.ok(run.result.stdout.includes(`${briefName}: PLANNED`), run.result.stdout);
  assert.ok(run.result.stdout.includes(`${planName}: READY`), run.result.stdout);
  step(['set-status', planName, 'IN_PROGRESS', '--marker-ready']);
  assert.equal(files[planName].split('**Implementation started from:** READY').length - 1, 1);
  step(['set-status', planName, 'READY_FOR_REVIEW']);
  run = step(['status', '.']);
  assert.ok(run.result.stdout.includes(`${briefName}: PLANNED`), run.result.stdout);
  assert.ok(run.result.stdout.includes(`${planName}: READY_FOR_REVIEW`), run.result.stdout);
  withAxisDir(files, (dir, axis) => {
    const res = axis(['complete', planName]);
    assert.equal(res.status, 0, res.stderr);
    const archivedPlan = fs.readFileSync(path.join(dir, 'archive', planName), 'utf8');
    const archivedBrief = fs.readFileSync(path.join(dir, 'archive', briefName), 'utf8');
    assert.ok(archivedBrief.includes('**Status:** DONE'));
    assert.ok(archivedPlan.includes('**Status:** DONE'));
    assert.equal(archivedPlan.split('**Implementation started from:** READY').length - 1, 1);
  });
});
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
    assert.ok(result.stderr.includes('archived artifacts are terminal; choose a distinct dated topic'), result.stderr);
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
      `STALE_READY_PLAN: ${planStaleNonPlain} (linked brief link invalid (brief not PLANNED or plan unlisted, not plain filename, unreadable, or outside work dir))`,
      `STALE_READY_PLAN: ${planStale} (linked brief missing)`,
      `STALE_READY_PLAN: ${planStaleStatus} (linked brief link invalid (brief not PLANNED or plan unlisted, not plain filename, unreadable, or outside work dir))`,
      `STALE_READY_PLAN: ${planStaleUnlisted} (linked brief link invalid (brief not PLANNED or plan unlisted, not plain filename, unreadable, or outside work dir))`,
      `IN_PROGRESS_PLAN: ${planMarkedInProg}`,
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
test('axis.mjs discover --json emits decision records', () => {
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
  const mainBrief = '01-2026-01-01-main-brief.md';
  const plainBrief = '01-2026-01-02-plain-brief.md';
  const bReady = '02-2026-01-01-b-ready-plan.md';
  const hDraft = '02-2026-01-01-h-draft-plan.md';
  const cBlocked = '02-2026-01-01-c-blocked-plan.md';
  const dStale = '02-2026-01-01-d-stale-plan.md';
  const rec = (name, kind, eligible, reason, next) => ({ name, kind, eligible, reason, next });
  const expected = [
    rec(mainBrief, 'PLANNED_BRIEF', true, 'PLANNED brief; explicitly selectable to gain sub-plans', `/ax-plan ${mainBrief}`),
    rec(plainBrief, 'LOCKED_BRIEF', true, 'LOCKED brief without Plan lines', `/ax-plan ${plainBrief}`),
    rec(briefPlanned, 'PLANNED_BRIEF', true, 'PLANNED brief; explicitly selectable to gain sub-plans', `/ax-plan ${briefPlanned}`),
    rec(briefLockedOther, 'LOCKED_BRIEF', true, 'LOCKED brief without Plan lines', `/ax-plan ${briefLockedOther}`),
    rec(sLocked, 'LOCKED_S_BRIEF', true, 'LOCKED S brief with Implementation Steps', `/ax-code ${sLocked}`),
    rec(sExc, 'LOCKED_S_BRIEF', true, 'LOCKED S brief with Implementation Steps', `/ax-code ${sExc}`),
    rec(sReview, 'READY_FOR_REVIEW_S_BRIEF', true, 'READY_FOR_REVIEW S brief awaiting ax-review', `/ax-review ${sReview}`),
    rec(sNoSteps, 'LOCKED_BRIEF', true, 'LOCKED brief without Plan lines', `/ax-plan ${sNoSteps}`),
    rec(briefUnlisted, 'PLANNED_BRIEF', true, 'PLANNED brief; explicitly selectable to gain sub-plans', `/ax-plan ${briefUnlisted}`),
    rec(bReady, 'READY_PLAN', true, 'READY plan, Depends-On prerequisites DONE', `/ax-code ${bReady}`),
    rec(cBlocked, 'BLOCKED_READY_PLAN', false, `prerequisites not DONE: ${hDraft} (DRAFT)`, `/ax-resolve ${hDraft}`),
    rec(dStale, 'STALE_READY_PLAN', false, 'linked brief missing', `/ax-grill ${dStale}`),
    rec(hDraft, 'DRAFT_PLAN', true, 'DRAFT plan', `/ax-resolve ${hDraft}`),
    rec(planReady, 'READY_PLAN', true, 'READY plan, Depends-On prerequisites DONE', `/ax-code ${planReady}`),
    rec(planReview, 'READY_FOR_REVIEW_PLAN', true, 'READY_FOR_REVIEW plan awaiting ax-review', `/ax-review ${planReview}`),
    rec(planStaleNonPlain, 'STALE_READY_PLAN', false, 'linked brief link invalid (brief not PLANNED or plan unlisted, not plain filename, unreadable, or outside work dir)', `/ax-resolve ${planStaleNonPlain}`),
    rec(planStale, 'STALE_READY_PLAN', false, 'linked brief missing', `/ax-grill ${planStale}`),
    rec(planStaleStatus, 'STALE_READY_PLAN', false, 'linked brief link invalid (brief not PLANNED or plan unlisted, not plain filename, unreadable, or outside work dir)', `/ax-resolve ${planStaleStatus}`),
    rec(planStaleUnlisted, 'STALE_READY_PLAN', false, 'linked brief link invalid (brief not PLANNED or plan unlisted, not plain filename, unreadable, or outside work dir)', `/ax-resolve ${planStaleUnlisted}`),
    rec(planMarkedInProg, 'IN_PROGRESS_PLAN', true, 'resume READY provenance marker present', `/ax-code ${planMarkedInProg}`),
    rec(planInProg, 'MARKERLESS_IN_PROGRESS', false, 'IN_PROGRESS without READY provenance marker', `/ax-code ${planInProg}`),
  ];
  const mixed = {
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
    [mainBrief]: `# Brief\n**Status:** PLANNED\n**Plan:** ${bReady}\n**Plan:** ${cBlocked}\n**Plan:** ${hDraft}\n`,
    [plainBrief]: `# Brief\n**Status:** LOCKED\n`,
    [bReady]: `# Plan\n**Status:** READY\n**Brief:** ${mainBrief}\n`,
    [hDraft]: `# Plan\n**Status:** DRAFT\n**Brief:** ${mainBrief}\n`,
    [cBlocked]: `# Plan\n**Status:** READY\n**Brief:** ${mainBrief}\n**Depends-On:** ${hDraft}\n`,
    [dStale]: `# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-missing-brief.md\n`,
  };
  withAxisDir(mixed, (dir, axis) => {
    const r = axis(['discover', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), JSON.stringify(expected));
    assert.deepEqual(JSON.parse(r.stdout), expected);
    const legacy = axis(['discover', dir]);
    assert.equal(legacy.status, 0, legacy.stderr);
    assert.equal(legacy.stdout.trim(), [
      `LOCKED_S_BRIEF: ${sLocked}`,
      `LOCKED_S_BRIEF: ${sExc}`,
      `READY_FOR_REVIEW_S_BRIEF: ${sReview}`,
      `READY_PLAN: ${bReady}`,
      `BLOCKED_READY_PLAN: ${cBlocked} (prerequisites not DONE: ${hDraft} (DRAFT))`,
      `STALE_READY_PLAN: ${dStale} (linked brief missing)`,
      `READY_PLAN: ${planReady}`,
      `READY_FOR_REVIEW_PLAN: ${planReview}`,
      `STALE_READY_PLAN: ${planStaleNonPlain} (linked brief link invalid (brief not PLANNED or plan unlisted, not plain filename, unreadable, or outside work dir))`,
      `STALE_READY_PLAN: ${planStale} (linked brief missing)`,
      `STALE_READY_PLAN: ${planStaleStatus} (linked brief link invalid (brief not PLANNED or plan unlisted, not plain filename, unreadable, or outside work dir))`,
      `STALE_READY_PLAN: ${planStaleUnlisted} (linked brief link invalid (brief not PLANNED or plan unlisted, not plain filename, unreadable, or outside work dir))`,
      `IN_PROGRESS_PLAN: ${planMarkedInProg}`,
      `MARKERLESS_IN_PROGRESS: ${planInProg}`,
    ].join('\n'));
    const noDir = axis(['discover', '--json']);
    assert.equal(noDir.status, 2);
    assert.equal(noDir.stdout, '');
    const doubleFlag = axis(['discover', '--json', '--json']);
    assert.equal(doubleFlag.status, 2);
    assert.equal(doubleFlag.stdout, '');
    const bogusFlag = axis(['discover', '--bogus', dir]);
    assert.equal(bogusFlag.status, 2);
    assert.equal(bogusFlag.stdout, '');
  });
  withAxisDir({}, (dir, axis) => {
    const r = axis(['discover', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '[]');
  });
  const inProgressS = '01-2026-12-23-s-wip-brief.md';
  const inProgressOther = '01-2026-12-23-other-wip-brief.md';
  const inProgressExpected = [
    { name: inProgressOther, kind: 'IN_PROGRESS_BRIEF', eligible: false, reason: 'IN_PROGRESS brief; ax-code recovery required', next: `/ax-code ${inProgressOther}` },
    { name: inProgressS, kind: 'IN_PROGRESS_S_BRIEF', eligible: false, reason: 'IN_PROGRESS S brief; ax-code recovery required', next: `/ax-code ${inProgressS}` },
  ];
  withAxisDir({
    [inProgressS]: '# Brief\n**Status:** IN_PROGRESS\n**Size:** S\n## Implementation Steps\n- x\n',
    [inProgressOther]: '# Brief\n**Status:** IN_PROGRESS\n**Size:** L\n',
  }, (dir, axis) => {
    const r = axis(['discover', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), inProgressExpected);
    assert.equal(axis(['discover', dir]).stdout.trim(), [
      `IN_PROGRESS_BRIEF: ${inProgressOther}`,
      `IN_PROGRESS_S_BRIEF: ${inProgressS}`,
    ].join('\n'));
    const next = axis(['next', '--json', dir]);
    assert.equal(next.status, 0, next.stderr);
    const picked = JSON.parse(next.stdout);
    assert.equal(picked.eligible, false, next.stdout);
    assert.ok(inProgressExpected.some((e) => e.name === picked.name), next.stdout);
    assert.equal(picked.tier, '/ax-code (recover IN_PROGRESS brief)', next.stdout);
  });
  withAxisDir({
    '01-2026-01-01-main-brief.md': '# Brief\n**Status:** PLANNED\n**Plan:** 02-2026-01-01-x-plan.md\n',
    '02-2026-01-01-x-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-main-brief.md\n**Depends-On:** 02-2026-01-01-missing-plan.md\n',
  }, (dir, axis) => {
    const r = axis(['discover', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), [
      rec('01-2026-01-01-main-brief.md', 'PLANNED_BRIEF', true, 'PLANNED brief; explicitly selectable to gain sub-plans', '/ax-plan 01-2026-01-01-main-brief.md'),
      rec('02-2026-01-01-x-plan.md', 'BLOCKED_READY_PLAN', false, 'broken Depends-On: missing dependency: 02-2026-01-01-missing-plan.md', '/ax-resolve 02-2026-01-01-x-plan.md'),
    ]);
  });
  withAxisDir({
    '01-2026-12-23-s-planned-brief.md': '# Brief\n**Status:** PLANNED\n**Size:** S\n## Implementation Steps\n- x\n',
  }, (dir, axis) => {
    const r = axis(['discover', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), [
      rec('01-2026-12-23-s-planned-brief.md', 'PLANNED_BRIEF', true, 'PLANNED brief; explicitly selectable to gain sub-plans', '/ax-plan 01-2026-12-23-s-planned-brief.md'),
    ]);
  });
  withAxisDir({
    '01-2026-12-23-done-brief.md': '# Brief\n**Status:** DONE\n',
    '02-2026-12-23-stale-done-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-12-23-done-brief.md\n',
  }, (dir, axis) => {
    const r = axis(['discover', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), [
      rec('02-2026-12-23-stale-done-plan.md', 'STALE_READY_PLAN', false, 'linked brief DONE (terminal)', '/ax-grill 02-2026-12-23-stale-done-plan.md'),
    ]);
  });
});
test('axis.mjs discover ignores stray note with duplicate Status and lists READY plan', () => {
  const briefName = '01-2026-12-23-a-brief.md';
  const planName = '02-2026-12-23-a-plan.md';
  const { result } = runAxis(['discover', '.'], {
    [briefName]: `# Brief\n**Status:** PLANNED\n**Plan:** ${planName}\n`,
    [planName]: `# Plan\n**Status:** READY\n**Brief:** ${briefName}\n`,
    'notes-two-status.md': '# Notes\n\n**Status:** DONE\n**Status:** DRAFT\n',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), `READY_PLAN: ${planName}`);
});
test('axis.mjs discover reports UNREADABLE_ENTRY for loose dated suffixless file with duplicate Status', () => {
  const { result } = runAxis(['discover', '.'], {
    '01-2026-01-01-inspection.md': '# Inspection\n\n**Status:** DONE\n**Status:** DRAFT\n',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), 'UNREADABLE_ENTRY: 01-2026-01-01-inspection.md (unreadable Status (multiple Status lines))');
  assert.ok(!result.stderr.includes('multiple Status lines'), result.stderr);
});
test('axis.mjs discover reports UNREADABLE_ENTRY for dated brief with duplicate Status', () => {
  const { result } = runAxis(['discover', '.'], {
    '01-2026-12-23-dup-brief.md': '# Brief\n\n**Status:** LOCKED\n**Status:** DRAFT\n',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), 'UNREADABLE_ENTRY: 01-2026-12-23-dup-brief.md (unreadable Status (multiple Status lines))');
  assert.ok(!result.stderr.includes('multiple Status lines'), result.stderr);
});
test('axis.mjs status omits stray note with single Status line', () => {
  const planName = '02-2026-12-23-a-plan.md';
  const { result } = runAxis(['status', '.'], {
    [planName]: statusFixture('READY'),
    'notes-one-status.md': '# Notes\n\n**Status:** DONE\n',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, `${planName}: READY [4 words, ~5 tok]\n`);
});
test('axis.mjs status ignores stray note with duplicate Status', () => {
  const planName = '02-2026-12-23-a-plan.md';
  const { result } = runAxis(['status', '.'], {
    [planName]: statusFixture('READY'),
    'notes-two-status.md': '# Notes\n\n**Status:** DONE\n**Status:** DRAFT\n',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, `${planName}: READY [4 words, ~5 tok]\n`);
});
test('axis.mjs discover reports BLOCKED_READY_PLAN and broken Depends-On outside readyToCode', () => {
  const brief = (plans, status = 'PLANNED') => `# Brief\n**Status:** ${status}\n` + plans.map((p) => `**Plan:** ${p}\n`).join('');
  const plan = (status, extra = '') => `# Plan\n**Status:** ${status}\n${extra}`;
  const bA = '01-2026-12-23-a-brief.md';
  const pA = '02-2026-12-23-a-plan.md';
  const pDep = '02-2026-12-23-dep-plan.md';
  const bDep = '01-2026-12-23-dep-brief.md';
  const lines = (r) => r.stdout.trim().split(/\r?\n/);

  withAxisDir({
    [bA]: brief([pA]),
    [bDep]: brief([pDep]),
    [pA]: plan('READY', `**Brief:** ${bA}\n**Depends-On:** ${pDep}\n`),
    [pDep]: plan('READY', `**Brief:** ${bDep}\n`),
  }, (dir, axis) => {
    const r = axis(['discover', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(lines(r), [
      `BLOCKED_READY_PLAN: ${pA} (prerequisites not DONE: ${pDep} (READY))`,
      `READY_PLAN: ${pDep}`,
    ]);
  });
  withAxisDir({
    [bA]: brief([pA]),
    [pA]: plan('READY', `**Brief:** ${bA}\n**Depends-On:** ${pDep}\n`),
    [pDep]: plan('DONE'),
  }, (dir, axis) => {
    const r = axis(['discover', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(lines(r), [`READY_PLAN: ${pA}`]);
    assert.equal(axis(['next', dir]).stdout.trim(), `Next: /ax-code\n${pA}`);
  });
  withAxisDir({
    [bA]: brief([pA]),
    [pA]: plan('READY', `**Brief:** ${bA}\n**Depends-On:** ${pDep}\n`),
  }, (dir, axis) => {
    const r = axis(['discover', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(lines(r), [`BLOCKED_READY_PLAN: ${pA} (broken Depends-On: missing dependency: ${pDep})`]);
    assert.equal(axis(['next', dir]).stdout.trim(), `Next: /ax-resolve\n${pA}`);
  });
  withAxisDir({
    [bA]: brief([pA]),
    [pA]: plan('READY', `**Brief:** ${bA}\n**Depends-On:** ${pDep}\n`),
  }, (dir, axis) => {
    assert.equal(axis(['next', dir]).stdout.trim(), 'Next: /ax-resolve\n02-2026-12-23-a-plan.md');
  });
  const pB = '02-2026-12-23-b-plan.md';
  const bB = '01-2026-12-23-b-brief.md';
  withAxisDir({
    [bA]: brief([pA]),
    [bB]: brief([pB]),
    [pA]: plan('READY', `**Brief:** ${bA}\n**Depends-On:** ${pB}\n`),
    [pB]: plan('READY', `**Brief:** ${bB}\n**Depends-On:** ${pA}\n`),
  }, (dir, axis) => {
    const r = axis(['discover', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(lines(r), [
      `BLOCKED_READY_PLAN: ${pA} (broken Depends-On: dependency cycle: ${pA} -> ${pB} -> ${pA})`,
      `BLOCKED_READY_PLAN: ${pB} (broken Depends-On: dependency cycle: ${pB} -> ${pA} -> ${pB})`,
    ]);
  });
  const pC = '02-2026-12-23-c-plan.md';
  const pD = '02-2026-12-23-d-plan.md';
  withAxisDir({
    [bA]: brief([pA]),
    [pA]: plan('READY', `**Brief:** ${bA}\n**Depends-On:** ${pB}\n**Depends-On:** ${pC}\n**Depends-On:** ${pB}\n`),
    [pB]: plan('DONE', `**Depends-On:** ${pD}\n`),
    [pC]: plan('DONE', `**Depends-On:** ${pD}\n`),
    [pD]: plan('DONE'),
  }, (dir, axis) => {
    const r = axis(['discover', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(lines(r), [`READY_PLAN: ${pA}`]);
  });
  withAxisDir({
    [pA]: plan('READY', `**Brief:** missing-brief.md\n**Depends-On:** ${pDep}\n`),
  }, (dir, axis) => {
    const r = axis(['discover', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(lines(r), [`STALE_READY_PLAN: ${pA} (linked brief missing)`]);
  });
  withAxisDir({
    [bA]: brief([pA]),
    [pA]: plan('READY', `**Brief:** ${bA}\n**Depends-On:** ${pDep}\n`),
    [pDep]: '# Plan\nNo status here\n',
  }, (dir, axis) => {
    const r = axis(['discover', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(lines(r), [`BLOCKED_READY_PLAN: ${pA} (broken Depends-On: unreadable status for dependency: ${pDep})`]);
  });
  withAxisDir({
    [bA]: brief([pA]),
    [pA]: plan('READY', `**Brief:** ${bA}\n**Depends-On:** ${pDep}\n`),
    [pDep]: '# Plan\n**Status:** DONE\n**Status:** DRAFT\n',
  }, (dir, axis) => {
    const r = axis(['discover', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!r.stderr.includes('multiple Status lines'), r.stderr);
    assert.deepEqual(lines(r), [
      `BLOCKED_READY_PLAN: ${pA} (broken Depends-On: unreadable status for dependency: ${pDep})`,
      `UNREADABLE_ENTRY: ${pDep} (unreadable Status (multiple Status lines))`,
    ]);
    const j = axis(['discover', '--json', dir]);
    assert.equal(j.status, 0, j.stderr);
    const rec = JSON.parse(j.stdout).find((x) => x.kind === 'BLOCKED_READY_PLAN' && x.name === pA);
    assert.ok(rec, j.stdout);
    assert.ok(rec.reason.includes(`broken Depends-On: unreadable status for dependency: ${pDep}`), rec.reason);
  });
  withAxisDir({
    '02-2026-12-23-stray-plan.md': '# Plan\n**Status:** DONE\n**Status:** DRAFT\n',
  }, (dir, axis) => {
    const r = axis(['discover', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!r.stderr.includes('multiple Status lines'), r.stderr);
    assert.deepEqual(lines(r), ['UNREADABLE_ENTRY: 02-2026-12-23-stray-plan.md (unreadable Status (multiple Status lines))']);
  });
  withAxisDir({
    [bA]: brief([pA]),
    [pA]: plan('READY', `**Brief:** ${bA}\n**Depends-On:** ../x.md\n`),
  }, (dir, axis) => {
    const r = axis(['discover', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(lines(r), [`BLOCKED_READY_PLAN: ${pA} (broken Depends-On: link must be a plain filename: ../x.md)`]);
  });
  const pDep1 = '02-2026-12-23-dep1-plan.md';
  const pDep2 = '02-2026-12-23-dep2-plan.md';
  withAxisDir({
    [bA]: brief([pA]),
    [pA]: plan('READY', `**Brief:** ${bA}\n**Depends-On:** ${pDep2}\n**Depends-On:** ${pDep1}\n**Depends-On:** ${pDep2}\n`),
    [pDep1]: plan('DRAFT'),
    [pDep2]: plan('READY'),
  }, (dir, axis) => {
    const r = axis(['discover', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(lines(r), [
      `BLOCKED_READY_PLAN: ${pA} (prerequisites not DONE: ${pDep2} (READY), ${pDep1} (DRAFT))`,
      `STALE_READY_PLAN: ${pDep2} (linked brief missing)`,
    ]);
  });
  withAxisDir({
    [bA]: brief([pA]),
    [bDep]: brief([pDep]),
    [pA]: plan('READY', `**Brief:** ${bA}\n**Depends-On:** ${pDep}\n`),
    [pDep]: plan('READY', `**Brief:** ${bDep}\n`),
  }, (dir, axis) => {
    const r = axis(['discover', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(lines(r), [
      `BLOCKED_READY_PLAN: ${pA} (prerequisites not DONE: ${pDep} (READY))`,
      `READY_PLAN: ${pDep}`,
    ]);
    assert.equal(axis(['next', dir]).stdout.trim(), `Next: /ax-code\n${pDep}`);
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
    'dupstat.md': '# Plan\n**Status:** DONE\n**Status:** DRAFT\n',
    'uses_dupstat.md': '# Plan\n**Status:** READY\n**Depends-On:** dupstat.md\n',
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
    const dupStat = axis(['check-deps', path.join(dir, 'uses_dupstat.md')]);
    assert.equal(dupStat.status, 2);
    assert.ok(dupStat.stderr.includes('axis: unreadable status for dependency: dupstat.md'), dupStat.stderr);
    assert.ok(!dupStat.stderr.includes('multiple Status lines'), dupStat.stderr);
    const nd = axis(['check-deps', path.join(dir, 'uses_notdone.md')]);
    assert.equal(nd.status, 2);
    assert.ok(nd.stderr.includes('notdone.md'), nd.stderr);
    const dupNd = axis(['check-deps', path.join(dir, 'dup_notdone.md')]);
    assert.equal(dupNd.status, 2);
    assert.equal((dupNd.stderr.match(/notdone\.md/g) || []).length, 1, dupNd.stderr);
  });
});
test('axis.mjs check-deps handles a 6000-deep dependency chain', () => {
  const name = (i) => '02-2026-01-01-chain' + String(i).padStart(5, '0') + '-plan.md';
  const files = {};
  files[name(0)] = '# Plan\n**Status:** DONE\n';
  for (let i = 1; i <= 5999; i++) files[name(i)] = `# Plan\n**Status:** DONE\n**Depends-On:** ${name(i - 1)}\n`;
  files[name(6000)] = `# Plan\n**Status:** READY\n**Depends-On:** ${name(5999)}\n`;
  withAxisDir(files, (dir, axis) => {
    const r = axis(['check-deps', path.join(dir, name(6000))]);
    assert.equal(r.status, 0, r.stderr.slice(0, 300));
    assert.equal(r.stdout.trim(), 'OK');
  });
});
test('axis.mjs check-deps cycle chain and blocked order are exact', () => {
  const c1 = '02-2026-01-01-cyc1-plan.md';
  const c2 = '02-2026-01-01-cyc2-plan.md';
  withAxisDir({
    [c1]: `# Plan\n**Status:** READY\n**Depends-On:** ${c2}\n`,
    [c2]: `# Plan\n**Status:** READY\n**Depends-On:** ${c1}\n`,
  }, (dir, axis) => {
    const r = axis(['check-deps', path.join(dir, c1)]);
    assert.equal(r.status, 2);
    assert.equal(r.stderr, `axis: dependency cycle: ${c1} -> ${c2} -> ${c1}\n`);
  });
  const r1 = '02-2026-01-01-r1-plan.md';
  const r2 = '02-2026-01-01-r2-plan.md';
  const root = '02-2026-01-01-root-plan.md';
  withAxisDir({
    [r1]: '# Plan\n**Status:** READY\n',
    [r2]: '# Plan\n**Status:** DRAFT\n',
    [root]: `# Plan\n**Status:** READY\n**Depends-On:** ${r1}\n**Depends-On:** ${r2}\n**Depends-On:** ${r1}\n`,
  }, (dir, axis) => {
    const r = axis(['check-deps', path.join(dir, root)]);
    assert.equal(r.status, 2);
    assert.equal(r.stderr, `axis: prerequisite not DONE: ${r1} (READY), ${r2} (DRAFT)\n`);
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
test('axis.mjs select candidates pin UNREADABLE_ENTRY and no-record fallback', () => {
  withAxisDir({
    '01-2026-01-01-locked-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** L\n',
    '02-2026-01-01-draft-plan.md': '# Plan\n**Status:** DRAFT\n',
    '02-2026-01-01-dup-plan.md': '# Plan\n**Status:** DONE\n**Status:** DRAFT\n',
    '02-2026-01-01-statusless.md': '# Plan\nNo status here\n',
  }, (dir, axis) => {
    const r = axis(['select', '--json', 'ax-plan', dir, '02-2026-01-01-absent-plan.md']);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.action, 'stop');
    assert.equal(out.explicitError, 'explicit selection not found: 02-2026-01-01-absent-plan.md');
    const p = (name) => path.resolve(dir, name);
    assert.deepEqual(out.candidates, [
      { name: '01-2026-01-01-locked-brief.md', kind: 'LOCKED_BRIEF', eligible: true, reason: 'LOCKED brief without Plan lines', next: '/ax-plan 01-2026-01-01-locked-brief.md', path: p('01-2026-01-01-locked-brief.md') },
      { name: '02-2026-01-01-draft-plan.md', kind: 'DRAFT_PLAN', eligible: true, reason: 'DRAFT plan', next: '/ax-resolve 02-2026-01-01-draft-plan.md', path: p('02-2026-01-01-draft-plan.md') },
      { name: '02-2026-01-01-dup-plan.md', kind: 'UNREADABLE_ENTRY', eligible: false, reason: 'unreadable Status (multiple Status lines)', next: '/ax-resolve 02-2026-01-01-dup-plan.md', path: p('02-2026-01-01-dup-plan.md') },
      { name: '02-2026-01-01-statusless.md', kind: 'plan', eligible: false, reason: 'no decision record', next: null, path: p('02-2026-01-01-statusless.md') },
    ]);
  });
});
test('axis.mjs discover reports READY_PLAN for plans sharing DONE dependencies', () => {
  const brief = (plans, status = 'PLANNED') => `# Brief\n**Status:** ${status}\n` + plans.map((p) => `**Plan:** ${p}\n`).join('');
  const plan = (status, extra = '') => `# Plan\n**Status:** ${status}\n${extra}`;
  const lines = (r) => r.stdout.trim().split(/\r?\n/);
  const sB = '01-2026-12-23-shared-brief.md';
  const sLeaf = '02-2026-12-23-leaf-plan.md';
  const sD1 = '02-2026-12-23-dep1-plan.md';
  const sD2 = '02-2026-12-23-dep2-plan.md';
  const sA = '02-2026-12-23-sa-plan.md';
  const sB2 = '02-2026-12-23-sb-plan.md';
  const sC = '02-2026-12-23-sc-plan.md';
  const fixture = {
    [sB]: brief([sA, sB2, sC]),
    [sLeaf]: plan('DONE'),
    [sD1]: plan('DONE', `**Depends-On:** ${sLeaf}\n`),
    [sD2]: plan('DONE', `**Depends-On:** ${sD1}\n`),
    [sA]: plan('READY', `**Brief:** ${sB}\n**Depends-On:** ${sD1}\n`),
    [sB2]: plan('READY', `**Brief:** ${sB}\n**Depends-On:** ${sD1}\n`),
    [sC]: plan('READY', `**Brief:** ${sB}\n**Depends-On:** ${sD2}\n**Depends-On:** ${sD1}\n`),
  };
  withAxisDir(fixture, (dir, axis) => {
    const r = axis(['discover', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(lines(r), [`READY_PLAN: ${sA}`, `READY_PLAN: ${sB2}`, `READY_PLAN: ${sC}`]);
  });
  const canonical = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'axis.mjs'), 'utf8');
  const counting = canonical.replace(
    'function readStatus(file, required = true) {',
    "function readStatus(file, required = true) { if (String(file).endsWith('02-2026-12-23-dep1-plan.md')) fs.appendFileSync(process.env.AXIS_COUNT_FILE, 'read\\n');");
  assert.notEqual(counting, canonical, 'readStatus counter injection point not found');
  withAxisDir({ 'axis.mjs': counting, ...fixture }, (dir, axis) => {
    const countPath = path.join(dir, 'counts.txt');
    withEnv({ AXIS_COUNT_FILE: countPath }, () => {
      const r = axis(['discover', dir]);
      assert.equal(r.status, 0, r.stderr);
    });
    assert.equal(fs.readFileSync(countPath, 'utf8'), 'read\n', 'shared dep must be read exactly once across scan + all roots');
  });
});
test('axis.mjs select scans the work directory once per invocation', () => {
  const canonical = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'axis.mjs'), 'utf8');
  const counting = canonical.replace(
    'function scanDatedEntries(dir) {',
    "function scanDatedEntries(dir) { fs.appendFileSync(process.env.AXIS_COUNT_FILE, 'scan\\n');");
  assert.notEqual(counting, canonical, 'scanDatedEntries counter injection point not found');
  withAxisDir({
    'axis.mjs': counting,
    '01-2026-01-01-locked-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** L\n',
    '02-2026-01-01-draft-plan.md': '# Plan\n**Status:** DRAFT\n',
  }, (dir, axis) => {
    const countPath = path.join(dir, 'counts.txt');
    withEnv({ AXIS_COUNT_FILE: countPath }, () => {
      const r = axis(['select', '--json', 'ax-plan', dir, '02-2026-01-01-absent-plan.md']);
      assert.equal(r.status, 0, r.stderr);
    });
    assert.equal(fs.readFileSync(countPath, 'utf8'), 'scan\n', 'select must scan the directory exactly once');
  });
});
test('axis.mjs sync --diff large files with no common lines use delete-then-add fallback', () => {
  const a = Array.from({ length: 600 }, (_, i) => `alpha ${i}`).join('\n') + '\n';
  const b = Array.from({ length: 600 }, (_, i) => `beta ${i}`).join('\n') + '\n';
  withAxisDir({ 'big-a.txt': a, 'big-b.txt': b }, (dir, axis) => {
    const d = axis(['sync', '--diff', path.join(dir, 'big-a.txt'), path.join(dir, 'big-b.txt')]);
    assert.equal(d.status, 3, d.stderr);
    assert.ok(d.stdout.includes('@@ '), d.stdout.slice(0, 200));
    const firstMinus = d.stdout.indexOf('\n-alpha 0');
    const firstPlus = d.stdout.indexOf('\n+beta 0');
    assert.ok(firstMinus >= 0 && firstPlus > firstMinus, 'delete block before add block');
    assert.equal((d.stdout.match(/@@ /g) || []).length, 1, 'exactly one hunk');
    assert.ok(!d.stderr.includes('    at '), d.stderr);
  });
});
test('axis.mjs sync --diff anchors shared middle in large files', () => {
  const range = (pfx, n, off = 0) => Array.from({ length: n }, (_, i) => `${pfx} ${i + off}`);
  const a = [...range('old', 600), ...range('shared', 500), ...range('old2', 600)].join('\n') + '\n';
  const b = [...range('new', 600), ...range('shared', 500), ...range('new2', 600)].join('\n') + '\n';
  withAxisDir({ 'big-a.txt': a, 'big-b.txt': b }, (dir, axis) => {
    const d = axis(['sync', '--diff', path.join(dir, 'big-a.txt'), path.join(dir, 'big-b.txt')]);
    assert.equal(d.status, 3, d.stderr);
    assert.ok(d.stdout.includes('\n shared 0\n'), 'shared block start as context');
    assert.ok(d.stdout.includes('\n shared 499\n'), 'shared block end as context');
    assert.ok(!d.stdout.includes('\n-shared '), 'no shared line deleted');
    assert.ok(!d.stdout.includes('\n+shared '), 'no shared line added');
    assert.ok((d.stdout.match(/@@ /g) || []).length >= 2, 'at least two hunks');
  });
});
test('axis.mjs sync --diff anchors repeated-line blocks without blowup', () => {
  const a = [...Array(1000).fill('x'), ...Array(1000).fill('y')].join('\n') + '\n';
  const b = [...Array(1000).fill('y'), ...Array(1000).fill('x')].join('\n') + '\n';
  withAxisDir({ 'big-a.txt': a, 'big-b.txt': b }, (dir, axis) => {
    const started = Date.now();
    const d = axis(['sync', '--diff', path.join(dir, 'big-a.txt'), path.join(dir, 'big-b.txt')]);
    const elapsed = Date.now() - started;
    assert.equal(d.status, 3, d.stderr);
    assert.ok(elapsed < 10000, `repeated-line diff took ${elapsed}ms`);
    const lines = d.stdout.split('\n');
    assert.ok(lines.filter((l) => l === ' x').length >= 3, 'repeated block anchored as context (hunk-trimmed)');
    assert.equal(lines.filter((l) => l === '+x').length, 0, 'no repeated line added');
    assert.equal(lines.filter((l) => l === '-x').length, 0, 'no repeated line deleted');
  });
});
test('axis.mjs sync --diff anchors many repeated blocks without blowup', () => {
  const block = (tag) => Array.from({ length: 200 }, (_, rep) => [...Array.from({ length: 49 }, (_, i) => `w${i}`), `${tag}${rep}`]).flat();
  const a = block('a').join('\n') + '\n';
  const b = block('b').join('\n') + '\n';
  withAxisDir({ 'big-a.txt': a, 'big-b.txt': b }, (dir, axis) => {
    const started = Date.now();
    const d = axis(['sync', '--diff', path.join(dir, 'big-a.txt'), path.join(dir, 'big-b.txt')]);
    const elapsed = Date.now() - started;
    assert.equal(d.status, 3, d.stderr);
    assert.ok(elapsed < 10000, `many-anchor diff took ${elapsed}ms`);
    assert.ok(d.stdout.split('\n').includes(' w0'), 'shared block anchored as context');
    assert.ok(!d.stdout.includes('\n-w0'), 'no shared line deleted');
  });
});
test('axis.mjs next routes by priority tier and README includes Workflow cheatsheet', () => {
  withAxisDir({}, (dir, axis) => {
    const empty = axis(['next', dir]);
    assert.equal(empty.status, 0, empty.stderr);
    assert.equal(empty.stdout.trim(), 'Next: /ax-grill (no active work)');
    assert.equal(axis(['next']).status, 2);
    assert.equal(axis(['next', dir, dir]).status, 2);
    const miss = axis(['next', path.join(dir, 'nope')]);
    assert.equal(miss.status, 1);
    assert.ok(miss.stderr.includes('axis: work dir not found:'), miss.stderr);
    const filePath = path.join(dir, 'file.md');
    fs.writeFileSync(filePath, '# Not a dir\n');
    assert.equal(axis(['next', filePath]).status, 1);
  });
  withAxisDir({
    '01-2026-12-23-lock-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** L\n',
  }, (dir, axis) => {
    const r = axis(['next', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'Next: /ax-plan\n01-2026-12-23-lock-brief.md');
  });
  withAxisDir({
    '01-2026-12-23-lock-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** L\n',
    '01-2026-12-23-linked-brief.md': '# Brief\n**Status:** LOCKED\n**Plan:** 02-2026-12-23-other-plan.md\n**Size:** L\n',
    '02-2026-12-23-stale-plan.md': '# Plan\n**Status:** READY\n**Brief:** absent.md\n',
  }, (dir, axis) => {
    fs.mkdirSync(path.join(dir, 'archive'));
    fs.writeFileSync(path.join(dir, 'archive', '02-2026-12-23-arch-plan.md'), '# Plan\n**Status:** READY_FOR_REVIEW\n');
    const r = axis(['next', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'Next: /ax-grill\n02-2026-12-23-stale-plan.md');
    const disc = axis(['discover', dir]);
    assert.ok(!disc.stdout.includes('01-2026-12-23-lock-brief.md'), disc.stdout);
  });
  withAxisDir({
    '01-2026-12-23-lock-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** L\n',
    '02-2026-12-23-d1-plan.md': '# Plan\n**Status:** DRAFT\n',
    '02-2026-12-23-d2-plan.md': '# Plan\n**Status:** DRAFT\n',
  }, (dir, axis) => {
    const r = axis(['next', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'Next: /ax-resolve\n02-2026-12-23-d1-plan.md\n02-2026-12-23-d2-plan.md');
    const disc = axis(['discover', dir]);
    assert.ok(!disc.stdout.includes('DRAFT'), disc.stdout);
    const st = axis(['status', dir]);
    assert.ok(!st.stdout.includes('Next:'), st.stdout);
  });
  withAxisDir({
    '02-2026-12-23-d1-plan.md': '# Plan\n**Status:** DRAFT\n',
    '01-2026-12-23-s-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** S\n## Implementation Steps\n- x\n',
  }, (dir, axis) => {
    const r = axis(['next', dir]);
    assert.equal(r.stdout.trim(), 'Next: /ax-code\n01-2026-12-23-s-brief.md');
  });
  withAxisDir({
    '01-2026-12-23-s-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** S\n## Implementation Steps\n- x\n',
    '02-2026-12-23-rfr-plan.md': '# Plan\n**Status:** READY_FOR_REVIEW\n',
  }, (dir, axis) => {
    const r = axis(['next', dir]);
    assert.equal(r.stdout.trim(), 'Next: /ax-review\n02-2026-12-23-rfr-plan.md');
  });
  withAxisDir({
    '02-2026-12-23-rfr-plan.md': '# Plan\n**Status:** READY_FOR_REVIEW\n',
    '02-2026-12-23-wip-plan.md': '# Plan\n**Status:** IN_PROGRESS\n',
  }, (dir, axis) => {
    const r = axis(['next', dir]);
    assert.equal(r.stdout.trim(), 'Next: /ax-code (recover markerless IN_PROGRESS)\n02-2026-12-23-wip-plan.md');
  });
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const wf = readme.slice(readme.indexOf('## Workflow'), readme.indexOf('## Install'));
  assert.ok(wf.includes('| Situation | Command |'), 'README: missing cheatsheet header under ## Workflow');
  for (const cmd of ['/ax-grill', '/ax-plan', '/ax-resolve', '/ax-code', '/ax-review']) {
    assert.ok(wf.includes(cmd), `README: missing ${cmd} in cheatsheet`);
  }
});
test('axis.mjs next routes marked IN_PROGRESS and blocked/stale READY before draft', () => {
  const briefA = '01-2026-12-23-a-brief.md';
  const planA = '02-2026-12-23-a-plan.md';
  const depPlan = '02-2026-12-23-dep-plan.md';
  const wipPlan = '02-2026-12-23-wip-plan.md';
  const stalePlan = '02-2026-12-23-stale-plan.md';
  const briefAFile = `# Brief\n**Status:** PLANNED\n**Plan:** ${planA}\n`;
  const readyAFile = `# Plan\n**Status:** READY\n**Brief:** ${briefA}\n`;
  const markedWip = `# Plan\n**Status:** IN_PROGRESS\n**Implementation started from:** READY\n`;
  const blockedFixture = {
    [briefA]: briefAFile,
    [planA]: `# Plan\n**Status:** READY\n**Brief:** ${briefA}\n**Depends-On:** ${depPlan}\n`,
    [depPlan]: `# Plan\n**Status:** DRAFT\n`,
  };
  withAxisDir({ [wipPlan]: markedWip }, (dir, axis) => {
    assert.equal(axis(['next', dir]).stdout.trim(), `Next: /ax-code (resume IN_PROGRESS)\n${wipPlan}`);
  });
  withAxisDir({ [briefA]: briefAFile, [planA]: readyAFile, [wipPlan]: markedWip }, (dir, axis) => {
    assert.equal(axis(['next', dir]).stdout.trim(), `Next: /ax-code (resume IN_PROGRESS)\n${wipPlan}`);
  });
  withAxisDir(blockedFixture, (dir, axis) => {
    assert.equal(axis(['next', dir]).stdout.trim(), `Next: /ax-resolve\n${planA}`);
  });
  withAxisDir({ [stalePlan]: `# Plan\n**Status:** READY\n**Brief:** absent.md\n` }, (dir, axis) => {
    assert.equal(axis(['next', dir]).stdout.trim(), `Next: /ax-grill\n${stalePlan}`);
  });
  withAxisDir({ ...blockedFixture, [wipPlan]: markedWip }, (dir, axis) => {
    assert.equal(axis(['next', dir]).stdout.trim(), `Next: /ax-code (resume IN_PROGRESS)\n${wipPlan}`);
  });
});
test('axis.mjs next --json emits picked decision record with tier', () => {
  const rec = (name, kind, eligible, reason, next, tier, records) => { const base = { name, kind, eligible, reason, next, tier }; return { ...base, records: records ?? [base] }; };
  withAxisDir({}, (dir, axis) => {
    const r = axis(['next', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), JSON.stringify(rec(null, 'NONE', false, 'no active work', '/ax-grill', '/ax-grill (no active work)', [])));
    assert.deepEqual(JSON.parse(r.stdout), rec(null, 'NONE', false, 'no active work', '/ax-grill', '/ax-grill (no active work)', []));
  });
  withAxisDir({
    '01-2026-01-01-main-brief.md': '# Brief\n**Status:** PLANNED\n**Plan:** 02-2026-01-01-a-plan.md\n**Plan:** 02-2026-01-01-b-plan.md\n',
    '02-2026-01-01-b-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-main-brief.md\n',
    '02-2026-01-01-a-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-main-brief.md\n',
  }, (dir, axis) => {
    const r = axis(['next', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    const a = rec('02-2026-01-01-a-plan.md', 'READY_PLAN', true, 'READY plan, Depends-On prerequisites DONE', '/ax-code 02-2026-01-01-a-plan.md', '/ax-code');
    const b = rec('02-2026-01-01-b-plan.md', 'READY_PLAN', true, 'READY plan, Depends-On prerequisites DONE', '/ax-code 02-2026-01-01-b-plan.md', '/ax-code');
    assert.equal(out.records.length, 2);
    assert.deepEqual(out.records, [{ name: a.name, kind: a.kind, eligible: a.eligible, reason: a.reason, next: a.next, tier: a.tier }, { name: b.name, kind: b.kind, eligible: b.eligible, reason: b.reason, next: b.next, tier: b.tier }]);
    const { records, ...top } = out;
    assert.deepEqual(top, out.records[0]);
  });
  withAxisDir({
    '02-2026-12-23-rfr-plan.md': '# Plan\n**Status:** READY_FOR_REVIEW\n',
    '02-2026-12-23-wip-plan.md': '# Plan\n**Status:** IN_PROGRESS\n',
  }, (dir, axis) => {
    const r = axis(['next', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), rec('02-2026-12-23-wip-plan.md', 'MARKERLESS_IN_PROGRESS', false, 'IN_PROGRESS without READY provenance marker', '/ax-code 02-2026-12-23-wip-plan.md', '/ax-code (recover markerless IN_PROGRESS)'));
    assert.equal(axis(['next', dir]).stdout.trim(), 'Next: /ax-code (recover markerless IN_PROGRESS)\n02-2026-12-23-wip-plan.md');
  });
  withAxisDir({
    '01-2026-01-01-main-brief.md': '# Brief\n**Status:** PLANNED\n**Plan:** 02-2026-01-01-a-plan.md\n',
    '02-2026-01-01-a-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-main-brief.md\n',
  }, (dir, axis) => {
    const r = axis(['next', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), rec('02-2026-01-01-a-plan.md', 'READY_PLAN', true, 'READY plan, Depends-On prerequisites DONE', '/ax-code 02-2026-01-01-a-plan.md', '/ax-code'));
  });
  withAxisDir({
    '02-2026-12-23-d1-plan.md': '# Plan\n**Status:** DRAFT\n',
  }, (dir, axis) => {
    const r = axis(['next', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), rec('02-2026-12-23-d1-plan.md', 'DRAFT_PLAN', true, 'DRAFT plan', '/ax-resolve 02-2026-12-23-d1-plan.md', '/ax-resolve'));
  });
  withAxisDir({
    '01-2026-01-01-main-brief.md': '# Brief\n**Status:** PLANNED\n**Plan:** 02-2026-01-01-c-blocked-plan.md\n**Plan:** 02-2026-01-01-h-draft-plan.md\n',
    '02-2026-01-01-h-draft-plan.md': '# Plan\n**Status:** DRAFT\n**Brief:** 01-2026-01-01-main-brief.md\n',
    '02-2026-01-01-c-blocked-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-main-brief.md\n**Depends-On:** 02-2026-01-01-h-draft-plan.md\n',
  }, (dir, axis) => {
    const r = axis(['next', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), rec('02-2026-01-01-c-blocked-plan.md', 'BLOCKED_READY_PLAN', false, 'prerequisites not DONE: 02-2026-01-01-h-draft-plan.md (DRAFT)', '/ax-resolve 02-2026-01-01-h-draft-plan.md', '/ax-resolve'));
  });
  withAxisDir({
    '01-2026-01-01-main-brief.md': '# Brief\n**Status:** PLANNED\n**Plan:** 02-2026-01-01-x-plan.md\n',
    '02-2026-01-01-x-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-main-brief.md\n**Depends-On:** 02-2026-01-01-missing-plan.md\n',
  }, (dir, axis) => {
    const r = axis(['next', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).kind, 'BLOCKED_READY_PLAN');
    assert.ok(JSON.parse(r.stdout).reason.startsWith('broken Depends-On: missing dependency:'), r.stdout);
    assert.equal(JSON.parse(r.stdout).next, '/ax-resolve 02-2026-01-01-x-plan.md');
    assert.equal(JSON.parse(r.stdout).tier, '/ax-resolve');
  });
  withAxisDir({
    '01-2026-01-01-main-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** L\n',
    '02-2026-01-01-e-stale-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-main-brief.md\n',
  }, (dir, axis) => {
    const r = axis(['next', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), rec('02-2026-01-01-e-stale-plan.md', 'STALE_READY_PLAN', false, 'linked brief link invalid (brief not PLANNED or plan unlisted, not plain filename, unreadable, or outside work dir)', '/ax-resolve 02-2026-01-01-e-stale-plan.md', '/ax-resolve'));
  });
  withAxisDir({
    '01-2026-01-01-done-brief.md': '# Brief\n**Status:** DONE\n',
    '02-2026-01-01-f-stale-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-done-brief.md\n',
  }, (dir, axis) => {
    const r = axis(['next', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), rec('02-2026-01-01-f-stale-plan.md', 'STALE_READY_PLAN', false, 'linked brief DONE (terminal)', '/ax-grill 02-2026-01-01-f-stale-plan.md', '/ax-grill'));
  });
  withAxisDir({
    '02-2026-01-01-d-stale-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-missing-brief.md\n',
  }, (dir, axis) => {
    const r = axis(['next', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), rec('02-2026-01-01-d-stale-plan.md', 'STALE_READY_PLAN', false, 'linked brief missing', '/ax-grill 02-2026-01-01-d-stale-plan.md', '/ax-grill'));
    const noDir = axis(['next', '--json']);
    assert.equal(noDir.status, 2);
    assert.equal(noDir.stdout, '');
    const doubleFlag = axis(['next', '--json', '--json']);
    assert.equal(doubleFlag.status, 2);
    assert.equal(doubleFlag.stdout, '');
    const bogusFlag = axis(['next', '--bogus', dir]);
    assert.equal(bogusFlag.status, 2);
    assert.equal(bogusFlag.stdout, '');
    const extraArg = axis(['next', '--json', dir, dir]);
    assert.equal(extraArg.status, 2);
    assert.equal(extraArg.stdout, '');
    const missing = axis(['next', '--json', path.join(dir, 'nope')]);
    assert.equal(missing.status, 1);
    assert.equal(missing.stdout, '');
  });
});
test('axis.mjs derives blocked prereq next from first non-DONE prereq status', () => {
  withAxisDir({
    '01-2026-12-24-a-brief.md': '# Brief\n**Status:** PLANNED\n**Plan:** 02-2026-12-24-a-plan.md\n',
    '02-2026-12-24-a-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-12-24-a-brief.md\n**Depends-On:** 02-2026-12-24-rfr-plan.md\n',
    '02-2026-12-24-rfr-plan.md': '# Plan\n**Status:** READY_FOR_REVIEW\n',
  }, (dir, axis) => {
    const r = axis(['discover', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    const blocked = JSON.parse(r.stdout).find((x) => x.name === '02-2026-12-24-a-plan.md');
    assert.equal(blocked.kind, 'BLOCKED_READY_PLAN');
    assert.equal(blocked.next, '/ax-review 02-2026-12-24-rfr-plan.md');
    assert.equal(axis(['next', dir]).stdout.trim(), 'Next: /ax-review\n02-2026-12-24-rfr-plan.md');
  });
  withAxisDir({
    '01-2026-12-24-a-brief.md': '# Brief\n**Status:** PLANNED\n**Plan:** 02-2026-12-24-a-plan.md\n',
    '01-2026-12-24-locked-brief.md': '# Brief\n**Status:** LOCKED\n',
    '02-2026-12-24-a-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-12-24-a-brief.md\n**Depends-On:** 01-2026-12-24-locked-brief.md\n',
  }, (dir, axis) => {
    const r = axis(['discover', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    const blocked = JSON.parse(r.stdout).find((x) => x.name === '02-2026-12-24-a-plan.md');
    assert.equal(blocked.kind, 'BLOCKED_READY_PLAN');
    assert.equal(blocked.next, '/ax-plan 01-2026-12-24-locked-brief.md');
  });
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
test('axis.mjs complete and archive refuse a listed plan linked to another brief', () => {
  const briefName = '01-2026-12-19-alpha-brief.md';
  const planName = '02-2026-12-19-alpha-plan.md';
  const otherPlanName = '02-2026-12-19-beta-plan.md';
  const otherBriefName = '01-2026-12-19-beta-brief.md';
  const files = {
    [briefName]: `# Brief\n\n**Status:** PLANNED\n**Plan:** ${planName}\n**Plan:** ${otherPlanName}\n`,
    [planName]: `# Plan\n\n**Status:** READY_FOR_REVIEW\n**Brief:** ${briefName}\n`,
    [otherPlanName]: `# Plan\n\n**Status:** DONE\n**Brief:** ${otherBriefName}\n`,
    [otherBriefName]: `# Brief\n\n**Status:** DONE\n**Plan:** ${otherPlanName}\n`,
  };
  withAxisDir(files, (dir, axis) => {
    for (const args of [['complete', planName], ['archive', planName]]) {
      const result = axis(args);
      assert.equal(result.status, 2, `${args[0]}: ${result.stderr}`);
      assert.ok(result.stderr.includes('does not link back to brief'), result.stderr);
    }
    assert.ok(!fs.existsSync(path.join(dir, 'archive')), 'no archive dir created');
    for (const [name, text] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), text);
  });
});
test('axis.mjs complete refuses listed plan with missing or non-plain Brief link', () => {
  const briefName = '01-2026-12-19-alpha-brief.md';
  const planName = '02-2026-12-19-alpha-plan.md';
  const otherPlanName = '02-2026-12-19-beta-plan.md';
  const variants = [
    `# Plan\n\n**Status:** DONE\n`,
    `# Plan\n\n**Status:** DONE\n**Brief:** ../01-2026-12-19-beta-brief.md\n`,
  ];
  for (const otherPlan of variants) {
    withAxisDir({
      [briefName]: `# Brief\n\n**Status:** PLANNED\n**Plan:** ${planName}\n**Plan:** ${otherPlanName}\n`,
      [planName]: `# Plan\n\n**Status:** READY_FOR_REVIEW\n**Brief:** ${briefName}\n`,
      [otherPlanName]: otherPlan,
    }, (dir, axis) => {
      const before = Object.fromEntries([briefName, planName, otherPlanName].map((name) => [name, fs.readFileSync(path.join(dir, name), 'utf8')]));
      const result = axis(['complete', planName]);
      assert.equal(result.status, 2, result.stderr);
      assert.ok(!fs.existsSync(path.join(dir, 'archive')), 'no archive dir created');
      for (const [name, text] of Object.entries(before)) assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), text);
    });
  }
});
test('axis.mjs archive reports already archived before reading chain siblings', () => {
  const briefName = '01-2026-12-19-arch-brief.md';
  const planName = '02-2026-12-19-arch-plan.md';
  const missingName = '02-2026-12-19-missing-plan.md';
  withAxisDir({
    [path.join('archive', briefName)]: `# Brief\n\n**Status:** DONE\n**Plan:** ${planName}\n**Plan:** ${missingName}\n`,
    [path.join('archive', planName)]: `# Plan\n\n**Status:** DONE\n**Brief:** ${briefName}\n`,
  }, (dir, axis) => {
    const result = axis(['archive', '--dry-run', path.join('archive', planName)]);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('axis: already archived: '), result.stderr);
  });
});
test('axis.mjs archive and set-status fail cleanly on a directory path', () => {
  withAxisDir({}, (dir, axis) => {
    fs.mkdirSync(path.join(dir, '02-2026-01-01-plan.md'));
    for (const args of [['archive', '02-2026-01-01-plan.md'], ['set-status', '02-2026-01-01-plan.md', 'DONE']]) {
      const r = axis(args);
      assert.equal(r.status, 1, `${args[0]}: ${r.stderr}`);
      assert.ok(r.stderr.includes('axis: file not found: 02-2026-01-01-plan.md'), r.stderr);
      assert.ok(!r.stderr.includes('EISDIR'), r.stderr);
      assert.ok(!r.stderr.includes('    at '), r.stderr);
    }
  });
});
test('axis.mjs archive --dry-run reports already archived when context.md is a directory', () => {
  const planName = '02-2026-12-19-demo-plan.md';
  withAxisDir({ [path.join('archive', planName)]: '# Plan\n\n**Status:** DONE\n' }, (dir, axis) => {
    fs.mkdirSync(path.join(dir, '.axis'), { recursive: true });
    fs.mkdirSync(path.join(dir, '.axis', 'context.md'));
    const result = axis(['archive', '--dry-run', path.join('archive', planName)]);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('axis: already archived: '), result.stderr);
    assert.ok(!result.stderr.includes('    at '), result.stderr);
  });
});
test('axis.mjs archive --dry-run reports already archived when context.md read fails after stat', () => {
  const planName = '02-2026-12-19-demo-plan.md';
  const canonical = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'axis.mjs'), 'utf8');
  const faulty = canonical.replace(
    "try { text = fs.readFileSync(path.join(matches[0], '.axis', 'context.md'), 'utf8'); } catch { return true; }",
    "try { const e = new Error('permission denied'); e.code = 'EACCES'; throw e; } catch { return true; }");
  assert.notEqual(faulty, canonical, 'fault injection point not found in canonical axis.mjs');
  withAxisDir({
    'axis.mjs': faulty,
    [path.join('archive', planName)]: '# Plan\n\n**Status:** DONE\n',
    [path.join('.axis', 'context.md')]: '# Context\nWork Dir: .\n',
  }, (dir, axis) => {
    const result = axis(['archive', '--dry-run', path.join('archive', planName)]);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('axis: already archived: '), result.stderr);
    assert.ok(!result.stderr.includes('    at '), result.stderr);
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
test('axis.mjs --clear-marker resets IN_PROGRESS -> READY and removes adjacent marker only', () => {
  const lf = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'READY', '--clear-marker'], {
    '02-2026-01-01-target-plan.md': '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n**Brief:** b.md\n',
  });
  assert.equal(lf.result.status, 0, lf.result.stderr);
  assert.equal(lf.files['02-2026-01-01-target-plan.md'], '**Status:** READY\n**Brief:** b.md\n');

  const crlf = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'READY', '--clear-marker'], {
    '02-2026-01-01-target-plan.md': '**Status:** IN_PROGRESS\r\n**Implementation started from:** READY\r\n**Brief:** b.md\r\n',
  });
  assert.equal(crlf.result.status, 0, crlf.result.stderr);
  assert.equal(crlf.files['02-2026-01-01-target-plan.md'], '**Status:** READY\r\n**Brief:** b.md\r\n');

  const noEof = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'READY', '--clear-marker'], {
    '02-2026-01-01-target-plan.md': '**Status:** IN_PROGRESS\n**Implementation started from:** READY   \t',
  });
  assert.equal(noEof.result.status, 0, noEof.result.stderr);
  assert.equal(noEof.files['02-2026-01-01-target-plan.md'], '**Status:** READY');

  const markerless = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'READY', '--clear-marker'], {
    '02-2026-01-01-target-plan.md': '**Status:** IN_PROGRESS\n\n**Implementation started from:** READY\n**Brief:** b.md\n',
  });
  assert.equal(markerless.result.status, 0, markerless.result.stderr);
  assert.equal(markerless.files['02-2026-01-01-target-plan.md'], '**Status:** READY\n\n**Implementation started from:** READY\n**Brief:** b.md\n');

  const dup = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'READY', '--clear-marker', '--clear-marker'], {
    '02-2026-01-01-target-plan.md': '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n',
  });
  assert.equal(dup.result.status, 0, dup.result.stderr);
  assert.equal(dup.files['02-2026-01-01-target-plan.md'], '**Status:** READY\n');

  const crOnly = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'READY', '--clear-marker'], {
    '02-2026-01-01-target-plan.md': '**Status:** IN_PROGRESS\r**Implementation started from:** READY\r**Brief:** b.md\r',
  });
  assert.equal(crOnly.result.status, 0, crOnly.result.stderr);
  assert.equal(crOnly.files['02-2026-01-01-target-plan.md'], '**Status:** READY\r**Brief:** b.md\r');

  const lsSep = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'READY', '--clear-marker'], {
    '02-2026-01-01-target-plan.md': '**Status:** IN_PROGRESS\u2028**Implementation started from:** READY\u2028**Brief:** b.md\n',
  });
  assert.equal(lsSep.result.status, 0, lsSep.result.stderr);
  assert.equal(lsSep.files['02-2026-01-01-target-plan.md'], '**Status:** READY\u2028**Brief:** b.md\n');

  const bogus = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'READY', '--clear-marker', '--bogus'], {
    '02-2026-01-01-target-plan.md': '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n',
  });
  assert.equal(bogus.result.status, 2);
  assert.ok(bogus.result.stderr.includes('usage:'), bogus.result.stderr);
  assert.equal(bogus.files['02-2026-01-01-target-plan.md'], '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n');

  const both = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'READY', '--marker-ready', '--clear-marker'], {
    '02-2026-01-01-target-plan.md': '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n',
  });
  assert.equal(both.result.status, 2);
  assert.ok(both.result.stderr.includes('usage:'), both.result.stderr);
  assert.equal(both.files['02-2026-01-01-target-plan.md'], '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n');

  for (const [from, to] of [['READY', 'IN_PROGRESS'], ['IN_PROGRESS', 'IN_PROGRESS'], ['READY', 'READY'], ['IN_PROGRESS', 'READY_FOR_REVIEW']]) {
    const content = `**Status:** ${from}\n`;
    const bad = runAxis(['set-status', '02-2026-01-01-target-plan.md', to, '--clear-marker'], { '02-2026-01-01-target-plan.md': content });
    assert.equal(bad.result.status, 2, `${from} -> ${to}`);
    assert.ok(bad.result.stderr.includes('requires IN_PROGRESS -> READY'), bad.result.stderr);
    assert.equal(bad.files['02-2026-01-01-target-plan.md'], content);
  }

  const code = skillFullText('ax-code');
  assert.ok(code.includes('`Resume this plan (Recommended)`, `Reset to READY (no code written)`, `Stop here`'));
  assert.ok(code.includes('`Stop here (Recommended)`, `Reset to READY (no code written)`'));
  assert.ok(code.includes('set-status "<plan path>" READY --clear-marker'));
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
test('axis.mjs accepts flexible whitespace and single backticks on Status line', () => {
  const a = '02-2026-12-23-a-plan.md';
  const b = '02-2026-12-23-b-plan.md';
  const c = '02-2026-12-23-c-plan.md';
  const { result: st, files: stFiles } = runAxis(['status', '.'], {
    [a]: '**Status:**  READY\n',
    [b]: '**Status:**\tDRAFT\n',
    [c]: '**Status:** `READY`\n',
  });
  assert.equal(st.status, 0, st.stderr);
  assert.equal(st.stdout.trim(), `${a}: READY [2 words, ~3 tok]\n${b}: DRAFT [2 words, ~3 tok]\n${c}: READY [2 words, ~3 tok]`);
  assert.equal(stFiles[c], '**Status:** `READY`\n');

  for (const line of ['**Status:**  READY\n', '**Status:**\tREADY\n', '**Status:** `READY`\n']) {
    const { result, files } = runAxis(['set-status', '02-2026-01-01-flexible-plan.md', 'IN_PROGRESS', '--marker-ready'], { '02-2026-01-01-flexible-plan.md': line });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(files['02-2026-01-01-flexible-plan.md'], '**Status:** IN_PROGRESS\n**Implementation started from:** READY\n');
  }

  const { result: bad } = runAxis(['set-status', '02-2026-01-01-flexible-plan.md', 'IN_PROGRESS'], { '02-2026-01-01-flexible-plan.md': '**Status:** `READY\n' });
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
test('axis.mjs walks S brief LOCKED -> READY_FOR_REVIEW -> LOCKED -> READY_FOR_REVIEW -> DONE', () => {
  withAxisDir({ '01-2026-12-23-small-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** S\n' }, (dir, axis) => {
    const r1 = axis(['set-status', '01-2026-12-23-small-brief.md', 'READY_FOR_REVIEW']);
    assert.equal(r1.status, 0, r1.stderr);
    assert.ok(fs.readFileSync(path.join(dir, '01-2026-12-23-small-brief.md'), 'utf8').includes('**Status:** READY_FOR_REVIEW'));
    const rLock = axis(['set-status', '01-2026-12-23-small-brief.md', 'LOCKED']);
    assert.equal(rLock.status, 0, rLock.stderr);
    assert.ok(fs.readFileSync(path.join(dir, '01-2026-12-23-small-brief.md'), 'utf8').includes('**Status:** LOCKED'));
    const rAgain = axis(['set-status', '01-2026-12-23-small-brief.md', 'READY_FOR_REVIEW']);
    assert.equal(rAgain.status, 0, rAgain.stderr);
    assert.ok(fs.readFileSync(path.join(dir, '01-2026-12-23-small-brief.md'), 'utf8').includes('**Status:** READY_FOR_REVIEW'));
    const r2 = axis(['set-status', '01-2026-12-23-small-brief.md', 'DONE']);
    assert.equal(r2.status, 0, r2.stderr);
    assert.ok(fs.readFileSync(path.join(dir, '01-2026-12-23-small-brief.md'), 'utf8').includes('**Status:** DONE'));
  });
});
test('axis.mjs sync --diff returns MATCH or unified diff with expected exit codes', () => {
  withAxisDir({
    'a.txt': 'line1\nline2\nline3\n',
    'a-crlf.txt': 'line1\r\nline2\r\nline3\r\n',
    'b.txt': 'line1\nline2-changed\nline3\nline4\n',
    'empty.txt': '',
    'multi-a.txt': '1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11\n12\n13\n14\n15\n',
    'multi-b.txt': '1\nTWO\n3\n4\n5\n6\n7\n8\n9\n10\n11\n12\n13\nFOURTEEN\n15\n',
    'no-nl-a.txt': 'line1\nline2',
    'no-nl-b.txt': 'line1\nlineX\n',
    'nl-a.txt': 'line1\nline2\n',
    'nl-b.txt': 'line1\nlineX',
    'mh-a.txt': ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10', 'L11', 'L12', 'L13', 'L14', 'L15'].join('\n'),
    'mh-b.txt': ['L1', 'X2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10', 'L11', 'L12', 'L13', 'X14', 'L15'].join('\n') + '\n',
    'suffix-a.txt': 'X\nline2',
    'suffix-b.txt': 'Y\nline2\n',
    'tail-a.txt': '1\nX\n3\n4\n5\n6\n7\n8\n9\n10',
    'tail-b.txt': '1\nY\n3\n4\n5\n6\n7\n8\n9\n10\n',
    'tail-r-a.txt': '1\nY\n3\n4\n5\n6\n7\n8\n9\n10\n',
    'tail-r-b.txt': '1\nX\n3\n4\n5\n6\n7\n8\n9\n10',
  }, (dir, axis) => {
    const eq = axis(['sync', '--diff', 'a.txt', 'a-crlf.txt']);
    assert.equal(eq.status, 0, eq.stderr);
    assert.equal(eq.stdout.trim(), 'MATCH');

    const diff = axis(['sync', '--diff', 'a.txt', 'b.txt']);
    assert.equal(diff.status, 3, diff.stderr);
    assert.ok(diff.stdout.includes('--- a.txt'), diff.stdout);
    assert.ok(diff.stdout.includes('+++ b.txt'), diff.stdout);
    assert.ok(diff.stdout.includes('@@ '), diff.stdout);
    assert.ok(diff.stdout.includes('-line2'), diff.stdout);
    assert.ok(diff.stdout.includes('+line2-changed'), diff.stdout);
    assert.ok(diff.stdout.includes('+line4'), diff.stdout);

    const fromEmpty = axis(['sync', '--diff', 'empty.txt', 'a.txt']);
    assert.equal(fromEmpty.status, 3, fromEmpty.stderr);
    assert.ok(fromEmpty.stdout.includes('@@ -0,0 +1,3 @@'), fromEmpty.stdout);

    const toEmpty = axis(['sync', '--diff', 'a.txt', 'empty.txt']);
    assert.equal(toEmpty.status, 3, toEmpty.stderr);
    assert.ok(toEmpty.stdout.includes('@@ -1,3 +0,0 @@'), toEmpty.stdout);

    fs.writeFileSync(path.join(dir, 'no-nl.txt'), 'line1\nline2\nline3', 'utf8');
    const nlOnly = axis(['sync', '--diff', 'a.txt', 'no-nl.txt']);
    assert.equal(nlOnly.status, 3, nlOnly.stderr);
    assert.ok(nlOnly.stdout.includes('\\ No newline at end of file'), nlOnly.stdout);
    assert.ok(nlOnly.stdout.includes('@@ '), nlOnly.stdout);

    const leftNoNl = axis(['sync', '--diff', 'no-nl-a.txt', 'no-nl-b.txt']);
    assert.equal(leftNoNl.status, 3, leftNoNl.stderr);
    assert.ok(leftNoNl.stdout.includes('-line2\n\\ No newline at end of file'), leftNoNl.stdout);

    const rightNoNl = axis(['sync', '--diff', 'nl-a.txt', 'nl-b.txt']);
    assert.equal(rightNoNl.status, 3, rightNoNl.stderr);
    assert.ok(rightNoNl.stdout.includes('+lineX\n\\ No newline at end of file'), rightNoNl.stdout);

    const multiHunk = axis(['sync', '--diff', 'mh-a.txt', 'mh-b.txt']);
    assert.equal(multiHunk.status, 3, multiHunk.stderr);
    assert.equal((multiHunk.stdout.match(/\\ No newline at end of file/g) || []).length, 1, multiHunk.stdout);
    const mhLines = multiHunk.stdout.split('\n');
    const mhMarker = mhLines.findIndex((l) => l === '\\ No newline at end of file');
    const mhPlus = mhLines.findIndex((l) => l === '+X14');
    assert.ok(mhMarker > mhPlus, multiHunk.stdout);
    assert.equal(mhLines[mhMarker - 1], ' L15', multiHunk.stdout);

    const suffix = axis(['sync', '--diff', 'suffix-a.txt', 'suffix-b.txt']);
    assert.equal(suffix.status, 3, suffix.stderr);
    assert.ok(suffix.stdout.includes(' line2\n\\ No newline at end of file'), suffix.stdout);
    assert.equal((suffix.stdout.match(/\\ No newline at end of file/g) || []).length, 1, suffix.stdout);

    const tailLeft = axis(['sync', '--diff', 'tail-a.txt', 'tail-b.txt']);
    assert.equal(tailLeft.status, 3, tailLeft.stderr);
    assert.equal((tailLeft.stdout.match(/\\ No newline at end of file/g) || []).length, 1, tailLeft.stdout);
    const tailLeftLines = tailLeft.stdout.split('\n');
    const tailLeftMarker = tailLeftLines.findIndex((l) => l === '\\ No newline at end of file');
    assert.equal(tailLeftLines[tailLeftMarker - 1], ' 10', tailLeft.stdout);

    const tailRight = axis(['sync', '--diff', 'tail-r-a.txt', 'tail-r-b.txt']);
    assert.equal(tailRight.status, 3, tailRight.stderr);
    assert.equal((tailRight.stdout.match(/\\ No newline at end of file/g) || []).length, 1, tailRight.stdout);
    const tailRightLines = tailRight.stdout.split('\n');
    const tailRightMarker = tailRightLines.findIndex((l) => l === '\\ No newline at end of file');
    assert.equal(tailRightLines[tailRightMarker - 1], ' 10', tailRight.stdout);

    const multi = axis(['sync', '--diff', 'multi-a.txt', 'multi-b.txt']);
    assert.equal(multi.status, 3, multi.stderr);
    assert.equal((multi.stdout.match(/^@@ /gm) || []).length, 2, multi.stdout);

    const plain = axis(['sync', 'a.txt', 'b.txt']);
    assert.equal(plain.status, 3, plain.stderr);
    assert.equal(plain.stdout.trim(), 'DIFFER');

    const trailing = axis(['sync', 'a.txt', 'b.txt', '--diff']);
    assert.equal(trailing.status, 2);
    assert.ok(trailing.stderr.includes('usage:'), trailing.stderr);

    const bogus = axis(['sync', '--bogus', 'a.txt', 'b.txt']);
    assert.equal(bogus.status, 2);
    assert.ok(bogus.stderr.includes('usage:'), bogus.stderr);
  });
});
test('axis.mjs complete handles partial plan, rollup, S brief, dry-run, and guards', () => {
  // Reject non-READY_FOR_REVIEW statuses
  for (const status of ['READY', 'IN_PROGRESS', 'DRAFT', 'DONE', 'LOCKED', 'PLANNED']) {
    const content = `# Doc\n**Status:** ${status}\n`;
    const { result, files } = runAxis(['complete', 'doc.md'], { 'doc.md': content });
    assert.equal(result.status, 2, `${status}: ${result.stderr}`);
    assert.ok(result.stderr.includes('axis: complete requires READY_FOR_REVIEW:'), result.stderr);
    assert.equal(files['doc.md'], content);
  }

  // Reject already-archived, invalid flag, brief with Plan lines, traversal link
  withAxisDir({
    'archive/old.md': '# Plan\n**Status:** READY_FOR_REVIEW\n',
    'brief-with-plan.md': '# Brief\n**Status:** READY_FOR_REVIEW\n**Plan:** p.md\n',
    'p.md': '# Plan\n**Status:** DONE\n**Brief:** brief-with-plan.md\n',
    'bad-link.md': '# Plan\n**Status:** READY_FOR_REVIEW\n**Brief:** ../evil.md\n',
  }, (dir, axis) => {
    assert.equal(axis(['complete', path.join('archive', 'missing.md')]).status, 1);
    assert.equal(axis(['complete', path.join('archive', 'old.md')]).status, 2);
    assert.equal(axis(['complete', '--dry-run', path.join('archive', 'old.md')]).status, 2);
    assert.equal(axis(['complete', 'p.md', '--dry-run']).status, 2);
    assert.equal(axis(['complete', 'brief-with-plan.md']).status, 2);
    const trav = axis(['complete', 'bad-link.md']);
    assert.equal(trav.status, 2);
    assert.ok(trav.stderr.includes('link must be a plain filename:'), trav.stderr);
  });

  // Reject missing sibling plan (exit 1) and brief not listing plan (exit 2)
  withAxisDir({
    'b-miss.md': '# Brief\n**Status:** PLANNED\n**Plan:** p-ok.md\n**Plan:** p-missing.md\n',
    'p-ok.md': '# Plan\n**Status:** READY_FOR_REVIEW\n**Brief:** b-miss.md\n',
    'b-unlisted.md': '# Brief\n**Status:** PLANNED\n**Plan:** other.md\n',
    'p-unlisted.md': '# Plan\n**Status:** READY_FOR_REVIEW\n**Brief:** b-unlisted.md\n',
    'other.md': '# Plan\n**Status:** DONE\n**Brief:** b-unlisted.md\n',
  }, (dir, axis) => {
    const miss = axis(['complete', 'p-ok.md']);
    assert.equal(miss.status, 1);
    assert.ok(miss.stderr.includes('file not found:'), miss.stderr);
    const unlisted = axis(['complete', 'p-unlisted.md']);
    assert.equal(unlisted.status, 2);
    assert.ok(unlisted.stderr.includes('does not list plan'), unlisted.stderr);
  });

  // Reject plan whose brief is not PLANNED
  withAxisDir({
    'b.md': '# Brief\n**Status:** DONE\n**Plan:** p.md\n',
    'p.md': '# Plan\n**Status:** READY_FOR_REVIEW\n**Brief:** b.md\n',
  }, (dir, axis) => {
    const res = axis(['complete', 'p.md']);
    assert.equal(res.status, 2);
    assert.ok(res.stderr.includes('axis: brief is not PLANNED:'), res.stderr);
    assert.ok(fs.readFileSync(path.join(dir, 'p.md'), 'utf8').includes('READY_FOR_REVIEW'));
    assert.ok(fs.readFileSync(path.join(dir, 'b.md'), 'utf8').includes('DONE'));
  });

  // Partial plan: non-DONE sibling remains -> set only target DONE, skip archive & collision
  const briefName = '01-2026-12-23-split-brief.md';
  const p1 = '02-2026-12-23-split-a-plan.md';
  const p2 = '02-2026-12-23-split-b-plan.md';
  withAxisDir({
    [briefName]: `# Brief\n**Status:** PLANNED\n**Plan:** ${p1}\n**Plan:** ${p2}\n`,
    [p1]: `# Plan\n**Status:** READY_FOR_REVIEW\n**Brief:** ${briefName}\n`,
    [p2]: `# Plan\n**Status:** IN_PROGRESS\n**Brief:** ${briefName}\n`,
    [path.join('archive', p2)]: '# Existing\n',
  }, (dir, axis) => {
    const dry = axis(['complete', '--dry-run', p1]);
    assert.equal(dry.status, 0, dry.stderr);
    assert.ok(dry.stdout.includes('would complete'), dry.stdout);
    assert.ok(dry.stdout.includes('brief stays PLANNED'), dry.stdout);
    assert.ok(fs.readFileSync(path.join(dir, p1), 'utf8').includes('READY_FOR_REVIEW'));

    const res = axis(['complete', p1]);
    assert.equal(res.status, 0, res.stderr);
    assert.ok(res.stdout.includes('brief stays PLANNED'), res.stdout);
    assert.ok(fs.readFileSync(path.join(dir, p1), 'utf8').includes('**Status:** DONE'));
    assert.ok(fs.readFileSync(path.join(dir, briefName), 'utf8').includes('**Status:** PLANNED'));
    assert.ok(fs.existsSync(path.join(dir, p1)));
  });

  // Rollup plan: collision blocks before any write
  withAxisDir({
    [briefName]: `# Brief\n**Status:** PLANNED\n**Plan:** ${p1}\n**Plan:** ${p2}\n`,
    [p1]: `# Plan\n**Status:** DONE\n**Brief:** ${briefName}\n`,
    [p2]: `# Plan\n**Status:** READY_FOR_REVIEW\n**Brief:** ${briefName}\n`,
    [path.join('archive', p1)]: '# Existing\n',
  }, (dir, axis) => {
    const dry = axis(['complete', '--dry-run', p2]);
    assert.equal(dry.status, 2);
    assert.ok(dry.stderr.includes('archive destination exists:'), dry.stderr);
    assert.ok(dry.stderr.includes('archived artifacts are terminal; choose a distinct dated topic'), dry.stderr);
    const res = axis(['complete', p2]);
    assert.equal(res.status, 2);
    assert.ok(res.stderr.includes('archive destination exists:'), res.stderr);
    assert.ok(fs.readFileSync(path.join(dir, p2), 'utf8').includes('READY_FOR_REVIEW'));
    assert.ok(fs.readFileSync(path.join(dir, briefName), 'utf8').includes('PLANNED'));
  });

  // Rollup plan: dry-run then complete sets DONE on plan+brief and archives all
  withAxisDir({
    [briefName]: `# Brief\n**Status:** PLANNED\n**Plan:** ${p1}\n**Plan:** ${p2}\n`,
    [p1]: `# Plan\n**Status:** DONE\n**Brief:** ${briefName}\n`,
    [p2]: `# Plan\n**Status:** READY_FOR_REVIEW\n**Brief:** ${briefName}\n`,
  }, (dir, axis) => {
    const dry = axis(['complete', '--dry-run', p2]);
    assert.equal(dry.status, 0, dry.stderr);
    assert.ok(dry.stdout.includes('would complete'), dry.stdout);
    assert.ok(dry.stdout.includes('would archive'), dry.stdout);
    assert.ok(fs.readFileSync(path.join(dir, p2), 'utf8').includes('READY_FOR_REVIEW'));
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));

    const res = axis(['complete', p2]);
    assert.equal(res.status, 0, res.stderr);
    for (const name of [briefName, p1, p2]) {
      assert.ok(!fs.existsSync(path.join(dir, name)), name);
      assert.ok(fs.readFileSync(path.join(dir, 'archive', name), 'utf8').includes('**Status:** DONE'), name);
    }
  });

  // S brief: collision blocks before any write; happy path archives with DONE
  const sBrief = '01-2026-12-23-small-brief.md';
  withAxisDir({
    [sBrief]: '# Brief\n**Status:** READY_FOR_REVIEW\n**Size:** S\n## Implementation Steps\n- x\n',
    [path.join('archive', sBrief)]: '# Existing\n',
  }, (dir, axis) => {
    const dry = axis(['complete', '--dry-run', sBrief]);
    assert.equal(dry.status, 2);
    assert.ok(dry.stderr.includes('archive destination exists:'), dry.stderr);
    const res = axis(['complete', sBrief]);
    assert.equal(res.status, 2);
    assert.ok(res.stderr.includes('archive destination exists:'), res.stderr);
    assert.ok(fs.readFileSync(path.join(dir, sBrief), 'utf8').includes('READY_FOR_REVIEW'));
  });
  withAxisDir({
    [sBrief]: '# Brief\n**Status:** READY_FOR_REVIEW\n**Size:** S\n## Implementation Steps\n- x\n',
  }, (dir, axis) => {
    const dry = axis(['complete', '--dry-run', sBrief]);
    assert.equal(dry.status, 0, dry.stderr);
    assert.ok(dry.stdout.includes('would complete'), dry.stdout);
    assert.ok(dry.stdout.includes('would archive'), dry.stdout);
    assert.ok(fs.readFileSync(path.join(dir, sBrief), 'utf8').includes('READY_FOR_REVIEW'));

    const res = axis(['complete', sBrief]);
    assert.equal(res.status, 0, res.stderr);
    assert.ok(!fs.existsSync(path.join(dir, sBrief)));
    assert.ok(fs.readFileSync(path.join(dir, 'archive', sBrief), 'utf8').includes('**Status:** DONE'));
  });
});
test('axis.mjs rejects duplicate Status lines in preamble while ignoring body Status', () => {
  const dup = '# Plan\n\n**Status:** READY\n**Status:** DRAFT\n';
  const { result, files } = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS'], { '02-2026-01-01-target-plan.md': dup });
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.includes('axis: multiple Status lines:'), result.stderr);
  assert.equal(files['02-2026-01-01-target-plan.md'], dup);

  const ok = '# Plan\n\n**Status:** READY\n\n## Notes\n\n**Status:** DRAFT\n**Status:** DONE\n';
  const okRun = runAxis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS'], { '02-2026-01-01-target-plan.md': ok });
  assert.equal(okRun.result.status, 0, okRun.result.stderr);
  assert.ok(okRun.files['02-2026-01-01-target-plan.md'].includes('**Status:** IN_PROGRESS'));
});
test('axis.mjs set-status atomic write leaves no leftover temp files', () => {
  withAxisDir({
    '02-2026-01-01-target-plan.md': statusFixture('READY'),
    '01-2026-12-23-s-brief.md': '# Brief\n**Status:** READY_FOR_REVIEW\n**Size:** S\n## Implementation Steps\n- x\n',
  }, (dir, axis) => {
    const res = axis(['set-status', '02-2026-01-01-target-plan.md', 'IN_PROGRESS']);
    assert.equal(res.status, 0, res.stderr);
    let entries = fs.readdirSync(dir);
    assert.ok(!entries.some((n) => n.endsWith('.tmp')), `leftover temp file: ${entries.join(', ')}`);
    assert.ok(fs.readFileSync(path.join(dir, '02-2026-01-01-target-plan.md'), 'utf8').includes('**Status:** IN_PROGRESS'));

    const comp = axis(['complete', '01-2026-12-23-s-brief.md']);
    assert.equal(comp.status, 0, comp.stderr);
    entries = fs.readdirSync(dir);
    assert.ok(!entries.some((n) => n.endsWith('.tmp')), `leftover temp file after complete: ${entries.join(', ')}`);
  });
});
test('axis.mjs complete rolls back plan when brief status write fails', () => {
  // shortcut: tmp ".<brief>.<pid>.<ms>.tmp" exceeds the 255-byte filename component cap even at minimum 9-byte overhead (1-digit pid/ms)
  const briefName = 'a'.repeat(240) + '-brief.md'; // 249 chars + >=9 = >=258 > 255
  const p1 = '02-2026-12-23-split-a-plan.md';
  const p2 = '02-2026-12-23-split-b-plan.md';
  const brief = `# Brief\n**Status:** PLANNED\n**Plan:** ${p1}\n**Plan:** ${p2}\n`;
  const plan1 = `# Plan\n**Status:** DONE\n**Brief:** ${briefName}\n`;
  const plan2 = `# Plan\n**Status:** READY_FOR_REVIEW\n**Brief:** ${briefName}\n`;
  withAxisDir({
    [briefName]: brief,
    [p1]: plan1,
    [p2]: plan2,
  }, (dir, axis) => {
    const original = fs.readFileSync(path.join(dir, p2));
    const res = axis(['complete', p2]);
    assert.equal(res.status, 1, res.stderr);
    assert.ok(res.stderr.includes('axis: complete failed ('), res.stderr);
    assert.ok(res.stderr.includes(`failed to restore: ${briefName}`), res.stderr);
    assert.deepEqual(fs.readFileSync(path.join(dir, p2)), original);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    const entries = fs.readdirSync(dir);
    assert.ok(!entries.some((n) => n.endsWith('.tmp')), `leftover temp file: ${entries.join(', ')}`);
  });
});
test('axis.mjs complete restores both status writes when archive creation fails', () => {
  const briefName = '01-2026-12-23-split-brief.md';
  const p1 = '02-2026-12-23-split-a-plan.md';
  const p2 = '02-2026-12-23-split-b-plan.md';
  const brief = `# Brief\n**Status:** PLANNED\n**Plan:** ${p1}\n**Plan:** ${p2}\n`;
  const plan1 = `# Plan\n**Status:** DONE\n**Brief:** ${briefName}\n`;
  const plan2 = `# Plan\n**Status:** READY_FOR_REVIEW\n**Brief:** ${briefName}\n`;
  withAxisDir({
    [briefName]: brief,
    [p1]: plan1,
    [p2]: plan2,
    // existsSync(archive/<name>) is false, so dry-run passes; mkdirSync fails after both status writes
    archive: 'blocking file',
  }, (dir, axis) => {
    const res = axis(['complete', p2]);
    assert.equal(res.status, 1, res.stderr);
    assert.ok(res.stderr.includes('restored 2 status write(s)'), res.stderr);
    assert.equal(fs.readFileSync(path.join(dir, p2), 'utf8'), plan2);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    const entries = fs.readdirSync(dir);
    assert.ok(!entries.some((n) => n.endsWith('.tmp')), `leftover temp file: ${entries.join(', ')}`);
  });
});
test('axis.mjs complete rolls back moves when a later archive rename fails', async () => {
  if (process.platform !== 'win32') return;
  const briefName = '01-2026-12-23-roll-brief.md';
  const target = '02-2026-12-23-roll-a-plan.md';
  const sibling = '02-2026-12-23-roll-b-plan.md';
  const brief = `# Brief\n**Status:** PLANNED\n**Plan:** ${target}\n**Plan:** ${sibling}\n`;
  const targetText = `# Plan\n**Status:** READY_FOR_REVIEW\n**Brief:** ${briefName}\n`;
  const siblingText = `# Plan\n**Status:** DONE\n**Brief:** ${briefName}\n`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-mjs-test-'));
  let child;
  try {
    const scriptPath = path.join(dir, 'axis.mjs');
    fs.writeFileSync(scriptPath, fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'axis.mjs'), 'utf8'), 'utf8');
    fs.writeFileSync(path.join(dir, briefName), brief, 'utf8');
    fs.writeFileSync(path.join(dir, target), targetText, 'utf8');
    fs.writeFileSync(path.join(dir, sibling), siblingText, 'utf8');
    const lockPath = path.join(dir, 'lock.ps1');
    fs.writeFileSync(lockPath, [
      'param([string]$Target, [string]$Ready)',
      "$s = [System.IO.FileStream]::new($Target, 'Open', 'Read', 'Read')",
      "Set-Content -Path $Ready -Value 'ready'",
      'Start-Sleep -Seconds 60',
      '$s.Close()',
    ].join('\n'), 'utf8');
    const ready = path.join(dir, 'ready.txt');
    child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', lockPath, path.join(dir, sibling), ready], { stdio: 'ignore' });
    for (let i = 0; i < 300 && !fs.existsSync(ready); i++) await new Promise((r) => setTimeout(r, 100));
    assert.ok(fs.existsSync(ready), 'helper did not signal ready in time');
    const result = spawnSync(process.execPath, [scriptPath, 'complete', target], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stderr.includes('axis: complete failed (axis: archive failed'), result.stderr);
    assert.ok(result.stderr.includes('rolled back 2 file(s)'), result.stderr);
    assert.equal(fs.readFileSync(path.join(dir, target), 'utf8'), targetText);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    assert.equal(fs.readFileSync(path.join(dir, sibling), 'utf8'), siblingText);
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
test('axis.mjs complete reports uniform failure on partial-branch status write error', () => {
  // shortcut: tmp ".<plan>.<pid>.<ms>.tmp" exceeds the 255-byte filename component cap even at minimum 9-byte overhead (1-digit pid/ms)
  const planName = '02-2026-12-23-' + 'a'.repeat(227) + '-plan.md'; // 249 chars + >=9 = >=258 > 255
  const briefName = '01-2026-12-23-partial-brief.md';
  const sibling = '02-2026-12-23-partial-draft-plan.md';
  const brief = `# Brief\n**Status:** PLANNED\n**Plan:** ${planName}\n**Plan:** ${sibling}\n`;
  const plan = `# Plan\n**Status:** READY_FOR_REVIEW\n**Brief:** ${briefName}\n`;
  const siblingText = `# Plan\n**Status:** DRAFT\n**Brief:** ${briefName}\n`;
  withAxisDir({
    [briefName]: brief,
    [planName]: plan,
    [sibling]: siblingText,
  }, (dir, axis) => {
    const res = axis(['complete', planName]);
    assert.equal(res.status, 1, res.stderr);
    assert.ok(res.stderr.startsWith('axis: complete failed ('), res.stderr);
    assert.ok(res.stderr.includes(`failed to restore: ${planName}`), res.stderr);
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
    assert.equal(fs.readFileSync(path.join(dir, briefName), 'utf8'), brief);
    const entries = fs.readdirSync(dir);
    assert.ok(!entries.some((n) => n.endsWith('.tmp')), `leftover temp file: ${entries.join(', ')}`);
  });
});
test('axis.mjs complete rejects self-referencing plan brief', () => {
  const name = 'p.md';
  const plan = '# Plan\n\n**Status:** READY_FOR_REVIEW\n**Brief:** p.md\n**Plan:** p.md\n';
  withAxisDir({ [name]: plan }, (dir, axis) => {
    const result = axis(['complete', name]);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes('brief is not PLANNED'), result.stderr);
    assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), plan);
    assert.ok(!fs.existsSync(path.join(dir, 'archive')));
  });
});
test('axis.mjs allows ..notes.md inside workDir and rejects escaping symlinks', () => {
  withAxisDir({
    '..notes.md': '# Brief\n**Status:** DONE\n**Plan:** p-dot.md\n',
    'p-dot.md': '# Plan\n**Status:** DONE\n**Brief:** ..notes.md\n',
  }, (dir, axis) => {
    const dotArch = axis(['archive', 'p-dot.md']);
    assert.equal(dotArch.status, 0, dotArch.stderr);
    assert.ok(fs.existsSync(path.join(dir, 'archive', '..notes.md')));
  });
  withAxisDir({
    'outside.md': '# Outside\n**Status:** DONE\n**Plan:** p.md\n',
    'work/real-brief.md': '# Brief\n**Status:** DONE\n**Plan:** p-in.md\n',
    'work/p-in.md': '# Plan\n**Status:** DONE\n**Brief:** in-link.md\n',
    'work/p.md': '# Plan\n**Status:** DONE\n**Brief:** link-brief.md\n',
    'work/c.md': '# Plan\n**Status:** READY_FOR_REVIEW\n**Brief:** link-brief.md\n',
    'work/d.md': '# Plan\n**Status:** READY\n**Depends-On:** link-brief.md\n',
  }, (workDir, axis) => {
    const outside = path.join(path.dirname(workDir), 'outside.md');
    const link = path.join(workDir, 'link-brief.md');
    const inLink = path.join(workDir, 'in-link.md');
    try {
      fs.symlinkSync(outside, link, 'file');
      fs.symlinkSync(path.join(workDir, 'real-brief.md'), inLink, 'file');
    } catch {
      return; // symlink creation unsupported on this host
    }
    const arch = axis(['archive', 'p.md']);
    assert.equal(arch.status, 2, arch.stderr);
    assert.ok(arch.stderr.includes('axis: link escapes work dir:'), arch.stderr);
    const comp = axis(['complete', 'c.md']);
    assert.equal(comp.status, 2, comp.stderr);
    assert.ok(comp.stderr.includes('axis: link escapes work dir:'), comp.stderr);
    const deps = axis(['check-deps', 'd.md']);
    assert.equal(deps.status, 2, deps.stderr);
    assert.ok(deps.stderr.includes('axis: link escapes work dir:'), deps.stderr);
    const inArch = axis(['archive', '--dry-run', 'p-in.md']);
    assert.equal(inArch.status, 0, inArch.stderr);
  }, { cwdSubdir: 'work' });
});

function selectFixture() {
  return {
    '01-2026-01-01-locked-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** L\n',
    '01-2026-01-01-locked-second-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** L\n',
    '01-2026-01-01-planned-brief.md': '# Brief\n**Status:** PLANNED\n**Plan:** 02-2026-01-01-ready-plan.md\n**Plan:** 02-2026-01-01-blocked-plan.md\n',
    '02-2026-01-01-ready-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-planned-brief.md\n',
    '01-2026-01-01-s-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** S\n## Implementation Steps\n- x\n',
    '02-2026-01-01-draft-plan.md': '# Plan\n**Status:** DRAFT\n',
    '02-2026-01-01-rfr-plan.md': '# Plan\n**Status:** READY_FOR_REVIEW\n',
    '01-2026-01-01-s-rfr-brief.md': '# Brief\n**Status:** READY_FOR_REVIEW\n**Size:** S\n## Implementation Steps\n- x\n',
    '02-2026-01-01-markerless-plan.md': '# Plan\n**Status:** IN_PROGRESS\n',
    '02-2026-01-01-wip-plan.md': '# Plan\n**Status:** IN_PROGRESS\n**Implementation started from:** READY\n',
    '01-2026-01-01-wip-s-brief.md': '# Brief\n**Status:** IN_PROGRESS\n**Size:** S\n## Implementation Steps\n- x\n',
    '01-2026-01-01-wip-brief.md': '# Brief\n**Status:** IN_PROGRESS\n',
    '02-2026-01-01-blocked-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-planned-brief.md\n**Depends-On:** 02-2026-01-01-draft-plan.md\n',
    '02-2026-01-01-stale-resolve-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-locked-brief.md\n',
    '02-2026-01-01-stale-grill-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-missing-brief.md\n',
  };
}

test('axis.mjs locate --json resolves single axis root, workDir, and preferences', () => {
  const context = '# AXIS Context\n\nWork Dir: relative/work\n\n## Preferences\n- **review-scope:** working-tree\n- **commit:** commit-push\n- **commit:** never\n\n## ADR Index\n';
  withAxisDir({ '.axis/context.md': context }, (dir, axis) => {
    const r = axis(['locate', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    assert.equal(r.stdout.trim().split('\n').length, 1);
    assert.deepEqual(JSON.parse(r.stdout), {
      matches: [path.resolve(dir)],
      axisRoot: path.resolve(dir),
      workDir: path.resolve(dir, 'relative', 'work'),
      preferences: { 'review-scope': 'working-tree', commit: 'commit-push' },
      preferencesPresent: true,
    });
  });
});

test('axis.mjs locate --json finds ancestor from nested cwd and handles Work Dir variants', () => {
  withAxisDir({ '.axis/context.md': '# Context\n\nWork Dir: .axis/custom\n' }, (nested, axis) => {
    const root = path.resolve(nested, '..', '..');
    const r = axis(['locate', '--json']);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.deepEqual(out, {
      matches: [root],
      axisRoot: root,
      workDir: path.resolve(root, '.axis/custom'),
      preferences: {},
      preferencesPresent: false,
    });
  }, { cwdSubdir: 'sub/deep' });
  withAxisDir({ '.axis/context.md': '# Context\n\n## Preferences\n\n## ADR Index\n' }, (dir, axis) => {
    const r = axis(['locate', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.workDir, path.join(dir, '.axis', 'work'));
    assert.deepEqual(out.preferences, {});
    assert.equal(out.preferencesPresent, true);
  });
  withAxisDir({ '.axis/context.md': '# Context\n' }, (dir, axis) => {
    fs.writeFileSync(path.join(dir, '.axis', 'context.md'), `# Context\n\nWork Dir: ${path.join(dir, 'absolute-work')}\n`);
    const out = JSON.parse(axis(['locate', '--json', dir]).stdout);
    assert.equal(out.workDir, path.join(dir, 'absolute-work'));
  });
});

test('axis.mjs locate --json orders matches self before ancestor before sorted child repos', () => {
  withAxisDir({
    '.axis/context.md': '# Root\n',
    'repo/.axis/context.md': '# Repo\n\nWork Dir: .axis/work\n',
    'repo/child-b/.git/config': 'gitdir: x\n',
    'repo/child-b/.axis/context.md': '# Child B\n',
    'repo/child-a/.git': 'gitdir: x\n',
    'repo/child-a/.axis/context.md': '# Child A\n',
    'repo/not-a-repo/.axis/context.md': '# Not repo\n',
    'repo/no-context/.git': 'gitdir: x\n',
  }, (dir, axis) => {
    const repo = path.resolve(dir, 'repo');
    const r = axis(['locate', '--json', repo]);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.deepEqual(out.matches, [repo, path.resolve(dir), path.resolve(repo, 'child-a'), path.resolve(repo, 'child-b')]);
    assert.equal(out.axisRoot, null);
    assert.equal(out.workDir, null);
    assert.deepEqual(out.preferences, {});
    assert.equal(out.preferencesPresent, false);
  });
});

test('axis.mjs locate --json handles zero matches, missing start dir, and usage errors', () => {
  withAxisDir({}, (dir, axis) => {
    const zero = axis(['locate', '--json', dir]);
    assert.equal(zero.status, 1);
    assert.equal(zero.stderr, '');
    assert.deepEqual(JSON.parse(zero.stdout), {
      matches: [],
      axisRoot: null,
      workDir: null,
      preferences: {},
      preferencesPresent: false,
    });
    const missing = axis(['locate', '--json', path.join(dir, 'nope')]);
    assert.equal(missing.status, 1);
    assert.equal(missing.stdout, '');
    assert.ok(missing.stderr.includes('axis: locate start dir not found:'), missing.stderr);
    const noJson = axis(['locate', dir]);
    assert.equal(noJson.status, 2);
    assert.equal(noJson.stdout, '');
    assert.ok(noJson.stderr.startsWith('axis: usage:'), noJson.stderr);
    const bogus = axis(['locate', '--json', '--bogus']);
    assert.equal(bogus.status, 2);
    assert.equal(bogus.stdout, '');
    assert.ok(bogus.stderr.startsWith('axis: usage:'), bogus.stderr);
    for (const args of [['locate', '--json', '-x'], ['locate', '-j', dir]]) {
      const r = axis(args);
      assert.equal(r.status, 2, args.join(' '));
      assert.equal(r.stdout, '');
      assert.ok(r.stderr.startsWith('axis: usage:'), r.stderr);
    }
  });
});

test('axis.mjs select --json derives skill pools and non-explicit decisions', () => {
  withAxisDir(selectFixture(), (dir, axis) => {
    const read = (args) => {
      const r = axis(['select', '--json', ...args]);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr, '');
      return JSON.parse(r.stdout);
    };
    const rec = (name, kind, eligible, reason, next) => ({ name, kind, eligible, reason, next, path: path.resolve(dir, name) });
    const plan = read(['plan', dir]);
    assert.equal(plan.skill, 'plan');
    assert.equal(plan.action, 'ask');
    assert.deepEqual(plan.pool, [
      rec('01-2026-01-01-locked-brief.md', 'LOCKED_BRIEF', true, 'LOCKED brief without Plan lines', '/ax-plan 01-2026-01-01-locked-brief.md'),
      rec('01-2026-01-01-locked-second-brief.md', 'LOCKED_BRIEF', true, 'LOCKED brief without Plan lines', '/ax-plan 01-2026-01-01-locked-second-brief.md'),
    ]);
    assert.deepEqual(plan.planned, []);
    assert.deepEqual(plan.recovery, []);
    const resolve = read(['resolve', dir]);
    assert.equal(resolve.action, 'auto-select');
    assert.deepEqual(resolve.pool, [rec('02-2026-01-01-draft-plan.md', 'DRAFT_PLAN', true, 'DRAFT plan', '/ax-resolve 02-2026-01-01-draft-plan.md')]);
    const code = read(['code', dir]);
    assert.equal(code.action, 'route');
    assert.equal(code.route, 'recovery-only');
    assert.deepEqual(code.pool, [
      rec('01-2026-01-01-s-brief.md', 'LOCKED_S_BRIEF', true, 'LOCKED S brief with Implementation Steps', '/ax-code 01-2026-01-01-s-brief.md'),
      rec('02-2026-01-01-ready-plan.md', 'READY_PLAN', true, 'READY plan, Depends-On prerequisites DONE', '/ax-code 02-2026-01-01-ready-plan.md'),
    ]);
    assert.equal(code.pool.every((r) => !('needsGitCheck' in r)), true);
    assert.deepEqual(code.recovery.map((r) => [r.name, r.kind, r.needsGitCheck]), [
      ['01-2026-01-01-wip-brief.md', 'IN_PROGRESS_BRIEF', true],
      ['01-2026-01-01-wip-s-brief.md', 'IN_PROGRESS_S_BRIEF', true],
      ['02-2026-01-01-markerless-plan.md', 'MARKERLESS_IN_PROGRESS', true],
      ['02-2026-01-01-wip-plan.md', 'IN_PROGRESS_PLAN', true],
    ]);
    const review = read(['review', dir]);
    assert.equal(review.action, 'ask');
    assert.deepEqual(review.pool, [
      rec('01-2026-01-01-s-rfr-brief.md', 'READY_FOR_REVIEW_S_BRIEF', true, 'READY_FOR_REVIEW S brief awaiting ax-review', '/ax-review 01-2026-01-01-s-rfr-brief.md'),
      rec('02-2026-01-01-rfr-plan.md', 'READY_FOR_REVIEW_PLAN', true, 'READY_FOR_REVIEW plan awaiting ax-review', '/ax-review 02-2026-01-01-rfr-plan.md'),
    ]);
  });
});

test('axis.mjs select --json accepts documented ax- skill forms', () => {
  withAxisDir(selectFixture(), (dir, axis) => {
    const read = (args) => {
      const r = axis(['select', '--json', ...args]);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr, '');
      return JSON.parse(r.stdout);
    };
    for (const [prefixed, plain] of [['ax-plan', 'plan'], ['ax-resolve', 'resolve'], ['ax-code', 'code'], ['ax-review', 'review']]) {
      const got = read([prefixed, dir]);
      assert.equal(got.skill, plain);
      assert.deepEqual(got, read([plain, dir]));
    }
    for (const name of ['ax-foo', 'ax-']) {
      const r = axis(['select', '--json', name, dir]);
      assert.equal(r.status, 2, name);
      assert.ok(r.stderr.startsWith('axis: usage:'), r.stderr);
    }
    const explicit = read(['ax-plan', dir, '01-2026-01-01-locked-brief.md']);
    assert.deepEqual(explicit, read(['plan', dir, '01-2026-01-01-locked-brief.md']));
    assert.equal(explicit.action, 'proceed');
  });
});

test('axis.mjs select --json covers zero-pool routes and recovery', () => {
  withAxisDir({
    '01-2026-01-01-planned-brief.md': '# Brief\n**Status:** PLANNED\n',
    '02-2026-01-01-rfr-plan.md': '# Plan\n**Status:** READY_FOR_REVIEW\n',
  }, (dir, axis) => {
    const read = (args) => {
      const r = axis(['select', '--json', ...args]);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr, '');
      return JSON.parse(r.stdout);
    };
    const plan = read(['plan', dir]);
    assert.equal(plan.action, 'route');
    assert.equal(plan.route, 'list-planned');
    assert.deepEqual(plan.planned.map((r) => r.name), ['01-2026-01-01-planned-brief.md']);
    assert.equal(plan.planned[0].path, path.resolve(dir, '01-2026-01-01-planned-brief.md'));
    const reviewRoute = read(['resolve', dir]);
    assert.equal(reviewRoute.action, 'route');
    assert.equal(reviewRoute.route, '/ax-review');
  });
  withAxisDir({}, (dir, axis) => {
    const r = axis(['select', '--json', 'resolve', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    const out = JSON.parse(r.stdout);
    assert.equal(out.action, 'route');
    assert.equal(out.route, '/ax-plan');
    assert.deepEqual(out.repair, []);
  });
  withAxisDir({ '02-2026-01-01-draft-plan.md': '# Plan\n**Status:** DRAFT\n' }, (dir, axis) => {
    const codeRun = axis(['select', '--json', 'code', dir]);
    assert.equal(codeRun.status, 0, codeRun.stderr);
    assert.equal(codeRun.stderr, '');
    const code = JSON.parse(codeRun.stdout);
    assert.equal(code.action, 'route');
    assert.equal(code.route, 'empty-records');
    assert.deepEqual(code.recovery, []);
    const reviewRun = axis(['select', '--json', 'review', dir]);
    assert.equal(reviewRun.status, 0, reviewRun.stderr);
    assert.equal(reviewRun.stderr, '');
    const review = JSON.parse(reviewRun.stdout);
    assert.equal(review.action, 'route');
    assert.equal(review.route, 'review-zero-pool');
    assert.deepEqual(review.recovery.map((r) => r.name), ['02-2026-01-01-draft-plan.md']);
    assert.equal(review.recovery[0].needsGitCheck, true);
  });
});

test('axis.mjs select code empty-records carries candidates, review recovery follows tier order, resolve admits UNREADABLE_ENTRY', () => {
  withAxisDir({ '01-2026-01-01-locked-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** L\n' }, (dir, axis) => {
    const r = axis(['select', '--json', 'code', dir]);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.route, 'empty-records');
    assert.equal(out.candidates.length, 1);
    assert.equal(out.candidates[0].kind, 'LOCKED_BRIEF');
  });
  withAxisDir({
    '01-2026-01-01-a-brief.md': '# Brief\n**Status:** IN_PROGRESS\n**Size:** L\n',
    '02-2026-01-01-b-plan.md': '# Plan\n**Status:** DRAFT\n',
    '01-2026-01-01-c-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** L\n',
  }, (dir, axis) => {
    const r = axis(['select', '--json', 'review', dir]);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.route, 'review-zero-pool');
    assert.deepEqual(out.recovery.map((x) => x.name), ['01-2026-01-01-a-brief.md', '02-2026-01-01-b-plan.md', '01-2026-01-01-c-brief.md']);
  });
  withAxisDir({ '01-2026-01-01-dup-brief.md': '# Brief\n\n**Status:** LOCKED\n**Status:** DRAFT\n' }, (dir, axis) => {
    const r = axis(['select', '--json', 'resolve', dir, '01-2026-01-01-dup-brief.md']);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.action, 'admitted-repair-only');
    assert.equal(out.explicit.kind, 'UNREADABLE_ENTRY');
  });
});

test('axis.mjs NEXT_TIER_ORDER mirrors next tiers bucket order', () => {
  const src = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'axis.mjs'), 'utf8');
  const declared = [...src.match(/const NEXT_TIER_ORDER = \[([^\]]+)\]/)[1].matchAll(/'([A-Za-z]+)'/g)].map((m) => m[1]);
  const tiersStart = src.indexOf('const tiers = [');
  const tiersBlock = src.slice(tiersStart, src.indexOf('const hit =', tiersStart));
  const tiered = [...tiersBlock.matchAll(/nextBuckets\.([A-Za-z]+)/g)].map((m) => m[1]);
  assert.deepEqual(declared, tiered);
});

test('axis.mjs prototype status names fail cleanly and resolve zero-pool routes repair-only', () => {
  const brief = '01-2026-01-01-proto-brief.md';
  const fixture = '# Brief\n**Status:** constructor\n';
  const bad = runAxis(['set-status', brief, 'LOCKED'], { [brief]: fixture });
  assert.equal(bad.result.status, 2, bad.result.stderr);
  assert.ok(bad.result.stderr.includes('legal targets: none'), bad.result.stderr);
  assert.equal(bad.files[brief], fixture);
  withAxisDir({}, (dir, axis) => {
    const usage = axis(['select', '--json', 'toString', dir]);
    assert.equal(usage.status, 2);
    assert.ok(usage.stderr.startsWith('axis: usage:'), usage.stderr);
  });
  withAxisDir({ '01-2026-01-01-dup-brief.md': '# Brief\n\n**Status:** LOCKED\n**Status:** DRAFT\n' }, (dir, axis) => {
    const r = axis(['select', '--json', 'resolve', dir]);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.route, 'repair-only');
    assert.equal(out.repair.length, 1);
    assert.equal(out.repair[0].kind, 'UNREADABLE_ENTRY');
    assert.equal(out.repair[0].path, path.resolve(dir, '01-2026-01-01-dup-brief.md'));
  });
  withAxisDir({
    '01-2026-01-01-dup-brief.md': '# Brief\n\n**Status:** LOCKED\n**Status:** DRAFT\n',
    '02-2026-01-01-rfr-plan.md': '# Plan\n**Status:** READY_FOR_REVIEW\n',
  }, (dir, axis) => {
    const r = axis(['select', '--json', 'resolve', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).route, '/ax-review');
  });
});

test('axis.mjs surfaces READY_FOR_REVIEW S brief missing Implementation Steps', () => {
  const sMissing = '01-2026-01-01-s-missing-steps-brief.md';
  const fixtures = {
    [sMissing]: '# Brief\n**Status:** READY_FOR_REVIEW\n**Size:** S\n',
  };
  withAxisDir(fixtures, (dir, axis) => {
    const r = axis(['discover', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    const records = JSON.parse(r.stdout);
    const missing = records.find((x) => x.name === sMissing);
    assert.ok(missing, r.stdout);
    assert.equal(missing.kind, 'READY_FOR_REVIEW_S_BRIEF_MISSING_STEPS');
    assert.equal(missing.eligible, false);
    assert.equal(missing.reason, 'READY_FOR_REVIEW S brief missing ## Implementation Steps');
    assert.equal(missing.next, `/ax-grill ${sMissing}`);

    const sel = axis(['select', '--json', 'review', dir, sMissing]);
    assert.equal(sel.status, 0, sel.stderr);
    const selOut = JSON.parse(sel.stdout);
    assert.equal(selOut.action, 'stop');
    assert.equal(selOut.route, `/ax-grill ${sMissing}`);
    assert.ok(selOut.reason.includes('missing ## Implementation Steps'), sel.stdout);
    assert.equal(fs.readFileSync(path.join(dir, sMissing), 'utf8'), fixtures[sMissing]);

    const poolRun = axis(['select', '--json', 'review', dir]);
    assert.equal(poolRun.status, 0, poolRun.stderr);
    const poolOut = JSON.parse(poolRun.stdout);
    assert.ok(!poolOut.pool.some((x) => x.name === sMissing), poolRun.stdout);
    assert.equal(poolOut.route, 'review-zero-pool');
    assert.ok(poolOut.recovery.some((x) => x.name === sMissing && x.kind === 'READY_FOR_REVIEW_S_BRIEF_MISSING_STEPS'), poolRun.stdout);

    for (const skill of ['plan', 'resolve', 'code']) {
      const otherRun = axis(['select', '--json', skill, dir]);
      assert.equal(otherRun.status, 0, otherRun.stderr);
      const otherOut = JSON.parse(otherRun.stdout);
      assert.ok(!otherOut.pool.some((x) => x.name === sMissing), `${skill}: ${otherRun.stdout}`);
    }
  });
});

test('axis.mjs select --json accepts in-work symlink alias and rejects outside symlink alias', () => {
  const brief = '01-2026-01-01-sym-brief.md';
  const plan = '02-2026-01-01-sym-plan.md';
  withAxisDir({
    'outside.md': '# Outside\n**Status:** DONE\n',
    [`work/${brief}`]: `# Brief\n**Status:** PLANNED\n**Plan:** ${plan}\n`,
    [`work/${plan}`]: `# Plan\n**Status:** READY\n**Brief:** ${brief}\n`,
  }, (workDir, axis) => {
    try {
      fs.symlinkSync(path.join(workDir, plan), path.join(workDir, 'alias.md'), 'file');
      fs.symlinkSync(path.join(path.dirname(workDir), 'outside.md'), path.join(workDir, 'alias-out.md'), 'file');
    } catch {
      return; // symlink creation unsupported on this host
    }
    const r = axis(['select', '--json', 'code', workDir, 'alias.md']);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.action, 'proceed');
    assert.equal(out.explicit.name, plan);
    const ro = axis(['select', '--json', 'code', workDir, 'alias-out.md']);
    assert.equal(ro.status, 0, ro.stderr);
    const outO = JSON.parse(ro.stdout);
    assert.equal(outO.action, 'stop');
    assert.equal(outO.explicitError, 'explicit selection outside work dir: alias-out.md');
  }, { cwdSubdir: 'work' });
});

test('axis.mjs select --json matches explicit plan through symlinked work dir path', () => {
  const brief = '01-2026-01-01-symdir-brief.md';
  const plan = '02-2026-01-01-symdir-plan.md';
  withAxisDir({
    [`work/${brief}`]: `# Brief\n**Status:** PLANNED\n**Plan:** ${plan}\n`,
    [`work/${plan}`]: `# Plan\n**Status:** READY\n**Brief:** ${brief}\n`,
  }, (workDir, axis) => {
    const root = path.dirname(workDir);
    const dirLink = path.join(root, 'dirlink');
    try {
      fs.symlinkSync(workDir, dirLink, 'dir');
    } catch {
      return; // symlink creation unsupported on this host
    }
    const r = axis(['select', '--json', 'code', dirLink, plan]);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.action, 'proceed');
    assert.equal(out.explicit.name, plan);
  }, { cwdSubdir: 'work' });
});

test('axis.mjs plain discover and next surface READY_FOR_REVIEW S brief missing Implementation Steps', () => {
  const sMissing = '01-2026-01-01-s-missing-steps-brief.md';
  withAxisDir({ [sMissing]: '# Brief\n**Status:** READY_FOR_REVIEW\n**Size:** S\n' }, (dir, axis) => {
    const disc = axis(['discover', dir]);
    assert.equal(disc.status, 0, disc.stderr);
    assert.equal(disc.stdout.trim(), `READY_FOR_REVIEW_S_BRIEF_MISSING_STEPS: ${sMissing} (READY_FOR_REVIEW S brief missing ## Implementation Steps)`);
    const discJson = axis(['discover', '--json', dir]);
    assert.equal(discJson.status, 0, discJson.stderr);
    assert.deepEqual(JSON.parse(discJson.stdout).find((x) => x.name === sMissing), {
      name: sMissing,
      kind: 'READY_FOR_REVIEW_S_BRIEF_MISSING_STEPS',
      eligible: false,
      reason: 'READY_FOR_REVIEW S brief missing ## Implementation Steps',
      next: `/ax-grill ${sMissing}`,
    });
    const nextPlain = axis(['next', dir]);
    assert.equal(nextPlain.status, 0, nextPlain.stderr);
    assert.equal(nextPlain.stdout.trim(), `Next: /ax-grill\n${sMissing}`);
    const nextJson = axis(['next', '--json', dir]);
    assert.equal(nextJson.status, 0, nextJson.stderr);
    const rec = JSON.parse(nextJson.stdout);
    assert.equal(rec.kind, 'READY_FOR_REVIEW_S_BRIEF_MISSING_STEPS');
    assert.equal(rec.tier, '/ax-grill');
    assert.equal(rec.next, `/ax-grill ${sMissing}`);
  });
});

test('axis.mjs keeps LOCKED S brief missing Implementation Steps as LOCKED_BRIEF', () => {
  const sLocked = '01-2026-01-01-s-locked-brief.md';
  withAxisDir({ [sLocked]: '# Brief\n**Status:** LOCKED\n**Size:** S\n' }, (dir, axis) => {
    const r = axis(['discover', '--json', dir]);
    assert.equal(r.status, 0, r.stderr);
    const records = JSON.parse(r.stdout);
    const locked = records.find((x) => x.name === sLocked);
    assert.ok(locked, r.stdout);
    assert.equal(locked.kind, 'LOCKED_BRIEF');
    assert.equal(locked.eligible, true);
    assert.equal(locked.next, `/ax-plan ${sLocked}`);
  });
});

test('axis.mjs select --json routes code recovery-only when pool empty and recovery exists', () => {
  withAxisDir({ '02-2026-01-01-started-plan.md': '# Plan\n**Status:** IN_PROGRESS\n' }, (dir, axis) => {
    const r = axis(['select', '--json', 'code', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    const out = JSON.parse(r.stdout);
    assert.equal(out.action, 'route');
    assert.equal(out.route, 'recovery-only');
    assert.equal(out.recovery.length, 1);
    assert.equal(out.recovery[0].name, '02-2026-01-01-started-plan.md');
    assert.equal(out.recovery[0].kind, 'MARKERLESS_IN_PROGRESS');
    assert.equal(out.recovery[0].needsGitCheck, true);
  });
  withAxisDir({ '02-2026-01-01-started-plan.md': '# Plan\n**Status:** IN_PROGRESS\n**Implementation started from:** READY\n' }, (dir, axis) => {
    const r = axis(['select', '--json', 'code', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    const out = JSON.parse(r.stdout);
    assert.equal(out.action, 'route');
    assert.equal(out.route, 'recovery-only');
    assert.equal(out.recovery[0].kind, 'IN_PROGRESS_PLAN');
  });
});

test('axis.mjs select --json arg-less keeps pool priority when only IN_PROGRESS_PLAN recovery exists', () => {
  const base = {
    '01-2026-01-01-planned-brief.md': '# Brief\n**Status:** PLANNED\n**Plan:** 02-2026-01-01-ready-plan.md\n',
    '02-2026-01-01-ready-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-planned-brief.md\n',
    '02-2026-01-01-wip-plan.md': '# Plan\n**Status:** IN_PROGRESS\n**Implementation started from:** READY\n',
  };
  withAxisDir(base, (dir, axis) => {
    const r = axis(['select', '--json', 'code', dir]);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.pool.length, 1);
    assert.equal(out.recovery.length, 1);
    assert.equal(out.recovery[0].kind, 'IN_PROGRESS_PLAN');
    assert.equal(out.action, 'auto-select');
  });
  withAxisDir({
    ...base,
    '01-2026-01-01-planned-second-brief.md': '# Brief\n**Status:** PLANNED\n**Plan:** 02-2026-01-01-ready-second-plan.md\n',
    '02-2026-01-01-ready-second-plan.md': '# Plan\n**Status:** READY\n**Brief:** 01-2026-01-01-planned-second-brief.md\n',
  }, (dir, axis) => {
    const r = axis(['select', '--json', 'code', dir]);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.pool.length, 2);
    assert.equal(out.action, 'ask');
  });
});

test('axis.mjs select --json handles explicit matches, special routes, and explicit errors', () => {
  withAxisDir({ ...selectFixture(), 'notes.md': '# Notes\n', '02-2026-01-01-statusless.md': '# Plan\nno status\n' }, (dir, axis) => {
    const read = (args) => {
      const r = axis(['select', '--json', ...args]);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr, '');
      return JSON.parse(r.stdout);
    };
    const planProceed = read(['plan', dir, '01-2026-01-01-locked-brief.md']);
    assert.equal(planProceed.action, 'proceed');
    assert.equal(planProceed.explicit.name, '01-2026-01-01-locked-brief.md');
    assert.equal(planProceed.explicit.path, path.resolve(dir, '01-2026-01-01-locked-brief.md'));
    const planPlanned = read(['plan', dir, '01-2026-01-01-planned-brief.md']);
    assert.equal(planPlanned.action, 'proceed');
    const resolveBlocked = read(['resolve', dir, '02-2026-01-01-blocked-plan.md']);
    assert.equal(resolveBlocked.action, 'admitted-repair-only');
    const resolveStale = read(['resolve', dir, '02-2026-01-01-stale-resolve-plan.md']);
    assert.equal(resolveStale.action, 'admitted-repair-only');
    const resolveGrill = read(['resolve', dir, '02-2026-01-01-stale-grill-plan.md']);
    assert.equal(resolveGrill.action, 'route');
    assert.equal(resolveGrill.route, '/ax-grill');
    const codeBlocked = read(['code', dir, '02-2026-01-01-blocked-plan.md']);
    assert.equal(codeBlocked.action, 'route');
    assert.equal(codeBlocked.route, '/ax-resolve 02-2026-01-01-draft-plan.md');
    const reviewLocked = read(['review', dir, '01-2026-01-01-s-brief.md']);
    assert.equal(reviewLocked.action, 'route');
    assert.equal(reviewLocked.route, '/ax-code');
    const reviewReady = read(['review', dir, '02-2026-01-01-ready-plan.md']);
    assert.equal(reviewReady.action, 'proceed');
    assert.equal(reviewReady.reason, 'inspection-mode');
    const codeMarkerless = read(['code', dir, '02-2026-01-01-markerless-plan.md']);
    assert.equal(codeMarkerless.action, 'route');
    assert.equal(codeMarkerless.route, 'recovery-only');
    assert.equal(codeMarkerless.explicit.kind, 'MARKERLESS_IN_PROGRESS');
    assert.equal(codeMarkerless.explicitError, null);
    for (const [name, kind] of [['01-2026-01-01-wip-s-brief.md', 'IN_PROGRESS_S_BRIEF'], ['01-2026-01-01-wip-brief.md', 'IN_PROGRESS_BRIEF']]) {
      const routed = read(['code', dir, name]);
      assert.equal(routed.action, 'route', name);
      assert.equal(routed.route, 'recovery-only', name);
      assert.equal(routed.explicit.kind, kind, name);
      assert.equal(routed.explicitError, null, name);
    }
    const crossKind = [
      ['resolve', '01-2026-01-01-s-brief.md', '/ax-code 01-2026-01-01-s-brief.md'],
      ['resolve', '02-2026-01-01-rfr-plan.md', '/ax-review 02-2026-01-01-rfr-plan.md'],
      ['resolve', '01-2026-01-01-planned-brief.md', '/ax-plan 01-2026-01-01-planned-brief.md'],
      ['plan', '02-2026-01-01-rfr-plan.md', '/ax-review 02-2026-01-01-rfr-plan.md'],
      ['plan', '01-2026-01-01-s-brief.md', '/ax-code 01-2026-01-01-s-brief.md'],
      ['code', '02-2026-01-01-draft-plan.md', '/ax-resolve 02-2026-01-01-draft-plan.md'],
      ['code', '01-2026-01-01-s-rfr-brief.md', '/ax-review 01-2026-01-01-s-rfr-brief.md'],
      ['review', '02-2026-01-01-draft-plan.md', '/ax-resolve 02-2026-01-01-draft-plan.md'],
      ['review', '01-2026-01-01-locked-brief.md', '/ax-plan 01-2026-01-01-locked-brief.md'],
    ];
    for (const [skill, name, route] of crossKind) {
      const out = read([skill, dir, name]);
      assert.equal(out.action, 'stop', `${skill} ${name}`);
      assert.equal(out.reason, 'explicit record outside skill pool', `${skill} ${name}`);
      assert.equal(out.route, route, `${skill} ${name}`);
      assert.ok(Array.isArray(out.candidates) && out.candidates.length > 0, `${skill} ${name}: candidates`);
      assert.ok(out.candidates.some((c) => c.name === '02-2026-01-01-ready-plan.md' && c.path === path.resolve(dir, c.name)), `${skill} ${name}: candidates ready record`);
      assert.deepEqual(out.candidates.find((c) => c.name === '02-2026-01-01-statusless.md'), { name: '02-2026-01-01-statusless.md', kind: 'plan', eligible: false, reason: 'no decision record', next: null, path: path.resolve(dir, '02-2026-01-01-statusless.md') });
    }
    for (const [skill, name] of [
      ['resolve', '02-2026-01-01-draft-plan.md'],
      ['code', '02-2026-01-01-ready-plan.md'],
      ['review', '02-2026-01-01-rfr-plan.md'],
    ]) {
      assert.equal(read([skill, dir, name]).action, 'proceed', `${skill} ${name}`);
    }
    assert.equal(read(['resolve', dir, '02-2026-01-01-ready-plan.md']).action, 'proceed');
    assert.equal(read(['code', dir, '02-2026-01-01-wip-plan.md']).action, 'proceed');
    const byPath = read(['plan', dir, path.join(dir, '01-2026-01-01-locked-brief.md')]);
    assert.equal(byPath.action, 'proceed');
    const assertCandidates = (out, label) => {
      assert.equal(out.action, 'stop', label);
      assert.ok(Array.isArray(out.candidates) && out.candidates.length > 0, `${label}: candidates non-empty`);
      const names = out.candidates.map((c) => c.name);
      assert.deepEqual(names, [...names].sort(), `${label}: candidates sorted`);
      assert.ok(out.candidates.some((c) => c.name === '02-2026-01-01-ready-plan.md' && c.eligible === true && c.path === path.resolve(dir, c.name)), `${label}: ready candidate with path`);
      assert.deepEqual(out.candidates.find((c) => c.name === '02-2026-01-01-statusless.md'), { name: '02-2026-01-01-statusless.md', kind: 'plan', eligible: false, reason: 'no decision record', next: null, path: path.resolve(dir, '02-2026-01-01-statusless.md') }, `${label}: statusless fallback`);
    };
    const noMatch = read(['plan', dir, 'notes.md']);
    assert.equal(noMatch.explicitError, 'no matching entry');
    assert.equal(noMatch.explicit, null);
    assertCandidates(noMatch, 'no-match');
    const outside = read(['plan', dir, '../outside.md']);
    assert.equal(outside.explicitError, 'explicit selection outside work dir: ../outside.md');
    assertCandidates(outside, 'outside');
    const siblingArg = '../' + path.basename(dir) + '-sibling.md';
    const sibling = read(['plan', dir, siblingArg]);
    assert.equal(sibling.explicitError, `explicit selection outside work dir: ${siblingArg}`);
    assertCandidates(sibling, 'sibling-outside');
    const notFound = read(['plan', dir, '02-2026-01-01-absent-plan.md']);
    assert.equal(notFound.explicitError, 'explicit selection not found: 02-2026-01-01-absent-plan.md');
    assertCandidates(notFound, 'not-found');
  });
});

test('axis.mjs select --json resolves relative explicit path against cwd when work dir differs', () => {
  withAxisDir({ '.axis/work/01-2026-01-01-locked-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** L\n' }, (dir, axis) => {
    const r = axis(['select', '--json', 'ax-plan', '.axis/work', '.axis/work/01-2026-01-01-locked-brief.md']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    const out = JSON.parse(r.stdout);
    assert.equal(out.action, 'proceed');
    assert.equal(out.explicit.name, '01-2026-01-01-locked-brief.md');
    assert.equal(out.explicit.path, path.resolve(dir, '.axis/work/01-2026-01-01-locked-brief.md'));
  });
});

test('axis.mjs select --json relative explicit outside work dir stops', () => {
  withAxisDir({ 'outside.md': '# Outside\n', 'project/.axis/work/01-2026-01-01-locked-brief.md': '# Brief\n**Status:** LOCKED\n**Size:** L\n' }, (dir, axis) => {
    const r = axis(['select', '--json', 'ax-plan', '.axis/work', '../outside.md']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    const out = JSON.parse(r.stdout);
    assert.equal(out.action, 'stop');
    assert.equal(out.explicitError, 'explicit selection outside work dir: ../outside.md');
  }, { cwdSubdir: 'project' });
});

test('axis.mjs locate/select usage lines and missing-command stub behavior', () => {
  withAxisDir({}, (dir, axis) => {
    const unknown = axis(['bogus']);
    assert.equal(unknown.status, 2);
    assert.ok(unknown.stderr.startsWith('axis: usage:'), unknown.stderr);
    assert.ok(unknown.stderr.includes('locate --json'), unknown.stderr);
    assert.ok(unknown.stderr.includes('select --json'), unknown.stderr);
    assert.ok(unknown.stderr.includes('adr-refresh <axisRoot>'), unknown.stderr);
    const badSkill = axis(['select', '--json', 'bogus', dir]);
    assert.equal(badSkill.status, 2);
    assert.equal(badSkill.stdout, '');
    for (const args of [
      ['select', '--json', '-p', dir],
      ['select', '--json', 'plan', '-work'],
      ['select', '--json', 'plan', dir, '-explicit'],
    ]) {
      const r = axis(args);
      assert.equal(r.status, 2, args.join(' '));
      assert.equal(r.stdout, '');
      assert.ok(r.stderr.startsWith('axis: usage:'), r.stderr);
    }
    const missingWorkDir = axis(['select', '--json', 'plan', path.join(dir, 'nope')]);
    assert.equal(missingWorkDir.status, 1);
    assert.equal(missingWorkDir.stdout, '');
  });
  withAxisDir({ 'axis.mjs': "console.error('axis: usage: legacy'); process.exit(2);\n" }, (dir, axis) => {
    const locate = axis(['locate', '--json', dir]);
    assert.equal(locate.status, 2);
    assert.ok(locate.stderr.startsWith('axis: usage:'), locate.stderr);
    const select = axis(['select', '--json', 'plan', dir]);
    assert.equal(select.status, 2);
    assert.ok(select.stderr.startsWith('axis: usage:'), select.stderr);
    for (const args of [['adr', '--json', dir, 'x'], ['glossary', '--json', dir, 'x']]) {
      const r = axis(args);
      assert.equal(r.status, 2, args.join(' '));
      assert.ok(r.stderr.startsWith('axis: usage:'), r.stderr);
    }
  });
});

test('axis.mjs locate --json includes symlink/junction child repos', (t) => {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-link-target-'));
  try {
    fs.mkdirSync(path.join(target, '.git'));
    fs.mkdirSync(path.join(target, '.axis'));
    fs.writeFileSync(path.join(target, '.axis', 'context.md'), '# Linked\n');
    withAxisDir({}, (dir, axis) => {
      const link = path.join(dir, 'linked-repo');
      try {
        fs.symlinkSync(target, link, 'junction');
      } catch (err) {
        t.skip(`junction creation unavailable: ${err.code || err.message}`);
        return;
      }
      const r = axis(['locate', '--json', dir]);
      assert.equal(r.status, 0, r.stderr);
      const out = JSON.parse(r.stdout);
      assert.deepEqual(out.matches, [path.resolve(link)]);
      assert.equal(out.axisRoot, path.resolve(link));
    });
  } finally {
    fs.rmSync(target, { recursive: true, force: true });
  }
});

test('axis.mjs adr --json scores keyword, title, and slug token matches', () => {
  const index = [
    'docs/adr/0002-second.md — Beta review title [review]',
    'docs/adr/0001-first.md — Alpha done title [DONE]',
    'docs/adr/0003-third.md — Gamma review title [review, DONE]',
    'docs/adr/0004-turkish.md — Türkçe başlık [aramanın, READY_FOR_REVIEW]',
  ].join('\n');
  withAxisDir({
    '.axis/context.md': `# Context\n\n## ADR Index\n${index}\n\n## Other\n`,
    'docs/adr/0001-first.md': '# 0001: Disk alpha title\n',
    'docs/adr/0002-second.md': '# 0002: Disk beta title\n',
    'docs/adr/0003-third.md': '# 0003: Disk gamma title\n',
    'docs/adr/0004-turkish.md': '# 0004: Disk Turkish title\n',
  }, (dir, axis) => {
    const run = (keywords) => {
      const r = axis(['adr', '--json', dir, ...keywords]);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr, '');
      return JSON.parse(r.stdout);
    };
    const score = run(['review', 'DONE']);
    assert.deepEqual(score, {
      matches: [
        { path: path.resolve(dir, 'docs/adr/0003-third.md'), title: 'Gamma review title', keywords: ['review', 'DONE'], score: 2 },
        { path: path.resolve(dir, 'docs/adr/0001-first.md'), title: 'Alpha done title', keywords: ['DONE'], score: 1 },
        { path: path.resolve(dir, 'docs/adr/0002-second.md'), title: 'Beta review title', keywords: ['review'], score: 1 },
      ],
      uncertain: false,
      index: { present: true, total: 4, stale: false, malformed: false },
    });
    assert.equal(run(['alpha']).matches[0].path, path.resolve(dir, 'docs/adr/0001-first.md'));
    assert.equal(run(['second']).matches[0].path, path.resolve(dir, 'docs/adr/0002-second.md'));
    assert.equal(run(['0003']).matches[0].path, path.resolve(dir, 'docs/adr/0003-third.md'));
    assert.equal(run(['aramanın']).matches[0].path, path.resolve(dir, 'docs/adr/0004-turkish.md'));
    assert.equal(run(['READY_FOR_REVIEW']).matches[0].path, path.resolve(dir, 'docs/adr/0004-turkish.md'));
    assert.equal(run(['tu\u0308rkçe']).matches[0].path, path.resolve(dir, 'docs/adr/0004-turkish.md'));
    for (const query of ['ready', 'rev', 'zzz']) {
      const miss = run([query]);
      assert.deepEqual(miss.matches, [], query);
      assert.equal(miss.uncertain, true, query);
      assert.equal(miss.index.malformed, false, query);
      assert.equal(miss.index.stale, false, query);
      assert.equal('unindexed' in miss, false);
    }
  });
});

test('axis.mjs adr --json falls back to all disk ADRs when index is malformed or absent', () => {
  withAxisDir({
    '.axis/context.md': '# Context\n\n## ADR Index\ndocs/adr/0001-first.md — Index title [alpha]\nbad line here\n',
    'docs/adr/0001-first.md': '# 0001: Disk title\n',
  }, (dir, axis) => {
    const out = JSON.parse(axis(['adr', '--json', dir, 'anything']).stdout);
    assert.deepEqual(out, {
      matches: [{ path: path.resolve(dir, 'docs/adr/0001-first.md'), title: 'Disk title', keywords: [], score: 0 }],
      uncertain: false,
      index: { present: true, total: 1, stale: false, malformed: true },
    });
    assert.equal('unindexed' in out, false);
  });
  withAxisDir({
    '.axis/context.md': '# Context\n',
    'docs/adr/0002-noheading.md': 'body without heading\n',
  }, (dir, axis) => {
    const out = JSON.parse(axis(['adr', '--json', dir, 'anything']).stdout);
    assert.deepEqual(out, {
      matches: [{ path: path.resolve(dir, 'docs/adr/0002-noheading.md'), title: '0002-noheading.md', keywords: [], score: 0 }],
      uncertain: false,
      index: { present: false, total: 0, stale: true, malformed: true },
    });
  });
  withAxisDir({
    '.axis/context.md': '# Context\n\n## ADR Index\n\n',
    'docs/adr/0001-first.md': '# 0001: Disk title\n',
  }, (dir, axis) => {
    const out = JSON.parse(axis(['adr', '--json', dir, 'anything']).stdout);
    assert.equal(out.matches.length, 1);
    assert.equal(out.matches[0].title, 'Disk title');
    assert.deepEqual(out.index, { present: true, total: 0, stale: true, malformed: true });
    assert.equal(out.uncertain, false);
  });
  withAxisDir({ '.axis/context.md': '# Context\n\n## ADR Index\n\n' }, (dir, axis) => {
    const out = JSON.parse(axis(['adr', '--json', dir, 'anything']).stdout);
    assert.deepEqual(out, {
      matches: [],
      uncertain: true,
      index: { present: true, total: 0, stale: false, malformed: false },
    });
  });
});

test('axis.mjs adr --json reports each stale cause and parses CRLF context', () => {
  withAxisDir({
    '.axis/context.md': '# Context\n\n## ADR Index\ndocs/adr/0001-first.md — Alpha [alpha]\ndocs/adr/0001-first.md — Alpha [alpha]\n',
    'docs/adr/0001-first.md': '# 0001: Disk title\n',
  }, (dir, axis) => {
    const out = JSON.parse(axis(['adr', '--json', dir, 'zzz']).stdout);
    assert.deepEqual(out.index, { present: true, total: 2, stale: true, malformed: false });
  });
  withAxisDir({
    '.axis/context.md': '# Context\n\n## ADR Index\ndocs/adr/0001-first.md — Alpha [alpha]\ndocs/adr/0002-second.md — Beta [beta]\n',
    'docs/adr/0001-first.md': '# 0001: Disk title\n',
  }, (dir, axis) => {
    const out = JSON.parse(axis(['adr', '--json', dir, 'alpha', 'beta']).stdout);
    assert.deepEqual(out.matches.map((m) => m.path), [path.resolve(dir, 'docs/adr/0001-first.md')]);
    assert.deepEqual(out.index, { present: true, total: 2, stale: true, malformed: false });
    assert.equal('unindexed' in out, false);
    const beta = JSON.parse(axis(['adr', '--json', dir, 'beta']).stdout);
    assert.deepEqual(beta.matches, []);
    assert.equal(beta.uncertain, true);
    assert.equal(beta.index.stale, true);
    assert.equal('unindexed' in beta, false);
  });
  withAxisDir({
    '.axis/context.md': '# Context\n\n## ADR Index\ndocs/adr/0001-first.md — Alpha [alpha]\n',
    'docs/adr/0001-first.md': '# 0001: Disk title\n',
    'docs/adr/0002-second.md': '# 0002: Disk beta\n',
  }, (dir, axis) => {
    const out = JSON.parse(axis(['adr', '--json', dir, 'alpha', 'beta']).stdout);
    assert.deepEqual(out.matches.map((m) => m.path), [path.resolve(dir, 'docs/adr/0001-first.md')]);
    assert.deepEqual(out.index, { present: true, total: 1, stale: true, malformed: false });
    assert.deepEqual(out.unindexed, [{ path: path.resolve(dir, 'docs/adr/0002-second.md'), title: 'Disk beta', keywords: [], score: 0 }]);
    const beta = JSON.parse(axis(['adr', '--json', dir, '0002']).stdout);
    assert.deepEqual(beta.matches, []);
    assert.equal(beta.index.stale, true);
    assert.deepEqual(beta.unindexed, [{ path: path.resolve(dir, 'docs/adr/0002-second.md'), title: 'Disk beta', keywords: [], score: 0 }]);
  });
  withAxisDir({
    '.axis/context.md': '# Context\r\n\r\n## ADR Index\r\ndocs/adr/0001-first.md — Alpha [alpha]\r\n',
    'docs/adr/0001-first.md': '# 0001: Disk title\n',
  }, (dir, axis) => {
    const out = JSON.parse(axis(['adr', '--json', dir, 'alpha']).stdout);
    assert.equal(out.matches.length, 1);
    assert.equal(out.matches[0].title, 'Alpha');
    assert.deepEqual(out.index, { present: true, total: 1, stale: false, malformed: false });
  });
});

test('axis.mjs adr-refresh rebuilds, preserves bytes, and fails cleanly', () => {
  const ctxPath = (name) => path.join(name, '.axis', 'context.md');
  withAxisDir({
    '.axis/context.md': '# Context\r\n\r\n## ADR Index\r\ndocs/adr/9999-stale.md — Stale [stale]\r\ndocs/adr/0001-first.md — Alpha title [alpha, review]\r\n\r\n## Other\r\nkeep me\r\n',
    'docs/adr/0001-first.md': '# 0001: Disk alpha\n',
    'docs/adr/0002-second.md': '# 0002: Disk beta\n',
  }, (dir, axis) => {
    const r = axis(['adr-refresh', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, 'axis: refreshed ADR index: 2 entries\n');
    const after = fs.readFileSync(ctxPath(dir), 'utf8');
    assert.ok(after.startsWith('# Context\r\n\r\n'), 'CRLF prefix preserved');
    assert.ok(after.endsWith('## Other\r\nkeep me\r\n'), 'CRLF suffix preserved');
    assert.ok(after.includes('docs/adr/0001-first.md — Disk alpha [alpha, review]\r\n'), 'keywords preserved, title from disk');
    assert.ok(after.includes('docs/adr/0002-second.md — Disk beta []\r\n'), 'new ADR added with []');
    assert.ok(!after.includes('9999-stale'), 'stale dropped');
    const r2 = axis(['adr-refresh', dir]);
    assert.equal(r2.status, 0, r2.stderr);
    assert.equal(fs.readFileSync(ctxPath(dir), 'utf8'), after, 'idempotent');
  });
  withAxisDir({
    '.axis/context.md': '# Context\n\ntext\n',
    'docs/adr/0001-first.md': '# 0001: Disk alpha\n',
  }, (dir, axis) => {
    const r = axis(['adr-refresh', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, 'axis: refreshed ADR index: 1 entries\n');
    const after = fs.readFileSync(ctxPath(dir), 'utf8');
    assert.ok(after.startsWith('# Context\n\ntext\n## ADR Index\n'), 'section appended at EOF');
    assert.ok(after.includes('docs/adr/0001-first.md — Disk alpha []\n'));
  });
  withAxisDir({ '.axis/context.md': '# Context\n\n## ADR Index\nold\n' }, (dir, axis) => {
    const before = fs.readFileSync(ctxPath(dir), 'utf8');
    const r = axis(['adr-refresh', dir]);
    assert.equal(r.status, 1, r.stderr);
    assert.ok(r.stderr.includes('docs/adr not found'), r.stderr);
    assert.equal(fs.readFileSync(ctxPath(dir), 'utf8'), before, 'no write on missing docs/adr');
  });
  withAxisDir({ 'docs/adr/0001-first.md': '# 0001: Disk alpha\n' }, (dir, axis) => {
    const r = axis(['adr-refresh', dir]);
    assert.equal(r.status, 1, r.stderr);
    assert.ok(r.stderr.includes('context.md not found'), r.stderr);
    assert.ok(!fs.existsSync(ctxPath(dir)), 'no write on missing context');
    const bad = axis(['adr-refresh', path.join(dir, 'nope')]);
    assert.equal(bad.status, 1, bad.stderr);
    assert.ok(bad.stderr.includes('axis root not found'), bad.stderr);
    const usage = axis(['adr-refresh']);
    assert.equal(usage.status, 2, usage.stderr);
    assert.ok(usage.stderr.startsWith('axis: usage:'), usage.stderr);
  });
});

test('axis.mjs glossary --json matches terms and avoid synonyms case-insensitively', () => {
  const glossary = [
    '# Glossary',
    '',
    '- **AXIS:** Five stages. *Avoid: pipeline, process*',
    '- **Brief:** Clarified requirements. *Avoid: spec, requirements doc*',
    '- Malformed line without pattern',
    '- **Parity:** Equality between guides. *Avoid: birebir çeviri, metin eşitliği*',
    '- **Tenant:** Multi-tenant isolation. *Avoid: tenants, client*',
    '- **Work Dir:** Directory. *Avoid: folder*',
  ].join('\n');
  withAxisDir({ '.axis/GLOSSARY.md': glossary }, (dir, axis) => {
    const run = (...terms) => {
      const r = axis(['glossary', '--json', dir, ...terms]);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr, '');
      return JSON.parse(r.stdout);
    };
    assert.deepEqual(run('axis'), {
      matches: [{ term: 'AXIS', definition: 'Five stages.', avoid: ['pipeline', 'process'] }],
      found: true,
    });
    assert.deepEqual(run('PIPELINE'), {
      matches: [{ term: 'AXIS', definition: 'Five stages.', avoid: ['pipeline', 'process'] }],
      found: true,
    });
    assert.deepEqual(run('brief', 'metin eşitliği'), {
      matches: [
        { term: 'Brief', definition: 'Clarified requirements.', avoid: ['spec', 'requirements doc'] },
        { term: 'Parity', definition: 'Equality between guides.', avoid: ['birebir çeviri', 'metin eşitliği'] },
      ],
      found: true,
    });
    assert.deepEqual(run('malformed'), { matches: [], found: false });
    assert.deepEqual(run('nonexistent'), { matches: [], found: false });
    assert.deepEqual(run('tenantlar'), {
      matches: [{ term: 'Tenant', definition: 'Multi-tenant isolation.', avoid: ['tenants', 'client'] }],
      found: true,
    });
    assert.deepEqual(run('work'), {
      matches: [{ term: 'Work Dir', definition: 'Directory.', avoid: ['folder'] }],
      found: true,
    });
    assert.deepEqual(run('ten'), {
      matches: [{ term: 'Tenant', definition: 'Multi-tenant isolation.', avoid: ['tenants', 'client'] }],
      found: true,
    });
    assert.deepEqual(run('workdir'), {
      matches: [{ term: 'Work Dir', definition: 'Directory.', avoid: ['folder'] }],
      found: true,
    });
    assert.deepEqual(run('te'), { matches: [], found: false });
  });
});

test('axis.mjs detail prints one section and matches Output Template placeholder variants', () => {
  const detail = [
    '# Detail',
    '',
    '## Objective',
    '- objective line',
    '',
    '## Hard Gates',
    '- gate one',
    '- gate two',
    '',
    '## Output Template (`<selected_plan_path>`)',
    '# Plan: <Title>',
    '',
    '## Verification',
    '- verify line',
    '',
  ].join('\n');
  const fenced = [
    '## Hard Gates',
    '```md',
    '## Fake',
    '```',
    '- after fence',
    '',
    '## Workflow',
    '- workflow line',
    '',
  ].join('\n');
  withAxisDir({ 'references/detail.md': detail, 'references/fenced.md': fenced }, (dir, axis) => {
    const file = path.join(dir, 'references', 'detail.md');
    const gates = axis(['detail', file, 'Hard Gates']);
    assert.equal(gates.status, 0, gates.stderr);
    assert.equal(gates.stdout, ['## Hard Gates', '- gate one', '- gate two'].join('\n') + '\n');
    const template = axis(['detail', file, 'Output Template']);
    assert.equal(template.status, 0, template.stderr);
    assert.ok(template.stdout.startsWith('## Output Template (`<selected_plan_path>`)'), template.stdout);
    assert.ok(template.stdout.includes('## Verification') && template.stdout.includes('- verify line'), template.stdout);
    const templateFull = axis(['detail', file, 'Output Template (`<selected_plan_path>`)']);
    assert.equal(templateFull.status, 0, templateFull.stderr);
    assert.equal(templateFull.stdout, template.stdout);
    const cross = axis(['detail', file, 'Output Template (`<selected_brief_path>`)']);
    assert.equal(cross.status, 1, cross.stderr);
    assert.equal(cross.stdout, '');
    assert.ok(cross.stderr.includes('heading not found:'), cross.stderr);
    const trimmed = axis(['detail', file, ' Hard Gates ']);
    assert.equal(trimmed.status, 0, trimmed.stderr);
    assert.equal(trimmed.stdout, gates.stdout);
    const fencedGates = axis(['detail', path.join(dir, 'references', 'fenced.md'), 'Hard Gates']);
    assert.equal(fencedGates.status, 0, fencedGates.stderr);
    assert.ok(fencedGates.stdout.includes('## Fake') && fencedGates.stdout.includes('- after fence'), fencedGates.stdout);
    assert.ok(!fencedGates.stdout.includes('workflow line'), fencedGates.stdout);
    const missingFile = axis(['detail', path.join(dir, 'nope.md'), 'Hard Gates']);
    assert.equal(missingFile.status, 1);
    assert.equal(missingFile.stdout, '');
    assert.ok(missingFile.stderr.includes('detail: ') && missingFile.stderr.includes('nope.md'), missingFile.stderr);
    const missingHeading = axis(['detail', file, 'Nope']);
    assert.equal(missingHeading.status, 1);
    assert.equal(missingHeading.stdout, '');
    assert.ok(missingHeading.stderr.startsWith('detail: ') && missingHeading.stderr.includes(file) && missingHeading.stderr.includes('heading not found: Nope'), missingHeading.stderr);
  });
});

test('axis.mjs adr/glossary reject bad args, missing roots, and extend USAGE', () => {
  withAxisDir({ '.axis/context.md': '# Context\n\n## ADR Index\n' }, (dir, axis) => {
    for (const args of [
      ['adr', dir, 'x'],
      ['adr', '--json', dir],
      ['adr', '--json', dir, '-x'],
      ['glossary', dir, 'x'],
      ['glossary', '--json', dir],
      ['glossary', '--json', dir, '-x'],
      ['detail'],
      ['detail', 'x'],
      ['detail', 'x', '-Hard'],
      ['detail', 'x', ' -Hard'],
      ['detail', ' -x', 'Hard Gates'],
    ]) {
      const r = axis(args);
      assert.equal(r.status, 2, args.join(' '));
      assert.equal(r.stdout, '');
      assert.ok(r.stderr.startsWith('axis: usage:'), r.stderr);
    }
    const missingAdr = axis(['adr', '--json', path.join(dir, 'nope'), 'x']);
    assert.equal(missingAdr.status, 1);
    assert.equal(missingAdr.stdout, '');
    assert.ok(missingAdr.stderr.includes('axis: adr axis root not found:'), missingAdr.stderr);
    const missingGlossary = axis(['glossary', '--json', dir, 'x']);
    assert.equal(missingGlossary.status, 1);
    assert.equal(missingGlossary.stdout, '');
    assert.equal(missingGlossary.stderr.trim(), `axis: glossary not found: ${path.join(dir, '.axis', 'GLOSSARY.md')}`);
    const unknown = axis(['bogus']);
    assert.equal(unknown.status, 2);
    assert.ok(unknown.stderr.startsWith('axis: usage:'), unknown.stderr);
    for (const token of ['adr --json <axisRoot> <keyword...>', 'glossary --json <axisRoot> <term...>', 'locate --json', 'select --json', 'detail <path> <heading>']) {
      assert.ok(unknown.stderr.includes(token), `usage missing ${token}: ${unknown.stderr}`);
    }
  });
});

test('axis.mjs adr --json handles long whitespace malformed lines quickly', () => {
  const longLine = `docs/adr/0001-first.md — ${'x'.repeat(500)} ${' '.repeat(20000)}no-bracket`;
  withAxisDir({
    '.axis/context.md': `# Context\n\n## ADR Index\n${longLine}\n`,
    'docs/adr/0001-first.md': '# 0001: Disk title\n',
  }, (dir, axis) => {
    const r = axis(['adr', '--json', dir, 'anything']);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.index.malformed, true);
    assert.deepEqual(out.matches, [{ path: path.resolve(dir, 'docs/adr/0001-first.md'), title: 'Disk title', keywords: [], score: 0 }]);
  });
});

test('axis.mjs adr --json treats traversal index entries as malformed and excludes outside files', () => {
  withAxisDir({
    '.axis/context.md': '# Context\n\n## ADR Index\ndocs/adr/0001-../../outside.md — X [secret]\n',
    'docs/adr/0001-first.md': '# 0001: First\n',
    'docs/outside.md': '# Outside\n',
  }, (dir, axis) => {
    const out = JSON.parse(axis(['adr', '--json', dir, 'secret']).stdout);
    assert.equal(out.index.malformed, true);
    assert.deepEqual(out.matches, [{ path: path.resolve(dir, 'docs/adr/0001-first.md'), title: 'First', keywords: [], score: 0 }]);
    assert.ok(!out.matches.some((match) => match.path.endsWith('outside.md')));
  });
});

test('axis.mjs adr --json sorts malformed-branch disk matches by path ascending', () => {
  withAxisDir({
    '.axis/context.md': '# Context\n\n## ADR Index\nbad line\n',
    'docs/adr/0002-second.md': '# 0002: Second\n',
    'docs/adr/0001-first.md': '# 0001: First\n',
  }, (dir, axis) => {
    const out = JSON.parse(axis(['adr', '--json', dir, 'anything']).stdout);
    assert.deepEqual(out.matches.map((match) => match.path), [
      path.resolve(dir, 'docs/adr/0001-first.md'),
      path.resolve(dir, 'docs/adr/0002-second.md'),
    ]);
  });
});

test('axis.mjs glossary --json handles Turkish case, last Avoid anchor, CRLF, and compact Avoid', () => {
  const glossary = [
    '- **İşlem:** Turkish term. *Avoid: x*',
    '- **Mid:** Text with *Avoid: mention inside and more. *Avoid: real, synonym*',
    '- **Tick:** Uses `code` here. *Avoid:p,q*',
    '- **Crlf:** CRLF definition. *Avoid: a, b*',
  ].join('\r\n');
  withAxisDir({ '.axis/GLOSSARY.md': glossary }, (dir, axis) => {
    const run = (...terms) => {
      const r = axis(['glossary', '--json', dir, ...terms]);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr, '');
      return JSON.parse(r.stdout);
    };
    assert.deepEqual(run('işlem'), {
      matches: [{ term: 'İşlem', definition: 'Turkish term.', avoid: ['x'] }],
      found: true,
    });
    assert.deepEqual(run('real'), {
      matches: [{ term: 'Mid', definition: 'Text with *Avoid: mention inside and more.', avoid: ['real', 'synonym'] }],
      found: true,
    });
    assert.deepEqual(run('p'), {
      matches: [{ term: 'Tick', definition: 'Uses `code` here.', avoid: ['p', 'q'] }],
      found: true,
    });
    assert.deepEqual(run('crlf'), {
      matches: [{ term: 'Crlf', definition: 'CRLF definition.', avoid: ['a', 'b'] }],
      found: true,
    });
  });
});

test('axis.mjs discover ignores READY plan whose brief link escapes work dir', () => {
  const planName = '02-2026-12-28-escape-plan.md';
  const plan = '# Plan\n**Status:** READY\n**Brief:** link-brief.md\n';
  const outsideBrief = `# Brief\n**Status:** PLANNED\n**Plan:** ${planName}\n`;
  withAxisDir({
    [path.join('work', planName)]: plan,
    'outside-brief.md': outsideBrief,
  }, (dir, axis) => {
    try {
      fs.symlinkSync(path.join(path.dirname(dir), 'outside-brief.md'), path.join(dir, 'link-brief.md'), 'file');
    } catch {
      return; // symlink creation unsupported on this host
    }
    const disc = axis(['discover', '--json', '.']);
    assert.equal(disc.status, 0, disc.stderr);
    const records = JSON.parse(disc.stdout);
    const rec = records.find((r) => r.name === planName);
    assert.ok(rec, `record missing: ${disc.stdout}`);
    assert.deepEqual(
      { name: rec.name, kind: rec.kind, eligible: rec.eligible, reason: rec.reason, next: rec.next },
      {
        name: planName,
        kind: 'STALE_READY_PLAN',
        eligible: false,
        reason: 'linked brief link invalid (brief not PLANNED or plan unlisted, not plain filename, unreadable, or outside work dir)',
        next: `/ax-resolve ${planName}`,
      },
    );
    const sel = axis(['select', '--json', 'code', '.']);
    assert.equal(sel.status, 0, sel.stderr);
    const decision = JSON.parse(sel.stdout);
    assert.equal(decision.action, 'route');
    assert.equal(decision.route, 'empty-records');
    assert.deepEqual(decision.pool, []);
  }, { cwdSubdir: 'work' });
});

test('axis.mjs archive and complete allow Work Dir named archive', () => {
  const planName = '02-2026-12-28-demo-plan.md';
  const briefName = '01-2026-12-28-demo-brief.md';
  const brief = `# Brief\n**Status:** PLANNED\n**Plan:** ${planName}\n`;
  const plan = `# Plan\n**Status:** READY_FOR_REVIEW\n**Brief:** ${briefName}\n`;
  withAxisDir({
    '.axis/context.md': '# AXIS Context\n\nWork Dir: archive\n',
    [path.join('archive', briefName)]: brief,
    [path.join('archive', planName)]: plan,
  }, (dir, axis) => {
    const planRel = path.join('archive', planName);
    const arch = axis(['archive', '--dry-run', planRel]);
    assert.equal(arch.status, 0, arch.stderr);
    assert.ok(!arch.stderr.includes('already archived'), arch.stderr);
    const comp = axis(['complete', '--dry-run', planRel]);
    assert.equal(comp.status, 0, comp.stderr);
    assert.ok(!comp.stderr.includes('already archived'), comp.stderr);
  });
});

test('axis.mjs archive rejects symlinked archive destination escaping work dir', () => {
  const planName = '02-2026-12-28-link-plan.md';
  const plan = '# Plan\n**Status:** DONE\n';
  withAxisDir({
    [path.join('work', planName)]: plan,
    'outside/keep.txt': 'keep\n',
  }, (dir, axis) => {
    try {
      fs.symlinkSync(path.join(path.dirname(dir), 'outside'), path.join(dir, 'archive'), 'dir');
    } catch {
      return; // symlink creation unsupported on this host
    }
    const res = axis(['archive', planName]);
    assert.equal(res.status, 2, res.stderr);
    assert.ok(res.stderr.includes('axis: link escapes work dir:'), res.stderr);
    assert.deepEqual(fs.readdirSync(path.join(path.dirname(dir), 'outside')), ['keep.txt']);
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
  }, { cwdSubdir: 'work' });
});

test('axis.mjs set-status reports clean error when status write fails', () => {
  const planName = '02-2026-12-23-' + 'a'.repeat(227) + '-plan.md';
  const plan = '# Plan\n\n**Status:** READY_FOR_REVIEW\n';
  withAxisDir({ [planName]: plan }, (dir, axis) => {
    const res = axis(['set-status', planName, 'DONE']);
    assert.equal(res.status, 1, res.stderr);
    assert.ok(res.stderr.includes('axis: cannot write file:'), res.stderr);
    assert.ok(!res.stderr.includes('\n    at '), res.stderr);
    assert.equal(fs.readFileSync(path.join(dir, planName), 'utf8'), plan);
  });
});

const CANONICAL_AXIS = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'axis.mjs'), 'utf8');
const DOCTOR_SKILLS = ['ax-init', 'ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review', 'ax-fix'];
function doctorHealthyFiles(extra = {}) {
  const files = {
    '.axis/context.md': '# Context\n\n## Preferences\n- **axis-sync:** ask\n\n## ADR Index\ndocs/adr/0001-x.md — X [x]\n',
    'docs/adr/0001-x.md': '# 0001: X\n',
    '.axis/axis.mjs': CANONICAL_AXIS,
    ...extra,
  };
  for (const name of DOCTOR_SKILLS) files[`.agents/skills/${name}/SKILL.md`] = `---\nname: ${name}\n---\n`;
  for (const name of DOCTOR_SKILLS.filter((n) => n !== 'ax-fix')) {
    files[`.agents/skills/${name}/references/detail.md`] = '# detail\n';
  }
  return files;
}
function doctorSnapshot(dir) {
  const out = {};
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else out[path.relative(dir, full)] = { content: fs.readFileSync(full, 'utf8'), mtimeMs: fs.statSync(full).mtimeMs };
    }
  };
  walk(dir);
  return out;
}
function withoutFiles(files, ...names) {
  const next = { ...files };
  for (const name of names) delete next[name];
  return next;
}
function withEnv(overrides, fn) {
  const prev = {};
  for (const key of Object.keys(overrides)) {
    prev[key] = process.env[key];
    process.env[key] = overrides[key];
  }
  const restore = () => {
    for (const key of Object.keys(overrides)) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
  };
  let result;
  try { result = fn(); } catch (err) { restore(); throw err; }
  if (result && typeof result.then === 'function') return result.finally(restore);
  restore();
  return result;
}
function withFetchStub(impl, fn) {
  const prev = globalThis.fetch;
  if (impl === undefined) delete globalThis.fetch;
  else globalThis.fetch = impl;
  const restore = () => { if (prev === undefined) delete globalThis.fetch; else globalThis.fetch = prev; };
  let result;
  try { result = fn(); } catch (err) { restore(); throw err; }
  if (result && typeof result.then === 'function') return result.finally(restore);
  restore();
  return result;
}
test('axis.mjs risk-paths matches risk segments and lockfiles with normalized output', () => {
  withAxisDir({}, (dir, axis) => {
    const hits = axis(['risk-paths', 'src/auth/login.ts', 'db/migrations/0001.sql', 'secret.txt', 'x/y.lock', 'package-lock.json', '.github/workflows/ci.yml', 'src/main.ts']);
    assert.equal(hits.status, 1, hits.stderr);
    assert.equal(hits.stderr, '');
    assert.equal(hits.stdout, [
      'src/auth/login.ts',
      'db/migrations/0001.sql',
      'secret.txt',
      'x/y.lock',
      'package-lock.json',
      '.github/workflows/ci.yml',
    ].join('\n') + '\n');
    const clean = axis(['risk-paths', 'src/main.ts', 'README.md', 'src/utils/format.ts']);
    assert.equal(clean.status, 0, clean.stderr);
    assert.equal(clean.stdout, '');
    assert.equal(clean.stderr, '');
    const norm = axis(['risk-paths', 'SRC\\AUTH\\X.TS', './src//auth//x.ts', 'SRC\\AUTH\\X.TS']);
    assert.equal(norm.status, 1, norm.stderr);
    assert.equal(norm.stdout, 'src/auth/x.ts\n');
    const ignored = axis(['risk-paths', '../auth/x.ts', '/a/auth/x.ts', 'C:\\a\\auth\\x.ts', 'src/main.ts']);
    assert.equal(ignored.status, 0, ignored.stderr);
    assert.equal(ignored.stdout, '');
    const outside = axis(['risk-paths', '../auth/x.ts', 'src/main.ts']);
    assert.equal(outside.status, 0, outside.stderr);
    assert.equal(outside.stdout, '');
    const stems = axis(['risk-paths', 'secret.spec.ts', 'auth.test.ts', 'tokens.d.ts', '.secret', 'authenticity.ts']);
    assert.equal(stems.status, 1, stems.stderr);
    assert.equal(stems.stdout, 'secret.spec.ts\nauth.test.ts\ntokens.d.ts\n.secret\n');
    const noStem = axis(['risk-paths', 'authenticity.ts']);
    assert.equal(noStem.status, 0, noStem.stderr);
    assert.equal(noStem.stdout, '');
    const dotdot = axis(['risk-paths', 'src/../secret.txt', 'src/auth/../main.ts']);
    assert.equal(dotdot.status, 1, dotdot.stderr);
    assert.equal(dotdot.stdout, 'secret.txt\n');
    for (const args of [['risk-paths'], ['risk-paths', '-x'], ['risk-paths', ''], ['risk-paths', 'src/main.ts', '--bad']]) {
      const bad = axis(args);
      assert.equal(bad.status, 2, args.join(' '));
      assert.ok(bad.stderr.startsWith('axis: usage:'), bad.stderr);
    }
  });
});
test('axis.mjs doctor reports healthy repo in human and JSON output', () => {
  withAxisDir(doctorHealthyFiles(), (dir, axis) => {
    const human = axis(['doctor']);
    assert.equal(human.status, 0, human.stderr);
    assert.equal(human.stderr, '');
    assert.ok(human.stdout.startsWith(`axis doctor (${path.resolve(dir)})\n`), human.stdout);
    for (const name of ['axis-root', 'preferences', 'skills', 'canonical-drift', 'commands', 'adr-index']) {
      assert.ok(human.stdout.includes(`ok ${name}:`), `${name}: ${human.stdout}`);
    }
    assert.ok(human.stdout.includes('ok commands: 9/9 commands present'), human.stdout);
    const json = axis(['doctor', '--json']);
    assert.equal(json.status, 0, json.stderr);
    const out = JSON.parse(json.stdout);
    assert.equal(out.axisRoot, path.resolve(dir));
    assert.equal(out.exitCode, 0);
    assert.deepEqual(out.checks.map((c) => c.name), ['axis-root', 'preferences', 'skills', 'canonical-drift', 'commands', 'adr-index']);
    assert.ok(out.checks.every((c) => c.status === 'ok'), JSON.stringify(out.checks));
    const reordered = axis(['doctor', dir, '--json']);
    assert.equal(reordered.status, 0, reordered.stderr);
    assert.equal(JSON.parse(reordered.stdout).exitCode, 0);
  });
});
test('axis.mjs doctor reports missing axis root, bad start dir, and multiple roots', () => {
  withAxisDir({}, (dir, axis) => {
    const empty = axis(['doctor']);
    assert.equal(empty.status, 1, empty.stderr);
    assert.ok(empty.stdout.startsWith('axis doctor (no axis root)\n'), empty.stdout);
    assert.ok(empty.stdout.includes('fail axis-root:'), empty.stdout);
    assert.ok(empty.stdout.includes('no .axis/context.md found from '), empty.stdout);
    assert.ok(empty.stdout.includes('  fix: /ax-init'), empty.stdout);
    const emptyJson = JSON.parse(axis(['doctor', '--json']).stdout);
    assert.equal(emptyJson.axisRoot, null);
    assert.equal(emptyJson.exitCode, 1);
    assert.equal(emptyJson.checks.length, 1);
    assert.equal(emptyJson.checks[0].name, 'axis-root');
    const missing = axis(['doctor', path.join(dir, 'nope')]);
    assert.equal(missing.status, 1, missing.stderr);
    assert.ok(missing.stdout.includes(`locate start dir not found: ${path.resolve(dir, 'nope')}`), missing.stdout);
    assert.ok(missing.stdout.includes('  fix: pass an existing directory'), missing.stdout);
  });
  withAxisDir({
    '.axis/context.md': '# Context\n',
    'child/.git/HEAD': 'ref: refs/heads/main\n',
    'child/.axis/context.md': '# Child\n',
  }, (dir, axis) => {
    const r = axis(['doctor']);
    assert.equal(r.status, 1, r.stderr);
    assert.ok(r.stdout.includes('fail axis-root: multiple axis roots'), r.stdout);
    assert.ok(r.stdout.includes(path.resolve(dir)), r.stdout);
    assert.ok(r.stdout.includes(path.join(path.resolve(dir), 'child')), r.stdout);
  });
});
test('axis.mjs doctor reports skills, detail pointers, and global fallback', () => {
  withAxisDir(withoutFiles(doctorHealthyFiles(), '.agents/skills/ax-plan/SKILL.md'), (dir, axis) => {
    const noHome = path.join(dir, 'nohome');
    withEnv({ HOME: noHome, USERPROFILE: noHome }, () => {
      const r = axis(['doctor']);
      assert.equal(r.status, 1, r.stderr);
      assert.ok(r.stdout.includes('fail skills: missing SKILL.md: ax-plan'), r.stdout);
      assert.ok(r.stdout.includes('  fix: reinstall skills (npx skills add, see README)'), r.stdout);
    });
  });
  withAxisDir(withoutFiles(doctorHealthyFiles(), '.agents/skills/ax-review/references/detail.md'), (dir, axis) => {
    const r = axis(['doctor']);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.includes('warn skills: detail.md missing: ax-review (compact rules continue)'), r.stdout);
  });
  const files = withoutFiles(doctorHealthyFiles({
    'fakehome/.agents/skills/ax-plan/SKILL.md': '---\nname: ax-plan\n---\n',
    'fakehome/.agents/skills/ax-plan/references/detail.md': '# detail\n',
  }), '.agents/skills/ax-plan/SKILL.md', '.agents/skills/ax-plan/references/detail.md');
  withAxisDir(files, (dir, axis) => {
    const fakeHome = path.join(dir, 'fakehome');
    withEnv({ HOME: fakeHome, USERPROFILE: fakeHome }, () => {
      const r = axis(['doctor']);
      assert.equal(r.status, 0, r.stderr);
      assert.ok(r.stdout.includes('ok skills: 7/7 SKILL.md present'), r.stdout);
      assert.ok(r.stdout.includes('global') && r.stdout.includes('ax-plan'), r.stdout);
    });
  });
  const warnFiles = withoutFiles(doctorHealthyFiles({
    'fakehome/.agents/skills/ax-plan/SKILL.md': '---\nname: ax-plan\n---\n',
    'fakehome/.agents/skills/ax-plan/references/detail.md': '# detail\n',
  }), '.agents/skills/ax-plan/SKILL.md', '.agents/skills/ax-plan/references/detail.md',
  '.agents/skills/ax-review/references/detail.md');
  withAxisDir(warnFiles, (dir, axis) => {
    const fakeHome = path.join(dir, 'fakehome');
    withEnv({ HOME: fakeHome, USERPROFILE: fakeHome }, () => {
      const r = axis(['doctor']);
      assert.equal(r.status, 0, r.stderr);
      assert.ok(r.stdout.includes('warn skills: detail.md missing: ax-review (compact rules continue) (global: ax-plan)'), r.stdout);
      const json = JSON.parse(axis(['doctor', '--json']).stdout);
      const skills = json.checks.find((c) => c.name === 'skills');
      assert.equal(skills.status, 'warn');
      assert.ok(skills.detail.includes('(global: ax-plan)'), skills.detail);
    });
  });
  const failFiles = withoutFiles(warnFiles, '.agents/skills/ax-review/SKILL.md');
  withAxisDir(failFiles, (dir, axis) => {
    const fakeHome = path.join(dir, 'fakehome');
    withEnv({ HOME: fakeHome, USERPROFILE: fakeHome }, () => {
      const r = axis(['doctor']);
      assert.equal(r.status, 1, r.stderr);
      assert.ok(r.stdout.includes('fail skills: missing SKILL.md: ax-review (global: ax-plan)'), r.stdout);
    });
  });
  withAxisDir(doctorHealthyFiles(), (dir, axis) => {
    withEnv({ HOME: '~' }, () => {
      const r = axis(['doctor', '--json']);
      assert.equal(r.status, 0, r.stderr);
      const out = JSON.parse(r.stdout);
      for (const check of out.checks) {
        for (const value of [check.detail, check.fix].filter((v) => typeof v === 'string')) {
          assert.ok(!/(^|[\s"'(=])~[/\\]/.test(value), `tilde home segment in ${check.name}: ${value}`);
          assert.ok(!value.startsWith('~'), `tilde-leading value in ${check.name}: ${value}`);
        }
      }
    });
  });
});
test('axis.mjs doctor detects canonical drift, missing local copy, and missing canonical', () => {
  withAxisDir(doctorHealthyFiles({ '.axis/axis.mjs': CANONICAL_AXIS + '\n// drift\n' }), (dir, axis) => {
    const r = axis(['doctor']);
    assert.equal(r.status, 0, r.stderr);
    const canon = path.join(SKILLS_DIR, 'ax-init', 'axis.mjs');
    const local = path.resolve(dir, '.axis', 'axis.mjs');
    assert.ok(r.stdout.includes(`warn canonical-drift: local axis.mjs differs from canonical (${canon})`), r.stdout);
    assert.ok(r.stdout.includes(`  fix: node "${canon}" sync --diff "${local}" "${canon}"`), r.stdout);
  });
  withAxisDir(withoutFiles(doctorHealthyFiles(), '.axis/axis.mjs'), (dir, axis) => {
    const r = axis(['doctor']);
    assert.equal(r.status, 1, r.stderr);
    assert.ok(r.stdout.includes('fail canonical-drift: local axis.mjs missing'), r.stdout);
    assert.ok(r.stdout.includes('fail commands: local axis.mjs missing'), r.stdout);
  });
  withAxisDir(doctorHealthyFiles({ 'axis.mjs': CANONICAL_AXIS }), (dir, axis) => {
    const noHome = path.join(dir, 'nohome');
    withEnv({ HOME: noHome, USERPROFILE: noHome }, () => {
      const r = axis(['doctor']);
      assert.equal(r.status, 0, r.stderr);
      assert.ok(r.stdout.includes('warn canonical-drift: canonical axis.mjs not found (tried: '), r.stdout);
      assert.ok(r.stdout.includes(path.join('.agents', 'skills', 'ax-init', 'axis.mjs')), r.stdout);
      assert.ok(r.stdout.includes('ok skills: 7/7 SKILL.md present'), r.stdout);
    });
  });
});
test('axis.mjs doctor --check-upstream tolerates unwritable update cache', async () => {
  await withFetchStub(async () => ({ ok: true, status: 200, json: async () => ({ tag_name: 'v0.3.0' }) }), () => withAxisDir(doctorHealthyFiles(), async (dir, axis) => {
    fs.mkdirSync(path.join(dir, '.axis', 'update-check.json'), { recursive: true });
    const r = await axis(['doctor', '--check-upstream', '--json']);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    const up = out.checks.at(-1);
    assert.equal(up.name, 'upstream');
    assert.equal(up.status, 'warn');
    assert.ok(up.detail.includes('newer version available: installed 0.2.11, latest 0.3.0'), up.detail);
    assert.ok(!r.stderr.includes('    at '), r.stderr);
  }));
});
test('axis.mjs doctor expands ~/ HOME and win32 /c/ HOME forms', () => {
  withAxisDir(doctorHealthyFiles(), (dir, axis) => {
    withEnv({ HOME: '~/fakehome-rel' }, () => {
      const r = axis(['doctor', '--json']);
      assert.equal(r.status, 0, r.stderr);
      const out = JSON.parse(r.stdout);
      for (const check of out.checks) {
        for (const value of [check.detail, check.fix].filter((v) => typeof v === 'string')) {
          assert.ok(!/(^|[\s"'(=])~[/\\]/.test(value), `tilde home segment in ${check.name}: ${value}`);
          assert.ok(!value.startsWith('~'), `tilde-leading value in ${check.name}: ${value}`);
        }
      }
    });
  });
  if (process.platform !== 'win32') return;
  withAxisDir(withoutFiles(doctorHealthyFiles(), '.agents/skills/ax-review/SKILL.md'), (dir, axis) => {
    const fakeHome = path.join(dir, 'fakehome');
    const globalSkill = path.join(fakeHome, '.agents', 'skills', 'ax-review', 'SKILL.md');
    fs.mkdirSync(path.dirname(globalSkill), { recursive: true });
    fs.writeFileSync(globalSkill, '---\nname: ax-review\n---\n');
    const slashHome = '/' + fakeHome.replace(/\\/g, '/').replace(/^([a-zA-Z]):/, '$1');
    withEnv({ HOME: slashHome, USERPROFILE: slashHome }, () => {
      const r = axis(['doctor']);
      assert.ok(r.stdout.includes('(global: ax-review)'), r.stdout);
    });
  });
});
test('axis.mjs doctor commands check names missing dispatch commands', () => {
  const stripped = CANONICAL_AXIS.split("cmd === 'glossary'").join("cmd === 'glossary-x'");
  withAxisDir(doctorHealthyFiles({ '.axis/axis.mjs': stripped }), (dir, axis) => {
    const r = axis(['doctor']);
    assert.equal(r.status, 1, r.stderr);
    assert.ok(r.stdout.includes('fail commands: missing commands: glossary'), r.stdout);
    assert.ok(r.stdout.includes('fix: update axis.mjs via sync gate (shared.md §Sync gate)'), r.stdout);
  });
  const noDoctor = CANONICAL_AXIS.split("cmd === 'doctor'").join("cmd === 'doctor-old'");
  withAxisDir(doctorHealthyFiles({ '.axis/axis.mjs': noDoctor }), (dir, axis) => {
    const r = axis(['doctor']);
    assert.equal(r.status, 1, r.stderr);
    assert.ok(r.stdout.includes('fail commands: missing commands: doctor'), r.stdout);
    assert.ok(r.stdout.includes('fix: update axis.mjs via sync gate (shared.md §Sync gate)'), r.stdout);
  });
});
test('axis.mjs doctor guards unreadable context.md and still prints full report', () => {
  withAxisDir(doctorHealthyFiles(), (dir, axis) => {
    const contextPath = path.join(dir, '.axis', 'context.md');
    fs.rmSync(contextPath);
    fs.mkdirSync(contextPath);
    const r = axis(['doctor']);
    assert.equal(r.status, 1, r.stderr);
    assert.equal(r.stderr, '');
    assert.ok(r.stdout.includes('fail preferences: context.md unreadable: EISDIR'), r.stdout);
    assert.ok(r.stdout.includes('fix: check file permissions'), r.stdout);
    assert.ok(r.stdout.includes('fail adr-index: context.md unreadable: EISDIR'), r.stdout);
    assert.ok(r.stdout.includes('ok skills: 7/7 SKILL.md present'), r.stdout);
    assert.ok(r.stdout.includes('ok canonical-drift:'), r.stdout);
    assert.ok(r.stdout.includes('ok commands: 9/9 commands present'), r.stdout);
    assert.ok(!r.stdout.includes('    at '), r.stdout);
    const json = axis(['doctor', '--json']);
    assert.equal(json.status, 1, json.stderr);
    const out = JSON.parse(json.stdout);
    assert.equal(out.exitCode, 1);
    assert.equal(out.checks.length, 6);
    assert.ok(out.checks.find((c) => c.name === 'preferences').detail.includes('EISDIR'), json.stdout);
    assert.ok(out.checks.find((c) => c.name === 'adr-index').detail.includes('EISDIR'), json.stdout);
  });
});
test('axis.mjs doctor canonical candidates ignore stray root ax-init and use running ax-init only', () => {
  withAxisDir(doctorHealthyFiles({
    'axis.mjs': CANONICAL_AXIS,
    'ax-init/axis.mjs': '// stale stray canonical\n',
  }), (dir, axis) => {
    const noHome = path.join(dir, 'nohome');
    withEnv({ HOME: noHome, USERPROFILE: noHome }, () => {
      const r = axis(['doctor']);
      assert.equal(r.status, 0, r.stderr);
      assert.ok(r.stdout.includes('warn canonical-drift: canonical axis.mjs not found (tried: '), r.stdout);
      assert.ok(!r.stdout.includes(path.join(dir, 'ax-init', 'axis.mjs')), r.stdout);
    });
  });
});
test('axis.mjs doctor adr-index check reports stale and malformed states', () => {
  withAxisDir(doctorHealthyFiles({ 'docs/adr/0002-y.md': '# 0002: Y\n' }), (dir, axis) => {
    const r = axis(['doctor']);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.includes('warn adr-index:'), r.stdout);
    assert.ok(r.stdout.includes('adr-refresh'), r.stdout);
  });
  const malformedCtx = '# Context\n\n## Preferences\n- **axis-sync:** ask\n\n## ADR Index\nbad line\n';
  withAxisDir(doctorHealthyFiles({ '.axis/context.md': malformedCtx }), (dir, axis) => {
    const r = axis(['doctor']);
    assert.equal(r.status, 1, r.stderr);
    assert.ok(r.stdout.includes('fail adr-index:'), r.stdout);
    assert.ok(r.stdout.includes('adr-refresh'), r.stdout);
  });
  const noSection = '# Context\n\n## Preferences\n- **axis-sync:** ask\n';
  withAxisDir(doctorHealthyFiles({ '.axis/context.md': noSection }), (dir, axis) => {
    const r = axis(['doctor']);
    assert.equal(r.status, 1, r.stderr);
    assert.ok(r.stdout.includes('fail adr-index:'), r.stdout);
  });
});
test('axis.mjs doctor warns when Preferences section absent', () => {
  const ctx = '# Context\n\n## ADR Index\ndocs/adr/0001-x.md — X [x]\n';
  withAxisDir(doctorHealthyFiles({ '.axis/context.md': ctx }), (dir, axis) => {
    const r = axis(['doctor']);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.includes('warn preferences: no Preferences section in context.md'), r.stdout);
    assert.ok(r.stdout.includes('fix: add a ## Preferences section or run /ax-init'), r.stdout);
  });
});
test('axis.mjs doctor writes nothing to fixture files', () => {
  withAxisDir(doctorHealthyFiles(), (dir, axis) => {
    const before = doctorSnapshot(dir);
    const human = axis(['doctor']);
    assert.equal(human.status, 0, human.stderr);
    const json = axis(['doctor', '--json']);
    assert.equal(json.status, 0, json.stderr);
    assert.deepEqual(doctorSnapshot(dir), before);
  });
});
test('axis.mjs doctor usage errors and USAGE token', () => {
  withAxisDir({}, (dir, axis) => {
    const unknown = axis(['bogus']);
    assert.equal(unknown.status, 2);
    assert.ok(unknown.stderr.includes('doctor [--json] [--check-upstream] [startDir]'), unknown.stderr);
    for (const args of [['doctor', '--json', '--json'], ['doctor', dir, dir], ['doctor', '--bogus'], ['doctor', '--json', '--json', dir], ['doctor', ''], ['doctor', '--check-upstream', '--check-upstream']]) {
      const r = axis(args);
      assert.equal(r.status, 2, args.join(' '));
      assert.equal(r.stdout, '');
      assert.ok(r.stderr.startsWith('axis: usage:'), r.stderr);
    }
  });
});

test('axis.mjs doctor reports version and omits upstream without flag', () => {
  withFetchStub(() => { throw new Error('network must not be called'); }, () => {
    withAxisDir(doctorHealthyFiles(), (dir, axis) => {
      const human = axis(['doctor']);
      assert.equal(human.status, 0, human.stderr);
      assert.equal(human.stdout.split('\n')[1], 'version: 0.2.11');
      assert.ok(!human.stdout.includes('upstream:'), human.stdout);
      const json = axis(['doctor', '--json']);
      const out = JSON.parse(json.stdout);
      assert.equal(out.version, '0.2.11');
      assert.deepEqual(out.checks.map((c) => c.name), ['axis-root', 'preferences', 'skills', 'canonical-drift', 'commands', 'adr-index']);
      assert.ok(!fs.existsSync(path.join(dir, '.axis', 'update-check.json')));
    });
  });
});
test('axis.mjs doctor --check-upstream fetches once, caches result, and warns on newer tag', async () => {
  let calls = 0;
  const seen = [];
  const fetchOk = async (url, opts) => {
    calls++;
    seen.push({ url, opts });
    return { ok: true, status: 200, json: async () => ({ tag_name: 'v0.3.0' }) };
  };
  await withFetchStub(fetchOk, () => withAxisDir(doctorHealthyFiles(), async (dir, axis) => {
    const r = await axis(['doctor', '--check-upstream', '--json']);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.version, '0.2.11');
    const upstream = out.checks.at(-1);
    assert.equal(upstream.name, 'upstream');
    assert.equal(upstream.status, 'warn');
    assert.equal(upstream.detail, 'newer version available: installed 0.2.11, latest 0.3.0');
    assert.equal(upstream.fix, 'npx skills update --source emngny/axis-skills -p');
    assert.equal(calls, 1);
    assert.equal(seen[0].url, 'https://api.github.com/repos/emngny/axis-skills/releases/latest');
    assert.equal(seen[0].opts.headers.Accept, 'application/vnd.github+json');
    assert.equal(seen[0].opts.headers['User-Agent'], 'axis-doctor');
    assert.ok(seen[0].opts.signal);
    const cachePath = path.join(dir, '.axis', 'update-check.json');
    const cache = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    assert.equal(cache.upstreamVersion, '0.3.0');
    assert.ok(Number.isFinite(Date.parse(cache.checkedAt)));
    assert.ok(!Object.prototype.hasOwnProperty.call(cache, 'dismissedVersion'));
    const second = await axis(['doctor', '--check-upstream', '--json']);
    assert.equal(JSON.parse(second.stdout).checks.at(-1).status, 'warn');
    assert.equal(calls, 1);
    const human = await axis(['doctor', '--check-upstream']);
    assert.ok(human.stdout.includes('version: 0.2.11'), human.stdout);
    assert.ok(human.stdout.includes('warn upstream: newer version available: installed 0.2.11, latest 0.3.0'), human.stdout);
    assert.equal(calls, 1);
  }));
});
test('axis.mjs doctor --check-upstream preserves dismissedVersion and snoozeUntil on rewrite', async () => {
  const stale = {
    checkedAt: new Date(Date.now() - 25 * 3600 * 1000).toISOString(),
    upstreamVersion: '0.2.0',
    dismissedVersion: '0.3.0',
    snoozeUntil: '2999-01-01T00:00:00.000Z',
  };
  await withFetchStub(async () => ({ ok: true, status: 200, json: async () => ({ tag_name: 'v0.3.0' }) }), () => withAxisDir(doctorHealthyFiles({ '.axis/update-check.json': JSON.stringify(stale) }), async (dir, axis) => {
    const r = await axis(['doctor', '--check-upstream', '--json']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).checks.at(-1).detail, 'newer version available: installed 0.2.11, latest 0.3.0');
    const cache = JSON.parse(fs.readFileSync(path.join(dir, '.axis', 'update-check.json'), 'utf8'));
    assert.equal(cache.upstreamVersion, '0.3.0');
    assert.equal(cache.dismissedVersion, '0.3.0');
    assert.equal(cache.snoozeUntil, '2999-01-01T00:00:00.000Z');
  }));
});
test('axis.mjs doctor --check-upstream reports up to date, skipped failures, and negative cache', async () => {
  await withFetchStub(async () => ({ ok: true, status: 200, json: async () => ({ tag_name: 'v0.2.11' }) }), () => withAxisDir(doctorHealthyFiles(), async (dir, axis) => {
    const r = await axis(['doctor', '--check-upstream', '--json']);
    const up = JSON.parse(r.stdout).checks.at(-1);
    assert.equal(up.status, 'ok');
    assert.equal(up.detail, 'up to date (0.2.11)');
  }));
  let calls = 0;
  await withFetchStub(async () => { calls++; throw new Error('network down'); }, () => withAxisDir(doctorHealthyFiles(), async (dir, axis) => {
    const r = await axis(['doctor', '--check-upstream', '--json']);
    assert.equal(r.status, 0, r.stderr);
    const up = JSON.parse(r.stdout).checks.at(-1);
    assert.equal(up.status, 'ok');
    assert.equal(up.detail, 'upstream check skipped: network error');
    const cache = JSON.parse(fs.readFileSync(path.join(dir, '.axis', 'update-check.json'), 'utf8'));
    assert.equal(cache.upstreamVersion, null);
    const second = await axis(['doctor', '--check-upstream', '--json']);
    assert.equal(JSON.parse(second.stdout).checks.at(-1).detail, 'upstream check skipped: no release data (cached)');
    assert.equal(calls, 1);
  }));
  await withFetchStub(async () => { const err = new Error('slow'); err.name = 'TimeoutError'; throw err; }, () => withAxisDir(doctorHealthyFiles(), async (dir, axis) => {
    const r = await axis(['doctor', '--check-upstream', '--json']);
    assert.equal(JSON.parse(r.stdout).checks.at(-1).detail, 'upstream check skipped: timeout');
  }));
  calls = 0;
  await withFetchStub(async () => { calls++; return { ok: false, status: 404, json: async () => ({}) }; }, () => withAxisDir(doctorHealthyFiles(), async (dir, axis) => {
    const r = await axis(['doctor', '--check-upstream', '--json']);
    const up = JSON.parse(r.stdout).checks.at(-1);
    assert.equal(up.status, 'ok');
    assert.ok(up.detail.startsWith('upstream check skipped:'), up.detail);
    const second = await axis(['doctor', '--check-upstream', '--json']);
    assert.equal(JSON.parse(second.stdout).checks.at(-1).detail, 'upstream check skipped: no release data (cached)');
    assert.equal(calls, 1);
  }));
  await withFetchStub(async () => ({ ok: true, status: 200, json: async () => ({ tag_name: 'release-x' }) }), () => withAxisDir(doctorHealthyFiles(), async (dir, axis) => {
    const r = await axis(['doctor', '--check-upstream', '--json']);
    const up = JSON.parse(r.stdout).checks.at(-1);
    assert.equal(up.status, 'ok');
    assert.ok(up.detail.startsWith('upstream check skipped:'), up.detail);
    const cache = JSON.parse(fs.readFileSync(path.join(dir, '.axis', 'update-check.json'), 'utf8'));
    assert.equal(cache.upstreamVersion, null);
  }));
});
test('axis.mjs doctor --check-upstream honors cache freshness boundaries and ignores dismiss/snooze', async () => {
  const failFetch = async () => { throw new Error('must not fetch'); };
  const fresh = {
    checkedAt: new Date().toISOString(),
    upstreamVersion: '0.3.0',
    dismissedVersion: '0.3.0',
    snoozeUntil: '2999-01-01T00:00:00.000Z',
  };
  await withFetchStub(failFetch, () => withAxisDir(doctorHealthyFiles({ '.axis/update-check.json': JSON.stringify(fresh) }), async (dir, axis) => {
    const r = await axis(['doctor', '--check-upstream', '--json']);
    const up = JSON.parse(r.stdout).checks.at(-1);
    assert.equal(up.status, 'warn');
    assert.equal(up.detail, 'newer version available: installed 0.2.11, latest 0.3.0');
  }));
  const corruptSnooze = { checkedAt: new Date().toISOString(), upstreamVersion: '0.3.0', dismissedVersion: '0.2.0', snoozeUntil: 12345 };
  await withFetchStub(failFetch, () => withAxisDir(doctorHealthyFiles({ '.axis/update-check.json': JSON.stringify(corruptSnooze) }), async (dir, axis) => {
    const r = await axis(['doctor', '--check-upstream', '--json']);
    assert.equal(JSON.parse(r.stdout).checks.at(-1).status, 'warn');
  }));
  for (const checkedAt of [
    new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
    new Date(Date.now() + 3600 * 1000).toISOString(),
  ]) {
    let calls = 0;
    const cache = { checkedAt, upstreamVersion: '0.2.0' };
    await withFetchStub(async () => { calls++; return { ok: true, status: 200, json: async () => ({ tag_name: 'v0.3.0' }) }; }, () => withAxisDir(doctorHealthyFiles({ '.axis/update-check.json': JSON.stringify(cache) }), async (dir, axis) => {
      const r = await axis(['doctor', '--check-upstream', '--json']);
      assert.equal(JSON.parse(r.stdout).checks.at(-1).detail, 'newer version available: installed 0.2.11, latest 0.3.0');
      assert.equal(calls, 1);
    }));
  }
  let calls = 0;
  await withFetchStub(async () => { calls++; return { ok: true, status: 200, json: async () => ({ tag_name: 'v0.3.0' }) }; }, () => withAxisDir(doctorHealthyFiles({ '.axis/update-check.json': '{not json' }), async (dir, axis) => {
    const r = await axis(['doctor', '--check-upstream', '--json']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).checks.at(-1).detail, 'newer version available: installed 0.2.11, latest 0.3.0');
    assert.equal(calls, 1);
  }));
  let positiveCalls = 0;
  const positive2h = { checkedAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(), upstreamVersion: '0.3.0' };
  await withFetchStub(async () => { positiveCalls++; throw new Error('must not fetch'); }, () => withAxisDir(doctorHealthyFiles({ '.axis/update-check.json': JSON.stringify(positive2h) }), async (dir, axis) => {
    const r = await axis(['doctor', '--check-upstream', '--json']);
    assert.equal(JSON.parse(r.stdout).checks.at(-1).detail, 'newer version available: installed 0.2.11, latest 0.3.0');
    assert.equal(positiveCalls, 0);
  }));
  let negativeCalls = 0;
  await withFetchStub(async () => { negativeCalls++; throw new Error('offline'); }, () => withAxisDir(doctorHealthyFiles(), async (dir, axis) => {
    const first = await axis(['doctor', '--check-upstream', '--json']);
    assert.equal(JSON.parse(first.stdout).checks.at(-1).detail, 'upstream check skipped: network error');
    assert.equal(negativeCalls, 1);
    const cachePath = path.join(dir, '.axis', 'update-check.json');
    const cache = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    assert.equal(cache.upstreamVersion, null);
    cache.checkedAt = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
    fs.writeFileSync(cachePath, JSON.stringify(cache), 'utf8');
    const second = await axis(['doctor', '--check-upstream', '--json']);
    assert.equal(JSON.parse(second.stdout).checks.at(-1).detail, 'upstream check skipped: network error');
    assert.equal(negativeCalls, 2);
  }));
});
test('axis.mjs doctor --check-upstream uses global fix when project skills dir is absent', async () => {
  const files = doctorHealthyFiles();
  for (const key of Object.keys(files)) if (key.startsWith('.agents/')) delete files[key];
  for (const name of DOCTOR_SKILLS) {
    files[`fakehome/.agents/skills/${name}/SKILL.md`] = `---\nname: ${name}\n---\n`;
    if (name !== 'ax-fix') files[`fakehome/.agents/skills/${name}/references/detail.md`] = '# detail\n';
  }
  await withFetchStub(async () => ({ ok: true, status: 200, json: async () => ({ tag_name: 'v0.3.0' }) }), () => withAxisDir(files, async (dir, axis) => {
    const fakeHome = path.join(dir, 'fakehome');
    await withEnv({ HOME: fakeHome, USERPROFILE: fakeHome }, async () => {
      const r = await axis(['doctor', '--check-upstream', '--json']);
      assert.equal(r.status, 0, r.stderr);
      const up = JSON.parse(r.stdout).checks.at(-1);
      assert.equal(up.fix, 'npx skills update --source emngny/axis-skills -g');
      assert.ok(!fs.existsSync(path.join(dir, '.agents', 'skills')));
    });
  }));
});
test('axis.mjs doctor --check-upstream skips without cache write when fetch is unavailable', async () => {
  await withFetchStub(undefined, () => withAxisDir(doctorHealthyFiles(), async (dir, axis) => {
    const r = await axis(['doctor', '--check-upstream', '--json']);
    assert.equal(r.status, 0, r.stderr);
    const up = JSON.parse(r.stdout).checks.at(-1);
    assert.equal(up.status, 'ok');
    assert.ok(up.detail.startsWith('upstream check skipped:'), up.detail);
    assert.ok(!fs.existsSync(path.join(dir, '.axis', 'update-check.json')));
  }));
});
test('axis.mjs doctor --check-upstream omits upstream when axis-root fails', () => {
  withFetchStub(() => { throw new Error('network must not be called'); }, () => {
    withAxisDir({}, (dir, axis) => {
      const r = axis(['doctor', '--check-upstream', '--json']);
      assert.equal(r.status, 1, r.stderr);
      const out = JSON.parse(r.stdout);
      assert.equal(out.version, '0.2.11');
      assert.deepEqual(out.checks.map((c) => c.name), ['axis-root']);
    });
  });
});

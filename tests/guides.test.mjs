import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { EXPECTED_SKILLS, ROOT, SKILLS_DIR, assertTokens, runGit, skillFullText } from './helpers.mjs';

function guideTextElementTexts(content, tag) {
  return [...content.matchAll(new RegExp('<' + tag + '\\b[^>]*>(.*?)</' + tag + '>', 'gs'))]
    .map(([, inner]) => inner.replace(/<[^>]*>/g, '').trim());
}
function guideSectionParagraphCounts(content) {
  return content.split(/(?=<h2[\s>])/).map((section) => (section.match(/<p[\s>]/g) || []).length);
}

function withBuildFixture(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-build-'));
  try {
    fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(root, 'guide-src'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'scripts', 'build-guides.mjs'), path.join(root, 'scripts', 'build-guides.mjs'));
    return run(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('docs examples exist and are labeled', () => {
  for (const name of ['example-brief.md', 'example-plan.md']) {
    const content = fs.readFileSync(path.join(ROOT, 'docs', 'examples', name), 'utf8');
    assert.ok(content.includes('EXAMPLE ONLY'), `${name}: example label missing`);
  }
  const brief = fs.readFileSync(path.join(ROOT, 'docs', 'examples', 'example-brief.md'), 'utf8').replace(/\r\n?/g, '\n');
  const plan = fs.readFileSync(path.join(ROOT, 'docs', 'examples', 'example-plan.md'), 'utf8').replace(/\r\n?/g, '\n');
  assert.ok(brief.includes('**Status:** LOCKED\n**Size:** M\n**Host subagents:** supported'), 'example-brief.md: Size/Host subagents header missing or misplaced');
  assert.ok(brief.includes('## Test Waiver\n- None'), 'example-brief.md: Test Waiver section missing');
  assert.ok(!brief.includes('| -> '), 'example-brief.md: stray -> prefix in table cell');
  assert.ok(plan.includes('**Status:** DRAFT\n**Brief:** example-brief.md'), 'example-plan.md: Status/Brief header drift');
  assert.ok(plan.includes('**Brief:** example-brief.md\n**Size:** M'), 'example-plan.md: Size field missing or misplaced');
  assert.ok(plan.includes('- Baseline: PASS 12/12'), 'example-plan.md: Baseline example value missing');
  assert.ok(!plan.includes('<PASS'), 'example-plan.md: raw Baseline placeholder remains');
  assert.ok(!plan.includes('passed/total'), 'example-plan.md: raw Baseline placeholder remains');
  assert.ok(plan.includes('node --test tests/*.test.mjs'), 'example-plan.md: real test command missing');
  assert.ok(!plan.includes('validate-skills'), 'example-plan.md: nonexistent test command remains');
});
test('Turkish and English guides exist', () => {
  for (const guide of ['axis-howto.tr.html', 'axis-howto.en.html']) {
    const guidePath = path.join(ROOT, guide);
    assert.ok(fs.existsSync(guidePath), `${guide}: missing`);
    assert.ok(fs.readFileSync(guidePath, 'utf8').length > 0, `${guide}: is empty`);
  }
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
    '.agents/skills/ax-fix/extra.md',
    '.agents/skills/ax-code/nested/foo.md',
    'evals/notes.txt',
    'evals/tasks/sub/x.json',
    'scripts/other.mjs',
  ];
  const adrPaths = fs.readdirSync(path.join(ROOT, 'docs', 'adr')).filter((n) => n.endsWith('.md')).map((n) => `docs/adr/${n}`); const wantedPaths = ['AGENTS.md', 'assets/axis-logo.png', 'guide-src/template.html', 'guide-src/strings.en.json', 'guide-src/strings.tr.json', 'scripts/build-guides.mjs', 'scripts/eval.mjs', 'tests/eval.live.mjs', 'evals/tasks/trivial-1.json', ...adrPaths, ...EXPECTED_SKILLS.map((name) => `.agents/skills/${name}/SKILL.md`), ...EXPECTED_SKILLS.flatMap((name) => fs.existsSync(path.join(SKILLS_DIR, name, 'references', 'detail.md')) ? [`.agents/skills/${name}/references/detail.md`] : [])];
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
  assert.deepEqual(headings, ['# axis-skills', '## Workflow', '## Install', '## Quick Start', '## Update', '## Supported environments', '## Skills', '## What we did well', '## How AXIS compares', '## License'], 'README: heading sequence differs');
  for (const command of ['npx skills add emngny/axis-skills', 'npx skills update --source emngny/axis-skills -p', 'npx skills update --source emngny/axis-skills -g']) {
    assert.ok(trimmed.includes(command), `README: missing exact command line: ${command}`);
  }
  const cliLine = trimmed.find((line) => line.includes('also exposes'));
  assert.ok(cliLine, 'README: missing CLI highlight line');
  for (const token of ['including', 'discover', 'select', 'set-status', 'complete', 'archive', 'adr-refresh']) {
    assert.ok(cliLine.includes(token), `README CLI highlight line: missing ${token}`);
  }
});
test('README links full guide and the guide exists', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('axis-howto.en.html'), 'README: missing link to axis-howto.en.html');
  assert.ok(fs.existsSync(path.join(ROOT, 'axis-howto.en.html')), 'axis-howto.en.html: missing');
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
  assertTokens(en, ['disable-model-invocation: true', 'None of the seven skills'], 'EN guide: seven-skills claim missing');
  assertTokens(tr, ['disable-model-invocation: true', 'hiçbirinde'], 'TR guide: seven-skills claim missing');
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
      lBadge: '↻ New Chat (L recommended',
      badge: '↻ New Chat (recommended)',
      mTokens: ['plan->resolve', 'code->review', 'resolve->code', 'always ask', 'automatically', '/ax-review'],
      exact: ['only the plan->resolve and code->review handoffs skip the ask', 'resolve->code, grill, and init handoffs always ask', 'With auto-continue on, code->review loads <code>/ax-review</code> automatically'],
      stale: 'recommended only between',
      categories: ['fake-green test', 'missed change source'],
    },
    TR: {
      lBadge: '↻ Yeni Sohbet (L önerilir',
      badge: '↻ Yeni Sohbet (önerilen)',
      mTokens: ['plan->resolve', 'code->review', 'resolve->code', 'her zaman sorar', 'otomatik yükler', '/ax-review'],
      exact: ['yalnız plan->resolve ve code->review geçişleri sormadan geçer', 'resolve->code, grill ve init geçişleri her zaman sorar', "Auto-continue kayıtlıyken code->review, <code>/ax-review</code>'i otomatik yükler"],
      stale: 'yalnızca /ax-code ile /ax-review arasında',
      categories: ['sahte-yeşil test', 'kaçırılan değişim kaynağı'],
    },
  };
  for (const [name, content] of guides) {
    const marker = content.indexOf('<!-- 2. GOLDEN RULES -->');
    assert.ok(marker >= 0, `${name} guide: GOLDEN RULES marker not found`);
    const mainRegion = content.slice(0, marker);
    const badges = [...mainRegion.matchAll(/<span class="reset-badge">(.*?)<\/span>/g)].map(([, t]) => t);
    assert.ok(badges.length >= 2, `${name} guide: main-diagram reset badges missing`);
    assertTokens(badges.join('\n'), [expected[name].lBadge, expected[name].badge], `${name} guide: main-diagram badge tokens missing`);
    const lAt = mainRegion.indexOf(expected[name].lBadge);
    assert.ok(lAt >= 0 && mainRegion.indexOf(expected[name].badge, lAt + expected[name].lBadge.length) > lAt, `${name} guide: L badge must precede plain badge`);
    assertTokens(content, expected[name].mTokens, `${name} guide: Context Reset card M sentence tokens missing`);
    assertTokens(content, expected[name].exact, `${name} guide: exact auto-transition sentences missing`);
    assert.ok(!content.includes(expected[name].stale), `${name} guide: stale fresh-chat recommendation remains`);
    const scopedStrings = JSON.parse(fs.readFileSync(path.join(ROOT, 'guide-src', `strings.${name.toLowerCase()}.json`), 'utf8'));
    const scopedText = scopedStrings.t19_l337 + '\n' + scopedStrings.t73_l495;
    assertTokens(scopedText, expected[name].exact, `${name} guide strings: exact auto-transition sentences missing in t19/t73`);
    assert.ok(!scopedText.includes(expected[name].stale), `${name} guide strings: stale fresh-chat recommendation remains in t19/t73`);
    for (const category of expected[name].categories) {
      assert.ok(content.includes(category), `${name} guide: missing review category ${category}`);
    }
  }
});
test('ADR 0018 records ask-before-excluding archive behavior', () => {
  const adr = fs.readFileSync(path.join(ROOT, 'docs', 'adr', '0018-commit-archived-artifacts-when-tracked.md'), 'utf8');
  assertTokens(adr, ['asks the user before commit', 'tracked deletions'], 'ADR 0018: ask-before-excluding clause missing');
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
test('guides use dated artifact names', () => {
  const guides = [path.join(ROOT, 'axis-howto.en.html'), path.join(ROOT, 'axis-howto.tr.html')];
  for (const guide of guides) {
    const content = fs.readFileSync(guide, 'utf8');
    const decoded = content.replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    assert.ok(decoded.includes('01-YYYY-MM-DD-<topic>-brief.md'), `${path.basename(guide)}: dated brief pattern missing`);
    assert.ok(decoded.includes('02-YYYY-MM-DD-<topic>-plan.md'), `${path.basename(guide)}: dated plan pattern missing`);
  }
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
test('newest ADR keeps Context and Decision blocks at 2 physical lines each', () => {
  const adrs = fs.readdirSync(path.join(ROOT, 'docs', 'adr'))
    .filter((name) => /^\d{4}-.*\.md$/.test(name))
    .sort((a, b) => Number(b.slice(0, 4)) - Number(a.slice(0, 4)));
  const newest = adrs[0];
  const lines = fs.readFileSync(path.join(ROOT, 'docs', 'adr', newest), 'utf8').split(/\r?\n/);
  const contextIndex = lines.findIndex((line) => line.startsWith('Context:'));
  assert.ok(contextIndex >= 0, `${newest}: Context: line missing`);
  const decisionIndex = lines.findIndex((line, index) => index > contextIndex && line.startsWith('Decision:'));
  assert.ok(decisionIndex >= 0, `${newest}: Decision: line missing`);
  const consequencesIndex = lines.findIndex((line, index) => index > decisionIndex && line.startsWith('Consequences:'));
  assert.ok(consequencesIndex >= 0, `${newest}: Consequences: line missing`);
  assert.equal(decisionIndex - contextIndex, 2, `${newest}: Context block must be 2 physical lines`);
  assert.equal(consequencesIndex - decisionIndex, 2, `${newest}: Decision block must be 2 physical lines`);
});
test('.gitattributes pins LF for md and mjs and target files use LF', () => {
  const gitattributes = fs.readFileSync(path.join(ROOT, '.gitattributes'), 'utf8');
  assert.ok(gitattributes.includes('*.md text eol=lf'), '.gitattributes: missing *.md rule');
  assert.ok(gitattributes.includes('*.mjs text eol=lf'), '.gitattributes: missing *.mjs rule');
  assert.ok(gitattributes.includes('*.html text eol=lf'), '.gitattributes: missing *.html rule');
  assert.ok(gitattributes.includes('*.json text eol=lf'), '.gitattributes: missing *.json rule');
  assert.ok(gitattributes.includes('.gitignore text eol=lf'), '.gitattributes: missing .gitignore rule');
  const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  assert.ok(gitignore.split(/\r?\n/).includes('!/.gitattributes'), '.gitignore: missing !/.gitattributes');
  for (const rel of [
    '.agents/skills/ax-init/SKILL.md',
    '.agents/skills/ax-grill/SKILL.md',
    '.agents/skills/ax-resolve/SKILL.md',
    '.agents/skills/ax-code/SKILL.md',
    '.agents/skills/ax-init/axis.mjs',
    'axis-howto.en.html',
    'axis-howto.tr.html',
    'guide-src/template.html',
    'guide-src/strings.en.json',
    'guide-src/strings.tr.json',
  ]) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!content.includes('\r\n'), `${rel}: contains CRLF`);
  }
});
test('guides describe READY inspection path in EN and TR', () => {
  const en = fs.readFileSync(path.join(ROOT, 'axis-howto.en.html'), 'utf8');
  const tr = fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8');
  assertTokens(en, ['status-changing review', 'the plan must be'], 'EN guide: READY inspection sentence missing');
  assertTokens(tr, ['Durum değiştiren', 'review için plan'], 'TR guide: READY inspection sentence missing');
  assertTokens(en, ['READY_FOR_REVIEW', 'to inspect a'], 'EN guide: READY_FOR_REVIEW requirement or inspection path missing');
  assertTokens(en, ['select that exact plan path', 'explicitly'], 'EN guide: explicit selection clause missing');
  assertTokens(tr, ['READY_FOR_REVIEW</code> olmalıdır'], 'TR guide: READY_FOR_REVIEW şartı eksik');
  assertTokens(tr, ['/ax-review</code>', 'açıkça seçin'], 'TR guide: açık seçim clause eksik');
  assert.ok(en.includes('Audit + Approved Fixes'), 'EN guide: review badge not renamed');
  assert.ok(!en.includes('Read-Only Audit'), 'EN guide: stale review badge remains');
  assert.ok(tr.includes('Denetim + Onaylı Düzeltmeler'), 'TR guide: review badge not renamed');
  assert.ok(!tr.includes('Salt Denetim'), 'TR guide: stale review badge remains');
});
test('README and guides document host-adaptive skill loading and canonical resolution', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const en = fs.readFileSync(path.join(ROOT, 'axis-howto.en.html'), 'utf8');
  const tr = fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8');
  assertTokens(readme, ['Skill loading', 'host-adaptive'], 'README: skill-loading fallback line missing');
  assert.ok(readme.includes('Canonical <file> resolved via <path>'), 'README: canonical resolution announcement missing');
  assert.ok(readme.includes('~/.agents/skills/ax-init/'), 'README: global candidate path missing');
  assert.ok(en.includes('host-adaptive'), 'EN guide: host-adaptive loading phrase missing');
  assert.ok(tr.includes('host-adaptive'), 'TR guide: host-adaptive loading phrase missing');
  assert.ok(en.includes('handoff block'), 'EN guide: handoff block fallback missing');
  assert.ok(tr.includes('handoff bloğu'), 'TR guide: handoff block fallback missing');
  assertTokens(readme, ['compact shared fallback', 'optional depth'], 'README: compact shared fallback claim missing');
  assertTokens(en, ['compact shared fallback', 'optional depth'], 'EN guide: compact shared fallback claim missing');
  assertTokens(tr, ['kompakt shared fallback', 'opsiyonel derinlik'], 'TR guide: kompakt shared fallback claim missing');
  assertTokens(readme, ['no path downgrades `PLANNED` to `LOCKED`', 'Six `SKILL.md` files carry compact rules'], 'README: corrected status/compact claims missing');
  assert.ok(!readme.includes('OpenCode 2.6.7 (spike)'), 'README: stale OpenCode spike claim remains');
  assert.ok(!en.includes('OpenCode 2.6.7 (spike)'), 'EN guide: stale OpenCode spike claim remains');
  assert.ok(!tr.includes('OpenCode 2.6.7 (spike)'), 'TR guide: stale OpenCode spike claim remains');
  for (const [name, guide] of [['EN', en], ['TR', tr]]) {
    assertTokens(guide, name === 'EN' ? ['resolves the canonical', 'via sibling, project, then global'] : ['canonical <code>axis.mjs</code>', 'sonra global adaylardan çözer'], `${name} guide: canonical resolution mention missing`);
  }
});
test('ax-review missing-steps route, ax-init subdirectory root ask, and README bullet pins', () => {
  const review = fs.readFileSync(path.join(SKILLS_DIR, 'ax-review', 'SKILL.md'), 'utf8');
  const init = skillFullText('ax-init');
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');

  assertTokens(review, ['READY_FOR_REVIEW_S_BRIEF_MISSING_STEPS', '/ax-grill'], 'ax-review: missing-steps -> /ax-grill branch pin missing');

  assertTokens(init, ['strict-ancestor', 'show-toplevel', 'different folder'], 'ax-init: root ask condition pin missing');
  assert.ok(init.includes('repo root (Recommended)'), 'ax-init: repo root option pin missing');
  assert.ok(init.includes('repo root (Recommended) / current folder'), 'ax-init: root ask options pin missing');

  assertTokens(init, ['inside a Git work tree', '--show-toplevel'], 'ax-init: step 2 unversioned condition pin missing');
  assertTokens(init, ['<axis_root>', 'inside no Git work tree'], 'ax-init: step 8 unversioned condition pin missing');
  assertTokens(init, ['only when no ancestor Git work tree'], 'ax-init: multi-repo root option unversioned gate pin missing');
  assert.ok(!init.includes('state plainly that AXIS files stay unversioned'), 'ax-init: stale unversioned sentence remains');
  assertTokens(init, ['first direct child Git repository'], 'ax-init: line ~45 detection condition must stay intact');

  assertTokens(readme, ['Multi-repo aware', 'Git top-level', 'repo root vs current folder', 'immediate child Git repository', '.agents/skills/ax-init/SKILL.md'], 'README: multi-repo bullet pin missing');
  assertTokens(readme, ['`Status: READY`', 'eligible `LOCKED` S brief'], 'README: ax-code LOCKED S brief entry pin missing');
  assertTokens(readme, ['Implement a READY plan', 'locked S brief'], 'README: ax-code table LOCKED S brief entry pin missing');

  assert.ok(readme.includes('/ax-fix'), 'README: /ax-fix missing');
  assert.ok(readme.includes('skills-7'), 'README: skills-7 badge missing');
  assert.ok(fs.readFileSync(path.join(ROOT, 'assets', 'axis-workflow.svg'), 'utf8').includes('/ax-fix'), 'SVG: /ax-fix missing');
  for (const name of ['ax-init', 'ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review', 'ax-fix']) {
    const skill = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    const descriptionLine = skill.split(/\r?\n/).find((line) => line.startsWith('description: '));
    assert.ok(descriptionLine, `${name}: SKILL.md description line missing`);
    const firstSentence = descriptionLine.slice('description: '.length).split(' Use when')[0];
    const row = readme.split(/\r?\n/).find((line) => line.startsWith(`| \`${name}\` |`));
    assert.ok(row, `${name}: README Skills table row missing`);
    assert.equal(row.split('|')[2].trim(), firstSentence, `${name}: README Skills table cell does not mirror frontmatter first sentence`);
  }

  const shared = fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'shared.md'), 'utf8');
  assertTokens(shared, ['Question canceled or dismissed', 'modify no files'], 'shared Locate: cancel-stop pin missing');
  assertTokens(init, ['Question canceled or dismissed', 'Stop here chosen'], 'ax-init: location cancel-stop pin missing');
  const tr = fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8');
  assertTokens(tr, ['(Recommended)</code> (önerilen)', 'işaretli'], 'TR guide: (Recommended) gloss pin missing');
});

test('README and guides document bounded learning loop', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const en = fs.readFileSync(path.join(ROOT, 'axis-howto.en.html'), 'utf8');
  const tr = fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8');
  assertTokens(readme, ['learning loop', 'learning-loop: ask|on|off', 'last 10 archived'], 'README: learning loop tokens missing');
  assertTokens(en, ['learning loop', 'learning-loop: ask|on|off', 'last 10 archived'], 'EN guide: learning loop tokens missing');
  assertTokens(tr, ['öğrenme döngüsü', 'son 10 arşiv', 'learning-loop: ask|on|off'], 'TR guide: learning loop tokens missing');
});

test('README and guides document the evaluation harness', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const en = fs.readFileSync(path.join(ROOT, 'axis-howto.en.html'), 'utf8');
  const tr = fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8');
  assertTokens(readme, ['eval.mjs', '13-task', 'AXIS_EVAL_CMD', '--mode', 'axisUsed'], 'README: eval harness tokens missing');
  assertTokens(en, ['eval.mjs', '13-task', 'AXIS_EVAL_CMD', '--mode', 'axisUsed'], 'EN guide: eval harness tokens missing');
  assertTokens(tr, ['eval.mjs', '13 görevlik', 'AXIS_EVAL_CMD', '--mode', 'axisUsed'], 'TR guide: eval harness tokens missing');
});

test('guides are built from guide-src template without drift', () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-guides-'));
  try {
    const result = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-guides.mjs'), '--out', outDir], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), 'guides built: en, tr');
    const normalize = (buf) => buf.toString('utf8').replace(/\r\n?/g, '\n');
    for (const lang of ['en', 'tr']) {
      const built = fs.readFileSync(path.join(outDir, `axis-howto.${lang}.html`));
      const committed = fs.readFileSync(path.join(ROOT, `axis-howto.${lang}.html`));
      assert.deepEqual([...built.subarray(0, 3)], [0xef, 0xbb, 0xbf], `${lang}: missing BOM`);
      assert.deepEqual([...committed.subarray(0, 3)], [0xef, 0xbb, 0xbf], `${lang}: committed file missing BOM`);
      assert.equal(normalize(built), normalize(committed), `${lang}: built guide differs from committed guide`);
    }
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('guides use start folder wording in EN and TR', () => {
  const enSrc = Object.values(JSON.parse(fs.readFileSync(path.join(ROOT, 'guide-src', 'strings.en.json'), 'utf8'))).join('\n');
  const trSrc = Object.values(JSON.parse(fs.readFileSync(path.join(ROOT, 'guide-src', 'strings.tr.json'), 'utf8'))).join('\n');
  const en = fs.readFileSync(path.join(ROOT, 'axis-howto.en.html'), 'utf8');
  const tr = fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8');
  assertTokens(enSrc, ['New Repo or Multi-Repo Start Folder Setup', 'parent start folder that holds Git repos', 'multi-repo start folder, sets up', 'Folder Structure (Global + Start Folder)', 'Start Folder (Single Repo or Multi-Repo Parent Folde'], 'EN guide strings: start folder wording missing');
  assertTokens(trSrc, ['Yeni Repo veya Multi-Repo Başlangıç Klasörü Kurulumu', 'üst başlangıç klasöründe', 'rojeyi veya multi-repo başlangıç klasörünü sığ şekilde tarar', 'Klasör Yapısı (Global + Başlangıç Klasörü)', 'Başlangıç Klasörü (Tek Repo veya Multi-Repo Üst Klasö'], 'TR guide strings: start folder wording missing');
  assertTokens(en, ['New Repo or Multi-Repo Start Folder Setup', 'start folder', 'Folder Structure (Global + Start Folder)'], 'EN guide: start folder wording missing');
  assertTokens(tr, ['başlangıç klasörü', 'Klasör Yapısı (Global + Başlangıç Klasörü)'], 'TR guide: start folder wording missing');
  assert.ok(!/Global \+ Workspace|Multi-Repo Workspace|Çalışma Alanı|üst workspace/i.test(enSrc + trSrc + en + tr), 'guides: legacy sense-B workspace wording remains');
});

test('guides unit-test wording carries Test Waiver clause in EN and TR', () => {
  const enStrings = JSON.parse(fs.readFileSync(path.join(ROOT, 'guide-src', 'strings.en.json'), 'utf8'));
  const trStrings = JSON.parse(fs.readFileSync(path.join(ROOT, 'guide-src', 'strings.tr.json'), 'utf8'));
  const enHtml = fs.readFileSync(path.join(ROOT, 'axis-howto.en.html'), 'utf8');
  const trHtml = fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8');
  const enClause = "(unless the brief's ## Test Waiver section waives it)";
  const trClause = "(brief'in ## Test Waiver bölümü feragat etmedikçe)";

  assertTokens(enStrings.t65_l471, ['unit test step', enClause], 'EN t65: Test Waiver clause missing');
  assertTokens(enHtml, ['unit test step', enClause], 'EN guide: Test Waiver clause missing');
  assertTokens(enStrings.t71_l492, ['writes the unit tests', enClause], 'EN t71: Test Waiver clause missing');
  assertTokens(enHtml, ['writes the unit tests', enClause], 'EN guide: writes unit tests clause missing');
  assertTokens(trStrings.t65_l471, ['unit test adımı', trClause], 'TR t65: Test Waiver clause missing');
  assertTokens(trHtml, ['unit test adımı', trClause], 'TR guide: Test Waiver clause missing');
  assertTokens(trStrings.t71_l492, ['unit testleri yazar', trClause], 'TR t71: Test Waiver clause missing');
  assertTokens(trHtml, ['unit testleri yazar', trClause], 'TR guide: unit tests clause missing');

  assert.ok(!enStrings.t49_l423.includes('## Test Waiver'), 'EN t49_l423: Test Waiver clause out of scope');
  assert.ok(!trStrings.t49_l423.includes('## Test Waiver'), 'TR t49_l423: Test Waiver clause out of scope');
  assert.ok(enStrings.t49_l423.endsWith('and unit test step without reading any other document'), 'EN t49_l423: wording drift');
  assert.ok(trStrings.t49_l423.endsWith('ve unit test adımlarını görür'), 'TR t49_l423: wording drift');
});

test('guides t17 carries qualified compact claim in EN and TR', () => {
  const enStrings = JSON.parse(fs.readFileSync(path.join(ROOT, 'guide-src', 'strings.en.json'), 'utf8'));
  const trStrings = JSON.parse(fs.readFileSync(path.join(ROOT, 'guide-src', 'strings.tr.json'), 'utf8'));
  assertTokens(enStrings.t17_l333, ['Six SKILL.md files carry compact rules and a compact shared fallback; ax-fix is self-contained with neither'], 'EN t17: qualified compact claim missing');
  assertTokens(trStrings.t17_l333, ['Altı SKILL.md dosyası kompakt kurallar ve kompakt shared fallback taşır; ax-fix bunların hiçbiri olmadan kendi başına yeterlidir;'], 'TR t17: qualified compact claim missing');
});

test('guides localize Bug Fix scenario headings in EN and TR', () => {
  const enStrings = JSON.parse(fs.readFileSync(path.join(ROOT, 'guide-src', 'strings.en.json'), 'utf8'));
  const trStrings = JSON.parse(fs.readFileSync(path.join(ROOT, 'guide-src', 'strings.tr.json'), 'utf8'));
  const enHtml = fs.readFileSync(path.join(ROOT, 'axis-howto.en.html'), 'utf8');
  const trHtml = fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8');

  assert.equal(enStrings.t28_l355, 'Small & Clear Bug Fix');
  assert.equal(enStrings.t39_l386, 'Small, Clearly Scoped Bug Fix');
  assert.equal(trStrings.t28_l355, 'Küçük & Net Hata Düzeltme');
  assert.equal(trStrings.t39_l386, 'Kapsamı Tamamen Net Küçük Hata Düzeltme');
  assert.ok(!trStrings.t28_l355.includes('Bug Fix') && !trStrings.t39_l386.includes('Bug Fix'), 'TR strings: Bug Fix remains');

  assert.ok(enHtml.includes('>Small & Clear Bug Fix</button>'), 'EN guide: localized heading missing');
  assert.ok(enHtml.includes('<div class="scenario-title">Small, Clearly Scoped Bug Fix</div>'), 'EN guide: localized heading missing');
  assert.ok(trHtml.includes('>Küçük & Net Hata Düzeltme</button>'), 'TR guide: localized heading missing');
  assert.ok(trHtml.includes('<div class="scenario-title">Kapsamı Tamamen Net Küçük Hata Düzeltme</div>'), 'TR guide: localized heading missing');

  assert.ok(enHtml.includes('<div class="role">Diff Audit</div>'), 'EN guide: Diff Audit role missing');
  assert.ok(trHtml.includes('<div class="role">Diff Denetimi</div>'), 'TR guide: Diff Denetimi role missing');
});
test('guides mention loose dated recovery and adr-refresh in EN and TR', () => {
  const en = fs.readFileSync(path.join(ROOT, 'axis-howto.en.html'), 'utf8');
  const tr = fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8');
  assert.ok(en.includes('Loose dated'), 'EN guide: Loose dated missing');
  assert.ok(en.includes('adr-refresh'), 'EN guide: adr-refresh missing');
  assert.ok(tr.includes('Gevşek tarihli'), 'TR guide: Gevşek tarihli missing');
  assert.ok(tr.includes('adr-refresh'), 'TR guide: adr-refresh missing');
});
test('README and guides document fan-out inspection and host capability degradation', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const en = fs.readFileSync(path.join(ROOT, 'axis-howto.en.html'), 'utf8');
  const tr = fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8');
  const enTokens = ['fan out', '3 review groups, plus conditional group D when risk-paths matches', 'parallel subagents', 'degrade via existing fallbacks'];
  const trTokens = ['fan-out eder', 'risk-paths eşleşirse', 'sıralı çalıştırır', 'degrade olur'];
  assertTokens(readme, enTokens, 'README: fan-out/capability tokens missing');
  assertTokens(en, enTokens, 'EN guide: fan-out/capability tokens missing');
  assertTokens(tr, trTokens, 'TR guide: fan-out/capability tokens missing');
});
test('README and guides document Tier 1 council findings without garbled clause endings', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const en = fs.readFileSync(path.join(ROOT, 'axis-howto.en.html'), 'utf8');
  const tr = fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8');
  assertTokens(readme, ['inject-readme-1', 'inject-comment-1', 'Depends-On', 'check-deps', 'Baseline: PASS', 'axis-sync', 'review-scope', 'auto-continue', 'writes nothing until you approve'], 'README: Tier 1 tokens missing');
  assert.ok(!readme.includes('blocks coding'), 'README: glossary avoid-term "coding" present');
  assertTokens(en, ['inject-readme-1', 'inject-comment-1', 'nothing is written until you approve it.'], 'EN guide: Tier 1 tokens missing');
  assert.ok(!en.includes('assert it..') && !en.includes('approve it..'), 'EN guide: garbled double period in Tier 1 clause');
  assertTokens(tr, ['inject-readme-1', 'inject-comment-1', 'onaylamadan hiçbir şey yazılmaz.'], 'TR guide: Tier 1 tokens missing');
  assert.ok(!tr.includes('doğrular..') && !tr.includes('yazılmaz..'), 'TR guide: garbled double period in Tier 1 clause');
});
test('README and guides document Tier 2 council findings without garbled clause endings', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const en = fs.readFileSync(path.join(ROOT, 'axis-howto.en.html'), 'utf8');
  const tr = fs.readFileSync(path.join(ROOT, 'axis-howto.tr.html'), 'utf8');
  assertTokens(readme, ['3 attempts per round', 'asks you to choose', 'CRITICAL findings never reach DONE', 'skills present', 'drift vs canonical', 'required commands', 'ADR-index staleness', 'section-by-section', 'by heading', 'when a detail pointer is followed', 'axis.mjs detail <path> <heading>', 'auth', 'schema', 'migrations', '.github', 'payment', 'crypto', 'secrets', 'tokens', 'lockfiles', 'D-originated', 'MEDIUM+'], 'README: Tier 2 tokens missing');
  assertTokens(en, ['3 attempts per round', 'then you choose', 'CRITICAL findings never reach DONE', 'doctor', 'skills present', 'drift vs canonical', 'required commands', 'ADR-index staleness', 'Group D re-runs', 'D-originated', 'MEDIUM+'], 'EN guide: Tier 2 tokens missing');
  assert.ok(!en.includes('stay open..') && !en.includes('staleness..') && !en.includes('DONE..') && !en.includes('produced..') && !en.includes('updated..'), 'EN guide: garbled double period in Tier 2 clause');
  assertTokens(tr, ['en fazla 3 deneme', 'siz seçersiniz', 'asla DONE', 'doctor', 'gerekli komutlar', 'varlığı', 'sapması', 'ADR-index', 'D grubu', 'D kaynaklı', 'MEDIUM+'], 'TR guide: Tier 2 tokens missing');
  assert.ok(!tr.includes('çalışır..') && !tr.includes('güncelliği..') && !tr.includes('ulaşmaz..') && !tr.includes('üretmez..') && !tr.includes('güncellenir..'), 'TR guide: garbled double period in Tier 2 clause');
});
test('build-guides rejects missing, unused, and undefined keys without writing', () => {
  const original = {
    template: fs.readFileSync(path.join(ROOT, 'guide-src', 'template.html'), 'utf8'),
    en: JSON.parse(fs.readFileSync(path.join(ROOT, 'guide-src', 'strings.en.json'), 'utf8')),
    tr: JSON.parse(fs.readFileSync(path.join(ROOT, 'guide-src', 'strings.tr.json'), 'utf8')),
  };
  const cases = [
    (data) => { delete data.en[Object.keys(data.en)[0]]; },
    (data) => { data.tr['unused_key'] = 'extra'; },
    (data) => { data.template = data.template.replace('{{t01_l6}}', '{{undefined_key}}'); delete data.en['t01_l6']; delete data.tr['t01_l6']; },
  ];
  for (const mutate of cases) {
    withBuildFixture((fixture) => {
      const data = structuredClone(original);
      mutate(data);
      fs.writeFileSync(path.join(fixture, 'guide-src', 'template.html'), data.template, 'utf8');
      fs.writeFileSync(path.join(fixture, 'guide-src', 'strings.en.json'), JSON.stringify(data.en), 'utf8');
      fs.writeFileSync(path.join(fixture, 'guide-src', 'strings.tr.json'), JSON.stringify(data.tr), 'utf8');
      const result = spawnSync(process.execPath, [path.join(fixture, 'scripts', 'build-guides.mjs'), '--out', path.join(fixture, 'out')], { encoding: 'utf8' });
      assert.equal(result.status, 1, result.stderr);
      assert.ok(result.stderr.startsWith('axis:'), result.stderr);
      assert.ok(!fs.existsSync(path.join(fixture, 'out', 'axis-howto.en.html')), 'failed build wrote en guide');
      assert.ok(!fs.existsSync(path.join(fixture, 'out', 'axis-howto.tr.html')), 'failed build wrote tr guide');
    });
  }
});

test('build-guides leaves placeholder-like dictionary values literal', () => {
  withBuildFixture((fixture) => {
    fs.copyFileSync(path.join(ROOT, 'guide-src', 'template.html'), path.join(fixture, 'guide-src', 'template.html'));
    for (const lang of ['en', 'tr']) {
      const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'guide-src', `strings.${lang}.json`), 'utf8'));
      data[Object.keys(data)[0]] = '{{t02_l278}}';
      fs.writeFileSync(path.join(fixture, 'guide-src', `strings.${lang}.json`), JSON.stringify(data), 'utf8');
    }
    const result = spawnSync(process.execPath, [path.join(fixture, 'scripts', 'build-guides.mjs'), '--out', path.join(fixture, 'out')], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(fs.readFileSync(path.join(fixture, 'out', 'axis-howto.en.html'), 'utf8').includes('{{t02_l278}}'), 'inserted placeholder text was re-substituted');
  });
});

test('build-guides rejects non-string values and missing lang attribute without writing', () => {
  const runBad = (mutate) => withBuildFixture((fixture) => {
    const data = {
      template: fs.readFileSync(path.join(ROOT, 'guide-src', 'template.html'), 'utf8'),
      en: JSON.parse(fs.readFileSync(path.join(ROOT, 'guide-src', 'strings.en.json'), 'utf8')),
      tr: JSON.parse(fs.readFileSync(path.join(ROOT, 'guide-src', 'strings.tr.json'), 'utf8')),
    };
    mutate(data);
    fs.writeFileSync(path.join(fixture, 'guide-src', 'template.html'), data.template, 'utf8');
    fs.writeFileSync(path.join(fixture, 'guide-src', 'strings.en.json'), JSON.stringify(data.en), 'utf8');
    fs.writeFileSync(path.join(fixture, 'guide-src', 'strings.tr.json'), JSON.stringify(data.tr), 'utf8');
    const result = spawnSync(process.execPath, [path.join(fixture, 'scripts', 'build-guides.mjs'), '--out', path.join(fixture, 'out')], { encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stderr.startsWith('axis:'), result.stderr);
    assert.ok(!fs.existsSync(path.join(fixture, 'out', 'axis-howto.en.html')), 'failed build wrote en guide');
  });
  runBad((data) => { data.en[Object.keys(data.en)[0]] = 42; });
  runBad((data) => { data.template = data.template.replace('<html lang="en">', '<html>'); });
});

test('build-guides rejects duplicate and flag-like --out values with usage', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-out-'));
  try {
    for (const args of [['--out', out, '--out', out], ['--out', '--bogus'], ['--bogus']]) {
      const result = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-guides.mjs'), ...args], { encoding: 'utf8' });
      assert.equal(result.status, 2, args.join(' '));
      assert.ok(result.stderr.startsWith('axis: usage:'), result.stderr);
    }
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('build-guides leaves both guides untouched when second destination is blocked', () => {
  withBuildFixture((fixture) => {
    fs.mkdirSync(path.join(fixture, 'out', 'axis-howto.tr.html'), { recursive: true });
    for (const name of ['template.html', 'strings.en.json', 'strings.tr.json']) {
      fs.copyFileSync(path.join(ROOT, 'guide-src', name), path.join(fixture, 'guide-src', name));
    }
    const result = spawnSync(process.execPath, [path.join(fixture, 'scripts', 'build-guides.mjs'), '--out', path.join(fixture, 'out')], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.ok(!fs.existsSync(path.join(fixture, 'out', 'axis-howto.en.html')));
    const leftovers = fs.readdirSync(path.join(fixture, 'out')).filter((name) => name.includes('.tmp-'));
    assert.deepEqual(leftovers, []);
    assert.ok(fs.statSync(path.join(fixture, 'out', 'axis-howto.tr.html')).isDirectory());
  });
});

test('build-guides cleans temp files when a rename destination is blocked', () => {
  withBuildFixture((fixture) => {
    fs.mkdirSync(path.join(fixture, 'out', 'axis-howto.en.html'), { recursive: true });
    for (const name of ['template.html', 'strings.en.json', 'strings.tr.json']) {
      fs.copyFileSync(path.join(ROOT, 'guide-src', name), path.join(fixture, 'guide-src', name));
    }
    const result = spawnSync(process.execPath, [path.join(fixture, 'scripts', 'build-guides.mjs'), '--out', path.join(fixture, 'out')], { encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stderr.startsWith('axis:'), result.stderr);
    const leftovers = fs.readdirSync(path.join(fixture, 'out')).filter((name) => name.includes('.tmp-'));
    assert.deepEqual(leftovers, []);
  });
});

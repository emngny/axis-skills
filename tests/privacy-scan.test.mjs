import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import { createHash } from 'node:crypto';
import path from 'node:path';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import { ROOT, SKILLS_DIR, filesRecursively, runGit } from './helpers.mjs';

// Forbidden terms are stored only as [length, SHA-256 of normalized term] pairs, so this
// public file names no employer, username, or local path.
// Copies strip U+00AD, U+034F, U+200B-U+200F, U+2060-U+2064, U+FE0F, U+FEFF and NFKC-normalize.
// A term is found when some normalized substring (tags stripped, entities decoded, then
// scanned as CR/LF-removed, whitespace-collapsed, and whitespace-removed lowercase copies
// with U+0307 dropped) matches a stored digest. Encoded tags are literal text (ADR 0010).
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
// Cache is cleared when it reaches 100000 entries so memory stays bounded per worker.
const substringSha256 = new Map();
function sha256OfSubstring(value) {
  let digest = substringSha256.get(value);
  if (digest === undefined) {
    if (substringSha256.size >= 100000) substringSha256.clear();
    digest = createHash('sha256').update(value, 'utf8').digest('hex');
    substringSha256.set(value, digest);
  }
  return digest;
}
function forbiddenDigestsInText(text, digests = FORBIDDEN_DIGESTS) {
  const namedEntities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', commat: '@', period: '.', semi: ';', num: '#', ast: '*', excl: '!', quest: '?', sol: '/', equals: '=', plus: '+', lpar: '(', rpar: ')', hyphen: '-', lowbar: '_', nbsp: '\u00A0', ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009', hairsp: '\u200A', ZeroWidthSpace: '\u200B', ZeroWidthJoiner: '\u200D', ZeroWidthNoJoiner: '\u200C', shy: '\u00AD', Tab: '\t', NewLine: '\n', MediumSpace: '\u205F', NoBreak: '\u2060' };
  const entityPattern = /&#(\d+);?|&#[xX]([0-9a-fA-F]+);?|&(amp|lt|gt|quot|apos|colon|commat|period|semi|num|ast|excl|quest|sol|equals|plus|lpar|rpar|hyphen|lowbar|nbsp|ensp|emsp|thinsp|hairsp|ZeroWidthSpace|ZeroWidthJoiner|ZeroWidthNoJoiner|shy|Tab|NewLine|MediumSpace|NoBreak);?/g;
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
  const normalize = (value) => value.replace(/[\u00AD\u034F\u200B-\u200F\u2060-\u2064\uFE0F\uFEFF]/g, '').normalize('NFKC').toLowerCase().replace(/\u0307/g, '');
  const stripped = normalize(decodeEntities(text.replace(/<!-->|<!--->|<!--[\s\S]*?(?:-->|!>)|<!--/g, '').replace(/<\/?[a-zA-Z][^<>]*>/g, '')));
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
    '  const hits = [];',
    '  for (const { items, digests } of tasks) {',
    '    for (const { index, text } of items) {',
    '      if (!text) continue;',
    '      const prefixes = forbiddenDigestsInText(text, digests);',
    '      if (prefixes.length) hits.push([index, prefixes]);',
    '    }',
    '  }',
    '  parentPort.postMessage(hits);',
    '});',
  ].join('\n');
}
function charBalancedChunks(items, chunkCount) {
  const nonEmpty = items.filter((item) => item.text);
  if (!nonEmpty.length) return [];
  const totalChars = nonEmpty.reduce((total, item) => total + item.text.length, 0);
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
    const byIndex = new Map();
    texts.forEach((text, index) => {
      if (!text) return;
      const prefixes = [...new Set(forbiddenDigestsInText(text, digests))].sort();
      if (prefixes.length) byIndex.set(index, prefixes);
    });
    return byIndex;
  }
  const grouped = new Map();
  for (const [length, digest] of digests) {
    if (!grouped.has(length)) grouped.set(length, new Set());
    grouped.get(length).add(digest);
  }
  const tasks = [];
  const indexedItems = texts.map((text, index) => ({ index, text }));
  for (const length of [...grouped.keys()].sort((a, b) => b - a)) {
    const chunkCount = length === 9 || length === 10 ? 2 : 1;
    const lengthDigests = [...grouped.get(length)].map((digest) => [length, digest]);
    for (const chunk of charBalancedChunks(indexedItems, chunkCount)) {
      tasks.push({ length, items: chunk, digests: lengthDigests });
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
      worker.postMessage(assigned.map(({ items, digests: taskDigests }) => ({ items, digests: taskDigests })));
    })));
    const byIndex = new Map();
    for (const [index, prefixes] of results.flat()) {
      if (!byIndex.has(index)) byIndex.set(index, []);
      byIndex.get(index).push(...prefixes);
    }
    for (const [index, prefixes] of byIndex) byIndex.set(index, [...new Set(prefixes)].sort());
    return byIndex;
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
  }
}

function formatHits(entries, hitsByIndex) {
  const lines = [];
  entries.forEach((entry, index) => {
    for (const prefix of hitsByIndex.get(index) ?? []) {
      lines.push(`${entry.nameOnly ? '<tracked filename>' : entry.path}: ${prefix}`);
    }
  });
  return lines;
}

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
    ...fs.readdirSync(path.join(ROOT, 'tests')).filter((n) => n.endsWith('.mjs')).sort().map((n) => path.join(ROOT, 'tests', n)),
    ...['guide-src/template.html', 'guide-src/strings.en.json', 'guide-src/strings.tr.json', 'scripts/build-guides.mjs'].map((rel) => path.join(ROOT, rel)),
    path.join(ROOT, 'scripts', 'eval.mjs'),
    ...filesRecursively(path.join(ROOT, 'evals', 'tasks')),
    path.join(ROOT, 'assets', 'axis-workflow.svg'),
    path.join(ROOT, '.gitattributes'),
    path.join(ROOT, '.github', 'workflows', 'test.yml'),
  ];
  const entries = [];

  for (const filePath of filesToScan) {
    entries.push({ path: path.relative(ROOT, filePath).split(path.sep).join('/'), text: fs.readFileSync(filePath, 'utf8') });
  }
  // Tracked filenames are scanned; untracked and ignored contents (.axis/, AGENTS.md) are not scanned.
  const lsFiles = runGit(['-C', ROOT, 'ls-files']);
  assert.equal(lsFiles.status, 0, 'git ls-files failed with exit ' + lsFiles.status);
  for (const name of lsFiles.stdout.split('\n').filter(Boolean)) {
    entries.push({ nameOnly: true, text: name });
  }

  const hitsByIndex = await forbiddenDigestsInCorpus(entries.map((entry) => entry.text));
  if (hitsByIndex.size === 0) return;
  assert.deepEqual(hitsByIndex, new Map(), 'forbidden identifier digest hits:\n' + formatHits(entries, hitsByIndex).join('\n'));
});
test('forbidden scan hit attribution hides tracked filenames', () => {
  const entries = [
    { path: 'docs/zzz-note.md', text: 'fake zzz line' },
    { nameOnly: true, text: 'docs/zzz-tracked.md' },
  ];
  const lines = formatHits(entries, new Map([[0, ['11111111']], [1, ['22222222']]]));
  assert.deepEqual(lines, ['docs/zzz-note.md: 11111111', '<tracked filename>: 22222222']);
  const output = lines.join('\n');
  assert.ok(!output.includes('zzz-tracked'));
  assert.deepEqual(formatHits([], new Map()), []);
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
  assert.deepEqual(forbiddenDigestsInText('fake zz\u00ADz line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake zz\u200Ez line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake \uff5a\uff5a\uff5a line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake zz&#173;z line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake zz\ufe0fz line', [[3, planted]]), hit);
  const spaced = createHash('sha256').update('a b', 'utf8').digest('hex');
  assert.deepEqual(forbiddenDigestsInText('fake a  b line', [[3, spaced]]), [spaced.slice(0, 8)]);
  const plantedAmp = createHash('sha256').update('z&z', 'utf8').digest('hex');
  assert.deepEqual(forbiddenDigestsInText('fake z&amp;z line', [[3, plantedAmp]]), [plantedAmp.slice(0, 8)]);
  assert.deepEqual(forbiddenDigestsInText('fake zz z line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake z q z q line', [[3, planted]]), []);
  const plantedSpace = createHash('sha256').update('zz z', 'utf8').digest('hex');
  assert.deepEqual(forbiddenDigestsInText('fake zz&nbsp;z line', [[4, plantedSpace]]), [plantedSpace.slice(0, 8)]);
  assert.deepEqual(forbiddenDigestsInText('fake zz&ZeroWidthSpace;z line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake zz&shy;z line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake zz<!---->z line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake zz<!--x-->z line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake zz&Tab;z line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake zz&NewLine;z line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake zz<!--->z line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake zz<!-->z line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake zz<!--x--!>z line', [[3, planted]]), hit);
  assert.deepEqual(forbiddenDigestsInText('fake zz<!--z line', [[3, planted]]), hit);
});
test('substring sha256 cache stays bounded and recomputes after clear', () => {
  let first;
  for (let i = 0; i <= 100000; i++) {
    const digest = sha256OfSubstring(`x${i}y`);
    if (i === 0) first = digest;
  }
  assert.ok(substringSha256.size <= 100000);
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.equal(sha256OfSubstring('x0y'), createHash('sha256').update('x0y', 'utf8').digest('hex'));
});
test('forbidden scan parallel corpus matches synchronous scan', async () => {
  const digests = [[3, sha256OfSubstring('zzz')], [3, sha256OfSubstring('qqq')]];
  const filler = 'padding words only '.repeat(700);
  const texts = ['fake zzz line', 'fake zz<strong>z</strong> line', 'fake zz z line', 'fake qq q line', 'clean line', filler];
  const expected = new Map();
  texts.forEach((text, index) => {
    const prefixes = [...new Set(forbiddenDigestsInText(text, digests))].sort();
    if (prefixes.length) expected.set(index, prefixes);
  });
  assert.deepEqual(await forbiddenDigestsInCorpus(texts, digests), expected);
  assert.deepEqual(await forbiddenDigestsInCorpus([], digests), new Map());
  assert.deepEqual(await forbiddenDigestsInCorpus([texts[0]], digests), new Map([[0, [...new Set(forbiddenDigestsInText(texts[0], digests))].sort()]]));
});

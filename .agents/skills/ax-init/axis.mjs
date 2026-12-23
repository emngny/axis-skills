#!/usr/bin/env node
import * as fs from 'node:fs';
import * as path from 'node:path';

const ALLOWED = new Set(['LOCKED', 'PLANNED', 'DONE', 'DRAFT', 'READY', 'IN_PROGRESS', 'READY_FOR_REVIEW']);
const TRANSITIONS = { LOCKED: ['PLANNED', 'READY_FOR_REVIEW', 'DONE'], PLANNED: ['DONE'], DRAFT: ['READY'], READY: ['IN_PROGRESS', 'DRAFT'], IN_PROGRESS: ['READY_FOR_REVIEW', 'READY', 'DRAFT'], READY_FOR_REVIEW: ['IN_PROGRESS', 'DONE', 'LOCKED'] };
const [cmd, ...args] = process.argv.slice(2);

function fail(message, code) {
  console.error(message);
  process.exit(code);
}
const stripBackticks = (v) => (v.length > 2 && v.startsWith('`') && v.endsWith('`') ? v.slice(1, -1) : v);
function preambleEnd(text) { const m = /^## /m.exec(text); return m ? m.index : text.length; }
function hasProvenanceMarker(text) { const lines = text.slice(0, preambleEnd(text)).split(/\r\n|[\r\n\u2028\u2029]/); const i = lines.findIndex((l) => /^\*\*Status:\*\*[ \t]+\S+/.test(l)); return i >= 0 && i + 1 < lines.length && /^\*\*Implementation started from:\*\* READY[ \t]*$/.test(lines[i + 1]); }
const USAGE = 'axis: usage: axis.mjs status <work_dir> | set-status <file> <STATUS> [--marker-ready|--clear-marker] | archive [--dry-run] <plan-or-brief> | discover <work_dir> | check-deps <plan-file> | sync <local> <canonical> | next <work_dir>';
const dedupeKey = (p) => {
  const r = path.resolve(p);
  return process.platform === 'win32' ? r.toLowerCase() : r;
};
const isPlainFilename = (link) => Boolean(link) && path.basename(link) === link && link !== '.' && link !== '..' && !link.includes('/') && !link.includes('\\');
const DATED_PLAN_RE = /^02-\d{4}-\d{2}-\d{2}-.+-plan\.md$/;
const DATED_BRIEF_RE = /^01-\d{4}-\d{2}-\d{2}-.+-brief\.md$/;
const S_SIZE_RE = /^\*\*Size:\*\*[ \t]+S(?: \(approved exception\))?[ \t]*$/m;
const IMPL_STEPS_RE = /^## Implementation Steps[ \t]*$/m;
function readStatus(file, required = true) { if (required && (!file || !fs.existsSync(file))) fail(`axis: file not found: ${file}`, 1); const text = fs.readFileSync(file, 'utf8'); const match = text.slice(0, preambleEnd(text)).match(/^\*\*Status:\*\*[ \t]+(\S+)/m); if (!match && required) fail(`axis: no Status line: ${file}`, 1); return { text, status: match ? stripBackticks(match[1]) : null }; }

function discoverEntries(dir) {
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    fail(`axis: work dir not found: ${dir}`, 1);
  }
  const names = fs.readdirSync(dir).filter((n) => {
    if (!n.endsWith('.md')) return false;
    try { return fs.statSync(path.join(dir, n)).isFile(); } catch { return false; }
  }).sort();
  const discoverLines = [];
  const nextBuckets = {
    markerlessInProgress: [],
    readyForReview: [],
    readyToCode: [],
    draftPlans: [],
    lockedBriefs: [],
  };
  for (const name of names) {
    const full = path.join(dir, name);
    const { text, status } = readStatus(full, false);
    if (!status) continue;
    const preamble = text.slice(0, preambleEnd(text));
    if (DATED_PLAN_RE.test(name)) {
      if (status === 'READY') {
        const bm = preamble.match(/^\*\*Brief:\*\*[ \t]+(\S+)/m);
        const briefName = bm ? stripBackticks(bm[1]) : '';
        let valid = false;
        if (isPlainFilename(briefName)) {
          const briefPath = path.join(dir, briefName);
          try {
            if (fs.existsSync(briefPath) && fs.statSync(briefPath).isFile()) {
              const { text: bt, status: bs } = readStatus(briefPath, false);
              if (bs === 'PLANNED') {
                const bp = bt.slice(0, preambleEnd(bt));
                const listed = [...bp.matchAll(/^\*\*Plan:\*\*[ \t]+(\S+)/gm)].map((m) => stripBackticks(m[1]));
                valid = listed.some((l) => isPlainFilename(l) && dedupeKey(path.join(dir, l)) === dedupeKey(full));
              }
            }
          } catch { valid = false; }
        }
        discoverLines.push(`${valid ? 'READY_PLAN' : 'STALE_READY_PLAN'}: ${name}`);
        if (valid) nextBuckets.readyToCode.push(name);
      } else if (status === 'READY_FOR_REVIEW') {
        discoverLines.push(`READY_FOR_REVIEW_PLAN: ${name}`);
        nextBuckets.readyForReview.push(name);
      } else if (status === 'IN_PROGRESS' && !hasProvenanceMarker(text)) {
        discoverLines.push(`MARKERLESS_IN_PROGRESS: ${name}`);
        nextBuckets.markerlessInProgress.push(name);
      } else if (status === 'DRAFT') {
        nextBuckets.draftPlans.push(name);
      }
    } else if (DATED_BRIEF_RE.test(name)) {
      const hasPlans = /^\*\*Plan:\*\*[ \t]+\S+/m.test(preamble);
      if (!hasPlans && S_SIZE_RE.test(preamble) && IMPL_STEPS_RE.test(text)) {
        if (status === 'LOCKED') {
          discoverLines.push(`LOCKED_S_BRIEF: ${name}`);
          nextBuckets.readyToCode.push(name);
        } else if (status === 'READY_FOR_REVIEW') {
          discoverLines.push(`READY_FOR_REVIEW_S_BRIEF: ${name}`);
          nextBuckets.readyForReview.push(name);
        }
      } else if (!hasPlans && status === 'LOCKED') {
        nextBuckets.lockedBriefs.push(name);
      }
    }
  }
  return { discoverLines, nextBuckets };
}

if (cmd === 'status') {
  const dir = args[0];
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    fail(`axis: work dir not found: ${dir}`, 1);
  }
  for (const name of fs.readdirSync(dir).filter((n) => { if (!n.endsWith('.md')) return false; try { return fs.statSync(path.join(dir, n)).isFile(); } catch { return false; } }).sort()) {
    const { status } = readStatus(path.join(dir, name), false);
    if (status) console.log(`${name}: ${status}`);
  }
} else if (cmd === 'set-status') {
  const [file, status, ...flags] = args;
  if (flags.some((f) => f !== '--marker-ready' && f !== '--clear-marker')) fail(USAGE, 2);
  if (flags.includes('--marker-ready') && flags.includes('--clear-marker')) fail(USAGE, 2);
  if (!ALLOWED.has(status)) fail(`axis: invalid status: ${status}`, 2);
  const { text, status: currentStatus } = readStatus(file);
  const legal = TRANSITIONS[currentStatus];
  if (status !== currentStatus && !(legal && legal.includes(status))) {
    fail(`axis: illegal transition ${currentStatus} -> ${status} for ${file}; legal targets: ${legal ? legal.join(', ') : 'none'}`, 2);
  }
  if (flags.includes('--marker-ready') && !(currentStatus === 'READY' && status === 'IN_PROGRESS')) {
    fail('axis: --marker-ready requires READY -> IN_PROGRESS', 2);
  }
  if (flags.includes('--clear-marker') && !(currentStatus === 'IN_PROGRESS' && (status === 'READY' || status === 'DRAFT'))) {
    fail('axis: --clear-marker requires IN_PROGRESS -> READY or DRAFT', 2);
  }
  const end = preambleEnd(text);
  let next = text.slice(0, end).replace(/^\*\*Status:\*\*[ \t]+\S+/m, `**Status:** ${status}`);
  if (flags.includes('--marker-ready') && !hasProvenanceMarker(next)) {
    const crlf = next.includes('\r\n');
    next = next.replace(/^(\*\*Status:\*\*[ \t]+\S+[^\r\n]*)(\r?)$/m, (_, line, eol) => `${line}${eol}${eol ? '\n' : (crlf ? '\r\n' : '\n')}**Implementation started from:** READY${eol}`);
  }
  if (flags.includes('--marker-ready') && !hasProvenanceMarker(next)) {
    fail('axis: --marker-ready marker was not inserted', 2);
  }
  if (flags.includes('--clear-marker') && hasProvenanceMarker(next)) {
    next = next.replace(/^(\*\*Status:\*\*[ \t]+\S+[^\r\n\u2028\u2029]*)(\r\n|[\r\n\u2028\u2029])\*\*Implementation started from:\*\* READY[ \t]*(\r\n|[\r\n\u2028\u2029])?/m, (_, statusLine, sep1, sep2) => (sep2 ? `${statusLine}${sep1}` : statusLine));
    if (hasProvenanceMarker(next)) fail('axis: --clear-marker marker was not cleared', 2);
  }
  fs.writeFileSync(file, next + text.slice(end), 'utf8');
  console.log(`axis: ${file} -> ${status}`);
} else if (cmd === 'archive') {
  const dryRun = args[0] === '--dry-run';
  const file = dryRun ? args[1] : args[0];
  if (args.length > (dryRun ? 2 : 1)) fail(USAGE, 2);
  if (!file) fail(USAGE, 2);
  const { text: givenText, status: givenStatus } = readStatus(file);
  const workDir = path.dirname(file);
  const chain = [{ path: file, status: givenStatus, text: givenText }];
  const seen = new Set([dedupeKey(file)]);
  const add = (target) => {
    const key = dedupeKey(target);
    if (seen.has(key)) return chain.find((e) => dedupeKey(e.path) === key).text;
    seen.add(key);
    const { text, status } = readStatus(target);
    chain.push({ path: target, status, text });
    return text;
  };
  const addLink = (link) => {
    if (!isPlainFilename(link)) {
      fail(`axis: link must be a plain filename: ${link}`, 2);
    }
    const target = path.join(workDir, link);
    return add(target);
  };
  const givenPreamble = givenText.slice(0, preambleEnd(givenText));
  const briefMatch = givenPreamble.match(/^\*\*Brief:\*\*[ \t]+(\S+)/m);
  if (briefMatch) {
    const briefName = stripBackticks(briefMatch[1]);
    const briefText = addLink(briefName);
    const briefPreamble = briefText.slice(0, preambleEnd(briefText));
    const listed = [...briefPreamble.matchAll(/^\*\*Plan:\*\*[ \t]+(\S+)/gm)].map((m) => stripBackticks(m[1]));
    if (!listed.some((l) => dedupeKey(path.join(workDir, l)) === dedupeKey(file))) fail(`axis: brief ${briefName} does not list plan ${path.basename(file)}`, 2);
    for (const link of listed) addLink(link);
  } else {
    for (const match of givenPreamble.matchAll(/^\*\*Plan:\*\*[ \t]+(\S+)/gm)) addLink(stripBackticks(match[1]));
  }
  if (path.basename(path.dirname(path.resolve(file))) === 'archive') fail(`axis: already archived: ${file}`, 2);
  if (!dryRun) {
    for (const entry of chain) {
      if (entry.status !== 'DONE') fail(`axis: not DONE: ${entry.path} (${entry.status})`, 2);
    }
  }
  const destDir = path.join(workDir, 'archive');
  for (const entry of chain) entry.dest = path.join(destDir, path.basename(entry.path));
  const collisions = chain
    .map((entry) => entry.dest)
    .filter((dest) => fs.existsSync(dest));
  if (collisions.length) fail(`axis: archive destination exists: ${collisions.join(', ')}`, 2);
  if (dryRun) {
    for (const entry of chain) {
      console.log(`axis: would archive ${entry.path} -> ${entry.dest}`);
    }
  } else {
    const moved = [];
    try {
      fs.mkdirSync(destDir, { recursive: true });
      for (const entry of chain) {
        fs.renameSync(entry.path, entry.dest);
        moved.push([entry.path, entry.dest]);
        console.log(`axis: archived ${entry.path} -> ${entry.dest}`);
      }
    } catch (err) {
      const left = [];
      for (const [src, dest] of [...moved].reverse()) {
        try {
          fs.renameSync(dest, src);
        } catch {
          left.push(dest);
        }
      }
      if (left.length) fail(`axis: archive failed (${err.message}); rolled back ${moved.length - left.length} file(s); left in archive: ${left.join(', ')}`, 1);
      else fail(`axis: archive failed (${err.message}); rolled back ${moved.length} file(s)`, 1);
    }
  }
} else if (cmd === 'discover') {
  if (args.length !== 1) fail(USAGE, 2);
  const { discoverLines } = discoverEntries(args[0]);
  console.log(discoverLines.length ? discoverLines.join('\n') : 'NONE');
} else if (cmd === 'next') {
  if (args.length !== 1) fail(USAGE, 2);
  const { nextBuckets } = discoverEntries(args[0]);
  const tiers = [
    ['Next: /ax-code (recover markerless IN_PROGRESS)', nextBuckets.markerlessInProgress],
    ['Next: /ax-review', nextBuckets.readyForReview],
    ['Next: /ax-code', nextBuckets.readyToCode],
    ['Next: /ax-resolve', nextBuckets.draftPlans],
    ['Next: /ax-plan', nextBuckets.lockedBriefs],
  ];
  const hit = tiers.find(([, items]) => items.length > 0);
  if (hit) {
    console.log(hit[0]);
    for (const name of hit[1]) console.log(name);
  } else {
    console.log('Next: /ax-grill (no active work)');
  }
} else if (cmd === 'check-deps') {
  if (args.length !== 1) fail(USAGE, 2);
  const rootFile = args[0];
  let rootInfo;
  try {
    if (!rootFile || !fs.existsSync(rootFile) || !fs.statSync(rootFile).isFile()) fail(`axis: file not found: ${rootFile}`, 1);
    rootInfo = readStatus(rootFile, true);
  } catch (err) {
    if (err && err.code) fail(`axis: cannot read file: ${rootFile} (${err.message})`, 1);
    throw err;
  }
  const workDir = path.dirname(rootFile);
  const depsOf = (text) => [...text.slice(0, preambleEnd(text)).matchAll(/^\*\*Depends-On:\*\*[ \t]+(\S+)/gm)].map((m) => stripBackticks(m[1]));
  // Phase 1: resolve every reachable sibling (missing-first rule before cycle detection).
  const rootKey = dedupeKey(rootFile);
  const nodes = new Map([[rootKey, { name: path.basename(rootFile), status: rootInfo.status, deps: [] }]]);
  const queue = [{ key: rootKey, text: rootInfo.text }];
  while (queue.length) {
    const current = queue.shift();
    const node = nodes.get(current.key);
    for (const link of depsOf(current.text)) {
      if (!isPlainFilename(link)) fail(`axis: link must be a plain filename: ${link}`, 2);
      const target = path.join(workDir, link);
      const key = dedupeKey(target);
      node.deps.push({ key, name: link });
      if (nodes.has(key)) continue;
      let info;
      try {
        if (!fs.existsSync(target) || !fs.statSync(target).isFile()) fail(`axis: missing dependency: ${link}`, 2);
        info = readStatus(target, false);
      } catch (err) {
        if (err && err.code) fail(`axis: unreadable dependency: ${link}`, 2);
        throw err;
      }
      if (!info.status) fail(`axis: unreadable status for dependency: ${link}`, 2);
      nodes.set(key, { name: link, status: info.status, deps: [] });
      queue.push({ key, text: info.text });
    }
  }
  // Phase 2: DFS cycle detection over fully resolved graph.
  const visited = new Set();
  const visiting = [];
  const nonDoneMap = new Map();
  const visit = (key, displayName, isRoot) => {
    if (visited.has(key)) return;
    const cycleIdx = visiting.findIndex((entry) => entry.key === key);
    if (cycleIdx >= 0) {
      const chain = [...visiting.slice(cycleIdx).map((e) => e.name), displayName].join(' -> ');
      fail(`axis: dependency cycle: ${chain}`, 2);
    }
    const node = nodes.get(key);
    if (!isRoot && node.status !== 'DONE' && !nonDoneMap.has(key)) {
      nonDoneMap.set(key, `${displayName} (${node.status})`);
    }
    visiting.push({ key, name: displayName });
    for (const dep of node.deps) visit(dep.key, dep.name, false);
    visiting.pop();
    visited.add(key);
  };
  visit(rootKey, path.basename(rootFile), true);
  if (nonDoneMap.size) fail(`axis: prerequisite not DONE: ${[...nonDoneMap.values()].join(', ')}`, 2);
  console.log('OK');
} else if (cmd === 'sync') {
  if (args.length !== 2) fail(USAGE, 2);
  const [localFile, canonicalFile] = args;
  const readNormalized = (p) => {
    try {
      if (!fs.existsSync(p) || !fs.statSync(p).isFile()) fail(`axis: file not found: ${p}`, 1);
      return fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
    } catch (err) {
      fail(`axis: cannot read file: ${p} (${err.message})`, 1);
    }
  };
  const a = readNormalized(localFile);
  const b = readNormalized(canonicalFile);
  if (a === b) console.log('MATCH');
  else {
    console.log('DIFFER');
    process.exit(3);
  }
} else {
  fail(USAGE, 2);
}
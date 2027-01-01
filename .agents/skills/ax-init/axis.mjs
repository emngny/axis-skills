#!/usr/bin/env node
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// --- config ---
const ALLOWED = new Set(['LOCKED', 'PLANNED', 'DONE', 'DRAFT', 'READY', 'IN_PROGRESS', 'READY_FOR_REVIEW']);

// complete rollup writes a PLANNED brief -> DONE directly (computeCompletePlan), bypassing BRIEF_TRANSITIONS by design.
const BRIEF_TRANSITIONS = { LOCKED: ['PLANNED', 'READY_FOR_REVIEW', 'IN_PROGRESS'], IN_PROGRESS: ['LOCKED', 'READY_FOR_REVIEW'], READY_FOR_REVIEW: ['LOCKED', 'DONE', 'IN_PROGRESS'] };
const PLAN_TRANSITIONS = { DRAFT: ['READY'], READY: ['IN_PROGRESS', 'DRAFT'], IN_PROGRESS: ['READY', 'READY_FOR_REVIEW', 'DRAFT'], READY_FOR_REVIEW: ['IN_PROGRESS', 'DONE'] };


const AXIS_VERSION = '0.2.10';

const USAGE = 'axis: usage: axis.mjs status <work_dir> | set-status <file> <STATUS> [--marker-ready|--clear-marker] | archive [--dry-run] <plan-or-brief> | complete [--dry-run] <plan-or-brief> | discover [--json] <work_dir> | check-deps <plan-file> | sync [--diff] <local> <canonical> | risk-paths <path...> | next [--json] <work_dir> | select --json <skill> <workDir> [explicit] | locate --json [startDir] | adr --json <axisRoot> <keyword...> | adr-refresh <axisRoot> | glossary --json <axisRoot> <term...> | detail <path> <heading> | doctor [--json] [--check-upstream] [startDir]';

const DATED_PLAN_RE = /^02-\d{4}-\d{2}-\d{2}-.+\.md$/;

const DATED_BRIEF_RE = /^01-\d{4}-\d{2}-\d{2}-.+\.md$/;

const S_SIZE_RE = /^\*\*Size:\*\*[ \t]+S(?: \(approved exception\))?[ \t]*$/m;

const IMPL_STEPS_RE = /^## Implementation Steps[ \t]*$/m;

// --- primitives ---
class AxisExit extends Error {
  constructor(code, message) {
    super(message ?? '');
    this.exitCode = code;
    this.axisMessage = message;
  }
}

function fail(message, code) {
  throw new AxisExit(code, message);
}

const stripBackticks = (v) => (v.length > 2 && v.startsWith('`') && v.endsWith('`') ? v.slice(1, -1) : v);

function preambleEnd(text) { const m = /^## /m.exec(text); return m ? m.index : text.length; }

function hasProvenanceMarker(text) { const lines = text.slice(0, preambleEnd(text)).split(/\r\n|[\r\n\u2028\u2029]/); const i = lines.findIndex((l) => /^\*\*Status:\*\*[ \t]+\S+/.test(l)); return i >= 0 && i + 1 < lines.length && /^\*\*Implementation started from:\*\* READY[ \t]*$/.test(lines[i + 1]); }

const dedupeKey = (p) => {
  const r = path.resolve(p);
  return process.platform === 'win32' ? r.toLowerCase() : r;
};

const isPlainFilename = (link) => Boolean(link) && path.basename(link) === link && link !== '.' && link !== '..' && !link.includes('/') && !link.includes('\\');

const RISK_SEGMENTS = new Set(['auth', 'authentication', 'authorization', 'migrations', 'migration', 'schema', 'schemas', '.github', 'payment', 'payments', 'crypto', 'session', 'sessions', 'credential', 'credentials', 'secret', 'secrets', 'password', 'passwords', 'token', 'tokens']);
const RISK_LOCKFILES = new Set(['package-lock.json', 'pnpm-lock.yaml', 'bun.lockb', 'cargo.lock', 'poetry.lock', 'composer.lock']);

function normalizeRiskPath(input) {
  if (path.isAbsolute(input)) return null;
  const slashed = input.replace(/\\/g, '/');
  if (slashed.startsWith('/') || /^[A-Za-z]:\//.test(slashed)) return null;
  const segments = [];
  for (const segment of slashed.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (!segments.length) return null;
      segments.pop();
      continue;
    }
    segments.push(segment.toLowerCase());
  }
  return segments.length ? segments.join('/') : null;
}

function riskStem(segment) {
  const bare = segment.startsWith('.') ? segment.slice(1) : segment;
  return bare.split('.')[0];
}

function isRiskPath(normalized) {
  const segments = normalized.split('/');
  const file = segments[segments.length - 1];
  return segments.some((segment) => RISK_SEGMENTS.has(segment) || segment.endsWith('.lock')) || RISK_SEGMENTS.has(riskStem(file)) || RISK_LOCKFILES.has(file);
}

const dependsOnOf = (text) => [...text.slice(0, preambleEnd(text)).matchAll(/^\*\*Depends-On:\*\*[ \t]+(\S+)/gm)].map((m) => stripBackticks(m[1]));

// --- store IO ---
function writeFileAtomic(file, content) {
  const dir = path.dirname(path.resolve(file));
  const tmp = path.join(dir, `.${path.basename(file)}.${process.pid}.${Date.now()}.tmp`);
  try {
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) {
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch { /* ignore cleanup error */ }
    throw err;
  }
}

function ensureInsideWorkDir(workDir, target, label, soft = false) {
  if (!fs.existsSync(target)) return null;
  let realBase;
  let realTarget;
  try {
    realBase = fs.realpathSync(workDir);
    realTarget = fs.realpathSync(target);
  } catch (err) {
    const detail = `link escapes work dir: ${label} (${err.code || err.message})`;
    if (soft) return detail;
    fail(`axis: ${detail}`, 2);
  }
  const baseKey = dedupeKey(realBase);
  const targetKey = dedupeKey(realTarget);
  const rel = path.relative(baseKey, targetKey);
  if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) {
    const detail = `link escapes work dir: ${label}`;
    if (soft) return detail;
    fail(`axis: ${detail}`, 2);
  }
  return null;
}

function readStatus(file, required = true) {
  if (required && (!file || !fs.existsSync(file))) fail(`axis: file not found: ${file}`, 1);
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err && err.code === 'EISDIR') {
      if (required) fail(`axis: file not found: ${file}`, 1);
      return { text: '', status: null };
    }
    if (required && err && err.code === 'ENOENT') fail(`axis: file not found: ${file}`, 1);
    throw err;
  }
  const preamble = text.slice(0, preambleEnd(text));
  const matches = [...preamble.matchAll(/^\*\*Status:\*\*[ \t]+(\S+)/gm)];
  if (matches.length > 1) fail(`axis: multiple Status lines: ${file}`, 2);
  const match = matches[0] || null;
  if (!match && required) fail(`axis: no Status line: ${file}`, 1);
  return { text, status: match ? stripBackticks(match[1]) : null };
}

function writeStatusRaw(file, status) {
  const { text } = readStatus(file);
  const end = preambleEnd(text);
  const next = text.slice(0, end).replace(/^\*\*Status:\*\*[ \t]+\S+/m, `**Status:** ${status}`);
  writeFileAtomic(file, next + text.slice(end));
}

// --- dependency graph ---
function classifyDeps(dir, rootName, rootText, cache = new Map()) {
  const rootKey = dedupeKey(path.join(dir, rootName));
  const nodes = new Map([[rootKey, { name: rootName, status: readStatus(path.join(dir, rootName), false).status, deps: [] }]]);
  // Phase 1: resolve every reachable sibling (missing-first rule before cycle detection).
  const queue = [{ key: rootKey, text: rootText }];
  let qhead = 0;
  while (qhead < queue.length) {
    const current = queue[qhead++];
    const node = nodes.get(current.key);
    for (const link of dependsOnOf(current.text)) {
      if (!isPlainFilename(link)) return { kind: 'broken', detail: `link must be a plain filename: ${link}` };
      const target = path.join(dir, link);
      const escape = ensureInsideWorkDir(dir, target, link, true);
      if (escape) return { kind: 'broken', detail: escape };
      const key = dedupeKey(target);
      node.deps.push({ key, name: link });
      if (nodes.has(key)) continue;
      let info;
      let cached;
      try { cached = cache.has(key) && fs.statSync(target).isFile() ? cache.get(key) : undefined; } catch { cached = undefined; }
      if (cached) {
        info = cached;
      } else {
        try {
          if (!fs.existsSync(target) || !fs.statSync(target).isFile()) return { kind: 'broken', detail: `missing dependency: ${link}` };
          info = readStatus(target, false);
        } catch (err) {
          if (err instanceof AxisExit && err.exitCode === 2 && (err.axisMessage || '').startsWith('axis: multiple Status lines:')) return { kind: 'broken', detail: `unreadable status for dependency: ${link}` };
          if (err && err.code) return { kind: 'broken', detail: `unreadable dependency: ${link}` };
          throw err;
        }
        if (info.status) cache.set(key, info);
      }
      if (!info.status) return { kind: 'broken', detail: `unreadable status for dependency: ${link}` };
      nodes.set(key, { name: link, status: info.status, deps: [] });
      queue.push({ key, text: info.text });
    }
  }
  // Phase 2: DFS cycle detection over fully resolved graph (iterative; mirrors the former recursive visit exactly).
  const visited = new Set();
  const visiting = [];
  const nonDoneMap = new Map();
  let cycle = null;
  const stack = [{ key: rootKey, displayName: rootName, isRoot: true, depIdx: 0, entered: false, node: null }];
  while (stack.length && !cycle) {
    const frame = stack[stack.length - 1];
    if (!frame.entered) {
      if (visited.has(frame.key)) { stack.pop(); continue; }
      const cycleIdx = visiting.findIndex((entry) => entry.key === frame.key);
      if (cycleIdx >= 0) {
        cycle = `dependency cycle: ${[...visiting.slice(cycleIdx).map((e) => e.name), frame.displayName].join(' -> ')}`;
        break;
      }
      const node = nodes.get(frame.key);
      if (!frame.isRoot && node.status !== 'DONE' && !nonDoneMap.has(frame.key)) {
        nonDoneMap.set(frame.key, `${frame.displayName} (${node.status})`);
      }
      visiting.push({ key: frame.key, name: frame.displayName });
      frame.node = node;
      frame.entered = true;
    }
    if (frame.depIdx < frame.node.deps.length) {
      const dep = frame.node.deps[frame.depIdx++];
      stack.push({ key: dep.key, displayName: dep.name, isRoot: false, depIdx: 0, entered: false, node: null });
    } else {
      visiting.pop();
      visited.add(frame.key);
      stack.pop();
    }
  }
  if (cycle) return { kind: 'broken', detail: cycle };
  return nonDoneMap.size ? { kind: 'blocked', nonDone: [...nonDoneMap.values()] } : { kind: 'ok' };
}

// --- archive and complete ---
function isAlreadyArchived(file) {
  const parent = path.dirname(path.resolve(file));
  if (path.basename(parent) !== 'archive') return false;
  const matches = locateCandidates(parent).filter((dir) => {
    try { return fs.statSync(path.join(dir, '.axis', 'context.md')).isFile(); } catch { return false; }
  });
  if (matches.length !== 1) return true;
  let text;
  try { text = fs.readFileSync(path.join(matches[0], '.axis', 'context.md'), 'utf8'); } catch { return true; }
  const workDir = resolveWorkDirValue(matches[0], text);
  return dedupeKey(parent) === dedupeKey(path.join(workDir, 'archive'));
}

function collectArchiveChain(file) {
  const { text: givenText, status: givenStatus } = readStatus(file);
  const workDir = path.dirname(file);
  ensureInsideWorkDir(workDir, file, path.basename(file));
  const chain = [{ path: file, status: givenStatus, text: givenText }];
  const seen = new Set([dedupeKey(file)]);
  let briefEntry = null;
  let listedPlans = [];
  const add = (target) => {
    const key = dedupeKey(target);
    if (seen.has(key)) return chain.find((e) => dedupeKey(e.path) === key);
    seen.add(key);
    const { text, status } = readStatus(target);
    const entry = { path: target, status, text };
    chain.push(entry);
    return entry;
  };
  const addLink = (link) => {
    if (!isPlainFilename(link)) fail(`axis: link must be a plain filename: ${link}`, 2);
    const target = path.join(workDir, link);
    ensureInsideWorkDir(workDir, target, link);
    return add(target);
  };
  const givenPreamble = givenText.slice(0, preambleEnd(givenText));
  const briefMatch = givenPreamble.match(/^\*\*Brief:\*\*[ \t]+(\S+)/m);
  const addListed = (link, expectedPath, expectedName) => {
    const entry = addLink(link);
    const preamble = entry.text.slice(0, preambleEnd(entry.text));
    const linkedMatch = preamble.match(/^\*\*Brief:\*\*[ \t]+(\S+)/m);
    if (!linkedMatch) fail(`axis: plan ${link} has no Brief link to ${expectedName}`, 2);
    const linked = stripBackticks(linkedMatch[1]);
    if (!isPlainFilename(linked) || dedupeKey(path.join(workDir, linked)) !== dedupeKey(expectedPath)) {
      fail(`axis: plan ${link} does not link back to brief ${expectedName}`, 2);
    }
    return entry;
  };
  if (briefMatch) {
    const briefName = stripBackticks(briefMatch[1]);
    briefEntry = addLink(briefName);
    const briefPreamble = briefEntry.text.slice(0, preambleEnd(briefEntry.text));
    listedPlans = [...briefPreamble.matchAll(/^\*\*Plan:\*\*[ \t]+(\S+)/gm)].map((m) => stripBackticks(m[1]));
    if (!listedPlans.some((l) => dedupeKey(path.join(workDir, l)) === dedupeKey(file))) {
      fail(`axis: brief ${briefName} does not list plan ${path.basename(file)}`, 2);
    }
    for (const link of listedPlans) addListed(link, briefEntry.path, briefName);
  } else {
    listedPlans = [...givenPreamble.matchAll(/^\*\*Plan:\*\*[ \t]+(\S+)/gm)].map((m) => stripBackticks(m[1]));
    for (const link of listedPlans) addListed(link, file, path.basename(file));
  }
  return { workDir, chain, briefEntry, listedPlans };
}

function archiveChain(chain, dryRun) {
  const workDir = path.dirname(chain[0].path);
  const destDir = path.join(workDir, 'archive');
  ensureInsideWorkDir(workDir, destDir, 'archive');
  for (const entry of chain) entry.dest = path.join(destDir, path.basename(entry.path));
  const collisions = chain.map((entry) => entry.dest).filter((dest) => fs.existsSync(dest));
  if (collisions.length) return { ok: false, message: `axis: archive destination exists: ${collisions.join(', ')} (archived artifacts are terminal; choose a distinct dated topic)`, code: 2 };
  if (dryRun) {
    return { ok: true, lines: chain.map((entry) => `axis: would archive ${entry.path} -> ${entry.dest}`) };
  }
  const moved = [];
  const lines = [];
  try {
    fs.mkdirSync(destDir, { recursive: true });
    for (const entry of chain) {
      fs.renameSync(entry.path, entry.dest);
      moved.push([entry.path, entry.dest]);
      lines.push(`axis: archived ${entry.path} -> ${entry.dest}`);
    }
    return { ok: true, lines };
  } catch (err) {
    const left = [];
    for (const [src, dest] of [...moved].reverse()) {
      try { fs.renameSync(dest, src); } catch { left.push(dest); }
    }
    if (left.length) {
      return { ok: false, message: `axis: archive failed (${err.message}); rolled back ${moved.length - left.length} file(s); left in archive: ${left.join(', ')}`, code: 1 };
    }
    return { ok: false, message: `axis: archive failed (${err.message}); rolled back ${moved.length} file(s)`, code: 1 };
  }
}

function restoreSnapshots(snapshots, cause) {
  const failed = [];
  for (const [targetPath, content] of [...snapshots].reverse()) {
    try { writeFileAtomic(targetPath, content); } catch { failed.push(targetPath); }
  }
  if (failed.length) {
    fail(`axis: complete failed (${cause}); failed to restore: ${failed.join(', ')}`, 1);
  }
  fail(`axis: complete failed (${cause}); restored ${snapshots.length} status write(s)`, 1);
}

function computeCompletePlan(file, dryRun) {
  const { status: givenStatus } = readStatus(file);
  if (isAlreadyArchived(file)) fail(`axis: already archived: ${file}`, 2);
  if (givenStatus !== 'READY_FOR_REVIEW') {
    fail(`axis: complete requires READY_FOR_REVIEW: ${file} (${givenStatus})`, 2);
  }
  const { workDir, chain, briefEntry, listedPlans } = collectArchiveChain(file);
  const verb = dryRun ? 'would complete' : 'completed';
  if (briefEntry) {
    if (briefEntry.status !== 'PLANNED') {
      fail(`axis: brief is not PLANNED: ${briefEntry.path} (${briefEntry.status})`, 2);
    }
    const targetKey = dedupeKey(file);
    const completesRollup = listedPlans.every((link) => {
      const siblingKey = dedupeKey(path.join(workDir, link));
      if (siblingKey === targetKey) return true;
      const sibling = chain.find((entry) => dedupeKey(entry.path) === siblingKey);
      return sibling && sibling.status === 'DONE';
    });
    if (!completesRollup) {
      return { statusWrites: [file], moves: [], completeLines: [`axis: ${verb} ${file} -> DONE (brief stays PLANNED)`], dryRunArchiveLines: [] };
    }
    const check = archiveChain(chain, true);
    if (!check.ok) fail(check.message, check.code);
    const statusWrites = [file];
    if (dedupeKey(briefEntry.path) !== targetKey) statusWrites.push(briefEntry.path);
    return { statusWrites, moves: chain, completeLines: [`axis: ${verb} ${file} -> DONE`, `axis: ${verb} ${briefEntry.path} -> DONE`], dryRunArchiveLines: check.lines };
  } else if (listedPlans.length > 0) {
    fail(`axis: complete expects a plan or S brief without Plan lines: ${file}`, 2);
  } else {
    if (DATED_PLAN_RE.test(path.basename(file))) fail(`axis: complete requires a Brief link for plan files: ${file}`, 2);
    if (!DATED_BRIEF_RE.test(path.basename(file))) fail(`axis: complete S-brief branch requires a dated brief filename: ${file}`, 2);
    const check = archiveChain(chain, true);
    if (!check.ok) fail(check.message, check.code);
    return { statusWrites: [file], moves: chain, completeLines: [`axis: ${verb} ${file} -> DONE`], dryRunArchiveLines: check.lines };
  }
}

function executeCompletePlan(plan) {
  const snapshots = [];
  try {
    for (const file of plan.statusWrites) snapshots.push([file, fs.readFileSync(file, 'utf8')]);
    for (const file of plan.statusWrites) writeStatusRaw(file, 'DONE');
  } catch (err) {
    restoreSnapshots(snapshots, err.message);
  }
  if (plan.moves.length) {
    const res = archiveChain(plan.moves, false);
    if (!res.ok) restoreSnapshots(snapshots, res.message);
    return res.lines;
  }
  return [];
}

function completePlan(file, dryRun) {
  const plan = computeCompletePlan(file, dryRun);
  if (dryRun) {
    for (const line of plan.completeLines) console.log(line);
    for (const line of plan.dryRunArchiveLines) console.log(line);
    return;
  }
  const archiveLines = executeCompletePlan(plan);
  for (const line of plan.completeLines) console.log(line);
  for (const line of archiveLines) console.log(line);
}

// --- discovery ---
function scanDatedEntries(dir) {
  const names = fs.readdirSync(dir).filter((n) => {
    if (!n.endsWith('.md')) return false;
    try { return fs.statSync(path.join(dir, n)).isFile(); } catch { return false; }
  }).filter((n) => DATED_PLAN_RE.test(n) || DATED_BRIEF_RE.test(n)).sort();
  return names.map((name) => ({ name, full: path.join(dir, name) }));
}

function discoverEntries(dir) {
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    fail(`axis: work dir not found: ${dir}`, 1);
  }
  const entries = scanDatedEntries(dir);
  const depCache = new Map();
  const decisionRecords = [];
  const nextBuckets = {
    briefRecovery: [],
    markerlessInProgress: [],
    readyForReview: [],
    readyToCode: [],
    inProgress: [],
    resolveRepair: [],
    prereqResolve: [],
    prereqReview: [],
    prereqPlan: [],
    codePrereq: [],
    grillStale: [],
    sBriefMissingSteps: [],
    draftPlans: [],
    lockedBriefs: [],
  };
  for (const { name, full } of entries) {
    let text, status;
    try { ({ text, status } = readStatus(full, false)); } catch (err) {
      if (err instanceof AxisExit && err.exitCode === 2 && (err.axisMessage || '').startsWith('axis: multiple Status lines:')) {
        nextBuckets.resolveRepair.push(name);
        decisionRecords.push({ name, kind: 'UNREADABLE_ENTRY', eligible: false, reason: 'unreadable Status (multiple Status lines)', next: `/ax-resolve ${name}` });
        continue;
      }
      throw err;
    }
    if (status) depCache.set(dedupeKey(full), { text, status });
    if (!status) continue;
    const preamble = text.slice(0, preambleEnd(text));
    if (DATED_PLAN_RE.test(name)) {
      if (status === 'READY') {
        const bm = preamble.match(/^\*\*Brief:\*\*[ \t]+(\S+)/m);
        const briefName = bm ? stripBackticks(bm[1]) : '';
        let valid = false;
        let briefExists = false, briefStatusValue = '';
        if (isPlainFilename(briefName)) {
          const briefPath = path.join(dir, briefName);
          try {
            if (fs.existsSync(briefPath) && fs.statSync(briefPath).isFile()) {
              briefExists = true;
              if (ensureInsideWorkDir(dir, briefPath, briefName, true)) {
                valid = false;
              } else {
                const { text: bt, status: bs } = readStatus(briefPath, false);
                briefStatusValue = bs;
                if (bs === 'PLANNED') {
                  const bp = bt.slice(0, preambleEnd(bt));
                  const listed = [...bp.matchAll(/^\*\*Plan:\*\*[ \t]+(\S+)/gm)].map((m) => stripBackticks(m[1]));
                  valid = listed.some((l) => isPlainFilename(l) && dedupeKey(path.join(dir, l)) === dedupeKey(full));
                }
              }
            }
          } catch { valid = false; }
        }
        if (!valid) {
          if (!briefName || (isPlainFilename(briefName) && !briefExists)) {
            nextBuckets.grillStale.push(name);
            decisionRecords.push({ name, kind: 'STALE_READY_PLAN', eligible: false, reason: 'linked brief missing', next: `/ax-grill ${name}` });
          } else if (briefStatusValue === 'DONE') {
            nextBuckets.grillStale.push(name);
            decisionRecords.push({ name, kind: 'STALE_READY_PLAN', eligible: false, reason: 'linked brief DONE (terminal)', next: `/ax-grill ${name}` });
          } else {
            nextBuckets.resolveRepair.push(name);
            decisionRecords.push({ name, kind: 'STALE_READY_PLAN', eligible: false, reason: 'linked brief link invalid (brief not PLANNED or plan unlisted, not plain filename, unreadable, or outside work dir)', next: `/ax-resolve ${name}` });
          }
        } else {
          const dep = classifyDeps(dir, name, text, depCache);
          if (dep.kind === 'broken') {
            nextBuckets.resolveRepair.push(name);
            decisionRecords.push({ name, kind: 'BLOCKED_READY_PLAN', eligible: false, reason: `broken Depends-On: ${dep.detail}`, next: `/ax-resolve ${name}` });
          } else if (dep.kind === 'blocked') {
            const m = dep.nonDone[0].match(/^(.*) \(([^)]*)\)$/);
            const firstName = m ? m[1] : dep.nonDone[0];
            const firstStatus = m ? m[2] : '';
            const [prefix, bucket] = firstStatus === 'DRAFT' ? ['/ax-resolve', 'prereqResolve']
              : firstStatus === 'READY_FOR_REVIEW' ? ['/ax-review', 'prereqReview']
              : firstStatus === 'LOCKED' || firstStatus === 'PLANNED' ? ['/ax-plan', 'prereqPlan']
              : ['/ax-code', 'codePrereq'];
            nextBuckets[bucket].push(name);
            decisionRecords.push({ name, kind: 'BLOCKED_READY_PLAN', eligible: false, reason: `prerequisites not DONE: ${dep.nonDone.join(', ')}`, next: `${prefix} ${firstName}` });
          } else {
            nextBuckets.readyToCode.push(name);
            decisionRecords.push({ name, kind: 'READY_PLAN', eligible: true, reason: 'READY plan, Depends-On prerequisites DONE', next: `/ax-code ${name}` });
          }
        }
      } else if (status === 'READY_FOR_REVIEW') {
        nextBuckets.readyForReview.push(name);
        decisionRecords.push({ name, kind: 'READY_FOR_REVIEW_PLAN', eligible: true, reason: 'READY_FOR_REVIEW plan awaiting ax-review', next: `/ax-review ${name}` });
      } else if (status === 'IN_PROGRESS' && !hasProvenanceMarker(text)) {
        nextBuckets.markerlessInProgress.push(name);
        decisionRecords.push({ name, kind: 'MARKERLESS_IN_PROGRESS', eligible: false, reason: 'IN_PROGRESS without READY provenance marker', next: `/ax-code ${name}` });
      } else if (status === 'IN_PROGRESS' && hasProvenanceMarker(text)) {
        nextBuckets.inProgress.push(name);
        decisionRecords.push({ name, kind: 'IN_PROGRESS_PLAN', eligible: true, reason: 'resume READY provenance marker present', next: `/ax-code ${name}` });
      } else if (status === 'DRAFT') {
        nextBuckets.draftPlans.push(name);
        decisionRecords.push({ name, kind: 'DRAFT_PLAN', eligible: true, reason: 'DRAFT plan', next: `/ax-resolve ${name}` });
      }
    } else if (DATED_BRIEF_RE.test(name)) {
      const hasPlans = /^\*\*Plan:\*\*[ \t]+\S+/m.test(preamble);
      if (!hasPlans && S_SIZE_RE.test(preamble) && IMPL_STEPS_RE.test(text)) {
        if (status === 'LOCKED') {
          nextBuckets.readyToCode.push(name);
          decisionRecords.push({ name, kind: 'LOCKED_S_BRIEF', eligible: true, reason: 'LOCKED S brief with Implementation Steps', next: `/ax-code ${name}` });
        } else if (status === 'READY_FOR_REVIEW') {
          nextBuckets.readyForReview.push(name);
          decisionRecords.push({ name, kind: 'READY_FOR_REVIEW_S_BRIEF', eligible: true, reason: 'READY_FOR_REVIEW S brief awaiting ax-review', next: `/ax-review ${name}` });
        } else if (status === 'IN_PROGRESS') {
          nextBuckets.briefRecovery.push(name);
          decisionRecords.push({ name, kind: 'IN_PROGRESS_S_BRIEF', eligible: false, reason: 'IN_PROGRESS S brief; ax-code recovery required', next: `/ax-code ${name}` });
        } else if (status === 'PLANNED') {
          decisionRecords.push({ name, kind: 'PLANNED_BRIEF', eligible: true, reason: 'PLANNED brief; explicitly selectable to gain sub-plans', next: `/ax-plan ${name}` });
        }
      } else if (!hasPlans && status === 'READY_FOR_REVIEW' && S_SIZE_RE.test(preamble)) {
        nextBuckets.sBriefMissingSteps.push(name);
        decisionRecords.push({ name, kind: 'READY_FOR_REVIEW_S_BRIEF_MISSING_STEPS', eligible: false, reason: 'READY_FOR_REVIEW S brief missing ## Implementation Steps', next: `/ax-grill ${name}` });
      } else if (!hasPlans && status === 'LOCKED') {
        nextBuckets.lockedBriefs.push(name);
        decisionRecords.push({ name, kind: 'LOCKED_BRIEF', eligible: true, reason: 'LOCKED brief without Plan lines', next: `/ax-plan ${name}` });
      } else if (!hasPlans && status === 'IN_PROGRESS') {
        nextBuckets.briefRecovery.push(name);
        decisionRecords.push({ name, kind: 'IN_PROGRESS_BRIEF', eligible: false, reason: 'IN_PROGRESS brief; ax-code recovery required', next: `/ax-code ${name}` });
      } else if (status === 'PLANNED') {
        decisionRecords.push({ name, kind: 'PLANNED_BRIEF', eligible: true, reason: 'PLANNED brief; explicitly selectable to gain sub-plans', next: `/ax-plan ${name}` });
      }
    }
  }
  return { decisionRecords, nextBuckets, entries, recordsByName: new Map(decisionRecords.map((r) => [r.name, r])) };
}

// --- locate and select ---
function locateCandidates(startDir) {
  const candidates = [];
  let current = path.resolve(startDir);
  while (true) {
    candidates.push(current);
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  let childNames = [];
  try {
    childNames = fs.readdirSync(startDir, { withFileTypes: true })
      .filter((entry) => {
        if (entry.isDirectory()) return true;
        if (!entry.isSymbolicLink()) return false;
        try { return fs.statSync(path.join(startDir, entry.name)).isDirectory(); } catch { return false; }
      })
      .map((entry) => entry.name)
      .sort();
  } catch { /* unreachable after start dir existence check */ }
  for (const name of childNames) {
    const child = path.join(startDir, name);
    if (fs.existsSync(path.join(child, '.git'))) candidates.push(path.resolve(child));
  }
  const seen = new Set();
  const unique = [];
  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    unique.push(resolved);
  }
  return unique;
}

function parsePreferences(text) {
  const lines = text.split(/\r\n|[\r\n]/);
  const start = lines.findIndex((line) => line.trim() === '## Preferences');
  if (start < 0) return { preferences: {}, preferencesPresent: false };
  const preferences = {};
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trimStart().startsWith('## ')) break;
    const match = /^-\s+\*\*([^*:]+):\*\*\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1].trim();
    if (!Object.prototype.hasOwnProperty.call(preferences, key)) preferences[key] = match[2].trim();
  }
  return { preferences, preferencesPresent: true };
}

function resolveWorkDirValue(axisRoot, text) {
  const match = /^Work Dir:[ \t]*(.*)$/m.exec(text);
  const value = match ? match[1].trim() : '';
  if (!value) return path.join(axisRoot, '.axis', 'work');
  return path.isAbsolute(value) ? value : path.resolve(axisRoot, value);
}

function tokenizeText(text) {
  return text.normalize('NFC').toLowerCase().match(/[\p{L}\p{N}_]+/gu) || [];
}

function isInsideDir(baseDir, targetPath) {
  let baseReal = path.resolve(baseDir);
  let targetReal = path.resolve(targetPath);
  try { baseReal = fs.realpathSync(baseReal); } catch { baseReal = path.resolve(baseDir); }
  try { if (fs.existsSync(targetReal)) targetReal = fs.realpathSync(targetReal); } catch { targetReal = path.resolve(targetPath); }
  const baseKey = dedupeKey(baseReal);
  const targetKey = dedupeKey(targetReal);
  const rel = path.relative(baseKey, targetKey);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
}

function parseAdrIndex(contextText, axisRoot) {
  const lines = contextText.split(/\r\n|[\r\n]/);
  const start = lines.findIndex((line) => line.trim() === '## ADR Index');
  const present = start >= 0;
  const entries = [];
  let malformedLine = false;
  const adrDir = path.join(axisRoot, 'docs', 'adr');
  if (present) {
    for (let i = start + 1; i < lines.length; i++) {
      const raw = lines[i];
      if (raw.trimStart().startsWith('## ')) break;
      const line = raw.replace(/\r/g, '').trim();
      if (!line) continue;
      const prefix = /^(docs\/adr\/\d{4}-[^ \t\/][^ \t]*\.md)\s+—\s+/.exec(line);
      if (!prefix) {
        malformedLine = true;
        continue;
      }
      const suffixIndex = line.lastIndexOf(' [');
      if (!line.endsWith(']') || suffixIndex < prefix[0].length) {
        malformedLine = true;
        continue;
      }
      const title = line.slice(prefix[0].length, suffixIndex).trim();
      if (!title) {
        malformedLine = true;
        continue;
      }
      const relPath = prefix[1];
      if (relPath.split(/[\\/]/).includes('..') || !isInsideDir(adrDir, path.resolve(axisRoot, relPath))) {
        malformedLine = true;
        continue;
      }
      const keywords = line.slice(suffixIndex + 2, -1).split(',').map((keyword) => keyword.trim()).filter(Boolean);
      entries.push({ relPath, title, keywords });
    }
  }
  return { present, entries, malformedLine };
}

function listAdrFiles(axisRoot) {
  const adrDir = path.join(axisRoot, 'docs', 'adr');
  let names = [];
  try {
    names = fs.readdirSync(adrDir)
      .filter((name) => /^\d{4}-.*\.md$/.test(name))
      .filter((name) => {
        try { return fs.statSync(path.join(adrDir, name)).isFile(); } catch { return false; }
      })
      .sort();
  } catch { /* docs/adr absent -> no disk ADRs */ }
  return names;
}

function adrTitleFromFile(fullPath, fileName, adrDir) {
  if (!isInsideDir(adrDir, fullPath)) return fileName;
  try {
    const lines = fs.readFileSync(fullPath, 'utf8').split(/\r\n|[\r\n]/);
    for (const line of lines) {
      if (line.startsWith('# ')) {
        const heading = line.slice(2).trim().replace(/^\d{4}:\s*/, '');
        return heading || fileName;
      }
    }
  } catch { /* fall back to filename */ }
  return fileName;
}

function adrSearch(axisRoot, keywords) {
  const contextPath = path.join(axisRoot, '.axis', 'context.md');
  let contextIsFile = false;
  try { contextIsFile = fs.existsSync(contextPath) && fs.statSync(contextPath).isFile(); } catch { contextIsFile = false; }
  if (!contextIsFile) fail(`axis: adr axis root not found: ${axisRoot}`, 1);
  const contextText = fs.readFileSync(contextPath, 'utf8');
  const parsed = parseAdrIndex(contextText, axisRoot);
  const diskNames = listAdrFiles(axisRoot);
  const diskRelPaths = diskNames.map((name) => `docs/adr/${name}`);
  const diskSet = new Set(diskRelPaths);
  const indexSet = new Set(parsed.entries.map((entry) => entry.relPath));
  const stale = parsed.entries.length !== diskNames.length
    || parsed.entries.some((entry) => !diskSet.has(entry.relPath))
    || diskRelPaths.some((relPath) => !indexSet.has(relPath));
  const malformed = !parsed.present || parsed.malformedLine || (parsed.entries.length === 0 && diskNames.length > 0);
  const queryTokens = new Set();
  for (const keyword of keywords) {
    for (const token of tokenizeText(keyword)) queryTokens.add(token);
  }
  const adrDir = path.join(axisRoot, 'docs', 'adr');
  let matches = [];
  if (malformed) {
    matches = diskNames.map((name) => {
      const relPath = `docs/adr/${name}`;
      const fullPath = path.resolve(axisRoot, relPath);
      return { path: fullPath, title: adrTitleFromFile(fullPath, name, adrDir), keywords: [], score: 0 };
    });
  } else {
    matches = parsed.entries
      .filter((entry) => {
        try { return fs.statSync(path.resolve(axisRoot, entry.relPath)).isFile(); } catch { return false; }
      })
      .map((entry) => {
        const slug = path.basename(entry.relPath, '.md');
        const lineTokens = new Set(tokenizeText(`${entry.keywords.join(' ')} ${entry.title} ${slug}`));
        let score = 0;
        for (const token of queryTokens) {
          if (lineTokens.has(token)) score++;
        }
        return {
          path: path.resolve(axisRoot, entry.relPath),
          title: entry.title,
          keywords: entry.keywords,
          score,
        };
      })
      .filter((match) => match.score > 0);
  }
  matches.sort((a, b) => (b.score - a.score) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const missing = diskRelPaths.filter((relPath) => !indexSet.has(relPath));
  const result = {
    matches,
    uncertain: matches.length === 0 && !malformed,
    index: { present: parsed.present, total: parsed.entries.length, stale, malformed },
  };
  if (!malformed && missing.length > 0) {
    result.unindexed = missing.map((relPath) => {
      const fullPath = path.resolve(axisRoot, relPath);
      const name = path.basename(relPath);
      return { path: fullPath, title: adrTitleFromFile(fullPath, name, adrDir), keywords: [], score: 0 };
    });
  }
  return result;
}

function adrRefresh(axisRoot) {
  let rootIsDir = false;
  try { rootIsDir = fs.existsSync(axisRoot) && fs.statSync(axisRoot).isDirectory(); } catch { rootIsDir = false; }
  if (!rootIsDir) fail(`axis: axis root not found: ${axisRoot}`, 1);
  const contextPath = path.join(axisRoot, '.axis', 'context.md');
  let contextIsFile = false;
  try { contextIsFile = fs.existsSync(contextPath) && fs.statSync(contextPath).isFile(); } catch { contextIsFile = false; }
  if (!contextIsFile) fail(`axis: context.md not found: ${contextPath}`, 1);
  const adrDir = path.join(axisRoot, 'docs', 'adr');
  let adrIsDir = false;
  try { adrIsDir = fs.existsSync(adrDir) && fs.statSync(adrDir).isDirectory(); } catch { adrIsDir = false; }
  if (!adrIsDir) fail(`axis: docs/adr not found: ${adrDir}`, 1);
  const text = fs.readFileSync(contextPath, 'utf8');
  const preserved = new Map();
  for (const entry of parseAdrIndex(text, axisRoot).entries) if (!preserved.has(entry.relPath)) preserved.set(entry.relPath, entry.keywords);
  const lines = listAdrFiles(axisRoot).map((file) => {
    const relPath = `docs/adr/${file}`;
    const title = adrTitleFromFile(path.join(adrDir, file), file, adrDir);
    const keywords = preserved.get(relPath) ?? [];
    return `${relPath} — ${title} [${keywords.join(', ')}]`;
  });
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const rawLines = text.split('\n');
  const offsets = [];
  let off = 0;
  for (const line of rawLines) { offsets.push(off); off += line.length + 1; }
  const headingIdx = rawLines.findIndex((line) => line.trim() === '## ADR Index');
  let output;
  if (headingIdx >= 0) {
    const start = offsets[headingIdx];
    let end = text.length;
    for (let i = headingIdx + 1; i < rawLines.length; i++) {
      if (rawLines[i].trimStart().startsWith('## ')) { end = offsets[i]; break; }
    }
    const prefix = text.slice(0, start);
    const suffix = text.slice(end);
    const replacement = `## ADR Index${eol}` + lines.map((line) => line + eol).join('') + (suffix ? eol : '');
    output = prefix + replacement + suffix;
  } else {
    output = text + (text && !text.endsWith(eol) ? eol : '') + `## ADR Index${eol}` + lines.map((line) => line + eol).join('');
  }
  writeFileAtomic(contextPath, output);
  return `axis: refreshed ADR index: ${lines.length} entries`;
}

function parseGlossary(text) {
  const records = [];
  const avoidMarker = '*Avoid' + ':';
  for (const raw of text.split(/\r\n|[\r\n]/)) {
    const line = raw.replace(/\r/g, '');
    const main = /^-\s+\*\*([^*]+):\*\*\s*(.*?)\s*$/.exec(line);
    if (!main) continue;
    const term = main[1].trim();
    const body = main[2];
    const markerIndex = body.lastIndexOf(avoidMarker);
    let definition = body.trim();
    let avoid = [];
    if (markerIndex >= 0) {
      definition = body.slice(0, markerIndex).trim();
      let avoidText = body.slice(markerIndex + avoidMarker.length).trim();
      if (avoidText.endsWith('*')) avoidText = avoidText.slice(0, -1).trim();
      avoid = avoidText.split(',').map((item) => item.trim()).filter(Boolean);
    }
    records.push({ term, definition, avoid });
  }
  return records;
}

function caseVariants(value) {
  return [value.toLowerCase(), value.toLocaleLowerCase('tr')];
}

function glossarySearch(axisRoot, terms) {
  const glossaryPath = path.join(axisRoot, '.axis', 'GLOSSARY.md');
  let glossaryIsFile = false;
  try { glossaryIsFile = fs.existsSync(glossaryPath) && fs.statSync(glossaryPath).isFile(); } catch { glossaryIsFile = false; }
  if (!glossaryIsFile) fail(`axis: glossary not found: ${glossaryPath}`, 1);
  const records = parseGlossary(fs.readFileSync(glossaryPath, 'utf8'));
  const fuzzyVariants = (value) => caseVariants(value).map((variant) => variant.replace(/[\s_-]+/g, ''));
  const wanted = terms.flatMap((term) => fuzzyVariants(term));
  const matches = records.filter((record) => {
    const names = [record.term, ...record.avoid].flatMap((name) => fuzzyVariants(name));
    return names.some((name) => wanted.some((query) => query === name || (Math.min(query.length, name.length) >= 3 && (query.startsWith(name) || name.startsWith(query)))));
  });
  return { matches, found: matches.length > 0 };
}

function detailSection(filePath, heading) {
  let text;
  try { text = fs.readFileSync(filePath, 'utf8'); } catch (err) { fail(`detail: ${filePath}: ${(err && err.message) || 'unreadable'}`, 1); }
  const lines = text.split(/\r?\n/);
  const isTemplate = heading === 'Output Template' || heading.startsWith('Output Template (');
  const matches = (t) => t === `## ${heading}` || (heading === 'Output Template' && t.startsWith('## Output Template ('));
  let start = -1;
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t.startsWith('```')) { fence = !fence; continue; }
    if (!fence && matches(t)) { start = i; break; }
  }
  if (start < 0) fail(`detail: ${filePath}: heading not found: ${heading}`, 1);
  let end = lines.length;
  // shortcut: Output Template extracts to EOF (terminal in both real detail files); upgrade to heading-aware parsing if a section is ever appended after it.
  if (!isTemplate) {
    fence = false;
    for (let i = start + 1; i < lines.length; i++) {
      const t = lines[i].trim();
      if (t.startsWith('```')) { fence = !fence; continue; }
      if (!fence && t.startsWith('## ')) { end = i; break; }
    }
  }
  const section = lines.slice(start, end);
  while (section.length && section[section.length - 1] === '') section.pop();
  return section.join('\n');
}

const SELECT_POOLS = {
  plan: (r) => r.kind === 'LOCKED_BRIEF' && r.eligible === true,
  resolve: (r) => r.kind === 'DRAFT_PLAN' && r.eligible === true,
  code: (r) => (r.kind === 'READY_PLAN' || r.kind === 'LOCKED_S_BRIEF') && r.eligible === true,
  review: (r) => (r.kind === 'READY_FOR_REVIEW_PLAN' || r.kind === 'READY_FOR_REVIEW_S_BRIEF') && r.eligible === true,
};

const CODE_RECOVERY_KINDS = new Set(['MARKERLESS_IN_PROGRESS', 'IN_PROGRESS_PLAN', 'IN_PROGRESS_S_BRIEF', 'IN_PROGRESS_BRIEF']);
const NEXT_TIER_ORDER = ['briefRecovery', 'markerlessInProgress', 'readyForReview', 'inProgress', 'readyToCode', 'resolveRepair', 'prereqResolve', 'prereqReview', 'prereqPlan', 'codePrereq', 'grillStale', 'sBriefMissingSteps', 'draftPlans', 'lockedBriefs'];

function selectDecision(skill, workDir, explicit) {
  const { decisionRecords, nextBuckets, entries, recordsByName } = discoverEntries(workDir);
  const base = path.resolve(workDir);
  const withPath = (record) => ({ ...record, path: path.resolve(workDir, record.name) });
  const recoveryCopy = (record) => ({ ...withPath(record), needsGitCheck: true });
  const pool = decisionRecords.filter(SELECT_POOLS[skill]).map(withPath);
  const buildCandidates = () => entries.map(({ name, full }) => {
    const record = recordsByName.get(name);
    return record ? { ...record, path: full } : { name, kind: name.startsWith('01-') ? 'brief' : 'plan', eligible: false, reason: 'no decision record', next: null, path: full };
  });
  const result = {
    skill,
    action: null,
    pool,
    planned: [],
    recovery: [],
    candidates: [],
    repair: [],
    explicit: null,
    explicitError: null,
    reason: null,
    route: null,
  };
  if (skill === 'code') {
    result.recovery = decisionRecords.filter((r) => CODE_RECOVERY_KINDS.has(r.kind)).map(recoveryCopy);
  }
  if (explicit !== undefined) {
    let target = path.isAbsolute(explicit) ? path.resolve(explicit) : path.resolve(base, explicit);
    if (!path.isAbsolute(explicit) && !fs.existsSync(target)) {
      const cwdTarget = path.resolve(explicit);
      if (fs.existsSync(cwdTarget) && isInsideDir(base, cwdTarget)) target = cwdTarget;
    }
    const inside = isInsideDir(base, target);
    if (!inside) {
      result.action = 'stop';
      result.explicitError = `explicit selection outside work dir: ${explicit}`;
      result.candidates = buildCandidates();
      return result;
    }
    let isFile = false;
    try { isFile = fs.existsSync(target) && fs.statSync(target).isFile(); } catch { isFile = false; }
    if (!isFile) {
      result.action = 'stop';
      result.explicitError = `explicit selection not found: ${explicit}`;
      result.candidates = buildCandidates();
      return result;
    }
    const realKey = (p) => { try { return dedupeKey(fs.realpathSync(p)); } catch { return dedupeKey(path.resolve(p)); } };
    const record = decisionRecords.find((r) => realKey(path.resolve(workDir, r.name)) === realKey(target));
    if (!record) {
      result.action = 'stop';
      result.explicitError = 'no matching entry';
      result.candidates = buildCandidates();
      return result;
    }
    result.explicit = withPath(record);
    if (skill === 'resolve') {
      if (record.kind === 'BLOCKED_READY_PLAN') {
        result.action = 'admitted-repair-only';
        return result;
      }
      if (record.kind === 'UNREADABLE_ENTRY') {
        result.action = 'admitted-repair-only';
        return result;
      }
      if (record.kind === 'STALE_READY_PLAN') {
        const next = record.next || '';
        if (next.startsWith('/ax-resolve')) {
          result.action = 'admitted-repair-only';
          return result;
        }
        if (next.startsWith('/ax-grill')) {
          result.action = 'route';
          result.route = '/ax-grill';
          return result;
        }
      }
    }
    if (skill === 'code' && record.kind === 'BLOCKED_READY_PLAN') {
      result.action = 'route';
      result.route = record.next;
      return result;
    }
    if (skill === 'code' && (record.kind === 'MARKERLESS_IN_PROGRESS' || record.kind === 'IN_PROGRESS_S_BRIEF' || record.kind === 'IN_PROGRESS_BRIEF')) {
      result.action = 'route';
      result.route = 'recovery-only';
      return result;
    }
    if (skill === 'review') {
      if (record.kind === 'LOCKED_S_BRIEF') {
        result.action = 'route';
        result.route = '/ax-code';
        return result;
      }
      if (record.kind === 'READY_PLAN') {
        result.action = 'proceed';
        result.reason = 'inspection-mode';
        return result;
      }
    }
    const explicitlyAdmitted = (skill === 'plan' && record.kind === 'PLANNED_BRIEF')
      || (skill === 'resolve' && record.kind === 'READY_PLAN')
      || (skill === 'code' && record.kind === 'IN_PROGRESS_PLAN');
    if (record.eligible === true && (SELECT_POOLS[skill](record) || explicitlyAdmitted)) {
      result.action = 'proceed';
      return result;
    }
    result.action = 'stop';
    result.candidates = buildCandidates();
    if (record.eligible === true) {
      result.reason = 'explicit record outside skill pool';
      result.route = record.next ?? null;
    } else {
      result.reason = record.reason;
      result.route = record.next ?? null;
    }
    return result;
  }
  if (skill === 'code' && result.recovery.some((r) => r.kind !== 'IN_PROGRESS_PLAN')) {
    result.action = 'route';
    result.route = 'recovery-only';
  } else if (pool.length === 1) {
    result.action = 'auto-select';
  } else if (pool.length > 1) {
    result.action = 'ask';
  } else if (skill === 'plan') {
    result.action = 'route';
    result.route = 'list-planned';
    result.planned = decisionRecords.filter((r) => r.kind === 'PLANNED_BRIEF').map(withPath);
  } else if (skill === 'resolve') {
    result.action = 'route';
    const hasReview = decisionRecords.some((r) => r.kind === 'READY_FOR_REVIEW_PLAN' || r.kind === 'READY_FOR_REVIEW_S_BRIEF');
    const repairRecords = (nextBuckets.resolveRepair || []).map((name) => decisionRecords.find((r) => r.name === name)).filter(Boolean).map(withPath);
    if (hasReview) result.route = '/ax-review';
    else if (repairRecords.length) { result.route = 'repair-only'; result.repair = repairRecords; }
    else result.route = '/ax-plan';
  } else if (skill === 'code') {
    result.action = 'route';
    result.route = result.recovery.length ? 'recovery-only' : 'empty-records';
    if (result.route === 'empty-records') result.candidates = buildCandidates();
  } else {
    result.action = 'route';
    result.route = 'review-zero-pool';
    const tierRank = new Map();
    NEXT_TIER_ORDER.forEach((key, idx) => { for (const name of nextBuckets[key] || []) if (!tierRank.has(name)) tierRank.set(name, idx); });
    result.recovery = decisionRecords.filter((r) => !SELECT_POOLS.review(r)).map(recoveryCopy)
      .sort((x, y) => (tierRank.get(x.name) ?? NEXT_TIER_ORDER.length) - (tierRank.get(y.name) ?? NEXT_TIER_ORDER.length));
  }
  return result;
}

function formatDiscoverLines(decisionRecords) {
  const plain = new Set(['READY_PLAN', 'READY_FOR_REVIEW_PLAN', 'READY_FOR_REVIEW_S_BRIEF', 'LOCKED_S_BRIEF', 'MARKERLESS_IN_PROGRESS', 'IN_PROGRESS_PLAN', 'IN_PROGRESS_S_BRIEF', 'IN_PROGRESS_BRIEF']);
  const lines = [];
  for (const { kind, name, reason } of decisionRecords) {
    if (kind === 'BLOCKED_READY_PLAN' || kind === 'STALE_READY_PLAN' || kind === 'READY_FOR_REVIEW_S_BRIEF_MISSING_STEPS' || kind === 'UNREADABLE_ENTRY') lines.push(`${kind}: ${name} (${reason})`);
    else if (plain.has(kind)) lines.push(`${kind}: ${name}`);
  }
  return lines;
}

// --- diff and sync ---
function splitLines(text) {
  if (!text.length) return [];
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function buildUnifiedDiff(localText, canonicalText, localLabel, canonicalLabel) {
  const a = splitLines(localText);
  const b = splitLines(canonicalText);
  const aHasNl = localText.length === 0 || localText.endsWith('\n');
  const bHasNl = canonicalText.length === 0 || canonicalText.endsWith('\n');
  if (a.length === b.length && a.every((line, i) => line === b[i]) && aHasNl === bHasNl) return '';
  if (a.length === b.length && a.every((line, i) => line === b[i])) {
    const lineNum = a.length;
    const lastLine = a[lineNum - 1];
    const start = Math.max(0, lineNum - 3);
    const out = [`--- ${localLabel}`, `+++ ${canonicalLabel}`];
    const count = lineNum - start;
    out.push(`@@ -${start + 1},${count} +${start + 1},${count} @@`);
    for (let i = start; i < lineNum - 1; i++) out.push(` ${a[i]}`);
    out.push(`-${lastLine}`);
    if (!aHasNl) out.push('\\ No newline at end of file');
    out.push(`+${lastLine}`);
    if (!bHasNl) out.push('\\ No newline at end of file');
    return out.join('\n');
  }
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let aEnd = a.length;
  let bEnd = b.length;
  while (aEnd > prefix && bEnd > prefix && a[aEnd - 1] === b[bEnd - 1]) { aEnd--; bEnd--; }
  const am = a.slice(prefix, aEnd);
  const bm = b.slice(prefix, bEnd);
  const m = am.length;
  const n = bm.length;
  const ops = [];
  for (let i = 0; i < prefix; i++) ops.push([' ', a[i], i + 1, i + 1]);
  const emitChunk = (a0, a1, b0, b1) => {
    const mm = a1 - a0;
    const nn = b1 - b0;
    const dp = Array.from({ length: mm + 1 }, () => new Uint32Array(nn + 1));
    for (let i = mm - 1; i >= 0; i--) {
      for (let j = nn - 1; j >= 0; j--) {
        dp[i][j] = am[a0 + i] === bm[b0 + j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < mm && j < nn) {
      if (am[a0 + i] === bm[b0 + j]) { ops.push([' ', am[a0 + i], prefix + a0 + i + 1, prefix + b0 + j + 1]); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push(['-', am[a0 + i], prefix + a0 + i + 1, prefix + b0 + j + 1]); i++; }
      else { ops.push(['+', bm[b0 + j], prefix + a0 + i + 1, prefix + b0 + j + 1]); j++; }
    }
    while (i < mm) { ops.push(['-', am[a0 + i], prefix + a0 + i + 1, prefix + b0 + j + 1]); i++; }
    while (j < nn) { ops.push(['+', bm[b0 + j], prefix + a0 + i + 1, prefix + b0 + j + 1]); j++; }
  };
  const stack = [{ anchor: false, a0: 0, a1: m, b0: 0, b1: n }];
  while (stack.length) {
    const item = stack.pop();
    if (item.anchor) {
      for (let k = 0; k < item.len; k++) ops.push([' ', am[item.a0 + k], prefix + item.a0 + k + 1, prefix + item.b0 + k + 1]);
      continue;
    }
    const { a0, a1, b0, b1 } = item;
    const mm = a1 - a0;
    const nn = b1 - b0;
    if (mm * nn <= 250000) { emitChunk(a0, a1, b0, b1); continue; }
    const lineHash = (s) => { let h = 2166136261; for (let c = 0; c < s.length; c++) { h ^= s.charCodeAt(c); h = Math.imul(h, 16777619); } return h >>> 0; };
    const ha = [];
    for (let i = a0; i < a1; i++) ha.push(lineHash(am[i]));
    const hb = [];
    for (let j = b0; j < b1; j++) hb.push(lineHash(bm[j]));
    const BASE = 1000003;
    const powB = [1];
    for (let i = 1; i <= Math.min(mm, nn); i++) powB.push(Math.imul(powB[i - 1], BASE));
    const rolling = (arr) => { const pref = [0]; for (const h of arr) pref.push((Math.imul(pref[pref.length - 1], BASE) + h + 1) >>> 0); return pref; };
    const prefA = rolling(ha);
    const prefB = rolling(hb);
    const winHash = (pref, start, len) => (pref[start + len] - Math.imul(pref[start], powB[len])) >>> 0;
    const findAtLen = (len) => {
      if (len === 0) return [0, 0];
      const byHash = new Map();
      for (let j = 0; j + len <= nn; j++) {
        const h = winHash(prefB, j, len);
        const arr = byHash.get(h);
        if (arr) arr.push(j); else byHash.set(h, [j]);
      }
      for (let i = 0; i + len <= mm; i++) {
        const hits = byHash.get(winHash(prefA, i, len));
        if (!hits) continue;
        for (const bj of hits) {
          let ok = true;
          for (let k = 0; k < len; k++) if (am[a0 + i + k] !== bm[b0 + bj + k]) { ok = false; break; }
          if (ok) return [i, bj];
        }
      }
      return null;
    };
    let lo = 0;
    let hi = Math.min(mm, nn);
    let bestPair = null;
    while (lo < hi) {
      const mid = Math.floor((lo + hi + 1) / 2);
      const hit = findAtLen(mid);
      if (hit) { lo = mid; bestPair = hit; } else hi = mid - 1;
    }
    const bestLen = lo;
    const bestA = bestPair ? a0 + bestPair[0] : -1;
    const bestB = bestPair ? b0 + bestPair[1] : -1;
    if (bestLen === 0) {
      for (let i = a0; i < a1; i++) ops.push(['-', am[i], prefix + i + 1, prefix + b0 + 1]);
      for (let j = b0; j < b1; j++) ops.push(['+', bm[j], prefix + a1 + 1, prefix + j + 1]);
      continue;
    }
    stack.push({ anchor: false, a0: bestA + bestLen, a1, b0: bestB + bestLen, b1 });
    stack.push({ anchor: true, a0: bestA, b0: bestB, len: bestLen });
    stack.push({ anchor: false, a0, a1: bestA, b0, b1: bestB });
  }
  for (let k = 0; k < a.length - aEnd; k++) ops.push([' ', a[aEnd + k], aEnd + k + 1, bEnd + k + 1]);
  const changed = [];
  for (let idx = 0; idx < ops.length; idx++) if (ops[idx][0] !== ' ') changed.push(idx);
  const ctx = 3;
  const hunks = [];
  let hs = Math.max(0, changed[0] - ctx);
  let he = Math.min(ops.length - 1, changed[0] + ctx);
  for (let c = 1; c < changed.length; c++) {
    const ns = Math.max(0, changed[c] - ctx);
    if (ns <= he + 1) he = Math.min(ops.length - 1, changed[c] + ctx);
    else { hunks.push([hs, he]); hs = ns; he = Math.min(ops.length - 1, changed[c] + ctx); }
  }
  hunks.push([hs, he]);
  const lastOldOp = ops.findLastIndex((o) => o[0] !== '+');
  const lastNewOp = ops.findLastIndex((o) => o[0] !== '-');
  const ensureFinalLineHunk = (idx) => {
    if (idx < 0) return;
    const last = hunks[hunks.length - 1];
    if (last && idx <= last[1] + ctx) last[1] = Math.max(last[1], idx);
    else hunks.push([Math.max(0, idx - ctx), idx]);
  };
  if (!aHasNl) ensureFinalLineHunk(lastOldOp);
  if (!bHasNl) ensureFinalLineHunk(lastNewOp);
  const out = [`--- ${localLabel}`, `+++ ${canonicalLabel}`];
  for (const [start, end] of hunks) {
    const slice = ops.slice(start, end + 1);
    const oldLines = slice.filter((o) => o[0] !== '+').length;
    const newLines = slice.filter((o) => o[0] !== '-').length;
    const oldStart = oldLines === 0 ? (slice[0][2] - 1) : slice[0][2];
    const newStart = newLines === 0 ? (slice[0][3] - 1) : slice[0][3];
    out.push(`@@ -${oldStart},${oldLines} +${newStart},${newLines} @@`);
    for (let i = 0; i < slice.length; i++) {
      const [tag, line] = slice[i];
      out.push(`${tag}${line}`);
      if (!aHasNl && start + i === lastOldOp) out.push('\\ No newline at end of file');
      if (!bHasNl && start + i === lastNewOp) out.push('\\ No newline at end of file');
    }
  }
  return out.join('\n');
}

function readNormalized(p) {
  try {
    if (!fs.existsSync(p) || !fs.statSync(p).isFile()) fail(`axis: file not found: ${p}`, 1);
    return fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
  } catch (err) {
    if (err instanceof AxisExit) throw err;
    fail(`axis: cannot read file: ${p} (${err.message})`, 1);
  }
}

function isReadableFile(p) {
  try {
    if (!fs.statSync(p).isFile()) return false;
    fs.accessSync(p, fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

function safeOsHomedir() {
  try { return os.homedir(); } catch { return ''; }
}

function expandDoctorHome(value) {
  if (!value) return '';
  if (value === '~') return safeOsHomedir();
  if (value.startsWith('~/') || value.startsWith('~\\')) return path.join(safeOsHomedir(), value.slice(2));
  if (process.platform === 'win32' && /^\/[a-zA-Z]\//.test(value)) {
    return path.win32.normalize(value[1].toUpperCase() + ':' + value.slice(2).replace(/\//g, '\\'));
  }
  return value;
}

function doctorHomeDir() {
  const h = safeOsHomedir();
  const envHome = expandDoctorHome(process.env.HOME || '');
  if (envHome && envHome !== h) return envHome;
  if (h) return h;
  return expandDoctorHome(process.env.USERPROFILE || '');
}

function parseSemver(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value);
  return match ? [match[1], match[2], match[3]] : null;
}

function compareSegment(a, b) {
  const sa = a.replace(/^0+(?=\d)/, '');
  const sb = b.replace(/^0+(?=\d)/, '');
  if (sa.length !== sb.length) return sa.length > sb.length ? 1 : -1;
  if (sa === sb) return 0;
  return sa > sb ? 1 : -1;
}

function compareSemver(a, b) {
  for (let i = 0; i < 3; i++) {
    const cmp = compareSegment(a[i], b[i]);
    if (cmp !== 0) return cmp;
  }
  return 0;
}

function updateCachePath(axisRoot) {
  return path.join(axisRoot, '.axis', 'update-check.json');
}

function readUpdateCache(axisRoot) {
  const empty = { checkedAt: null, upstreamVersion: null, upstreamKnown: false, dismissedVersion: null, snoozeUntil: null };
  let obj;
  try {
    obj = JSON.parse(fs.readFileSync(updateCachePath(axisRoot), 'utf8'));
  } catch {
    return empty;
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return empty;
  const str = (value) => (typeof value === 'string' && value ? value : null);
  const out = {
    checkedAt: str(obj.checkedAt),
    upstreamVersion: null,
    upstreamKnown: false,
    dismissedVersion: str(obj.dismissedVersion),
    snoozeUntil: str(obj.snoozeUntil),
  };
  if (obj.upstreamVersion === null) out.upstreamKnown = true;
  else if (typeof obj.upstreamVersion === 'string' && parseSemver(obj.upstreamVersion)) {
    out.upstreamVersion = obj.upstreamVersion;
    out.upstreamKnown = true;
  }
  return out;
}

function writeUpdateCache(axisRoot, upstreamVersion) {
  let prior = {};
  try {
    const parsed = JSON.parse(fs.readFileSync(updateCachePath(axisRoot), 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) prior = parsed;
  } catch { /* absent or corrupt cache -> no fields to preserve */ }
  const next = { checkedAt: new Date().toISOString(), upstreamVersion };
  if (typeof prior.dismissedVersion === 'string') next.dismissedVersion = prior.dismissedVersion;
  if (typeof prior.snoozeUntil === 'string') next.snoozeUntil = prior.snoozeUntil;
  try {
    fs.writeFileSync(updateCachePath(axisRoot), JSON.stringify(next, null, 2) + '\n', 'utf8');
  } catch { /* cache write never fails doctor */ }
}

function updateCacheFresh(cache) {
  if (!cache.checkedAt) return false;
  const windowMs = cache.upstreamVersion === null ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const age = Date.now() - Date.parse(cache.checkedAt);
  return Number.isFinite(age) && age >= 0 && age < windowMs;
}

function upstreamCheck(axisRoot, latest) {
  if (compareSemver(parseSemver(latest), parseSemver(AXIS_VERSION)) > 0) {
    const scope = fs.existsSync(path.join(axisRoot, '.agents', 'skills')) ? '-p' : '-g';
    return {
      name: 'upstream',
      status: 'warn',
      detail: `newer version available: installed ${AXIS_VERSION}, latest ${latest}`,
      fix: `npx skills update --source emngny/axis-skills ${scope}`,
    };
  }
  return { name: 'upstream', status: 'ok', detail: `up to date (${AXIS_VERSION})` };
}

async function fetchUpstream(axisRoot) {
  let latest = null;
  let reason = null;
  try {
    const res = await globalThis.fetch('https://api.github.com/repos/emngny/axis-skills/releases/latest', {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'axis-doctor' },
      signal: globalThis.AbortSignal.timeout(3000),
    });
    if (!res || !res.ok) {
      reason = res && res.status === 404 ? 'no release data' : `HTTP ${res ? res.status : 'error'}`;
    } else {
      let payload = null;
      try { payload = await res.json(); } catch { payload = null; }
      const tag = payload && typeof payload.tag_name === 'string' ? payload.tag_name : '';
      const stripped = tag.startsWith('v') ? tag.slice(1) : tag;
      if (!/^\d+\.\d+\.\d+$/.test(stripped)) reason = 'invalid release tag';
      else latest = stripped;
    }
  } catch (err) {
    const name = err && err.name;
    reason = name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'network error';
  }
  writeUpdateCache(axisRoot, latest);
  return reason ? { skipped: reason } : { latest };
}

function renderDoctor(axisRoot, checks, json) {
  const exitCode = checks.some((check) => check.status === 'fail') ? 1 : 0;
  if (json) console.log(JSON.stringify({ axisRoot, version: AXIS_VERSION, checks, exitCode }));
  else {
    console.log(`axis doctor (${axisRoot || 'no axis root'})`);
    console.log(`version: ${AXIS_VERSION}`);
    for (const check of checks) {
      console.log(`${check.status} ${check.name}: ${check.detail}`);
      if (check.fix) console.log(`  fix: ${check.fix}`);
    }
  }
  return exitCode;
}

function runDoctor(args) {
  let json = false;
  let checkUpstream = false;
  let startArg = null;
  for (const arg of args) {
    if (arg === '--json') {
      if (json) fail(USAGE, 2);
      json = true;
    } else if (arg === '--check-upstream') {
      if (checkUpstream) fail(USAGE, 2);
      checkUpstream = true;
    } else if (arg.startsWith('-')) {
      fail(USAGE, 2);
    } else {
      if (startArg !== null) fail(USAGE, 2);
      startArg = arg;
    }
  }
  if (startArg === '') fail(USAGE, 2);
  const startDir = path.resolve(startArg || process.cwd());
  const checks = [];
  const add = (name, status, detail, fix) => {
    const check = { name, status, detail };
    if (fix) check.fix = fix;
    checks.push(check);
  };
  let axisRoot = null;
  let startIsDir = false;
  try { startIsDir = fs.existsSync(startDir) && fs.statSync(startDir).isDirectory(); } catch { startIsDir = false; }
  if (!startIsDir) {
    add('axis-root', 'fail', `locate start dir not found: ${startDir}`, 'pass an existing directory');
  } else {
    const matches = locateCandidates(startDir).filter((dir) => {
      try { return fs.existsSync(path.join(dir, '.axis', 'context.md')); } catch { return false; }
    });
    if (matches.length === 0) {
      add('axis-root', 'fail', `no .axis/context.md found from ${startDir} (ancestors and child Git repos checked)`, '/ax-init');
    } else if (matches.length > 1) {
      add('axis-root', 'fail', `multiple axis roots: ${matches.join(', ')}`, 're-run doctor with an exact startDir inside the intended root');
    } else {
      axisRoot = matches[0];
      add('axis-root', 'ok', axisRoot);
    }
  }
  let canonical = null;
  if (axisRoot) {
    let contextText = null;
    let contextError = null;
    try {
      contextText = fs.readFileSync(path.join(axisRoot, '.axis', 'context.md'), 'utf8');
    } catch (err) {
      contextError = (err && (err.code || err.message)) || 'unknown';
    }
    if (contextError) {
      add('preferences', 'fail', `context.md unreadable: ${contextError}`, 'check file permissions');
    } else {
      const prefs = parsePreferences(contextText);
      if (prefs.preferencesPresent) add('preferences', 'ok', 'Preferences section present');
      else add('preferences', 'warn', 'no Preferences section in context.md', 'add a ## Preferences section or run /ax-init');
    }

    const names = ['ax-init', 'ax-grill', 'ax-plan', 'ax-resolve', 'ax-code', 'ax-review', 'ax-fix'];
    const projectSkills = path.join(axisRoot, '.agents', 'skills');
    const globalSkills = path.join(doctorHomeDir(), '.agents', 'skills');
    const missingSkills = [];
    const missingDetails = [];
    const globalOnly = [];
    for (const name of names) {
      let base = null;
      if (isReadableFile(path.join(projectSkills, name, 'SKILL.md'))) base = path.join(projectSkills, name);
      else if (isReadableFile(path.join(globalSkills, name, 'SKILL.md'))) { base = path.join(globalSkills, name); globalOnly.push(name); }
      if (!base) { missingSkills.push(name); continue; }
      if (name !== 'ax-fix' && !isReadableFile(path.join(base, 'references', 'detail.md'))) missingDetails.push(name);
    }
    const globalSuffix = globalOnly.length ? ` (global: ${globalOnly.join(', ')})` : '';
    let skillsDetail;
    if (missingSkills.length) {
      skillsDetail = `missing SKILL.md: ${missingSkills.join(', ')}`;
      if (missingDetails.length) skillsDetail += `; detail.md missing: ${missingDetails.join(', ')} (compact rules continue)`;
    } else if (missingDetails.length) {
      skillsDetail = `detail.md missing: ${missingDetails.join(', ')} (compact rules continue)`;
    } else {
      skillsDetail = '7/7 SKILL.md present';
    }
    skillsDetail += globalSuffix;
    const skillsStatus = missingSkills.length ? 'fail' : (missingDetails.length ? 'warn' : 'ok');
    add('skills', skillsStatus, skillsDetail, missingSkills.length ? 'reinstall skills (npx skills add, see README)' : undefined);

    const localPath = path.join(axisRoot, '.axis', 'axis.mjs');
    const localIsFile = isReadableFile(localPath);
    const runningPath = path.resolve(fileURLToPath(import.meta.url));
    const runningDir = path.dirname(runningPath);
    const candidates = [];
    if (path.basename(runningDir) === 'ax-init') candidates.push(runningPath);
    candidates.push(path.join(axisRoot, '.agents', 'skills', 'ax-init', 'axis.mjs'));
    candidates.push(path.join(doctorHomeDir(), '.agents', 'skills', 'ax-init', 'axis.mjs'));
    const seenCandidates = new Set();
    const tried = candidates.filter((p) => {
      const key = dedupeKey(p);
      if (seenCandidates.has(key)) return false;
      seenCandidates.add(key);
      return true;
    });
    canonical = tried.find(isReadableFile) || null;
    if (!localIsFile) {
      add('canonical-drift', 'fail', 'local axis.mjs missing', `copy canonical axis.mjs to ${localPath}`);
    } else if (!canonical) {
      add('canonical-drift', 'warn', `canonical axis.mjs not found (tried: ${tried.join(', ')})`, 'run /ax-init or reinstall skills');
    } else if (dedupeKey(canonical) === dedupeKey(localPath)) {
      add('canonical-drift', 'ok', 'local copy is the only candidate');
    } else {
      try {
        if (readNormalized(localPath) === readNormalized(canonical)) add('canonical-drift', 'ok', 'local axis.mjs matches canonical');
        else add('canonical-drift', 'warn', `local axis.mjs differs from canonical (${canonical})`, `node "${canonical}" sync --diff "${localPath}" "${canonical}"`);
      } catch (err) {
        add('canonical-drift', 'fail', (err instanceof AxisExit && err.axisMessage) || err.message || 'cannot read axis.mjs');
      }
    }

    if (!localIsFile) {
      add('commands', 'fail', 'local axis.mjs missing');
    } else {
      let localText = null;
      let localReadCode = null;
      try { localText = fs.readFileSync(localPath, 'utf8'); } catch (err) { localReadCode = (err && (err.code || err.message)) || 'unknown'; }
      if (localText === null) {
        add('commands', 'fail', `local axis.mjs unreadable: ${localReadCode}`, 'check file permissions');
      } else {
        const required = ['locate', 'select', 'adr', 'glossary', 'adr-refresh', 'sync', 'risk-paths', 'doctor', 'detail'];
        const missing = required.filter((name) => !new RegExp(`^\\s*\\} else if \\(cmd === '${name}'\\)`, 'm').test(localText));
        if (missing.length) add('commands', 'fail', `missing commands: ${missing.join(', ')}`, 'update axis.mjs via sync gate (shared.md §Sync gate)');
        else add('commands', 'ok', `${required.length}/${required.length} commands present`);
      }
    }

    if (contextError) {
      add('adr-index', 'fail', `context.md unreadable: ${contextError}`, 'check file permissions');
    } else {
      const parsed = parseAdrIndex(contextText, axisRoot);
      const diskNames = listAdrFiles(axisRoot);
      const diskRelPaths = diskNames.map((name) => `docs/adr/${name}`);
      const diskSet = new Set(diskRelPaths);
      const indexSet = new Set(parsed.entries.map((entry) => entry.relPath));
      const malformed = !parsed.present || parsed.malformedLine || (parsed.entries.length === 0 && diskNames.length > 0);
      const stale = parsed.entries.length !== diskNames.length
        || parsed.entries.some((entry) => !diskSet.has(entry.relPath))
        || diskRelPaths.some((relPath) => !indexSet.has(relPath));
      const adrFix = `node "${canonical || '<canonical>'}" adr-refresh "${axisRoot}"`;
      if (malformed) add('adr-index', 'fail', 'ADR index malformed', adrFix);
      else if (stale) add('adr-index', 'warn', `ADR index stale (${parsed.entries.length} entries, ${diskNames.length} files)`, adrFix);
      else add('adr-index', 'ok', `index fresh (${parsed.entries.length} entries)`);
    }

    if (checkUpstream) {
      const cache = readUpdateCache(axisRoot);
      if (updateCacheFresh(cache) && cache.upstreamKnown) {
        if (cache.upstreamVersion === null) add('upstream', 'ok', 'upstream check skipped: no release data (cached)');
        else {
          const check = upstreamCheck(axisRoot, cache.upstreamVersion);
          add(check.name, check.status, check.detail, check.fix);
        }
      } else if (typeof globalThis.fetch !== 'function' || typeof globalThis.AbortSignal?.timeout !== 'function') {
        add('upstream', 'ok', 'upstream check skipped: fetch unavailable');
      } else {
        return fetchUpstream(axisRoot).then((result) => {
          if (result.skipped) add('upstream', 'ok', `upstream check skipped: ${result.skipped}`);
          else {
            const check = upstreamCheck(axisRoot, result.latest);
            add(check.name, check.status, check.detail, check.fix);
          }
          return renderDoctor(axisRoot, checks, json);
        });
      }
    }
  }
  return renderDoctor(axisRoot, checks, json);
}

// --- dispatch ---
export function run(argv) {
  const [cmd, ...args] = argv;
  let pendingCode = 0;
  let pendingAsync = false;
  const out = [];
  const err = [];
  const origLog = console.log;
  const origErr = console.error;
  const restore = () => { console.log = origLog; console.error = origErr; };
  const snapshot = (code) => ({ code, stdout: out.join(''), stderr: err.join('') });
  console.log = (...a) => out.push(a.join(' ') + '\n');
  console.error = (...a) => err.push(a.join(' ') + '\n');
  try {
if (cmd === 'status') {
  const dir = args[0];
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    fail(`axis: work dir not found: ${dir}`, 1);
  }
  for (const { name, full } of scanDatedEntries(dir)) {
    const { status, text } = readStatus(full, false);
    if (status) {
      const kind = name.startsWith('01-') ? 'brief' : 'plan';
      const target = kind === 'brief' ? 700 : 1800;
      const words = text.trim() ? text.trim().split(/\s+/).length : 0;
      const tok = Math.round(words * 1.3);
      const over = words > target ? ', over ' + kind + ' target' : '';
      console.log(`${name}: ${status} [${words} words, ~${tok} tok]${over}`);
    }
  }
} else if (cmd === 'set-status') {
  const [file, status, ...flags] = args;
  if (flags.some((f) => f !== '--marker-ready' && f !== '--clear-marker')) fail(USAGE, 2);
  if (flags.includes('--marker-ready') && flags.includes('--clear-marker')) fail(USAGE, 2);
  let transitions;
  if (file) {
    const base = path.basename(file);
    if (DATED_BRIEF_RE.test(base)) transitions = BRIEF_TRANSITIONS;
    else if (DATED_PLAN_RE.test(base)) transitions = PLAN_TRANSITIONS;
    else fail(`axis: set-status requires a dated brief or plan filename: ${file}`, 2);
  }
  if (!ALLOWED.has(status)) fail(`axis: invalid status: ${status}`, 2);
  const { text, status: currentStatus } = readStatus(file);
  const legal = transitions && Object.hasOwn(transitions, currentStatus) ? transitions[currentStatus] : undefined;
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
    next = next.replace(/^(\*\*Status:\*\*[ \t]+\S+[^\r\n]*)(\r?)$/m, (_, line, eol) => `${line}${eol}${eol ? (next.includes('\n') ? '\n' : '') : (next.includes('\n') ? (crlf ? '\r\n' : '\n') : '\r')}**Implementation started from:** READY${eol}`);
  }
  if (flags.includes('--marker-ready') && !hasProvenanceMarker(next)) {
    fail('axis: --marker-ready marker was not inserted', 2);
  }
  if (flags.includes('--clear-marker') && hasProvenanceMarker(next)) {
    next = next.replace(/^(\*\*Status:\*\*[ \t]+\S+[^\r\n\u2028\u2029]*)(\r\n|[\r\n\u2028\u2029])\*\*Implementation started from:\*\* READY[ \t]*(\r\n|[\r\n\u2028\u2029])?/m, (_, statusLine, sep1, sep2) => (sep2 ? `${statusLine}${sep1}` : statusLine));
    if (hasProvenanceMarker(next)) fail('axis: --clear-marker marker was not cleared', 2);
  }
  try {
    writeFileAtomic(file, next + text.slice(end));
  } catch (err) {
    fail(`axis: cannot write file: ${file} (${err.message})`, 1);
  }
  console.log(`axis: ${file} -> ${status}`);
} else if (cmd === 'archive') {
  const dryRun = args[0] === '--dry-run';
  const file = dryRun ? args[1] : args[0];
  if (args.length > (dryRun ? 2 : 1)) fail(USAGE, 2);
  if (!file) fail(USAGE, 2);
  readStatus(file);
  if (isAlreadyArchived(file)) fail(`axis: already archived: ${file}`, 2);
  const { chain } = collectArchiveChain(file);
  if (!dryRun) {
    for (const entry of chain) {
      if (entry.status !== 'DONE') fail(`axis: not DONE: ${entry.path} (${entry.status})`, 2);
    }
  }
  const res = archiveChain(chain, dryRun);
  if (!res.ok) fail(res.message, res.code);
  for (const line of res.lines) console.log(line);
} else if (cmd === 'complete') {
  const dryRun = args[0] === '--dry-run';
  if (args.length !== (dryRun ? 2 : 1)) fail(USAGE, 2);
  const file = dryRun ? args[1] : args[0];
  if (!file) fail(USAGE, 2);
  completePlan(file, dryRun);
} else if (cmd === 'locate') {
  if (args[0] !== '--json' || args.length > 2 || (args.length === 2 && args[1].startsWith('-'))) fail(USAGE, 2);
  const startDir = path.resolve(args[1] || process.cwd());
  if (!fs.existsSync(startDir) || !fs.statSync(startDir).isDirectory()) fail(`axis: locate start dir not found: ${startDir}`, 1);
  const matches = locateCandidates(startDir).filter((dir) => {
    try { return fs.statSync(path.join(dir, '.axis', 'context.md')).isFile(); } catch { return false; }
  });
  const result = {
    matches,
    axisRoot: matches.length === 1 ? matches[0] : null,
    workDir: null,
    preferences: {},
    preferencesPresent: false,
  };
  if (matches.length === 1) {
    const text = fs.readFileSync(path.join(matches[0], '.axis', 'context.md'), 'utf8');
    const parsed = parsePreferences(text);
    result.workDir = resolveWorkDirValue(matches[0], text);
    result.preferences = parsed.preferences;
    result.preferencesPresent = parsed.preferencesPresent;
  }
  console.log(JSON.stringify(result));
  if (matches.length === 0) pendingCode = 1;
} else if (cmd === 'select') {
  if (args[0] !== '--json' || args.length < 3 || args.length > 4) fail(USAGE, 2);
  const skill = args[1].replace(/^ax-/, '');
  const workDir = args[2];
  const explicit = args[3];
  if (skill.startsWith('-') || workDir.startsWith('-') || (explicit !== undefined && explicit.startsWith('-'))) fail(USAGE, 2);
  if (!Object.prototype.hasOwnProperty.call(SELECT_POOLS, skill)) fail(USAGE, 2);
  console.log(JSON.stringify(selectDecision(skill, workDir, explicit)));
} else if (cmd === 'adr') {
  if (args[0] !== '--json' || args.length < 3) fail(USAGE, 2);
  if (args.slice(1).some((arg) => arg.startsWith('-'))) fail(USAGE, 2);
  const axisRoot = path.resolve(args[1]);
  console.log(JSON.stringify(adrSearch(axisRoot, args.slice(2))));
} else if (cmd === 'adr-refresh') {
  if (args.length !== 1 || args[0].startsWith('-')) fail(USAGE, 2);
  console.log(adrRefresh(path.resolve(args[0])));
} else if (cmd === 'glossary') {
  if (args[0] !== '--json' || args.length < 3) fail(USAGE, 2);
  if (args.slice(1).some((arg) => arg.startsWith('-'))) fail(USAGE, 2);
  const axisRoot = path.resolve(args[1]);
  console.log(JSON.stringify(glossarySearch(axisRoot, args.slice(2))));
} else if (cmd === 'detail') {
  if (args.length !== 2) fail(USAGE, 2);
  const filePath = args[0].trim();
  if (!filePath || filePath.startsWith('-')) fail(USAGE, 2);
  const heading = args[1].trim();
  if (!heading || heading.startsWith('-')) fail(USAGE, 2);
  console.log(detailSection(path.resolve(filePath), heading));
} else if (cmd === 'discover') {
  if (args[0] === '--json' ? (args.length !== 2 || args[1].startsWith('--')) : args.length !== 1) fail(USAGE, 2);
  const json = args[0] === '--json';
  const dir = json ? args[1] : args[0];
  const { decisionRecords } = discoverEntries(dir);
  if (json) console.log(JSON.stringify(decisionRecords));
  else {
    const lines = formatDiscoverLines(decisionRecords);
    console.log(lines.length ? lines.join('\n') : 'NONE');
  }
} else if (cmd === 'next') {
  if (args[0] === '--json' ? (args.length !== 2 || args[1].startsWith('--')) : args.length !== 1) fail(USAGE, 2);
  const json = args[0] === '--json';
  const dir = json ? args[1] : args[0];
  const { nextBuckets, decisionRecords } = discoverEntries(dir);
  // Recovery/resume before new work; repair/stale tiers below new READY work.
  const tiers = [
    ['/ax-code (recover IN_PROGRESS brief)', nextBuckets.briefRecovery],
    ['/ax-code (recover markerless IN_PROGRESS)', nextBuckets.markerlessInProgress],
    ['/ax-review', nextBuckets.readyForReview],
    ['/ax-code (resume IN_PROGRESS)', nextBuckets.inProgress],
    ['/ax-code', nextBuckets.readyToCode],
    ['/ax-resolve', nextBuckets.resolveRepair],
    ['/ax-resolve', nextBuckets.prereqResolve],
    ['/ax-review', nextBuckets.prereqReview],
    ['/ax-plan', nextBuckets.prereqPlan],
    ['/ax-code', nextBuckets.codePrereq],
    ['/ax-grill', nextBuckets.grillStale],
    ['/ax-grill', nextBuckets.sBriefMissingSteps],
    ['/ax-resolve', nextBuckets.draftPlans],
    ['/ax-plan', nextBuckets.lockedBriefs],
  ];
  const hit = tiers.find(([, items]) => items.length > 0);
  if (hit) {
    if (json) {
      const records = hit[1].map((name) => { const record = decisionRecords.find(r => r.name === name); if (!record) fail(`axis: decision record missing: ${name}`, 1); return { ...record, tier: hit[0] }; });
      console.log(JSON.stringify({ ...records[0], records }));
    } else {
      console.log(`Next: ${hit[0]}`);
      for (const name of hit[1]) console.log(name);
    }
  } else if (json) {
    console.log(JSON.stringify({ name: null, kind: 'NONE', eligible: false, reason: 'no active work', next: '/ax-grill', tier: '/ax-grill (no active work)', records: [] }));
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
  ensureInsideWorkDir(workDir, rootFile, path.basename(rootFile));
  const result = classifyDeps(workDir, path.basename(rootFile), rootInfo.text);
  if (result.kind === 'broken') fail('axis: ' + result.detail, 2);
  if (result.kind === 'blocked') fail(`axis: prerequisite not DONE: ${result.nonDone.join(', ')}`, 2);
  console.log('OK');
} else if (cmd === 'sync') {
  const diff = args[0] === '--diff';
  if (args.length !== (diff ? 3 : 2)) fail(USAGE, 2);
  const [localFile, canonicalFile] = diff ? args.slice(1) : args;
  const a = readNormalized(localFile);
  const b = readNormalized(canonicalFile);
  if (a === b) console.log('MATCH');
  else if (diff) {
    console.log(buildUnifiedDiff(a, b, localFile, canonicalFile));
    throw new AxisExit(3, null);
  } else {
    console.log('DIFFER');
    throw new AxisExit(3, null);
  }
} else if (cmd === 'risk-paths') {
  if (!args.length || args.some((arg) => arg === '' || arg.startsWith('-'))) fail(USAGE, 2);
  const seen = new Set();
  const matched = [];
  for (const arg of args) {
    const normalized = normalizeRiskPath(arg);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    if (isRiskPath(normalized)) matched.push(normalized);
  }
  for (const line of matched) console.log(line);
  if (matched.length) pendingCode = 1;
} else if (cmd === 'doctor') {
  const result = runDoctor(args);
  if (result && typeof result.then === 'function') {
    pendingAsync = true;
    return result.then((code) => snapshot(code), (e) => {
      if (e instanceof AxisExit) {
        if (e.axisMessage != null) err.push(e.axisMessage + '\n');
        return snapshot(e.exitCode);
      }
      throw e;
    }).finally(restore);
  }
  pendingCode = result;
} else {
  fail(USAGE, 2);
}
    return snapshot(pendingCode);
  } catch (e) {
    if (e instanceof AxisExit) {
      if (e.axisMessage != null) err.push(e.axisMessage + '\n');
      return snapshot(e.exitCode);
    }
    throw e;
  } finally {
    if (!pendingAsync) restore();
  }
}

if (process.argv[1]) {
  let mainPath = process.argv[1];
  try {
    mainPath = fs.realpathSync(mainPath);
  } catch {
    mainPath = process.argv[1];
  }
  if (import.meta.url === pathToFileURL(mainPath).href) {
    const write = (r) => {
      process.stdout.write(r.stdout);
      process.stderr.write(r.stderr);
      process.exitCode = r.code;
    };
    const r = run(process.argv.slice(2));
    if (r && typeof r.then === 'function') r.then(write, (e) => { process.stderr.write(`${(e && e.stack) || e}\n`); process.exitCode = 1; });
    else write(r);
  }
}


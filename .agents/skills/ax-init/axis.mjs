#!/usr/bin/env node
import * as fs from 'node:fs';
import * as path from 'node:path';

const ALLOWED = new Set(['LOCKED', 'PLANNED', 'DONE', 'DRAFT', 'READY', 'IN_PROGRESS', 'READY_FOR_REVIEW']);
const TRANSITIONS = { LOCKED: ['PLANNED', 'DONE'], PLANNED: ['DONE'], DRAFT: ['READY'], READY: ['IN_PROGRESS', 'DRAFT'], IN_PROGRESS: ['READY_FOR_REVIEW', 'READY', 'DRAFT'], READY_FOR_REVIEW: ['IN_PROGRESS', 'DONE'] };
const [cmd, ...args] = process.argv.slice(2);

function fail(message, code) {
  console.error(message);
  process.exit(code);
}
function hasProvenanceMarker(text) { const lines = text.split(/\r\n|[\r\n\u2028\u2029]/); const i = lines.findIndex((l) => /^\*\*Status:\*\* \S+/.test(l)); return i >= 0 && i + 1 < lines.length && /^\*\*Implementation started from:\*\* READY[ \t]*$/.test(lines[i + 1]); }
const USAGE = 'axis: usage: axis.mjs status <work_dir> | set-status <file> <STATUS> [--marker-ready] | archive [--dry-run] <plan-or-brief>';

if (cmd === 'status') {
  const dir = args[0];
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    fail(`axis: work dir not found: ${dir}`, 1);
  }
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.md')).sort()) {
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    const match = text.match(/^\*\*Status:\*\* (\S+)/m);
    if (match) console.log(`${name}: ${match[1]}`);
  }
} else if (cmd === 'set-status') {
  const [file, status, ...flags] = args;
  if (flags.some((f) => f !== '--marker-ready')) fail(USAGE, 2);
  if (!ALLOWED.has(status)) fail(`axis: invalid status: ${status}`, 2);
  if (!file || !fs.existsSync(file)) fail(`axis: file not found: ${file}`, 1);
  const text = fs.readFileSync(file, 'utf8');
  const current = text.match(/^\*\*Status:\*\* (\S+)/m);
  if (!current) fail(`axis: no Status line: ${file}`, 1);
  const legal = TRANSITIONS[current[1]];
  if (status !== current[1] && !(legal && legal.includes(status))) {
    fail(`axis: illegal transition ${current[1]} -> ${status} for ${file}; legal targets: ${legal ? legal.join(', ') : 'none'}`, 2);
  }
  if (flags.includes('--marker-ready') && !(current[1] === 'READY' && status === 'IN_PROGRESS')) {
    fail('axis: --marker-ready requires READY -> IN_PROGRESS', 2);
  }
  let next = text.replace(/^\*\*Status:\*\* \S+/m, `**Status:** ${status}`);
  if (flags.includes('--marker-ready') && !hasProvenanceMarker(next)) {
    const crlf = next.includes('\r\n');
    next = next.replace(/^(\*\*Status:\*\* \S+[^\r\n]*)(\r?)$/m, (_, line, eol) => `${line}${eol}${eol ? '\n' : (crlf ? '\r\n' : '\n')}**Implementation started from:** READY${eol}`);
  }
  if (flags.includes('--marker-ready') && !hasProvenanceMarker(next)) {
    fail('axis: --marker-ready marker was not inserted', 2);
  }
  fs.writeFileSync(file, next, 'utf8');
  console.log(`axis: ${file} -> ${status}`);
} else if (cmd === 'archive') {
  const dryRun = args[0] === '--dry-run';
  const file = dryRun ? args[1] : args[0];
  if (!file) fail(USAGE, 2);
  if (!fs.existsSync(file)) fail(`axis: file not found: ${file}`, 1);
  const givenText = fs.readFileSync(file, 'utf8');
  const givenMatch = givenText.match(/^\*\*Status:\*\* (\S+)/m);
  if (!givenMatch) fail(`axis: no Status line: ${file}`, 1);
  const workDir = path.dirname(file);
  const chain = [{ path: file, status: givenMatch[1], text: givenText }];
  const dedupeKey = (p) => {
    const r = path.resolve(p);
    return process.platform === 'win32' ? r.toLowerCase() : r;
  };
  const seen = new Set([dedupeKey(file)]);
  const add = (target) => {
    const key = dedupeKey(target);
    if (seen.has(key)) return;
    seen.add(key);
    if (!fs.existsSync(target)) fail(`axis: file not found: ${target}`, 1);
    const text = fs.readFileSync(target, 'utf8');
    const match = text.match(/^\*\*Status:\*\* (\S+)/m);
    if (!match) fail(`axis: no Status line: ${target}`, 1);
    chain.push({ path: target, status: match[1], text });
  };
  const addLink = (link) => {
    if (path.basename(link) !== link || link === '.' || link === '..' || link.includes('/') || link.includes('\\')) {
      fail(`axis: link must be a plain filename: ${link}`, 2);
    }
    const target = path.join(workDir, link);
    add(target);
    return target;
  };
  const briefMatch = givenText.match(/^\*\*Brief:\*\* (\S+)/m);
  if (briefMatch) {
    const briefPath = addLink(briefMatch[1]);
    const briefText = fs.readFileSync(briefPath, 'utf8');
    const listed = [...briefText.matchAll(/^\*\*Plan:\*\* (\S+)/gm)].map((m) => m[1]);
    const givenName = process.platform === 'win32' ? path.basename(file).toLowerCase() : path.basename(file);
    const listedNames = process.platform === 'win32' ? listed.map((l) => l.toLowerCase()) : listed;
    if (!listedNames.includes(givenName)) fail(`axis: brief ${briefMatch[1]} does not list plan ${path.basename(file)}`, 2);
    for (const link of listed) addLink(link);
  } else {
    for (const match of givenText.matchAll(/^\*\*Plan:\*\* (\S+)/gm)) addLink(match[1]);
  }
  if (path.basename(path.dirname(path.resolve(file))) === 'archive') fail(`axis: already archived: ${file}`, 2);
  if (!dryRun) {
    for (const entry of chain) {
      if (entry.status !== 'DONE') fail(`axis: not DONE: ${entry.path} (${entry.status})`, 2);
    }
  }
  const destDir = path.join(workDir, 'archive');
  const collisions = chain
    .map((entry) => path.join(destDir, path.basename(entry.path)))
    .filter((dest) => fs.existsSync(dest));
  if (collisions.length) fail(`axis: archive destination exists: ${collisions.join(', ')}`, 2);
  if (dryRun) {
    for (const entry of chain) {
      const src = path.join(workDir, path.basename(entry.path));
      const dest = path.join(destDir, path.basename(entry.path));
      console.log(`axis: would archive ${src} -> ${dest}`);
    }
  } else {
    const moved = [];
    try {
      fs.mkdirSync(destDir, { recursive: true });
      for (const entry of chain) {
        const src = path.join(workDir, path.basename(entry.path));
        const dest = path.join(destDir, path.basename(entry.path));
        fs.renameSync(src, dest);
        moved.push([src, dest]);
        console.log(`axis: archived ${src} -> ${dest}`);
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
} else {
  fail(USAGE, 2);
}
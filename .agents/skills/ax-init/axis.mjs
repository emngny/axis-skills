#!/usr/bin/env node
import * as fs from 'node:fs';
import * as path from 'node:path';

const ALLOWED = new Set(['LOCKED', 'PLANNED', 'DONE', 'DRAFT', 'READY', 'IN_PROGRESS', 'READY_FOR_REVIEW']);
const TRANSITIONS = { LOCKED: ['PLANNED', 'DONE'], PLANNED: ['DONE'], DRAFT: ['READY'], READY: ['IN_PROGRESS', 'DRAFT'], IN_PROGRESS: ['READY_FOR_REVIEW', 'READY', 'DONE', 'DRAFT'], READY_FOR_REVIEW: ['IN_PROGRESS', 'DONE'], DONE: ['IN_PROGRESS'] };
const [cmd, ...args] = process.argv.slice(2);

function fail(message, code) {
  console.error(message);
  process.exit(code);
}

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
  if (!ALLOWED.has(status)) fail(`axis: invalid status: ${status}`, 2);
  if (!file || !fs.existsSync(file)) fail(`axis: file not found: ${file}`, 1);
  const text = fs.readFileSync(file, 'utf8');
  const current = text.match(/^\*\*Status:\*\* (\S+)/m);
  if (!current) fail(`axis: no Status line: ${file}`, 1);
  const legal = TRANSITIONS[current[1]];
  if (status !== current[1] && !(legal && legal.includes(status))) {
    fail(`axis: illegal transition ${current[1]} -> ${status} for ${file}; legal targets: ${legal ? legal.join(', ') : 'none'}`, 2);
  }
  let next = text.replace(/^\*\*Status:\*\* \S+/m, `**Status:** ${status}`);
  if (flags.includes('--marker-ready') && !next.includes('**Implementation started from:** READY')) {
    next = next.replace(/^(\*\*Status:\*\* \S+)$/m, '$1\n**Implementation started from:** READY');
  }
  fs.writeFileSync(file, next, 'utf8');
  console.log(`axis: ${file} -> ${status}`);
} else {
  fail('axis: usage: axis.mjs status <work_dir> | set-status <file> <STATUS> [--marker-ready]', 2);
}
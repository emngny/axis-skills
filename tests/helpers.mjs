import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXPECTED_SKILLS = ['ax-code', 'ax-grill', 'ax-init', 'ax-plan', 'ax-resolve', 'ax-review'];
export const SKILLS_DIR = path.join(ROOT, '.agents', 'skills');
// Forbidden terms are stored only as [length, SHA-256 of normalized term] pairs, so this
// public file names no employer, username, or local path.
// Copies strip U+00AD, U+034F, U+200B-U+200F, U+2060-U+2064, U+FE0F, U+FEFF and NFKC-normalize.
// A term is found when some normalized substring (tags stripped, entities decoded, then
// scanned as CR/LF-removed, whitespace-collapsed, and whitespace-removed lowercase copies
// with U+0307 dropped) matches a stored digest. Encoded tags are literal text (ADR 0010).
export function skillDirectories() {
  assert.ok(fs.existsSync(SKILLS_DIR), 'skills: missing skill directory');
  return fs.readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}
export function locateSection(skillName) {
  const lines = fs.readFileSync(path.join(SKILLS_DIR, skillName, 'SKILL.md'), 'utf8').split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === '## Locate AXIS');
  assert.ok(start >= 0, `${skillName}: Locate AXIS heading missing`);
  const next = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  return lines.slice(start, next < 0 ? lines.length : next);
}
export function skillFullText(name) {
  return fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8') + '\n' + fs.readFileSync(path.join(SKILLS_DIR, name, 'references', 'detail.md'), 'utf8');
}
export function sharedText() {
  return fs.readFileSync(path.join(SKILLS_DIR, 'ax-init', 'shared.md'), 'utf8');
}
export function sharedSection(heading) {
  const lines = sharedText().split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === `## ${heading}`);
  assert.ok(start >= 0, `shared.md: ${heading} heading missing`);
  const next = lines.findIndex((line, index) => index > start && line.trimStart().startsWith('## '));
  const section = lines.slice(start, next < 0 ? lines.length : next);
  while (section.length && section[section.length - 1] === '') section.pop();
  return section;
}
export function sharedLocateSection() {
  return sharedSection('Locate');
}
export function filesRecursively(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    return entry.isDirectory() ? filesRecursively(entryPath) : [entryPath];
  });
}
export function runGit(args) {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  assert.notEqual(result.status, null, 'git not found in PATH: cannot run git ' + args.join(' ') + ' (spawn error: ' + (result.error ? result.error.code : 'unknown') + ')');
  return result;
}
export function runAxis(args, files = {}) {
  return withAxisDir(files, (dir, axis) => {
    const result = axis(args);
    const after = Object.fromEntries(Object.keys(files).map((name) => [name, fs.readFileSync(path.join(dir, name), 'utf8')]));
    return { result, files: after };
  });
}
export const AXIS_BRIEF_TRANSITIONS = {
  LOCKED: ['PLANNED', 'READY_FOR_REVIEW', 'IN_PROGRESS'],
  IN_PROGRESS: ['LOCKED', 'READY_FOR_REVIEW'],
  READY_FOR_REVIEW: ['LOCKED', 'DONE', 'IN_PROGRESS'],
  PLANNED: ['LOCKED'],
};
export const AXIS_PLAN_TRANSITIONS = {
  DRAFT: ['READY'],
  READY: ['IN_PROGRESS', 'DRAFT'],
  IN_PROGRESS: ['READY', 'READY_FOR_REVIEW', 'DRAFT'],
  READY_FOR_REVIEW: ['IN_PROGRESS', 'DONE'],
};
export function statusFixture(status) {
  return `# Fixture\n\n**Status:** ${status}\n`;
}
export function quotedStatusFixture(bodyEol = '\n') {
  const preamble = '# Fixture\n\n**Status:** READY\n\n';
  const body = ['## Notes', '', '**Status:** DONE', ''].join(bodyEol);
  return { body, text: preamble + body };
}
export function withAxisDir(files, run, opts = {}) {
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
export function archiveBrief(planNames) {
  return '# Brief\n\n**Status:** DONE\n' + planNames.map((name) => `**Plan:** ${name}\n`).join('');
}
export function archivePlan(briefName) {
  return `# Plan\n\n**Status:** DONE\n**Brief:** ${briefName}\n`;
}

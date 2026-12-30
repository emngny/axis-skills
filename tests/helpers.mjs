import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXPECTED_SKILLS = ['ax-code', 'ax-fix', 'ax-grill', 'ax-init', 'ax-plan', 'ax-resolve', 'ax-review'];
export const SKILLS_DIR = path.join(ROOT, '.agents', 'skills');
const { run: runAxisInProcess } = await import(pathToFileURL(path.join(SKILLS_DIR, 'ax-init', 'axis.mjs')).href);
// Normalization doc home: tests/privacy-scan.test.mjs (top comment).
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
  const skill = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
  const detailPath = path.join(SKILLS_DIR, name, 'references', 'detail.md');
  return fs.existsSync(detailPath) ? skill + '\n' + fs.readFileSync(detailPath, 'utf8') : skill;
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
  const cleanup = () => fs.rmSync(root, { recursive: true, force: true });
  try {
    const scriptPath = path.join(root, 'axis.mjs');
    for (const [name, content] of Object.entries(files)) {
      const target = path.join(root, name);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content, 'utf8');
    }
    const cwd = opts.cwdSubdir ? path.join(root, opts.cwdSubdir) : root;
    fs.mkdirSync(cwd, { recursive: true });
    const result = run(cwd, (args) => {
      if (Object.prototype.hasOwnProperty.call(files, 'axis.mjs')) return spawnSync(process.execPath, [scriptPath, ...args], { cwd, encoding: 'utf8' });
      const prev = process.cwd();
      process.chdir(cwd);
      let restored = false;
      const restoreCwd = () => { if (!restored) { restored = true; process.chdir(prev); } };
      try {
        const r = runAxisInProcess(args);
        if (r && typeof r.then === 'function') {
          return r.then(
            (res) => { restoreCwd(); return { status: res.code, stdout: res.stdout, stderr: res.stderr }; },
            (err) => { restoreCwd(); throw err; },
          );
        }
        restoreCwd();
        return { status: r.code, stdout: r.stdout, stderr: r.stderr };
      } catch (err) {
        restoreCwd();
        throw err;
      }
    });
    if (result && typeof result.then === 'function') return result.finally(cleanup);
    cleanup();
    return result;
  } catch (err) {
    cleanup();
    throw err;
  }
}
export function archiveBrief(planNames) {
  return '# Brief\n\n**Status:** DONE\n' + planNames.map((name) => `**Plan:** ${name}\n`).join('');
}
export function archivePlan(briefName) {
  return `# Plan\n\n**Status:** DONE\n**Brief:** ${briefName}\n`;
}
// Structural-token helper: prose rules are guarded by key-token presence, not exact sentences.
export function assertTokens(text, tokens, message) {
  for (const token of tokens) assert.ok(text.includes(token), `${message}: token missing: ${token}`);
}

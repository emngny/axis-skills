import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';


export function findOversizedLines(content) {
  const lines = content.split(/\r?\n/);
  const oversized = [];
  let inFence = false;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (trimmed.startsWith('|')) continue;
    if (line.length > 300) oversized.push({ line: index + 1, length: line.length });
  }
  return oversized;
}

export function findOversizedParagraphs(content) {
  const lines = content.split(/\r?\n/);
  const oversized = [];
  let current = [];
  let startLine = 0;
  let inFence = false;
  const flush = () => {
    if (!current.length) return;
    const length = current.join('\n').length;
    if (length > 800) oversized.push({ startLine, length });
    current = [];
  };
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      flush();
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('|')) {
      flush();
      continue;
    }
    if (/^\s*(-|\d+[.)])\s/.test(line)) {
      flush();
      current = [line];
      startLine = index + 1;
      continue;
    }
    if (!current.length) startLine = index + 1;
    current.push(line);
  }
  flush();
  return oversized;
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function scanSkills(root) {
  const skillsDir = path.join(root, '.agents', 'skills');
  const violations = [];
  for (const name of fs.readdirSync(skillsDir).sort()) {
    const dir = path.join(skillsDir, name);
    if (!fs.statSync(dir).isDirectory()) continue;
    const file = path.join(dir, 'SKILL.md');
    if (!fs.existsSync(file)) continue;
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(root, file).split(path.sep).join('/');
    for (const { line, length } of findOversizedLines(content)) {
      violations.push({ file: rel, kind: 'line', line, length });
    }
    for (const { startLine, length } of findOversizedParagraphs(content)) {
      violations.push({ file: rel, kind: 'paragraph', line: startLine, length });
    }
  }
  return violations;
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? '')) {
  const violations = scanSkills(ROOT);
  for (const { file, kind, line, length } of violations) {
    console.log(kind === 'line' ? `${file}:${line} length ${length}` : `${file}:${line} paragraph length ${length}`);
  }
  if (violations.length) process.exitCode = 1;
}

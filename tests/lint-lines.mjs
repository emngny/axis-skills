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
    const referencesDir = path.join(dir, 'references');
    if (!fs.existsSync(referencesDir)) continue;
    for (const refName of fs.readdirSync(referencesDir).filter((entry) => entry.endsWith('.md')).sort()) {
      const refFile = path.join(referencesDir, refName);
      if (!fs.statSync(refFile).isFile()) continue;
      const refContent = fs.readFileSync(refFile, 'utf8');
      const refRel = path.relative(root, refFile).split(path.sep).join('/');
      for (const { line, length } of findOversizedLines(refContent)) {
        violations.push({ file: refRel, kind: 'line', line, length });
      }
    }
  }
  return violations;
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? '')) {
  const violations = scanSkills(ROOT);
  for (const { file, kind, line, length } of violations) {
    console.log(`${file}:${line} length ${length}`);
  }
  if (violations.length) process.exitCode = 1;
}

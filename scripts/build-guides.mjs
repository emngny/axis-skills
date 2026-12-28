#!/usr/bin/env node
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(SCRIPT_DIR);
const SRC_DIR = path.join(ROOT, 'guide-src');
const USAGE = 'axis: usage: build-guides.mjs [--out <dir>]';

const args = process.argv.slice(2);
let outDir = ROOT;
let seenOut = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out' && !seenOut && i + 1 < args.length && !args[i + 1].startsWith('--')) {
    seenOut = true;
    outDir = path.resolve(args[++i]);
  } else {
    console.error(USAGE);
    process.exit(2);
  }
}

function fail(message) {
  console.error(`axis: ${message}`);
  process.exit(1);
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  } catch (err) {
    fail(`cannot read ${file}: ${err.message}`);
  }
}

const templateFile = path.join(SRC_DIR, 'template.html');
const template = readText(templateFile);
const dictionaries = {};
for (const lang of ['en', 'tr']) {
  const dictFile = path.join(SRC_DIR, `strings.${lang}.json`);
  let parsed;
  try {
    parsed = JSON.parse(readText(dictFile));
  } catch (err) {
    fail(`invalid JSON in ${dictFile}: ${err.message}`);
  }
  dictionaries[lang] = parsed;
}
for (const lang of ['en', 'tr']) {
  for (const [key, value] of Object.entries(dictionaries[lang])) {
    if (typeof value !== 'string') fail(`${lang} strings value for key ${key} is not a string`);
  }
}
const langAttrCount = (template.match(/<html lang="[^"]*">/g) || []).length;
if (langAttrCount !== 1) fail(`template must contain exactly one html lang attribute, found ${langAttrCount}`);

const placeholders = [...new Set([...template.matchAll(/\{\{([A-Za-z0-9_]+)\}\}/g)].map((m) => m[1]))];
const placeholderSet = new Set(placeholders);
const enKeys = Object.keys(dictionaries.en);
const trKeys = Object.keys(dictionaries.tr);
for (const [name, keys] of [['en', enKeys], ['tr', trKeys]]) {
  const keySet = new Set(keys);
  for (const key of placeholders) {
    if (!keySet.has(key)) fail(`${name} strings missing key for placeholder ${key}`);
  }
  for (const key of keys) {
    if (!placeholderSet.has(key)) fail(`${name} strings has unused key ${key}`);
  }
}
const trSet = new Set(trKeys);
for (const key of enKeys) {
  if (!trSet.has(key)) fail(`en/tr key sets differ: ${key} missing in tr`);
}
const enSet = new Set(enKeys);
for (const key of trKeys) {
  if (!enSet.has(key)) fail(`en/tr key sets differ: ${key} missing in en`);
}

const outputs = [];
for (const lang of ['en', 'tr']) {
  let text = template.replace(/<html lang="[^"]*">/, `<html lang="${lang}">`);
  text = text.replace(/\{\{([A-Za-z0-9_]+)\}\}/g, (match, key) => dictionaries[lang][key]);
  if (!text.includes(`<html lang="${lang}">`)) fail(`rendered ${lang} guide missing lang attribute`);
  outputs.push({ file: `axis-howto.${lang}.html`, body: '\uFEFF' + text });
}

const temps = [];
try {
  fs.mkdirSync(outDir, { recursive: true });
  for (const { file, body } of outputs) {
    const tmp = path.join(outDir, `${file}.tmp-${process.pid}`);
    temps.push({ tmp, dest: path.join(outDir, file) });
    fs.writeFileSync(tmp, body, 'utf8');
  }
  for (const { dest } of temps) {
    if (fs.existsSync(dest) && fs.statSync(dest).isDirectory()) throw new Error(`guide destination is a directory: ${dest}`);
  }
  for (const { tmp, dest } of temps) fs.renameSync(tmp, dest);
} catch (err) {
  for (const { tmp } of temps) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* best-effort cleanup */ }
  }
  fail(`cannot write guides: ${err.message}`);
}
console.log('guides built: en, tr');

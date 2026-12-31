#!/usr/bin/env node
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'eval: usage: node scripts/eval.mjs [--validate] [--task <id>] [--out <file>] [--keep] [--timeout <sec>] [--mode axis|free]';
const TIERS = new Set(['trivial', 'S', 'M', 'L']);
const ID_RE = /^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/;
const ARTIFACT_RE = /^(01|02)-\d{4}-\d{2}-\d{2}-.+\.md$/;
const AXIS_CONTEXT_SEED = `# AXIS Context

## Stack & Versions
- Node.js eval fixture

## Directory Map
- .axis/, docs/adr/

## Test/Lint Commands
- Test: \`node verify.mjs\`

## Hard Constraints
- Do not edit verify.mjs.

Work Dir: .axis/work

## Preferences
- **axis-sync:** update
- **auto-continue:** on
- **learning-loop:** off
- **review-scope:** working-tree
- **commit:** never
- **push-default-branch:** blocked

## ADR Index
`;
const AXIS_AGENTS_SEED = `# Eval Agent Instructions

Unattended evaluation environment: never call the question tool or wait for user input. This overrides any skill rule that says to always ask the user or use the question tool.

- For every AXIS question, approval, or handoff, select the \`(Recommended)\` option automatically; if none is marked, select the first option.
- For \`ax-grill\` frontier questions, choose the most reasonable assumption from the task prompt and codebase, record it in Decisions, and lock the brief (use \`Lock brief as-is\` if needed).
- For handoff questions (including L plans), choose to continue in this chat.
- For \`ax-review\`, choose \`Finish review\`; never commit or push.
- Never edit verify.mjs.
`;
const AXIS_GLOSSARY_SEED = `# Glossary

- **ADR index:** One-line-per-ADR index in context.md used to select relevant ADRs. *Avoid: ADR list, ADR catalog*
- **Explicit selection:** User-named resolved path in this chat (handoff block's bare \`/ax-code\` + path line counts) or a selection-question pick. *Avoid: mentioned path, implied selection*
`;

const EVAL_OPENCODE_CONFIG = JSON.stringify({
  $schema: 'https://opencode.ai/config.json',
  permissions: [
    { action: '*', resource: '*', effect: 'allow' },
    { action: 'read', resource: '*', effect: 'allow' },
  ],
}, null, 2) + '\n';

function unsafePath(rel) {
  if (typeof rel !== 'string' || rel === '') return true;
  if (/[\0:*?"<>|]/.test(rel)) return true;
  if (rel.includes('\\')) return true;
  if (rel.startsWith('/') || path.isAbsolute(rel) || /^[A-Za-z]:/.test(rel)) return true;
  return rel.split('/').some((seg) => seg === '' || seg === '.' || seg === '..');
}

export function validateTask(task) {
  const label = task && typeof task.id === 'string' && task.id ? task.id : '<missing>';
  const fail = (reason) => { throw new Error(`task ${label}: ${reason}`); };
  if (!task || typeof task !== 'object' || Array.isArray(task)) fail('task must be an object');
  if (typeof task.id !== 'string' || !ID_RE.test(task.id)) fail(`invalid id: ${String(task.id)}`);
  if (!TIERS.has(task.tier)) fail(`invalid tier: ${String(task.tier)}`);
  if (typeof task.prompt !== 'string' || task.prompt.trim() === '') fail('prompt must be a non-empty string');
  if (typeof task.axisPrompt !== 'string' || task.axisPrompt.trim() === '') fail('axisPrompt must be a non-empty string');
  if (!task.files || typeof task.files !== 'object' || Array.isArray(task.files)) fail('files must be an object');
  for (const [rel, content] of Object.entries(task.files)) {
    if (unsafePath(rel)) fail(`unsafe file path: ${rel}`);
    if (typeof content !== 'string') fail(`file content must be a string: ${rel}`);
  }
  if (!task.verify || typeof task.verify !== 'object' || Array.isArray(task.verify)) fail('verify must be an object');
  if (task.verify.command !== 'node verify.mjs') fail("verify.command must be 'node verify.mjs'");
  if (task.setup !== undefined) {
    if (!task.setup || typeof task.setup !== 'object' || Array.isArray(task.setup)) fail('setup must be an object');
    if (task.setup.remove !== undefined) {
      if (!Array.isArray(task.setup.remove)) fail('setup.remove must be an array');
      for (const entry of task.setup.remove) {
        if (unsafePath(entry)) fail(`unsafe setup.remove path: ${String(entry)}`);
      }
    }
  }
  if (task.timeoutSec !== undefined && (typeof task.timeoutSec !== 'number' || !Number.isFinite(task.timeoutSec) || task.timeoutSec <= 0)) {
    fail('timeoutSec must be a positive number');
  }
  return task;
}

export function validateTasks(tasks) {
  const seen = new Set();
  for (const task of tasks) {
    validateTask(task);
    if (seen.has(task.id)) throw new Error(`task ${task.id}: duplicate id`);
    seen.add(task.id);
  }
  return tasks;
}

function readTaskFiles() {
  const dir = path.join(ROOT, 'evals', 'tasks');
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith('.json')).sort() : [];
  return names.map((name) => {
    const file = path.join(dir, name);
    let task;
    try {
      task = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      throw new Error(`task ${name}: invalid JSON: ${err.message}`);
    }
    if (!task || typeof task !== 'object' || Array.isArray(task)) throw new Error(`task ${name}: task must be an object`);
    if (typeof task.id !== 'string' || !ID_RE.test(task.id)) throw new Error(`task ${name}: invalid id: ${String(task.id)}`);
    return { name, task };
  });
}

export function loadTasks() {
  return validateTasks(readTaskFiles().map((entry) => entry.task));
}

function listFiles(root, { skipAxis = false, skipAgents = false } = {}) {
  const out = [];
  if (!fs.existsSync(root)) return out;
  const walk = (dir) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '.git') continue;
        if (entry.name === '.axis' && skipAxis) continue;
        if (entry.name === '.agents' && skipAgents) continue;
        walk(full);
      } else if (entry.isFile()) {
        out.push(full);
      }
    }
  };
  walk(root);
  return out;
}

function wordCount(text) {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function computeRework(axisWork) {
  let rework = 0;
  for (const file of listFiles(axisWork).filter((f) => f.endsWith('.md'))) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/\*\*Fix attempts:\*\*\s*(\d+)\/3/g)) rework += Number(match[1]);
    for (const match of text.matchAll(/^- Fix attempts:\s*(\d+)\/3/gm)) rework += Number(match[1]);
    rework += (text.match(/^- Review round:/gm) || []).length;
  }
  return rework;
}

function computeEstTokens(prompt, axisWork, workdir, snapshot) {
  let words = wordCount(prompt);
  for (const file of listFiles(axisWork).filter((f) => f.endsWith('.md'))) words += wordCount(fs.readFileSync(file, 'utf8'));
  for (const file of listFiles(workdir, { skipAxis: true, skipAgents: true })) {
    const rel = path.relative(workdir, file).split(path.sep).join('/');
    const content = fs.readFileSync(file, 'utf8');
    if (!(rel in snapshot) || snapshot[rel] !== content) words += wordCount(content);
  }
  return Math.round(words * 1.3);
}

function hasAxisArtifact(axisWork) {
  return listFiles(axisWork).some((file) => ARTIFACT_RE.test(path.basename(file)));
}

function hasUnfinishedArtifact(axisWork) {
  for (const file of listFiles(axisWork)) {
    if (!ARTIFACT_RE.test(path.basename(file))) continue;
    const text = fs.readFileSync(file, 'utf8');
    const heading = text.search(/^## /m);
    const preamble = heading >= 0 ? text.slice(0, heading) : text;
    const match = preamble.match(/^\*\*Status:\*\*[ \t]+(\S+)/m);
    const status = match ? match[1].replace(/`/g, '') : '';
    if (status !== 'DONE') return true;
  }
  return false;
}

function setupAxisWorkdir(workdir) {
  const skillsDir = path.join(ROOT, '.agents', 'skills');
  fs.cpSync(skillsDir, path.join(workdir, '.agents', 'skills'), { recursive: true, force: true });
  const writeSeed = (rel, content) => {
    const target = path.join(workdir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, 'utf8');
  };
  const copySeed = (src, rel) => {
    const target = path.join(workdir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(src, target);
  };
  writeSeed('AGENTS.md', AXIS_AGENTS_SEED);
  writeSeed('.axis/context.md', AXIS_CONTEXT_SEED);
  writeSeed('.axis/GLOSSARY.md', AXIS_GLOSSARY_SEED);
  copySeed(path.join(skillsDir, 'ax-init', 'axis.mjs'), '.axis/axis.mjs');
  copySeed(path.join(ROOT, 'docs', 'adr', 'README.md'), 'docs/adr/README.md');
  fs.mkdirSync(path.join(workdir, '.axis', 'work'), { recursive: true });
}

function killTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { encoding: 'utf8' });
    } else {
      process.kill(-pid, 'SIGKILL');
    }
  } catch {
    // best effort; close event or failsafe resolves the run
  }
}

function runCommand(cmd, { cwd, env, timeoutMs }) {
  return new Promise((resolve) => {
    let settled = false;
    let timedOut = false;
    let error = null;
    let timer = null;
    let failsafe = null;
    const finish = (code) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (failsafe) clearTimeout(failsafe);
      resolve({ code: code ?? null, timedOut, error });
    };
    let child;
    try {
      child = Array.isArray(cmd)
        ? spawn(cmd[0], cmd.slice(1), { shell: false, cwd, env, stdio: 'ignore', detached: process.platform !== 'win32' })
        : spawn(cmd, { shell: true, cwd, env, stdio: 'ignore', detached: process.platform !== 'win32' });
    } catch (err) {
      error = err.message;
      finish(null);
      return;
    }
    timer = setTimeout(() => {
      timedOut = true;
      killTree(child.pid);
      failsafe = setTimeout(() => finish(null), 2000);
      failsafe.unref?.();
    }, timeoutMs);
    child.once('error', (err) => {
      error = err.message;
      finish(null);
    });
    child.once('close', (code) => finish(timedOut ? null : code));
  });
}

function cleanup(tempRoot) {
  try {
    fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  } catch {
    console.error(`eval: cleanup failed: ${tempRoot}`);
  }
}

const TOKEN_DEFAULTS = { tokenSource: 'estimate', usageTokens: null, skillLoadTokens: 0 };

export async function runTask(task, opts = {}) {
  const mode = opts.mode ?? 'axis';
  if (mode !== 'axis' && mode !== 'free') throw new Error(`invalid mode: ${mode}`);
  const env = opts.env || process.env;
  const keep = Boolean(opts.keep);
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-eval-'));
  const workdir = path.join(tempRoot, 'workdir');
  const promptPath = path.join(tempRoot, 'prompt.txt');
  const prompt = mode === 'axis' ? task.axisPrompt : task.prompt;
  const axisUsedFallback = task.tier === 'trivial' ? null : false;
  let metrics;
  let skillLoadTokens = 0;
  try {
    try {
      fs.mkdirSync(workdir, { recursive: true });
      fs.writeFileSync(promptPath, prompt, 'utf8');
      for (const [rel, content] of Object.entries(task.files)) {
        const target = path.join(workdir, rel);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content, 'utf8');
      }
      if (mode === 'axis') setupAxisWorkdir(workdir);
      for (const entry of task.setup?.remove ?? []) {
        const resolved = path.resolve(workdir, entry);
        if (!resolved.startsWith(path.resolve(workdir) + path.sep)) continue;
        fs.rmSync(resolved, { force: true, recursive: true });
      }
      fs.writeFileSync(path.join(workdir, 'opencode.json'), EVAL_OPENCODE_CONFIG, 'utf8');
      const gitCmd = env.AXIS_EVAL_GIT || 'git';
      let gitError = null;
      for (const args of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=AXIS Eval', '-c', 'user.email=eval@local', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'baseline']]) {
        const result = spawnSync(gitCmd, args, { cwd: workdir, encoding: 'utf8', timeout: 30000 });
        if (result.error || result.status !== 0) {
          const detail = `${result.stderr || ''}${result.error ? result.error.message : ''}`.trim();
          gitError = `git baseline failed: ${detail}`;
          break;
        }
      }
      if (gitError) {
        metrics = { id: task.id, tier: task.tier, mode, exit: null, success: false, axisUsed: axisUsedFallback, rework: 0, estTokens: 0, ...TOKEN_DEFAULTS, stuck: true, durationMs: 0, verifyExit: null, error: gitError };
      } else {
        const snapshot = {};
        for (const file of listFiles(workdir)) {
          const rel = path.relative(workdir, file).split(path.sep).join('/');
          snapshot[rel] = fs.readFileSync(file, 'utf8');
        }
        if (mode !== 'free') {
          let skillWords = 0;
          for (const [rel, content] of Object.entries(snapshot)) {
            if (rel.startsWith('.agents/skills/')) skillWords += wordCount(content);
          }
          skillLoadTokens = Math.round(skillWords * 1.3);
        }
        const spawnedEnv = { ...env, AXIS_EVAL_PROMPT: prompt, AXIS_EVAL_PROMPT_FILE: promptPath, AXIS_EVAL_TASK_ID: task.id, AXIS_EVAL_MODE: mode };
        const timeoutMs = (task.timeoutSec ?? opts.timeoutSec ?? 600) * 1000;
        fs.rmSync(path.join(workdir, 'eval-usage.json'), { force: true });
        const start = Date.now();
        const agentResult = await runCommand(env.AXIS_EVAL_CMD, { cwd: workdir, env: spawnedEnv, timeoutMs });
        const durationMs = Date.now() - start;
        const { code: exit, timedOut, error: agentError } = agentResult;
        let usageTokens = null;
        let tokenSource = 'estimate';
        try {
          const usagePath = path.join(workdir, 'eval-usage.json');
          const stat = fs.statSync(usagePath);
          if (stat.mtimeMs >= start && stat.size <= 1000000) {
            const usage = JSON.parse(fs.readFileSync(usagePath, 'utf8'));
            if (usage && Number.isInteger(usage.inputTokens) && usage.inputTokens >= 0 && Number.isInteger(usage.outputTokens) && usage.outputTokens >= 0) {
              usageTokens = usage.inputTokens + usage.outputTokens;
              tokenSource = 'host';
            }
          }
        } catch {
          // missing/stale/oversized/invalid usage file -> estimate fallback
        }
        for (const [rel, content] of Object.entries(task.files)) {
          if (path.basename(rel) !== 'verify.mjs') continue;
          const target = path.join(workdir, rel);
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, content, 'utf8');
        }
        const verifyEnvKeys = ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'AXIS_EVAL_TASK_ID', 'AXIS_EVAL_MODE'];
        const verifyEnv = Object.fromEntries(verifyEnvKeys.filter((key) => spawnedEnv[key] !== undefined).map((key) => [key, spawnedEnv[key]]));
        const verifyResult = await runCommand([process.execPath, 'verify.mjs'], { cwd: workdir, env: verifyEnv, timeoutMs: 60000 });
        const verifyExit = verifyResult.code;
        const axisWork = path.join(workdir, '.axis', 'work');
        const rework = computeRework(axisWork);
        const estTokens = computeEstTokens(prompt, axisWork, workdir, snapshot);
        const axisUsed = task.tier === 'trivial' ? null : hasAxisArtifact(axisWork);
        const success = !timedOut && !agentError && exit === 0 && verifyExit === 0 && !verifyResult.error && !verifyResult.timedOut && (mode === 'free' || task.tier === 'trivial' || axisUsed === true);
        const stuck = timedOut || Boolean(agentError) || exit !== 0 || hasUnfinishedArtifact(axisWork);
        metrics = { id: task.id, tier: task.tier, mode, exit, success, axisUsed, rework, estTokens, tokenSource, usageTokens, skillLoadTokens, stuck, durationMs, verifyExit };
        if (agentError) metrics.error = agentError;
      }
    } catch (err) {
      metrics = { id: task.id, tier: task.tier, mode, exit: null, success: false, axisUsed: axisUsedFallback, rework: 0, estTokens: 0, ...TOKEN_DEFAULTS, skillLoadTokens, stuck: true, durationMs: 0, verifyExit: null, error: err.message };
    }
  } finally {
    if (!keep) cleanup(tempRoot);
  }
  Object.defineProperty(metrics, 'tempRoot', { value: keep ? tempRoot : null, enumerable: false });
  return metrics;
}

function summarize(tasks) {
  const total = tasks.length;
  const success = tasks.filter((task) => task.success).length;
  const stuck = tasks.filter((task) => task.stuck).length;
  const avgDurationMs = total ? Math.round(tasks.reduce((sum, task) => sum + task.durationMs, 0) / total) : 0;
  const totalEstTokens = tasks.reduce((sum, task) => sum + task.estTokens, 0);
  const totalUsageTokens = tasks.reduce((sum, task) => sum + (task.usageTokens ?? 0), 0);
  const totalSkillLoadTokens = tasks.reduce((sum, task) => sum + (task.skillLoadTokens ?? 0), 0);
  return { total, success, stuck, avgDurationMs, totalEstTokens, totalUsageTokens, totalSkillLoadTokens };
}

function printTable(tasks, summary) {
  console.log('mode task tier exit success axisUsed rework tokens stuck ms');
  for (const task of tasks) {
    const exit = task.exit === null ? 'null' : task.exit;
    const axisUsed = task.axisUsed === null ? 'null' : task.axisUsed;
    const tokens = task.usageTokens != null ? task.usageTokens : `${task.estTokens}~`;
    console.log([task.mode, task.id, task.tier, exit, task.success, axisUsed, task.rework, tokens, task.stuck, task.durationMs].join(' '));
  }
  const tokenLabel = tasks.every((t) => t.tokenSource === 'host') && tasks.length ? 'host' : tasks.every((t) => t.usageTokens == null) ? 'estimate' : 'mixed';
  const tokensPart = tokenLabel === 'host' ? `tokens=${summary.totalUsageTokens} tokens: host`
    : tokenLabel === 'estimate' ? `tokens=${summary.totalEstTokens} tokens: estimate`
    : `tokens: mixed host=${summary.totalUsageTokens} est=${summary.totalEstTokens}`;
  console.log(`summary: total=${summary.total} success=${summary.success} stuck=${summary.stuck} avgMs=${summary.avgDurationMs} ${tokensPart}`);
}

export async function runCli(argv = process.argv.slice(2), opts = {}) {
  const env = opts.env || process.env;
  const cwd = opts.cwd || process.cwd();
  let validate = false;
  let taskId;
  let outFile;
  let keep = false;
  let cliTimeout;
  let mode = 'axis';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--validate') {
      validate = true;
    } else if (arg === '--keep') {
      keep = true;
    } else if (arg === '--mode') {
      const value = argv[i + 1];
      if (value !== 'axis' && value !== 'free') {
        console.error(USAGE);
        return 2;
      }
      i++;
      mode = value;
    } else if (arg === '--task' || arg === '--out' || arg === '--timeout') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) {
        console.error(USAGE);
        return 2;
      }
      i++;
      if (arg === '--task') {
        taskId = value;
      } else if (arg === '--out') {
        outFile = value;
      } else {
        const seconds = Number(value);
        if (!Number.isFinite(seconds) || seconds <= 0) {
          console.error(USAGE);
          return 2;
        }
        cliTimeout = seconds;
      }
    } else {
      console.error(USAGE);
      return 2;
    }
  }
  let tasks;
  try {
    const entries = readTaskFiles();
    if (taskId !== undefined) {
      const found = entries.filter((entry) => entry.task.id === taskId).map((entry) => entry.task);
      if (!found.length) {
        console.error(`eval: task not found: ${taskId}`);
        return 1;
      }
      tasks = validateTasks(found);
    } else {
      tasks = validateTasks(entries.map((entry) => entry.task));
    }
  } catch (err) {
    console.error(`eval: ${err.message}`);
    return 1;
  }
  if (validate) {
    console.log(`eval: validated ${tasks.length} tasks`);
    return 0;
  }
  if (!env.AXIS_EVAL_CMD || !String(env.AXIS_EVAL_CMD).trim()) {
    console.error('eval: AXIS_EVAL_CMD is not set');
    return 1;
  }
  const results = [];
  for (const task of tasks) {
    const metrics = await runTask(task, { timeoutSec: cliTimeout, keep, env, mode });
    if (keep && metrics.tempRoot) console.log(`kept: ${metrics.tempRoot}`);
    results.push(metrics);
  }
  const summary = summarize(results);
  printTable(results, summary);
  if (outFile !== undefined) {
    const target = path.resolve(cwd, outFile);
    try {
      fs.writeFileSync(target, JSON.stringify({ tasks: results, summary }, null, 2) + '\n', 'utf8');
    } catch (err) {
      console.error(`eval: cannot write ${target}: ${err.message}`);
      return 1;
    }
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const code = await runCli();
  process.exitCode = code;
}

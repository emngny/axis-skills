import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ROOT } from './helpers.mjs';

const evalScript = path.join(ROOT, 'scripts', 'eval.mjs');
const { loadTasks, validateTask, validateTasks, runTask } = await import(pathToFileURL(evalScript).href);

const AGENT_SOURCE = [
  "import * as fs from 'node:fs';",
  "const mode = process.env.FAKE_MODE || 'success';",
  "const id = process.env.AXIS_EVAL_TASK_ID;",
  "if (mode === 'env') {",
  "  fs.writeFileSync('env-check.txt', 'prompt=' + process.env.AXIS_EVAL_PROMPT + '\\nfile=' + process.env.AXIS_EVAL_PROMPT_FILE + '\\nid=' + id + '\\n');",
  '  process.exit(0);',
  '}',
  "if (mode === 'noop') process.exit(0);",
  "if (mode === 'hang') { setTimeout(() => {}, 10000); } else {",
  "  if (id === 'trivial-1') fs.writeFileSync('app.mjs', \"export const greet = (name) => 'Hi ' + name;\\n\");",
  "  if (mode === 'rework' || mode === 'stuck') {",
  "    fs.mkdirSync('.axis/work', { recursive: true });",
  "    fs.writeFileSync('.axis/work/01-2026-01-01-eval-brief.md', '# Brief\\n**Status:** DONE\\n');",
  "    fs.writeFileSync('.axis/work/02-2026-01-01-eval-plan.md', '# Plan\\n**Status:** ' + (mode === 'stuck' ? 'IN_PROGRESS' : 'DONE') + '\\n**Fix attempts:** 2/3\\n- Fix attempts: 1/3\\n- Review round: 1 (subagent)\\n');",
  '  }',
  '}',
].join('\n');

async function withAgent(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-agent-'));
  try {
    const script = path.join(dir, 'agent.mjs');
    fs.writeFileSync(script, AGENT_SOURCE, 'utf8');
    const cmd = `"${process.execPath}" "${script}"`;
    return await run(cmd);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function withPrivateTemp(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-priv-'));
  const env = { TEMP: dir, TMP: dir, TMPDIR: dir };
  try {
    return await run(dir, env);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function leftoverEvalDirs(dir) {
  return fs.readdirSync(dir).filter((name) => name.startsWith('axis-eval-')).sort();
}

function runEval(args, env = {}) {
  return spawnSync(process.execPath, [evalScript, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, AXIS_EVAL_CMD: '', ...env },
  });
}

function validTask(overrides = {}) {
  return {
    id: 'valid-1',
    tier: 'S',
    prompt: 'Do the thing.',
    files: { 'a.mjs': 'export const a = 1;\n', 'verify.mjs': 'node check\n' },
    verify: { command: 'node verify.mjs' },
    ...overrides,
  };
}

test('loadTasks returns 8 unique tasks with balanced tiers', () => {
  const tasks = loadTasks();
  assert.equal(tasks.length, 8);
  assert.equal(new Set(tasks.map((t) => t.id)).size, 8);
  const count = (tier) => tasks.filter((t) => t.tier === tier).length;
  assert.equal(count('trivial'), 2);
  assert.equal(count('S'), 2);
  assert.equal(count('M'), 2);
  assert.equal(count('L'), 2);
  assert.doesNotThrow(() => validateTasks(tasks));
});

test('validateTask rejects invalid schema fields', () => {
  const cases = [
    [validTask({ prompt: '' }), 'prompt'],
    [validTask({ tier: 'XL' }), 'tier'],
    [validTask({ id: 'bad id' }), 'id'],
    [validTask({ files: { '../x': 'x' } }), 'unsafe file path'],
    [validTask({ files: { '/abs': 'x' } }), 'unsafe file path'],
    [validTask({ files: { 'a\\b': 'x' } }), 'unsafe file path'],
    [validTask({ files: { 'a<b': 'x' } }), 'unsafe file path'],
    [validTask({ files: { 'a.mjs': 1 } }), 'file content'],
    [validTask({ verify: { command: '' } }), 'verify.command'],
    [validTask({ timeoutSec: 0 }), 'timeoutSec'],
    [validTask({ timeoutSec: '5' }), 'timeoutSec'],
  ];
  for (const [task, token] of cases) {
    assert.throws(() => validateTask(task), (err) => {
      assert.ok(err.message.startsWith(`task ${task.id && task.id.trim() ? task.id : '<missing>'}: `), err.message);
      assert.ok(err.message.includes(token), `${token}: ${err.message}`);
      return true;
    });
  }
  assert.throws(() => validateTasks([validTask(), validTask()]), (err) => {
    assert.ok(err.message.startsWith('task valid-1: '), err.message);
    assert.ok(err.message.includes('duplicate id'), err.message);
    return true;
  });
});

test('--validate prints 8 tasks without AXIS_EVAL_CMD', () => {
  const result = runEval(['--validate']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), 'eval: validated 8 tasks');
  const filtered = runEval(['--validate', '--task', 'S-1']);
  assert.equal(filtered.status, 0, filtered.stderr);
  assert.equal(filtered.stdout.trim(), 'eval: validated 1 tasks');
});

test('runner success writes correct output JSON', async () => {
  await withPrivateTemp(async (privateTemp, tempEnv) => {
    await withAgent(async (cmd) => {
      const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-out-'));
      try {
        const outFile = path.join(outDir, 'out.json');
        const result = runEval(['--task', 'trivial-1', '--out', outFile], { ...tempEnv, AXIS_EVAL_CMD: cmd });
        assert.equal(result.status, 0, result.stderr);
        const parsed = JSON.parse(fs.readFileSync(outFile, 'utf8'));
        assert.equal(parsed.tasks.length, 1);
        const task = parsed.tasks[0];
        assert.equal(parsed.summary.total, 1);
        assert.equal(parsed.summary.success, 1);
        assert.equal(parsed.summary.stuck, 0);
        assert.ok(parsed.summary.avgDurationMs >= 0);
        assert.equal(parsed.summary.totalEstTokens, task.estTokens);
        assert.equal(task.id, 'trivial-1');
        assert.equal(task.exit, 0);
        assert.equal(task.success, true);
        assert.equal(task.stuck, false);
        assert.equal(task.verifyExit, 0);
        assert.ok(task.estTokens > 0);
        assert.ok(result.stdout.includes('task tier exit success rework tokens stuck ms'));
        assert.ok(result.stdout.includes('summary: total=1 success=1 stuck=0'));
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
      assert.deepEqual(leftoverEvalDirs(privateTemp), []);
    });
  });
});

test('verify failure marks success false without stuck', async () => {
  await withPrivateTemp(async (privateTemp, tempEnv) => {
    await withAgent(async (cmd) => {
      const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-out-'));
      try {
        const outFile = path.join(outDir, 'out.json');
        const result = runEval(['--task', 'trivial-1', '--out', outFile], { ...tempEnv, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'noop' });
        assert.equal(result.status, 0, result.stderr);
        const task = JSON.parse(fs.readFileSync(outFile, 'utf8')).tasks[0];
        assert.equal(task.success, false);
        assert.equal(task.exit, 0);
        assert.equal(task.stuck, false);
        assert.notEqual(task.verifyExit, 0);
        assert.ok(result.stdout.includes('summary: total=1 success=0 stuck=0'), result.stdout);
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
      assert.deepEqual(leftoverEvalDirs(privateTemp), []);
    });
  });
});

test('rework, tokens, and stuck metrics parse .axis/work artifacts', async () => {
  await withPrivateTemp(async (privateTemp, tempEnv) => {
    await withAgent(async (cmd) => {
      const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-out-'));
      try {
        const prompt = loadTasks().find((t) => t.id === 'trivial-1').prompt;
        const promptWords = prompt.trim().split(/\s+/).length;

        const reworkOut = path.join(outDir, 'rework.json');
        const rework = runEval(['--task', 'trivial-1', '--out', reworkOut], { ...tempEnv, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'rework' });
        assert.equal(rework.status, 0, rework.stderr);
        const reworkTask = JSON.parse(fs.readFileSync(reworkOut, 'utf8')).tasks[0];
        assert.equal(reworkTask.success, true);
        assert.equal(reworkTask.stuck, false);
        assert.equal(reworkTask.rework, 4);
        assert.ok(reworkTask.estTokens > 0);
        assert.ok(reworkTask.estTokens >= Math.round(promptWords * 1.3), `${reworkTask.estTokens} < ${Math.round(promptWords * 1.3)}`);

        const stuckOut = path.join(outDir, 'stuck.json');
        const stuck = runEval(['--task', 'trivial-1', '--out', stuckOut], { ...tempEnv, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'stuck' });
        assert.equal(stuck.status, 0, stuck.stderr);
        const stuckTask = JSON.parse(fs.readFileSync(stuckOut, 'utf8')).tasks[0];
        assert.equal(stuckTask.success, true);
        assert.equal(stuckTask.stuck, true);
        assert.equal(stuckTask.rework, 4);
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
      assert.deepEqual(leftoverEvalDirs(privateTemp), []);
    });
  });
});

test('timeout kills agent, marks stuck, and task timeout wins', async () => {
  await withPrivateTemp(async (privateTemp, tempEnv) => {
    await withAgent(async (cmd) => {
      const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-out-'));
      try {
        const outFile = path.join(outDir, 'out.json');
        const started = Date.now();
        const result = runEval(['--task', 'trivial-1', '--timeout', '1', '--out', outFile], { ...tempEnv, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'hang' });
        const elapsed = Date.now() - started;
        assert.equal(result.status, 0, result.stderr);
        assert.ok(elapsed >= 900 && elapsed < 4000, `elapsed ${elapsed}`);
        const parsed = JSON.parse(fs.readFileSync(outFile, 'utf8'));
        const task = parsed.tasks[0];
        assert.equal(task.success, false);
        assert.equal(task.stuck, true);
        assert.equal(task.exit, null);
        assert.equal(task.error, undefined);
        assert.ok(task.durationMs < 4000, `durationMs ${task.durationMs}`);
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
      assert.deepEqual(leftoverEvalDirs(privateTemp), [], 'temp dir not cleaned after timeout');

      const synthetic = {
        id: 'timeout-priority',
        tier: 'trivial',
        prompt: 'Hang.',
        files: { 'verify.mjs': '' },
        verify: { command: 'node verify.mjs' },
        timeoutSec: 1,
      };
      const metrics = await runTask(synthetic, { timeoutSec: 5, env: { ...process.env, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'hang' } });
      assert.equal(metrics.success, false);
      assert.equal(metrics.stuck, true);
      assert.equal(metrics.exit, null);
      assert.equal(metrics.error, undefined);
      assert.ok(metrics.durationMs < 4000, `task timeoutSec must win over opts: ${metrics.durationMs}`);
    });
  });
});

test('CLI flags and error paths', async () => {
  await withPrivateTemp(async (privateTemp, tempEnv) => {
    await withAgent(async (cmd) => {
      const noCmd = runEval(['--task', 'trivial-1'], { ...tempEnv });
      assert.equal(noCmd.status, 1);
      assert.ok(noCmd.stderr.includes('eval: AXIS_EVAL_CMD is not set'), noCmd.stderr);

      const unknown = runEval(['--task', 'nope'], { ...tempEnv, AXIS_EVAL_CMD: cmd });
      assert.equal(unknown.status, 1);
      assert.ok(unknown.stderr.includes('eval: task not found: nope'), unknown.stderr);

      for (const args of [['--bogus'], ['--timeout', 'abc'], ['--timeout', '0'], ['--task'], ['extra']]) {
        const bad = runEval(args, { ...tempEnv, AXIS_EVAL_CMD: cmd });
        assert.equal(bad.status, 2, args.join(' '));
        assert.ok(bad.stderr.includes('eval: usage: node scripts/eval.mjs'), bad.stderr);
      }

      const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-out-'));
      try {
        const writeFail = runEval(['--task', 'trivial-1', '--out', outDir], { ...tempEnv, AXIS_EVAL_CMD: cmd });
        assert.equal(writeFail.status, 1);
        assert.ok(writeFail.stderr.includes('eval: cannot write'), writeFail.stderr);
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
      assert.deepEqual(leftoverEvalDirs(privateTemp), []);
    });
  });
});

test('agent receives prompt env contract and --keep retains workdir', async () => {
  await withPrivateTemp(async (privateTemp, tempEnv) => {
    await withAgent(async (cmd) => {
      const result = runEval(['--task', 'trivial-1', '--keep'], { ...tempEnv, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'env' });
      assert.equal(result.status, 0, result.stderr);
      const line = result.stdout.split(/\r?\n/).find((l) => l.startsWith('kept: '));
      assert.ok(line, result.stdout);
      const tempRoot = line.slice('kept: '.length).trim();
      try {
        const content = fs.readFileSync(path.join(tempRoot, 'workdir', 'env-check.txt'), 'utf8');
        const values = Object.fromEntries(content.trim().split(/\r?\n/).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
        assert.ok(values.prompt.includes('greet'), values.prompt);
        assert.equal(values.file, path.join(tempRoot, 'prompt.txt'));
        assert.equal(values.id, 'trivial-1');
        assert.deepEqual(leftoverEvalDirs(privateTemp), [path.basename(tempRoot)]);
      } finally {
        fs.rmSync(tempRoot, { recursive: true, force: true });
      }
      assert.deepEqual(leftoverEvalDirs(privateTemp), []);
    });
  });
});

test('default run cleans temp dir and git failure continues', async () => {
  await withPrivateTemp(async (privateTemp, tempEnv) => {
    await withAgent(async (cmd) => {
      const ok = runEval(['--task', 'trivial-1'], { ...tempEnv, AXIS_EVAL_CMD: cmd });
      assert.equal(ok.status, 0, ok.stderr);
      assert.ok(!ok.stdout.includes('kept:'));
      assert.deepEqual(leftoverEvalDirs(privateTemp), []);

      const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-out-'));
      try {
        const outFile = path.join(outDir, 'out.json');
        const failed = runEval(['--task', 'trivial-1', '--out', outFile], { ...tempEnv, AXIS_EVAL_CMD: cmd, AXIS_EVAL_GIT: 'missing-git-bin' });
        assert.equal(failed.status, 0, failed.stderr);
        const task = JSON.parse(fs.readFileSync(outFile, 'utf8')).tasks[0];
        assert.ok(task.error.includes('git baseline failed'), task.error);
        assert.equal(task.stuck, true);
        assert.equal(task.success, false);
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
      assert.deepEqual(leftoverEvalDirs(privateTemp), []);
    });
  });
});

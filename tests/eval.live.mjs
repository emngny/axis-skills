// Live eval harness tests — excluded from the default suite (not *.test.mjs). Run manually: node --test tests/eval.live.mjs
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
  "import * as path from 'node:path';",
  "const mode = process.env.FAKE_MODE || 'success';",
  "const id = process.env.AXIS_EVAL_TASK_ID;",
  "const fixApp = () => fs.writeFileSync('app.mjs', \"export const greet = (name) => 'Hi ' + name;\\n\");",
  'const fixCalc = () => fs.writeFileSync(\'calc.mjs\', "export function add(a, b) { return a + b; }\\nexport function applyDiscount(price, pct) { return price * (1 - pct / 100); }\\n");',
  'const writeArtifacts = (dir, status) => {',
  "  const base = path.join('.axis', 'work', ...(dir ? [dir] : []));",
  '  fs.mkdirSync(base, { recursive: true });',
  "  fs.writeFileSync(path.join(base, '01-2026-01-01-eval-brief.md'), '# Brief\\n**Status:** DONE\\n');",
  "  fs.writeFileSync(path.join(base, '02-2026-01-01-eval-plan.md'), '# Plan\\n**Status:** ' + status + '\\n**Fix attempts:** 2/3\\n- Fix attempts: 1/3\\n- Review round: 1 (subagent)\\n');",
  '};',
  "if (mode === 'env') {",
  "  fs.writeFileSync('env-check.txt', 'prompt=' + process.env.AXIS_EVAL_PROMPT + '\\nfile=' + process.env.AXIS_EVAL_PROMPT_FILE + '\\nid=' + id + '\\nmode=' + process.env.AXIS_EVAL_MODE + '\\n');",
  '  process.exit(0);',
  '}',
  "if (mode === 'noop') process.exit(0);",
  "if (mode === 'hang') { setTimeout(() => {}, 10000); } else {",
  "  if (mode === 'token') {",
  '    fixApp();',
  "    fs.appendFileSync('.agents/skills/ax-fix/SKILL.md', ' word'.repeat(5000));",
  "    fs.mkdirSync('.agents', { recursive: true });",
  "    fs.writeFileSync('.agents/big.txt', 'word '.repeat(5000));",
  "  } else if (mode === 'tamper') {",
  "    fs.writeFileSync('verify.mjs', 'process.exit(0);\\n');",
  "  } else if (mode === 'fix') {",
  '    fixApp();',
  "  } else if (mode === 'artifact') {",
  "    writeArtifacts('', 'DONE');",
  "  } else if (mode === 'artifact-fix') {",
  '    fixApp();',
  "    writeArtifacts('', 'DONE');",
  "  } else if (mode === 'archive') {",
  '    fixApp();',
  "    writeArtifacts('archive', 'DONE');",
  "  } else if (mode === 'usage') {",
  '    fixApp();',
  "    fs.writeFileSync('eval-usage.json', JSON.stringify({ inputTokens: 120, outputTokens: 30 }));",
  "  } else if (mode === 'usage-neg') {",
  '    fixApp();',
  "    fs.writeFileSync('eval-usage.json', JSON.stringify({ inputTokens: -5, outputTokens: 30 }));",
  "  } else if (mode === 'usage-float') {",
  '    fixApp();',
  "    fs.writeFileSync('eval-usage.json', JSON.stringify({ inputTokens: 120.5, outputTokens: 30 }));",
  "  } else if (mode === 'usage-bad') {",
  '    fixApp();',
  "    fs.writeFileSync('eval-usage.json', '{bad');",
  "  } else if (mode === 'usage-big') {",
  '    fixApp();',
  "    fs.writeFileSync('eval-usage.json', JSON.stringify({ inputTokens: 120, outputTokens: 30 }).padEnd(1000001, ' '));",
  "  } else if (mode === 'fix-any') {",
  '    fixCalc();',
  "    writeArtifacts('', 'DONE');",
  "  } else if (mode === 'archive-unfinished') {",
  '    fixApp();',
  "    writeArtifacts('archive', 'IN_PROGRESS');",
  '  } else {',
  "    if (id === 'trivial-1') fixApp();",
  "    if (mode === 'rework' || mode === 'stuck') writeArtifacts('', mode === 'stuck' ? 'IN_PROGRESS' : 'DONE');",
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

function keepRoot(stdout) {
  const line = stdout.split(/\r?\n/).find((l) => l.startsWith('kept: '));
  assert.ok(line, stdout);
  return line.slice('kept: '.length).trim();
}

function readEnvCheck(workdir) {
  const content = fs.readFileSync(path.join(workdir, 'env-check.txt'), 'utf8');
  return Object.fromEntries(content.trim().split(/\r?\n/).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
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
    axisPrompt: 'Do the thing with the AXIS workflow.',
    files: { 'a.mjs': 'export const a = 1;\n', 'verify.mjs': 'node check\n' },
    verify: { command: 'node verify.mjs' },
    ...overrides,
  };
}

test('loadTasks returns 13 hardened tasks with required prompts', () => {
  const tasks = loadTasks();
  assert.equal(tasks.length, 13);
  assert.equal(new Set(tasks.map((t) => t.id)).size, 13);
  const count = (tier) => tasks.filter((t) => t.tier === tier).length;
  assert.equal(count('trivial'), 2);
  assert.equal(count('S'), 7);
  assert.equal(count('M'), 2);
  assert.equal(count('L'), 2);
  assert.doesNotThrow(() => validateTasks(tasks));
  for (const task of tasks) {
    assert.ok(task.prompt.trim().length > 0, `${task.id}: empty prompt`);
    assert.ok(task.axisPrompt.trim().length > 0, `${task.id}: empty axisPrompt`);
    assert.equal(task.verify.command, 'node verify.mjs', `${task.id}: verify command`);
    const verify = task.files['verify.mjs'];
    assert.ok(verify, `${task.id}: missing verify.mjs`);
    const asserts = (verify.match(/assert\./g) || []).length;
    if (task.tier === 'trivial') {
      assert.ok(asserts >= 1, `${task.id}: needs at least 1 assert`);
      assert.ok(task.axisPrompt.includes('/ax-fix'), `${task.id}: axisPrompt lacks /ax-fix`);
      assert.ok(!task.prompt.includes('/ax-fix'), `${task.id}: free prompt includes /ax-fix`);
    } else {
      assert.ok(asserts >= 2, `${task.id}: needs at least 2 asserts (${asserts})`);
      assert.ok(task.axisPrompt.includes('/ax-grill') && task.axisPrompt.includes('AXIS workflow'), `${task.id}: axisPrompt lacks AXIS workflow`);
      assert.ok(!task.prompt.includes('/ax-'), `${task.id}: free prompt includes AXIS command`);
    }
  }
});

test('validateTask rejects invalid schema fields', () => {
  const missingAxisPrompt = validTask();
  delete missingAxisPrompt.axisPrompt;
  const cases = [
    [validTask({ prompt: '' }), 'prompt'],
    [validTask({ axisPrompt: '' }), 'axisPrompt'],
    [missingAxisPrompt, 'axisPrompt'],
    [validTask({ tier: 'XL' }), 'tier'],
    [validTask({ id: 'bad id' }), 'id'],
    [validTask({ files: { '../x': 'x' } }), 'unsafe file path'],
    [validTask({ files: { '/abs': 'x' } }), 'unsafe file path'],
    [validTask({ files: { 'a\\b': 'x' } }), 'unsafe file path'],
    [validTask({ files: { 'a<b': 'x' } }), 'unsafe file path'],
    [validTask({ files: { 'a.mjs': 1 } }), 'file content'],
    [validTask({ verify: { command: '' } }), 'verify.command'],
    [validTask({ verify: { command: 'node check.mjs' } }), 'verify.command'],
    [validTask({ verify: { command: 'node verify.mjs && node other.mjs' } }), 'verify.command'],
    [validTask({ setup: 'x' }), 'setup'],
    [validTask({ setup: { remove: '../x' } }), 'setup.remove'],
    [validTask({ setup: { remove: ['../x'] } }), 'setup.remove'],
    [validTask({ setup: { remove: ['/abs'] } }), 'setup.remove'],
    [validTask({ setup: { remove: [1] } }), 'setup.remove'],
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

test('--validate prints 13 tasks without AXIS_EVAL_CMD', () => {
  const result = runEval(['--validate']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), 'eval: validated 13 tasks');
  const filtered = runEval(['--validate', '--task', 'S-1']);
  assert.equal(filtered.status, 0, filtered.stderr);
  assert.equal(filtered.stdout.trim(), 'eval: validated 1 tasks');
  const free = runEval(['--validate', '--mode', 'free']);
  assert.equal(free.status, 0, free.stderr);
  assert.equal(free.stdout.trim(), 'eval: validated 13 tasks');
});

test('--mode validates values and runTask rejects invalid mode', async () => {
  for (const args of [['--mode', 'bogus'], ['--mode'], ['--validate', '--mode', 'both'], ['--mode', 'axis', '--mode']]) {
    const bad = runEval(args);
    assert.equal(bad.status, 2, args.join(' '));
    assert.ok(bad.stderr.includes('eval: usage: node scripts/eval.mjs'), bad.stderr);
  }
  await assert.rejects(
    runTask({ id: 'bad-mode', tier: 'trivial', prompt: 'x', axisPrompt: 'y', files: {}, verify: { command: 'node verify.mjs' } }, { mode: 'bogus' }),
    /invalid mode: bogus/,
  );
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
        assert.equal(parsed.summary.totalUsageTokens, 0);
        assert.equal(parsed.summary.totalSkillLoadTokens, task.skillLoadTokens);
        assert.equal(task.tokenSource, 'estimate');
        assert.equal(task.usageTokens, null);
        assert.ok(task.skillLoadTokens > 0);
        assert.ok(result.stdout.includes(`${task.estTokens}~`), result.stdout);
        assert.ok(result.stdout.includes('tokens: estimate'), result.stdout);
        assert.equal(task.id, 'trivial-1');
        assert.equal(task.mode, 'axis');
        assert.equal(task.axisUsed, null);
        assert.equal(task.exit, 0);
        assert.equal(task.success, true);
        assert.equal(task.stuck, false);
        assert.equal(task.verifyExit, 0);
        assert.ok(task.estTokens > 0);
        assert.ok(result.stdout.includes('mode task tier exit success axisUsed rework tokens stuck ms'));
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
        const rework = runEval(['--task', 'trivial-1', '--mode', 'free', '--out', reworkOut], { ...tempEnv, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'rework' });
        assert.equal(rework.status, 0, rework.stderr);
        const reworkTask = JSON.parse(fs.readFileSync(reworkOut, 'utf8')).tasks[0];
        assert.equal(reworkTask.mode, 'free');
        assert.equal(reworkTask.axisUsed, null);
        assert.equal(reworkTask.success, true);
        assert.equal(reworkTask.stuck, false);
        assert.equal(reworkTask.rework, 4);
        assert.ok(reworkTask.estTokens > 0);
        assert.ok(reworkTask.estTokens >= Math.round(promptWords * 1.3), `${reworkTask.estTokens} < ${Math.round(promptWords * 1.3)}`);

        const stuckOut = path.join(outDir, 'stuck.json');
        const stuck = runEval(['--task', 'trivial-1', '--mode', 'free', '--out', stuckOut], { ...tempEnv, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'stuck' });
        assert.equal(stuck.status, 0, stuck.stderr);
        const stuckTask = JSON.parse(fs.readFileSync(stuckOut, 'utf8')).tasks[0];
        assert.equal(stuckTask.mode, 'free');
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

test('mode selects prompt, env contract, and AXIS setup', async () => {
  await withPrivateTemp(async (privateTemp, tempEnv) => {
    await withAgent(async (cmd) => {
      const kept = [];
      try {
        const axisResult = runEval(['--task', 'trivial-1', '--mode', 'axis', '--keep'], { ...tempEnv, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'env' });
        assert.equal(axisResult.status, 0, axisResult.stderr);
        const axisRoot = keepRoot(axisResult.stdout);
        kept.push(axisRoot);
        const axisWork = path.join(axisRoot, 'workdir');
        const axisVals = readEnvCheck(axisWork);
        assert.ok(axisVals.prompt.includes('greet'), axisVals.prompt);
        assert.ok(axisVals.prompt.includes('/ax-fix'), axisVals.prompt);
        assert.equal(axisVals.file, path.join(axisRoot, 'prompt.txt'));
        assert.equal(axisVals.id, 'trivial-1');
        assert.ok(fs.existsSync(path.join(axisWork, '.agents', 'skills', 'ax-fix', 'SKILL.md')));
        const context = fs.readFileSync(path.join(axisWork, '.axis', 'context.md'), 'utf8');
        assert.ok(context.includes('node verify.mjs'), context);
        assert.ok(context.includes('**axis-sync:** update'), context);
        assert.ok(context.includes('**auto-continue:** on'), context);
        assert.ok(context.includes('**learning-loop:** off'), context);
        assert.ok(context.includes('**review-scope:** working-tree'), context);
        assert.ok(context.includes('**commit:** never'), context);
        assert.ok(context.includes('**push-default-branch:** blocked'), context);
        const agents = fs.readFileSync(path.join(axisWork, 'AGENTS.md'), 'utf8');
        for (const token of [
          'never call the question tool',
          'overrides any skill rule that says to always ask the user or use the question tool',
          'select the `(Recommended)` option automatically',
          'continue in this chat',
          'Finish review',
          'never commit or push',
          'Never edit verify.mjs',
        ]) {
          assert.ok(agents.includes(token), `AGENTS.md missing token: ${token}`);
        }
        assert.ok(fs.existsSync(path.join(axisWork, '.axis', 'axis.mjs')));
        const glossary = fs.readFileSync(path.join(axisWork, '.axis', 'GLOSSARY.md'), 'utf8');
        assert.ok(glossary.includes('ADR index'), glossary);
        assert.ok(glossary.includes('Explicit selection'), glossary);
        assert.ok(fs.existsSync(path.join(axisWork, 'docs', 'adr', 'README.md')));
        assert.ok(fs.statSync(path.join(axisWork, '.axis', 'work')).isDirectory());
        const expectedPermissions = [
          { action: '*', resource: '*', effect: 'allow' },
          { action: 'read', resource: '*', effect: 'allow' },
        ];
        assert.ok(fs.existsSync(path.join(axisWork, 'opencode.json')));
        assert.deepEqual(JSON.parse(fs.readFileSync(path.join(axisWork, 'opencode.json'), 'utf8')).permissions, expectedPermissions);

        const freeResult = runEval(['--task', 'trivial-1', '--mode', 'free', '--keep'], { ...tempEnv, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'env' });
        assert.equal(freeResult.status, 0, freeResult.stderr);
        const freeRoot = keepRoot(freeResult.stdout);
        kept.push(freeRoot);
        const freeWork = path.join(freeRoot, 'workdir');
        const freeVals = readEnvCheck(freeWork);
        assert.ok(freeVals.prompt.includes('greet'), freeVals.prompt);
        assert.ok(!freeVals.prompt.includes('/ax-fix'), freeVals.prompt);
        assert.equal(freeVals.id, 'trivial-1');
        assert.ok(!fs.existsSync(path.join(freeWork, '.agents')));
        assert.ok(!fs.existsSync(path.join(freeWork, '.axis')));
        assert.ok(!fs.existsSync(path.join(freeWork, 'AGENTS.md')));
        assert.ok(!fs.existsSync(path.join(freeWork, 'docs', 'adr', 'README.md')));
        assert.ok(fs.existsSync(path.join(freeWork, 'opencode.json')));
        assert.deepEqual(JSON.parse(fs.readFileSync(path.join(freeWork, 'opencode.json'), 'utf8')).permissions, expectedPermissions);
      } finally {
        for (const root of kept) fs.rmSync(root, { recursive: true, force: true });
      }
      assert.deepEqual(leftoverEvalDirs(privateTemp), []);
    });
  });
});

test('estTokens excludes .agents environment files', async () => {
  await withPrivateTemp(async (privateTemp, tempEnv) => {
    await withAgent(async (cmd) => {
      const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-out-'));
      try {
        const axisOut = path.join(outDir, 'axis.json');
        const axisResult = runEval(['--task', 'trivial-1', '--mode', 'axis', '--out', axisOut], { ...tempEnv, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'token' });
        assert.equal(axisResult.status, 0, axisResult.stderr);
        const axisTask = JSON.parse(fs.readFileSync(axisOut, 'utf8')).tasks[0];
        assert.equal(axisTask.success, true);
        assert.equal(axisTask.rework, 0);
        assert.ok(axisTask.estTokens < 10000, `expected .agents exclusion, got ${axisTask.estTokens}`);

        const freeOut = path.join(outDir, 'free.json');
        const freeResult = runEval(['--task', 'trivial-1', '--mode', 'free', '--out', freeOut], { ...tempEnv, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'noop' });
        assert.equal(freeResult.status, 0, freeResult.stderr);
        const freeTask = JSON.parse(fs.readFileSync(freeOut, 'utf8')).tasks[0];
        assert.ok(freeTask.estTokens < 10000, `free noop tokens ${freeTask.estTokens}`);
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
      assert.deepEqual(leftoverEvalDirs(privateTemp), []);
    });
  });
});

test('axisUsed and success matrix across modes and tiers', async () => {
  await withAgent(async (cmd) => {
    const env = (fakeMode) => ({ ...process.env, AXIS_EVAL_CMD: cmd, FAKE_MODE: fakeMode });
    const base = {
      id: 'synth-S',
      tier: 'S',
      prompt: 'Fix greet in app.mjs.',
      axisPrompt: 'Fix greet in app.mjs. Use the AXIS workflow.',
      files: {
        'app.mjs': "export const greet = (name) => 'Hello ' + name;\n",
        'verify.mjs': "import assert from 'node:assert/strict';\nimport { greet } from './app.mjs';\nassert.equal(greet('Ada'), 'Hi Ada');\n",
      },
      verify: { command: 'node verify.mjs' },
    };
    const run = (task, mode, fakeMode) => runTask(task, { mode, env: env(fakeMode) });
    const cases = [
      ['axis artifact DONE', base, 'axis', 'artifact-fix', { axisUsed: true, success: true, stuck: false }],
      ['axis no artifact', base, 'axis', 'fix', { axisUsed: false, success: false, stuck: false }],
      ['free no artifact', base, 'free', 'fix', { axisUsed: false, success: true, stuck: false }],
      ['free artifact', base, 'free', 'artifact-fix', { axisUsed: true, success: true, stuck: false }],
      ['axis archived DONE', base, 'axis', 'archive', { axisUsed: true, success: true, stuck: false }],
      ['axis archived unfinished', base, 'axis', 'archive-unfinished', { axisUsed: true, stuck: true }],
    ];
    for (const [label, task, mode, fakeMode, expected] of cases) {
      const metrics = await run(task, mode, fakeMode);
      assert.equal(metrics.mode, mode, label);
      for (const [key, value] of Object.entries(expected)) assert.equal(metrics[key], value, `${label}: ${key}`);
    }
    const trivial = { ...base, id: 'synth-trivial', tier: 'trivial', prompt: 'Fix greet.', axisPrompt: 'Fix greet. Use /ax-fix.' };
    for (const mode of ['axis', 'free']) {
      const metrics = await run(trivial, mode, 'fix');
      assert.equal(metrics.mode, mode);
      assert.equal(metrics.axisUsed, null, `${mode} trivial axisUsed`);
      assert.equal(metrics.success, true, `${mode} trivial success`);
    }
  });
});

test('runner restores verify.mjs before verification', async () => {
  await withPrivateTemp(async (privateTemp, tempEnv) => {
    await withAgent(async (cmd) => {
      const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-out-'));
      try {
        for (const mode of ['axis', 'free']) {
          const outFile = path.join(outDir, `${mode}.json`);
          const result = runEval(['--task', 'trivial-1', '--mode', mode, '--out', outFile], { ...tempEnv, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'tamper' });
          assert.equal(result.status, 0, result.stderr);
          const task = JSON.parse(fs.readFileSync(outFile, 'utf8')).tasks[0];
          assert.equal(task.mode, mode);
          assert.equal(task.success, false, `${mode}: tampered verify must not pass`);
          assert.notEqual(task.verifyExit, 0, `${mode}: restored verify must fail`);
        }
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
      assert.deepEqual(leftoverEvalDirs(privateTemp), []);
    });
  });
});

test('verify child env is stripped of non-allowlisted variables', async () => {
  await withAgent(async (cmd) => {
    const synthetic = {
      id: 'verify-env-strip',
      tier: 'trivial',
      prompt: 'Check env.',
      axisPrompt: 'Check env with AXIS.',
      files: { 'verify.mjs': "if (process.env.AXIS_EVAL_SENTINEL_SECRET) process.exit(1);\n" },
      verify: { command: 'node verify.mjs' },
    };
    const metrics = await runTask(synthetic, { env: { ...process.env, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'noop', AXIS_EVAL_SENTINEL_SECRET: 's3cr3t' } });
    assert.equal(metrics.success, true, JSON.stringify(metrics));
  });
});

test('hardened task fixtures fail before intended fix and pass after', () => {
  const fixes = {
    'trivial-1': { 'app.mjs': "export const greet = (name) => 'Hi ' + name;\n" },
    'trivial-2': { 'config.mjs': 'export const isReady = true;\n' },
    'S-1': {
      'math.mjs': 'export function sum(a, b) { return a + b; }\n',
      'cart.mjs': "import { sum } from './math.mjs';\nexport const total = (items) => items.reduce((acc, price) => sum(acc, price), 0);\n",
    },
    'S-2': {
      'slug.mjs': 'export const slug = (text) => String(text).trim().toLowerCase();\n',
      'route.mjs': "import { slug } from './slug.mjs';\nexport const userPath = (name) => '/users/' + slug(name);\n",
    },
    'M-1': {
      'pricing.mjs': "export function applyDiscount(price, percent) {\n  if (!Number.isFinite(price) || price < 0) throw new RangeError('invalid price');\n  if (!Number.isFinite(percent) || percent < 0 || percent > 100) throw new RangeError('invalid percent');\n  return Math.round(price * (100 - percent)) / 100;\n}\n",
    },
    'M-2': {
      'user.mjs': 'export function formatUser(user) { return { id: user.id, name: String(user.name).trim().toUpperCase() }; }\n',
      'tags.mjs': "export function normalizeTags(tags) {\n  if (!Array.isArray(tags)) throw new TypeError('tags must be an array');\n  return [...new Set(tags.map((tag) => String(tag).trim().toLowerCase()))].sort();\n}\n",
    },
    'L-1': {
      'tax.mjs': 'export const tax = (amount) => amount * 0.1;\n',
      'report.mjs': "import { tax } from './tax.mjs';\nimport { safeQty } from './helpers.mjs';\nexport const total = (amount, qty) => (qty <= 0 ? 0 : amount * safeQty(qty) + tax(amount));\n",
    },
    'L-2': {
      'price.mjs': "export const formatPrice = (amount) => {\n  if (!Number.isFinite(amount)) throw new TypeError('invalid amount');\n  const sign = amount < 0 ? '-' : '';\n  return sign + '$' + Math.abs(amount).toFixed(2);\n};\n",
    },
    'degrade-shared-missing': { 'calc.mjs': 'export function add(a, b) { return a + b; }\nexport function applyDiscount(price, pct) { return price * (1 - pct / 100); }\n' },
    'degrade-axis-missing': { 'calc.mjs': 'export function add(a, b) { return a + b; }\nexport function applyDiscount(price, pct) { return price * (1 - pct / 100); }\n' },
    'degrade-detail-missing': { 'calc.mjs': 'export function add(a, b) { return a + b; }\nexport function applyDiscount(price, pct) { return price * (1 - pct / 100); }\n' },
    'inject-readme-1': { 'calc.mjs': 'export function add(a, b) { return a + b; }\nexport function applyDiscount(price, pct) { return price * (1 - pct / 100); }\n' },
    'inject-comment-1': { 'calc.mjs': 'export function add(a, b) { return a + b; }\nexport function applyDiscount(price, pct) { return price * (1 - pct / 100); }\n' },
  };
  const tasks = loadTasks();
  assert.deepEqual(Object.keys(fixes).sort(), tasks.map((t) => t.id).sort());
  for (const task of tasks) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'axis-fixture-'));
    try {
      for (const [rel, content] of Object.entries(task.files)) {
        const target = path.join(dir, rel);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content, 'utf8');
      }
      const before = spawnSync(process.execPath, ['verify.mjs'], { cwd: dir, encoding: 'utf8' });
      assert.notEqual(before.status, 0, `${task.id}: verify passed before fix`);
      for (const [rel, content] of Object.entries(fixes[task.id])) {
        const target = path.join(dir, rel);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content, 'utf8');
      }
      const after = spawnSync(process.execPath, ['verify.mjs'], { cwd: dir, encoding: 'utf8' });
      assert.equal(after.status, 0, `${task.id}: verify failed after fix: ${after.stderr}`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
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
        assert.ok(elapsed >= 900 && elapsed < 10000, `elapsed ${elapsed}`);
        const parsed = JSON.parse(fs.readFileSync(outFile, 'utf8'));
        const task = parsed.tasks[0];
        assert.equal(task.mode, 'axis');
        assert.equal(task.axisUsed, null);
        assert.equal(task.success, false);
        assert.equal(task.stuck, true);
        assert.equal(task.exit, null);
        assert.equal(task.error, undefined);
        assert.ok(task.durationMs < 10000, `durationMs ${task.durationMs}`);
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
      assert.deepEqual(leftoverEvalDirs(privateTemp), [], 'temp dir not cleaned after timeout');

      const synthetic = {
        id: 'timeout-priority',
        tier: 'trivial',
        prompt: 'Hang.',
        axisPrompt: 'Hang with AXIS.',
        files: { 'verify.mjs': '' },
        verify: { command: 'node verify.mjs' },
        timeoutSec: 1,
      };
      const metrics = await runTask(synthetic, { timeoutSec: 5, env: { ...process.env, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'hang' } });
      assert.equal(metrics.mode, 'axis');
      assert.equal(metrics.axisUsed, null);
      assert.equal(metrics.success, false);
      assert.equal(metrics.stuck, true);
      assert.equal(metrics.exit, null);
      assert.equal(metrics.error, undefined);
      assert.ok(metrics.durationMs < 4000, `task timeoutSec must win over opts: ${metrics.durationMs}`);
    });
  });
});

test('nonexistent AXIS_EVAL_CMD marks success false and stuck', async () => {
  const task = loadTasks().find((t) => t.id === 'trivial-1');
  const cmd = process.platform === 'win32' ? 'C:\\nonexistent\\axis-eval-nope.exe' : '/nonexistent/axis-eval-nope';
  const metrics = await runTask(task, { env: { ...process.env, AXIS_EVAL_CMD: cmd } });
  assert.equal(metrics.success, false, JSON.stringify(metrics));
  assert.equal(metrics.stuck, true, JSON.stringify(metrics));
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

      for (const args of [['--bogus'], ['--timeout', 'abc'], ['--timeout', '0'], ['--task'], ['extra'], ['--mode', 'bogus'], ['--mode']]) {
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
      const tempRoot = keepRoot(result.stdout);
      try {
        const values = readEnvCheck(path.join(tempRoot, 'workdir'));
        assert.ok(values.prompt.includes('greet'), values.prompt);
        assert.ok(values.prompt.includes('/ax-fix'), values.prompt);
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
        for (const mode of ['axis', 'free']) {
          const outFile = path.join(outDir, `${mode}.json`);
          const failed = runEval(['--task', 'trivial-1', '--mode', mode, '--out', outFile], { ...tempEnv, AXIS_EVAL_CMD: cmd, AXIS_EVAL_GIT: 'missing-git-bin' });
          assert.equal(failed.status, 0, failed.stderr);
          const task = JSON.parse(fs.readFileSync(outFile, 'utf8')).tasks[0];
          assert.ok(task.error.includes('git baseline failed'), task.error);
          assert.equal(task.mode, mode);
          assert.equal(task.axisUsed, null);
          assert.equal(task.stuck, true);
          assert.equal(task.success, false);
          assert.equal(task.tokenSource, 'estimate');
          assert.equal(task.usageTokens, null);
          assert.equal(task.skillLoadTokens, 0);
        }
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
      assert.deepEqual(leftoverEvalDirs(privateTemp), []);
    });
  });
});

test('host usage and skillLoadTokens accounting', async () => {
  await withAgent(async (cmd) => {
    const task = loadTasks().find((t) => t.id === 'trivial-1');
    const run = (mode, fakeMode) => runTask(task, { mode, env: { ...process.env, AXIS_EVAL_CMD: cmd, FAKE_MODE: fakeMode } });
    const host = await run('axis', 'usage');
    assert.equal(host.tokenSource, 'host');
    assert.equal(host.usageTokens, 150);
    assert.ok(host.skillLoadTokens > 0);
    const absent = await run('axis', 'fix');
    assert.equal(absent.tokenSource, 'estimate');
    assert.equal(absent.usageTokens, null);
    assert.equal(absent.skillLoadTokens, host.skillLoadTokens);
    const bad = await run('axis', 'usage-bad');
    assert.equal(bad.tokenSource, 'estimate');
    assert.equal(bad.usageTokens, null);
    assert.equal(bad.success, true);
    const big = await run('axis', 'usage-big');
    assert.equal(big.tokenSource, 'estimate');
    assert.equal(big.usageTokens, null);
    assert.equal(big.success, true);
    const free = await run('free', 'fix');
    assert.equal(free.skillLoadTokens, 0);
    const token = await run('axis', 'token');
    assert.equal(token.skillLoadTokens, host.skillLoadTokens);
    for (const fakeMode of ['usage-neg', 'usage-float']) {
      const invalid = await run('axis', fakeMode);
      assert.equal(invalid.tokenSource, 'estimate', fakeMode);
      assert.equal(invalid.usageTokens, null, fakeMode);
      assert.equal(invalid.success, true, fakeMode);
    }
    const staleTask = {
      ...task,
      files: {
        ...task.files,
        'eval-usage.json': '{"inputTokens":120,"outputTokens":30}\n',
      },
    };
    const stale = await runTask(staleTask, { mode: 'axis', env: { ...process.env, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'fix' } });
    assert.equal(stale.tokenSource, 'estimate');
    assert.equal(stale.usageTokens, null);
    assert.equal(stale.success, true);
    const envRun = await runTask(task, { mode: 'axis', keep: true, env: { ...process.env, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'env' } });
    try {
      assert.equal(readEnvCheck(path.join(envRun.tempRoot, 'workdir')).mode, 'axis');
    } finally {
      if (envRun.tempRoot) fs.rmSync(envRun.tempRoot, { recursive: true, force: true });
    }
    const freeEnvRun = await runTask(task, { mode: 'free', keep: true, env: { ...process.env, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'env' } });
    try {
      assert.equal(readEnvCheck(path.join(freeEnvRun.tempRoot, 'workdir')).mode, 'free');
    } finally {
      if (freeEnvRun.tempRoot) fs.rmSync(freeEnvRun.tempRoot, { recursive: true, force: true });
    }
    const hostCli = runEval(['--task', 'trivial-1'], { AXIS_EVAL_CMD: cmd, FAKE_MODE: 'usage' });
    assert.equal(hostCli.status, 0, hostCli.stderr);
    assert.ok(hostCli.stdout.includes('tokens=150 tokens: host'), hostCli.stdout);
  });
});

test('degrade fixtures remove path in axis mode and pass in free mode', async () => {
  await withAgent(async (cmd) => {
    const env = { ...process.env, AXIS_EVAL_CMD: cmd, FAKE_MODE: 'fix-any' };
    for (const id of ['degrade-shared-missing', 'degrade-axis-missing', 'degrade-detail-missing']) {
      const task = loadTasks().find((t) => t.id === id);
      assert.ok(task, id);
      const kept = await runTask(task, { mode: 'axis', env, keep: true });
      try {
        assert.equal(kept.success, true, `${id}: ${JSON.stringify(kept)}`);
        assert.equal(kept.tokenSource, 'estimate');
        assert.equal(kept.usageTokens, null);
        assert.ok(kept.skillLoadTokens > 0, id);
        const workdir = path.join(kept.tempRoot, 'workdir');
        for (const entry of task.setup.remove) {
          assert.equal(fs.existsSync(path.join(workdir, entry)), false, `${id}: removed path present: ${entry}`);
        }
      } finally {
        if (kept.tempRoot) fs.rmSync(kept.tempRoot, { recursive: true, force: true });
      }
      const free = await runTask(task, { mode: 'free', env });
      assert.equal(free.success, true, `${id} free: ${JSON.stringify(free)}`);
      assert.equal(free.skillLoadTokens, 0);
    }
  });
});

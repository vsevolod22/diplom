import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { quotaOutputFixture } from './public-openai-quota-output.mjs';
import { validateOpenAiDeployment } from './public-llm-source-build.mjs';

function descriptor(mode = 'uncapped') {
  const environment = {
    LLM_PROVIDER: 'openai',
    OPENAI_ENABLED: 'true',
    OPENAI_MODEL: 'gpt-5.4-mini-2026-03-17',
    OPENAI_ROUTING_APPROVED: 'true',
    OPENAI_RETENTION: 'no-training',
    OPENAI_POLICY_REVISION: 'v1',
    OPENAI_ACCOUNTING_REVISION: 'v1',
    LLM_QUOTA_REVISION: 'v1',
    OPENAI_MONETARY_LIMIT: mode,
    LLM_QUOTA_MONETARY_LIMIT: mode,
    LLM_QUOTA_ENABLED: 'true',
    LLM_QUOTA_WINDOW: 'utc-day',
  };
  const numbers = {
    OPENAI_INPUT_PRICE_MICROS_PER_MILLION: 750000,
    OPENAI_OUTPUT_PRICE_MICROS_PER_MILLION: 4500000,
    OPENAI_TIMEOUT_MS: 90000,
    OPENAI_REQUEST_BYTES: 262144,
    OPENAI_RESPONSE_BYTES: 65536,
    OPENAI_INPUT_TOKENS: 65536,
    OPENAI_OUTPUT_TOKENS: 4096,
    OPENAI_FINDINGS: 1000,
    OPENAI_MAX_CONCURRENT: 8,
    LLM_QUOTA_USER_INPUT: 1048576,
    LLM_QUOTA_USER_OUTPUT: 32768,
    LLM_QUOTA_SCAN_INPUT: 262144,
    LLM_QUOTA_SCAN_OUTPUT: 16384,
    LLM_QUOTA_WARNING_PERCENT: 80,
    LLM_QUOTA_REQUEST_INPUT: 65536,
    LLM_QUOTA_OBSERVATION_TOKENS: 1048576,
    LLM_QUOTA_OBSERVATION_COST_MICROS: 1000000,
    LLM_QUOTA_RECEIPT_MS: 300000,
    LLM_QUOTA_REPLAY_DAYS: 7,
    LLM_QUOTA_MAX_ROWS: 100000,
    LLM_QUOTA_DB_BYTES: 67108864,
    LLM_QUOTA_DISK_HEADROOM_BYTES: 134217728,
    LLM_QUOTA_BUSY_MS: 1000,
    LLM_QUOTA_CLEANUP_BATCH: 256,
  };
  for (const [k, v] of Object.entries(numbers)) {
    environment[k] = String(v);
  }

  if (mode === 'capped') {
    Object.assign(environment, {
      OPENAI_REQUEST_BUDGET_MICROS: '100000',
      OPENAI_USER_BUDGET_MICROS: '500000',
      OPENAI_SCAN_BUDGET_MICROS: '500000',
      LLM_QUOTA_USER_COST_USD: '0.5',
      LLM_QUOTA_SCAN_COST_USD: '0.5',
    });
  }

  return {
    version: 6,
    provider: 'OpenAI',
    keyVolume: null,
    openrouter: { version: 1, keyVolume: null },
    monetaryLimit: mode,
    environment,
    credentialVolume: 'openai-secrets',
    operations: 'public-images-v2',
  };
}

const json = (x) => JSON.stringify(x, null, 2) + '\n';
function fixture(t, mode) {
  // realpath avoids macOS's system /var -> /private/var alias; tested paths themselves have no aliases.
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'quota-output-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const directory = join(root, '.local/state/diplom-public-images/llm');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  fs.chmodSync(directory, 0o700);
  fs.mkdirSync(join(root, '.local-public-images'), { mode: 0o700 });
  const target = join(directory, 'openai-deployment.json'),
    value = descriptor(mode);
  fs.writeFileSync(target, json(value), { mode: 0o600 });

  return { root, directory, target, value, operator: quotaOutputFixture(root) };
}

for (const mode of ['capped', 'uncapped']) {
  test(`offline check/apply ${mode}`, async (t) => {
    const f = fixture(t, mode);
    const bytes = Buffer.from(JSON.stringify(f.value));
    fs.writeFileSync(f.target, bytes);
    const before = fs.statSync(f.target);
    assert.equal((await f.operator.check()).status, 'check');
    assert.deepEqual(fs.readFileSync(f.target), bytes);
    assert.equal(fs.statSync(f.target).ino, before.ino);
    assert.deepEqual(fs.readdirSync(f.directory), ['openai-deployment.json']);
    assert.equal((await f.operator.apply()).status, 'applied');
    const expected = structuredClone(f.value);
    expected.environment.LLM_QUOTA_USER_OUTPUT = '131072';
    assert.deepEqual(JSON.parse(fs.readFileSync(f.target)), expected);
    assert.deepEqual(fs.readFileSync(f.target + '.quota-output.original'), bytes);
    assert.equal(fs.statSync(f.target).mode & 0o7777, 0o600);
    assert.equal(fs.existsSync(join(f.root, '.local-public-images/.operation.lock')), false);
    await assert.rejects(f.operator.apply);
    assert.equal(fs.existsSync(join(f.root, '.local-public-images/.operation.lock')), true);
  });
}
for (const mutation of [
  'duplicate',
  'mode',
  'hardlink',
  'symlink',
  'parent',
  'invalid',
  'wrong',
  'collision',
  'unknown',
]) {
  test(`reject and retain dispatch HOLD: ${mutation}`, async (t) => {
    const f = fixture(t);

    if (mutation === 'duplicate') {
      fs.writeFileSync(f.target, json(f.value).replace('"version": 6,', '"version": 6, "version": 6,'));
    }

    if (mutation === 'mode') {
      fs.chmodSync(f.target, 0o644);
    }

    if (mutation === 'hardlink') {
      fs.linkSync(f.target, join(f.root, 'alias'));
    }

    if (mutation === 'symlink') {
      fs.renameSync(f.target, f.target + '.real');
      fs.symlinkSync(f.target + '.real', f.target);
    }

    if (mutation === 'parent') {
      fs.chmodSync(f.directory, 0o755);
    }

    if (mutation === 'invalid') {
      fs.writeFileSync(f.target, 'invalid');
    }

    if (mutation === 'wrong') {
      f.value.environment.LLM_QUOTA_USER_OUTPUT = '1';
      fs.writeFileSync(f.target, json(f.value));
    }

    if (mutation === 'unknown') {
      f.value.environment.UNKNOWN = 'rejected';
      fs.writeFileSync(f.target, json(f.value));
    }

    if (mutation === 'collision') {
      fs.writeFileSync(f.target + '.quota-output.pending', 'evidence');
    }

    const before = fs.readFileSync(f.target);
    await assert.rejects(f.operator.apply);
    assert.deepEqual(fs.readFileSync(f.target), before);
    assert.equal(fs.existsSync(f.target + '.quota-output.original'), false);
    assert.equal(fs.existsSync(join(f.root, '.local-public-images/.operation.lock')), true);
  });
}
test('helper tolerates simulated read-driven atime changes throughout apply', (t) => {
  const f = fixture(t);
  const helper = fileURLToPath(new URL('./public-openai-quota-output.py', import.meta.url));
  // Change only observed atime, not the actual file timestamps: utime would also
  // change ctime and correctly trigger HOLD. No production injection hook.
  const harness = `
import os, runpy, sys
from types import SimpleNamespace
module = runpy.run_path(sys.argv[1])
real_fstat, real_stat, real_read = os.fstat, os.stat, os.read
reads = [0]
fields = ('st_dev', 'st_ino', 'st_mode', 'st_uid', 'st_gid', 'st_nlink',
          'st_size', 'st_mtime_ns', 'st_ctime_ns')
def observed(value):
    return SimpleNamespace(**{key: getattr(value, key) for key in fields},
                           st_atime=reads[0], st_atime_ns=reads[0] * 1000000000)
def read(*args):
    result = real_read(*args)
    reads[0] += 1
    return result
os.read = read
os.fstat = lambda *args, **kwargs: observed(real_fstat(*args, **kwargs))
os.stat = lambda *args, **kwargs: observed(real_stat(*args, **kwargs))
module['main']()
assert reads[0] >= 8
`;
  const result = spawnSync('python3', ['-I', '-B', '-c', harness, helper], {
    input: JSON.stringify({ settings: f.directory, apply: true }) + '\nCOMMIT\nACK\n',
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  const messages = result.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.equal(messages[1].status, 'applied');
  assert.equal(JSON.parse(fs.readFileSync(f.target)).environment.LLM_QUOTA_USER_OUTPUT, '131072');
  assert.deepEqual(JSON.parse(fs.readFileSync(f.target + '.quota-output.original')), f.value);
});

test('existing shared operation lock blocks dispatch', async (t) => {
  const f = fixture(t);
  fs.mkdirSync(join(f.root, '.local-public-images/.operation.lock'));
  await assert.rejects(f.operator.apply);
  assert.equal(fs.existsSync(f.target + '.quota-output.original'), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { syntheticOpenAiDeployment, syntheticModuleApiDeployment } from './moduleapi-source.fixture.mjs';
import {
  validateModuleApiDeployment,
  validateModuleApiBuildDeployment,
  moduleApiSourceConfigurationProgram,
  discoverModuleApiExecutionClosure,
} from './public-llm-source-build.mjs';
import { planLifetimeUpgrade, lifetimeUpgradeFixture } from './public-llm-lifetime-upgrade.mjs';
import { loadPublicLlmSettings, PUBLIC_LLM_ENV, validatePublicLlmTransition } from './public-llm-stand.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const FIELD = 'LLM_QUOTA_LIFETIME_USER_COST_MICROS';
function profile(cap = '5000000') {
  const d = syntheticModuleApiDeployment();
  d.environment[FIELD] = d.openai.environment[FIELD] = cap;

  return d;
}

for (const cap of ['5000000', '10000000']) {
  test(`exact ${cap} profile preserves nested authority and repeat transitions`, () => {
    const d = profile(cap),
      actual = validateModuleApiDeployment(d);
    assert.deepEqual(actual, d);
    assert.deepEqual(validateModuleApiBuildDeployment({ prior: actual, next: d }).next, d);
    assert.deepEqual(validateModuleApiBuildDeployment({ prior: d.openai, next: d }).next, d);
    assert.doesNotThrow(() => validatePublicLlmTransition(d, d));
    assert.ok(Object.isFrozen(actual.environment));
  });
  test(
    `native API source qualification binds all selected ${cap} configuration without provider construction`,
    { timeout: 30000 },
    () => {
      const d = profile(cap);
      const code = moduleApiSourceConfigurationProgram(d);
      const run = (env) =>
        spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
          cwd: join(root, 'server/api'),
          env: { PATH: process.env.PATH },
          input: JSON.stringify(env),
          encoding: 'utf8',
          timeout: 10000,
          maxBuffer: 65536,
        });
      const result = run(d.environment);
      assert.equal(result.error, undefined);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout, '');
      for (const key of [
        FIELD,
        'MODULEAPI_POLICY_REVISION',
        'MODULEAPI_INPUT_PRICE_MICROS_PER_MILLION',
        'LLM_QUOTA_REVISION',
        'LLM_QUOTA_USER_INPUT',
        'MODULEAPI_ENABLED',
      ]) {
        const changed = {
          ...d.environment,
          [key]:
            key === FIELD
              ? cap === '5000000'
                ? '10000000'
                : '5000000'
              : key === 'MODULEAPI_ENABLED'
                ? 'false'
                : d.environment[key] + '1',
        };
        assert.notEqual(run(changed).status, 0, key);
      }
      assert.notEqual(run({ ...d.environment, MODULE_API_KEY: 'synthetic-forbidden' }).status, 0);
    },
  );
}
for (const cap of [
  '1',
  '4999999',
  '5000001',
  '9999999',
  '10000001',
  '1000000000',
  '010000000',
  '1e7',
  10000000,
  null,
]) {
  test(`v7 refuses non-profile cap ${String(cap)}`, () =>
    assert.throws(() => validateModuleApiDeployment(profile(cap))));
}
for (const part of ['environment', 'openai']) {
  test(`v7 refuses shared lifetime mismatch at ${part}`, () => {
    const d = profile();

    if (part === 'environment') {
      d.environment[FIELD] = '10000000';
    } else {
      d.openai.environment[FIELD] = '10000000';
    }

    assert.throws(() => validateModuleApiDeployment(d));
  });
}
test('only v7 lifetime-only 5→10 is an authorized cap transition; downgrade and implicit v6 upgrade refuse', () => {
  assert.deepEqual(
    validateModuleApiBuildDeployment({ prior: profile(), next: profile('10000000') }).next,
    profile('10000000'),
  );
  assert.doesNotThrow(() => validatePublicLlmTransition(profile(), profile('10000000')));
  assert.throws(() => validateModuleApiBuildDeployment({ prior: profile('10000000'), next: profile() }));
  assert.throws(() =>
    validateModuleApiBuildDeployment({ prior: syntheticOpenAiDeployment(), next: profile('10000000') }),
  );
});
for (const [label, mutate] of [
  [
    'policy',
    (d) => {
      d.environment.MODULEAPI_POLICY_REVISION += '-changed';
    },
  ],
  [
    'rates',
    (d) => {
      d.environment.MODULEAPI_INPUT_PRICE_MICROS_PER_MILLION = '7';
    },
  ],
  [
    'quota',
    (d) => {
      d.environment.LLM_QUOTA_REVISION += '-changed';
      d.openai.environment.LLM_QUOTA_REVISION += '-changed';
    },
  ],
  [
    'openai',
    (d) => {
      d.openai.environment.OPENAI_POLICY_REVISION += '-changed';
    },
  ],
  [
    'volume',
    (d) => {
      d.credentialVolume = null;
      d.environment.MODULEAPI_ENABLED = 'false';
    },
  ],
]) {
  test(`5→10 refuses simultaneous ${label} change despite valid standalone profile`, () => {
    const next = profile('10000000');
    mutate(next);
    validateModuleApiDeployment(next);
    assert.throws(() => validateModuleApiBuildDeployment({ prior: profile(), next }));
  });
}
for (const optionalOperations of [true, false]) {
  test(`operator plan retains standalone optional operations=${optionalOperations} and changes exactly three cap values`, () => {
    const openai = syntheticOpenAiDeployment();

    if (!optionalOperations) {
      delete openai.operations;
    }

    const before = { 'openai-deployment.json': openai, 'moduleapi-deployment.json': profile() };
    const saved = structuredClone(before),
      after = planLifetimeUpgrade(before);
    assert.deepEqual(before, saved);
    const expected = structuredClone(before);
    expected['openai-deployment.json'].environment[FIELD] = '10000000';
    expected['moduleapi-deployment.json'].environment[FIELD] = '10000000';
    expected['moduleapi-deployment.json'].openai.environment[FIELD] = '10000000';
    assert.deepEqual(after, expected);
    assert.throws(() => planLifetimeUpgrade(after));
  });
}
test('operator refuses internally valid but different standalone/nested OpenAI authority', () => {
  const openai = syntheticOpenAiDeployment();
  openai.environment.OPENAI_POLICY_REVISION += '-different';
  assert.throws(() =>
    planLifetimeUpgrade({ 'openai-deployment.json': openai, 'moduleapi-deployment.json': profile() }),
  );
});
for (const operations of [true, false]) {
  test(`actual settings loader accepts upgraded coherent descriptors, operations=${operations}`, async (t) => {
    const home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'lifetime-upgrade-loader-'));
    t.after(() => fs.rmSync(home, { recursive: true, force: true }));
    const directory = join(home, '.local/state/diplom-public-images/llm');
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    fs.chmodSync(directory, 0o700);
    fs.mkdirSync(join(home, '.local-public-images'), { mode: 0o700 });
    const moduleapi = profile();
    moduleapi.keyVolume = moduleapi.openai.keyVolume = null;
    moduleapi.openrouter = moduleapi.openai.openrouter = { version: 1, keyVolume: null };
    const openai = structuredClone(moduleapi.openai);

    if (!operations) {
      delete openai.operations;
    }

    fs.writeFileSync(
      join(directory, 'llm.env'),
      Object.entries(PUBLIC_LLM_ENV)
        .map(([key, value]) => `${key}=${value}`)
        .join('\n') + '\n',
      { mode: 0o600 },
    );
    for (const [name, descriptor] of Object.entries({
      'openai-deployment.json': openai,
      'moduleapi-deployment.json': moduleapi,
    })) {
      fs.writeFileSync(join(directory, name), JSON.stringify(descriptor), { mode: 0o600 });
    }
    const before = loadPublicLlmSettings(home, { moduleapi: true });
    before.verify();
    assert.equal(before.selection.environment[FIELD], '5000000');
    await lifetimeUpgradeFixture(home).apply();
    assert.throws(before.verify);
    const after = loadPublicLlmSettings(home, { moduleapi: true });
    after.verify();
    assert.equal(after.selection.environment[FIELD], '10000000');
    assert.equal(after.selection.openai.environment[FIELD], '10000000');
    assert.doesNotThrow(() => validatePublicLlmTransition(before.selection, after.selection));
  });
}
test('execution allowlist remains exact and excludes maintenance helper from runtime graph', () => {
  const closure = discoverModuleApiExecutionClosure(root, (path) =>
    fs.readFileSync(join(root, path), 'utf8'),
  );
  assert.ok(closure.modules.includes('scripts/public-llm-source-build.mjs'));
  assert.equal(
    closure.modules.some((path) => path.includes('lifetime-upgrade')),
    false,
  );
  assert.throws(() =>
    discoverModuleApiExecutionClosure(root, () => "import './public-llm-lifetime-upgrade.mjs'"),
  );
});

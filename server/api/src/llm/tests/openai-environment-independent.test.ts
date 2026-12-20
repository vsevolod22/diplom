import assert from 'node:assert/strict';
import test from 'node:test';
import { readOpenAiEnvironment, openAiEnvironmentReadiness } from '../openai-environment.js';
import { readOpenAiKeyEnvironment, openAiKeyEnvironmentReady } from '../openai-key-environment.js';
import { OPENAI_MODEL } from '../openai-policy.js';
import { openAiPrompts, syntheticOpenAiKey } from './openai-core.fixture.js';

const environment = (): Record<string, string> => ({
  OPENAI_ENABLED: 'true',
  OPENAI_MODEL,
  OPENAI_ROUTING_APPROVED: 'true',
  OPENAI_RETENTION: 'no-training',
  OPENAI_POLICY_REVISION: 'independent-tests',
  OPENAI_INPUT_PRICE_MICROS_PER_MILLION: '1000000',
  OPENAI_OUTPUT_PRICE_MICROS_PER_MILLION: '2000000',
  OPENAI_REQUEST_BUDGET_MICROS: '100000',
  OPENAI_USER_BUDGET_MICROS: '200000',
  OPENAI_SCAN_BUDGET_MICROS: '200000',
  OPENAI_TIMEOUT_MS: '1000',
  OPENAI_REQUEST_BYTES: '65536',
  OPENAI_RESPONSE_BYTES: '8192',
  OPENAI_INPUT_TOKENS: '65536',
  OPENAI_OUTPUT_TOKENS: '256',
  OPENAI_FINDINGS: '1000',
  OPENAI_MAX_CONCURRENT: '2',
});

test('server environment is explicit, strict, immutable and does not read credentials', () => {
  const env = environment();
  Object.defineProperty(env, 'OPENAI_API_KEY', {
    get() {
      assert.fail('parser read credential');
    },
  });
  const config = readOpenAiEnvironment(openAiPrompts, env);
  assert.ok(config);
  assert.ok(Object.isFrozen(config));
  assert.ok(Object.isFrozen(config.spending));
  for (const name of Object.keys(environment()).filter((name) =>
    /(?:MICROS|MS|BYTES|TOKENS|FINDINGS|CONCURRENT)$/.test(name),
  )) {
    for (const value of [
      '',
      '0',
      '-1',
      '+1',
      '01',
      '1.0',
      '1e2',
      ' 1',
      '1 ',
      'Infinity',
      '9007199254740992',
      '١',
    ]) {
      assert.equal(
        readOpenAiEnvironment(openAiPrompts, { ...environment(), [name]: value }),
        null,
        `${name}: ${value}`,
      );
    }
  }
  for (const name of Object.keys(environment())) {
    const missing = environment();
    delete missing[name];
    assert.equal(readOpenAiEnvironment(openAiPrompts, missing), null, name);
  }
  for (const patch of [
    { OPENAI_ENABLED: 'TRUE' },
    { OPENAI_MAX_CONCURRENT: '9' },
    { OPENAI_MODEL: 'gpt-4o' },
    { OPENAI_ROUTING_APPROVED: '1' },
    { OPENAI_USER_BUDGET_MICROS: '99999' },
  ]) {
    assert.equal(readOpenAiEnvironment(openAiPrompts, { ...environment(), ...patch }), null);
  }
});

test('key never falls back to files, alternate variables, cached values or sensitive errors', () => {
  const fallback = {
    OPENAI_KEY_FILE: '/synthetic/must-not-read',
    OPENAI_API_KEY_FILE: '/synthetic/must-not-read',
    OPENROUTER_API_KEY: syntheticOpenAiKey,
    API_KEY: syntheticOpenAiKey,
  };
  for (const value of [
    undefined,
    '',
    'short',
    ' ' + syntheticOpenAiKey,
    syntheticOpenAiKey + '\n',
    'x'.repeat(513),
  ]) {
    const env = { ...fallback, OPENAI_API_KEY: value };
    assert.equal(openAiKeyEnvironmentReady(env), false);
    assert.throws(() => readOpenAiKeyEnvironment(env));
  }
  const env = { OPENAI_API_KEY: syntheticOpenAiKey };
  assert.equal(readOpenAiKeyEnvironment(env), syntheticOpenAiKey);
  env.OPENAI_API_KEY = '';
  assert.throws(() => readOpenAiKeyEnvironment(env));
  const throwing = new Proxy(
    {},
    {
      get() {
        throw new Error(syntheticOpenAiKey);
      },
    },
  );
  assert.equal(openAiKeyEnvironmentReady(throwing), false);
  assert.throws(
    () => readOpenAiKeyEnvironment(throwing),
    (error) => !String(error).includes(syntheticOpenAiKey),
  );
  assert.equal(openAiEnvironmentReadiness(openAiPrompts, {}), 'disabled');
  assert.equal(openAiEnvironmentReadiness(openAiPrompts, environment()), 'configuration-unavailable');
  assert.equal(
    openAiEnvironmentReadiness(openAiPrompts, { ...environment(), OPENAI_API_KEY: syntheticOpenAiKey }),
    'configured-not-activated',
  );
});

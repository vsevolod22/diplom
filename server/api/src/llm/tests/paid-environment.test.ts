import assert from 'node:assert/strict';
import test from 'node:test';
import { readModuleApiEnvironment } from '../moduleapi-environment.js';
import { MODULEAPI_MODEL } from '../moduleapi-policy.js';
import { readOpenAiEnvironment } from '../openai-environment.js';
import { OPENAI_MODEL } from '../openai-policy.js';

const prompts = { summary: 'Synthetic summary', chat: 'Synthetic chat' };

for (const [prefix, read, model, retention] of [
  ['OPENAI', readOpenAiEnvironment, OPENAI_MODEL, 'no-training'],
  ['MODULEAPI', readModuleApiEnvironment, MODULEAPI_MODEL, 'unknown'],
] as const) {
  test(`${prefix}: budget boundaries and short-circuit order before policy and concurrency`, () => {
    const fields = {
      ENABLED: 'true',
      MODEL: model,
      ROUTING_APPROVED: 'true',
      RETENTION: retention,
      MONETARY_LIMIT: 'capped',
      ACCOUNTING_REVISION: 'offline',
      REQUEST_BUDGET_MICROS: '1000000',
      USER_BUDGET_MICROS: '1000000',
      SCAN_BUDGET_MICROS: '1000000',
      POLICY_REVISION: 'offline',
      INPUT_PRICE_MICROS_PER_MILLION: '1000000',
      OUTPUT_PRICE_MICROS_PER_MILLION: '2000000',
      TIMEOUT_MS: '1000',
      REQUEST_BYTES: '65536',
      RESPONSE_BYTES: '8192',
      INPUT_TOKENS: '65536',
      OUTPUT_TOKENS: '256',
      FINDINGS: '1000',
      MAX_CONCURRENT: '8',
    };
    const order = Object.keys(fields).map((name) => `${prefix}_${name}`);
    const parse = (
      patch: Partial<Record<keyof typeof fields, string>>,
      last: keyof typeof fields = 'MAX_CONCURRENT',
    ) => {
      const reads: string[] = [];
      const values = Object.fromEntries(
        Object.entries({ ...fields, ...patch }).map(([name, value]) => [`${prefix}_${name}`, value] as const),
      );
      const env = new Proxy(values, {
        get(target, key: string) {
          reads.push(key);

          return target[key];
        },
      });
      const result = read(prompts, env);
      assert.deepEqual(reads, order.slice(0, order.indexOf(`${prefix}_${last}`) + 1));

      return result;
    };

    assert.equal(parse({})?.policy.requestBudgetMicros, 1_000_000);
    assert.equal(parse({ USER_BUDGET_MICROS: '1000001' }, 'USER_BUDGET_MICROS'), null);
    assert.equal(parse({ USER_BUDGET_MICROS: '999999' }, 'SCAN_BUDGET_MICROS'), null);
    assert.equal(parse({ SCAN_BUDGET_MICROS: '999999' }, 'SCAN_BUDGET_MICROS'), null);
    assert.equal(parse({ MONETARY_LIMIT: 'uncapped' }, 'REQUEST_BUDGET_MICROS'), null);
    assert.equal(parse({ TIMEOUT_MS: '90001' }, 'FINDINGS'), null);
    const legacy = parse(
      { MONETARY_LIMIT: undefined, ACCOUNTING_REVISION: undefined },
      prefix === 'OPENAI' ? 'MAX_CONCURRENT' : 'MONETARY_LIMIT',
    );

    if (prefix === 'OPENAI') {
      assert.ok(legacy);
      assert.equal(Object.hasOwn(legacy.policy, 'monetaryLimit'), false);
      assert.equal(Object.hasOwn(legacy, 'accountingRevision'), false);
    } else {
      assert.equal(legacy, null);
    }
  });
}

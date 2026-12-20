import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { HttpException } from '@nestjs/common';
import { OPENROUTER_ENDPOINT, OpenRouterProvider } from '../openrouter-provider.js';
import type { BodySendGuard, GuardedTransport } from '../openrouter-transport.js';
import { policyFromEnvironment, PUBLIC_FREE_MODEL, PUBLIC_FREE_PROVIDER } from '../policy.js';
import { prepareTranslation } from '../prepared-request.js';
import { quotaDenial, quotaPolicyFromEnvironment, quotaUnavailable } from '../quota-policy.js';
import { fakeKey, fixtureEnv, fixtureReport } from './fixtures.js';
import { FixtureQuotaLedger, quotaEnv } from './quota-fixtures.js';

const policy = policyFromEnvironment({
  ...fixtureEnv,
  LLM_FREE_ONLY: 'true',
  LLM_MODEL: PUBLIC_FREE_MODEL,
  LLM_PROVIDER_ALLOWLIST: PUBLIC_FREE_PROVIDER,
  LLM_RETENTION: 'no-training',
  LLM_REQUEST_BUDGET_USD: '0',
  LLM_INPUT_PRICE_PER_MILLION_USD: '0',
  LLM_OUTPUT_PRICE_PER_MILLION_USD: '0',
  LLM_REQUEST_PRICE_USD: '0',
})!;
const reply = { title: 'Ошибка памяти', description: null };
const prepared = prepareTranslation({ title: 'Memory error', description: null }, policy);

for (const mode of ['capped', 'uncapped'] as const) {
  test(`guarded translation accounts only exact, bounded wire costs (${mode})`, async (t) => {
    const quota = quotaPolicyFromEnvironment({
      ...quotaEnv,
      LLM_QUOTA_MONETARY_LIMIT: mode,
      LLM_QUOTA_OBSERVATION_COST_USD: undefined,
      LLM_QUOTA_OBSERVATION_COST_MICROS: '2',
      ...(mode === 'uncapped'
        ? {
            LLM_QUOTA_USER_COST_USD: undefined,
            LLM_QUOTA_SCAN_COST_USD: undefined,
            LLM_QUOTA_LIFETIME_USER_COST_MICROS: '10000000',
          }
        : {}),
    })!;
    const directory = mkdtempSync(join(realpathSync(tmpdir()), 'translation-cost-'));
    const ledger = new FixtureQuotaLedger(join(directory, 'llm-usage.sqlite'), quota);
    t.after(() => {
      ledger.close();
      rmSync(directory, { recursive: true, force: true });
    });
    t.mock.method(globalThis, 'fetch', () => assert.fail('no network in translation cost fixtures'));

    for (const [wireCost, expected] of [
      ['-0.000E+400', 'settled'],
      ['1e-324', 0],
      ['-1e-324', 0],
      ['2.00e-6', 2],
      ['3e-6', 3],
      ['1.000001', 1_000_001],
      ['2097.152', 2_097_152_000],
      ['2097.152001', 0],
      ['0.00000100000000000000001', 0],
      ['0.00000300000000000000001', 0],
      ['1e309', 0],
      ['"0"', 0],
    ] as const) {
      await t.test(wireCost, async () => {
        const { scanId, reportVersion } = fixtureReport;
        const binding = { subject: `owner-${wireCost}`, scanId, reportVersion };
        const attempt = ledger.reserveTranslation(binding, prepared, policy);
        let sends = 0,
          receipts = 0;
        const transport = Object.assign((async () => assert.fail('unguarded transport')) as typeof fetch, {
          async sendGuarded(url: string, init: RequestInit, guard: BodySendGuard) {
            assert.equal(url, OPENROUTER_ENDPOINT);
            assert.equal(JSON.parse(String(init.body)).provider.allow_fallbacks, false);
            guard(() => {
              sends++;
            });
            // A decoy and an escaped key ensure the effective usage.cost token is used.
            const choices = [
              { finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(reply) } },
            ];

            return new Response(
              `{"model":${JSON.stringify(policy.model)},"cost":1e-324,"usage":{"cost":0,"prompt_tokens":500,
            "completion_tokens":12,"c\\u006fst":${wireCost}},"choices":${JSON.stringify(choices)}}`,
              { headers: { 'content-type': 'application/json' } },
            );
          },
        }) as GuardedTransport;
        const result = new OpenRouterProvider(fakeKey, transport).generateGuarded(
          prepared,
          policy,
          new AbortController().signal,
          {
            policy: quota,
            observe: (usage) => {
              receipts++;

              if (!attempt.observe(usage)) {
                throw quotaUnavailable();
              }
            },
          },
          (send) => {
            assert.ok(attempt.dispatch());
            send();
          },
        );

        if (expected === 'settled') {
          assert.deepEqual(await result, reply);
        } else {
          await assert.rejects(
            result,
            (error) =>
              error instanceof HttpException &&
              (error.getResponse() as { errorCode?: string }).errorCode === 'LLM_PROVIDER_UNAVAILABLE',
          );
        }

        assert.equal(sends, 1);
        assert.equal(receipts, 1);
        assert.equal(attempt.release(), false);
        const snapshot = ledger.snapshot(binding.subject, scanId);
        for (const scope of [snapshot.user, snapshot.scan]) {
          assert.deepEqual(
            scope.used,
            expected === 'settled'
              ? { input: 500, output: 12, costMicros: 0 }
              : { input: 0, output: 0, costMicros: 0 },
          );
          assert.deepEqual(
            scope.held,
            expected === 'settled'
              ? { input: 0, output: 0, costMicros: 0 }
              : { ...prepared.reserve, costMicros: expected },
          );
        }

        if (mode === 'uncapped') {
          assert.equal(snapshot.lifetimeBudget?.heldMicros, expected === 'settled' ? 0 : expected);
        }

        if (expected !== 'settled') {
          assert.equal(snapshot.reason, 'policy_fault');
          assert.throws(
            () => ledger.reserveTranslation(binding, prepared, policy),
            (error) => quotaDenial(error)?.status === 'policy_fault',
          );
        }
      });
    }
  });
}

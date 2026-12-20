import 'reflect-metadata';
import assert from 'node:assert/strict';
import test, { before, after, mock } from 'node:test';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import net from 'node:net';
import Database from 'better-sqlite3';
import { createOpenAiPolicy } from '../openai-policy.js';
import {
  createOpenAiAccountingPolicy,
  createOpenAiQuotaContext,
  OPENAI_COST_BASIS,
} from '../openai-accounting.js';
import { createModuleApiPolicy, MODULEAPI_MODEL } from '../moduleapi-policy.js';
import {
  createModuleApiAccountingPolicy,
  createModuleApiQuotaContext,
  MODULEAPI_BILLING,
  MODULEAPI_COST_BASIS,
} from '../moduleapi-accounting.js';
import { prepareOpenAiSummary } from '../openai-prepared-request.js';
import { prepareModuleApiSummary } from '../moduleapi-prepared-request.js';
import { observeOpenAiUsage } from '../openai-usage.js';
import { observeModuleApiUsage } from '../moduleapi-usage.js';
import { QuotaLedger } from '../quota-ledger.js';
import { DAY, quotaPolicyFromEnvironment } from '../quota-policy.js';
import { openRouterRuntime } from '../provider-runtime.js';
import { OpenRouterProvider, OPENROUTER_ENDPOINT } from '../openrouter-provider.js';
import type { BodySendGuard, GuardedTransport } from '../openrouter-transport.js';
import { policyFromEnvironment, PUBLIC_FREE_MODEL, PUBLIC_FREE_PROVIDER } from '../policy.js';
import { openAiSettings, openAiPrompts, openAiReport } from './openai-core.fixture.js';
import { fixtureEnv, fakeKey, envelope, fixtureReport } from './fixtures.js';
import { quotaEnv } from './quota-fixtures.js';

let ambient: NodeJS.ProcessEnv;
before(() => {
  ambient = process.env;
  process.env = {};
  const denied = () => {
    throw Error('release-final accounting forbids network');
  };
  mock.method(net.Socket.prototype, 'connect', denied);
  mock.method(net.Server.prototype, 'listen', denied);
  mock.method(globalThis, 'fetch', denied);
});
after(() => {
  process.env = ambient;
});
const quota = quotaPolicyFromEnvironment({
  ...quotaEnv,
  LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
  LLM_QUOTA_USER_COST_USD: undefined,
  LLM_QUOTA_SCAN_COST_USD: undefined,
  LLM_QUOTA_OBSERVATION_COST_USD: undefined,
  LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
  LLM_QUOTA_LIFETIME_USER_COST_MICROS: '5000000',
})!;
function contracts(revision = 'release-final-8c2e') {
  const settings = {
    ...openAiSettings,
    revision,
    monetaryLimit: 'uncapped',
    requestBudgetMicros: null,
    inputPriceMicrosPerMillion: 1,
    outputPriceMicrosPerMillion: 999_999_000,
    outputTokens: 1000,
  };
  const direct = createOpenAiPolicy(settings, openAiPrompts)!;
  const module = createModuleApiPolicy(
    { ...settings, model: MODULEAPI_MODEL, retention: 'unknown' },
    openAiPrompts,
  )!;
  const base = { enabled: true, revision, monetaryLimit: 'uncapped', quotaPolicyVersion: quota.version };
  const a = createOpenAiAccountingPolicy(
    {
      ...base,
      providerPolicyVersion: direct.version,
      billing: 'text-tokens-only-no-additional-fees',
      costBasis: OPENAI_COST_BASIS,
    },
    direct,
    quota,
  )!;
  const b = createModuleApiAccountingPolicy(
    {
      ...base,
      providerPolicyVersion: module.version,
      billing: MODULEAPI_BILLING,
      costBasis: MODULEAPI_COST_BASIS,
    },
    module,
    quota,
  )!;
  assert.ok(a && b);
  const oldRequest = prepareOpenAiSummary(openAiReport, direct),
    newRequest = prepareModuleApiSummary(openAiReport, module);
  const binding = (policyVersion: string, requestHash: string) => ({
    subject: 'release-final-owner',
    scanId: openAiReport.scanId,
    reportVersion: openAiReport.reportVersion,
    policyVersion,
    requestHash,
  });
  const old = createOpenAiQuotaContext(binding(direct.version, oldRequest.hash), oldRequest, direct, a);
  const current = createModuleApiQuotaContext(
    binding(module.version, newRequest.hash),
    newRequest,
    module,
    b,
  );

  return { direct, module, old, current };
}

function fixture(policy = quota) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'release-final-accounting-8c2e-'))),
    path = join(dir, 'llm-usage.sqlite');
  let now = 40 * DAY,
    ledger = new QuotaLedger(path, policy, () => now, true);

  return {
    get ledger() {
      return ledger;
    },
    time(value: number) {
      now = value;
    },
    reopen() {
      ledger.close();
      ledger = new QuotaLedger(path, policy, () => now);
    },
    rows() {
      const db = new Database(path, { readonly: true });
      try {
        return db.prepare('SELECT * FROM quota_attempt ORDER BY rowid').all();
      } finally {
        db.close();
      }
    },
    close() {
      ledger.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

const directUsage = (c: ReturnType<typeof contracts>) =>
  observeOpenAiUsage(
    { prompt_tokens: c.old.reserve.input, completion_tokens: 1000, total_tokens: c.old.reserve.input + 1000 },
    c.old.reserve,
    c.direct,
  );
const moduleUsage = (c: ReturnType<typeof contracts>, output = 1000) =>
  observeModuleApiUsage(
    {
      prompt_tokens: c.current.reserve.input,
      completion_tokens: output,
      total_tokens: c.current.reserve.input + output,
    },
    c.current.reserve,
    c.module,
  );

test('release-final: UNKNOWN/expired reserve and settled OpenAI cost survive 30 days, reopen, provider/policy switch and shared $5 exhaustion', () => {
  const c = contracts(),
    f = fixture();
  try {
    assert.equal(c.old.reserve.costMicros, 1_000_000);
    assert.equal(c.current.reserve.costMicros, 1_000_000);
    const settled = f.ledger.reserveOpenAi(c.old),
      unknown = f.ledger.reserveOpenAi(c.old),
      reserved = f.ledger.reserveOpenAi(c.old);
    assert.equal(f.ledger.dispatchOpenAi(settled, c.old), true);
    assert.equal(f.ledger.observeOpenAi(settled, c.old, directUsage(c)), true);
    assert.equal(f.ledger.dispatchOpenAi(unknown, c.old), true);
    assert.equal(
      f.ledger.observeOpenAi(unknown, c.old, observeOpenAiUsage(undefined, c.old.reserve, c.direct)),
      false,
    );
    const historical = f.rows();
    f.time(70 * DAY);
    f.reopen();
    const switched = contracts('release-final-provider-rotation');
    assert.deepEqual(f.ledger.snapshotModuleApi(switched.current).lifetimeBudget, {
      limitMicros: 5_000_000,
      usedMicros: 1_000_000,
      heldMicros: 2_000_000,
      remainingMicros: 2_000_000,
    });
    const id = f.ledger.reserveModuleApi(switched.current);
    assert.equal(f.ledger.dispatchModuleApi(id, switched.current), true);
    assert.equal(f.ledger.observeModuleApi(id, switched.current, moduleUsage(switched)), true);
    f.ledger.reserveModuleApi(switched.current);
    assert.throws(() => f.ledger.reserveOpenAi(c.old));
    assert.throws(() => f.ledger.reserveModuleApi(switched.current));
    assert.deepEqual(f.ledger.snapshotModuleApi(switched.current).lifetimeBudget, {
      limitMicros: 5_000_000,
      usedMicros: 2_000_000,
      heldMicros: 3_000_000,
      remainingMicros: 0,
    });
    assert.deepEqual(f.rows().slice(0, 3), historical);
    assert.equal(f.ledger.releaseOpenAi(unknown, c.old), false);
    assert.equal(f.ledger.releaseModuleApi(reserved, switched.current), false);
    assert.equal(f.ledger.release(unknown), false);
    assert.equal(f.ledger.dispatch(unknown), false);
    assert.equal(f.ledger.observe(unknown, { normal: true, input: 0, output: 0, costMicros: 0 }), false);
    f.reopen();
    assert.deepEqual(f.rows().slice(0, 3), historical);
  } finally {
    f.close();
  }
});

test('release-final: reconstructed receipt is idempotent, conflicts/forged zero/foreign provenance refuse without double debit', () => {
  const c = contracts(),
    f = fixture();
  try {
    const id = f.ledger.reserveModuleApi(c.current);
    assert.equal(f.ledger.dispatchModuleApi(id, c.current), true);
    assert.equal(f.ledger.observeModuleApi(id, c.current, moduleUsage(c)), true);
    f.reopen();
    const rebuilt = contracts();
    assert.equal(f.ledger.observeModuleApi(id, rebuilt.current, moduleUsage(rebuilt)), true);
    assert.equal(f.ledger.observeModuleApi(id, rebuilt.current, moduleUsage(rebuilt, 999)), false);
    assert.throws(() =>
      f.ledger.observeModuleApi(id, rebuilt.current, { ...moduleUsage(rebuilt), costMicros: 0 }),
    );
    assert.throws(() => f.ledger.reserveModuleApi({ ...rebuilt.current }));
    assert.throws(() =>
      f.ledger.observeModuleApi(
        id,
        rebuilt.current,
        directUsage(c) as unknown as ReturnType<typeof moduleUsage>,
      ),
    );
    assert.equal(f.ledger.observeOpenAi(id, c.old, directUsage(c)), false);
    assert.equal(f.ledger.snapshotModuleApi(rebuilt.current).lifetimeBudget!.usedMicros, 1_000_000);
    assert.equal(f.rows().length, 1);
  } finally {
    f.close();
  }
});

test('release-final: malformed usage is UNKNOWN, known overage remains durable policy fault across providers', () => {
  const c = contracts(),
    f = fixture();
  try {
    for (const raw of [
      undefined,
      null,
      {},
      { prompt_tokens: 20 },
      { prompt_tokens: -1, completion_tokens: 3 },
      { prompt_tokens: 20, completion_tokens: 10, total_tokens: 31 },
    ]) {
      const usage = observeModuleApiUsage(raw, c.current.reserve, c.module);
      assert.equal(usage.normal, false);
      assert.equal(usage.costMicros, undefined);
    }
    const id = f.ledger.reserveModuleApi(c.current);
    assert.equal(f.ledger.dispatchModuleApi(id, c.current), true);
    const overage = moduleUsage(c, 1001);
    assert.equal(overage.normal, false);
    assert.ok(overage.costMicros! > 1_000_000);
    assert.equal(f.ledger.observeModuleApi(id, c.current, overage), false);
    f.time(70 * DAY);
    f.reopen();
    assert.equal(f.ledger.snapshotOpenAi(c.old).reason, 'policy_fault');
    assert.equal(f.ledger.snapshotModuleApi(c.current).lifetimeBudget!.heldMicros, overage.costMicros);
    assert.equal(f.ledger.observeModuleApi(id, c.current, moduleUsage(c)), false);
    assert.equal(f.ledger.releaseModuleApi(id, c.current), false);
    assert.throws(() => f.ledger.reserveOpenAi(c.old));
  } finally {
    f.close();
  }
});

for (const mode of ['valid', 'wrong-model', 'paid-cost', 'missing-cost', 'redirect'] as const) {
  test(`release-final: OpenRouter public Dots/Atlas ${mode}, guarded accounting and no retry/fallback`, async () => {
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
    assert.ok(policy);
    const f = fixture(quotaPolicyFromEnvironment(quotaEnv)!);
    let sends = 0,
      observed = 0;
    try {
      const remote = async (endpoint: string, init: RequestInit) => {
        sends++;
        assert.equal(endpoint, OPENROUTER_ENDPOINT);
        assert.equal(f.rows().length, 1);
        assert.equal((f.rows()[0] as { state: string }).state, 'dispatched');
        const wire = JSON.parse(String(init.body));
        assert.equal(wire.model, PUBLIC_FREE_MODEL);
        assert.deepEqual(wire.provider.only, [PUBLIC_FREE_PROVIDER]);
        assert.equal(wire.provider.allow_fallbacks, false);
        assert.equal(wire.provider.data_collection, 'deny');
        assert.deepEqual(wire.provider.max_price, { prompt: 0, completion: 0, request: 0 });
        assert.doesNotMatch(String(init.body), /synthetic_openai|synthetic_moduleapi|Bearer/);

        if (mode === 'redirect') {
          return new Response('PRIVATE', { status: 302, headers: { location: 'https://forbidden.invalid' } });
        }

        return new Response(
          JSON.stringify({
            ...envelope(),
            model: mode === 'wrong-model' ? 'foreign/model' : PUBLIC_FREE_MODEL,
            usage: {
              prompt_tokens: 500,
              completion_tokens: 32,
              ...(mode === 'missing-cost' ? {} : { cost: mode === 'paid-cost' ? 0.001 : 0 }),
            },
          }),
          { headers: { 'content-type': 'application/json' } },
        );
      };
      const transport: GuardedTransport = Object.assign(
        (() => assert.fail('unguarded OpenRouter dispatch')) as unknown as typeof fetch,
        {
          async sendGuarded(endpoint: string, init: RequestInit, guard: BodySendGuard) {
            assert.equal((f.rows()[0] as { state: string }).state, 'reserved');
            let reply: Promise<Response> | undefined;
            guard(() => {
              reply = remote(endpoint, init);
            });
            assert.ok(reply, 'the synchronous durable dispatch guard must invoke send exactly once');

            return reply;
          },
        },
      );
      const provider = new OpenRouterProvider(fakeKey, transport);
      const runtime = openRouterRuntime(policy, () => provider),
        operation = runtime.prepareSummary(fixtureReport);
      const attempt = operation.reserveAttempt(f.ledger, {
        subject: 'router-owner',
        scanId: fixtureReport.scanId,
        reportVersion: fixtureReport.reportVersion,
        policyVersion: policy.version,
        requestHash: operation.hash,
      });
      const pending = attempt.generate(
        new AbortController().signal,
        (action) => action(),
        (receipt) => {
          observed++;
          assert.equal(receipt.costMicros, 0);
          assert.equal(receipt.source, 'server-validated-provider-reported-not-invoice');
        },
      );

      if (mode === 'valid') {
        assert.equal((await pending).hypotheses.length, 1);
        assert.equal(observed, 1);
      } else {
        await assert.rejects(pending);
      }

      attempt.release();
      assert.equal(sends, 1);
      const before = f.rows();
      f.reopen();
      assert.deepEqual(f.rows(), before);
      // Known tokens without cost are a partial observation: quota-ledger.ts:503–510
      // retains the conservative vector as fault, never a normal zero-cost receipt.
      assert.equal(
        (before[0] as { state: string }).state,
        mode === 'valid'
          ? 'settled'
          : mode === 'paid-cost' || mode === 'missing-cost'
            ? 'fault'
            : 'dispatched',
      );

      if (mode !== 'valid') {
        assert.equal(observed, 0);
      }
    } finally {
      f.close();
    }
  });
}

import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createOpenAiPolicy } from '../openai-policy.js';
import {
  createOpenAiAccountingPolicy,
  createOpenAiQuotaContext,
  OPENAI_COST_BASIS,
} from '../openai-accounting.js';
import { prepareOpenAiSummary } from '../openai-prepared-request.js';
import { observeOpenAiUsage, openAiReserve } from '../openai-usage.js';
import { DAY, quotaPolicyFromEnvironment, type QuotaPolicy } from '../quota-policy.js';
import { QuotaLedger } from '../quota-ledger.js';
import { openAiSettings, openAiPrompts, openAiReport } from './openai-core.fixture.js';
import { quotaEnv } from './quota-fixtures.js';

const settings = {
  ...openAiSettings,
  monetaryLimit: 'uncapped',
  requestBudgetMicros: null,
  inputPriceMicrosPerMillion: 1_000_000_000,
  outputPriceMicrosPerMillion: 1_000_000_000,
};
const environment = {
  ...quotaEnv,
  LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
  LLM_QUOTA_USER_COST_USD: undefined,
  LLM_QUOTA_SCAN_COST_USD: undefined,
  LLM_QUOTA_OBSERVATION_COST_USD: undefined,
  LLM_QUOTA_OBSERVATION_COST_MICROS: '65792000',
  LLM_QUOTA_USER_INPUT: '1000000',
  LLM_QUOTA_SCAN_INPUT: '1000000',
};
function contract() {
  const provider = createOpenAiPolicy(settings, openAiPrompts)!;
  const quota = quotaPolicyFromEnvironment(environment)!;
  assert.ok(provider);
  assert.ok(quota);
  const config = {
    enabled: true,
    revision: 'independent-uncapped',
    monetaryLimit: 'uncapped',
    providerPolicyVersion: provider.version,
    quotaPolicyVersion: quota.version,
    billing: 'text-tokens-only-no-additional-fees',
    costBasis: OPENAI_COST_BASIS,
  };
  const approval = createOpenAiAccountingPolicy(config, provider, quota);
  assert.ok(approval);
  const request = prepareOpenAiSummary(openAiReport, provider);
  const binding = {
    subject: 'uncapped-owner',
    scanId: openAiReport.scanId,
    reportVersion: openAiReport.reportVersion,
    policyVersion: provider.version,
    requestHash: request.hash,
  };
  const context = createOpenAiQuotaContext(binding, request, provider, approval);

  return { provider, quota, config, request, binding, context };
}

function storage() {
  const c = contract(),
    dir = mkdtempSync(join(tmpdir(), 'openai-uncapped-'));
  const path = join(dir, 'llm-usage.sqlite');
  let now = DAY - 1000,
    ledger = new QuotaLedger(path, c.quota, () => now, true);

  return {
    ...c,
    get ledger() {
      return ledger;
    },
    time(value: number) {
      now = value;
    },
    reopen(policy: QuotaPolicy = c.quota) {
      ledger.close();
      ledger = new QuotaLedger(path, policy, () => now);
    },
    close() {
      ledger.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('P2 combined total above individual ceiling preserves exact known overage counts and cost', () => {
  const c = contract();
  const usage = observeOpenAiUsage(
    { prompt_tokens: 600_000, completion_tokens: 600_000, total_tokens: 1_200_000 },
    c.context.reserve,
    c.provider,
  );
  assert.deepEqual(usage, {
    normal: false,
    input: 600_000,
    output: 600_000,
    costMicros: 1_200_000_000,
    source: 'server-estimated-configured-rates-not-invoice',
  });
});

test('P2 combined total overage persists known liability floor across restart and denies further admission', () => {
  const f = storage();
  try {
    const id = f.ledger.reserveOpenAi(f.context);
    assert.equal(f.ledger.dispatchOpenAi(id, f.context), true);
    const usage = observeOpenAiUsage(
      { prompt_tokens: 600_000, completion_tokens: 600_000, total_tokens: 1_200_000 },
      f.context.reserve,
      f.provider,
    );
    assert.equal(f.ledger.observeOpenAi(id, f.context, usage), false);
    f.reopen();
    const view = f.ledger.snapshotOpenAi(f.context);
    assert.equal(view.reason, 'policy_fault');
    for (const scope of [view.user, view.scan]) {
      assert.deepEqual(scope.held, { input: 600_000, output: 600_000, costMicros: 1_200_000_000 });
      assert.deepEqual(scope.used, { input: 0, output: 0, costMicros: 0 });
      assert.equal(scope.remaining.costMicros, null);
    }
    assert.equal(view.admission.status, 'policy_fault');
    assert.throws(() => f.ledger.reserveOpenAi(f.context));
    assert.equal(f.ledger.releaseOpenAi(id, f.context), false);
    assert.equal(f.ledger.observeOpenAi(id, f.context, usage), false);
  } finally {
    f.close();
  }
});

test('uncapped requires exact null request budget and all three matching explicit modes, never absence or zero', () => {
  const c = contract();
  assert.equal(c.provider.requestBudgetMicros, null);
  assert.equal(c.context.accounting.requestBudgetMicros, null);
  assert.equal(c.context.accounting.monetaryLimit, 'uncapped');
  for (const budget of [undefined, 0, 1, 'null', Infinity]) {
    assert.equal(createOpenAiPolicy({ ...settings, requestBudgetMicros: budget }, openAiPrompts), null);
  }
  const missing: Partial<typeof settings> = { ...settings };
  delete missing.requestBudgetMicros;
  assert.equal(createOpenAiPolicy(missing, openAiPrompts), null);
  for (const mode of [undefined, 'capped', null, 'unlimited']) {
    assert.equal(createOpenAiPolicy({ ...settings, monetaryLimit: mode }, openAiPrompts), null);
    assert.equal(
      createOpenAiAccountingPolicy({ ...c.config, monetaryLimit: mode }, c.provider, c.quota),
      null,
    );
  }
  const noMode: Partial<typeof c.config> = { ...c.config };
  delete noMode.monetaryLimit;
  assert.equal(createOpenAiAccountingPolicy(noMode, c.provider, c.quota), null);
  for (const cost of ['0', '', 'null', '1']) {
    assert.equal(quotaPolicyFromEnvironment({ ...environment, LLM_QUOTA_USER_COST_USD: cost }), null);
    assert.equal(quotaPolicyFromEnvironment({ ...environment, LLM_QUOTA_SCAN_COST_USD: cost }), null);
  }
  for (const bound of [undefined, '0', '2097152001']) {
    assert.equal(
      quotaPolicyFromEnvironment({ ...environment, LLM_QUOTA_OBSERVATION_COST_MICROS: bound }),
      null,
    );
  }
  const cappedQuota = quotaPolicyFromEnvironment({
    ...quotaEnv,
    LLM_QUOTA_USER_COST_USD: '1',
    LLM_QUOTA_SCAN_COST_USD: '1',
  })!;
  assert.equal(
    createOpenAiAccountingPolicy(
      { ...c.config, quotaPolicyVersion: cappedQuota.version },
      c.provider,
      cappedQuota,
    ),
    null,
  );
  assert.throws(() => openAiReserve(c.provider.inputTokens + 1, c.provider));
});

test('uncapped nullable snapshots retain numeric spend; cumulative spend exceeds observation ceiling while finite tokens stop admission', () => {
  const f = storage();
  try {
    const count = Math.floor(f.quota.scan.output / f.context.reserve.output);
    assert.ok(count > 1);
    for (let i = 0; i < count; i++) {
      f.ledger.reserveOpenAi(f.context);
    }
    const view = f.ledger.snapshotOpenAi(f.context);
    assert.equal(view.monetaryLimit, 'uncapped');
    for (const scope of [view.user, view.scan]) {
      assert.equal(scope.limits.costMicros, null);
      assert.equal(scope.remaining.costMicros, null);
      assert.equal(scope.held.costMicros, count * f.context.reserve.costMicros);
      assert.equal(scope.remaining.output, scope.limits.output - count * f.context.reserve.output);
    }
    assert.ok(view.scan.held.costMicros > f.quota.observationCostMicros);
    assert.equal(view.admission.status, 'insufficient');
    assert.ok(view.signals.every((signal) => signal.dimension !== 'costMicros'));
    assert.throws(() => f.ledger.reserveOpenAi(f.context));
    const json = JSON.parse(JSON.stringify(view));
    assert.equal(json.scan.remaining.costMicros, null);
    assert.equal(typeof json.scan.held.costMicros, 'number');
  } finally {
    f.close();
  }
});

test('uncapped does not widen free reserve/snapshot/writers; known paid spend settles above one dollar', () => {
  const f = storage();
  try {
    const free = { input: 100, output: 100, costMicros: 0 };
    assert.throws(() => f.ledger.reserve(f.binding, free));
    assert.throws(() => f.ledger.snapshot(f.binding.subject, f.binding.scanId, free));
    const id = f.ledger.reserveOpenAi(f.context);
    assert.equal(f.ledger.dispatch(id), false);
    assert.equal(f.ledger.release(id), false);
    assert.equal(f.ledger.observe(id, { normal: true, input: 1, output: 0, costMicros: 0 }), false);
    assert.equal(f.ledger.dispatchOpenAi(id, f.context), true);
    const usage = observeOpenAiUsage(
      {
        prompt_tokens: f.context.reserve.input,
        completion_tokens: 256,
        total_tokens: f.context.reserve.input + 256,
      },
      f.context.reserve,
      f.provider,
    );
    assert.ok(usage.costMicros! > 1_000_000);
    assert.equal(usage.normal, true);
    assert.equal(f.ledger.observeOpenAi(id, f.context, usage), true);
    assert.equal(f.ledger.snapshotOpenAi(f.context).scan.used.costMicros, usage.costMicros);
    assert.equal(f.ledger.snapshotOpenAi(f.context).scan.remaining.costMicros, null);
  } finally {
    f.close();
  }
});

test('uncapped unknown survives restart and switch to capped/free; original window and pricing govern settlement/replay', () => {
  const f = storage();
  try {
    const id = f.ledger.reserveOpenAi(f.context);
    assert.equal(f.ledger.dispatchOpenAi(id, f.context), true);
    const unknown = observeOpenAiUsage(undefined, f.context.reserve, f.provider);
    assert.equal(unknown.costMicros, undefined);
    assert.equal(f.ledger.observeOpenAi(id, f.context, unknown), false);
    f.time(DAY + 1000);
    const capped = quotaPolicyFromEnvironment(quotaEnv)!;
    f.reopen(capped);
    const view = f.ledger.snapshot(f.binding.subject, f.binding.scanId);
    assert.deepEqual(view.scan.carried, f.context.reserve);
    assert.equal(view.scan.remaining.costMicros, 0);
    const freeId = f.ledger.reserve(f.binding, { input: 1, output: 1, costMicros: 0 });
    assert.equal(f.ledger.release(freeId), true);
    assert.deepEqual(f.ledger.snapshot(f.binding.subject, f.binding.scanId).scan.carried, f.context.reserve);
    const restored = contract();
    assert.equal(restored.provider.version, f.provider.version);
    const usage = observeOpenAiUsage(
      { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
      restored.context.reserve,
      restored.provider,
    );
    assert.equal(f.ledger.observeOpenAi(id, restored.context, usage), true);
    assert.equal(f.ledger.observeOpenAi(id, restored.context, usage), true);
    assert.equal(
      f.ledger.observeOpenAi(
        id,
        restored.context,
        observeOpenAiUsage(
          { prompt_tokens: 21, completion_tokens: 10, total_tokens: 31 },
          restored.context.reserve,
          restored.provider,
        ),
      ),
      false,
    );
    assert.deepEqual(f.ledger.snapshot(f.binding.subject, f.binding.scanId).scan.carried, {
      input: 0,
      output: 0,
      costMicros: 0,
    });
    assert.deepEqual(f.ledger.snapshot(f.binding.subject, f.binding.scanId).scan.used, {
      input: 0,
      output: 0,
      costMicros: 0,
    });
    f.reopen();
    assert.equal(f.ledger.observeOpenAi(id, restored.context, usage), true);
    assert.equal(f.ledger.snapshotOpenAi(f.context).scan.remaining.costMicros, null);
  } finally {
    f.close();
  }
});

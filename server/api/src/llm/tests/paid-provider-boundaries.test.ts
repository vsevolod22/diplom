import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { ServiceUnavailableException } from '@nestjs/common';
import { reportBinding } from '../history-contract.js';
import { chatContentDiagnostic, diagnostic } from '../provider-diagnostic.js';
import { ModuleApiRuntimeResolver, OpenAiRuntimeResolver } from '../provider-runtime.js';
import { ModuleApiProvider } from '../moduleapi-provider.js';
import { OpenAiProvider } from '../openai-provider.js';
import {
  bindModuleApiAccounting,
  checkedModuleApiQuotaContext,
  createModuleApiAccountingPolicy,
  createModuleApiQuotaContext,
} from '../moduleapi-accounting.js';
import {
  bindOpenAiAccounting,
  checkedOpenAiQuotaContext,
  createOpenAiAccountingPolicy,
  createOpenAiQuotaContext,
} from '../openai-accounting.js';
import { QuotaLedger } from '../quota-ledger.js';
import { quotaPolicyFromEnvironment } from '../quota-policy.js';
import {
  checkedModuleApiPrepared,
  prepareModuleApiChat,
  validateModuleApiPreparedReply,
} from '../moduleapi-prepared-request.js';
import {
  checkedOpenAiPrepared,
  prepareOpenAiChat,
  validateOpenAiPreparedReply,
} from '../openai-prepared-request.js';
import { checkedModuleApiUsage, moduleApiReserve, observeModuleApiUsage } from '../moduleapi-usage.js';
import { checkedOpenAiUsage, openAiReserve, observeOpenAiUsage } from '../openai-usage.js';
import {
  moduleApiBackendConfiguration,
  moduleApiBackendKey,
  moduleApiBackendQuota,
} from './moduleapi-backend.fixture.js';
import {
  makeOpenAiPolicy,
  openAiHistory,
  openAiReply,
  openAiReport,
  syntheticOpenAiKey,
} from './openai-core.fixture.js';
import { quotaEnv } from './quota-fixtures.js';

const direct = makeOpenAiPolicy({ monetaryLimit: 'uncapped', requestBudgetMicros: null });
const gateway = moduleApiBackendConfiguration().policy;
const unavailable = (error: unknown) =>
  error instanceof ServiceUnavailableException &&
  (error.getResponse() as { errorCode?: string }).errorCode === 'LLM_CONFIGURATION_UNAVAILABLE';

test('inspection reads quota only after configuration and keeps the last approved snapshot through outages', () => {
  const calls: string[] = [];
  let configured = false;
  let quotaReady = false;
  const options = {
    environment: () => assert.fail('injected configuration and quota must suffice'),
    quotaPolicy() {
      calls.push('quota');

      return quotaReady ? moduleApiBackendQuota : null;
    },
    configuration() {
      calls.push('openai');

      return configured ? { ...moduleApiBackendConfiguration(), policy: direct } : null;
    },
    moduleApiConfiguration() {
      calls.push('moduleapi');

      return configured ? moduleApiBackendConfiguration() : null;
    },
    credential: () => assert.fail('metadata must not load a key'),
    moduleApiCredential: () => assert.fail('metadata must not load a key'),
  };
  for (const [provider, resolver] of [
    ['openai', new OpenAiRuntimeResolver(options)],
    ['moduleapi', new ModuleApiRuntimeResolver(options)],
  ] as const) {
    configured = false;
    quotaReady = true;
    assert.deepEqual(resolver.inspect(), { configuration: null, runtime: null });
    assert.deepEqual(calls.splice(0), [provider]);

    configured = true;
    const snapshot = resolver.inspect();
    assert.ok(snapshot.runtime);
    assert.ok(Object.isFrozen(snapshot));
    quotaReady = false;
    const outage = resolver.inspect();
    assert.ok(outage.configuration);
    assert.equal(outage.runtime, null);
    quotaReady = true;
    assert.equal(resolver.inspect(), snapshot);
    assert.deepEqual(calls.splice(0), [provider, 'quota', provider, 'quota', provider, 'quota']);
  }
});

test('the same report, history and prompts grant no authority to reuse a prepared request across providers', () => {
  const first = prepareOpenAiChat(openAiHistory, direct);
  const second = prepareModuleApiChat(openAiHistory, gateway);
  checkedOpenAiPrepared(first, direct);
  checkedModuleApiPrepared(second, gateway);
  assert.throws(() => checkedOpenAiPrepared(second, direct), unavailable);
  assert.throws(() => checkedModuleApiPrepared(first, gateway), unavailable);
  assert.throws(() => validateOpenAiPreparedReply(second, direct, openAiReply('chat')), unavailable);
  assert.throws(() => validateModuleApiPreparedReply(first, gateway, openAiReply('chat')), unavailable);
});

test('pre-abort leaves a request unused while a refused reservation consumes exactly one attempt', async () => {
  const transport = { sendGuarded: () => assert.fail('transport must stay closed') };
  const guard = () => assert.fail('dispatch must not begin');
  for (const [provider, request] of [
    [new OpenAiProvider(direct, syntheticOpenAiKey, transport), prepareOpenAiChat(openAiHistory, direct)],
    [
      new ModuleApiProvider(gateway, moduleApiBackendKey, transport),
      prepareModuleApiChat(openAiHistory, gateway),
    ],
  ] as const) {
    let reservations = 0;
    const accounting = {
      assertReserved() {
        reservations++;

        return false;
      },
      observe: () => assert.fail('no usage before dispatch'),
    };
    for (const [signal, phase, reason, calls] of [
      [AbortSignal.abort(), 'caller_abort', 'aborted', 0],
      [new AbortController().signal, 'accounting', 'rejected', 1],
      [new AbortController().signal, 'request', 'rejected', 1],
    ] as const) {
      await assert.rejects(provider.generate(request, signal, accounting, guard), (error) => {
        assert.deepEqual(diagnostic(error), { phase, reason });

        return true;
      });
      assert.equal(reservations, calls);
    }
  }
});

function accountingContexts() {
  const legacy = makeOpenAiPolicy();
  const quota = quotaPolicyFromEnvironment({
    ...quotaEnv,
    LLM_QUOTA_USER_COST_USD: '1',
    LLM_QUOTA_SCAN_COST_USD: '1',
  });
  assert.ok(quota);
  const settings = {
    enabled: true,
    revision: 'offline',
    providerPolicyVersion: legacy.version,
    quotaPolicyVersion: quota.version,
    billing: 'text-tokens-only-no-additional-fees',
    costBasis: 'server-estimated-configured-rates-not-invoice',
  };
  const explicit = {
    ...settings,
    providerPolicyVersion: gateway.version,
    quotaPolicyVersion: moduleApiBackendQuota.version,
    billing: 'estimate-only-effective-tariff-not-verified',
    costBasis: 'moduleapi-server-estimated-configured-rates-not-invoice',
    monetaryLimit: 'uncapped',
  };
  const first = createOpenAiAccountingPolicy(settings, legacy, quota);
  const second = createModuleApiAccountingPolicy(explicit, gateway, moduleApiBackendQuota);
  assert.ok(first && second);
  const binding = {
    subject: 'offline',
    scanId: openAiReport.scanId,
    reportVersion: openAiReport.reportVersion,
  };
  const a = prepareOpenAiChat(openAiHistory, legacy);
  const b = prepareModuleApiChat(openAiHistory, gateway);
  const original = createOpenAiQuotaContext(
    { ...binding, policyVersion: legacy.version, requestHash: a.hash },
    a,
    legacy,
    first,
  );
  const proxied = createModuleApiQuotaContext(
    { ...binding, policyVersion: gateway.version, requestHash: b.hash },
    b,
    gateway,
    second,
  );

  return { legacy, settings, explicit, first, second, original, proxied };
}

test('legacy and explicit accounting versions preserve their serialized fields and separate authorities', () => {
  const { legacy, settings, explicit, first, second, original, proxied } = accountingContexts();
  const version = (contract: string, fields: object) =>
    createHash('sha256')
      .update(JSON.stringify({ contract, ...fields }))
      .digest('hex');
  assert.equal(first.version, version('openai-quota-estimate-v1', settings));
  assert.equal(second.version, version('moduleapi-quota-estimate-v1', explicit));
  assert.equal(Object.hasOwn(original.accounting, 'monetaryLimit'), false);
  assert.equal(proxied.accounting.monetaryLimit, 'uncapped');
  assert.equal(checkedOpenAiQuotaContext(original).provider, legacy);
  assert.equal(checkedModuleApiQuotaContext(proxied).provider, gateway);
  // Simulate untyped callers crossing the two public adapter boundaries.
  assert.throws(
    () => checkedModuleApiQuotaContext(original as unknown as typeof proxied),
    ServiceUnavailableException,
  );
  assert.throws(
    () => checkedOpenAiQuotaContext(proxied as unknown as typeof original),
    ServiceUnavailableException,
  );
});

test('copied or foreign contexts and mismatched requests cannot reach either quota ledger adapter', () => {
  const { original, proxied } = accountingContexts();
  const ledger = new Proxy(QuotaLedger.prototype, {
    get: () => assert.fail('an unverified binding must not touch the ledger'),
  });
  const refused = (error: unknown) =>
    error instanceof ServiceUnavailableException &&
    (error.getResponse() as { errorCode?: string }).errorCode === 'LLM_QUOTA_UNAVAILABLE';
  for (const context of [{ ...original }, proxied as unknown as typeof original]) {
    assert.throws(() => bindOpenAiAccounting(ledger, 'id', context), refused);
  }
  for (const context of [{ ...proxied }, original as unknown as typeof proxied]) {
    assert.throws(() => bindModuleApiAccounting(ledger, 'id', context), refused);
  }
  const forbidden = () => assert.fail('dispatch must not begin');
  for (const [bridge, context] of [
    [bindOpenAiAccounting(ledger, 'id', original), original],
    [bindModuleApiAccounting(ledger, 'id', proxied), proxied],
  ] as const) {
    const binding = {
      operation: context.accounting.operation,
      policyVersion: context.binding.policyVersion,
      requestHash: context.binding.requestHash,
      reserve: context.reserve,
    };
    for (const mismatch of [
      { ...binding, operation: 'summary' as const },
      { ...binding, policyVersion: 'stale' },
      { ...binding, requestHash: 'different' },
      { ...binding, reserve: { ...binding.reserve, input: binding.reserve.input + 1 } },
    ]) {
      assert.equal(bridge.accounting.assertReserved(mismatch), false);
      assert.equal(bridge.dispatch(mismatch), false);
      assert.equal(bridge.dispatchGuarded(mismatch, forbidden, forbidden), false);
    }
  }
});

test('matching rates and reserves preserve provider-specific receipts and reject relabelled observations', () => {
  const usage = { prompt_tokens: 18, completion_tokens: 3, total_tokens: 21 };
  const reserve = openAiReserve(100, direct);
  assert.deepEqual(reserve, moduleApiReserve(100, gateway));
  const first = observeOpenAiUsage(usage, reserve, direct);
  const second = observeModuleApiUsage(usage, reserve, gateway);
  assert.equal(first.normal, true);
  assert.equal(first.costMicros, 24);
  assert.notEqual(first.source, second.source);
  assert.deepEqual(first, { ...second, source: first.source });
  checkedOpenAiUsage(first, reserve, direct);
  checkedModuleApiUsage(second, reserve, gateway);
  assert.throws(() => checkedOpenAiUsage({ ...second, source: first.source }, reserve, direct), unavailable);
  assert.throws(
    () => checkedModuleApiUsage({ ...first, source: second.source }, reserve, gateway),
    unavailable,
  );
});

test('image chat checks the platform of both historical entries and their sources before serialization', () => {
  const binding = reportBinding(openAiReport);
  const turn = {
    id: '00000000-0000-4000-8000-000000000002',
    text: 'Что проверить?',
    report: binding,
    sources: [{ ...binding, finding: openAiReport.findings[0] }],
    sourceState: 'same-report',
  };
  const history = { ...openAiHistory.history, userTurns: [turn] };
  const context = { ...openAiHistory, history };
  prepareOpenAiChat(context, direct);
  prepareModuleApiChat(context, gateway);
  for (const changed of [
    { ...turn, report: { ...binding, platform: 'source' } },
    { ...turn, sources: [{ ...turn.sources[0], platform: 'source' }] },
  ]) {
    const invalid = { ...context, history: { ...history, userTurns: [changed] } };
    assert.throws(() => prepareOpenAiChat(invalid, direct), unavailable);
    assert.throws(() => prepareModuleApiChat(invalid, gateway), unavailable);
  }
});

test('wire shape, length and citation checks precede grounding for both paid adapters', () => {
  const first = prepareOpenAiChat(openAiHistory, direct);
  const second = prepareModuleApiChat(openAiHistory, gateway);
  const reply = { ...openAiReply('chat'), reportVersion: 'f'.repeat(64) };
  const tooLong = 'Я'.repeat(601);
  for (const [changes, reason] of [
    [{ unknown: true, text: null }, 'chat_shape'],
    [{ text: 42, citations: [] }, 'chat_text'],
    [{ text: tooLong, citations: [0] }, 'chat_text_length'],
    [{ citations: [0, 0, 0, 0] }, 'chat_citation_type'],
    [{ citations: [] }, 'chat_citation_count'],
  ] as const) {
    const value = { ...reply, ...changes };
    const matches = (error: unknown) => chatContentDiagnostic(error) === reason;
    assert.throws(() => validateOpenAiPreparedReply(first, direct, value), matches);
    assert.throws(() => validateModuleApiPreparedReply(second, gateway, value), matches);
  }
});

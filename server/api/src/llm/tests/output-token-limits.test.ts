import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CEILINGS,
  FREE_MODEL,
  FREE_PROVIDER,
  PUBLIC_FREE_MODEL,
  PUBLIC_FREE_PROVIDER,
  PUBLIC_FREE_OUTPUT_TOKENS,
  policyFromEnvironment,
} from '../policy.js';
import { checkedPrepared, prepareSummary, prepareHistory, prepareTranslation } from '../prepared-request.js';
import { CHAT_SOURCE_BUDGET } from '../chat-source-budget.js';
import { LlmRuntime } from '../llm.service.js';
import { quotaPolicyFromEnvironment, usageObservation, quotaDenial } from '../quota-policy.js';
import { fixtureEnv, fixturePolicy, fixtureReport } from './fixtures.js';
import { FixtureQuotaLedger, quotaEnv } from './quota-fixtures.js';

const publicEnv = {
  ...fixtureEnv,
  LLM_FREE_ONLY: 'true',
  LLM_MODEL: PUBLIC_FREE_MODEL,
  LLM_PROVIDER_ALLOWLIST: PUBLIC_FREE_PROVIDER,
  LLM_RETENTION: 'no-training',
  LLM_TIMEOUT_MS: '90000',
  LLM_OUTPUT_TOKENS: '4096',
  LLM_REQUEST_BUDGET_USD: '0',
  LLM_INPUT_PRICE_PER_MILLION_USD: '0',
  LLM_OUTPUT_PRICE_PER_MILLION_USD: '0',
  LLM_REQUEST_PRICE_USD: '0',
};
const legacyEnv = {
  ...publicEnv,
  LLM_MODEL: FREE_MODEL,
  LLM_PROVIDER_ALLOWLIST: FREE_PROVIDER,
  LLM_RETENTION: 'no-storage',
  LLM_TIMEOUT_MS: '30000',
  LLM_OUTPUT_TOKENS: '2048',
};
const policy = policyFromEnvironment(publicEnv)!;
const legacy = policyFromEnvironment(legacyEnv)!;
const requests = (p = policy) => [
  prepareSummary(fixtureReport, p),
  prepareHistory({ report: fixtureReport, question: 'Что проверить?' }, p),
  prepareTranslation({ title: 'Memory flaw', description: null }, p),
];
const quota = quotaPolicyFromEnvironment({
  ...quotaEnv,
  LLM_QUOTA_USER_INPUT: '1000000',
  LLM_QUOTA_SCAN_INPUT: '1000000',
  LLM_QUOTA_USER_OUTPUT: '32768',
  LLM_QUOTA_SCAN_OUTPUT: '16384',
})!;
const binding = {
  subject: 'owner',
  scanId: 'scan-a',
  reportVersion: fixtureReport.reportVersion,
  policyVersion: policy.version,
  requestHash: prepareSummary(fixtureReport, policy).hash,
};

test('only the validated public Dots profile admits 1..4096; legacy/nonpublic ceilings stay 2048', () => {
  assert.equal(PUBLIC_FREE_OUTPUT_TOKENS, 4096);
  assert.equal(CEILINGS.outputTokens, 2048);
  for (const outputTokens of [1, 2048, 2049, 4095, 4096]) {
    const env = { ...publicEnv, LLM_OUTPUT_TOKENS: outputTokens.toString() };
    assert.equal(policyFromEnvironment(env)?.outputTokens, outputTokens);
    assert.equal(new LlmRuntime(true).policy(env)?.outputTokens, outputTokens);
  }
  for (const value of [undefined, '0', '-1', '1.5', '4096.1', '4097', '04096', 'NaN', 'Infinity']) {
    assert.equal(policyFromEnvironment({ ...publicEnv, LLM_OUTPUT_TOKENS: value }), null, value);
  }
  for (const env of [fixtureEnv, legacyEnv]) {
    assert.equal(policyFromEnvironment({ ...env, LLM_OUTPUT_TOKENS: '2048' })?.outputTokens, 2048);
    for (const value of ['2049', '4096', '4097']) {
      assert.equal(policyFromEnvironment({ ...env, LLM_OUTPUT_TOKENS: value }), null);
    }
  }
  const shortPublic = { ...publicEnv, LLM_TIMEOUT_MS: '30000' };
  assert.equal(
    new LlmRuntime().policy(shortPublic),
    null,
    'nonpublic composition cannot use the expanded cap',
  );
  assert.equal(new LlmRuntime().policy({ ...shortPublic, LLM_OUTPUT_TOKENS: '2048' })?.outputTokens, 2048);
  assert.equal(new LlmRuntime().policy(legacyEnv)?.outputTokens, 2048);
  assert.equal(new LlmRuntime(true).policy(legacyEnv), null);
});

test('prepared requests honor configured public caps, preserve 2048 and reject overflow without changing safety/schema', () => {
  for (const outputTokens of [1, 2048, 2049, 4096]) {
    const configured = policyFromEnvironment({ ...publicEnv, LLM_OUTPUT_TOKENS: outputTokens.toString() })!;
    for (const prepared of requests(configured)) {
      const wire = JSON.parse(checkedPrepared(prepared, configured));
      assert.equal(wire.max_tokens, outputTokens);
      assert.equal(prepared.reserve.output, outputTokens);
      assert.equal(prepared.reserve.input, Buffer.byteLength(prepared.body) + 1024);
      assert.equal(prepared.reserve.costMicros, 0);
      assert.equal(wire.model, PUBLIC_FREE_MODEL);
      assert.equal(wire.response_format.json_schema.strict, true);
      assert.deepEqual(wire.provider, {
        only: [PUBLIC_FREE_PROVIDER],
        allow_fallbacks: false,
        require_parameters: true,
        data_collection: 'deny',
        max_price: { prompt: 0, completion: 0, request: 0 },
      });
      assert.deepEqual(wire.reasoning, { enabled: false, exclude: true });
      assert.equal(wire.models, undefined);
      assert.equal(wire.plugins, undefined);
      assert.equal(wire.tools, undefined);
    }
  }
  for (const outputTokens of [0, -1, 1.5, 4097, NaN, Infinity]) {
    assert.throws(() => requests({ ...policy, outputTokens }));
  }
  for (const p of [legacy, fixturePolicy]) {
    assert.equal(
      JSON.parse(prepareSummary(fixtureReport, { ...p, outputTokens: 2048 }).body).max_tokens,
      2048,
    );
    for (const outputTokens of [2049, 4096]) {
      assert.throws(() => prepareSummary(fixtureReport, { ...p, outputTokens }));
    }
  }
  assert.throws(() => prepareHistory({}, { ...legacy, outputTokens: 4096 }));
  assert.equal(policy.timeoutMs, 90000);
  assert.equal(policy.responseBytes, 65536);
  assert.equal(policy.requestBytes, CEILINGS.requestBytes);
});

test('2048 to4096 changes policy/request hashes, not the v10 bounded prompt, schema or any other wire option', () => {
  const old = policyFromEnvironment({ ...publicEnv, LLM_OUTPUT_TOKENS: '2048' })!;
  const { version, ...settings } = policy;
  // policy.ts binds chat-source-budget.ts's immutable citation admission to consent,
  // independently of the unchanged v10 prompt/schema and this token-only rotation.
  assert.equal(
    version,
    createHash('sha256')
      .update(
        JSON.stringify({
          revision: fixtureEnv.LLM_POLICY_REVISION,
          chatSources: CHAT_SOURCE_BUDGET,
          responseLanguageRevision: 'russian-remediation-v10-bounded',
          ...settings,
        }),
      )
      .digest('hex'),
  );
  const { version: oldVersion, ...oldSettings } = old;
  assert.notEqual(version, oldVersion);
  assert.deepEqual(settings, { ...oldSettings, outputTokens: 4096 });
  const previous = requests(old),
    current = requests(policy);
  for (let index = 0; index < previous.length; index++) {
    assert.deepEqual(JSON.parse(current[index].body), {
      ...JSON.parse(previous[index].body),
      max_tokens: 4096,
    });
    assert.notEqual(current[index].hash, previous[index].hash);
    assert.throws(() => checkedPrepared(previous[index], policy));
  }
});

test('scan16384/user32768 can reserve4096 atomically in both scopes; neither output budget nor reservation cap is bypassed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'public-output-reserve-'));
  const ledger = new FixtureQuotaLedger(join(dir, 'llm-usage.sqlite'), quota);
  const reserve = prepareSummary(fixtureReport, policy).reserve;
  try {
    assert.equal(ledger.snapshot(binding.subject, binding.scanId, reserve).admission.status, 'fits');
    const initial = ledger.snapshot(binding.subject, binding.scanId);
    for (const invalid of [
      { ...reserve, output: 4097 },
      { ...reserve, output: 1.5 },
      { ...reserve, input: quota.requestInput + 1 },
    ]) {
      assert.throws(() => ledger.reserve(binding, invalid));
      assert.throws(() => ledger.snapshot(binding.subject, binding.scanId, invalid));
    }
    assert.deepEqual(ledger.snapshot(binding.subject, binding.scanId), initial);
    for (let n = 0; n < 4; n++) {
      ledger.reserve(binding, reserve);
    }
    assert.equal(ledger.snapshot(binding.subject, binding.scanId).scan.held.output, 16384);
    assert.throws(
      () => ledger.reserve(binding, reserve),
      (error) => {
        const denial = quotaDenial(error);
        assert.ok(denial && denial.status === 'insufficient');
        assert.ok(denial.signals.some((s) => s.scope === 'scan' && s.dimension === 'output'));

        return true;
      },
    );
    const second = { ...binding, scanId: 'scan-b' };
    for (let n = 0; n < 4; n++) {
      ledger.reserve(second, reserve);
    }
    assert.equal(ledger.snapshot(binding.subject, second.scanId).user.held.output, 32768);
    assert.throws(
      () => ledger.reserve({ ...binding, scanId: 'scan-c' }, reserve),
      (error) => {
        const denial = quotaDenial(error);
        assert.ok(denial && denial.status === 'insufficient');
        assert.ok(denial.signals.some((s) => s.scope === 'user' && s.dimension === 'output'));

        return true;
      },
    );
  } finally {
    ledger.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('actual usage settles below4096; above-reserve usage stays a charged policy fault, never an expanded allowance', () => {
  const dir = mkdtempSync(join(tmpdir(), 'public-output-usage-'));
  const ledger = new FixtureQuotaLedger(join(dir, 'llm-usage.sqlite'), quota);
  const reserve = prepareSummary(fixtureReport, policy).reserve;
  const observed = (output: number) =>
    usageObservation(
      { prompt_tokens: 500, completion_tokens: output, total_tokens: 500 + output, cost: 0 },
      reserve,
      quota,
    );
  try {
    assert.equal(observed(4096).normal, true);
    assert.equal(observed(4097).normal, false);
    assert.equal(
      usageObservation(
        { prompt_tokens: 500, completion_tokens: 2049, cost: 0 },
        { ...reserve, output: 2048 },
        quota,
      ).normal,
      false,
    );
    const id = ledger.reserve(binding, reserve);
    assert.equal(ledger.dispatch(id), true);
    assert.equal(ledger.observe(id, observed(3001)), true);
    const settled = ledger.snapshot(binding.subject, binding.scanId);
    assert.equal(settled.scan.used.output, 3001);
    assert.equal(settled.user.used.output, 3001);
    assert.equal(settled.scan.held.output, 0);
    assert.equal(settled.scan.remaining.output, 16384 - 3001);
    const over = ledger.reserve(binding, reserve);
    assert.equal(ledger.dispatch(over), true);
    assert.equal(ledger.observe(over, observed(4097)), false);
    const fault = ledger.snapshot(binding.subject, binding.scanId);
    assert.equal(fault.reason, 'policy_fault');
    assert.equal(fault.scan.held.output, 4097);
    assert.throws(() => ledger.reserve(binding, reserve));
  } finally {
    ledger.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { QuotaLedger } from '../quota-ledger.js';
import { DAY, quotaPolicyFromEnvironment } from '../quota-policy.js';
import { createOpenAiPolicy } from '../openai-policy.js';
import {
  createOpenAiAccountingPolicy,
  createOpenAiQuotaContext,
  OPENAI_COST_BASIS,
} from '../openai-accounting.js';
import { prepareOpenAiSummary } from '../openai-prepared-request.js';
import { observeOpenAiUsage } from '../openai-usage.js';
import { createModuleApiPolicy, MODULEAPI_MODEL } from '../moduleapi-policy.js';
import {
  createModuleApiAccountingPolicy,
  createModuleApiQuotaContext,
  MODULEAPI_BILLING,
  MODULEAPI_COST_BASIS,
} from '../moduleapi-accounting.js';
import { prepareModuleApiSummary } from '../moduleapi-prepared-request.js';
import { observeModuleApiUsage } from '../moduleapi-usage.js';
import { openAiPrompts, openAiReport, openAiSettings } from './openai-core.fixture.js';
import { quotaEnv } from './quota-fixtures.js';

const NOW = 40 * DAY;
const settings = {
  ...openAiSettings,
  monetaryLimit: 'uncapped',
  requestBudgetMicros: null,
  inputPriceMicrosPerMillion: 1,
  outputPriceMicrosPerMillion: 999_999_000,
  outputTokens: 1000,
};
const openai = createOpenAiPolicy(settings, openAiPrompts)!;
const moduleapi = createModuleApiPolicy(
  { ...settings, model: MODULEAPI_MODEL, retention: 'unknown' },
  openAiPrompts,
)!;
function contract(cap: '5000000' | '10000000') {
  const quota = quotaPolicyFromEnvironment({
    ...quotaEnv,
    LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
    LLM_QUOTA_USER_COST_USD: undefined,
    LLM_QUOTA_SCAN_COST_USD: undefined,
    LLM_QUOTA_OBSERVATION_COST_USD: undefined,
    LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
    LLM_QUOTA_LIFETIME_USER_COST_MICROS: cap,
  })!;
  assert.ok(quota);
  const base = {
    enabled: true,
    revision: 'cap-upgrade-offline',
    monetaryLimit: 'uncapped',
    quotaPolicyVersion: quota.version,
  };
  const oldApproval = createOpenAiAccountingPolicy(
    {
      ...base,
      providerPolicyVersion: openai.version,
      billing: 'text-tokens-only-no-additional-fees',
      costBasis: OPENAI_COST_BASIS,
    },
    openai,
    quota,
  )!;
  const newApproval = createModuleApiAccountingPolicy(
    {
      ...base,
      providerPolicyVersion: moduleapi.version,
      billing: MODULEAPI_BILLING,
      costBasis: MODULEAPI_COST_BASIS,
    },
    moduleapi,
    quota,
  )!;
  assert.ok(oldApproval);
  assert.ok(newApproval);
  const oldRequest = prepareOpenAiSummary(openAiReport, openai),
    newRequest = prepareModuleApiSummary(openAiReport, moduleapi);
  const binding = (policyVersion: string, requestHash: string, subject: string) => ({
    subject,
    scanId: 'upgrade-scan',
    reportVersion: openAiReport.reportVersion,
    policyVersion,
    requestHash,
  });

  return {
    quota,
    old: (subject = 'owner') =>
      createOpenAiQuotaContext(
        binding(openai.version, oldRequest.hash, subject),
        oldRequest,
        openai,
        oldApproval,
      ),
    current: (subject = 'owner') =>
      createModuleApiQuotaContext(
        binding(moduleapi.version, newRequest.hash, subject),
        newRequest,
        moduleapi,
        newApproval,
      ),
  };
}

function storage() {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'moduleapi-cap-upgrade-')),
    path = join(dir, 'llm-usage.sqlite');
  let now = NOW,
    ledger = new QuotaLedger(path, contract('5000000').quota, () => now, true);

  return {
    get ledger() {
      return ledger;
    },
    reopen(cap: '5000000' | '10000000') {
      ledger.close();
      now += 30 * DAY;
      ledger = new QuotaLedger(path, contract(cap).quota, () => now);
    },
    inspect<T>(read: (db: Database.Database) => T): T {
      const db = new Database(path);
      try {
        return read(db);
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

function retained(f: ReturnType<typeof storage>) {
  return f.inspect((db) => ({
    rows: db.prepare('SELECT * FROM quota_attempt ORDER BY id').all(),
    schema: db.prepare('SELECT type,name,sql FROM sqlite_master ORDER BY type,name').all(),
    version: db.pragma('user_version', { simple: true }),
  }));
}

test('native same-ledger 5→10 reopen retains old OpenAI + ModuleAPI spend/reservations/UNKNOWN and only adds $5 allowance', () => {
  const f = storage(),
    prior = contract('5000000'),
    next = contract('10000000');
  const old = prior.old(),
    current = prior.current();
  try {
    assert.notEqual(prior.quota.version, next.quota.version);
    const settledOld = f.ledger.reserveOpenAi(old);
    assert.equal(f.ledger.dispatchOpenAi(settledOld, old), true);
    const oldUsage = observeOpenAiUsage(
      {
        prompt_tokens: old.reserve.input,
        completion_tokens: old.reserve.output,
        total_tokens: old.reserve.input + old.reserve.output,
      },
      old.reserve,
      openai,
    );
    assert.equal(f.ledger.observeOpenAi(settledOld, old, oldUsage), true);
    const settledNew = f.ledger.reserveModuleApi(current);
    assert.equal(f.ledger.dispatchModuleApi(settledNew, current), true);
    assert.equal(
      f.ledger.observeModuleApi(
        settledNew,
        current,
        observeModuleApiUsage(
          {
            prompt_tokens: current.reserve.input,
            completion_tokens: current.reserve.output,
            total_tokens: current.reserve.input + current.reserve.output,
          },
          current.reserve,
          moduleapi,
        ),
      ),
      true,
    );
    const reserved = f.ledger.reserveOpenAi(old),
      unknown = f.ledger.reserveModuleApi(current);
    assert.equal(f.ledger.dispatchModuleApi(unknown, current), true);
    assert.equal(
      f.ledger.observeModuleApi(
        unknown,
        current,
        observeModuleApiUsage(undefined, current.reserve, moduleapi),
      ),
      false,
    );
    const original = retained(f);
    const initial = {
      limitMicros: 5_000_000,
      usedMicros: 2_000_000,
      heldMicros: 2_000_000,
      remainingMicros: 1_000_000,
    };
    assert.deepEqual(f.ledger.snapshotModuleApi(current).lifetimeBudget, initial);
    f.reopen('10000000');
    assert.deepEqual(retained(f), original);
    const expected = { ...initial, limitMicros: 10_000_000, remainingMicros: 6_000_000 };
    assert.deepEqual(f.ledger.snapshotModuleApi(next.current()).lifetimeBudget, expected);
    assert.deepEqual(f.ledger.snapshotOpenAi(next.old()).lifetimeBudget, expected);
    assert.equal(
      f.ledger.snapshotModuleApi(next.current('other-owner')).lifetimeBudget?.remainingMicros,
      10_000_000,
    );
    assert.equal(f.ledger.releaseModuleApi(unknown, next.current()), false);
    assert.equal(f.ledger.releaseOpenAi(reserved, next.old()), false);
    assert.deepEqual(retained(f), original);
    // Reopen again under the same cap cannot reset lifetime windows or UNKNOWN.
    f.reopen('10000000');
    assert.deepEqual(retained(f), original);
    for (let i = 0; i < 6; i++) {
      f.ledger.reserveModuleApi(next.current());
    }
    assert.deepEqual(f.ledger.snapshotOpenAi(next.old()).lifetimeBudget, {
      ...expected,
      heldMicros: 8_000_000,
      remainingMicros: 0,
    });
    assert.throws(() => f.ledger.reserveModuleApi(next.current()));
    assert.throws(() => f.ledger.reserveOpenAi(next.old()));
    for (const row of original.rows as { id: string }[]) {
      assert.deepEqual(
        f.inspect((db) => db.prepare('SELECT * FROM quota_attempt WHERE id=?').get(row.id)),
        row,
      );
    }
  } finally {
    f.close();
  }
});
test('10-dollar reopen retains durable overage fault and UNKNOWN: added limit never authorizes a policy-fault dispatch', () => {
  const f = storage(),
    prior = contract('5000000'),
    next = contract('10000000'),
    context = prior.current();
  try {
    const unknown = f.ledger.reserveOpenAi(prior.old());
    assert.equal(f.ledger.dispatchOpenAi(unknown, prior.old()), true);
    const fault = f.ledger.reserveModuleApi(context);
    assert.equal(f.ledger.dispatchModuleApi(fault, context), true);
    const overage = observeModuleApiUsage(
      {
        prompt_tokens: context.reserve.input,
        completion_tokens: 1001,
        total_tokens: context.reserve.input + 1001,
      },
      context.reserve,
      moduleapi,
    );
    assert.equal(overage.normal, false);
    assert.equal(f.ledger.observeModuleApi(fault, context, overage), false);
    const original = retained(f),
      before = f.ledger.snapshotModuleApi(context).lifetimeBudget!;
    f.reopen('10000000');
    assert.deepEqual(retained(f), original);
    const view = f.ledger.snapshotModuleApi(next.current());
    assert.deepEqual(view.lifetimeBudget, {
      ...before,
      limitMicros: 10_000_000,
      remainingMicros: before.remainingMicros + 5_000_000,
    });
    assert.equal(view.reason, 'policy_fault');
    assert.equal(view.admission.status, 'policy_fault');
    assert.equal(f.ledger.snapshotOpenAi(next.old()).admission.status, 'policy_fault');
    assert.throws(() => f.ledger.reserveModuleApi(next.current()));
    assert.throws(() => f.ledger.reserveOpenAi(next.old()));
    assert.deepEqual(retained(f), original);
  } finally {
    f.close();
  }
});

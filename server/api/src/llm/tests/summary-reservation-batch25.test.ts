import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { HttpException } from '@nestjs/common';
import { HistoryStore } from '../history-store.js';
import { HISTORY_OWNER_CAPACITY } from '../history-capacity.js';
import { QuotaLedger } from '../quota-ledger.js';
import { quotaPolicyFromEnvironment } from '../quota-policy.js';
import {
  createOpenAiAccountingPolicy,
  createOpenAiQuotaContext,
  OPENAI_COST_BASIS,
} from '../openai-accounting.js';
import { prepareOpenAiSummary } from '../openai-prepared-request.js';
import { observeOpenAiUsage } from '../openai-usage.js';
import { validateReply } from '../response.js';
import type { OpenAiSummaryPolicy } from '../provider-runtime-contract.js';
import { makeOpenAiPolicy, openAiReport, openAiReply } from './openai-core.fixture.js';
import { quotaEnv } from './quota-fixtures.js';

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'summary-batch25-'));
  const path = join(directory, 'llm-history.sqlite'),
    quotaPath = join(directory, 'llm-usage.sqlite');
  const store = new HistoryStore(path, true),
    competitor = new HistoryStore(path),
    db = new Database(path, { readonly: true });
  const provider = makeOpenAiPolicy();
  const policy: OpenAiSummaryPolicy = {
    provider: 'OpenAI',
    policy: provider,
    version: provider.version,
    findings: provider.findings,
    requestBytes: provider.requestBytes,
    responseBytes: provider.responseBytes,
  };
  const owner = 'a'.repeat(32),
    report = openAiReport,
    value = validateReply(openAiReply(), report, true);
  const quota = quotaPolicyFromEnvironment({
    ...quotaEnv,
    LLM_QUOTA_USER_COST_USD: '1',
    LLM_QUOTA_SCAN_COST_USD: '1',
  })!;
  const ledger = new QuotaLedger(quotaPath, quota, Date.now, true);
  const approval = createOpenAiAccountingPolicy(
    {
      enabled: true,
      revision: 'batch25-offline',
      providerPolicyVersion: provider.version,
      quotaPolicyVersion: quota.version,
      billing: 'text-tokens-only-no-additional-fees',
      costBasis: OPENAI_COST_BASIS,
    },
    provider,
    quota,
  )!;
  const request = prepareOpenAiSummary(report, provider);
  const context = createOpenAiQuotaContext(
    {
      subject: owner,
      scanId: report.scanId,
      reportVersion: report.reportVersion,
      policyVersion: provider.version,
      requestHash: request.hash,
    },
    request,
    provider,
    approval,
  );
  const rows = () => db.prepare('SELECT * FROM llm_summary ORDER BY scope').all();

  return {
    directory,
    path,
    quotaPath,
    store,
    competitor,
    db,
    provider,
    policy,
    owner,
    report,
    value,
    ledger,
    quota,
    context,
    rows,
    fill() {
      for (let i = 0; i < HISTORY_OWNER_CAPACITY.summaries - 1; i++) {
        const other = { ...report, scanId: randomUUID() };
        store.writeSummary(owner, other, policy, { ...value, scanId: other.scanId });
      }
    },
    close() {
      db.close();
      competitor.close();
      store.close();
      ledger.close();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

const capacity = (error: unknown) =>
  error instanceof HttpException &&
  error.getStatus() === 409 &&
  (error.getResponse() as { errorCode: string }).errorCode === 'LLM_HISTORY_CAPACITY';

test('batch25 SQLite rollback probe race is reproducible; competitor steals final owner slot and known receipt remains charged', async () => {
  const f = fixture();
  try {
    f.fill();
    const before = f.rows();
    f.store.assertSummaryWritable(f.owner, f.report.scanId);
    assert.deepEqual(f.rows(), before, 'probe leaves no durable reservation');
    const id = f.ledger.reserveOpenAi(f.context);
    assert.equal(f.ledger.dispatchOpenAi(id, f.context), true);
    let resume!: () => void;
    const held = new Promise<void>((resolve) => {
      resume = resolve;
    });
    const completion = (async () => {
      await held;
      assert.equal(
        f.ledger.observeOpenAi(
          id,
          f.context,
          observeOpenAiUsage(
            { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
            f.context.reserve,
            f.provider,
          ),
        ),
        true,
      );

      return f.store.writeSummary(f.owner, f.report, f.policy, f.value);
    })();
    const other = { ...f.report, scanId: randomUUID() };
    f.competitor.writeSummary(f.owner, other, f.policy, { ...f.value, scanId: other.scanId });
    const afterCompetitor = f.rows();
    assert.equal(afterCompetitor.length, HISTORY_OWNER_CAPACITY.summaries);
    resume();
    await assert.rejects(completion, capacity);
    assert.deepEqual(
      f.rows(),
      afterCompetitor,
      'failed completion must not erase competing or prior summaries',
    );
    assert.equal(f.store.readSummary(f.owner, f.report, f.policy), undefined);
    assert.deepEqual(f.competitor.readSummary(f.owner, other, f.policy), {
      ...f.value,
      scanId: other.scanId,
    });
    const reopened = new QuotaLedger(f.quotaPath, f.quota);
    try {
      assert.deepEqual(reopened.snapshotOpenAi(f.context).scan.used, {
        input: 20,
        output: 10,
        costMicros: 40,
      });
    } finally {
      reopened.close();
    }
  } finally {
    f.close();
  }
});

test('batch25 held summary admission protects final owner slot through await using approved v5 token API', async () => {
  const f = fixture();
  try {
    f.fill();
    const token = f.store.reserveSummary(f.owner, f.report.scanId, Date.now() + 60000);
    await Promise.resolve();
    const other = { ...f.report, scanId: randomUUID() };
    assert.throws(
      () => f.competitor.writeSummary(f.owner, other, f.policy, { ...f.value, scanId: other.scanId }),
      capacity,
    );
    f.store.writeSummary(f.owner, f.report, f.policy, f.value, token);
    f.store.releaseSummary(f.owner, f.report.scanId, token);
    assert.deepEqual(f.competitor.readSummary(f.owner, f.report, f.policy), f.value);
  } finally {
    f.close();
  }
});

test('batch25 successful summary commits before return, independent reader and reopened store reuse exact result without provider', () => {
  const f = fixture();
  try {
    assert.deepEqual(f.store.writeSummary(f.owner, f.report, f.policy, f.value), f.value);
    assert.equal(
      f.rows().length,
      1,
      'independent SQLite connection observes committed result before publication',
    );
    const before = f.rows();
    assert.deepEqual(f.competitor.readSummary(f.owner, f.report, f.policy), f.value);
    const reopened = new HistoryStore(f.path);
    try {
      assert.deepEqual(reopened.readSummary(f.owner, f.report, f.policy), f.value);
    } finally {
      reopened.close();
    }
    assert.deepEqual(f.rows(), before);
    assert.deepEqual(f.ledger.snapshotOpenAi(f.context).scan.used, { input: 0, output: 0, costMicros: 0 });
  } finally {
    f.close();
  }
});

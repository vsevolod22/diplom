import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { HttpException, type ArgumentsHost } from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import Database from 'better-sqlite3';
import { GITHUB_SCAN_SCOPE } from '../../github/github-report.js';
import { LlmExceptionFilter } from '../llm-exception.filter.js';
import {
  MODULEAPI_BILLING,
  MODULEAPI_COST_BASIS,
  createModuleApiAccountingPolicy,
  createModuleApiQuotaContext,
} from '../moduleapi-accounting.js';
import { MODULEAPI_LUNA_MODEL } from '../moduleapi-policy.js';
import { prepareModuleApiSummary } from '../moduleapi-prepared-request.js';
import { observeModuleApiUsage } from '../moduleapi-usage.js';
import { createModuleApiRuntime } from '../provider-runtime.js';
import { QuotaLedger } from '../quota-ledger.js';
import { DAY } from '../quota-policy.js';
import type { ReportContext } from '../report-context.js';
import {
  moduleApiBackendConfiguration,
  moduleApiBackendQuota as quota,
  moduleApiBackendReport,
} from './moduleapi-backend.fixture.js';

const sourceReport: ReportContext = {
  scope: GITHUB_SCAN_SCOPE,
  scanId: '00000000-0000-4000-8000-000000000001',
  digest: `sha256:${'a'.repeat(64)}`,
  platform: 'source',
  reportVersion: 'b'.repeat(64),
  state: 'completed',
  requestedChecks: ['vuln'],
  coverage: {
    secret: { outcome: 'excluded' },
    sbom: { outcome: 'excluded' },
    config: { outcome: 'excluded' },
    vuln: { outcome: 'checked' },
  },
  findings: [
    {
      findingId: 'advisory-1',
      check: 'vuln',
      severity: 'LOW',
      advisoryId: 'GHSA-1111-2222-3333',
      reportedFix: false,
    },
  ],
  findingCount: 1,
  checkedIsNotSafe: true,
  omittedEvidence: 'All free text, URLs, credentials, env, package strings and raw output excluded',
};
const config = moduleApiBackendConfiguration('source-quota-offline-v1', 2, MODULEAPI_LUNA_MODEL);
const noProvider = () => assert.fail('quota checks must not instantiate a provider');
const runtime = createModuleApiRuntime(config, quota, noProvider)!;
const prepared = runtime.prepareSummary(sourceReport);
const binding = {
  subject: 'offline-owner',
  scanId: sourceReport.scanId,
  reportVersion: sourceReport.reportVersion,
  policyVersion: runtime.providerPolicyVersion,
  requestHash: prepared.hash,
};
const approval = createModuleApiAccountingPolicy(
  {
    enabled: true,
    revision: config.accountingRevision,
    providerPolicyVersion: config.policy.version,
    quotaPolicyVersion: quota.version,
    monetaryLimit: config.policy.monetaryLimit,
    billing: MODULEAPI_BILLING,
    costBasis: MODULEAPI_COST_BASIS,
  },
  config.policy,
  quota,
)!;
const context = createModuleApiQuotaContext(
  binding,
  prepareModuleApiSummary(sourceReport, config.policy),
  config.policy,
  approval,
);

function storage(t: TestContext) {
  const directory = mkdtempSync(join(realpathSync(tmpdir()), 'moduleapi-source-replay-'));
  const path = join(directory, 'llm-usage.sqlite');
  let time = DAY;
  const connections: QuotaLedger[] = [];
  t.after(() => {
    for (const connection of connections) {
      connection.close();
    }
    rmSync(directory, { recursive: true, force: true });
  });
  function connect(initialize = false): QuotaLedger {
    const connection = new QuotaLedger(path, quota, () => time, initialize);
    connections.push(connection);

    return connection;
  }

  const ledger = connect(true);

  return {
    ledger,
    connect,
    advance(ms: number) {
      time += ms;
    },
    contents() {
      const db = new Database(path, { readonly: true, fileMustExist: true });
      try {
        return {
          clock: db.prepare('SELECT clock FROM quota_meta').pluck().get(),
          attempts: db.prepare('SELECT * FROM quota_attempt ORDER BY id').all(),
        };
      } finally {
        db.close();
      }
    },
  };
}

function alreadySentConflict(error: unknown): boolean {
  assert.ok(error instanceof HttpException);
  assert.equal(error.getStatus(), 409);
  assert.deepEqual(error.getResponse(), { errorCode: 'LLM_SOURCE_ALREADY_SENT' });

  return true;
}

test('source quota blocks a live peer reservation, reclaims expired unsent holds, and retains an unknown send', (t) => {
  const f = storage(t);
  const peer = f.connect();
  assert.ok(prepared.alreadySent);
  assert.equal(prepared.alreadySent(peer, binding), false);
  const first = prepared.reserveAttempt(f.ledger, binding);
  const reserved = f.contents();
  assert.equal(prepared.alreadySent(peer, binding), false);
  f.advance(quota.receiptMs);
  assert.throws(() => prepared.reserveAttempt(peer, binding), alreadySentConflict);
  assert.deepEqual(f.contents(), reserved);

  f.advance(1);
  const retry = prepared.reserveAttempt(peer, binding);
  assert.notEqual(retry.id, first.id);
  assert.equal(f.ledger.dispatchModuleApi(first.id, context), false);
  assert.deepEqual(prepared.snapshot(peer, binding).scan.held, prepared.reserve);
  assert.throws(
    () =>
      peer.dispatchModuleApiGuarded(
        retry.id,
        context,
        () => {},
        () => {
          assert.equal(prepared.alreadySent!(f.ledger, binding), true);
          throw new Error('fixture send outcome unknown');
        },
      ),
    { message: 'fixture send outcome unknown' },
  );
  assert.equal(peer.releaseModuleApi(retry.id, context), false);

  f.advance(DAY * (quota.replayDays + 1));
  const reopened = f.connect();
  const unknown = f.contents();
  assert.equal(prepared.alreadySent(reopened, binding), true);
  assert.throws(() => prepared.reserveAttempt(reopened, binding), alreadySentConflict);
  assert.deepEqual(prepared.snapshot(reopened, binding).scan.carried, prepared.reserve);
  assert.deepEqual(f.contents(), unknown);
  const otherOwner = { ...binding, subject: 'other-owner' };
  assert.equal(prepared.alreadySent(reopened, otherOwner), false);
  prepared.reserveAttempt(reopened, otherOwner).release();
});

test('source quota keeps settled and fault receipts as durable replay blockers', async (t) => {
  for (const normal of [true, false]) {
    await t.test(normal ? 'settled' : 'fault', (t) => {
      const f = storage(t);
      const attempt = prepared.reserveAttempt(f.ledger, binding);
      assert.equal(f.ledger.dispatchModuleApi(attempt.id, context), true);
      const output = normal ? 1 : prepared.reserve.output + 1;
      const usage = observeModuleApiUsage(
        { prompt_tokens: 2, completion_tokens: output, total_tokens: 2 + output },
        context.reserve,
        config.policy,
      );
      assert.equal(f.ledger.observeModuleApi(attempt.id, context, usage), normal);
      f.advance(DAY * (quota.replayDays + 1));
      const reopened = f.connect();
      const receipt = f.contents();
      assert.equal(prepared.alreadySent?.(reopened, binding), true);
      assert.throws(() => prepared.reserveAttempt(reopened, binding), alreadySentConflict);
      assert.deepEqual(f.contents(), receipt);
    });
  }
});

test('ordinary ModuleAPI image summaries keep their existing quota admission behavior', (t) => {
  const f = storage(t);
  const imageRuntime = createModuleApiRuntime(moduleApiBackendConfiguration(), quota, noProvider)!;
  const image = imageRuntime.prepareSummary(moduleApiBackendReport);
  const imageBinding = {
    ...binding,
    scanId: moduleApiBackendReport.scanId,
    reportVersion: moduleApiBackendReport.reportVersion,
    policyVersion: imageRuntime.providerPolicyVersion,
    requestHash: image.hash,
  };
  assert.equal(image.alreadySent, undefined);
  assert.notEqual(
    image.reserveAttempt(f.ledger, imageBinding).id,
    image.reserveAttempt(f.connect(), imageBinding).id,
  );
});

test('Luna route keeps the replay conflict code and strips parser diagnostics', () => {
  const path = `/api/v1/browser/github-scans/${sourceReport.scanId}/luna/advisory-1`;
  function respond(url: string, error: unknown) {
    let reply: { body: unknown; status: number } | undefined;
    const headers: Record<string, string> = {};
    const response = {
      setHeader: (name: string, value: string) => {
        headers[name] = value;
      },
    };
    const filter = new LlmExceptionFilter({
      httpAdapter: {
        isHeadersSent: () => false,
        reply: (_response: unknown, body: unknown, status: number) => {
          reply = { body, status };
        },
      },
    } as unknown as HttpAdapterHost);
    filter.catch(error, {
      switchToHttp: () => ({ getRequest: () => ({ originalUrl: url }), getResponse: () => response }),
      getArgByIndex: () => response,
    } as unknown as ArgumentsHost);

    return { ...reply, headers };
  }

  const body = { errorCode: 'LLM_SOURCE_ALREADY_SENT', detail: 'fixture diagnostic' };
  const conflict = new HttpException(body, 409);
  assert.deepEqual(respond(`${path}/?preview=1`, conflict), {
    status: 409,
    body: { errorCode: 'LLM_SOURCE_ALREADY_SENT' },
    headers: { 'Cache-Control': 'no-store' },
  });
  for (const [type, status] of [
    ['entity.parse.failed', 400],
    ['entity.too.large', 413],
  ] as const) {
    const error = Object.assign(new SyntaxError('fixture parser diagnostic'), {
      type,
      status,
      body: 'fixture body',
    });
    assert.deepEqual(respond(path, error), {
      status,
      body: { errorCode: 'LLM_INVALID_REQUEST' },
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  assert.deepEqual(respond(`${path}/extra`, conflict), { status: 409, body, headers: {} });
  assert.deepEqual(respond(path.replace('/luna/', '/lu%6Ea/'), conflict), { status: 409, body, headers: {} });
});

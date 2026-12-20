import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { ServerResponse } from 'node:http';
import { PassThrough } from 'node:stream';
import test, { type TestContext } from 'node:test';
import type { spawn, SpawnOptions } from 'node:child_process';
import { HttpException } from '@nestjs/common';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { ScanLedger, type Job } from '../ledger/ledger.js';
import { checkedPrepared, prepareSummary } from '../llm/prepared-request.js';
import { createModuleApiPolicy, MODULEAPI_MODEL, MODULEAPI_PROMPTS } from '../llm/moduleapi-policy.js';
import { checkedModuleApiPrepared, prepareModuleApiSummary } from '../llm/moduleapi-prepared-request.js';
import type { LlmPolicy } from '../llm/policy.js';
import { ReportReader, type ReportContext } from '../llm/report-context.js';
import { ScansService } from '../scans/scans.service.js';
import type { Identity } from '../security/identity.js';
import { scanPinned } from '../worker/scan-worker.js';

const CANARY = 'SYNTHETIC_PRIVATE_CANARY_20261111';
const RULE = 'synthetic-private-rule';
const SCAN_ID = '11111111-1111-4111-8111-111111111111';
const LEASE = 'synthetic-claim';
const owner: Identity = { subject: 'synthetic-owner', scope: ['scan:create', 'scan:read'] };
const foreign: Identity = { subject: 'synthetic-foreign', scope: owner.scope };
const job: Job = {
  scanId: SCAN_ID,
  attempts: 1,
  leaseToken: LEASE,
  registry: 'registry-1.docker.io',
  repository: 'library/alpine',
  digest: `sha256:${'a'.repeat(64)}`,
  platform: 'linux/amd64',
  checks: '["secret"]',
  scope: 'image',
};
const rawFinding = {
  RuleID: RULE,
  StartLine: 12,
  Match: CANARY,
  Title: CANARY,
  Code: { Lines: [{ Content: CANARY }] },
};
const raw = JSON.stringify({
  Metadata: { Env: [CANARY], Credentials: CANARY },
  Results: [
    {
      Target: `/synthetic/${CANARY}`,
      Secrets: [rawFinding, structuredClone(rawFinding), { ...rawFinding, StartLine: 13 }],
      unknown: CANARY,
    },
  ],
});
const safeFindings = [0, 2].map((index, position) => ({
  findingId: `secret-0-${index}`,
  ruleId: `rule-${createHash('sha256').update(RULE).digest('hex').slice(0, 16)}`,
  line: 12 + position,
  evidenceRef: `result-0-secret-${index}`,
}));
const policy: LlmPolicy = {
  version: 'synthetic-minimization-v1',
  model: 'synthetic/local-model',
  providers: ['synthetic'],
  region: 'global',
  retention: 'no-storage',
  timeoutMs: 1000,
  requestBytes: 262144,
  responseBytes: 65536,
  findings: 1000,
  outputTokens: 128,
  budgetUsd: 1,
  inputPricePerMillion: 1,
  outputPricePerMillion: 1,
  freeOnly: false,
  requestPriceUsd: null,
};

function fixture(t: TestContext) {
  // Only this explicit in-memory subset is initialized: no production constructor,
  // migration, environment-selected DB, CLI, filesystem, Nest bootstrap or socket.
  const db = new Database(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE scans(id TEXT PRIMARY KEY,subject TEXT,registry TEXT,repository TEXT,digest TEXT,
      platform TEXT,state TEXT,checks TEXT,scope TEXT,terminal_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE outbox(scan_id TEXT,attempts INTEGER,lease_token TEXT,lease_until INTEGER,delivered_at TEXT);
    CREATE TABLE scan_results(scan_id TEXT,check_name TEXT,finding_count INTEGER,coverage TEXT,
      outcome TEXT,error_code TEXT,scanner_version TEXT);
    CREATE TABLE scan_findings(scan_id TEXT,finding_id TEXT,rule_id TEXT,line INTEGER,evidence_ref TEXT);
    CREATE TABLE scan_events(seq INTEGER PRIMARY KEY AUTOINCREMENT,scan_id TEXT,state TEXT);
    CREATE TABLE scan_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      subject TEXT,target TEXT,scope TEXT,decision TEXT,reason TEXT,scan_id TEXT);
    CREATE TABLE scan_cve_policy(scan_id TEXT,policy TEXT,result_contract_version INTEGER);
    CREATE TABLE scan_archive_results(scan_id TEXT,report TEXT);
    CREATE TABLE scan_check_results(scan_id TEXT,check_name TEXT,report TEXT);
    CREATE TABLE scan_sbom_results(scan_id TEXT,image TEXT,platform TEXT,os_name TEXT,os_version TEXT,
      component_count INTEGER,coverage TEXT,outcome TEXT,scanner_version TEXT,checked_at TEXT,error_code TEXT);
  `);
  db.prepare(
    `INSERT INTO scans(id,subject,registry,repository,digest,platform,state,checks,scope,terminal_at)
    VALUES (?,?,?,?,?,?,?,?,?,NULL)`,
  ).run(
    SCAN_ID,
    owner.subject,
    job.registry,
    job.repository,
    job.digest,
    job.platform,
    'running',
    job.checks,
    job.scope,
  );
  const now = Date.now();
  db.prepare('INSERT INTO outbox VALUES (?,?,?,?,NULL)').run(SCAN_ID, 1, LEASE, now + 60000);
  for (const state of ['queued', 'running']) {
    db.prepare('INSERT INTO scan_events(scan_id,state) VALUES (?,?)').run(SCAN_ID, state);
  }
  const ledger = Object.create(ScanLedger.prototype) as ScanLedger;
  Object.defineProperties(ledger, {
    db: { value: db },
    orm: { value: drizzle(db) },
    clock: { value: () => now },
  });
  let resolverCalls = 0;
  const service = Object.create(ScansService.prototype) as ScansService;
  Object.defineProperties(service, {
    ledgerStore: { value: { ledger } },
    resolver: {
      value: {
        resolvePublicAlpine: () => {
          resolverCalls++;
          assert.fail('unexpected resolver call');
        },
      },
    },
    readiness: { value: () => assert.fail('unexpected readiness I/O') },
    activeStreams: { value: 0, writable: true },
    streamsBySubject: { value: new Map<string, number>() },
  });
  const reader = Object.create(ReportReader.prototype) as ReportReader;
  Object.defineProperties(reader, { scans: { value: service }, publicReports: { value: false } });
  // Exercise the real local projection without ReportReader.read's file-opening path.
  const collect = Reflect.get(ReportReader.prototype, 'collect') as (
    this: ReportReader,
    identity: Identity,
    id: string,
    db: Database.Database,
  ) => ReportContext;
  const messages: unknown[][] = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    t.mock.method(console, method, (...args: unknown[]) => {
      messages.push(args);
    });
  }
  let providerCalls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    providerCalls++;
    assert.fail('unexpected network/provider call');
  });

  return {
    db,
    ledger,
    service,
    messages,
    report: (identity = owner) => collect.call(reader, identity, SCAN_ID, db),
    assertNoIo: () => {
      assert.equal(resolverCalls, 0);
      assert.equal(providerCalls, 0);
    },
  };
}

async function scanner(stdout: string, exitCode: number, suppliedJob = job) {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    kill: () => {
      assert.fail('finite synthetic scanner must not need kill');
    },
  });
  let launches = 0;
  const result = scanPinned(
    suppliedJob,
    { timeoutMs: 1000, dbDir: '/synthetic-unused-cache' },
    {
      spawn: ((_binary: string, args: readonly string[] | undefined, options: SpawnOptions | undefined) => {
        launches++;
        assert.equal(_binary, 'trivy');
        assert.deepEqual(args, [
          'image',
          '--image-src',
          'remote',
          '--scanners',
          'secret',
          '--skip-db-update',
          '--skip-java-db-update',
          '--offline-scan',
          '--cache-dir',
          '/synthetic-unused-cache',
          '--platform',
          'linux/amd64',
          '--format',
          'json',
          `${job.registry}/${job.repository}@${job.digest}`,
        ]);
        assert.equal(options?.shell, false);
        assert.deepEqual(options?.stdio, ['ignore', 'pipe', 'ignore']);
        assert.deepEqual(Object.keys(options?.env ?? {}).sort(), [
          'HOME',
          'HTTPS_PROXY',
          'HTTP_PROXY',
          'NO_PROXY',
          'PATH',
          'SSL_CERT_FILE',
        ]);

        return child;
      }) as unknown as typeof spawn,
      stopWorker: () => assert.fail('must not stop a real worker'),
    },
  );
  child.stdout.write(stdout.slice(0, 17));
  child.stdout.write(stdout.slice(17));
  child.emit('close', exitCode);
  try {
    return { result: await result, launches };
  } finally {
    child.stdout.destroy();
  }
}

function stream(service: ScansService, identity = owner) {
  const chunks: string[] = [];
  const response = Object.assign(new EventEmitter(), {
    destroyed: false,
    ended: false,
    headers: {} as Record<string, unknown>,
    writeHead(code: number, headers: Record<string, unknown>) {
      assert.equal(code, 200);
      this.headers = headers;
    },
    write(chunk: string) {
      chunks.push(chunk);

      return true;
    },
    end() {
      this.ended = true;
    },
  });
  try {
    service.events(identity, SCAN_ID, undefined, response as unknown as ServerResponse);
    assert.equal(
      response.ended,
      true,
      'terminal replay must release both timers and stream slots synchronously',
    );

    return {
      headers: response.headers,
      chunks,
      events: chunks.flatMap((chunk) =>
        chunk
          .split('\n')
          .filter((line) => line.startsWith('data: '))
          .map((line) => JSON.parse(line.slice(6)) as unknown),
      ),
    };
  } finally {
    response.emit('close');
  }
}

function assertNoCanary(f: ReturnType<typeof fixture>, sinks: Record<string, unknown>) {
  const tables = f.db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all() as {
    name: string;
  }[];
  const rows = tables.map(({ name }) => {
    assert.match(name, /^[a-z_]+$/);

    return { name, rows: f.db.prepare(`SELECT * FROM "${name}"`).all() };
  });
  for (const [name, value] of Object.entries({ ...sinks, sqlite: rows, logs: f.messages })) {
    const encoded = JSON.stringify(value);
    assert.equal(encoded.includes(CANARY), false, name);
    assert.equal(encoded.includes(RULE), false, name);
  }
  assert.equal(f.db.serialize().includes(Buffer.from(CANARY)), false, 'raw bytes must never enter SQLite');
  f.assertNoIo();
}

test('raw scanner -> actual ledger publication -> API/SSE/local LLM projection keeps only minimized facts', async (t) => {
  const f = fixture(t);
  f.ledger.audit(owner.subject, 'alpine', 'image', 'accepted', 'CREATED', SCAN_ID);
  const { result, launches } = await scanner(raw, 0);
  assert.equal(launches, 1);
  assert.equal(result.ok, true);

  if (!result.ok) {
    assert.fail('expected checked scanner projection');
  }

  assert.deepEqual(result.findings, safeFindings);
  assert.equal(f.ledger.finishWithResult(SCAN_ID, 1, result.findings, result.scannerVersion, LEASE), true);
  assert.equal(f.ledger.finishWithResult(SCAN_ID, 1, result.findings, result.scannerVersion, LEASE), false);
  const status = f.service.status(owner, SCAN_ID);
  assert.equal(status.state, 'completed');
  assert.deepEqual(f.ledger.secretDataset(SCAN_ID, owner.subject)?.findings, safeFindings);
  const api = f.service.results(owner, SCAN_ID, undefined, undefined);
  assert.deepEqual(api.findings, safeFindings);
  assert.equal(api.coverage?.findingCount, 2);
  const sse = stream(f.service);
  assert.equal(sse.headers['Cache-Control'], 'no-store');
  assert.deepEqual(
    sse.events,
    ['queued', 'running', 'completed'].map((state) => ({ scanId: SCAN_ID, state, percent: null })),
  );
  const report = f.report();
  assert.equal(report.findingCount, 2);
  assert.deepEqual(
    report.findings,
    safeFindings.map((finding) => ({ check: 'secret', ...finding, severity: 'UNKNOWN' })),
  );
  const prepared = prepareSummary(report, policy);
  const body = checkedPrepared(prepared, policy);
  const wire = JSON.parse(body) as { messages: { role: string; content: string }[] };
  assert.deepEqual(JSON.parse(wire.messages[1].content), report);
  assert.equal(prepared.hash, createHash('sha256').update(body).digest('hex'));
  // This is only a private in-memory policy/serializer, not a provider composition or activation.
  const moduleApiPolicy = createModuleApiPolicy(
    {
      enabled: true,
      model: MODULEAPI_MODEL,
      revision: 'synthetic-minimization',
      routingApproved: true,
      retention: 'unknown',
      inputPriceMicrosPerMillion: 1,
      outputPriceMicrosPerMillion: 1,
      monetaryLimit: 'capped',
      requestBudgetMicros: 1000,
      timeoutMs: 1000,
      requestBytes: 262144,
      responseBytes: 65536,
      inputTokens: 65536,
      outputTokens: 128,
      findings: 1000,
    },
    MODULEAPI_PROMPTS,
  );
  assert.ok(moduleApiPolicy);
  const moduleApiPrepared = prepareModuleApiSummary(report, moduleApiPolicy);
  checkedModuleApiPrepared(moduleApiPrepared, moduleApiPolicy);
  const moduleApiWire = JSON.parse(moduleApiPrepared.body) as {
    messages: { content: string }[];
    stream: boolean;
    store: boolean;
  };
  assert.deepEqual(JSON.parse(moduleApiWire.messages[1].content), report);
  assert.equal(moduleApiWire.stream, false);
  assert.equal(moduleApiWire.store, false);
  assert.equal(moduleApiPrepared.hash, createHash('sha256').update(moduleApiPrepared.body).digest('hex'));
  assert.throws(() =>
    prepareModuleApiSummary(
      { ...report, findings: report.findings.map((finding) => ({ ...finding, Match: CANARY })) },
      moduleApiPolicy,
    ),
  );
  const audit = f.db.prepare('SELECT subject,target,scope,decision,reason,scan_id FROM scan_audit').all();
  assert.deepEqual(audit, [
    {
      subject: owner.subject,
      target: 'alpine',
      scope: 'image',
      decision: 'accepted',
      reason: 'CREATED',
      scan_id: SCAN_ID,
    },
  ]);
  assert.throws(() => f.service.results(foreign, SCAN_ID, undefined, undefined), { status: 404 });
  assert.throws(() => f.report(foreign), { status: 404 });
  assert.throws(() => stream(f.service, foreign), { status: 404 });
  assertNoCanary(f, { result, status, api, sse, report, prepared, moduleApiPrepared });
});

for (const mode of ['truncated', 'nonzero'] as const) {
  test(`${mode} canary output -> actual failure publication has no checked findings or raw diagnostics`, async (t) => {
    const f = fixture(t);
    const { result, launches } = await scanner(
      mode === 'truncated' ? raw.slice(0, -1) : raw,
      mode === 'nonzero' ? 17 : 0,
    );
    assert.equal(launches, 1);
    assert.equal(result.ok, false);

    if (result.ok) {
      assert.fail('invalid scanner output must not be checked');
    }

    assert.deepEqual(result.failure, {
      errorCode: mode === 'nonzero' ? 'SCAN_FAILED' : 'SCAN_UNAVAILABLE',
      stage: 'worker',
      exitCode: mode === 'nonzero' ? 17 : null,
    });
    assert.equal(f.ledger.finish(SCAN_ID, 1, 'failed', result.failure.errorCode, LEASE), true);
    const status = f.service.status(owner, SCAN_ID);
    assert.equal(status.state, 'failed');
    const api = f.service.results(owner, SCAN_ID, undefined, undefined);
    assert.deepEqual(api.findings, []);
    assert.equal(api.coverage?.findingCount, null);
    assert.equal(api.coverage?.outcome, 'failed');
    const report = f.report();
    assert.deepEqual(report.findings, []);
    assert.equal((report.coverage.secret as { outcome: string }).outcome, 'failed');
    assertNoCanary(f, {
      result,
      status,
      api,
      sse: stream(f.service),
      report,
      prepared: prepareSummary(report, policy),
    });
  });
}

test('hostile create input -> actual service rejection/audit has no resolver call, target echo or log canary', async (t) => {
  const f = fixture(t);
  const rejected: unknown[] = [];
  for (const imageReference of [
    `https://user:${CANARY}@169.254.169.254/token`,
    `registry-1.docker.io/library/alpine:latest;echo ${CANARY}`,
  ]) {
    await assert.rejects(
      f.service.create(owner, {
        imageReference,
        scope: 'image',
        checks: ['secret'],
        idempotencyKey: 'synthetic-denial',
      }),
      (error) => {
        assert.ok(error instanceof HttpException);
        assert.equal(error.getStatus(), 400);
        assert.deepEqual(error.getResponse(), { errorCode: 'INVALID_SCAN_REQUEST' });
        rejected.push(error.getResponse());

        return true;
      },
    );
  }
  const rows = f.db
    .prepare('SELECT subject,target,scope,decision,reason,created_at FROM scan_audit')
    .all() as Record<string, unknown>[];
  assert.equal(rows.length, 2);
  for (const { created_at, ...row } of rows) {
    assert.match(String(created_at), /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
    assert.deepEqual(row, {
      subject: owner.subject,
      target: 'unknown',
      scope: 'unknown',
      decision: 'rejected',
      reason: 'INVALID_REQUEST',
    });
  }
  assert.deepEqual(f.db.prepare('SELECT count(*) AS n FROM scan_results').get(), { n: 0 });
  assertNoCanary(f, { rejected });
});

test('argument injection is rejected by the actual scanner before even the fake spawn', async () => {
  const { result, launches } = await scanner(raw, 0, { ...job, repository: `library/alpine;${CANARY}` });
  assert.equal(launches, 0);
  assert.deepEqual(result, {
    ok: false,
    failure: { errorCode: 'SCAN_UNAVAILABLE', stage: 'worker', exitCode: null },
  });
});

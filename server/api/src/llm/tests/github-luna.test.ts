import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import test, { type TestContext } from 'node:test';
import { HttpException } from '@nestjs/common';
import Database from 'better-sqlite3';
import { AuthStore, REPORT_PREFERENCES_REVISION } from '../../auth/auth.store.js';
import { parseGitHubCommitUrl } from '../../github/github-commit-reference.js';
import { GitHubLunaController } from '../../github/github-luna.controller.js';
import type { GitHubSourceReport } from '../../github/github-report.js';
import { LedgerStore } from '../../ledger/ledger-store.js';
import { OciResolver } from '../../oci/oci-resolver.js';
import { ScansService } from '../../scans/scans.service.js';
import type { BrowserRequest } from '../browser-identity.js';
import { githubAttemptUsageHeaders } from '../github-attempt-usage.js';
import {
  GITHUB_FULL_SUMMARY_SELECTOR,
  githubFullSummaryConsentVersion,
  githubSummaryConsentVersion,
} from '../github-summary-context.js';
import { HISTORY } from '../history-contract.js';
import { encodeDelivery } from '../history-delivery.js';
import { registerGitHubChatIngress } from '../history-ingress.js';
import { HISTORY_AUTHORITY, HistoryRuntime } from '../history-runtime.js';
import { HistoryStore } from '../history-store.js';
import { LlmRuntime, LlmService } from '../llm.service.js';
import { MODULEAPI_SOURCE_CHAT_PATTERN } from '../moduleapi-chat-format.js';
import { MODULEAPI_LUNA_MODEL } from '../moduleapi-policy.js';
import { diagnose, diagnosticHeaders } from '../provider-diagnostic.js';
import { createModuleApiRuntime } from '../provider-runtime.js';
import { QuotaLedger } from '../quota-ledger.js';
import { LlmQuotaRuntime } from '../quota-runtime.js';
import { ReportReader, type ReportContext } from '../report-context.js';
import type { SummaryResponse } from '../summary-result-cache.js';
import { summaryStorageScope } from '../summary-record.js';
import {
  moduleApiBackendConfiguration,
  moduleApiBackendKey,
  moduleApiBackendQuota,
  moduleApiBackendResponse,
} from './moduleapi-backend.fixture.js';

const origin = 'http://127.0.0.1:8081';
const password = 'inert-luna-fixture-password';
const reference = parseGitHubCommitUrl(
  `https://github.com/fixture-luna-owner/fixture-luna-repo/commit/${'a'.repeat(40)}`,
)!;
const manifest = 'fixture-lockfile-canary/package-lock.json';
const checkedAt = '2026-01-02T03:04:05Z';
const first = 'advisory-1';
const second = 'advisory-2';
const explanations: Record<string, string> = {
  [first]: 'Сверьте запись в отчёте с данными о зависимости и повторите проверку после обновления.',
  [second]:
    'Проверьте версию зависимости по результатам сканирования и подтвердите итог повторной проверкой.',
};
const fullExplanations = [
  'Проверьте перечисленные предупреждения и секреты, затем подтвердите исправление повторной проверкой.',
  'Отдельно сверьте настройки и состояние зависимостей, чтобы исключить прежние находки.',
];
const fullCitations = [
  ['advisory-1', 'secret-1'],
  ['config-1', 'advisory-2'],
];
const sourceReport: GitHubSourceReport = {
  version: 1,
  commitUrl: reference.url,
  archiveSha256: 'c'.repeat(64),
  checkedAt,
  trackedFiles: 3,
  inspectedFiles: 3,
  omittedFiles: 0,
  dependencies: {
    outcome: 'checked',
    lockfiles: [manifest],
    packages: [
      { manifest, name: 'fixture-first-package', version: '1.2.3-inert-canary' },
      { manifest, name: 'fixture-other-package', version: '4.5.6-inert-canary' },
    ],
  },
  vulnerabilities: {
    outcome: 'checked',
    dbUpdatedAt: checkedAt,
    findings: [
      {
        manifest,
        id: 'CVE-2099-10001',
        packageName: 'fixture-first-package',
        installedVersion: '1.2.3-inert-canary',
        fixedVersion: null,
        fixedVersions: ['1.2.4-inert-canary', '2.0.0-inert-canary'],
        severity: 'HIGH',
        summary: 'Improper neutralization allows an attacker to influence the affected dependency.',
      },
      {
        manifest,
        id: 'GHSA-2x4m-5v7c-8r9p',
        packageName: 'fixture-other-package',
        installedVersion: '4.5.6-inert-canary',
        fixedVersion: null,
        severity: 'LOW',
      },
    ],
  },
  secrets: {
    outcome: 'checked',
    inspectedFiles: 3,
    findings: [{ ruleId: 'fixture-rule-canary', path: 'fixture-private-canary/.env', line: 7 }],
  },
  configuration: {
    outcome: 'checked',
    inspectedFiles: 3,
    findings: [{ ruleId: 'fixture-config-rule', path: 'fixture-config-canary/Dockerfile', line: 3 }],
  },
};

type LunaContext = Parameters<Parameters<LlmService['githubLunaContext']>[3]>[0];
type ProviderWire = {
  model: string;
  messages: Array<{ role: string; content: string }>;
  response_format?: {
    json_schema?: {
      schema?: {
        properties?: {
          candidates?: { items: { properties: { text: { pattern: string } } } };
        };
      };
    };
  };
};
type QuotaRow = {
  state: string;
  cost: number;
  reserve_cost: number;
  report_hash: string;
  request_hash: string;
};
const errorCode = (status: number, code: string) => (error: unknown) =>
  error instanceof HttpException &&
  error.getStatus() === status &&
  (error.getResponse() as { errorCode?: string }).errorCode === code;

function consent(context: LunaContext) {
  assert.ok(context.policyVersion);

  return {
    intent: 'explicit',
    reportVersion: context.reportVersion,
    consent: { accepted: true, policyVersion: context.policyVersion },
  };
}

async function fixture(
  t: TestContext,
  mode: 'valid' | 'unknown' | 'upstream' | 'before-send' | 'invalid-reply' = 'valid',
) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'github-luna-')));
  const historyPath = join(dir, 'llm-history.sqlite'),
    quotaPath = join(dir, 'llm-usage.sqlite');
  const env = {
    AUTH_DB_PATH: join(dir, 'auth.sqlite'),
    SCAN_LEDGER_PATH: join(dir, 'scan.sqlite'),
    AUTH_ORIGIN: origin,
    AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
    SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'true',
    SCAN_BROWSER_ALLOWED_USER_IDS: '',
    SCAN_ANALYST_REVIEWS_ENABLED: 'false',
    LLM_HISTORY_ENABLED: 'true',
    LLM_HISTORY_REVISION: HISTORY.version,
    LLM_HISTORY_AUTHORITY: HISTORY_AUTHORITY,
    LLM_QUOTA_ENABLED: 'true',
  };
  const previous = Object.keys(env).map((key) => [key, process.env[key]] as const);
  Object.assign(process.env, env);
  t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected outbound fetch'));

  const auth = new AuthStore(),
    scans = new LedgerStore();
  const reportReader = new ReportReader(new ScansService(scans, new OciResolver()), true, scans);
  const history = new HistoryRuntime(historyPath);
  const quota = moduleApiBackendQuota;
  new HistoryStore(historyPath, true).close();
  let meter = new QuotaLedger(quotaPath, quota, () => Date.now(), true);
  const quotaDb = new Database(quotaPath, { readonly: true });
  const historyDb = new Database(historyPath, { readonly: true });
  t.after(() => {
    try {
      history.close();
      historyDb.close();
      quotaDb.close();
      meter.close();
      scans.onModuleDestroy();
      auth.onModuleDestroy();
    } finally {
      for (const [key, value] of previous) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });

  const owner = await auth.register('luna-owner@example.invalid', password);
  const foreign = await auth.register('luna-other@example.invalid', password);
  assert.ok(owner && foreign);
  const ownerToken = auth.createAuthenticatedSession(owner),
    foreignToken = auth.createAuthenticatedSession(foreign);
  const ownerSession = auth.sessionForToken(ownerToken);
  assert.ok(ownerSession);
  auth.putReportPreferences(ownerSession, {
    subject: owner.id,
    language: 'ru',
    autoSummary: true,
    revision: REPORT_PREFERENCES_REVISION,
  });

  const ledger = scans.ledger;
  assert.ok(ledger);
  const { scanId } = ledger.enqueueGitHubScan(owner.id, 'luna-fixture', reference);
  const job = ledger.claim();
  assert.ok(job && job.scanId === scanId);
  assert.equal(ledger.finishGitHubScan(job, { report: sourceReport }), true);
  assert.equal(ledger.readGitHubScan(scanId, owner.id)?.state, 'completed');

  const configuration = moduleApiBackendConfiguration('github-luna-offline-v1', 2, MODULEAPI_LUNA_MODEL);
  const sends: Array<{
    body: string;
    headers: Record<string, string>;
    wire: ProviderWire;
    report: ReportContext;
  }> = [];
  let credentialReads = 0;
  const runtime = new LlmRuntime(true, {
    environment: () => ({ LLM_PROVIDER: 'moduleapi', MODULEAPI_MONETARY_LIMIT: 'uncapped' }),
    moduleApiConfiguration: () => configuration,
    quotaPolicy: () => quota,
    moduleApiCredentialReady: () => true,
    moduleApiCredential: () => {
      credentialReads++;

      return moduleApiBackendKey;
    },
    moduleApiTransport: (policy) => ({
      async sendGuarded(_endpoint, init, guard) {
        if (mode === 'before-send') {
          throw diagnose(new Error('private connection fixture'), 'connect', 'rejected');
        }

        const body = String(init.body);
        const wire = JSON.parse(body) as ProviderWire;
        const payload = JSON.parse(wire.messages[1].content) as Record<string, unknown>;
        const chat = 'question' in payload;
        const report = (chat ? payload.report : payload) as ReportContext;
        guard(() => {
          sends.push({ body, headers: Object.fromEntries(new Headers(init.headers)), wire, report });

          return undefined;
        });

        if (mode === 'upstream') {
          return new Response('private provider error fixture', { status: 502 });
        }

        const { scanId, digest, platform, reportVersion } = report;
        const envelope = (await moduleApiBackendResponse(
          chat ? 'chat' : 'summary',
          mode === 'unknown' ? mode : 'valid',
          policy.model,
        ).json()) as { choices: Array<{ message: { content: string } }> };

        if (chat) {
          const citations = report.findings.slice(0, 2).map((finding) => finding.findingId);
          envelope.choices[0].message.content = JSON.stringify({
            scanId,
            digest,
            platform,
            reportVersion,
            text: 'Сначала проверьте CVE-2099-10001 в пакете fixture-first-package. Сканер указал несколько вариантов исправления, проверьте совместимость.',
            citations,
          });
        } else {
          const hypotheses =
            report.sourceSelection === 'all'
              ? fullExplanations.map((text, index) => ({ text, citations: fullCitations[index] }))
              : [
                  {
                    text: explanations[report.findings[0].findingId],
                    citations: [report.findings[0].findingId],
                  },
                ];
          envelope.choices[0].message.content = JSON.stringify({
            scanId,
            digest,
            platform,
            reportVersion,
            hypotheses,
          });
        }

        if (mode === 'invalid-reply') {
          envelope.choices[0].message.content = '{invalid JSON';
        }

        return Response.json(envelope);
      },
    }),
  });
  runtime.provider = () => assert.fail('Unexpected fallback provider');
  const quotas = new LlmQuotaRuntime();
  t.mock.method(quotas, 'ledger', () => meter);
  const newService = () => new LlmService(reportReader, runtime, quotas, auth, origin, history);
  let service = newService();
  const request = (token: string, body?: unknown): BrowserRequest => ({
    headers: {
      cookie: `demo_session=${token}`,
      ...(body === undefined
        ? {}
        : {
            origin,
            'content-type': 'application/json',
            'content-length': String(Buffer.byteLength(JSON.stringify(body))),
          }),
    },
    socket: { remoteAddress: '127.0.0.1' },
  });

  return {
    scanId,
    sends,
    runtime,
    configuration,
    owner,
    foreign,
    ownerToken,
    foreignToken,
    auth,
    request,
    get credentialReads() {
      return credentialReads;
    },
    context(findingId: string, token = ownerToken) {
      const published: LunaContext[] = [];
      service.githubLunaContext(request(token), scanId, findingId, (value) => {
        published.push(value);
      });
      assert.equal(published.length, 1);

      return published[0];
    },
    explain(findingId: string, body: unknown, token = ownerToken) {
      return service.summaryForBrowser(
        request(token, body),
        scanId,
        body,
        new AbortController().signal,
        findingId,
      );
    },
    async explainResponse(findingId: string, body: unknown, unavailableDelivery = false) {
      const req = Object.assign(new EventEmitter(), request(ownerToken, body)) as unknown as IncomingMessage;
      let responseStatus = 0,
        responseHeaders: Record<string, string> = {},
        responseBody = '';
      const res = Object.assign(new EventEmitter(), {
        writeHead(status: number, headers: Record<string, string>) {
          if (status === 200 && unavailableDelivery) {
            throw new Error('fixture delivery failure');
          }

          responseStatus = status;
          responseHeaders = headers;
        },
        end(value: string) {
          responseBody = value;
        },
      }) as unknown as ServerResponse;
      await new GitHubLunaController(service).explain(req, res, scanId, findingId, body);

      return { status: responseStatus, headers: responseHeaders, body: responseBody };
    },
    githubContext(token = ownerToken) {
      return service.githubHistory().context(request(token), scanId);
    },
    githubHistory(token = ownerToken) {
      return service.githubHistory().read(request(token), scanId);
    },
    grant(policyVersion: string) {
      const session = auth.sessionForToken(ownerToken);
      assert.ok(session);
      const saved = auth.putChatConsent(session, { ...auth.getChatConsent(session), policyVersion });
      assert.ok(saved.revision);

      return saved.revision;
    },
    chatRequest(body: unknown) {
      const data = Buffer.from(JSON.stringify(body));
      const chatRequest = Object.assign(new EventEmitter(), {
        method: 'POST',
        url: `/api/v1/browser/github-scans/${scanId}/llm/chat`,
        headers: {
          cookie: `demo_session=${ownerToken}`,
          origin,
          'content-type': 'application/json',
          'content-length': String(data.length),
        },
        socket: { remoteAddress: '127.0.0.1' },
        body: undefined as unknown,
      });
      let ingress!: (req: unknown, res: unknown, next: () => void) => void;
      registerGitHubChatIngress({
        use: (fn: typeof ingress) => {
          ingress = fn;
        },
      } as unknown as Parameters<typeof registerGitHubChatIngress>[0]);
      let parsed = false;
      ingress(
        chatRequest,
        { writeHead: () => assert.fail('synthetic ingress refused'), once() {}, end() {} },
        () => {
          parsed = true;
        },
      );
      chatRequest.emit('data', data);
      chatRequest.emit('end');
      assert.equal(parsed, true);

      return chatRequest;
    },
    async githubChat(body: unknown, representation: 'json' | 'ndjson' = 'json') {
      return service
        .githubHistory()
        .generate(this.chatRequest(body), scanId, body, new AbortController().signal, representation);
    },
    budget: () => QuotaLedger.readLifetimeBudget(quotaPath, quota, owner.id),
    quotaClock: () => quotaDb.prepare('SELECT clock FROM quota_meta WHERE id=1').pluck().get(),
    attempts: () =>
      quotaDb
        .prepare('SELECT state,cost,reserve_cost,report_hash,request_hash FROM quota_attempt ORDER BY rowid')
        .all() as QuotaRow[],
    saved: () =>
      historyDb.prepare('SELECT scope,content FROM llm_summary ORDER BY scope').all() as {
        scope: string;
        content: string;
      }[],
    reopen() {
      service.onModuleDestroy();
      meter.close();
      meter = new QuotaLedger(quotaPath, quota, () => Date.now());
      service = newService();
    },
  };
}

test('GitHub Luna requires source consent and publishes only the selected advisory; each explanation replays from its own durable row', async (t) => {
  const f = await fixture(t);
  const clockBefore = f.quotaClock();
  const firstContext = f.context(first),
    secondContext = f.context(second);
  for (const ctx of [firstContext, secondContext]) {
    assert.equal(ctx.scanId, f.scanId);
    assert.equal(ctx.admission, 'fits');
    assert.ok(ctx.estimateMicros !== null && ctx.estimateMicros > 0);
    assert.equal(ctx.remainingMicros, 5_000_000);
    assert.equal(ctx.explanation, null);
  }
  assert.equal(firstContext.findingId, first);
  assert.equal(secondContext.findingId, second);
  assert.notEqual(firstContext.reportVersion, secondContext.reportVersion);
  const imageConsent = f.runtime.resolve()!.version;
  assert.notEqual(firstContext.policyVersion, imageConsent);
  const mini = createModuleApiRuntime(
    moduleApiBackendConfiguration(f.configuration.policy.revision),
    moduleApiBackendQuota,
    () => assert.fail('Metadata cannot open a provider'),
  );
  assert.ok(mini);
  const firstConsent = consent(firstContext),
    secondConsent = consent(secondContext);
  for (const policyVersion of [imageConsent, githubSummaryConsentVersion(mini.version)]) {
    await assert.rejects(
      f.explain(first, { ...firstConsent, consent: { accepted: true, policyVersion } }),
      errorCode(409, 'LLM_STALE_POLICY'),
    );
  }
  await assert.rejects(
    f.explain(first, { ...firstConsent, consent: { ...firstConsent.consent, accepted: false } }),
    errorCode(403, 'LLM_CONSENT_REQUIRED'),
  );
  await assert.rejects(
    f.explain(first, { ...firstConsent, intent: 'automatic' }),
    errorCode(403, 'LLM_CONSENT_REQUIRED'),
  );
  await assert.rejects(f.explain(second, firstConsent), errorCode(409, 'LLM_STALE_REPORT'));
  assert.throws(() => f.context(first, f.foreignToken), errorCode(404, 'SCAN_NOT_FOUND'));
  await assert.rejects(f.explain(first, firstConsent, f.foreignToken), errorCode(404, 'SCAN_NOT_FOUND'));
  assert.equal(f.quotaClock(), clockBefore);
  assert.deepEqual(
    { sends: f.sends.length, keys: f.credentialReads, attempts: f.attempts(), saved: f.saved() },
    { sends: 0, keys: 0, attempts: [], saved: [] },
  );

  const firstResult = await f.explain(first, firstConsent);
  firstResult.write(() => {
    assert.equal(f.attempts()[0].state, 'settled');
    assert.equal(f.saved().length, 1);
  });
  assert.equal(f.context(second).explanation, null);
  const secondResult = await f.explain(second, secondConsent);
  secondResult.write(() => {
    assert.equal(f.saved().length, 2);
  });

  const attemptRows = f.attempts();
  assert.deepEqual(
    attemptRows.map((row) => [row.state, row.cost, row.report_hash]),
    [
      ['settled', 40, firstContext.reportVersion],
      ['settled', 40, secondContext.reportVersion],
    ],
  );
  assert.notEqual(attemptRows[0].request_hash, attemptRows[1].request_hash);
  const saved = f.saved();
  assert.equal(saved.length, 2);
  assert.notEqual(saved[0].scope, saved[1].scope);
  assert.deepEqual(
    new Set(saved.map(({ content }) => (JSON.parse(content) as { value: SummaryResponse }).value)),
    new Set([firstResult.value, secondResult.value]),
  );
  const budget = { limitMicros: 5_000_000, usedMicros: 80, heldMicros: 0, remainingMicros: 4_999_920 };
  assert.deepEqual(f.budget(), budget);
  assert.equal(f.sends.length, 2);
  assert.equal(f.credentialReads, 2);

  for (const [index, sent] of f.sends.entries()) {
    const stored = sourceReport.vulnerabilities.findings[index];
    const ctx = [firstContext, secondContext][index];
    assert.equal(sent.wire.model, MODULEAPI_LUNA_MODEL);
    assert.deepEqual(sent.headers, {
      accept: 'application/json',
      authorization: `Bearer ${moduleApiBackendKey}`,
      'content-type': 'application/json',
    });
    assert.equal(sent.report.scanId, f.scanId);
    assert.equal(sent.report.digest, `sha256:${sourceReport.archiveSha256}`);
    assert.equal(sent.report.platform, 'source');
    assert.equal(sent.report.reportVersion, ctx.reportVersion);
    assert.deepEqual(Object.keys(sent.report).sort(), [
      'checkedIsNotSafe',
      'coverage',
      'digest',
      'findingCount',
      'findings',
      'omittedEvidence',
      'platform',
      'reportVersion',
      'requestedChecks',
      'scanId',
      'scope',
      'state',
    ]);
    assert.deepEqual(sent.report.findings, [
      {
        findingId: ctx.findingId,
        check: 'vuln',
        advisoryId: stored.id,
        severity: stored.severity,
        reportedFix: index === 0,
      },
    ]);
    const excluded = {
      owner: f.owner.id,
      ownerEmail: f.owner.email,
      ownerSession: f.ownerToken,
      otherEmail: f.foreign.email,
      otherSession: f.foreignToken,
      password,
      origin,
      providerKey: moduleApiBackendKey,
      repository: 'fixture-luna-repo',
      manifest,
      secretPath: 'fixture-private-canary',
      configPath: 'fixture-config-canary',
      secretRule: 'fixture-rule-canary',
      firstPackage: 'fixture-first-package',
      otherPackage: 'fixture-other-package',
      packageVersion: 'inert-canary',
      checkedAt,
      otherAdvisory: sourceReport.vulnerabilities.findings[1 - index].id,
    };
    for (const [field, canary] of Object.entries(excluded)) {
      assert.equal(sent.body.includes(canary), false, `Provider body leaked ${field}`);
    }
  }

  f.reopen();
  for (const ctx of [firstContext, secondContext]) {
    const current = f.context(ctx.findingId);
    assert.deepEqual(current.explanation, [explanations[ctx.findingId]]);
    assert.equal(current.remainingMicros, budget.remainingMicros);
  }
  const replay = await f.explain(first, firstConsent);
  replay.write(() => {});
  assert.deepEqual(replay.value, firstResult.value);
  assert.throws(() => f.context(first, f.foreignToken), errorCode(404, 'SCAN_NOT_FOUND'));
  assert.deepEqual(f.saved(), saved);
  assert.deepEqual(f.attempts(), attemptRows);
  assert.deepEqual(f.budget(), budget);
  assert.equal(f.sends.length, 2);
  assert.equal(f.credentialReads, 2);
});

test('GitHub full-report summary covers advisories, secrets and configuration without sending local paths', async (t) => {
  const f = await fixture(t);
  const initial = f.context(GITHUB_FULL_SUMMARY_SELECTOR);
  assert.equal(initial.findingId, GITHUB_FULL_SUMMARY_SELECTOR);
  assert.equal(initial.admission, 'fits');
  assert.ok(initial.estimateMicros !== null && initial.estimateMicros > 0);
  assert.equal(initial.remainingMicros, 5_000_000);
  assert.equal(initial.explanation, null);
  assert.equal(initial.citations, null);
  assert.equal(initial.findingCount, 4);
  assert.deepEqual(initial.selection, { totalFindings: 4, selectedFindings: 4, omittedFindings: 0 });
  assert.equal(initial.policyVersion, githubFullSummaryConsentVersion(f.runtime.resolve()!.version));
  assert.notEqual(initial.reportVersion, f.context(first).reportVersion);
  assert.notEqual(initial.policyVersion, f.context(first).policyVersion);
  const body = consent(initial);
  for (const policyVersion of [
    f.runtime.resolve()!.version,
    githubSummaryConsentVersion(f.runtime.resolve()!.version),
  ]) {
    await assert.rejects(
      f.explain(GITHUB_FULL_SUMMARY_SELECTOR, { ...body, consent: { accepted: true, policyVersion } }),
      errorCode(409, 'LLM_STALE_POLICY'),
    );
  }
  await assert.rejects(
    f.explain(GITHUB_FULL_SUMMARY_SELECTOR, { ...body, consent: { ...body.consent, accepted: false } }),
    errorCode(403, 'LLM_CONSENT_REQUIRED'),
  );
  assert.deepEqual(
    { sends: f.sends.length, attempts: f.attempts(), saved: f.saved() },
    { sends: 0, attempts: [], saved: [] },
  );

  const result = await f.explain(GITHUB_FULL_SUMMARY_SELECTOR, body);
  result.write(() => {});
  const saved = f.saved();
  assert.equal(saved.length, 1);
  const savedValue = (JSON.parse(saved[0].content) as { value: SummaryResponse }).value;
  assert.equal(savedValue.sourceSelection, 'all');
  assert.deepEqual(
    savedValue.hypotheses.map((item) => item.citations),
    fullCitations,
  );
  assert.deepEqual(
    savedValue.scannerFacts.map((item) => item.findingId),
    ['advisory-1', 'advisory-2', 'config-1', 'secret-1'],
  );
  assert.equal(saved[0].scope, summaryStorageScope(f.owner.id, f.scanId, GITHUB_FULL_SUMMARY_SELECTOR));
  assert.notEqual(saved[0].scope, summaryStorageScope(f.owner.id, f.scanId, first));
  assert.equal(f.sends.length, 1);
  const sent = f.sends[0];
  assert.equal(sent.wire.model, MODULEAPI_LUNA_MODEL);
  assert.equal(sent.report.sourceSelection, 'all');
  assert.equal(sent.report.findingCount, 4);
  assert.deepEqual(sent.report.requestedChecks, ['vuln', 'secret', 'config']);
  assert.deepEqual(sent.report.coverage, {
    secret: { outcome: 'checked' },
    sbom: { outcome: 'excluded' },
    config: { outcome: 'checked' },
    vuln: { outcome: 'checked' },
  });
  assert.deepEqual(
    sent.report.findings.map((finding) => [finding.findingId, finding.check]),
    [
      ['advisory-1', 'vuln'],
      ['advisory-2', 'vuln'],
      ['config-1', 'config'],
      ['secret-1', 'secret'],
    ],
  );
  assert.equal(
    sent.report.omittedEvidence,
    'All free text, URLs, repository paths, credentials, env and raw output excluded; package identities, versions and scanner-provided advisory summaries are sanitized scanner facts',
  );
  for (const expected of [
    'fixture-first-package',
    '1.2.3-inert-canary',
    'GHSA-2x4m-5v7c-8r9p',
    'fixture-rule-canary',
  ]) {
    assert.equal(sent.body.includes(expected), true, `Provider body omitted ${expected}`);
  }
  for (const [field, canary] of Object.entries({
    owner: f.owner.id,
    ownerEmail: f.owner.email,
    ownerSession: f.ownerToken,
    otherEmail: f.foreign.email,
    password,
    repository: 'fixture-luna-repo',
    manifest,
    secretPath: 'fixture-private-canary',
    configPath: 'fixture-config-canary',
    commitUrl: reference.url,
    providerKey: moduleApiBackendKey,
  })) {
    assert.equal(sent.body.includes(canary), false, `Provider body leaked ${field}`);
  }

  f.reopen();
  const restored = f.context(GITHUB_FULL_SUMMARY_SELECTOR);
  assert.deepEqual(restored.explanation, fullExplanations);
  assert.deepEqual(restored.citations, fullCitations);
  assert.equal(restored.findingCount, 4);
  assert.deepEqual(restored.selection, { totalFindings: 4, selectedFindings: 4, omittedFindings: 0 });
  assert.equal(restored.remainingMicros, 5_000_000 - f.attempts()[0].cost);
  assert.equal(f.context(first).explanation, null);
  assert.equal(f.sends.length, 1);
  assert.equal(f.attempts().length, 1);
  assert.equal(f.attempts()[0].state, 'settled');
  assert.equal(f.attempts()[0].report_hash, initial.reportVersion);
});

test('GitHub source chat reuses owner history, consent, quota and citations for the full report', async (t) => {
  const f = await fixture(t);
  const contextResult = f.githubContext();
  const context = contextResult.value as {
    scanId: string;
    platform: string;
    digest: string;
    reportVersion: string;
    epoch: string;
    revision: number;
    policyVersion: string | null;
    requiresSavedConsent?: true;
    enabled: boolean;
  };
  assert.equal(context.scanId, f.scanId);
  assert.equal(context.platform, 'source');
  assert.equal(context.enabled, true);
  assert.equal(context.requiresSavedConsent, true);
  assert.match(context.policyVersion ?? '', /^[a-f0-9]{64}$/);
  assert.throws(() => f.githubContext(f.foreignToken), errorCode(404, 'SCAN_NOT_FOUND'));

  const body = {
    epoch: context.epoch,
    revision: context.revision,
    mutationId: randomUUID(),
    reportVersion: context.reportVersion,
    question: 'Что проверить в полном отчёте?',
    consent: { accepted: true, policyVersion: context.policyVersion!, grantRevision: '0'.repeat(32) },
  };
  await assert.rejects(f.githubChat(body), errorCode(403, 'LLM_CONSENT_REQUIRED'));
  await assert.rejects(
    f.githubChat({ ...body, reportVersion: '0'.repeat(64) }),
    errorCode(409, 'LLM_STALE_REPORT'),
  );
  const grantRevision = f.grant(context.policyVersion!);
  const result = await f.githubChat({ ...body, consent: { ...body.consent, grantRevision } });
  result.write(() => {});
  assert.equal(f.sends.length, 1);
  assert.equal(f.attempts().length, 1);
  assert.equal(f.attempts()[0].state, 'settled');
  assert.equal(f.attempts()[0].report_hash, context.reportVersion);
  const sent = f.sends[0];
  assert.equal(sent.report.sourceSelection, 'all');
  assert.equal(sent.report.platform, 'source');
  assert.equal(sent.report.reportVersion, context.reportVersion);
  assert.deepEqual(sent.report.findings.map((finding) => finding.check).sort(), [
    'config',
    'secret',
    'vuln',
    'vuln',
  ]);
  assert.equal(
    sent.wire.response_format?.json_schema?.schema?.properties?.candidates?.items.properties.text.pattern,
    MODULEAPI_SOURCE_CHAT_PATTERN,
  );
  assert.match(sent.wire.messages[0].content, /exact CVE\/GHSA identifier/);
  assert.doesNotMatch(sent.wire.messages[0].content, /do not reproduce package identities or versions/);
  for (const expected of [
    'fixture-first-package',
    'fixture-rule-canary',
    'Improper neutralization allows an attacker',
  ]) {
    assert.equal(sent.body.includes(expected), true, `Provider chat body omitted ${expected}`);
  }
  assert.match((result.value as { reply?: { text?: string } }).reply?.text ?? '', /CVE-2099-10001/);
  assert.match((result.value as { reply: { text: string } }).reply.text, /fixture-first-package/);
  for (const canary of [
    reference.url,
    'fixture-luna-repo',
    manifest,
    'fixture-private-canary',
    'fixture-config-canary',
    f.owner.email,
    f.ownerToken,
    moduleApiBackendKey,
  ]) {
    assert.equal(sent.body.includes(canary), false, `Provider chat body leaked ${canary}`);
  }

  const history = f.githubHistory().value as {
    turns: Array<{ state: string; reply?: { sources: Array<{ finding: { findingId: string } }> } }>;
  };
  assert.equal(result.delivery?.outcome, 'completed');
  assert.ok(encodeDelivery(result.delivery!, 4096).lines.length > 0);
  assert.equal(history.turns.length, 1);
  assert.equal(history.turns[0].state, 'completed');
  assert.deepEqual(history.turns[0].reply?.sources.map((source) => source.finding.findingId).sort(), [
    'advisory-1',
    'advisory-2',
  ]);
  assert.deepEqual(f.saved(), []);
});

test('GitHub Luna preserves unknown usage and refuses to send the same source binding again after the storage hold expires', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const f = await fixture(t, 'unknown');
  const initial = f.context(first),
    body = consent(initial);
  await assert.rejects(f.explain(first, body), errorCode(502, 'LLM_PROVIDER_UNAVAILABLE'));
  const attempts = f.attempts();
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].state, 'dispatched');
  assert.equal(attempts[0].report_hash, initial.reportVersion);
  assert.ok(attempts[0].reserve_cost > 0);
  const budget = {
    limitMicros: 5_000_000,
    usedMicros: 0,
    heldMicros: attempts[0].reserve_cost,
    remainingMicros: 5_000_000 - attempts[0].reserve_cost,
  };
  assert.deepEqual(f.budget(), budget);

  now += f.configuration.policy.timeoutMs + 1;
  f.reopen();
  const blocked = f.context(first);
  assert.equal(blocked.admission, 'already-sent');
  assert.equal(blocked.explanation, null);
  assert.equal(blocked.remainingMicros, budget.remainingMicros);
  await assert.rejects(f.explain(first, body), errorCode(409, 'LLM_SOURCE_ALREADY_SENT'));
  assert.equal(f.sends.length, 1);
  assert.equal(f.credentialReads, 1);
  assert.deepEqual(f.attempts(), attempts);
  assert.deepEqual(f.budget(), budget);
  assert.deepEqual(f.saved(), []);
});

for (const scenario of [
  {
    mode: 'before-send',
    phase: 'connect',
    reason: 'rejected',
    usage: 'not-dispatched',
    quota: 'released',
    sends: 0,
  },
  {
    mode: 'upstream',
    phase: 'headers',
    reason: 'http_error',
    usage: 'unconfirmed',
    quota: 'dispatched',
    sends: 1,
  },
  {
    mode: 'invalid-reply',
    phase: 'content',
    reason: 'invalid_json',
    usage: 'estimated',
    quota: 'settled',
    sends: 1,
  },
] as const) {
  test(`GitHub generation distinguishes ${scenario.mode} from an answer in both operations`, async (t) => {
    const f = await fixture(t, scenario.mode);
    const expected = {
      'X-LLM-Failure-Phase': scenario.phase,
      'X-LLM-Failure-Reason': scenario.reason,
      'X-LLM-Attempt-Usage': scenario.usage,
      ...(scenario.mode === 'upstream' ? { 'X-LLM-Provider-Status': '502' } : {}),
    };
    const result = await f.explainResponse(first, consent(f.context(first)));
    assert.equal(result.status, 502);
    assert.deepEqual(result.headers, {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      ...expected,
    });
    assert.deepEqual(JSON.parse(result.body), { errorCode: 'LLM_PROVIDER_UNAVAILABLE' });
    assert.equal(f.attempts()[0].state, scenario.quota);
    assert.equal(f.sends.length, scenario.sends);

    const context = f.githubContext().value as {
      epoch: string;
      revision: number;
      reportVersion: string;
      policyVersion: string;
    };
    const body = {
      epoch: context.epoch,
      revision: context.revision,
      mutationId: randomUUID(),
      reportVersion: context.reportVersion,
      question: 'Что проверить в отчёте?',
      consent: {
        accepted: true,
        policyVersion: context.policyVersion,
        grantRevision: f.grant(context.policyVersion),
      },
    };
    const chat = await f.githubChat(body, 'ndjson');
    try {
      const delivery = chat.delivery!;
      assert.deepEqual({ ...diagnosticHeaders(delivery), ...githubAttemptUsageHeaders(delivery) }, expected);
      const frames = encodeDelivery(delivery, f.configuration.policy.outputTokens).lines.map((line) =>
        JSON.parse(line),
      );
      assert.deepEqual(
        frames.map((frame) => frame.type),
        scenario.usage === 'estimated' ? ['usage', 'error'] : ['error'],
      );
      assert.equal(frames.at(-1).receipt, scenario.usage === 'estimated' ? 'accepted' : 'unavailable');
      assert.equal(f.sends.length, scenario.sends * 2);
      assert.equal(f.attempts()[1].state, scenario.quota);
      const saved = f.githubHistory().value as { turns: { state: string; reply?: unknown }[] };
      assert.equal(saved.turns[0].state, 'failed');
      assert.equal(saved.turns[0].reply, undefined);
      // Unknown sends may retain a storage reservation, never a saved explanation.
      assert.equal(f.context(first).explanation, null);
    } finally {
      chat.release?.();
    }
  });
}

test('a failed Luna publication preserves its stored explanation and the confirmed estimate for that attempt', async (t) => {
  const f = await fixture(t);
  const body = consent(f.context(first));
  const result = await f.explainResponse(first, body, true);
  assert.equal(result.status, 503);
  assert.equal(result.headers['X-LLM-Failure-Phase'], 'publication');
  assert.equal(result.headers['X-LLM-Attempt-Usage'], 'estimated');
  assert.deepEqual(f.context(first).explanation, [explanations[first]]);
  assert.equal(f.attempts()[0].state, 'settled');
  const replay = await f.explainResponse(first, body, true);
  assert.equal(replay.headers['X-LLM-Failure-Phase'], 'publication');
  assert.equal(replay.headers['X-LLM-Attempt-Usage'], 'not-dispatched');
  assert.equal(f.sends.length, 1);
});

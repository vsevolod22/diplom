import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID, createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse, OutgoingHttpHeaders, OutgoingHttpHeader } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Module, type Provider } from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants.js';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import Database from 'better-sqlite3';
import { PublicImageModule, configurePublicImageIngress } from '../../oci/public-image.module.js';
import { AuthStore } from '../../auth/auth.store.js';
import { LedgerStore } from '../../ledger/ledger-store.js';
import { publicVulnerabilityFixture } from '../../scans/public-vulnerability.fixture.js';
import { CURRENT_DB_POLICY } from '../../worker/cve-db-policy.mjs';
import { normalizeAdvisory } from '../../worker/vuln-advisory.js';
import { ReportReader } from '../report-context.js';
import { LlmRuntime } from '../llm.service.js';
import { LlmQuotaRuntime } from '../quota-runtime.js';
import { QuotaLedger } from '../quota-ledger.js';
import { quotaPolicyFromEnvironment } from '../quota-policy.js';
import { HistoryRuntime, HISTORY_AUTHORITY } from '../history-runtime.js';
import { HistoryStore } from '../history-store.js';
import { HISTORY } from '../history-contract.js';
import { PROVIDER_RUNTIME_OPTIONS, type ProviderRuntimeOptions } from '../provider-runtime.js';
import type { OpenAiServerConfiguration } from '../openai-environment.js';
import { createOpenAiPolicy, OPENAI_ENDPOINT } from '../openai-policy.js';
import { prepareOpenAiSummary, prepareOpenAiChat } from '../openai-prepared-request.js';
import type { HistoryContext } from '../history-context.js';
import type { OpenAiGuardedTransport } from '../openai-provider.js';
import {
  OPENAI_ESTIMATE_SOURCE,
  LEGACY_SCANNER_DATA,
  PUBLIC_SCANNER_DATA,
} from '../provider-browser-contract.js';
import { openAiSettings, openAiPrompts, syntheticOpenAiKey } from './openai-core.fixture.js';
import { quotaEnv } from './quota-fixtures.js';
import { completedLegacyFourCheckFixture } from './legacy-summary.fixture.js';
import { policyFromEnvironment } from '../policy.js';
import { fixtureEnv } from './fixtures.js';
import { setFixtureChatGrant } from './public-chat-consent.fixture.js';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

async function until(check: () => boolean) {
  for (let i = 0; i < 200; i++) {
    if (check()) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail('bounded wait for server terminal state expired');
}

type AttemptRow = {
  id: string;
  state: string;
  request_hash: string;
  input: number;
  output: number;
  cost: number;
  reserve_input: number;
  reserve_output: number;
  reserve_cost: number;
  quota_policy: string;
};

// Real cookie/owner/report/history/SQLite/routes; only the remote network boundary is synthetic.
test(
  'OpenAI runtime actual Nest routes: durable paid summary/chat and guarded failure lifecycle',
  { timeout: 60000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'openai-runtime-http-')),
      origin = 'http://127.0.0.1:8081';
    const env = {
      AUTH_DB_PATH: join(dir, 'auth.sqlite'),
      SCAN_LEDGER_PATH: join(dir, 'ledger.sqlite'),
      AUTH_ORIGIN: origin,
      AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
      SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'true',
      SCAN_BROWSER_ALLOWED_USER_IDS: '',
      LLM_HISTORY_ENABLED: 'true',
      LLM_HISTORY_REVISION: HISTORY.version,
      LLM_HISTORY_AUTHORITY: HISTORY_AUTHORITY,
    };
    const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
    Object.assign(process.env, env);
    const historyPath = join(dir, 'llm-history.sqlite'),
      quotaPath = join(dir, 'llm-usage.sqlite');
    new HistoryStore(historyPath, true).close();
    const quotaPolicy = quotaPolicyFromEnvironment({
      ...quotaEnv,
      LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
      LLM_QUOTA_USER_COST_USD: undefined,
      LLM_QUOTA_SCAN_COST_USD: undefined,
      LLM_QUOTA_OBSERVATION_COST_USD: undefined,
      LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
      LLM_QUOTA_USER_INPUT: '1000000',
      LLM_QUOTA_SCAN_INPUT: '1000000',
      LLM_QUOTA_USER_OUTPUT: '100000',
      LLM_QUOTA_SCAN_OUTPUT: '100000',
    })!;
    assert.ok(quotaPolicy);
    const policy = createOpenAiPolicy(
      { ...openAiSettings, monetaryLimit: 'uncapped', requestBudgetMicros: null, timeoutMs: 5000 },
      openAiPrompts,
    )!;
    assert.ok(policy);
    const configured: OpenAiServerConfiguration = {
      policy,
      accountingRevision: 'runtime-independent',
      maxConcurrent: 2,
      spending: { userBudgetMicros: null, scanBudgetMicros: null },
    };
    let configuration: OpenAiServerConfiguration | null = configured;
    let quota = new QuotaLedger(quotaPath, quotaPolicy, Date.now, true);
    let app: NestExpressApplication | undefined,
      base = '',
      owner = '',
      cookie = '',
      otherCookie = '';
    let sends = 0,
      credentialReads = 0,
      fallbackCalls = 0,
      mode: 'valid' | 'unknown' | 'http-error' = 'valid';
    let beforeGuard: (() => void | Promise<void>) | undefined,
      afterSend: (() => void | Promise<void>) | undefined;
    const events: string[] = [],
      payloads: string[] = [];
    const rows = (): AttemptRow[] => {
      const db = new Database(quotaPath, { readonly: true });
      try {
        return db.prepare('SELECT * FROM quota_attempt ORDER BY rowid').all() as AttemptRow[];
      } finally {
        db.close();
      }
    };
    const history = () => app!.get(HistoryRuntime).store();
    const transport: OpenAiGuardedTransport = {
      async sendGuarded(endpoint, init, guard) {
        assert.equal(endpoint, OPENAI_ENDPOINT);
        assert.equal(init.redirect, 'error');
        const body = String(init.body),
          wire = JSON.parse(body),
          context = JSON.parse(wire.messages[1].content);
        const report = context.report ?? context;
        const prepared = context.report
          ? prepareOpenAiChat(context as HistoryContext, policy)
          : prepareOpenAiSummary(report, policy);
        assert.equal(
          body,
          prepared.body,
          'the same full prepared payload is reserved and dispatched, not rebuilt differently',
        );
        const hash = createHash('sha256').update(body).digest('hex');
        const reserved = rows().at(-1)!;
        assert.equal(reserved.state, 'reserved');
        assert.equal(reserved.request_hash, hash);
        assert.deepEqual(
          {
            input: reserved.reserve_input,
            output: reserved.reserve_output,
            costMicros: reserved.reserve_cost,
          },
          prepared.reserve,
        );
        const accounting = JSON.parse(reserved.quota_policy).paidAccounting;
        assert.equal(accounting.provider, 'OpenAI');
        assert.equal(accounting.monetaryLimit, 'uncapped');
        assert.equal(accounting.requestBudgetMicros, null);
        await beforeGuard?.();
        guard(() => {
          assert.equal(rows().at(-1)!.state, 'dispatched', 'dispatch commit precedes actual synthetic send');
          sends++;
          events.push('send');
          payloads.push(body);

          return undefined;
        });
        await afterSend?.();

        if (init.signal?.aborted) {
          throw new Error('synthetic transport aborted');
        }

        if (mode === 'http-error') {
          return new Response('PRIVATE_REMOTE_BODY', { status: 429 });
        }

        const binding = {
          scanId: report.scanId,
          digest: report.digest,
          platform: report.platform,
          reportVersion: report.reportVersion,
        };
        const text = 'Сканер сообщил о находке; эксплуатация не установлена.';
        const value = context.report
          ? { ...binding, text, citations: [report.findings[0].findingId] }
          : { ...binding, hypotheses: [{ text, citations: [report.findings[0].findingId] }] };

        return new Response(
          JSON.stringify({
            model: policy.model,
            service_tier: 'default',
            ...(mode === 'unknown'
              ? {}
              : { usage: { prompt_tokens: 500, completion_tokens: 32, total_tokens: 532 } }),
            choices: [
              { finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(value) } },
            ],
          }),
          { headers: { 'content-type': 'application/json' } },
        );
      },
    };
    const options: ProviderRuntimeOptions = {
      environment: () => ({ LLM_PROVIDER: 'openai', OPENAI_MONETARY_LIMIT: 'uncapped' }),
      configuration: () => configuration,
      quotaPolicy: () => quotaPolicy,
      credentialReady: () => true,
      credential: () => {
        credentialReads++;

        return syntheticOpenAiKey;
      },
      transport: () => transport,
    };
    const originalObserve = QuotaLedger.prototype.observeOpenAi;
    t.mock.method(
      QuotaLedger.prototype,
      'observeOpenAi',
      function (this: QuotaLedger, ...args: Parameters<typeof originalObserve>) {
        const accepted = originalObserve.apply(this, args);
        events.push(accepted ? 'receipt' : 'unknown');

        if (accepted) {
          assert.equal(rows().at(-1)!.state, 'settled');
          assert.equal(rows().at(-1)!.cost, 564);
        }

        return accepted;
      },
    );
    const originalSummary = HistoryStore.prototype.writeSummary;
    t.mock.method(
      HistoryStore.prototype,
      'writeSummary',
      function (this: HistoryStore, ...args: Parameters<typeof originalSummary>) {
        assert.equal(rows().at(-1)!.state, 'settled');
        assert.equal(rows().at(-1)!.cost, 564);
        const result = originalSummary.apply(this, args);
        events.push('summary-commit');

        return result;
      },
    );
    const originalFinish = HistoryStore.prototype.finish;
    t.mock.method(
      HistoryStore.prototype,
      'finish',
      function (this: HistoryStore, ...args: Parameters<typeof originalFinish>) {
        assert.equal(rows().at(-1)!.state, 'settled');
        assert.equal(rows().at(-1)!.cost, 564);
        const result = originalFinish.apply(this, args);
        events.push('chat-commit');

        return result;
      },
    );
    const start = async () => {
      const providers = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, PublicImageModule) as Provider[];
      class RuntimeFixtureModule {}
      Module({
        imports: Reflect.getMetadata(MODULE_METADATA.IMPORTS, PublicImageModule),
        controllers: Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, PublicImageModule),
        providers: [
          ...providers.map((provider) =>
            typeof provider === 'object' && 'provide' in provider && provider.provide === HistoryRuntime
              ? { provide: HistoryRuntime, useValue: new HistoryRuntime(historyPath) }
              : provider,
          ),
          { provide: PROVIDER_RUNTIME_OPTIONS, useValue: options },
        ],
      })(RuntimeFixtureModule);
      app = await NestFactory.create<NestExpressApplication>(RuntimeFixtureModule, {
        logger: false,
        bodyParser: false,
      });
      app.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const writeHead = res.writeHead;
        res.writeHead = function (
          this: ServerResponse,
          ...args: [
            number,
            (string | OutgoingHttpHeaders | OutgoingHttpHeader[])?,
            (OutgoingHttpHeaders | OutgoingHttpHeader[])?,
          ]
        ) {
          const route = /\/browser\/scans\/([^/]+)\/llm\/(summary|chat)$/.exec(req.url ?? '');

          if (req.method === 'POST' && args[0] === 200 && route) {
            // Independent reader at the actual first-byte boundary proves visibility of the durable commit.
            const db = new Database(historyPath, { readonly: true });
            try {
              if (route[2] === 'summary') {
                const stored = (
                  db.prepare('SELECT content FROM llm_summary').all() as { content: string }[]
                ).map((row) => JSON.parse(row.content));
                assert.ok(
                  stored.some((record) => record.value.scanId === route[1]),
                  'no HTTP summary success before SQLite commit',
                );
              } else {
                const heads = (
                  db.prepare('SELECT content FROM history_head').all() as { content: string }[]
                ).map((row) => JSON.parse(row.content));
                const head = heads.find((value) =>
                  value.turns.some((turn: { report: { scanId: string } }) => turn.report.scanId === route[1]),
                );
                assert.ok(head, 'chat success/delivery requires a persisted head');
                assert.equal(head.pending, null);
                assert.ok(
                  ['completed', 'failed', 'cancelled', 'interrupted'].includes(head.turns.at(-1).state),
                );
              }
            } finally {
              db.close();
            }
            events.push('publish');
          }

          return Reflect.apply(writeHead, this, args);
        };
        next();
      });
      configurePublicImageIngress(app);
      app.get(LlmQuotaRuntime).ledger = () => quota;
      t.mock.method(app.get(LlmRuntime), 'provider', () => {
        fallbackCalls++;
        assert.fail('OpenAI must not auto-fallback to OpenRouter');
      });
      await app.listen(0, '127.0.0.1');
      base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}/api/v1`;
    };
    const path = (id: string, endpoint: string) => `${base}/browser/scans/${id}/llm/${endpoint}`;
    const get = (id: string, endpoint: string, token = cookie) =>
      fetch(path(id, endpoint), { headers: { cookie: token } });
    const post = (
      id: string,
      endpoint: string,
      body: unknown,
      accept = 'application/json',
      signal?: AbortSignal,
    ) =>
      fetch(path(id, endpoint), {
        method: 'POST',
        headers: { cookie, origin, accept, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      });
    const summaryInput = async (id: string) => {
      const response = await get(id, 'context');
      assert.equal(response.status, 200);
      const context = await response.json();

      return {
        intent: 'explicit',
        reportVersion: context.reportVersion,
        consent: { accepted: true, policyVersion: context.policyVersion },
      };
    };
    let grantRevision = '0'.repeat(32);
    const chatInput = async (id: string) => {
      const response = await get(id, 'chat/context');
      assert.equal(response.status, 200);
      const h = await response.json();

      return {
        epoch: h.epoch,
        revision: h.revision,
        reportVersion: h.reportVersion,
        mutationId: randomUUID(),
        question: 'Что проверить по находке?',
        consent: { accepted: true, policyVersion: h.policyVersion, grantRevision },
      };
    };
    const seed = (key: string, publicProfile = false) => {
      const scans = app!.get(LedgerStore).ledger!;

      if (!publicProfile) {
        const fixture = completedLegacyFourCheckFixture();
        const id = scans.enqueue({ ...fixture.target, subject: owner, idempotencyKey: key }).scanId,
          job = scans.claim()!;
        assert.equal(
          scans.finishCombined(id, job.attempts, fixture.outcomes, fixture.config, job.leaseToken),
          true,
        );

        return id;
      }

      const report = publicVulnerabilityFixture();
      assert.equal(report.vuln?.outcome, 'checked');

      if (report.vuln?.outcome === 'checked') {
        report.vuln.findings = report.vuln.findings.slice(0, 1);
        const finding = report.vuln.findings[0];
        finding.advisory = normalizeAdvisory(
          {
            DataSource: { ID: 'nvd' },
            Language: 'en',
            Title: 'Memory handling flaw',
            Description: 'An attacker can corrupt memory.',
          },
          finding.provenanceRef,
          finding.cveId,
        );
      }

      const id = scans.enqueue({
        ...report.receipt,
        subject: owner,
        idempotencyKey: key,
        scope: 'image',
        checks: '["sbom","vuln"]',
        cvePolicy: CURRENT_DB_POLICY,
      }).scanId;
      const job = scans.claim()!;
      assert.equal(scans.finishArchive(id, job.attempts, report, undefined, job.leaseToken), true);

      return id;
    };
    const setChatGrant = (policyVersion: string | null) => {
      grantRevision = setFixtureChatGrant(
        app!.get(AuthStore),
        cookie.slice('demo_session='.length),
        policyVersion,
      );
    };
    const renew = () => {
      cookie = `demo_session=${app!.get(AuthStore).createSession(owner)}`;
    };
    const revoke = () => app!.get(AuthStore).revoke(cookie.slice('demo_session='.length));
    try {
      await start();
      const register = async (name: string) => {
        const response = await fetch(`${base}/auth/register`, {
          method: 'POST',
          headers: { origin, 'content-type': 'application/json' },
          body: JSON.stringify({
            email: `${name}@example.invalid`,
            password: 'offline-runtime-test-only-1234',
          }),
        });
        assert.equal(response.status, 201);

        return {
          id: ((await response.json()) as { id: string }).id,
          cookie: response.headers.get('set-cookie')!.split(';')[0],
        };
      };
      const registered = await register('owner');
      owner = registered.id;
      cookie = registered.cookie;
      otherCookie = (await register('other')).cookie;
      const legacy = seed('legacy'),
        publicId = seed('public', true);

      await t.test(
        'free OpenRouter translation stays eligible and consent-gated alongside uncapped OpenAI summary/chat',
        async (t) => {
          const runtime = app!.get(LlmRuntime);
          const freePolicy = policyFromEnvironment({
            ...fixtureEnv,
            LLM_FREE_ONLY: 'true',
            LLM_MODEL: 'dots-studio/dots-3-note-preview:free',
            LLM_PROVIDER_ALLOWLIST: 'atlas-cloud/fp8',
            LLM_RETENTION: 'no-training',
            LLM_REQUEST_BUDGET_USD: '0',
            LLM_INPUT_PRICE_PER_MILLION_USD: '0',
            LLM_OUTPUT_PRICE_PER_MILLION_USD: '0',
            LLM_REQUEST_PRICE_USD: '0',
          });
          assert.ok(freePolicy);
          t.mock.method(runtime, 'policy', () => freePolicy);
          t.mock.method(runtime, 'credentialStatus', () => 'metadata-valid');

          const assertNoProviderActivity = (stage: string) => {
            assert.deepEqual(
              { sends, credentialReads, fallbackCalls, attempts: rows().length },
              { sends: 0, credentialReads: 0, fallbackCalls: 0, attempts: 0 },
              stage,
            );
          };
          for (const [id, data] of [
            [legacy, LEGACY_SCANNER_DATA],
            [publicId, PUBLIC_SCANNER_DATA],
          ]) {
            const response = await get(id, 'context');
            assert.equal(response.status, 200);
            const context = await response.json();
            assert.equal(context.enabled, true);
            assert.equal(context.summaryResultRead, true);
            assert.deepEqual(context.disclosure, {
              provider: 'OpenAI',
              model: policy.model,
              retention: 'no-training',
              operatorApprovedRouting: true,
              providerComplianceNotProvenByDeclaration: true,
              zeroDataRetentionVerified: false,
              costBasis: OPENAI_ESTIMATE_SOURCE,
              estimatedPrice: { unit: 'microUSD-per-million-tokens', input: 1_000_000, output: 2_000_000 },
              data,
              monetaryLimit: 'uncapped',
              requestBudgetMicros: null,
              userBudgetMicros: null,
              scanBudgetMicros: null,
            });
            const readiness = await (await get(id, 'readiness')).json();
            assert.deepEqual(readiness, {
              scanId: context.scanId,
              digest: context.digest,
              platform: context.platform,
              reportVersion: context.reportVersion,
              status: 'locally-configured',
              localReady: true,
              blockers: [],
              credential: 'environment-valid',
              quota: 'available',
              history: 'available',
              accounting: 'configured',
              provider: {
                name: 'OpenAI',
                model: policy.model,
                status: 'configured-unprobed',
                liveVerified: false,
              },
              generationVerified: false,
              requiresConsent: true,
              acceptsCredentials: false,
              setupAction: 'operator-server-environment-configuration',
            });
          }
          const report = app!.get(ReportReader).read({ subject: owner, scope: ['scan:read'] }, publicId);
          const finding = report.findings.find((f) => f.check === 'vuln')!;
          const response = await get(
            publicId,
            `translation/context?findingId=${finding.findingId}&assessmentIndex=0`,
          );
          assert.equal(response.status, 200, await response.clone().text());
          const translation = await response.json();
          assert.equal(translation.enabled, true);
          assert.match(translation.policyVersion, /^[a-f0-9]{64}$/);
          assert.equal(translation.disclosure.provider, 'OpenRouter');
          assert.equal(translation.disclosure.model, freePolicy.model);
          assert.equal(translation.disclosure.freeOnly, true);
          assert.deepEqual(translation.disclosure.maxPrice, { prompt: 0, completion: 0, request: 0 });

          const readinessResponse = await get(publicId, 'translation/readiness');
          assert.equal(readinessResponse.status, 200, await readinessResponse.clone().text());
          const readiness = await readinessResponse.json();
          assert.equal(readiness.operation, 'translation');
          assert.equal(readiness.localReady, true);
          assert.deepEqual(readiness.blockers, []);
          assert.equal(readiness.quota, 'available');
          assert.equal(readiness.provider.name, 'OpenRouter');
          assert.equal(readiness.generationVerified, false);
          assert.equal(readiness.requiresConsent, true);
          assertNoProviderActivity('passive context and readiness never open either provider');

          const input = {
            reportVersion: translation.reportVersion,
            findingId: translation.findingId,
            assessmentIndex: translation.assessmentIndex,
            sourceVersion: translation.sourceVersion,
            targetLanguage: 'ru',
            intent: 'manual',
          };
          const missing = await post(publicId, 'translation', input);
          assert.equal(missing.status, 400);
          assert.deepEqual(await missing.json(), { errorCode: 'LLM_INVALID_REQUEST' });
          const absent = await post(publicId, 'translation', { ...input, consent: null });
          assert.equal(absent.status, 403);
          assert.deepEqual(await absent.json(), { errorCode: 'LLM_CONSENT_REQUIRED' });
          const staleVersion =
            (translation.policyVersion.startsWith('a') ? 'b' : 'a') + translation.policyVersion.slice(1);
          const stale = await post(publicId, 'translation', {
            ...input,
            consent: { accepted: true, policyVersion: staleVersion },
          });
          assert.equal(stale.status, 409);
          assert.deepEqual(await stale.json(), { errorCode: 'LLM_STALE_POLICY' });
          assertNoProviderActivity(
            'unconsented translation never reserves, reads a credential or dispatches',
          );

          for (const id of [legacy, publicId]) {
            for (const endpoint of ['usage', 'chat/usage']) {
              const usageResponse = await get(id, endpoint);
              assert.equal(usageResponse.status, 200);
              const usage = await usageResponse.json();
              assert.equal(usage.available, true);
              assert.equal(usage.monetaryLimit, 'uncapped');
              assert.equal(usage.user.remaining.costMicros, null);
              assert.equal(usage.scan.remaining.costMicros, null);
            }
          }
          assertNoProviderActivity('passive paid usage never opens either provider');
        },
      );

      let savedSummary: unknown, retainedInput: Awaited<ReturnType<typeof chatInput>>;
      await t.test('summary paid reserve→dispatch→receipt→commit and owner-only passive reload', async () => {
        for (const id of [legacy, publicId]) {
          const before = sends,
            startEvent = events.length;
          const response = await post(id, 'summary', await summaryInput(id));
          assert.equal(response.status, 200, await response.clone().text());
          const value = await response.json();
          assert.deepEqual(events.slice(startEvent), ['send', 'receipt', 'summary-commit', 'publish']);
          assert.equal(sends, before + 1);
          assert.equal(response.headers.get('x-llm-summary-retention'), 'durable-owner-scan');
          const reload = await get(id, 'summary');
          assert.equal(reload.status, 200);
          assert.deepEqual(await reload.json(), value);
          assert.equal(sends, before + 1);
          assert.equal((await get(id, 'summary', otherCookie)).status, 404);

          if (id === legacy) {
            savedSummary = value;
            const sent = JSON.parse(JSON.parse(payloads.at(-1)!).messages[1].content);
            assert.equal(sent.profile, undefined);
            assert.equal(sent.findings.length, 6);
          }
        }
      });
      await t.test(
        'JSON and NDJSON chat commit paid receipts before publication; mutation replay never sends twice',
        async () => {
          const legacyTerms = (await chatInput(legacy)).consent.policyVersion;
          const publicTerms = (await chatInput(publicId)).consent.policyVersion;
          assert.notEqual(
            legacyTerms,
            publicTerms,
            'same paid runtime has distinct legacy and public report disclosures',
          );
          setChatGrant(legacyTerms);
          const ungranted = await post(publicId, 'chat', await chatInput(publicId));
          assert.equal(ungranted.status, 403);
          assert.deepEqual(await ungranted.json(), { errorCode: 'LLM_CONSENT_REQUIRED' });
          for (const accept of ['application/json', 'application/x-ndjson']) {
            const input = await chatInput(legacy),
              startEvent = events.length,
              before = sends;
            const response = await post(legacy, 'chat', input, accept);
            assert.equal(response.status, 200, await response.clone().text());
            assert.deepEqual(events.slice(startEvent), ['send', 'receipt', 'chat-commit', 'publish']);
            assert.equal(history().snapshot(owner, legacy).turns.at(-1)!.state, 'completed');

            if (accept === 'application/json') {
              const value = await response.json();
              assert.equal(value.reply.kind, 'hypothesis');
            } else {
              assert.match(response.headers.get('content-type')!, /application\/x-ndjson/);
              const frames = (await response.text())
                .trim()
                .split('\n')
                .map((line) => JSON.parse(line));
              const usage = frames.find((frame) => frame.type === 'usage').usage;
              assert.deepEqual(usage, {
                input: 500,
                output: 32,
                costMicros: 564,
                source: OPENAI_ESTIMATE_SOURCE,
              });
              assert.equal(frames.at(-1).outcome, 'completed');
              assert.ok(frames.every((frame) => frame.nativeProviderStream === false));
            }

            const duplicate = await post(legacy, 'chat', input, 'application/x-ndjson');
            assert.equal(duplicate.status, 200);
            const frames = (await duplicate.text())
              .trim()
              .split('\n')
              .map((line) => JSON.parse(line));
            assert.equal(frames.length, 1);
            assert.equal(frames[0].outcome, 'duplicate');
            assert.equal(sends, before + 1);
            retainedInput = input;
          }
          const session = cookie;
          renew();
          assert.equal((await get(legacy, 'history')).status, 200);
          assert.equal((await get(legacy, 'history', otherCookie)).status, 404);
          assert.equal((await get(legacy, 'history', session)).status, 200);
          const before = sends;
          await app!.close();
          app = undefined;
          quota.close();
          quota = new QuotaLedger(quotaPath, quotaPolicy);
          await start();
          renew();
          const reload = await get(legacy, 'summary');
          assert.equal(reload.status, 200);
          assert.deepEqual(await reload.json(), savedSummary);
          const replay = await post(legacy, 'chat', retainedInput!);
          assert.equal(replay.status, 200);
          assert.equal(sends, before);
          assert.equal(
            history()
              .snapshot(owner, legacy)
              .turns.filter((turn) => turn.state === 'completed').length,
            2,
          );
        },
      );

      await t.test(
        'unknown usage and HTTP errors never refund or invent paid receipts; NDJSON failure is durable and replayable',
        async () => {
          for (const failure of ['unknown', 'http-error'] as const) {
            const id = seed(`failure-${failure}`);
            mode = failure;
            try {
              const input = await chatInput(id),
                before = sends;
              const response = await post(id, 'chat', input, 'application/x-ndjson');
              assert.equal(response.status, 200, await response.clone().text());
              const frames = (await response.text())
                .trim()
                .split('\n')
                .map((line) => JSON.parse(line));
              assert.equal(frames.length, 1);
              assert.equal(frames[0].type, 'error');
              assert.equal(frames[0].receipt, 'unavailable');
              assert.doesNotMatch(JSON.stringify(frames), /PRIVATE_REMOTE_BODY|synthetic_openai/);
              const row = rows().at(-1)!;
              assert.equal(row.state, 'dispatched');
              assert.equal(row.cost, row.reserve_cost);
              assert.ok(row.cost > 0);
              assert.equal(history().snapshot(owner, id).turns.at(-1)!.state, 'failed');
              assert.equal((await post(id, 'chat', input)).status, 200);
              assert.equal(sends, before + 1);
            } finally {
              mode = 'valid';
            }
          }
        },
      );

      setChatGrant(null);
      await t.test(
        'stale consent/report, foreign owner and forged DTO are rejected before any reservation or credential read',
        async () => {
          const id = seed('stale-inputs'),
            summary = await summaryInput(id),
            chat = await chatInput(id);
          const before = { sends, reads: credentialReads, attempts: rows().length };
          for (const [endpoint, body] of [
            ['summary', summary],
            ['chat', chat],
          ] as const) {
            assert.equal((await post(id, endpoint, { ...body, reportVersion: 'e'.repeat(64) })).status, 409);
            assert.equal(
              (
                await post(id, endpoint, {
                  ...body,
                  consent: { ...body.consent, policyVersion: 'e'.repeat(64) },
                })
              ).status,
              409,
            );
            assert.equal((await post(id, endpoint, { ...body, owner: 'forged-owner' })).status, 400);
            assert.equal(
              (await post(id, endpoint, { ...body, consent: { ...body.consent, accepted: false } })).status,
              403,
            );
            const response = await fetch(path(id, endpoint), {
              method: 'POST',
              headers: { origin, cookie: otherCookie, 'content-type': 'application/json' },
              body: JSON.stringify(body),
            });
            assert.equal(response.status, 404);
          }
          assert.equal((await fetch(path(id, 'context'))).status, 401);
          assert.deepEqual({ sends, reads: credentialReads, attempts: rows().length }, before);
        },
      );
      await t.test(
        'durable summary/chat commit failure never publishes success or refunds the already settled paid receipt',
        async () => {
          for (const operation of ['summary', 'chat'] as const) {
            const id = seed(`commit-failure-${operation}`);

            if (operation === 'chat') {
              setChatGrant((await chatInput(id)).consent.policyVersion);
            }

            const input = operation === 'summary' ? await summaryInput(id) : await chatInput(id);
            const store = history(),
              before = sends;
            const commit =
              operation === 'summary'
                ? t.mock.method(store, 'writeSummary', () => {
                    throw new Error('offline injected commit failure');
                  })
                : t.mock.method(store, 'finish', () => {
                    throw new Error('offline injected commit failure');
                  });
            try {
              const response = await post(id, operation, input);
              assert.equal(response.status, 503, await response.clone().text());
              assert.doesNotMatch(await response.text(), /offline injected commit failure|synthetic_openai/);
              assert.equal(sends, before + 1);
              assert.equal(rows().at(-1)!.state, 'settled');
              assert.equal(rows().at(-1)!.cost, 564);
            } finally {
              commit.mock.restore();
            }

            if (operation === 'summary') {
              assert.equal((await get(id, 'summary')).status, 404);
            } else {
              assert.equal(history().snapshot(owner, id).turns.at(-1)!.state, 'failed');
            }
          }
        },
      );
      await t.test(
        'stale policy/session before send refuses with zero dispatch and releases only reserved attempts',
        async () => {
          for (const change of ['policy', 'session'] as const) {
            const id = seed(`before-${change}`),
              input = await chatInput(id),
              before = sends;
            beforeGuard = () => {
              if (change === 'policy') {
                configuration = null;
              } else {
                revoke();
              }
            };
            try {
              const response = await post(id, 'chat', input);
              assert.ok(response.status >= 400, await response.clone().text());
              assert.equal(sends, before);
              assert.equal(rows().at(-1)!.state, 'released');
              assert.equal(rows().at(-1)!.cost, 0);
            } finally {
              beforeGuard = undefined;
              configuration = configured;
              renew();
            }
          }
        },
      );
      await t.test(
        'stale policy/session after send accounts trusted paid receipt but cannot publish success',
        async () => {
          for (const change of ['policy', 'session'] as const) {
            const id = seed(`after-${change}`),
              input = await summaryInput(id),
              before = sends;
            afterSend = () => {
              if (change === 'policy') {
                configuration = null;
              } else {
                revoke();
              }
            };
            try {
              const response = await post(id, 'summary', input);
              assert.ok(response.status >= 400, await response.clone().text());
              assert.equal(sends, before + 1);
              assert.equal(rows().at(-1)!.state, 'settled');
              assert.equal(rows().at(-1)!.cost, 564);
            } finally {
              afterSend = undefined;
              configuration = configured;
              renew();
            }
            assert.equal((await get(id, 'summary')).status, 404);
          }
        },
      );
      await t.test(
        'chat post-send stale policy/session suppresses both JSON/NDJSON success after accepting real paid usage',
        async () => {
          for (const change of ['policy', 'session'] as const) {
            const id = seed(`chat-after-${change}`),
              input = await chatInput(id),
              before = sends;
            afterSend = () => {
              if (change === 'policy') {
                configuration = null;
              } else {
                revoke();
              }
            };
            try {
              const response = await post(
                id,
                'chat',
                input,
                change === 'policy' ? 'application/x-ndjson' : 'application/json',
              );
              assert.ok(response.status >= 400, await response.clone().text());
              assert.equal(sends, before + 1);
              assert.equal(rows().at(-1)!.state, 'settled');
              assert.equal(rows().at(-1)!.cost, 564);
            } finally {
              afterSend = undefined;
              configuration = configured;
              renew();
            }
            assert.equal(history().snapshot(owner, id).turns.at(-1)!.state, 'failed');
            const saved = await (await get(id, 'history')).json();
            assert.equal(
              saved.turns.filter((turn: { state: string }) => turn.state === 'completed').length,
              0,
            );
          }
        },
      );
      await t.test(
        'actual HTTP cancellation before/after send cannot publish; only unsent reservation is released',
        async () => {
          for (const stage of ['before', 'after'] as const) {
            const id = seed(`cancel-${stage}`),
              input = await chatInput(id),
              entered = deferred(),
              resume = deferred(),
              before = sends;
            const hook = async () => {
              entered.resolve();
              await resume.promise;
            };

            if (stage === 'before') {
              beforeGuard = hook;
            } else {
              afterSend = hook;
            }

            const controller = new AbortController();
            const pending = post(id, 'chat', input, 'application/json', controller.signal);
            const rejected = assert.rejects(pending);
            try {
              await entered.promise;
              controller.abort();
              await rejected;
              // Allow the actual request close to reach the controller before advancing the synthetic network boundary.
              await new Promise((resolve) => setTimeout(resolve, 30));
              resume.resolve();
              await until(() => history().snapshot(owner, id).pending === null);
              assert.equal(sends, before + (stage === 'after' ? 1 : 0));
              const row = rows().at(-1)!;
              assert.equal(row.state, stage === 'before' ? 'released' : 'dispatched');
              assert.equal(row.cost, stage === 'before' ? 0 : row.reserve_cost);
              assert.notEqual(history().snapshot(owner, id).turns.at(-1)!.state, 'completed');
            } finally {
              resume.resolve();
              beforeGuard = undefined;
              afterSend = undefined;
            }
          }
        },
      );
      setChatGrant(null);
      await t.test(
        'missing config refuses real routes with no OpenRouter fallback or credential reads',
        async () => {
          const id = seed('missing-config'),
            summary = await summaryInput(id),
            chat = await chatInput(id),
            before = sends,
            reads = credentialReads;
          configuration = null;
          try {
            const context = await (await get(id, 'context')).json();
            assert.equal(context.enabled, false);
            assert.equal(context.disclosure, null);
            const readiness = await (await get(id, 'readiness')).json();
            assert.equal(readiness.localReady, false);
            assert.ok(readiness.blockers.includes('configuration-required'));
            assert.ok(readiness.blockers.includes('accounting-configuration-required'));
            assert.equal((await post(id, 'summary', summary)).status, 503);
            assert.equal((await post(id, 'chat', chat)).status, 503);
            assert.equal(sends, before);
            assert.equal(credentialReads, reads);
            assert.equal(fallbackCalls, 0);
          } finally {
            configuration = configured;
          }
        },
      );
      assert.equal(fallbackCalls, 0);
    } finally {
      beforeGuard = undefined;
      afterSend = undefined;
      await app?.close();
      quota.close();
      t.mock.restoreAll();
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

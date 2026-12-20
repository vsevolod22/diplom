import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { HttpException, ServiceUnavailableException, type INestApplication } from '@nestjs/common';
import Database from 'better-sqlite3';
import { AuthStore, REPORT_PREFERENCES_REVISION } from '../../auth/auth.store.js';
import { LedgerStore } from '../../ledger/ledger-store.js';
import { OciResolver } from '../../oci/oci-resolver.js';
import { publicVulnerabilityFixture } from '../../scans/public-vulnerability.fixture.js';
import { PublicImageScansService } from '../../scans/public-image-scans.service.js';
import { CURRENT_DB_POLICY } from '../../worker/cve-db-policy.mjs';
import { normalizeAdvisory } from '../../worker/vuln-advisory.js';
import { LlmRuntime, LlmService } from '../llm.service.js';
import {
  createOpenAiAccountingPolicy,
  createOpenAiQuotaContext,
  OPENAI_COST_BASIS,
} from '../openai-accounting.js';
import { prepareOpenAiSummary } from '../openai-prepared-request.js';
import { observeOpenAiUsage } from '../openai-usage.js';
import { OPENROUTER_ENDPOINT, OpenRouterProvider } from '../openrouter-provider.js';
import type { BodySendGuard, GuardedTransport } from '../openrouter-transport.js';
import { policyFromEnvironment, PUBLIC_FREE_MODEL, PUBLIC_FREE_PROVIDER } from '../policy.js';
import { prepareHistory, prepareTranslation } from '../prepared-request.js';
import { diagnostic } from '../provider-diagnostic.js';
import { QuotaLedger } from '../quota-ledger.js';
import {
  DAY,
  quotaDenial,
  quotaPolicyFromEnvironment,
  quotaUnavailable,
  usageObservation,
} from '../quota-policy.js';
import { LlmQuotaRuntime } from '../quota-runtime.js';
import { ReportReader } from '../report-context.js';
import { translationPolicy, type TranslationBinding } from '../translation-contract.js';
import { registerTranslationIngress } from '../translation-ingress.js';
import { fakeKey, fixtureEnv } from './fixtures.js';
import { makeOpenAiPolicy, openAiReport } from './openai-core.fixture.js';
import { FixtureQuotaLedger, quotaEnv } from './quota-fixtures.js';

const origin = 'http://127.0.0.1:8081';
const text = { title: 'Memory handling flaw', description: 'An attacker can corrupt memory.' };
const translated = { title: 'Ошибка обработки памяти', description: 'Злоумышленник может повредить память.' };
const freeEnv = {
  ...fixtureEnv,
  LLM_FREE_ONLY: 'true',
  LLM_MODEL: PUBLIC_FREE_MODEL,
  LLM_PROVIDER_ALLOWLIST: PUBLIC_FREE_PROVIDER,
  LLM_RETENTION: 'no-training',
  LLM_TIMEOUT_MS: '90000',
  LLM_REQUEST_BUDGET_USD: '0',
  LLM_INPUT_PRICE_PER_MILLION_USD: '0',
  LLM_OUTPUT_PRICE_PER_MILLION_USD: '0',
  LLM_REQUEST_PRICE_USD: '0',
};
const paidQuotaEnv = {
  ...quotaEnv,
  LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
  LLM_QUOTA_USER_COST_USD: undefined,
  LLM_QUOTA_SCAN_COST_USD: undefined,
  LLM_QUOTA_OBSERVATION_COST_USD: undefined,
  LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
  LLM_QUOTA_LIFETIME_USER_COST_MICROS: '2000000',
};
const errorCode = (code: string) => (error: unknown) =>
  error instanceof HttpException && (error.getResponse() as { errorCode?: string }).errorCode === code;

test('zero-cost translation settles alongside a paid reservation at positive daily cost caps', (t) => {
  const paidPolicy = makeOpenAiPolicy({
    monetaryLimit: 'capped',
    inputPriceMicrosPerMillion: 1,
    outputPriceMicrosPerMillion: 1_000_000,
  });
  const paid = prepareOpenAiSummary(openAiReport, paidPolicy);
  const paidReceipt = observeOpenAiUsage(
    { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
    paid.reserve,
    paidPolicy,
  );
  assert.equal(paid.reserve.costMicros, 257);
  assert.equal(paidReceipt.costMicros, 11);
  const quotaPolicy = quotaPolicyFromEnvironment({
    ...quotaEnv,
    LLM_QUOTA_MONETARY_LIMIT: 'capped',
    LLM_QUOTA_USER_COST_USD: '0.000268',
    LLM_QUOTA_SCAN_COST_USD: '0.000268',
  });
  assert.ok(quotaPolicy);
  const approval = createOpenAiAccountingPolicy(
    {
      enabled: true,
      revision: 'offline-translation-capped',
      monetaryLimit: 'capped',
      providerPolicyVersion: paidPolicy.version,
      quotaPolicyVersion: quotaPolicy.version,
      billing: 'text-tokens-only-no-additional-fees',
      costBasis: OPENAI_COST_BASIS,
    },
    paidPolicy,
    quotaPolicy,
  );
  assert.ok(approval);
  const binding = {
    subject: 'capped-translation-owner',
    scanId: openAiReport.scanId,
    reportVersion: openAiReport.reportVersion,
  };
  const paidContext = createOpenAiQuotaContext(
    { ...binding, policyVersion: paidPolicy.version, requestHash: paid.hash },
    paid,
    paidPolicy,
    approval,
  );
  const freePolicy = policyFromEnvironment(freeEnv);
  assert.ok(freePolicy);
  const prepared = prepareTranslation(text, freePolicy);
  const directory = mkdtempSync(join(realpathSync(tmpdir()), 'translation-positive-cap-'));
  const ledger = new FixtureQuotaLedger(join(directory, 'llm-usage.sqlite'), quotaPolicy, () =>
    Date.UTC(2026, 10, 26, 12),
  );
  t.after(() => {
    ledger.close();
    rmSync(directory, { recursive: true, force: true });
  });

  const settledPaid = ledger.reserveOpenAi(paidContext);
  assert.ok(ledger.dispatchOpenAi(settledPaid, paidContext));
  assert.ok(ledger.observeOpenAi(settledPaid, paidContext, paidReceipt));
  const pendingPaid = ledger.reserveOpenAi(paidContext);
  const before = ledger.snapshotOpenAi(paidContext);
  assert.equal(before.admission.status, 'insufficient');
  for (const scope of [before.user, before.scan]) {
    assert.equal(scope.limits.costMicros, 268);
    assert.equal(scope.used.costMicros, 11);
    assert.equal(scope.held.costMicros, 257);
    assert.equal(scope.remaining.costMicros, 0);
  }

  const free = ledger.reserveTranslation(binding, prepared, freePolicy);
  assert.ok(free.dispatch());
  const during = ledger.snapshotOpenAi(paidContext);
  assert.deepEqual(during.scan.held, {
    input: before.scan.held.input + prepared.reserve.input,
    output: before.scan.held.output + prepared.reserve.output,
    costMicros: before.scan.held.costMicros,
  });
  const freeReceipt = usageObservation(
    { prompt_tokens: 500, completion_tokens: 32, cost: 0 },
    prepared.reserve,
    quotaPolicy,
    { micros: 0 },
  );
  assert.ok(free.observe(freeReceipt));

  const after = ledger.snapshotOpenAi(paidContext);
  assert.deepEqual(after.admission, before.admission);
  for (const scope of ['user', 'scan'] as const) {
    const prior = before[scope],
      current = after[scope];
    assert.deepEqual(current.used, {
      input: prior.used.input + 500,
      output: prior.used.output + 32,
      costMicros: prior.used.costMicros,
    });
    assert.deepEqual(current.held, prior.held);
    assert.equal(current.remaining.costMicros, prior.remaining.costMicros);
  }
  assert.ok(
    ledger.observeOpenAi(settledPaid, paidContext, paidReceipt),
    'the prior paid receipt still replays',
  );
  assert.ok(ledger.assertOpenAiReserved(pendingPaid, paidContext));
  assert.ok(ledger.dispatchOpenAi(pendingPaid, paidContext));
  assert.ok(ledger.observeOpenAi(pendingPaid, paidContext, paidReceipt));

  const beforeFailure = ledger.snapshotOpenAi(paidContext);
  const maybeSent = ledger.reserveTranslation(binding, prepared, freePolicy);
  const sendFailure = new Error('transport failed inside send');
  let sends = 0;
  assert.throws(
    () =>
      maybeSent.dispatchGuarded(
        quotaPolicy.busyMs,
        () => {},
        () => {
          sends++;
          throw sendFailure;
        },
      ),
    (error) => error === sendFailure,
  );
  assert.equal(sends, 1);
  assert.equal(
    maybeSent.dispatchGuarded(
      quotaPolicy.busyMs,
      () => assert.fail('already dispatched'),
      () => assert.fail('must not send twice'),
    ),
    false,
  );
  assert.equal(maybeSent.release(), false, 'entry into send forbids release');
  const afterFailure = ledger.snapshotOpenAi(paidContext);
  for (const scope of ['user', 'scan'] as const) {
    assert.deepEqual(afterFailure[scope].held, {
      ...beforeFailure[scope].held,
      input: beforeFailure[scope].held.input + prepared.reserve.input,
      output: beforeFailure[scope].held.output + prepared.reserve.output,
    });
  }
  assert.ok(maybeSent.observe(freeReceipt), 'a receipt can still settle after an ambiguous send');
  assert.deepEqual(ledger.snapshotOpenAi(paidContext).scan.held, beforeFailure.scan.held);
});

// Exercise actual JSON ingress using an in-memory stream, not a listening server/client.
async function parsedPost(
  scanId: string,
  browser: { headers: { cookie: string }; socket: object },
  value: unknown,
) {
  type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void;
  let ingress!: Middleware;
  registerTranslationIngress({
    use: (middleware: Middleware) => {
      ingress = middleware;
    },
  } as INestApplication);
  const body = Buffer.from(JSON.stringify(value));
  const req = Object.assign(Readable.from([body]), browser, {
    method: 'POST',
    url: `/api/v1/browser/scans/${scanId}/llm/translation`,
    headers: {
      ...browser.headers,
      origin,
      'content-type': 'application/json',
      'content-length': String(body.length),
    },
    body: undefined as unknown,
  });
  await new Promise<void>((resolve, reject) =>
    ingress(
      req as unknown as IncomingMessage,
      {
        writeHead: (status: number) => reject(new Error(`Unexpected ingress refusal: ${status}`)),
        once() {},
        end() {},
      } as unknown as ServerResponse,
      resolve,
    ),
  );

  return req;
}

for (const mode of ['capped', 'uncapped'] as const) {
  test(
    `translation in ${mode} mode uses the real adapter, synthetic send, and shared paid liability rows`,
    { timeout: 10000 },
    async (t) => {
      const directory = mkdtempSync(join(realpathSync(tmpdir()), 'translation-accounting-'));
      const path = join(directory, 'llm-usage.sqlite');
      const modeEnv = mode === 'capped' ? { ...quotaEnv, LLM_QUOTA_MONETARY_LIMIT: 'capped' } : paidQuotaEnv;
      const environment = {
        ...freeEnv,
        ...modeEnv,
        AUTH_DB_PATH: join(directory, 'auth.sqlite'),
        SCAN_LEDGER_PATH: join(directory, 'scans.sqlite'),
        LLM_PROVIDER: 'moduleapi',
        OPENAI_MONETARY_LIMIT: 'uncapped',
        MODULEAPI_MONETARY_LIMIT: 'uncapped',
        OPENROUTER_API_KEY: undefined,
        OPENROUTER_API_KEY_FILE: undefined,
        AUTH_ORIGIN: origin,
        AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
        SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'true',
        SCAN_BROWSER_ALLOWED_USER_IDS: '',
      };
      const previous = Object.fromEntries(Object.keys(environment).map((key) => [key, process.env[key]]));
      const setEnv = (values: NodeJS.ProcessEnv) => {
        for (const [key, value] of Object.entries(values)) {
          if (value === undefined) {
            delete process.env[key];
          } else {
            process.env[key] = value;
          }
        }
      };
      setEnv(environment);
      t.mock.method(globalThis, 'fetch', () => assert.fail('no network in translation accounting fixtures'));
      const auth = new AuthStore(),
        scans = new LedgerStore();
      let quota: QuotaLedger | undefined;
      t.after(() => {
        quota?.close();
        auth.onModuleDestroy();
        scans.onModuleDestroy();
        setEnv(previous);
        rmSync(directory, { recursive: true, force: true });
      });
      const owner = (await auth.register('translation@example.invalid', 'synthetic-translation-password'))!;
      const foreign = (await auth.register('foreign@example.invalid', 'synthetic-translation-password'))!;
      const browser = (session: string) => ({ headers: { cookie: `demo_session=${session}` }, socket: {} });
      let token = auth.createSession(owner.id);
      const report = publicVulnerabilityFixture();
      assert.equal(report.vuln?.outcome, 'checked');
      const finding = report.vuln.findings[0];
      report.vuln.findings = [finding];
      finding.advisory = normalizeAdvisory(
        { DataSource: { ID: 'nvd' }, Language: 'en', Title: text.title, Description: text.description },
        finding.provenanceRef,
        finding.cveId,
      );
      const assessmentIndex = finding.advisory.assessments.findIndex((a) => a.title.value === text.title);
      const scansLedger = scans.ledger!;
      const { scanId } = scansLedger.enqueue({
        ...report.receipt,
        subject: owner.id,
        idempotencyKey: 'translation-quota',
        scope: 'image',
        checks: '["sbom","vuln"]',
        cvePolicy: CURRENT_DB_POLICY,
      });
      const scanAttempt = scansLedger.claim()!;
      assert.ok(
        scansLedger.finishArchive(scanId, scanAttempt.attempts, report, undefined, scanAttempt.leaseToken),
      );

      let now = Date.UTC(2026, 10, 26, 12);
      const clock = () => now;
      const paidQuota = quotaPolicyFromEnvironment(paidQuotaEnv)!;
      const paidPolicy = makeOpenAiPolicy({
        monetaryLimit: 'uncapped',
        requestBudgetMicros: null,
        inputPriceMicrosPerMillion: 1,
        outputPriceMicrosPerMillion: 999_999_000,
        outputTokens: 1000,
      });
      const paidApproval = createOpenAiAccountingPolicy(
        {
          enabled: true,
          revision: 'offline-translation-coexistence',
          monetaryLimit: 'uncapped',
          providerPolicyVersion: paidPolicy.version,
          quotaPolicyVersion: paidQuota.version,
          billing: 'text-tokens-only-no-additional-fees',
          costBasis: OPENAI_COST_BASIS,
        },
        paidPolicy,
        paidQuota,
      )!;
      const paid = prepareOpenAiSummary(openAiReport, paidPolicy);
      const paidContext = createOpenAiQuotaContext(
        {
          subject: owner.id,
          scanId,
          reportVersion: openAiReport.reportVersion,
          policyVersion: paidPolicy.version,
          requestHash: paid.hash,
        },
        paid,
        paidPolicy,
        paidApproval,
      );
      assert.equal(paidContext.reserve.costMicros, 1_000_000);
      const seeded = new FixtureQuotaLedger(path, paidQuota, clock);
      try {
        const settled = seeded.reserveOpenAi(paidContext);
        assert.ok(seeded.dispatchOpenAi(settled, paidContext));
        const { input, output } = paidContext.reserve;
        assert.ok(
          seeded.observeOpenAi(
            settled,
            paidContext,
            observeOpenAiUsage(
              { prompt_tokens: input, completion_tokens: output, total_tokens: input + output },
              paidContext.reserve,
              paidPolicy,
            ),
          ),
        );
        assert.ok(seeded.dispatchOpenAi(seeded.reserveOpenAi(paidContext), paidContext));
      } finally {
        seeded.close();
      }
      const lifetime = () => QuotaLedger.readLifetimeBudget(path, paidQuota, owner.id);
      const money = {
        limitMicros: 2_000_000,
        usedMicros: 1_000_000,
        heldMicros: 1_000_000,
        remainingMicros: 0,
      };
      assert.deepEqual(lifetime(), money);
      const quotaPolicy = quotaPolicyFromEnvironment(modeEnv)!;
      const ledger = (quota = new QuotaLedger(path, quotaPolicy, clock));

      if (mode === 'uncapped') {
        assert.equal(ledger.snapshotOpenAi(paidContext).admission.status, 'insufficient');
      }

      const runtime = new LlmRuntime(true),
        quotas = new LlmQuotaRuntime();
      const scanService = new PublicImageScansService(scans, new OciResolver(), async () =>
        assert.fail('no scan execution in accounting fixtures'),
      );
      const reader = new ReportReader(scanService, true);
      const service = new LlmService(reader, runtime, quotas, auth, origin).translation();
      let ledgerReads = 0,
        metadataReads = 0,
        factories = 0,
        sends = 0;
      quotas.ledger = () => {
        ledgerReads++;

        return ledger;
      };
      runtime.credentialStatus = () => {
        metadataReads++;

        return 'metadata-valid';
      };
      const context = service.context(browser(token), scanId, {
        findingId: finding.findingId,
        assessmentIndex: String(assessmentIndex),
      });
      const bound = context.value as TranslationBinding & { enabled: boolean; policyVersion: string };
      assert.equal(bound.enabled, true);
      const policy = runtime.policy()!;
      assert.equal(bound.policyVersion, translationPolicy(policy));
      assert.deepEqual({ ledgerReads, metadataReads }, { ledgerReads: 0, metadataReads: 0 });
      const readiness = service.readiness(browser(token), scanId).value;
      assert.equal(readiness.localReady, true);
      assert.equal(readiness.generationVerified, false);
      assert.deepEqual(readiness.blockers, []);
      const oldPayload = {
        reportVersion: bound.reportVersion,
        findingId: bound.findingId,
        assessmentIndex,
        sourceVersion: bound.sourceVersion,
        targetLanguage: 'ru',
        consent: { accepted: true, policyVersion: bound.policyVersion },
      };
      const request = { ...oldPayload, intent: 'manual' };
      const submit = async (payload: unknown, session = token) => {
        const req = await parsedPost(scanId, browser(session), payload);

        return service.generate(req, scanId, req.body, new AbortController().signal);
      };
      const generate = (overrides = {}, session = token) => submit({ ...request, ...overrides }, session);
      const before = ledger.snapshot(owner.id, scanId);
      const actualProvider = runtime.provider.bind(runtime);
      runtime.provider = () => {
        factories++;

        return actualProvider();
      };
      await assert.rejects(
        generate({ consent: { ...request.consent, accepted: false } }),
        errorCode('LLM_CONSENT_REQUIRED'),
      );
      await assert.rejects(
        generate({ consent: { ...request.consent, policyVersion: policy.version } }),
        errorCode('LLM_STALE_POLICY'),
      );
      await assert.rejects(generate({ sourceVersion: 'e'.repeat(64) }), errorCode('LLM_STALE_SOURCE'));
      await assert.rejects(generate({ reportVersion: 'e'.repeat(64) }), errorCode('LLM_STALE_REPORT'));
      await assert.rejects(generate({}, auth.createSession(foreign.id)), errorCode('SCAN_NOT_FOUND'));
      assert.equal(factories, 0);
      await assert.rejects(
        generate(),
        errorCode('LLM_CONFIGURATION_UNAVAILABLE'),
        'public credential file is required',
      );
      process.env.OPENROUTER_API_KEY = fakeKey;
      await assert.rejects(
        generate(),
        errorCode('LLM_CONFIGURATION_UNAVAILABLE'),
        'inline credential does not bypass the public file guard',
      );
      delete process.env.OPENROUTER_API_KEY;
      assert.deepEqual(
        ledger.snapshot(owner.id, scanId),
        before,
        'unsent credential failures release only their own reserve',
      );

      const prepared = prepareTranslation(text, policy);
      const binding = { subject: owner.id, scanId, reportVersion: bound.reportVersion };
      assert.throws(() => ledger.reserveTranslation(binding, { ...prepared }, policy));
      assert.throws(() => ledger.reserveTranslation(binding, prepareHistory({}, policy), policy));
      assert.throws(() =>
        ledger.reserveTranslation(binding, prepared, { ...policy, providers: ['another-provider'] }),
      );

      if (mode === 'uncapped') {
        const generic = { ...binding, policyVersion: bound.policyVersion, requestHash: prepared.hash };
        assert.throws(() => ledger.reserve(generic, prepared.reserve), errorCode('LLM_QUOTA_UNAVAILABLE'));
        assert.throws(
          () => ledger.snapshot(owner.id, scanId, prepared.reserve),
          errorCode('LLM_QUOTA_UNAVAILABLE'),
        );
      }

      let beforeSend: (() => void | Promise<void>) | undefined;
      let afterSend: ((signal: AbortSignal) => void | Promise<void>) | undefined;
      let wire = '',
        usage: unknown = { prompt_tokens: 500, completion_tokens: 32, cost: 0 };
      const synthetic = Object.assign((async () => assert.fail('unguarded transport')) as typeof fetch, {
        async sendGuarded(url: string, init: RequestInit, guard: BodySendGuard) {
          assert.equal(url, OPENROUTER_ENDPOINT);
          await beforeSend?.();
          guard(() => {
            sends++;
            wire = String(init.body);
          });
          await afterSend?.(init.signal!);

          return new Response(
            JSON.stringify({
              model: PUBLIC_FREE_MODEL,
              usage,
              choices: [
                {
                  finish_reason: 'stop',
                  message: { role: 'assistant', content: JSON.stringify(translated) },
                },
              ],
            }),
            { headers: { 'content-type': 'application/json' } },
          );
        },
      }) as GuardedTransport;
      runtime.provider = () => {
        factories++;

        return new OpenRouterProvider(fakeKey, synthetic);
      };

      let arrived!: () => void, resume!: () => void;
      const atSend = new Promise<void>((resolve) => {
        arrived = resolve;
      });
      const resumeSend = new Promise<void>((resolve) => {
        resume = resolve;
      });
      beforeSend = () => {
        arrived();

        return resumeSend;
      };
      const first = generate();
      await Promise.race([atSend, first]);
      try {
        const held = ledger.snapshot(owner.id, scanId);
        assert.equal(held.user.held.input, before.user.held.input + prepared.reserve.input);
        assert.equal(held.scan.held.output, before.scan.held.output + prepared.reserve.output);
        assert.deepEqual(lifetime(), money);
        const db = new Database(path, { readonly: true, fileMustExist: true });
        try {
          const row = db
            .prepare("SELECT id, request_hash, reserve_cost FROM quota_attempt WHERE state='reserved'")
            .get() as { id: string; request_hash: string; reserve_cost: number };
          assert.equal(row.request_hash, prepared.hash);
          assert.equal(row.reserve_cost, 0);
          assert.equal(ledger.release(row.id), false, 'generic free release cannot mutate translation rows');
          assert.equal(
            ledger.dispatch(row.id),
            false,
            'generic free dispatch cannot mutate translation rows',
          );
        } finally {
          db.close();
        }
        await assert.rejects(generate(), errorCode('LLM_CAPACITY'));
        assert.equal(sends, 0);
      } finally {
        resume();
        beforeSend = undefined;
      }
      const result = await first;
      try {
        assert.deepEqual((result.value as { translation: unknown }).translation, translated);
        let published = false;
        result.write(() => {
          published = true;
        });
        assert.ok(published);
        auth.revoke(token);
        assert.throws(() =>
          result.write(() => assert.fail('revoked session cannot publish a settled translation')),
        );
      } finally {
        result.release?.();
      }
      token = auth.createSession(owner.id);
      assert.equal(createHash('sha256').update(wire).digest('hex'), prepared.hash);
      const sent = JSON.parse(wire);
      assert.equal(sent.model, PUBLIC_FREE_MODEL);
      assert.deepEqual(sent.provider, {
        only: [PUBLIC_FREE_PROVIDER],
        allow_fallbacks: false,
        require_parameters: true,
        data_collection: 'deny',
        max_price: { prompt: 0, completion: 0, request: 0 },
      });
      assert.deepEqual(JSON.parse(sent.messages[1].content), text);
      const settled = ledger.snapshot(owner.id, scanId);
      assert.equal(settled.user.used.input, before.user.used.input + 500);
      assert.equal(settled.scan.used.output, before.scan.used.output + 32);
      assert.deepEqual(settled.scan.held, before.scan.held);
      assert.deepEqual(lifetime(), money);

      const beforeDenial = { sends, factories };
      for (const scope of ['user', 'scan'] as const) {
        for (const dimension of ['input', 'output'] as const) {
          const limit =
            settled[scope].used[dimension] + settled[scope].held[dimension] + prepared.reserve[dimension] - 1;
          const key = `LLM_QUOTA_${scope.toUpperCase()}_${dimension.toUpperCase()}`;
          const limited = new QuotaLedger(
            path,
            quotaPolicyFromEnvironment({ ...modeEnv, [key]: String(limit) })!,
            clock,
          );
          quotas.ledger = () => limited;
          try {
            await assert.rejects(generate(), (error) => {
              const denial = quotaDenial(error);

              return (
                denial?.status === 'insufficient' &&
                denial.signals.some((signal) => signal.scope === scope && signal.dimension === dimension)
              );
            });
          } finally {
            quotas.ledger = () => ledger;
            limited.close();
          }
        }
      }
      assert.deepEqual({ sends, factories }, beforeDenial);

      beforeSend = () => auth.revoke(token);
      await assert.rejects(generate(), errorCode('LLM_PROVIDER_UNAVAILABLE'));
      assert.equal(sends, beforeDenial.sends, 'revocation at actual send never sends');
      assert.deepEqual(ledger.snapshot(owner.id, scanId), settled);
      beforeSend = undefined;
      token = auth.createSession(owner.id);

      const vuln = scanService.vuln.bind(scanService);
      beforeSend = () => {
        scanService.vuln = (...args) => {
          const page = vuln(...args);

          if (page.outcome !== 'checked') {
            return page;
          }

          return {
            ...page,
            findings: page.findings.map((f) => ({
              ...f,
              advisory: normalizeAdvisory(
                {
                  DataSource: { ID: 'nvd' },
                  Title: 'Changed saved text',
                  Description: text.description,
                },
                f.provenanceRef,
                f.cveId,
              ),
            })),
          };
        };
      };
      try {
        await assert.rejects(generate(), errorCode('LLM_PROVIDER_UNAVAILABLE'));
        assert.equal(sends, beforeDenial.sends, 'stale saved binding at actual send never sends');
        assert.deepEqual(ledger.snapshot(owner.id, scanId), settled);
      } finally {
        scanService.vuln = vuln;
        beforeSend = undefined;
      }

      await t.test(
        'quota disablement, tightening, or handle replacement at send cannot dispatch',
        async () => {
          const original = quotas.ledger;
          const tighter = quotaPolicyFromEnvironment({
            ...modeEnv,
            LLM_QUOTA_SCAN_OUTPUT: String(settled.scan.used.output),
          })!;
          assert.notEqual(tighter.version, quotaPolicy.version);
          const tightened = new QuotaLedger(path, tighter, clock);
          const replacement = new QuotaLedger(path, quotaPolicy, clock);
          try {
            for (const [reason, change] of [
              [
                'disabled',
                () => {
                  quotas.ledger = () => {
                    throw quotaUnavailable();
                  };
                },
              ],
              [
                'tightened',
                () => {
                  quotas.ledger = () => tightened;
                },
              ],
              [
                'same version, different handle',
                () => {
                  quotas.ledger = () => replacement;
                },
              ],
              [
                'same handle, different version',
                () => {
                  Object.defineProperty(ledger, 'policy', { value: tighter });
                },
              ],
            ] as const) {
              beforeSend = change;
              await assert.rejects(generate(), errorCode('LLM_PROVIDER_UNAVAILABLE'), reason);
              assert.equal(sends, beforeDenial.sends, reason);
              Object.defineProperty(ledger, 'policy', { value: quotaPolicy });
              assert.deepEqual(
                ledger.snapshot(owner.id, scanId),
                settled,
                'original unsent reservation is released',
              );
              quotas.ledger = original;
            }
          } finally {
            Object.defineProperty(ledger, 'policy', { value: quotaPolicy });
            beforeSend = undefined;
            quotas.ledger = original;
            replacement.close();
            tightened.close();
          }
        },
      );

      await t.test('receipt settles on the original handle when quota is disabled after send', async () => {
        const original = quotas.ledger;
        afterSend = () => {
          quotas.ledger = () => {
            throw quotaUnavailable();
          };
        };
        try {
          const response = await generate();
          response.release?.();
          assert.deepEqual((response.value as { translation: unknown }).translation, translated);
          const accounted = ledger.snapshot(owner.id, scanId);
          assert.equal(accounted.scan.used.input, settled.scan.used.input + 500);
          assert.equal(accounted.scan.used.output, settled.scan.used.output + 32);
          assert.deepEqual(accounted.scan.held, settled.scan.held);
          assert.equal(sends, beforeDenial.sends + 1);
        } finally {
          afterSend = undefined;
          quotas.ledger = original;
        }
      });

      for (const [receiptMs, allowedMs] of [
        [30_000, 28_999],
        [300_000, 90_000],
      ] as const) {
        await t.test(
          `${receiptMs}ms receipt window settles just before and stops at the ${allowedMs}ms budget`,
          async (fake) => {
            const receiptPolicy = quotaPolicyFromEnvironment({
              ...modeEnv,
              LLM_QUOTA_RECEIPT_MS: String(receiptMs),
            })!;
            const timed = new QuotaLedger(path, receiptPolicy, clock);
            const original = quotas.ledger;
            quotas.ledger = () => timed;
            assert.equal(policy.timeoutMs, 90_000);
            fake.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() });
            const tick = (ms: number) => {
              now += ms;
              fake.mock.timers.tick(ms);
            };
            try {
              for (const outcome of ['success', 'deadline'] as const) {
                let reached!: (signal: AbortSignal) => void, resume!: () => void;
                const sent = new Promise<AbortSignal>((resolve) => {
                  reached = resolve;
                });
                const paused = new Promise<void>((resolve) => {
                  resume = resolve;
                });
                const before = timed.snapshot(owner.id, scanId).scan,
                  previousSends = sends;
                afterSend = (signal) => {
                  reached(signal);

                  return paused;
                };
                const pending = generate();
                try {
                  const signal = await Promise.race([
                    sent,
                    pending.then(() => assert.fail('expected dispatch')),
                  ]);
                  tick(allowedMs - 1);
                  assert.equal(signal.aborted, false);

                  if (outcome === 'success') {
                    resume();
                    const response = await pending;
                    response.release?.();
                    assert.equal(timed.snapshot(owner.id, scanId).scan.used.input, before.used.input + 500);
                    assert.deepEqual(timed.snapshot(owner.id, scanId).scan.held, before.held);
                  } else {
                    tick(1);
                    assert.equal(signal.aborted, true);
                    assert.deepEqual(diagnostic(signal.reason), { phase: 'deadline', reason: 'timeout' });
                    await assert.rejects(pending, errorCode('LLM_PROVIDER_UNAVAILABLE'));
                    const after = timed.snapshot(owner.id, scanId).scan;
                    assert.deepEqual(after.used, before.used);
                    assert.equal(after.held.input, before.held.input + prepared.reserve.input);
                  }

                  assert.equal(sends, previousSends + 1);
                } finally {
                  resume();
                  afterSend = undefined;
                }
              }
              // Advancing wall time alone does not run the timer callback while fencing the send.
              const before = timed.snapshot(owner.id, scanId),
                previousSends = sends;
              beforeSend = () => {
                now += allowedMs;
                fake.mock.timers.setTime(Date.now() + allowedMs);
              };
              await assert.rejects(generate(), errorCode('LLM_PROVIDER_UNAVAILABLE'));
              assert.equal(sends, previousSends);
              assert.deepEqual(
                timed.snapshot(owner.id, scanId),
                before,
                'deadline at the send fence releases the unsent reserve',
              );

              const db = new Database(path, { readonly: true, fileMustExist: true });
              const latest = () =>
                db.prepare('SELECT * FROM quota_attempt ORDER BY rowid DESC LIMIT 1').get() as Record<
                  string,
                  unknown
                >;
              let reserved: ReturnType<typeof latest> | undefined,
                marked: ReturnType<typeof latest> | undefined;
              beforeSend = () => {
                reserved = latest();
              };
              const withBusyTimeout = timed.withBusyTimeout.bind(timed);
              const advance = fake.mock.method(timed, 'withBusyTimeout', <T>(ms: number, action: () => T) => {
                const result = withBusyTimeout(ms, action);

                if (reserved && !marked && result === true) {
                  // Simulate synchronous dispatch fencing crossing the deadline, without firing timers.
                  marked = latest();
                  now += allowedMs;
                  fake.mock.timers.setTime(Date.now() + allowedMs);
                }

                return result;
              });
              try {
                await assert.rejects(generate(), errorCode('LLM_PROVIDER_UNAVAILABLE'));
                assert.equal(sends, previousSends);
                assert.equal(reserved?.state, 'reserved');
                assert.deepEqual(marked, { ...reserved, state: 'dispatched' });
                assert.deepEqual(latest(), { ...reserved, state: 'released', input: 0, output: 0, cost: 0 });
                assert.deepEqual(
                  timed.snapshot(owner.id, scanId),
                  before,
                  'post-dispatch deadline restores both scopes without touching prior liabilities',
                );
                assert.deepEqual(lifetime(), money);
              } finally {
                advance.mock.restore();
                db.close();
              }
            } finally {
              beforeSend = undefined;
              afterSend = undefined;
              fake.mock.timers.reset();
              quotas.ledger = original;
              timed.close();
            }
          },
        );
      }

      await t.test(
        'automatic and unmarked requests depend on the latest saved language across sessions',
        async (regression) => {
          const automatic = { intent: 'automatic' };
          const secondSession = auth.sessionForToken(auth.createSession(owner.id))!;
          const save = (language: 'original' | 'ru') =>
            auth.putReportPreferences(secondSession, {
              subject: owner.id,
              language,
              autoSummary: false,
              revision: REPORT_PREFERENCES_REVISION,
            });
          auth.putReportPreferences(auth.sessionForToken(auth.createSession(foreign.id))!, {
            subject: foreign.id,
            language: 'ru',
            autoSummary: true,
            revision: REPORT_PREFERENCES_REVISION,
          });
          const denied = { sends, factories, ledgerReads },
            before = ledger.snapshot(owner.id, scanId);
          await assert.rejects(
            generate(automatic),
            errorCode('LLM_CONSENT_REQUIRED'),
            'missing owner preference does not inherit another owner’s grant',
          );
          await assert.rejects(submit(oldPayload), errorCode('LLM_CONSENT_REQUIRED'));
          for (const intent of [null, true, 'unknown']) {
            await assert.rejects(generate({ intent }), errorCode('LLM_INVALID_REQUEST'));
          }
          await assert.rejects(generate({ ...automatic, extra: true }), errorCode('LLM_INVALID_REQUEST'));
          save('ru');
          await assert.rejects(
            generate({ ...automatic, consent: { ...request.consent, accepted: false } }),
            errorCode('LLM_CONSENT_REQUIRED'),
          );
          await assert.rejects(
            generate({ ...automatic, consent: { ...request.consent, policyVersion: policy.version } }),
            errorCode('LLM_STALE_POLICY'),
          );
          save('original');
          await assert.rejects(generate(automatic), errorCode('LLM_CONSENT_REQUIRED'));
          await assert.rejects(
            submit(oldPayload),
            errorCode('LLM_CONSENT_REQUIRED'),
            'old tabs cannot reuse valid per-request consent after opt-out',
          );
          assert.deepEqual({ sends, factories, ledgerReads }, denied);
          assert.deepEqual(ledger.snapshot(owner.id, scanId), before);

          save('ru');
          beforeSend = () => {
            save('original');
          };
          try {
            await assert.rejects(submit(oldPayload), errorCode('LLM_PROVIDER_UNAVAILABLE'));
          } finally {
            beforeSend = undefined;
          }
          assert.equal(sends, denied.sends, 'a save before actual send prevents dispatch even for old tabs');
          assert.deepEqual(ledger.snapshot(owner.id, scanId), before, 'the unsent reservation is released');

          save('ru');
          afterSend = () => {
            save('original');
          };
          try {
            await assert.rejects(generate(automatic), errorCode('LLM_CONSENT_REQUIRED'));
          } finally {
            afterSend = undefined;
          }
          assert.equal(sends, denied.sends + 1);
          assert.equal(
            ledger.snapshot(owner.id, scanId).scan.used.input,
            before.scan.used.input + 500,
            'a dispatched receipt still settles',
          );

          save('ru');
          const result = await generate(automatic);
          try {
            result.write(() =>
              assert.deepEqual((result.value as { translation: unknown }).translation, translated),
            );
            save('original');
            assert.throws(
              () => result.write(() => assert.fail('saved original must prevent publication')),
              errorCode('LLM_CONSENT_REQUIRED'),
            );
          } finally {
            result.release?.();
          }
          assert.equal(sends, denied.sends + 2);
          assert.equal(ledger.snapshot(owner.id, scanId).scan.used.input, before.scan.used.input + 1000);

          const unavailable = regression.mock.method(auth, 'getReportPreferences', () => {
            throw new ServiceUnavailableException({ errorCode: 'AUTH_UNAVAILABLE' });
          });
          try {
            const blocked = { sends, factories, ledgerReads };
            await assert.rejects(generate(automatic), errorCode('AUTH_UNAVAILABLE'));
            await assert.rejects(submit(oldPayload), errorCode('AUTH_UNAVAILABLE'));
            assert.deepEqual({ sends, factories, ledgerReads }, blocked);
            const retry = await generate();
            try {
              retry.write(() =>
                assert.deepEqual((retry.value as { translation: unknown }).translation, translated),
              );
            } finally {
              retry.release?.();
            }
            assert.equal(unavailable.mock.callCount(), 2, 'only explicit manual skips the preference lookup');
          } finally {
            unavailable.mock.restore();
          }
        },
      );

      const beforeBadReceipts = ledger.snapshot(owner.id, scanId),
        sendsBeforeBadReceipts = sends;
      usage = undefined;
      await assert.rejects(generate(), errorCode('LLM_PROVIDER_UNAVAILABLE'));
      usage = { prompt_tokens: 500, completion_tokens: 32, cost: 0 };
      afterSend = () => {
        now += quotaPolicy.receiptMs + 1;
      };
      await assert.rejects(generate(), errorCode('LLM_PROVIDER_UNAVAILABLE'));
      afterSend = undefined;
      assert.equal(sends, sendsBeforeBadReceipts + 2, 'no retry for unknown or expired receipts');
      assert.equal(
        ledger.snapshot(owner.id, scanId).scan.held.input,
        beforeBadReceipts.scan.held.input + 2 * prepared.reserve.input,
      );
      assert.deepEqual(lifetime(), money);
      now += DAY;
      assert.equal(
        ledger.snapshot(owner.id, scanId).scan.carried.input,
        beforeBadReceipts.scan.held.input + 2 * prepared.reserve.input,
      );

      usage = { prompt_tokens: 500, completion_tokens: 32, cost: 0.000001 };
      await assert.rejects(generate(), errorCode('LLM_PROVIDER_UNAVAILABLE'));
      assert.equal(sends, sendsBeforeBadReceipts + 3, 'unexpected fee is a fault, not a fallback/retry');
      assert.deepEqual(lifetime(), { ...money, heldMicros: money.heldMicros + 1 });
      await assert.rejects(generate(), (error) => quotaDenial(error)?.status === 'policy_fault');
      assert.equal(sends, sendsBeforeBadReceipts + 3);
    },
  );
}

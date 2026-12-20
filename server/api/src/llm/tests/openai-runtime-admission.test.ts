import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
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
import { normalizeAdvisory } from '../../worker/vuln-advisory.js';
import { CURRENT_DB_POLICY } from '../../worker/cve-db-policy.mjs';
import { LlmRuntime } from '../llm.service.js';
import { LlmQuotaRuntime } from '../quota-runtime.js';
import { QuotaLedger } from '../quota-ledger.js';
import { quotaPolicyFromEnvironment, type QuotaPolicy } from '../quota-policy.js';
import { HistoryStore } from '../history-store.js';
import { HistoryRuntime, HISTORY_AUTHORITY } from '../history-runtime.js';
import { HISTORY } from '../history-contract.js';
import { PROVIDER_RUNTIME_OPTIONS, type ProviderRuntimeOptions } from '../provider-runtime.js';
import type { OpenAiServerConfiguration } from '../openai-environment.js';
import { createOpenAiPolicy } from '../openai-policy.js';
import { policyFromEnvironment } from '../policy.js';
import { ReportReader } from '../report-context.js';
import { openAiSettings, openAiPrompts, syntheticOpenAiKey } from './openai-core.fixture.js';
import { quotaEnv } from './quota-fixtures.js';
import { fixtureEnv } from './fixtures.js';

type Actor = { id: string; cookie: string; scan: string };
type Row = {
  id: string;
  state: string;
  input: number;
  output: number;
  cost: number;
  reserve_input: number;
  reserve_output: number;
  reserve_cost: number;
  expires: number;
};
async function until(check: () => boolean) {
  for (let i = 0; i < 300; i++) {
    if (check()) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail('bounded runtime admission wait expired');
}

test(
  'resolver-wide lazy admission and independent translation readiness through actual cookie HTTP routes',
  { timeout: 60000 },
  async (t) => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'openai-runtime-admission-'))),
      origin = 'http://127.0.0.1:8081';
    let now = Date.now();
    t.mock.method(Date, 'now', () => now);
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
    let quotaPolicy: QuotaPolicy = quotaPolicyFromEnvironment({
      ...quotaEnv,
      LLM_QUOTA_MONETARY_LIMIT: 'capped',
      LLM_QUOTA_USER_COST_USD: '1',
      LLM_QUOTA_SCAN_COST_USD: '1',
    })!;
    assert.ok(quotaPolicy);
    let quota = new QuotaLedger(quotaPath, quotaPolicy, Date.now, true);
    const configuration = (revision: string, maxConcurrent: number): OpenAiServerConfiguration => {
      const policy = createOpenAiPolicy(
        { ...openAiSettings, monetaryLimit: 'capped', revision, timeoutMs: 15000 },
        openAiPrompts,
      );
      assert.ok(policy);

      return {
        policy,
        maxConcurrent,
        accountingRevision: 'independent-lazy-admission',
        spending: { userBudgetMicros: 1_000_000, scanBudgetMicros: 1_000_000 },
      };
    };
    const low = configuration('admission-low', 1),
      high = configuration('admission-high', 2),
      lowered = configuration('admission-lowered', 1);
    let current = low,
      sends = 0,
      credentials = 0,
      factories = 0,
      fallback = 0,
      configurationReads = 0,
      automatic = false;
    const dispatched = new Map<string, { signal: AbortSignal; reservation: string }>();
    const rows = (): Row[] => {
      const db = new Database(quotaPath, { readonly: true });
      try {
        return db.prepare('SELECT * FROM quota_attempt ORDER BY rowid').all() as Row[];
      } finally {
        db.close();
      }
    };
    const options: ProviderRuntimeOptions = {
      environment: () => ({ LLM_PROVIDER: 'openai' }),
      configuration: () => {
        configurationReads++;

        return current;
      },
      quotaPolicy: () => quotaPolicy,
      credentialReady: () => true,
      credential: () => {
        credentials++;

        return syntheticOpenAiKey;
      },
      transport: (policy) => {
        factories++;

        return {
          async sendGuarded(_endpoint, init, guard) {
            const report = JSON.parse(JSON.parse(String(init.body)).messages[1].content);
            const reservation = rows().at(-1)!;
            assert.equal(reservation.state, 'reserved');
            guard(() => {
              assert.equal(rows().find((row) => row.id === reservation.id)!.state, 'dispatched');
              sends++;
              dispatched.set(report.scanId, {
                signal: init.signal as AbortSignal,
                reservation: reservation.id,
              });

              return undefined;
            });

            if (!automatic) {
              await new Promise<never>((_resolve, reject) => {
                const abort = () => reject(new Error('offline synthetic abort'));

                if (init.signal?.aborted) {
                  abort();
                } else {
                  init.signal?.addEventListener('abort', abort, { once: true });
                }
              });
            }

            const value = {
              scanId: report.scanId,
              digest: report.digest,
              platform: report.platform,
              reportVersion: report.reportVersion,
              hypotheses: [
                {
                  text: 'Сканер сообщил о находке; эксплуатация не установлена.',
                  citations: [report.findings[0].findingId],
                },
              ],
            };

            return new Response(
              JSON.stringify({
                model: policy.model,
                usage: { prompt_tokens: 500, completion_tokens: 32, total_tokens: 532 },
                choices: [
                  { finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(value) } },
                ],
              }),
              { headers: { 'content-type': 'application/json' } },
            );
          },
        };
      },
    };
    const providers = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, PublicImageModule) as Provider[];
    class RuntimeAdmissionModule {}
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
    })(RuntimeAdmissionModule);
    let app: NestExpressApplication | undefined,
      base = '';
    const controllers: AbortController[] = [];
    try {
      app = await NestFactory.create<NestExpressApplication>(RuntimeAdmissionModule, {
        logger: false,
        bodyParser: false,
      });
      configurePublicImageIngress(app);
      let ledgerReads = 0,
        metadataReads = 0,
        policyReads = 0;
      app.get(LlmQuotaRuntime).ledger = () => {
        ledgerReads++;

        return quota;
      };
      const runtime = app.get(LlmRuntime);
      t.mock.method(runtime, 'provider', () => {
        fallback++;
        assert.fail('no provider read permitted by readiness or fallback');
      });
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
      })!;
      assert.ok(freePolicy);
      t.mock.method(runtime, 'policy', () => {
        policyReads++;

        return freePolicy;
      });
      let revokeDuringMetadata: Actor | undefined;
      t.mock.method(runtime, 'credentialStatus', () => {
        metadataReads++;

        if (revokeDuringMetadata) {
          app!.get(AuthStore).revoke(revokeDuringMetadata.cookie.slice('demo_session='.length));
        }

        return 'metadata-valid';
      });
      await app.listen(0, '127.0.0.1');
      base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}/api/v1`;
      const url = (actor: Actor, endpoint: string) => `${base}/browser/scans/${actor.scan}/llm/${endpoint}`;
      const get = (actor: Actor, endpoint: string, cookie = actor.cookie) =>
        fetch(url(actor, endpoint), { headers: { cookie } });
      const register = async (name: string): Promise<Actor> => {
        const response = await fetch(`${base}/auth/register`, {
          method: 'POST',
          headers: { origin, 'content-type': 'application/json' },
          body: JSON.stringify({
            email: `${name}@example.invalid`,
            password: 'offline-admission-test-only-1234',
          }),
        });
        assert.equal(response.status, 201);
        const id = ((await response.json()) as { id: string }).id,
          cookie = response.headers.get('set-cookie')!.split(';')[0];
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

        const scans = app!.get(LedgerStore).ledger!;
        const scan = scans.enqueue({
          ...report.receipt,
          subject: id,
          idempotencyKey: name,
          scope: 'image',
          checks: '["sbom","vuln"]',
          cvePolicy: CURRENT_DB_POLICY,
        }).scanId;
        const job = scans.claim()!;
        assert.equal(scans.finishArchive(scan, job.attempts, report, undefined, job.leaseToken), true);

        return { id, cookie, scan };
      };
      const a = await register('first'),
        b = await register('second'),
        c = await register('third');
      const summaryHold = (actor: Actor) => {
        const db = new Database(historyPath, { readonly: true });
        try {
          const holds = (db.prepare('SELECT content FROM llm_summary').all() as { content: string }[]).map(
            (row) =>
              JSON.parse(row.content) as { version: string; id: string; scanId: string; deadline: number },
          );
          const hold = holds.find((value) => value.scanId === actor.scan)!;
          assert.ok(hold);
          assert.equal(hold.version, 'durable-summary-reservation-v1');

          return hold;
        } finally {
          db.close();
        }
      };
      const request = async (actor: Actor) => {
        const previousReservation = dispatched.get(actor.scan)?.reservation;
        const response = await get(actor, 'context');
        assert.equal(response.status, 200);
        const context = await response.json(),
          controller = new AbortController();
        controllers.push(controller);
        const result = fetch(url(actor, 'summary'), {
          method: 'POST',
          headers: { cookie: actor.cookie, origin, 'content-type': 'application/json' },
          body: JSON.stringify({
            intent: 'explicit',
            reportVersion: context.reportVersion,
            consent: { accepted: true, policyVersion: context.policyVersion },
          }),
          signal: controller.signal,
        });
        // Attach an early rejection handler while an independently asserted HTTP operation remains in flight.
        let finished = false;
        const settled = result
          .then(
            (response) => response,
            () => null,
          )
          .then((response) => {
            finished = true;

            return response;
          });

        return { controller, settled, previousReservation, finished: () => finished };
      };
      const dispatch = async (actor: Actor) => {
        const before = sends,
          attempt = await request(actor);
        await until(
          () => attempt.finished() || dispatched.get(actor.scan)?.reservation !== attempt.previousReservation,
        );

        if (attempt.finished()) {
          const response = await attempt.settled;
          assert.fail(`expected a fresh dispatch, got ${response?.status}: ${await response?.text()}`);
        }

        const sent = dispatched.get(actor.scan)!;
        assert.ok(sent);
        assert.notEqual(sent.reservation, attempt.previousReservation);
        assert.equal(sends, before + 1);
        assert.equal(rows().find((row) => row.id === sent.reservation)!.state, 'dispatched');
        assert.equal(summaryHold(actor).deadline, now + current.policy.timeoutMs);

        return { ...attempt, sent };
      };
      const abort = async (attempt: Awaited<ReturnType<typeof dispatch>>, actor: Actor) => {
        const before = rows().find((row) => row.id === attempt.sent.reservation)!;
        const hold = summaryHold(actor);
        attempt.controller.abort();
        assert.equal(await attempt.settled, null);
        await until(() => attempt.sent.signal.aborted);
        assert.deepEqual(
          rows().find((row) => row.id === before.id),
          before,
          'unknown dispatched usage is not refunded',
        );
        assert.equal(before.state, 'dispatched');
        assert.equal(before.input, before.reserve_input);
        assert.equal(before.output, before.reserve_output);
        assert.equal(before.cost, before.reserve_cost);
        assert.ok(before.cost > 0);
        assert.deepEqual(summaryHold(actor), hold, 'abort retains the original durable storage deadline');
        assert.ok(quota.snapshot(actor.id, actor.scan).scan.held.costMicros >= before.cost);
        // A real follow-up request below is the executable proof the resolver lease was released.
      };
      const expireSummaryHold = async (actor: Actor) => {
        const hold = summaryHold(actor),
          before = { credentials, factories, sends },
          oldRows = rows();
        assert.ok(
          [...dispatched.values()].every((value) => value.signal.aborted),
          'never advance a live operation deadline',
        );
        now = hold.deadline - 1;
        const attempt = await request(actor),
          response = await attempt.settled;
        assert.ok(response);
        assert.equal(response.status, 409, await response.clone().text());
        assert.deepEqual(await response.json(), { errorCode: 'LLM_HISTORY_CONFLICT' });
        assert.deepEqual({ credentials, factories, sends }, before);
        assert.deepEqual(rows(), oldRows, 'unexpired storage hold refuses before quota reservation');
        assert.deepEqual(summaryHold(actor), hold);
        // Only an explicit same-scope POST may reclaim the slot at its original deadline.
        now = hold.deadline;
        assert.ok(
          oldRows.filter((row) => row.state === 'dispatched').every((row) => row.expires > now),
          'advance the storage deadline, not the independent accounting receipt deadline',
        );
        assert.deepEqual(summaryHold(actor), hold, 'clock advancement alone does not reclaim storage');
        assert.deepEqual(rows(), oldRows, 'storage expiry does not refund dispatched quota');
      };
      const refused = async (actor: Actor) => {
        const before = { credentials, factories, sends },
          oldRows = rows().length;
        const attempt = await request(actor),
          response = await attempt.settled;
        assert.ok(response);
        assert.equal(response.status, 429, await response.clone().text());
        assert.deepEqual(await response.json(), { errorCode: 'LLM_CAPACITY' });
        assert.deepEqual(
          { credentials, factories, sends },
          before,
          'capacity refusal must precede lazy credential/transport/send',
        );
        assert.equal(
          rows().length,
          oldRows + 1,
          'capacity refusal reserved exactly one fresh accounting attempt',
        );
        for (const row of rows().slice(oldRows)) {
          assert.equal(row.state, 'released');
          assert.equal(row.cost, 0);
          assert.equal(row.input, 0);
          assert.equal(row.output, 0);
        }
      };

      await t.test(
        'context/readiness inspect is lazy; two owners at limit1 cannot open a second credential or dispatch',
        async () => {
          await get(a, 'context');
          await get(b, 'context');
          await get(a, 'readiness');
          assert.deepEqual({ credentials, factories, sends }, { credentials: 0, factories: 0, sends: 0 });
          const first = await dispatch(a);
          assert.equal(credentials, 1);
          assert.equal(factories, 1);
          await refused(b);
          await abort(first, a);
          automatic = true;
          const second = await request(b),
            response = await second.settled;
          assert.ok(response);
          assert.equal(response.status, 200, await response.clone().text());
          assert.equal(sends, 2);
          assert.equal(credentials, 2);
          assert.equal(factories, 1, 'snapshot reuses its lazy transport');
          automatic = false;
        },
      );
      await t.test(
        'raising policy limit cannot widen an old active limit; lower rotation retains conservative min bound until abort',
        async () => {
          const initial = sends;
          await expireSummaryHold(a);
          const first = await dispatch(a);
          current = high;
          await refused(b);
          await abort(first, a);
          await expireSummaryHold(a);
          const highA = await dispatch(a);
          const highB = await dispatch(b);
          assert.equal(factories, 2, 'exactly one lazy transport for the new policy snapshot');
          current = lowered;
          await refused(c);
          await abort(highA, a);
          await refused(c); // One remaining high-limit request already fills the new limit1.
          await abort(highB, b);
          automatic = true;
          const final = await request(c),
            response = await final.settled;
          assert.ok(response);
          assert.equal(response.status, 200, await response.clone().text());
          assert.equal(factories, 3);
          assert.equal(sends, initial + 4);
          const settled = rows().at(-1)!;
          assert.equal(settled.state, 'settled');
          assert.equal(settled.input, 500);
          assert.equal(settled.output, 32);
          assert.equal(settled.cost, 564);
          automatic = false;
        },
      );
      await t.test(
        'translation readiness is independent OpenRouter metadata under capped selected OpenAI; owner first and strict no query',
        async () => {
          const baseline = { credentials, factories, sends, fallback, configurationReads };
          const context = await (await get(c, 'context')).json();
          assert.equal(context.disclosure.provider, 'OpenAI');
          const configAfterSummaryContext = configurationReads;
          const response = await get(c, 'translation/readiness');
          assert.equal(response.status, 200, await response.clone().text());
          assert.equal(response.headers.get('cache-control'), 'no-store');
          const value = await response.json();
          // Translation never probes history; its informational field does not block readiness.
          assert.deepEqual(value, {
            scanId: context.scanId,
            digest: context.digest,
            platform: context.platform,
            reportVersion: context.reportVersion,
            operation: 'translation',
            status: 'locally-configured',
            localReady: true,
            blockers: [],
            credential: 'metadata-valid',
            quota: 'available',
            history: 'unavailable',
            provider: {
              name: 'OpenRouter',
              checkedOn: '2026-10-29',
              liveVerified: false,
              status: 'catalog-listed-unprobed',
              model: 'dots-studio/dots-3-note-preview:free',
              endpoint: 'atlas-cloud/fp8',
              zdrListed: false,
              retention: 'no-training',
            },
            generationVerified: false,
            requiresConsent: true,
            acceptsCredentials: false,
            setupAction: 'operator-public-file-configuration',
          });
          const report = app!.get(ReportReader).read({ subject: c.id, scope: ['scan:read'] }, c.scan);
          const finding = report.findings.find((f) => f.check === 'vuln')!;
          const translation = await get(
            c,
            `translation/context?findingId=${finding.findingId}&assessmentIndex=0`,
          );
          assert.equal(translation.status, 200);
          assert.equal((await translation.json()).enabled, true);
          assert.equal(
            configurationReads,
            configAfterSummaryContext,
            'translation never inspects selected OpenAI configuration',
          );
          const metadataBeforeDenied = { metadataReads, ledgerReads, policyReads };
          const foreign = await get(c, 'translation/readiness', a.cookie);
          const missing = await get({ ...c, scan: randomUUID() }, 'translation/readiness');
          assert.equal(foreign.status, 404);
          assert.equal(missing.status, 404);
          assert.equal(await foreign.text(), await missing.text());
          assert.deepEqual({ metadataReads, ledgerReads, policyReads }, metadataBeforeDenied);
          const query = await get(c, 'translation/readiness?unknown=1');
          assert.equal(query.status, 400);
          assert.deepEqual(await query.json(), { errorCode: 'LLM_INVALID_REQUEST' });
          assert.deepEqual({ metadataReads, ledgerReads, policyReads }, metadataBeforeDenied);
          assert.deepEqual(
            { credentials, factories, sends, fallback },
            {
              credentials: baseline.credentials,
              factories: baseline.factories,
              sends: baseline.sends,
              fallback: baseline.fallback,
            },
          );
        },
      );
      await t.test(
        'translation readiness revocation during metadata cannot publish operator information',
        async () => {
          const before = { credentials, factories, sends, fallback };
          revokeDuringMetadata = c;
          try {
            const response = await get(c, 'translation/readiness');
            assert.ok(response.status >= 400, await response.clone().text());
            const body = await response.text();
            assert.doesNotMatch(
              body,
              /operation|locally-configured|OpenRouter|credential|blockers|catalog|atlas-cloud/,
            );
          } finally {
            revokeDuringMetadata = undefined;
            c.cookie = `demo_session=${app!.get(AuthStore).createSession(c.id)}`;
          }
          assert.deepEqual({ credentials, factories, sends, fallback }, before);
        },
      );
      await t.test(
        'uncapped shared quota permits independent translation readiness without key/provider/transport reads',
        async () => {
          quotaPolicy = quotaPolicyFromEnvironment({
            ...quotaEnv,
            LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
            LLM_QUOTA_USER_COST_USD: undefined,
            LLM_QUOTA_SCAN_COST_USD: undefined,
            LLM_QUOTA_OBSERVATION_COST_USD: undefined,
            LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
          })!;
          assert.ok(quotaPolicy);
          quota.close();
          quota = new QuotaLedger(quotaPath, quotaPolicy);
          const before = { credentials, factories, sends, fallback, configurationReads };
          const response = await get(c, 'translation/readiness');
          assert.equal(response.status, 200);
          const value = await response.json();
          assert.equal(value.operation, 'translation');
          assert.equal(value.localReady, true);
          assert.equal(value.status, 'locally-configured');
          assert.deepEqual(value.blockers, []);
          assert.equal(value.provider.name, 'OpenRouter');
          assert.equal(value.quota, 'available');
          assert.equal(value.generationVerified, false);
          assert.deepEqual({ credentials, factories, sends, fallback, configurationReads }, before);
        },
      );
    } finally {
      for (const controller of controllers) {
        controller.abort();
      }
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

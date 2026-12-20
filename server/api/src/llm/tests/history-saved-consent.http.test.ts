import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module.js';
import { AuthStore } from '../../auth/auth.store.js';
import { LedgerStore } from '../../ledger/ledger-store.js';
import { HISTORY, reportBinding } from '../history-contract.js';
import { registerHistoryIngress } from '../history-ingress.js';
import { HISTORY_AUTHORITY, HistoryRuntime } from '../history-runtime.js';
import { HistoryService } from '../history.service.js';
import { HistoryStore } from '../history-store.js';
import { LlmService } from '../llm.service.js';
import { OpenAiProvider, type OpenAiGuardedTransport } from '../openai-provider.js';
import { OpenRouterProvider } from '../openrouter-provider.js';
import type { GuardedTransport } from '../openrouter-transport.js';
import { policyFromEnvironment } from '../policy.js';
import { createOpenAiRuntime, openRouterRuntime } from '../provider-runtime.js';
import { LEGACY_SCANNER_DATA, PUBLIC_SCANNER_DATA } from '../provider-browser-contract.js';
import { LlmQuotaRuntime } from '../quota-runtime.js';
import { quotaPolicyFromEnvironment } from '../quota-policy.js';
import { ReportReader } from '../report-context.js';
import { digest, fakeKey, fixtureEnv } from './fixtures.js';
import {
  makeOpenAiPolicy,
  openAiEnvelope,
  openAiResponse,
  syntheticOpenAiKey,
} from './openai-core.fixture.js';
import { FixtureQuotaLedger, quotaEnv, quotaPolicy } from './quota-fixtures.js';

// Real Nest/HTTP, cookie, settings endpoints and disposable SQLite. Provider
// snapshots are injected into this fixture only; no public release-gate override.
for (const provider of ['free', 'paid'] as const) {
  test(
    `public chat saved consent fences admission, send, commit and publication (${provider})`,
    { timeout: 20000 },
    async (t) => {
      const directory = realpathSync(mkdtempSync(join(tmpdir(), 'history-saved-consent-')));
      const origin = 'http://127.0.0.1:8081';
      const env = {
        AUTH_DB_PATH: join(directory, 'auth.sqlite'),
        SCAN_LEDGER_PATH: join(directory, 'scans.sqlite'),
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
      const historyPath = join(directory, 'llm-history.sqlite'),
        quotaPath = join(directory, 'llm-usage.sqlite');
      new HistoryStore(historyPath, true).close();
      const paidQuota = quotaPolicyFromEnvironment({
        ...quotaEnv,
        LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
        LLM_QUOTA_USER_COST_USD: undefined,
        LLM_QUOTA_SCAN_COST_USD: undefined,
        LLM_QUOTA_OBSERVATION_COST_USD: undefined,
        LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
      })!;
      const quota = new FixtureQuotaLedger(quotaPath, provider === 'free' ? quotaPolicy : paidQuota);
      const quotaDb = new Database(quotaPath, { readonly: true });
      const rows = () =>
        quotaDb.prepare('SELECT state,input,output,cost FROM quota_attempt ORDER BY rowid').all();
      const historyRuntime = new HistoryRuntime(historyPath);
      const store = historyRuntime.readStore();
      const mutatingStore = t.mock.method(historyRuntime, 'store', historyRuntime.store.bind(historyRuntime));
      const app = await NestFactory.create(AppModule, { logger: false });
      registerHistoryIngress(app);
      try {
        let sends = 0,
          quotaOpens = 0,
          leases = 0;
        const wires: string[] = [],
          privateConsentValues = new Set<string>();
        let beforeSend: (() => Promise<void>) | undefined, afterSend: (() => Promise<void>) | undefined;
        const send = async (init: RequestInit, guard: (write: () => undefined) => void) => {
          assert.equal((rows().at(-1) as { state: string }).state, 'reserved');
          await beforeSend?.();
          guard(() => {
            assert.equal((rows().at(-1) as { state: string }).state, 'dispatched');
            sends++;
            wires.push(String(init.body));

            return undefined;
          });
          await afterSend?.();
          const { report } = JSON.parse(JSON.parse(String(init.body)).messages[1].content);

          return {
            ...reportBinding(report),
            text: 'Сканер сообщил о находке; требуется проверка.',
            citations: [report.findings[0].findingId],
          };
        };
        const snapshotFor = (revision: string) => {
          if (provider === 'paid') {
            const policy = makeOpenAiPolicy({
              revision,
              monetaryLimit: 'uncapped',
              requestBudgetMicros: null,
              timeoutMs: 5000,
            });
            const transport: OpenAiGuardedTransport = {
              async sendGuarded(_url, init, guard) {
                return openAiResponse(openAiEnvelope(await send(init, guard)));
              },
            };

            return createOpenAiRuntime(
              {
                policy,
                maxConcurrent: 1,
                accountingRevision: 'saved-consent-fixture',
                spending: { userBudgetMicros: null, scanBudgetMicros: null },
              },
              paidQuota,
              () => new OpenAiProvider(policy, syntheticOpenAiKey, transport),
            )!;
          }

          const policy = policyFromEnvironment({
            ...fixtureEnv,
            LLM_FREE_ONLY: 'true',
            LLM_MODEL: 'apodex/apodex-1.1-mini:free',
            LLM_PROVIDER_ALLOWLIST: 'novita/bf16',
            LLM_REQUEST_BUDGET_USD: '0',
            LLM_INPUT_PRICE_PER_MILLION_USD: '0',
            LLM_OUTPUT_PRICE_PER_MILLION_USD: '0',
            LLM_REQUEST_PRICE_USD: '0',
            LLM_TIMEOUT_MS: '5000',
            LLM_POLICY_REVISION: revision,
          })!;
          const transport = Object.assign(async () => assert.fail('unguarded transport'), {
            async sendGuarded(_url: string, init: RequestInit, guard: (write: () => void) => void) {
              const content = await send(init, guard);

              return Response.json({
                model: policy.model,
                usage: { prompt_tokens: 20, completion_tokens: 10, cost: 0 },
                choices: [
                  { finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(content) } },
                ],
              });
            },
          }) as GuardedTransport;

          return openRouterRuntime(policy, () => new OpenRouterProvider(fakeKey, transport));
        };
        let snapshot = snapshotFor('saved-consent-v1');
        assert.ok(snapshot);
        const quotas = app.get(LlmQuotaRuntime);
        quotas.ledger = () => {
          quotaOpens++;

          return quota;
        };
        const service = new HistoryService(
          app.get(AuthStore),
          app.get(ReportReader),
          {
            resolve: () => snapshot,
            policy: () => null,
            provider: () => assert.fail('legacy adapter lookup'),
          },
          quotas,
          () => {
            leases++;

            return () => {
              leases--;
            };
          },
          origin,
          historyRuntime,
        );
        app.get(LlmService).history = () => service;
        const hooks: { beforePublication?: () => Promise<void> } = {};
        const generate = service.generate.bind(service);
        t.mock.method(service, 'generate', async (...args: Parameters<typeof generate>) => {
          const result = await generate(...args);
          await hooks.beforePublication?.();

          return result;
        });
        await app.listen(0, '127.0.0.1');
        const base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
        const json = { origin, 'content-type': 'application/json' };
        const registration = await fetch(`${base}/auth/register`, {
          method: 'POST',
          headers: json,
          body: JSON.stringify({
            email: 'chat-consent@example.invalid',
            password: 'synthetic-consent-password-1234',
          }),
        });
        assert.equal(registration.status, 201);
        const { id: owner } = (await registration.json()) as { id: string };
        const cookie = registration.headers.get('set-cookie')!.split(';')[0];
        const scans = app.get(LedgerStore).ledger!;
        const seed = () => {
          const { scanId } = scans.enqueue({
            subject: owner,
            idempotencyKey: randomUUID(),
            registry: 'registry-1.docker.io',
            repository: 'library/alpine',
            digest: digest as `sha256:${string}`,
            platform: 'linux/amd64',
            scope: 'image',
            checks: '["secret"]',
          });
          const job = scans.claim()!;
          assert.ok(
            scans.finishCombined(
              scanId,
              job.attempts,
              [
                {
                  check: 'secret',
                  outcome: 'checked',
                  scannerVersion: '0.69.3',
                  findings: [
                    {
                      findingId: 'secret-0-1',
                      ruleId: 'rule-0123456789abcdef',
                      line: 1,
                      evidenceRef: 'result-0-secret-1',
                    },
                  ],
                },
              ],
              undefined,
              job.leaseToken,
            ),
          );

          return scanId;
        };
        const scanId = seed(),
          secondScan = seed();
        const path = (id: string) => `${base}/browser/scans/${id}/llm`;
        const get = async (endpoint: string, id = scanId) => {
          const response = await fetch(`${path(id)}/${endpoint}`, { headers: { cookie } });
          assert.equal(response.status, 200);

          return response.json();
        };
        let currentGrantRevision: string | null = null;
        const input = async () => {
          const context = await get('chat/context');
          const { epoch, revision, reportVersion, policyVersion, requiresSavedConsent } = context;
          assert.equal(requiresSavedConsent, true);
          assert.match(policyVersion, /^[a-f0-9]{64}$/);
          assert.notEqual(policyVersion, snapshot.chatVersion);
          assert.equal(Object.hasOwn(context, 'grantRevision'), false);
          privateConsentValues.add(policyVersion);

          return {
            epoch,
            revision,
            reportVersion,
            mutationId: randomUUID(),
            question: 'Что проверить?',
            consent: { accepted: true, policyVersion, grantRevision: currentGrantRevision ?? '0'.repeat(32) },
          };
        };
        const post = (body: unknown, accept = 'application/json') =>
          fetch(`${path(scanId)}/chat`, {
            method: 'POST',
            headers: { ...json, cookie, accept },
            body: JSON.stringify(body),
          });
        const save = async (policyVersion: string | null) => {
          const response = await fetch(`${base}/auth/chat-consent`, {
            method: 'PUT',
            headers: { ...json, cookie },
            body: JSON.stringify({ subject: owner, policyVersion, revision: currentGrantRevision }),
          });
          assert.equal(response.status, 200, await response.clone().text());
          const { revision, ...saved } = await response.json();
          assert.deepEqual(saved, { subject: owner, policyVersion });
          assert.match(revision, /^[a-f0-9]{32}$/);
          assert.notEqual(revision, currentGrantRevision);
          currentGrantRevision = revision;
          privateConsentValues.add(revision);
        };
        const denied = async (response: Response, status = 403, errorCode = 'LLM_CONSENT_REQUIRED') => {
          assert.equal(response.status, status);
          assert.deepEqual(await response.json(), { errorCode });
        };
        const head = () => store.readSnapshot(owner, scanId);
        const initialHead = head(),
          absent = await input();
        const firstContext = await get('chat/context');
        assert.match(
          firstContext.disclosure.sentData,
          /cited sources including from earlier reports.*selected prior assistant replies/,
        );
        const initialSnapshot = snapshot;
        snapshot = {
          ...initialSnapshot,
          disclosure(report) {
            const disclosure = initialSnapshot.disclosure(report);

            return Object.fromEntries(Object.entries(disclosure).reverse()) as typeof disclosure;
          },
        };
        const otherContext = await get('chat/context', secondScan);
        assert.notEqual(otherContext.scanId, firstContext.scanId);
        assert.equal(
          otherContext.policyVersion,
          firstContext.policyVersion,
          'same disclosure is reusable across scans and object key order',
        );
        snapshot = initialSnapshot;
        await denied(await post(absent));
        assert.deepEqual(head(), initialHead);
        assert.deepEqual((await get('history')).turns, []);
        assert.deepEqual(rows(), []);
        assert.equal(mutatingStore.mock.callCount(), 0);
        assert.equal(quotaOpens, 0);
        await save(absent.consent.policyVersion);
        assert.equal(sends, 0);
        assert.deepEqual(head(), initialHead);
        assert.deepEqual(rows(), []);
        const first = await input();
        for (const grantRevision of [
          undefined,
          'A'.repeat(32),
          'a'.repeat(32) + '\n',
          absent.consent.grantRevision,
        ]) {
          await denied(await post({ ...first, consent: { ...first.consent, grantRevision } }));
        }
        await denied(await post({ ...first, consent: { ...first.consent, extra: true } }));
        await denied(await post({ ...first, consent: { ...first.consent, accepted: false } }));
        assert.deepEqual(head(), initialHead);
        assert.deepEqual(rows(), []);
        const completed = await post(first);
        assert.equal(completed.status, 200);
        assert.equal(sends, 1);
        assert.equal(head().turns[0].state, 'completed');
        assert.equal((await completed.json()).turnId, head().turns[0].id);

        const stalled = await input();
        beforeSend = async () => {
          await save(null);
          await save(stalled.consent.policyVersion);
          assert.notEqual(currentGrantRevision, stalled.consent.grantRevision);
        };
        await denied(await post(stalled, 'application/x-ndjson'));
        beforeSend = undefined;
        assert.equal(sends, 1);
        assert.equal(head().pending, null);
        assert.equal(head().turns.at(-1)!.state, 'failed');
        assert.deepEqual(rows().at(-1), { state: 'released', input: 0, output: 0, cost: 0 });
        assert.equal(wires.length, 1, 'regrant before dispatch cannot resurrect the stalled send');
        await save(null);
        const beforeReplay = {
          head: head(),
          rows: rows(),
          stores: mutatingStore.mock.callCount(),
          quotaOpens,
        };
        const replay = await post(first);
        assert.equal(replay.status, 200);
        assert.equal((await replay.json()).duplicate, true);
        await denied(
          await post({ ...first, consent: { ...first.consent, grantRevision: currentGrantRevision } }),
          409,
          'LLM_HISTORY_CONFLICT',
        );
        assert.equal(sends, 1);
        assert.deepEqual(
          { head: head(), rows: rows(), stores: mutatingStore.mock.callCount(), quotaOpens },
          beforeReplay,
        );
        assert.equal((await get('history')).turns[0].state, 'completed');

        await save(first.consent.policyVersion);
        const oldInput = await input();
        snapshot = {
          ...initialSnapshot,
          disclosure(report) {
            const disclosure = initialSnapshot.disclosure(report);

            return {
              ...disclosure,
              data: disclosure.data === LEGACY_SCANNER_DATA ? PUBLIC_SCANNER_DATA : LEGACY_SCANNER_DATA,
            };
          },
        };
        const changedDisclosure = await input();
        assert.equal(snapshot.chatVersion, initialSnapshot.chatVersion);
        assert.notEqual(changedDisclosure.consent.policyVersion, oldInput.consent.policyVersion);
        await denied(await post(oldInput), 409, 'LLM_STALE_POLICY');
        await denied(await post(changedDisclosure));
        snapshot = snapshotFor('saved-consent-v2');
        const revised = await input();
        assert.notEqual(revised.consent.policyVersion, oldInput.consent.policyVersion);
        await denied(await post(revised));
        assert.deepEqual(
          { head: head(), rows: rows(), stores: mutatingStore.mock.callCount(), quotaOpens },
          beforeReplay,
        );
        await save(revised.consent.policyVersion);
        afterSend = async () => {
          await save(null);
          await save(revised.consent.policyVersion);
        };
        await denied(await post(await input()));
        afterSend = undefined;
        assert.equal(sends, 2);
        assert.equal(head().turns.at(-1)!.state, 'failed');
        assert.deepEqual(rows().at(-1), {
          state: 'settled',
          input: 20,
          output: 10,
          cost: provider === 'paid' ? 40 : 0,
        });

        afterSend = async () => {
          await save(null);
          throw new Error('synthetic missing upstream response');
        };
        await denied(await post(await input(), 'application/x-ndjson'));
        afterSend = undefined;
        assert.equal(sends, 3);
        assert.equal(head().turns.at(-1)!.state, 'failed');
        assert.equal(
          (rows().at(-1) as { state: string }).state,
          'dispatched',
          'missing receipt does not release dispatched liability',
        );

        await save(revised.consent.policyVersion);
        hooks.beforePublication = async () => {
          await save(null);
          await save(revised.consent.policyVersion);
        };
        await denied(await post(await input(), 'application/x-ndjson'));
        assert.equal(sends, 4);
        assert.equal(leases, 0);
        assert.equal(
          (await get('history')).turns.at(-1).state,
          'completed',
          'revocation blocks new delivery, not passive reads of committed history',
        );
        assert.deepEqual(rows().at(-1), {
          state: 'settled',
          input: 20,
          output: 10,
          cost: provider === 'paid' ? 40 : 0,
        });
        for (const wire of wires) {
          assert.doesNotMatch(wire, /grantRevision|consentPolicyVersion|policyVersion/);
          for (const value of privateConsentValues) {
            assert.equal(wire.includes(value), false, 'consent binding stays local');
          }
        }
        const subsequent = JSON.parse(JSON.parse(wires[1]).messages[1].content);
        assert.equal(subsequent.history.userTurns[0].sources[0].finding.findingId, 'secret-0-1');
        assert.equal(
          subsequent.history.optionalExplanations[0].text,
          'Сканер сообщил о находке; требуется проверка.',
        );
      } finally {
        await app.close();
        historyRuntime.close();
        quotaDb.close();
        quota.close();
        for (const [key, value] of Object.entries(previous)) {
          if (value === undefined) {
            delete process.env[key];
          } else {
            process.env[key] = value;
          }
        }
        rmSync(directory, { recursive: true, force: true });
      }
    },
  );
}

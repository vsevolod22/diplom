import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module.js';
import { AuthStore } from '../../auth/auth.store.js';
import { LedgerStore } from '../../ledger/ledger-store.js';
import { HistoryRuntime, HISTORY_AUTHORITY } from '../history-runtime.js';
import { HistoryService } from '../history.service.js';
import { HistoryStore } from '../history-store.js';
import { HistoryStore as Legacy4Store } from './reservation-v5-batch26-old4.fixture.js';
import { HISTORY, reportBinding, type Turn } from '../history-contract.js';
import { registerHistoryIngress } from '../history-ingress.js';
import { LlmRuntime, LlmService } from '../llm.service.js';
import { LlmQuotaRuntime } from '../quota-runtime.js';
import { ReportReader } from '../report-context.js';
import { policyFromEnvironment } from '../policy.js';
import { FixtureQuotaLedger, quotaPolicy } from './quota-fixtures.js';
import { digest, fixtureEnv } from './fixtures.js';

const freePolicy = policyFromEnvironment({
  ...fixtureEnv,
  LLM_FREE_ONLY: 'true',
  LLM_MODEL: 'apodex/apodex-1.1-mini:free',
  LLM_PROVIDER_ALLOWLIST: 'novita/bf16',
  LLM_REQUEST_BUDGET_USD: '0',
  LLM_INPUT_PRICE_PER_MILLION_USD: '0',
  LLM_OUTPUT_PRICE_PER_MILLION_USD: '0',
  LLM_REQUEST_PRICE_USD: '0',
})!;
const endpoints = ['history', 'chat/context', 'chat/usage'] as const;
// Ignore atime (our own evidence reads change it), but compare actual main/sidecar
// bytes, size, inode and mtime. No checkpoint, VACUUM or journal cleanup in probes.
function fingerprint(path: string) {
  return ['', '-journal', '-wal', '-shm'].map((suffix) => {
    const file = path + suffix;

    if (!existsSync(file)) {
      return { suffix, exists: false };
    }

    const stat = statSync(file, { bigint: true });

    return {
      suffix,
      exists: true,
      size: stat.size,
      inode: stat.ino,
      mtime: stat.mtimeNs,
      hash: createHash('sha256').update(readFileSync(file)).digest('hex'),
    };
  });
}

function rows(path: string) {
  const db = new Database(path, { readonly: true, fileMustExist: true });
  try {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all() as { name: string }[];

    return {
      schema: db.prepare('SELECT * FROM sqlite_master ORDER BY name').all(),
      version: db.pragma('user_version', { simple: true }),
      tables: tables.map(({ name }) => ({
        name,
        rows: db.prepare(`SELECT * FROM "${name}" ORDER BY 1`).all(),
      })),
    };
  } finally {
    db.close();
  }
}

for (const schema of [3, 4, 5]) {
  test(
    `TASK55 actual HTTP history/context/usage and final-write guards stay passive with own/foreign expired pending, schema${schema}`,
    { timeout: 20000 },
    async (t) => {
      const dir = mkdtempSync(join(tmpdir(), 'history-passivity-http-'));
      const keys = [
        'AUTH_DB_PATH',
        'SCAN_LEDGER_PATH',
        'AUTH_ORIGIN',
        'AUTH_ALLOW_INSECURE_LOCAL_HTTP',
        'SCAN_BROWSER_ALLOWED_USER_IDS',
        'SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS',
        'LLM_HISTORY_ENABLED',
        'LLM_HISTORY_REVISION',
        'LLM_HISTORY_AUTHORITY',
      ] as const;
      const previous = keys.map((key) => process.env[key]),
        origin = 'https://passivity.example';
      process.env.AUTH_DB_PATH = join(dir, 'auth.sqlite');
      process.env.SCAN_LEDGER_PATH = join(dir, 'ledger.sqlite');
      process.env.AUTH_ORIGIN = origin;
      delete process.env.AUTH_ALLOW_INSECURE_LOCAL_HTTP;
      delete process.env.SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS;
      process.env.LLM_HISTORY_ENABLED = 'true';
      process.env.LLM_HISTORY_REVISION = HISTORY.version;
      process.env.LLM_HISTORY_AUTHORITY = HISTORY_AUTHORITY;
      const path = join(dir, 'llm-history.sqlite'),
        quotaPath = join(dir, 'llm-usage.sqlite');
      const seed = schema === 5 ? new HistoryStore(path, true) : new Legacy4Store(path, true);
      const runtime = new HistoryRuntime(path),
        quota = new FixtureQuotaLedger(quotaPath, quotaPolicy);
      const app = await NestFactory.create(AppModule, { logger: false });
      registerHistoryIngress(app);
      let service: HistoryService | undefined, authority: AuthStore | undefined;
      try {
        const bootstrapAuth = app.get(AuthStore),
          reports = app.get(ReportReader),
          providers = app.get(LlmRuntime),
          quotas = app.get(LlmQuotaRuntime);
        const users = await Promise.all(
          ['owner', 'foreign'].map((name) =>
            bootstrapAuth.register(`${name}@example.com`, 'synthetic-passivity-password-1234'),
          ),
        );
        assert.ok(users[0] && users[1]);
        const owner = users[0],
          foreign = users[1];
        process.env.SCAN_BROWSER_ALLOWED_USER_IDS = `${owner.id},${foreign.id}`;
        // The trusted auth fingerprint includes the allowlist. Reopen the authority
        // only after trusted composition finishes; never mutate it during GET probes.
        const auth = (authority = new AuthStore());
        providers.policy = () => freePolicy;
        let providerLookups = 0;
        providers.provider = () => {
          providerLookups++;

          return assert.fail('GET/decision must not reach a provider');
        };
        quotas.ledger = () => quota;
        service = new HistoryService(
          auth,
          reports,
          providers,
          quotas,
          () => assert.fail('GET/decision must not acquire provider capacity'),
          undefined,
          runtime,
        );
        const history = service;
        app.get(LlmService).history = () => history;
        const readStore = t.mock.method(runtime, 'readStore', runtime.readStore.bind(runtime));
        const mutationStore = t.mock.method(runtime, 'store', runtime.store.bind(runtime));
        let writes = 0,
          afterLookup: (() => void) | undefined;
        for (const method of ['read', 'context', 'usage'] as const) {
          const operation = history[method].bind(history);
          t.mock.method(history, method, (...args: Parameters<typeof operation>) => {
            const result = operation(args[0], args[1]),
              write = result.write;
            result.write = (action) => {
              afterLookup?.();
              write(() => {
                writes++;
                action();
              });
            };

            return result;
          });
        }

        const tokens = [auth.createSession(owner.id), auth.createSession(foreign.id)];
        const cookies = tokens.map((token) => `demo_session=${token}`);
        const ledger = app.get(LedgerStore).ledger!;
        const scan = (subject: string) => {
          const id = ledger.enqueue({
            subject,
            idempotencyKey: randomUUID(),
            registry: 'registry-1.docker.io',
            repository: 'library/alpine',
            digest: digest as `sha256:${string}`,
            platform: 'linux/amd64',
            scope: 'image',
            checks: '["secret"]',
          }).scanId;
          const job = ledger.claim()!;
          assert.ok(
            ledger.finishCombined(
              id,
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

          return id;
        };
        const ownScan = scan(owner.id),
          foreignScan = scan(foreign.id),
          emptyScan = scan(owner.id);
        const seedExpired = (subject: string, scanId: string, token: string) => {
          const report = reports.read({ subject, scope: ['scan:read'] }, scanId),
            head = seed.snapshot(subject, scanId),
            session = auth.sessionForToken(token)!;
          const turn: Turn = {
            id: randomUUID(),
            mutationId: randomUUID(),
            state: 'pending',
            question: 'Preserve this expired pending work.',
            report: reportBinding(report),
            createdAt: Date.now(),
            inputHash: 'a'.repeat(64),
            consentPolicyVersion: 'b'.repeat(64),
            requestHash: 'c'.repeat(64),
          };

          return seed.begin(subject, scanId, head.epoch, head.revision, turn, {
            id: turn.id,
            sessionId: session.sessionId,
            generation: session.generation,
            accessIncarnation: session.accessIncarnation,
            policyVersion: turn.consentPolicyVersion,
            requestHash: turn.requestHash,
            deadline: Date.now() - 1,
          });
        };
        const expired = seedExpired(owner.id, ownScan, tokens[0]),
          foreignExpired = seedExpired(foreign.id, foreignScan, tokens[1]);
        const report = reports.read({ subject: owner.id, scope: ['scan:read'] }, ownScan);
        const held = quota.reserve(
          {
            subject: owner.id,
            scanId: ownScan,
            reportVersion: report.reportVersion,
            policyVersion: freePolicy.version,
            requestHash: 'd'.repeat(64),
          },
          { input: 500, output: 100, costMicros: 0 },
        );
        assert.ok(quota.dispatch(held), 'synthetic dispatched usage remains held, never refunded by GET');

        if (schema === 3) {
          const legacy = new Database(path);
          try {
            legacy.exec('DROP TABLE llm_summary; PRAGMA user_version=3');
          } finally {
            legacy.close();
          }
        }

        await app.listen(0, '127.0.0.1');
        const base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}/api/v1/browser/scans`;
        const url = (scanId: string, endpoint: string) => `${base}/${scanId}/llm/${endpoint}`;
        const get = (scanId: string, endpoint: string, cookie = cookies[0]) =>
          fetch(url(scanId, endpoint), { headers: { cookie } });
        const historyRows = rows(path),
          quotaRows = rows(quotaPath),
          physical = fingerprint(path),
          quotaPhysical = fingerprint(quotaPath);
        assert.equal(historyRows.version, schema, 'test labels must match the actual authority version');
        const visible = new Map<string, unknown>();
        // Runtime has not been opened yet: the first HTTP read also qualifies cold open.
        for (let repeat = 0; repeat < 4; repeat++) {
          for (const [scanId, cookie, expected] of [
            [ownScan, cookies[0], expired],
            [foreignScan, cookies[1], foreignExpired],
            [emptyScan, cookies[0], null],
          ] as const) {
            for (const endpoint of endpoints) {
              const response = await get(scanId, endpoint, cookie);
              assert.equal(
                response.status,
                200,
                `${endpoint} must survive final response guard without recovery`,
              );
              assert.equal(response.headers.get('cache-control'), 'no-store');
              const body = (await response.json()) as Record<string, unknown>;
              const key = `${scanId}/${endpoint}`;

              if (repeat === 0) {
                visible.set(key, body);
              } else {
                assert.deepEqual(body, visible.get(key));
              }

              if (endpoint !== 'chat/usage') {
                assert.equal(body.revision, expected?.revision ?? 0);

                if (expected) {
                  assert.equal(body.epoch, expected.epoch);
                }
              }

              if (endpoint === 'chat/usage') {
                assert.equal(
                  body.available,
                  true,
                  'usage must read the actual disposable quota ledger, not unavailable fallback',
                );
                const usage = body as { scan: { held: { input: number; output: number } } };
                assert.equal(usage.scan.held.input, scanId === ownScan ? 500 : 0);
                assert.equal(usage.scan.held.output, scanId === ownScan ? 100 : 0);
              }

              if (endpoint === 'history') {
                const projection = body as ReturnType<
                  typeof import('../history-contract.js').historyProjection
                >;
                assert.equal(projection.turns.length, expected ? 1 : 0);
                assert.equal(projection.turns[0]?.state, expected ? 'pending' : undefined);
                assert.deepEqual(
                  projection.pending,
                  expected ? { turnId: expected.pending!.id, state: 'pending' } : null,
                );
              }

              assert.deepEqual(rows(path), historyRows);
              assert.deepEqual(fingerprint(path), physical);
              assert.deepEqual(rows(quotaPath), quotaRows);
              assert.deepEqual(fingerprint(quotaPath), quotaPhysical);
            }
          }
        }
        assert.equal(writes, 36, 'all real HTTP responses passed the production final-write guard');
        assert.equal(readStore.mock.callCount(), 72, 'lookup and publication each use actual readStore');
        assert.equal(mutationStore.mock.callCount(), 0);
        assert.equal(providerLookups, 0);
        assert.deepEqual(seed.snapshot(owner.id, ownScan), expired);
        assert.deepEqual(seed.snapshot(foreign.id, foreignScan), foreignExpired);
        // Owner privacy still holds, without recovering somebody else's pending work.
        const denied = await get(foreignScan, 'history'),
          missing = await get(randomUUID(), 'history');
        assert.equal(denied.status, 404);
        assert.equal(await denied.text(), await missing.text());
        assert.deepEqual(rows(path), historyRows);
        assert.deepEqual(fingerprint(path), physical);
        // Mutation still performs expiry recovery BEFORE CAS: old revision is now stale,
        // while the epoch itself is unchanged by recovery (restore is a separate fence).
        const postDecision = (epoch: string, revision: number) =>
          fetch(url(ownScan, 'history/decision'), {
            method: 'POST',
            headers: { cookie: cookies[0], origin, 'content-type': 'application/json' },
            body: JSON.stringify({
              epoch,
              revision,
              reportVersion: report.reportVersion,
              mutationId: randomUUID(),
              text: 'Keep this decision.',
              findingIds: [],
            }),
          });
        const stale = await postDecision(expired.epoch, expired.revision);
        assert.equal(stale.status, 409);
        assert.deepEqual(await stale.json(), { errorCode: 'LLM_HISTORY_CONFLICT' });
        const recovered = seed.snapshot(owner.id, ownScan);
        assert.equal(recovered.epoch, expired.epoch);
        assert.equal(recovered.revision, expired.revision + 1);
        assert.equal(recovered.pending, null);
        assert.equal(recovered.turns[0].state, 'interrupted');
        assert.equal(
          seed.snapshot(foreign.id, foreignScan).turns[0].state,
          'interrupted',
          'mutation preserves existing global recovery semantics',
        );
        assert.equal(mutationStore.mock.callCount(), 1);
        assert.notDeepEqual(fingerprint(path), physical);
        assert.deepEqual(rows(quotaPath), quotaRows);
        assert.deepEqual(fingerprint(quotaPath), quotaPhysical);
        const accepted = await postDecision(recovered.epoch, recovered.revision);
        assert.equal(accepted.status, 200);
        await accepted.json();
        assert.equal(
          mutationStore.mock.callCount(),
          3,
          'mutation lookup and publication retain store recovery',
        );
        runtime.close();
        seed.rotateRestoredLineage();
        const oldEpoch = await postDecision(recovered.epoch, recovered.revision + 1);
        assert.equal(oldEpoch.status, 409);
        assert.deepEqual(await oldEpoch.json(), { errorCode: 'LLM_HISTORY_CONFLICT' });
        // Read publication fences are still live after the read-only split.
        const beforeFence = rows(path),
          beforeFencePhysical = fingerprint(path),
          writeCount = writes;
        afterLookup = () => auth.revoke(tokens[0]);
        const revoked = await get(emptyScan, 'history');
        assert.equal(revoked.status, 503);
        assert.deepEqual(await revoked.json(), { errorCode: 'AUTH_UNAVAILABLE' });
        assert.equal(writes, writeCount, 'revoked session cannot execute the HTTP response action');
        assert.deepEqual(rows(path), beforeFence);
        assert.deepEqual(fingerprint(path), beforeFencePhysical);
        afterLookup = undefined;
        cookies[0] = `demo_session=${auth.createSession(owner.id)}`;
        const actualRead = reports.read.bind(reports);
        let reportReads = 0;
        const drift = t.mock.method(reports, 'read', (...args: Parameters<typeof actualRead>) => {
          const current = actualRead(...args);

          return ++reportReads === 2 ? { ...current, reportVersion: 'f'.repeat(64) } : current;
        });
        const changed = await get(emptyScan, 'chat/context');
        assert.equal(changed.status, 409);
        assert.deepEqual(await changed.json(), { errorCode: 'LLM_STALE_REPORT' });
        drift.mock.restore();
        assert.equal(writes, writeCount);
        assert.deepEqual(rows(path), beforeFence);
        assert.deepEqual(fingerprint(path), beforeFencePhysical);
        // A concurrent head update after lookup must still veto actual HTTP bytes.
        afterLookup = () => {
          const writer = runtime.readStore();
          const current = writer.snapshot(owner.id, emptyScan),
            binding = reports.read({ subject: owner.id, scope: ['scan:read'] }, emptyScan);
          writer.decision(owner.id, emptyScan, current.epoch, current.revision, {
            id: randomUUID(),
            mutationId: randomUUID(),
            kind: 'user-decision',
            text: 'Concurrent retained decision.',
            report: reportBinding(binding),
            sources: [],
          });
        };
        const raced = await get(emptyScan, 'chat/usage');
        assert.equal(raced.status, 409);
        assert.deepEqual(await raced.json(), { errorCode: 'LLM_HISTORY_CONFLICT' });
        assert.equal(writes, writeCount, 'stale revision cannot execute final response action');
        afterLookup = undefined;
        assert.equal(
          runtime.readStore().snapshot(owner.id, emptyScan).decisions.length,
          1,
          'guard does not erase competing committed data',
        );
        assert.deepEqual(rows(quotaPath), quotaRows);
        assert.deepEqual(fingerprint(quotaPath), quotaPhysical);
        assert.equal(providerLookups, 0);
        // Deliberately no /readiness request: its separate llm.service store() call
        // still recovers and is not covered by this HistoryService passivity claim.
      } finally {
        service?.close();
        runtime.close();
        seed.close();
        quota.close();
        authority?.onModuleDestroy();
        await app.close();
        keys.forEach((key, i) => {
          if (previous[i] === undefined) {
            delete process.env[key];
          } else {
            process.env[key] = previous[i];
          }
        });
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );
}

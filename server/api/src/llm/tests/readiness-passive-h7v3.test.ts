import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { LlmController } from '../llm.controller.js';
import { BrowserIdentity } from '../browser-identity.js';
import { LlmService, type LlmRuntime } from '../llm.service.js';
import { HistoryStore } from '../history-store.js';
import { HistoryStore as Legacy4Store } from './reservation-v5-batch26-old4.fixture.js';
import { HistoryRuntime, HISTORY_AUTHORITY } from '../history-runtime.js';
import { HISTORY, reportBinding, type Turn } from '../history-contract.js';
import { PUBLIC_IMAGE_PROFILE } from '../../oci/public-image-policy.js';
import { FixtureQuotaLedger, quotaPolicy } from './quota-fixtures.js';
import { fixtureReport } from './fixtures.js';

const owner = 'a'.repeat(32),
  foreign = 'b'.repeat(32);
const identity = { subject: owner, scope: ['scan:read'] };
function fingerprint(paths: string[]) {
  return paths.flatMap((path) =>
    ['', '-journal', '-wal', '-shm'].map((suffix) => {
      const file = path + suffix;

      if (!existsSync(file)) {
        return { file, exists: false };
      }

      const stat = statSync(file, { bigint: true });

      return {
        file,
        size: stat.size,
        inode: stat.ino,
        mtime: stat.mtimeNs,
        hash: createHash('sha256').update(readFileSync(file)).digest('hex'),
      };
    }),
  );
}

function rows(path: string) {
  const db = new Database(path, { readonly: true, fileMustExist: true });
  try {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all() as { name: string }[];

    return {
      version: db.pragma('user_version', { simple: true }),
      schema: db.prepare('SELECT * FROM sqlite_master ORDER BY name').all(),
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
    `h7v3 schema${schema} readiness GET preserves expired own/foreign pending, padding and quota on cold/cached handles`,
    { timeout: 20000 },
    async (t) => {
      const directory = mkdtempSync(join(tmpdir(), 'readiness-passive-h7v3-'));
      const path = join(directory, 'llm-history.sqlite'),
        quotaPath = join(directory, 'llm-usage.sqlite');
      const env = {
        LLM_HISTORY_ENABLED: 'true',
        LLM_HISTORY_REVISION: HISTORY.version,
        LLM_HISTORY_AUTHORITY: HISTORY_AUTHORITY,
      };
      const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
      Object.assign(process.env, env);
      const seed = schema === 5 ? new HistoryStore(path, true) : new Legacy4Store(path, true);
      const quota = new FixtureQuotaLedger(quotaPath, quotaPolicy);
      const runtime = new HistoryRuntime(path);
      const scans = [fixtureReport.scanId, randomUUID()];
      const heads = [owner, foreign].map((subject, index) => {
        const scanId = scans[index],
          head = seed.snapshot(subject, scanId),
          id = randomUUID();
        const turn: Turn = {
          id,
          mutationId: randomUUID(),
          state: 'pending',
          question: 'Проверить вручную.',
          report: reportBinding({ ...fixtureReport, scanId }),
          createdAt: Date.now(),
          inputHash: 'f'.repeat(64),
          consentPolicyVersion: 'd'.repeat(64),
          requestHash: 'e'.repeat(64),
        };
        const pending = seed.begin(subject, scanId, head.epoch, head.revision, turn, {
          id,
          sessionId: 'c'.repeat(32),
          generation: 1,
          accessIncarnation: 'd'.repeat(32),
          policyVersion: turn.consentPolicyVersion,
          deadline: Date.now() - 1000,
          requestHash: turn.requestHash,
        });
        const reservation = quota.reserve(
          {
            subject,
            scanId,
            reportVersion: fixtureReport.reportVersion,
            policyVersion: 'd'.repeat(64),
            requestHash: turn.requestHash,
          },
          { input: 1000, output: 200, costMicros: 0 },
        );
        assert.equal(quota.dispatch(reservation), true);

        return pending;
      });
      seed.close();
      const db = new Database(path);

      if (schema === 3) {
        db.exec('DROP TABLE llm_summary; PRAGMA user_version=3');
      }

      let providerCalls = 0,
        metadataCalls = 0,
        recoveryCalls = 0;
      const providers = {
        openAiReadiness: (quotaAvailable: boolean, historyAvailable: boolean) => {
          metadataCalls++;

          return { localReady: quotaAvailable && historyAvailable, historyAvailable };
        },
        provider: () => {
          providerCalls++;
          throw new Error('readiness must not open a provider');
        },
      } as unknown as LlmRuntime;
      // Identity, bound report and readiness metadata are trusted composition seams;
      // controller/service/history/quota and every preservation check are real.
      const reports = {
        read: () => ({ ...fixtureReport, profile: PUBLIC_IMAGE_PROFILE }),
      } as unknown as import('../report-context.js').ReportReader;
      const quotas = { ledger: () => quota } as unknown as import('../quota-runtime.js').LlmQuotaRuntime;
      const auth = {} as import('../../auth/auth.store.js').AuthStore;
      const service = new LlmService(reports, providers, quotas, auth, 'http://127.0.0.1:8081', runtime);
      const originalRecovery = HistoryStore.prototype.recoverExpired;
      t.mock.method(HistoryStore.prototype, 'recoverExpired', function (this: HistoryStore) {
        recoveryCalls++;

        return originalRecovery.call(this);
      });
      class ReadinessH7v3Module {}
      Module({
        controllers: [LlmController],
        providers: [
          { provide: LlmService, useValue: service },
          { provide: BrowserIdentity, useValue: { resolve: () => identity } },
        ],
      })(ReadinessH7v3Module);
      const app = await NestFactory.create(ReadinessH7v3Module, { logger: false });
      try {
        assert.equal(
          (db.prepare('SELECT count(*) n FROM history_completion_space').get() as { n: number }).n,
          2,
        );
        const before = rows(path),
          quotaBefore = rows(quotaPath),
          files = fingerprint([path, quotaPath]);
        assert.equal(before.version, schema, 'do not label a freshly initialized5 fixture as4');
        await app.listen(0, '127.0.0.1');
        const port = (app.getHttpServer().address() as { port: number }).port;
        const get = async (expected: boolean) => {
          const response = await fetch(
            `http://127.0.0.1:${port}/api/v1/browser/scans/${scans[0]}/llm/readiness`,
          );
          assert.equal(response.status, 200);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          const result = (await response.json()) as { historyAvailable: boolean; localReady: boolean };
          assert.equal(result.historyAvailable, expected);
          assert.equal(result.localReady, expected);
        };
        // First request opens a cold existing handle; second revalidates its cache.
        await get(schema === 5);
        await get(schema === 5);
        assert.deepEqual(rows(path), before);
        assert.deepEqual(rows(quotaPath), quotaBefore);
        assert.deepEqual(fingerprint([path, quotaPath]), files);
        for (const [index, subject] of [owner, foreign].entries()) {
          assert.deepEqual(runtime.readStore().readSnapshot(subject, scans[index]), heads[index]);
        }
        assert.equal(recoveryCalls, 0);
        assert.equal(providerCalls, 0);
        // Closing and reopening the runtime must not silently migrate or recover.
        runtime.close();
        await get(schema === 5);
        assert.deepEqual(rows(path), before);
        assert.deepEqual(rows(quotaPath), quotaBefore);
        assert.deepEqual(fingerprint([path, quotaPath]), files);
        // Cached handles must freshly reject corrupt envelopes, without repairing
        // either owner's data or converting corruption into healthy readiness.
        const saved = db
          .prepare('SELECT scope,content_hash FROM history_head ORDER BY scope LIMIT 1')
          .get() as { scope: string; content_hash: string };
        db.prepare('UPDATE history_head SET content_hash=? WHERE scope=?').run('0'.repeat(64), saved.scope);
        const corrupt = rows(path),
          corruptFiles = fingerprint([path, quotaPath]);
        await get(false);
        assert.deepEqual(rows(path), corrupt);
        assert.deepEqual(rows(quotaPath), quotaBefore);
        assert.deepEqual(fingerprint([path, quotaPath]), corruptFiles);
        assert.equal(recoveryCalls, 0);
        db.prepare('UPDATE history_head SET content_hash=? WHERE scope=?').run(
          saved.content_hash,
          saved.scope,
        );
        process.env.LLM_HISTORY_ENABLED = 'false';
        const disabled = rows(path),
          disabledFiles = fingerprint([path, quotaPath]);
        await get(false);
        assert.deepEqual(rows(path), disabled);
        assert.deepEqual(fingerprint([path, quotaPath]), disabledFiles);
        process.env.LLM_HISTORY_ENABLED = 'true';
        assert.equal(recoveryCalls, 0);
        assert.equal(providerCalls, 0);
        assert.equal(metadataCalls, 5);
        // Positive control proves real expired operations and completion allocations
        // were seeded: explicit mutation authority still performs recovery.
        const recovered = runtime.store();
        assert.equal(recoveryCalls, 1);
        for (const [index, subject] of [owner, foreign].entries()) {
          const head = recovered.readSnapshot(subject, scans[index]);
          assert.equal(head.pending, null);
          assert.equal(head.epoch, heads[index].epoch);
          assert.equal(head.revision, heads[index].revision + 1);
          assert.equal(head.turns[0].state, 'interrupted');
        }
        assert.equal(
          (db.prepare('SELECT count(*) n FROM history_completion_space').get() as { n: number }).n,
          0,
        );
        assert.deepEqual(
          rows(quotaPath),
          quotaBefore,
          'explicit history recovery has no quota-refund authority',
        );
      } finally {
        await app.close();
        runtime.close();
        quota.close();
        db.close();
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

import 'reflect-metadata';
import assert from 'node:assert/strict';
import test, { after, type TestContext } from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import Database from 'better-sqlite3';
import { HttpException } from '@nestjs/common';
import { AuthStore } from '../../auth/auth.store.js';
import { LlmService, LlmRuntime } from '../llm.service.js';
import { HistoryStore } from '../history-store.js';
import { HistoryRuntime, HISTORY_AUTHORITY } from '../history-runtime.js';
import { HISTORY, hashValue } from '../history-contract.js';
import { SUMMARY_STORAGE } from '../summary-record.js';
import { diagnostic, diagnosticHeaders } from '../provider-diagnostic.js';
import type { ReportReader } from '../report-context.js';
import type { LlmQuotaRuntime } from '../quota-runtime.js';
import { syntheticOpenAiKey, openAiEnvelope } from './openai-core.fixture.js';
import {
  fixture,
  provider,
  report,
  value,
  quotaPolicy,
  tableRows,
  fingerprint,
} from './reservation-v5-batch26.fixture.js';

const fixedHash = '557670e14695e45866991f0bf9f0c39917ebca6db9e759e013befd36a4c137ac';
const previousHash = '15c42b2f44a44816f9c98a7213c80b6fbdf4f6e7fac75fdc8695f6656ad2ea5c';
const digest = (source: string) => createHash('sha256').update(source).digest('hex');

async function serviceConstructor(): Promise<typeof LlmService> {
  const mode = process.env.BATCH26_DEADLINE_BASELINE;
  assert.ok(
    mode === undefined || mode === 'pre614',
    'only the explicit test-only baseline selector is supported',
  );

  if (!mode) {
    return LlmService;
  }

  const sourceUrl = new URL('../llm.service.ts', import.meta.url);
  let source = readFileSync(sourceUrl, 'utf8');
  assert.equal(digest(source), fixedHash, 'refuse to reconstruct a baseline from an unrecognized source');
  const replaceOnce = (before: string, replacement: string) => {
    assert.equal(
      source.split(before).length,
      2,
      'baseline reconstruction must match exactly one reviewed change',
    );
    source = source.replace(before, replacement);
  };
  replaceOnce('abortDiagnostic, diagnose, stoppedDiagnostic', 'abortDiagnostic, stoppedDiagnostic');
  replaceOnce(
    "  private assertSummaryDeadline(expiresAt?: number): void {\n    // Synchronous SQLite work can cross expiry before the timer gets a turn.\n    if (expiresAt !== undefined && Date.now() >= expiresAt)\n      throw diagnose(new ServiceUnavailableException({ errorCode: 'LLM_REQUEST_ABORTED' }), 'deadline', 'timeout');\n  }\n",
    '',
  );
  replaceOnce(
    '    signal?: AbortSignal, expiresAt?: number): SummaryPublication {\n    this.assertSummaryDeadline(expiresAt);',
    '    signal?: AbortSignal): SummaryPublication {',
  );
  replaceOnce(
    '      // The durable re-read/validation can itself cross expiry. Keep the original\n      // generation deadline through publication, independent of timer cleanup.\n      this.assertSummaryDeadline(expiresAt);\n',
    '',
  );
  replaceOnce('generated.value, signal, generated.expiresAt)', 'generated.value, signal)');
  replaceOnce(
    '      // Commit/compaction may have finished after expiry while blocking timers.\n      // Reject this operation only; its committed result remains available to GET.\n      this.assertSummaryDeadline(expiresAt);\n      return { value: stored, report, policy, expiresAt };',
    '      return { value: stored, report, policy };',
  );
  assert.equal(digest(source), previousHash, 'the isolated baseline must reproduce the exact611 source hash');

  // Compile only this verified old service into OS temp space. Dependencies still
  // resolve to the current real stores/adapter; neither source nor Git is changed.
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      experimentalDecorators: true,
      emitDecoratorMetadata: true,
    },
  }).outputText;
  const require = createRequire(import.meta.url);
  const isolated = compiled.replace(
    /(from\s+)(['"])([^'"]+)\2/g,
    (_match, prefix: string, quote: string, specifier: string) => {
      const target = specifier.startsWith('.')
        ? new URL(specifier.replace(/\.js$/, '.ts'), sourceUrl).href
        : pathToFileURL(require.resolve(specifier)).href;

      return prefix + quote + target + quote;
    },
  );
  const directory = mkdtempSync(join(tmpdir(), 'deadline-pre614-service-'));
  const path = join(directory, 'llm.service.mjs');
  after(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(path, isolated, { mode: 0o600 });
  const loaded = (await import(pathToFileURL(path).href)) as { LlmService: typeof LlmService };

  return loaded.LlmService;
}

const Service = await serviceConstructor();

async function deadlineFixture(t: TestContext) {
  let now = Date.now(),
    expiresAt = 0;
  t.mock.method(Date, 'now', () => now);
  const f = fixture(),
    origin = 'http://127.0.0.1:8081';
  const env = {
    AUTH_DB_PATH: join(f.directory, 'auth.sqlite'),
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
  const auth = new AuthStore(),
    history = new HistoryRuntime(f.path);
  const user = await auth.register('deadline-batch26@example.invalid', 'synthetic-deadline-password-1234');
  assert.ok(user);
  let sends = 0,
    factories = 0,
    reserves = 0,
    quotaOpens = 0;
  const runtime = new LlmRuntime(true, {
    environment: () => ({ LLM_PROVIDER: 'openai' }),
    quotaPolicy: () => quotaPolicy,
    configuration: () => ({
      policy: provider,
      maxConcurrent: 1,
      accountingRevision: 'deadline-batch26',
      spending: {
        userBudgetMicros: quotaPolicy.user.costMicros,
        scanBudgetMicros: quotaPolicy.scan.costMicros,
      },
    }),
    credential: () => syntheticOpenAiKey,
    credentialReady: () => true,
    transport: () => {
      factories++;

      return {
        async sendGuarded(_endpoint, _init, guard) {
          guard(() => {
            sends++;

            return undefined;
          });

          return new Response(JSON.stringify(openAiEnvelope()), {
            headers: { 'content-type': 'application/json' },
          });
        },
      };
    },
  });
  const snapshot = runtime.resolve()!;
  assert.ok(snapshot);
  assert.equal(provider.monetaryLimit, 'uncapped');
  assert.equal(quotaPolicy.user.costMicros, null);
  const reports = {
    read: () => report,
    withSummaryReport: <T>(_identity: unknown, _scanId: string, action: (fresh: typeof report) => T) =>
      action(report),
  } as unknown as ReportReader;
  const quotas = {
    ledger: () => {
      quotaOpens++;

      return f.ledger;
    },
  } as unknown as LlmQuotaRuntime;
  const service = new Service(reports, runtime, quotas, auth, origin, history);
  const body = {
    intent: 'explicit',
    reportVersion: report.reportVersion,
    consent: { accepted: true, policyVersion: snapshot.version },
  };
  const request = {
    headers: {
      cookie: `demo_session=${auth.createSession(user.id)}`,
      origin,
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(JSON.stringify(body))),
    },
    socket: { remoteAddress: '127.0.0.1' },
  };
  const store = history.summaryStore(),
    reserve = store.reserveSummary.bind(store),
    reserveQuota = f.ledger.reserveOpenAi.bind(f.ledger);
  t.mock.method(store, 'reserveSummary', (...args: Parameters<HistoryStore['reserveSummary']>) => {
    expiresAt = args[2];

    return reserve(...args);
  });
  t.mock.method(f.ledger, 'reserveOpenAi', (...args: Parameters<typeof reserveQuota>) => {
    reserves++;

    return reserveQuota(...args);
  });
  const quotaRows = () => {
    const db = new Database(f.quotaPath, { readonly: true });
    try {
      return db.prepare('SELECT state,input,output,cost FROM quota_attempt ORDER BY rowid').all();
    } finally {
      db.close();
    }
  };

  return {
    ...f,
    auth,
    history,
    service,
    store,
    snapshot,
    request,
    owner: user.id,
    quotaRows,
    get now() {
      return now;
    },
    set now(time: number) {
      now = time;
    },
    get expiresAt() {
      return expiresAt;
    },
    counts: () => ({ sends, factories, reserves, quotaOpens }),
    generate: () => service.summaryForBrowser(request, report.scanId, body, new AbortController().signal),
    close() {
      service.onModuleDestroy();
      history.close();
      auth.onModuleDestroy();
      f.close();
      for (const [key, entry] of Object.entries(previous)) {
        if (entry === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = entry;
        }
      }
    },
  };
}

type Fixture = Awaited<ReturnType<typeof deadlineFixture>>;
function timeout(error: unknown): boolean {
  assert.ok(error instanceof HttpException);
  assert.equal(error.getStatus(), 503);
  assert.deepEqual(error.getResponse(), { errorCode: 'LLM_REQUEST_ABORTED' });
  assert.deepEqual(diagnostic(error), { phase: 'deadline', reason: 'timeout' });
  assert.deepEqual(diagnosticHeaders(error), {
    'X-LLM-Failure-Phase': 'deadline',
    'X-LLM-Failure-Reason': 'timeout',
  });

  return true;
}

function retainedAndReadable(f: Fixture, expected = value) {
  f.now = f.expiresAt + 1;
  assert.deepEqual(f.quotaRows(), [{ state: 'settled', input: 20, output: 10, cost: 40 }]);
  const rows = hashValue(tableRows(f.db)),
    files = fingerprint([f.path, f.quotaPath]);
  const read = () => {
    const get = f.service.readSummary(f.request, report.scanId);
    let written = false;
    get.write(() => {
      written = true;
    });
    assert.equal(written, true, 'fresh authorized GET is not bound to the expired POST deadline');
    assert.deepEqual(get.value, expected);
  };
  read();
  f.history.close();
  read();
  assert.equal(hashValue(tableRows(f.db)), rows);
  assert.deepEqual(fingerprint([f.path, f.quotaPath]), files);
  assert.deepEqual(f.quotaRows(), [{ state: 'settled', input: 20, output: 10, cost: 40 }]);
  assert.deepEqual(
    f.counts(),
    { sends: 1, factories: 1, reserves: 1, quotaOpens: 1 },
    'no refund, retry or read-triggered resend',
  );
}

for (const offset of [-1, 0, 1]) {
  test(
    `batch26 deadline compaction at expiry${offset >= 0 ? '+' : ''}${offset} preserves on-time commit and rejects inclusive late POST`,
    { timeout: 20000 },
    async (t) => {
      const f = await deadlineFixture(t);
      let compactions = 0,
        committedAt = 0,
        published = false,
        triggerError: unknown;
      try {
        const writer = Reflect.get(f.store, 'db') as Database.Database;
        writer.function('batch26_advance_deadline', () => {
          compactions++;
          try {
            // This reader is a separate SQLite connection, not the writer's uncommitted view.
            const row = f.db
              .prepare('SELECT content FROM llm_summary WHERE scope=?')
              .get(hashValue([f.owner, report.scanId])) as { content: string };
            assert.equal(Buffer.byteLength(row.content), SUMMARY_STORAGE.entryBytes);
            assert.equal(JSON.parse(row.content).version, SUMMARY_STORAGE.version);
            assert.deepEqual(JSON.parse(row.content).value, value);
            committedAt = f.now;
            assert.ok(committedAt < f.expiresAt);
            f.now = f.expiresAt + offset;

            return 0;
          } catch (error) {
            triggerError = error;
            throw error;
          }
        });
        writer.exec(`CREATE TRIGGER batch26_deadline_compaction BEFORE UPDATE ON llm_summary
        WHEN json_extract(OLD.content,'$.version')='durable-summary-v1'
          AND length(CAST(NEW.content AS BLOB)) < length(CAST(OLD.content AS BLOB))
        BEGIN SELECT batch26_advance_deadline(); END`);
        const completion = f.generate();

        if (offset < 0) {
          const publication = await completion;
          publication.write(() => {
            published = true;
          });
          assert.equal(published, true);
        } else {
          await assert.rejects(
            completion.then((publication) => {
              publication.write(() => {
                published = true;
              });
            }),
            timeout,
          );
        }

        assert.equal(triggerError, undefined, 'optional compaction must not swallow a failing test oracle');
        assert.equal(compactions, 1);
        assert.ok(committedAt > 0 && committedAt < f.expiresAt);

        if (offset >= 0) {
          assert.equal(published, false);
        }

        retainedAndReadable(f);
      } finally {
        f.close();
      }
    },
  );
}

for (const phase of ['after-return', 'during-final-read'] as const) {
  for (const offset of [-1, 0, 1]) {
    test(
      `batch26 deadline ${phase} at expiry${offset >= 0 ? '+' : ''}${offset} fences final publication without undoing receipt/result`,
      { timeout: 20000 },
      async (t) => {
        const f = await deadlineFixture(t);
        let published = false,
          finalReads = 0;
        try {
          const publication = await f.generate();
          assert.ok(f.now < f.expiresAt);
          assert.deepEqual(f.competitor.readSummary(f.owner, report, f.snapshot.summaryPolicy), value);
          let armed = phase === 'during-final-read';
          const read = f.store.readSummary.bind(f.store);
          t.mock.method(f.store, 'readSummary', (...args: Parameters<typeof read>) => {
            const result = read(...args);

            if (armed) {
              finalReads++;
              f.now = f.expiresAt + offset;
            }

            return result;
          });

          if (phase === 'after-return') {
            f.now = f.expiresAt + offset;
          }

          if (offset < 0) {
            publication.write(() => {
              published = true;
            });
            assert.equal(published, true);
          } else {
            assert.throws(
              () =>
                publication.write(() => {
                  published = true;
                }),
              timeout,
            );
            assert.equal(published, false);
          }

          if (phase === 'during-final-read') {
            assert.equal(finalReads, 1, 'clock advances only after the real final durable read');
          }

          armed = false;
          retainedAndReadable(f);
        } finally {
          f.close();
        }
      },
    );
  }
}

test(
  'batch26 deadline inclusive pre-write expiry refuses token completion, preserves previous result and charged receipt',
  { timeout: 20000 },
  async (t) => {
    const f = await deadlineFixture(t);
    try {
      const previous = {
        ...value,
        hypotheses: [{ ...value.hypotheses[0], text: 'Необходима ручная проверка находки.' }],
      };
      f.store.writeSummary(f.owner, report, f.snapshot.summaryPolicy, previous);
      const write = f.store.writeSummary.bind(f.store);
      t.mock.method(f.store, 'writeSummary', (...args: Parameters<typeof write>) => {
        f.now = f.expiresAt;
        const before = hashValue(tableRows(f.db));
        try {
          return write(...args);
        } catch (error) {
          assert.equal(hashValue(tableRows(f.db)), before, 'expired write preserves the exact held row');
          throw error;
        }
      });
      await assert.rejects(
        f.generate(),
        (error: unknown) => error instanceof HttpException && error.getStatus() === 409,
      );
      retainedAndReadable(f, previous);
    } finally {
      f.close();
    }
  },
);

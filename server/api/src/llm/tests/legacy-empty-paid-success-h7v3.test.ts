import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID, createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, readFileSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { AuthStore } from '../../auth/auth.store.js';
import { HistoryStore } from '../history-store.js';
import { HistoryRuntime, HISTORY_AUTHORITY } from '../history-runtime.js';
import { HistoryService } from '../history.service.js';
import { HISTORY, hashValue, reportBinding, type HistoryHead } from '../history-contract.js';
import { registerHistoryIngress } from '../history-ingress.js';
import { QuotaLedger } from '../quota-ledger.js';
import { quotaPolicyFromEnvironment } from '../quota-policy.js';
import { createOpenAiPolicy, OPENAI_MODEL } from '../openai-policy.js';
import { OpenAiProvider } from '../openai-provider.js';
import { createOpenAiRuntime } from '../provider-runtime.js';
import type { ReportContext, ReportReader } from '../report-context.js';
import type { LlmQuotaRuntime } from '../quota-runtime.js';
import { fixtureChatGrant, fixtureChatPolicy } from './public-chat-consent.fixture.js';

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

// All fixtures are inline: no LlmRuntime resolver, shared test fixtures, native
// context or provider network. Actual runtime accounting/adapter/store code runs.
test(
  'h7v3 uncapped paid chat stub admits44 legacy empties once, commits durably, then reads/reopens without another reserve or send',
  { timeout: 20000 },
  async (t) => {
    const directory = mkdtempSync(join(tmpdir(), 'paid-success-h7v3-'));
    const path = join(directory, 'llm-history.sqlite'),
      quotaPath = join(directory, 'llm-usage.sqlite');
    const origin = 'http://127.0.0.1:8081';
    const env = {
      AUTH_DB_PATH: join(directory, 'auth.sqlite'),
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
    new HistoryStore(path, true).close();
    const db = new Database(path),
      auth = new AuthStore();
    const quotaPolicy = quotaPolicyFromEnvironment({
      LLM_QUOTA_ENABLED: 'true',
      LLM_QUOTA_REVISION: 'paid-success-h7v3',
      LLM_QUOTA_WINDOW: 'utc-day',
      LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
      LLM_QUOTA_USER_INPUT: '262144',
      LLM_QUOTA_USER_OUTPUT: '16384',
      LLM_QUOTA_SCAN_INPUT: '65536',
      LLM_QUOTA_SCAN_OUTPUT: '8192',
      LLM_QUOTA_WARNING_PERCENT: '80',
      LLM_QUOTA_REQUEST_INPUT: '65536',
      LLM_QUOTA_OBSERVATION_TOKENS: '1048576',
      LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
      LLM_QUOTA_RECEIPT_MS: '300000',
      LLM_QUOTA_REPLAY_DAYS: '7',
      LLM_QUOTA_MAX_ROWS: '100000',
      LLM_QUOTA_DB_BYTES: '67108864',
      LLM_QUOTA_DISK_HEADROOM_BYTES: '134217728',
      LLM_QUOTA_BUSY_MS: '1000',
      LLM_QUOTA_CLEANUP_BATCH: '256',
    })!;
    assert.ok(quotaPolicy);
    const quota = new QuotaLedger(quotaPath, quotaPolicy, Date.now, true),
      quotaDb = new Database(quotaPath, { readonly: true });
    const report: ReportContext = {
      scanId: randomUUID(),
      digest: `sha256:${'a'.repeat(64)}`,
      platform: 'linux/amd64',
      reportVersion: 'c'.repeat(64),
      state: 'completed',
      attempt: 1,
      requestedChecks: ['secret'],
      coverage: {
        secret: { outcome: 'checked', findingCount: 1 },
        vuln: { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' },
        sbom: { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' },
        config: { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' },
      },
      findings: [
        {
          check: 'secret',
          findingId: 'secret-0-1',
          severity: 'UNKNOWN',
          ruleId: 'rule-0123456789abcdef',
          line: 1,
          evidenceRef: 'result-0-secret-1',
        },
      ],
      findingCount: 1,
      checkedIsNotSafe: true,
      omittedEvidence: 'All free text, URLs, credentials, env, package strings and raw output excluded',
    };
    const policy = createOpenAiPolicy(
      {
        enabled: true,
        model: OPENAI_MODEL,
        revision: 'paid-success-h7v3',
        routingApproved: true,
        retention: 'no-training',
        inputPriceMicrosPerMillion: 1000000,
        outputPriceMicrosPerMillion: 2000000,
        monetaryLimit: 'uncapped',
        requestBudgetMicros: null,
        timeoutMs: 10000,
        requestBytes: 65536,
        responseBytes: 8192,
        inputTokens: 65536,
        outputTokens: 256,
        findings: 1000,
      },
      {
        summary: 'Write summary prose directly in Russian. Preserve source bindings and citations exactly.',
        chat: 'Write response prose directly in Russian. Preserve source bindings and citations exactly.',
      },
    )!;
    assert.ok(policy);
    assert.equal(policy.monetaryLimit, 'uncapped');
    assert.equal(quotaPolicy.monetaryLimit, 'uncapped');
    let reserves = 0,
      factories = 0,
      sends = 0,
      commits = 0,
      releases = 0,
      ownerHeld = false;
    const events: string[] = [];
    let resume = () => {},
      entered = () => {};
    const barrier = new Promise<void>((resolve) => {
      resume = resolve;
    });
    const sent = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const snapshot = createOpenAiRuntime(
      {
        policy,
        maxConcurrent: 1,
        accountingRevision: 'paid-success-h7v3',
        spending: {
          userBudgetMicros: quotaPolicy.user.costMicros,
          scanBudgetMicros: quotaPolicy.scan.costMicros,
        },
      },
      quotaPolicy,
      () => {
        factories++;

        return new OpenAiProvider(policy, 'synthetic_not_a_real_key_h7v3', {
          async sendGuarded(_endpoint, _init, guard) {
            guard(() => {
              sends++;
              events.push('send');

              return undefined;
            });
            entered();
            await barrier;

            return new Response(
              JSON.stringify({
                model: policy.model,
                service_tier: 'default',
                usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
                choices: [
                  {
                    finish_reason: 'stop',
                    message: {
                      role: 'assistant',
                      content: JSON.stringify({
                        ...reportBinding(report),
                        text: 'Сканер сообщил о находке; требуется проверка.',
                        citations: ['secret-0-1'],
                      }),
                    },
                  },
                ],
              }),
              { headers: { 'content-type': 'application/json' } },
            );
          },
        });
      },
    )!;
    assert.ok(snapshot);
    const providerRuntime = {
      resolve: () => snapshot,
      policy: () => null,
      provider: () => assert.fail('paid path must not use legacy adapter lookup'),
    };
    const reports = { read: () => report } as unknown as ReportReader;
    const quotas = { ledger: () => quota } as unknown as LlmQuotaRuntime;
    let runtime = new HistoryRuntime(path),
      service: HistoryService | undefined;
    try {
      const insert = db.prepare('INSERT INTO history_head VALUES(?,?,?,?,?)');
      for (let i = 0; i < 44; i++) {
        const head: HistoryHead = {
          epoch: randomUUID(),
          revision: 0,
          turns: [],
          decisions: [],
          pending: null,
        };
        insert.run(
          hashValue(['b'.repeat(32), randomUUID()]),
          head.epoch,
          0,
          JSON.stringify(head) + ' \n',
          hashValue(head),
        );
      }
      const user = await auth.register('paid-success-h7v3@example.invalid', 'synthetic-h7v3-password-1234');
      assert.ok(user);
      const oldRows = () =>
        db
          .prepare(
            `SELECT rowid,scope,epoch,revision,hex(CAST(content AS BLOB)) content_bytes,content_hash
      FROM history_head WHERE scope!=? ORDER BY rowid`,
          )
          .all(hashValue([user.id, report.scanId]));
      const before = oldRows();
      assert.equal(before.length, 44);
      const token = auth.createSession(user.id);
      const request = Object.assign(new EventEmitter(), {
        method: 'POST',
        url: `/api/v1/browser/scans/${report.scanId}/llm/chat`,
        headers: {
          cookie: `demo_session=${token}`,
          origin,
          'content-type': 'application/json',
          'content-length': '0',
        },
        socket: { remoteAddress: '127.0.0.1' },
        body: undefined as unknown,
      });
      const acquire = () => {
        assert.equal(ownerHeld, false);
        ownerHeld = true;

        return () => {
          assert.equal(ownerHeld, true);
          ownerHeld = false;
          releases++;
        };
      };
      service = new HistoryService(auth, reports, providerRuntime, quotas, acquire, origin, runtime);
      const head = runtime.readStore().readSnapshot(user.id, report.scanId);
      const consent = fixtureChatGrant(auth, token, fixtureChatPolicy(service, request, report.scanId));
      const body = {
        epoch: head.epoch,
        revision: head.revision,
        mutationId: randomUUID(),
        reportVersion: report.reportVersion,
        question: 'Что проверить вручную?',
        consent,
      };
      request.headers['content-length'] = String(Buffer.byteLength(JSON.stringify(body)));
      let ingress!: (req: unknown, res: unknown, next: () => void) => void;
      registerHistoryIngress({
        use: (fn: typeof ingress) => {
          ingress = fn;
        },
      } as unknown as Parameters<typeof registerHistoryIngress>[0]);
      let parsed = false;
      ingress(
        request,
        { writeHead: () => assert.fail('synthetic body ingress refused'), once() {}, end() {} },
        () => {
          parsed = true;
        },
      );
      request.emit('data', Buffer.from(JSON.stringify(body)));
      request.emit('end');
      assert.equal(parsed, true);
      const scope = hashValue([user.id, report.scanId]);
      const storedHead = () =>
        JSON.parse(
          (db.prepare('SELECT content FROM history_head WHERE scope=?').get(scope) as { content: string })
            .content,
        ) as HistoryHead;
      const reserve = quota.reserveOpenAi.bind(quota);
      t.mock.method(quota, 'reserveOpenAi', (...args: Parameters<QuotaLedger['reserveOpenAi']>) => {
        assert.equal(
          storedHead().pending !== null,
          true,
          'history admission must be durable before quota reserve',
        );
        reserves++;
        events.push('reserve');

        return reserve(...args);
      });
      const store = runtime.readStore(),
        finish = store.finish.bind(store);
      t.mock.method(store, 'finish', (...args: Parameters<HistoryStore['finish']>) => {
        const result = finish(...args);
        commits++;
        events.push('commit');
        assert.equal(ownerHeld, true);
        assert.equal(storedHead().pending, null);
        assert.equal(
          storedHead().turns[0].state,
          'completed',
          'independent SQLite reader sees commit before return/publication',
        );
        assert.deepEqual(oldRows(), before);

        return result;
      });
      assert.equal((quotaDb.prepare('SELECT count(*) n FROM quota_attempt').get() as { n: number }).n, 0);
      const completion = service.generate(request, report.scanId, body, new AbortController().signal);
      await Promise.race([
        sent,
        completion.then(() => assert.fail('service completed before controlled provider barrier')),
      ]);
      assert.deepEqual(
        { reserves, factories, sends, commits, releases },
        { reserves: 1, factories: 1, sends: 1, commits: 0, releases: 0 },
      );
      assert.equal(ownerHeld, true);
      assert.equal(storedHead().turns[0].state, 'pending');
      assert.deepEqual(quotaDb.prepare('SELECT state FROM quota_attempt').all(), [{ state: 'dispatched' }]);
      assert.deepEqual(oldRows(), before);
      resume();
      const result = await completion;
      assert.equal(commits, 1);
      assert.equal(result.delivery?.outcome, 'completed');
      assert.equal(ownerHeld, true);
      result.write(() => {
        events.push('publish');
        assert.equal(storedHead().turns[0].state, 'completed');
      });
      result.release?.();
      assert.equal(releases, 1);
      assert.equal(ownerHeld, false);
      assert.deepEqual(events, ['reserve', 'send', 'commit', 'publish']);
      const completed = storedHead();
      assert.equal(completed.turns.length, 1);
      const quotaRows = quotaDb.prepare('SELECT * FROM quota_attempt ORDER BY rowid').all();
      assert.deepEqual(quotaDb.prepare('SELECT state,input,output,cost FROM quota_attempt').all(), [
        { state: 'settled', input: 20, output: 10, cost: 40 },
      ]);
      const durableFiles = fingerprint([path, quotaPath]);
      const read = () => {
        const response = service!.read(request, report.scanId);
        response.write(() => {});

        return response.value;
      };
      const firstRead = read();
      assert.deepEqual(oldRows(), before);
      assert.deepEqual(storedHead(), completed);
      assert.deepEqual(fingerprint([path, quotaPath]), durableFiles);
      service.close();
      runtime = new HistoryRuntime(path);
      service = new HistoryService(auth, reports, providerRuntime, quotas, acquire, origin, runtime);
      assert.deepEqual(
        read(),
        firstRead,
        'fresh service has no prepared-context cache and reads the same durable reply',
      );
      assert.deepEqual(storedHead(), completed);
      assert.deepEqual(oldRows(), before);
      assert.deepEqual(quotaDb.prepare('SELECT * FROM quota_attempt ORDER BY rowid').all(), quotaRows);
      assert.deepEqual(fingerprint([path, quotaPath]), durableFiles);
      assert.deepEqual(
        { reserves, factories, sends, commits, releases },
        { reserves: 1, factories: 1, sends: 1, commits: 1, releases: 1 },
      );
      assert.equal((db.prepare('SELECT count(*) n FROM history_head').get() as { n: number }).n, 45);
      assert.equal(
        (db.prepare('SELECT count(*) n FROM history_completion_space').get() as { n: number }).n,
        0,
      );
    } finally {
      resume();
      service?.close();
      runtime.close();
      auth.onModuleDestroy();
      quotaDb.close();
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

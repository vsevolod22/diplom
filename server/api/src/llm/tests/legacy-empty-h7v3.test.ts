import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { HttpException } from '@nestjs/common';
import { HistoryStore } from '../history-store.js';
import { HistoryRuntime, HISTORY_AUTHORITY } from '../history-runtime.js';
import {
  HISTORY,
  hashValue,
  reportBinding,
  validateHead,
  type HistoryHead,
  type Turn,
} from '../history-contract.js';
import { HISTORY_OWNER_CAPACITY, assertOwnerCapacity, historyOccupancy } from '../history-capacity.js';
import { openAiReport } from './openai-core.fixture.js';

const owner = 'a'.repeat(32),
  foreign = 'b'.repeat(32);
const capacity = (error: unknown) =>
  error instanceof HttpException &&
  error.getStatus() === 409 &&
  (error.getResponse() as { errorCode: string }).errorCode === 'LLM_HISTORY_CAPACITY';
const unavailable = (error: unknown) =>
  error instanceof HttpException &&
  error.getStatus() === 503 &&
  (error.getResponse() as { errorCode: string }).errorCode === 'LLM_HISTORY_UNAVAILABLE';
function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'legacy-empty-h7v3-'));
  const path = join(directory, 'llm-history.sqlite');
  const store = new HistoryStore(path, true),
    db = new Database(path);

  return {
    directory,
    path,
    store,
    db,
    close() {
      db.close();
      store.close();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

function empty(): HistoryHead {
  return { epoch: randomUUID(), revision: 0, turns: [], decisions: [], pending: null };
}

function decision(scanId = randomUUID()) {
  return {
    id: randomUUID(),
    mutationId: randomUUID(),
    kind: 'user-decision' as const,
    text: 'Проверить вручную.',
    report: reportBinding({ ...openAiReport, scanId }),
    sources: [],
  };
}

function insert(db: Database.Database, scope: string, head: HistoryHead, padding = true) {
  validateHead(head);
  // Retain deliberately noncanonical allocation whitespace as a byte-preservation
  // oracle. Historical head checksums bind parsed values, not JSON formatting.
  const content = JSON.stringify(head) + ' \n';
  db.prepare('INSERT INTO history_head VALUES(?,?,?,?,?)').run(
    scope,
    head.epoch,
    head.revision,
    content,
    hashValue(head),
  );

  if (head.pending && padding) {
    db.prepare('INSERT INTO history_completion_space VALUES(?,zeroblob(?))').run(
      scope,
      HISTORY.completionReserve,
    );
  }
}

function legacy(db: Database.Database, count = 44) {
  return Array.from({ length: count }, () => {
    const scanId = randomUUID(),
      scope = hashValue([foreign, scanId]),
      head = empty();
    insert(db, scope, head);

    return { scope, scanId, head };
  });
}

function rows(db: Database.Database) {
  return ['history_meta', 'history_head', 'history_completion_space', 'llm_summary'].map((table) =>
    db.prepare(`SELECT rowid,* FROM ${table} ORDER BY rowid`).all(),
  );
}

function fingerprint(path: string) {
  return ['', '-journal', '-wal', '-shm'].map((suffix) => {
    const file = path + suffix;

    if (!existsSync(file)) {
      return { suffix, exists: false };
    }

    const stat = statSync(file, { bigint: true });

    return {
      suffix,
      size: stat.size,
      inode: stat.ino,
      mtime: stat.mtimeNs,
      hash: createHash('sha256').update(readFileSync(file)).digest('hex'),
    };
  });
}

function begin(store: HistoryStore, subject = owner, scanId = randomUUID()) {
  const head = store.readSnapshot(subject, scanId),
    id = randomUUID();
  const turn: Turn = {
    id,
    mutationId: randomUUID(),
    state: 'pending',
    question: 'Что проверить вручную?',
    report: reportBinding({ ...openAiReport, scanId }),
    createdAt: Date.now(),
    inputHash: 'c'.repeat(64),
    consentPolicyVersion: 'd'.repeat(64),
    requestHash: 'e'.repeat(64),
  };

  return store.begin(subject, scanId, head.epoch, head.revision, turn, {
    id,
    sessionId: 'c'.repeat(32),
    generation: 1,
    accessIncarnation: 'd'.repeat(32),
    policyVersion: turn.consentPolicyVersion,
    deadline: Date.now() + 60000,
    requestHash: turn.requestHash,
  });
}

function unknown(db: Database.Database, count: number, pending = false) {
  for (let i = 0; i < count; i++) {
    const head = empty();
    head.revision = 2;
    head.decisions = [decision(), decision()]; // individually valid, mixed scan bindings: ownership is UNKNOWN.

    if (pending) {
      const id = randomUUID();
      head.turns = [
        {
          id,
          mutationId: randomUUID(),
          state: 'pending',
          question: 'Проверить вручную.',
          report: reportBinding({ ...openAiReport, scanId: randomUUID() }),
          createdAt: Date.now(),
          inputHash: 'c'.repeat(64),
          consentPolicyVersion: 'd'.repeat(64),
          requestHash: 'e'.repeat(64),
        },
      ];
      head.pending = {
        id,
        sessionId: 'c'.repeat(32),
        generation: 1,
        accessIncarnation: 'd'.repeat(32),
        policyVersion: 'd'.repeat(64),
        deadline: Date.now() + 60000,
        requestHash: 'e'.repeat(64),
      };
    }

    insert(db, hashValue(['unknown-historical-scope', randomUUID()]), head);
  }
}

test('legacy-empty-h7v3 fresh chat after44 legacy empties preserves every old row and GET is passive', () => {
  const f = fixture();
  try {
    const old = legacy(f.db),
      before = rows(f.db),
      files = fingerprint(f.path);
    for (const entry of old) {
      assert.deepEqual(f.store.readSnapshot(foreign, entry.scanId), entry.head);
    }
    f.store.assertHealthy();
    assert.deepEqual(rows(f.db), before);
    assert.deepEqual(fingerprint(f.path), files);
    const pending = begin(f.store);
    assert.equal(pending.turns.length, 1);
    const existing = f.db
      .prepare(
        'SELECT rowid,* FROM history_head WHERE scope IN (SELECT value FROM json_each(?)) ORDER BY rowid',
      )
      .all(JSON.stringify(old.map((row) => row.scope)));
    assert.deepEqual(
      existing,
      before[1],
      'admission cannot delete, rebind, normalize or rotate old empty rows',
    );
    assert.equal((f.db.prepare('SELECT count(*) n FROM history_head').get() as { n: number }).n, 45);
    const reopened = new HistoryStore(f.path);
    try {
      for (const entry of old) {
        assert.deepEqual(reopened.readSnapshot(foreign, entry.scanId), entry.head);
      }
    } finally {
      reopened.close();
    }
  } finally {
    f.close();
  }
});

test('legacy-empty-h7v3 genuine owner16 head limit still rejects17th; known foreign occupancy is not charged', () => {
  const f = fixture();
  try {
    legacy(f.db);
    assert.equal(HISTORY_OWNER_CAPACITY.heads, 16);
    for (let i = 0; i < 16; i++) {
      const scanId = randomUUID(),
        head = f.store.readSnapshot(owner, scanId);
      f.store.decision(owner, scanId, head.epoch, head.revision, decision(scanId));
    }
    const before = rows(f.db);
    assert.throws(() => begin(f.store), capacity);
    assert.deepEqual(rows(f.db), before);
    assert.equal(begin(f.store, 'c'.repeat(32)).turns.length, 1);
  } finally {
    f.close();
  }
});

for (const total of [127, 128]) {
  test(`legacy-empty-h7v3 global head bound128 counts all legacy rows at${total}`, () => {
    const f = fixture();
    try {
      legacy(f.db);
      for (let i = 44; i < total; i++) {
        const scanId = randomUUID(),
          subject = (i + 1).toString(16).padStart(32, '0'),
          head = empty();
        head.revision = 1;
        head.decisions = [decision(scanId)];
        insert(f.db, hashValue([subject, scanId]), head);
      }
      const before = rows(f.db);

      if (total === 127) {
        begin(f.store);
        assert.equal((f.db.prepare('SELECT count(*) n FROM history_head').get() as { n: number }).n, 128);
      } else {
        assert.throws(() => begin(f.store), capacity);
        assert.deepEqual(rows(f.db), before);
      }

      assert.ok(
        (f.db.pragma('page_count', { simple: true }) as number) * 4096 < HISTORY.dbBytes,
        'head cap, not disk-full, is decisive',
      );
    } finally {
      f.close();
    }
  });
}

test('legacy-empty-h7v3 nonempty unknown bindings remain charged to every owner by entry and byte limits', () => {
  for (const [count, pending] of [
    [16, false],
    [2, true],
  ] as const) {
    const f = fixture();
    try {
      legacy(f.db);
      unknown(f.db, count, pending);
      const before = rows(f.db);
      assert.throws(() => begin(f.store), capacity);
      assert.deepEqual(rows(f.db), before);
      assert.throws(() => begin(f.store, 'c'.repeat(32)), capacity);
      assert.deepEqual(rows(f.db), before);
    } finally {
      f.close();
    }
  }
  const f = fixture();
  try {
    legacy(f.db);
    unknown(f.db, 15);
    assert.equal(begin(f.store).turns.length, 1);
  } finally {
    f.close();
  }
});

test('legacy-empty-h7v3 real own pending byte limit is unchanged even with44 excluded empty heads', () => {
  const f = fixture();
  try {
    legacy(f.db);
    begin(f.store);
    begin(f.store);
    const before = rows(f.db);
    assert.throws(() => begin(f.store), capacity);
    assert.deepEqual(rows(f.db), before);
  } finally {
    f.close();
  }
});

test('legacy-empty-h7v3 incomplete or inconsistent pending bindings fail closed, never receive empty exemption', () => {
  for (const kind of ['missing-scan', 'pending-without-turn']) {
    const f = fixture();
    try {
      legacy(f.db);
      const head = empty();
      head.revision = 1;
      head.decisions = [decision()];
      const malformed = JSON.parse(JSON.stringify(head));

      if (kind === 'missing-scan') {
        delete malformed.decisions[0].report.scanId;
      } else {
        malformed.turns = [];
        malformed.decisions = [];
        malformed.pending = {
          id: randomUUID(),
          sessionId: 'c'.repeat(32),
          generation: 1,
          accessIncarnation: 'd'.repeat(32),
          policyVersion: 'd'.repeat(64),
          deadline: Date.now() + 60000,
          requestHash: 'e'.repeat(64),
        };
      }

      const scope = hashValue(['malformed-retained-scope']);
      f.db
        .prepare('INSERT INTO history_head VALUES(?,?,?,?,?)')
        .run(scope, malformed.epoch, malformed.revision, JSON.stringify(malformed), hashValue(malformed));
      const before = rows(f.db);
      assert.throws(() => begin(f.store), unavailable);
      assert.deepEqual(rows(f.db), before);
      assert.throws(() => new HistoryStore(f.path), unavailable);
      assert.deepEqual(rows(f.db), before);
      assert.throws(() => historyOccupancy(scope, malformed), unavailable);
    } finally {
      f.close();
    }
  }
});

test('legacy-empty-h7v3 empty exemption cannot be forged, copied or mutated into summary/unknown occupancy', () => {
  const target = hashValue([owner, randomUUID()]);
  const limits = { entries: HISTORY_OWNER_CAPACITY.heads, bytes: HISTORY_OWNER_CAPACITY.historyBytes };
  const branded = Array.from({ length: 44 }, () =>
    historyOccupancy(hashValue([foreign, randomUUID()]), empty()),
  );
  assert.doesNotThrow(() => assertOwnerCapacity(owner, target, 100, branded, limits));
  assert.equal(Object.isFrozen(branded[0]), true);
  assert.throws(() => {
    (branded[0] as { bytes: number }).bytes = HISTORY.scopeBytes;
  }, TypeError);
  assert.throws(
    () =>
      assertOwnerCapacity(
        owner,
        target,
        100,
        branded.map((row) => ({ ...row })),
        limits,
      ),
    capacity,
  );
  const forged = branded.map((row) => ({
    scope: row.scope,
    bytes: row.bytes,
    empty: true,
    legacyEmpty: true,
  }));
  assert.throws(() => assertOwnerCapacity(owner, target, 100, forged, limits), capacity);
});

test(
  'legacy-empty-h7v3 actual HistoryService admission with44 empties precedes quota reservation and provider dispatch',
  { timeout: 15000 },
  async (t) => {
    const { EventEmitter } = await import('node:events');
    const { AuthStore } = await import('../../auth/auth.store.js');
    const { HistoryService } = await import('../history.service.js');
    const { LlmRuntime } = await import('../llm.service.js');
    const { registerHistoryIngress } = await import('../history-ingress.js');
    const { QuotaLedger } = await import('../quota-ledger.js');
    const { quotaPolicyFromEnvironment } = await import('../quota-policy.js');
    const { quotaEnv } = await import('./quota-fixtures.js');
    const { makeOpenAiPolicy, syntheticOpenAiKey, openAiEnvelope, openAiReply } =
      await import('./openai-core.fixture.js');
    const { fixtureChatGrant, fixtureChatPolicy } = await import('./public-chat-consent.fixture.js');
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
      historyRuntime = new HistoryRuntime(f.path);
    const quotaPolicy = quotaPolicyFromEnvironment({
      ...quotaEnv,
      LLM_QUOTA_USER_COST_USD: '1',
      LLM_QUOTA_SCAN_COST_USD: '1',
    })!;
    const quotaPath = join(f.directory, 'llm-usage.sqlite');
    const quota = new QuotaLedger(quotaPath, quotaPolicy, Date.now, true),
      quotaDb = new Database(quotaPath, { readonly: true });
    let providerFactories = 0,
      credentialReads = 0,
      sends = 0,
      releases = 0;
    const policy = makeOpenAiPolicy({ timeoutMs: 10000 });
    const runtime = new LlmRuntime(true, {
      environment: () => ({ LLM_PROVIDER: 'openai' }),
      quotaPolicy: () => quotaPolicy,
      configuration: () => ({
        policy,
        maxConcurrent: 1,
        accountingRevision: 'legacy-empty-h7v3',
        spending: {
          userBudgetMicros: quotaPolicy.user.costMicros,
          scanBudgetMicros: quotaPolicy.scan.costMicros,
        },
      }),
      credentialReady: () => true,
      credential: () => {
        credentialReads++;

        return syntheticOpenAiKey;
      },
      transport: () => {
        providerFactories++;

        return {
          async sendGuarded(_endpoint, _init, guard) {
            guard(() => {
              sends++;

              return undefined;
            });

            return new Response(JSON.stringify(openAiEnvelope(openAiReply('chat'))), {
              headers: { 'content-type': 'application/json' },
            });
          },
        };
      },
    });
    let service: InstanceType<typeof HistoryService> | undefined;
    try {
      legacy(f.db);
      const before = rows(f.db);
      const user = await auth.register('legacy-empty-h7v3@example.invalid', 'synthetic-test-password-1234');
      assert.ok(user);
      const token = auth.createSession(user.id),
        snapshot = runtime.resolve()!;
      assert.ok(snapshot);
      const head = f.store.readSnapshot(user.id, openAiReport.scanId);
      const cookie = `demo_session=${token}`;
      const readRequest = { headers: { cookie }, socket: { remoteAddress: '127.0.0.1' } };
      const reports = { read: () => openAiReport } as unknown as import('../report-context.js').ReportReader;
      const quotas = { ledger: () => quota } as unknown as import('../quota-runtime.js').LlmQuotaRuntime;
      service = new HistoryService(
        auth,
        reports,
        runtime,
        quotas,
        () => () => {
          releases++;
        },
        origin,
        historyRuntime,
      );
      const calls = ['read', 'context', 'usage'] as const;
      const files = fingerprint(f.path);
      for (const method of calls) {
        const result = service[method](readRequest, openAiReport.scanId);
        result.write(() => {});
      }
      assert.deepEqual(rows(f.db), before);
      assert.deepEqual(fingerprint(f.path), files);
      const consent = fixtureChatGrant(
        auth,
        token,
        fixtureChatPolicy(service, readRequest, openAiReport.scanId),
      );
      const body = {
        epoch: head.epoch,
        revision: head.revision,
        mutationId: randomUUID(),
        reportVersion: openAiReport.reportVersion,
        question: 'Что проверить вручную?',
        consent,
      };
      // Exercise the real body-ingress marker without any listening socket/HTTP.
      const request = Object.assign(new EventEmitter(), {
        method: 'POST',
        url: `/api/v1/browser/scans/${openAiReport.scanId}/llm/chat`,
        headers: {
          cookie,
          origin,
          'content-type': 'application/json',
          'content-length': String(Buffer.byteLength(JSON.stringify(body))),
        },
        socket: { remoteAddress: '127.0.0.1' },
        body: undefined as unknown,
      });
      let middleware!: (req: unknown, res: unknown, next: () => void) => void;
      registerHistoryIngress({
        use: (fn: typeof middleware) => {
          middleware = fn;
        },
      } as unknown as Parameters<typeof registerHistoryIngress>[0]);
      let parsed = false;
      middleware(
        request,
        { writeHead: () => assert.fail('fixture ingress rejected'), once() {}, end() {} },
        () => {
          parsed = true;
        },
      );
      request.emit('data', Buffer.from(JSON.stringify(body)));
      request.emit('end');
      assert.equal(parsed, true);
      let result: Awaited<ReturnType<typeof service.generate>>;
      try {
        result = await service.generate(request, openAiReport.scanId, body, new AbortController().signal);
      } catch (error) {
        if (capacity(error)) {
          assert.equal(providerFactories, 0);
          assert.equal(credentialReads, 0);
          assert.equal(sends, 0);
          assert.equal((quotaDb.prepare('SELECT count(*) n FROM quota_attempt').get() as { n: number }).n, 0);
          assert.deepEqual(rows(f.db), before);
          t.diagnostic(
            'prepatch capacity409: providerFactories=0 credentialReads=0 sends=0 quotaAttempts=0; legacy rows unchanged',
          );
        }

        throw error;
      }
      result.write(() => {});
      result.release?.();
      assert.equal(providerFactories, 1);
      assert.equal(credentialReads, 1);
      assert.equal(sends, 1);
      assert.equal(releases, 1);
      assert.equal(f.store.readSnapshot(user.id, openAiReport.scanId).turns[0].state, 'completed');
      assert.deepEqual(
        f.db
          .prepare('SELECT rowid,* FROM history_head WHERE scope!=? ORDER BY rowid')
          .all(hashValue([user.id, openAiReport.scanId])),
        before[1],
      );
      assert.deepEqual(quotaDb.prepare('SELECT state,input,output,cost FROM quota_attempt').all(), [
        { state: 'settled', input: 20, output: 10, cost: 40 },
      ]);
    } finally {
      service?.close();
      historyRuntime.close();
      auth.onModuleDestroy();
      quotaDb.close();
      quota.close();
      f.close();
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
    }
  },
);

test('legacy-empty-h7v3 activating a retained empty scope still charges its new content and preserves lineage', () => {
  const f = fixture();
  try {
    legacy(f.db);
    for (let i = 0; i < 15; i++) {
      const scan = randomUUID(),
        head = f.store.readSnapshot(owner, scan);
      f.store.decision(owner, scan, head.epoch, head.revision, decision(scan));
    }
    const scanId = randomUUID(),
      old = { ...empty(), revision: 7 };
    insert(f.db, hashValue([owner, scanId]), old);
    const active = begin(f.store, owner, scanId);
    assert.equal(active.epoch, old.epoch);
    assert.equal(active.revision, 8);
    assert.equal(active.pending !== null, true);
    const before = rows(f.db);
    assert.throws(() => begin(f.store), capacity);
    assert.deepEqual(rows(f.db), before);
  } finally {
    f.close();
  }
});

test('legacy-empty-h7v3 summary tenant cap and replacement remain enforced independently of empty history branding', async () => {
  const { makeOpenAiPolicy, openAiReply } = await import('./openai-core.fixture.js');
  const { validateReply } = await import('../response.js');
  const f = fixture();
  try {
    legacy(f.db);
    const provider = makeOpenAiPolicy();
    const policy: import('../provider-runtime-contract.js').OpenAiSummaryPolicy = {
      provider: 'OpenAI',
      version: provider.version,
      policy: provider,
      findings: provider.findings,
      requestBytes: provider.requestBytes,
      responseBytes: provider.responseBytes,
    };
    const value = validateReply(openAiReply(), openAiReport, true);
    const reports = Array.from({ length: 8 }, () => ({ ...openAiReport, scanId: randomUUID() }));
    for (const report of reports) {
      f.store.writeSummary(owner, report, policy, { ...value, scanId: report.scanId });
    }
    const extra = { ...openAiReport, scanId: randomUUID() },
      before = rows(f.db);
    assert.throws(
      () => f.store.writeSummary(owner, extra, policy, { ...value, scanId: extra.scanId }),
      capacity,
    );
    assert.deepEqual(rows(f.db), before);
    f.store.writeSummary(owner, reports[0], policy, { ...value, scanId: reports[0].scanId });
    assert.deepEqual(rows(f.db), before);
  } finally {
    f.close();
  }
});

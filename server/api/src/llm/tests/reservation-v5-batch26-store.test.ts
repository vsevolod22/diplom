import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { HistoryStore } from '../history-store.js';
import { HistoryStore as Old4Store } from './reservation-v5-batch26-old4.fixture.js';
import { SUMMARY_STORAGE, summaryRecordHash } from '../summary-record.js';
import { HISTORY, hashValue } from '../history-contract.js';
import { observeOpenAiUsage } from '../openai-usage.js';
import { QuotaLedger } from '../quota-ledger.js';
import {
  fixture,
  migrate,
  owner,
  report,
  policy,
  value,
  provider,
  context,
  quotaPolicy,
  capacity,
  conflict,
  unavailable,
  tableRows,
  fingerprint,
  fillPhysical,
} from './reservation-v5-batch26.fixture.js';

function slot(db: Database.Database) {
  return db
    .prepare('SELECT scope,content,content_hash FROM llm_summary WHERE scope=?')
    .get(hashValue([owner, report.scanId])) as { scope: string; content: string; content_hash: string };
}

test('batch26 candidate reads v4 without migration; explicit v5 fences real old constructor and cached old writer', () => {
  const f = fixture(4),
    old = new Old4Store(f.path);
  try {
    old.writeSummary(owner, report, policy, value);
    const before = tableRows(f.db),
      files = fingerprint([f.path]);
    assert.deepEqual(f.store.readSummary(owner, report, policy), value);
    const reopened4 = new HistoryStore(f.path);
    try {
      assert.deepEqual(reopened4.readSummary(owner, report, policy), value);
    } finally {
      reopened4.close();
    }
    assert.equal(f.db.pragma('user_version', { simple: true }), 4);
    assert.throws(() => f.store.reserveSummary(owner, report.scanId, Date.now() + 60000), unavailable);
    assert.throws(() => f.store.requireSummaryReservationSchema(), unavailable);
    assert.throws(
      () =>
        f.store.guardSummaryReservation(owner, report.scanId, randomUUID(), () => assert.fail('v4 dispatch')),
      unavailable,
    );
    assert.throws(() => f.store.writeSummary(owner, report, policy, value, randomUUID()), unavailable);
    assert.throws(() => f.store.releaseSummary(owner, report.scanId, randomUUID()), unavailable);
    assert.deepEqual(tableRows(f.db), before);
    assert.deepEqual(fingerprint([f.path]), files);
    migrate(f.path);
    assert.equal(f.db.pragma('user_version', { simple: true }), 5);
    assert.deepEqual(tableRows(f.db), before, 'migration preserves existing record bytes and rowids');
    assert.throws(() => new Old4Store(f.path), unavailable);
    assert.throws(() => old.writeSummary(owner, report, policy, value), unavailable);
    assert.throws(() => old.assertSummaryWritable(owner, report.scanId), unavailable);
    assert.deepEqual(tableRows(f.db), before);
    const token = f.store.reserveSummary(owner, report.scanId, Date.now() + 60000);
    assert.deepEqual(f.competitor.readSummary(owner, report, policy), value);
    f.store.releaseSummary(owner, report.scanId, token);
    assert.deepEqual(tableRows(f.db), before);
  } finally {
    old.close();
    f.close();
  }
});

test('batch26 held final owner slot blocks separate connection through await; receipt stays charged after commit and reopen', async () => {
  const f = fixture();
  try {
    f.fillOwner();
    const token = f.store.reserveSummary(owner, report.scanId, Date.now() + 60000);
    const attempt = f.ledger.reserveOpenAi(context);
    let sends = 0;
    f.store.guardSummaryReservation(owner, report.scanId, token, () => {
      assert.equal(f.ledger.dispatchOpenAi(attempt, context), true);
      sends++;
    });
    await Promise.resolve();
    const before = tableRows(f.db),
      other = { ...report, scanId: randomUUID() };
    assert.throws(
      () => f.competitor.writeSummary(owner, other, policy, { ...value, scanId: other.scanId }),
      capacity,
    );
    assert.throws(() => f.competitor.reserveSummary(owner, other.scanId, Date.now() + 60000), capacity);
    assert.deepEqual(tableRows(f.db), before);
    assert.equal(
      f.ledger.observeOpenAi(
        attempt,
        context,
        observeOpenAiUsage(
          { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
          context.reserve,
          provider,
        ),
      ),
      true,
    );
    assert.deepEqual(f.store.writeSummary(owner, report, policy, value, token), value);
    assert.deepEqual(f.competitor.readSummary(owner, report, policy), value);
    f.store.releaseSummary(owner, report.scanId, token);
    assert.equal(sends, 1);
    const ledger = new QuotaLedger(f.quotaPath, quotaPolicy);
    try {
      assert.deepEqual(ledger.snapshotOpenAi(context).scan.used, { input: 20, output: 10, costMicros: 40 });
    } finally {
      ledger.close();
    }
  } finally {
    f.close();
  }
});

test('batch26 missing previous result never becomes fabricated success; matching release deletes only its own hold', () => {
  const f = fixture();
  try {
    const before = tableRows(f.db),
      token = f.store.reserveSummary(owner, report.scanId, Date.now() + 60000);
    assert.equal(f.competitor.readSummary(owner, report, policy), undefined);
    const reopened = new HistoryStore(f.path);
    try {
      assert.equal(reopened.readSummary(owner, report, policy), undefined);
    } finally {
      reopened.close();
    }
    f.store.releaseSummary(owner, report.scanId, randomUUID());
    assert.equal((f.db.prepare('SELECT count(*) n FROM llm_summary').get() as { n: number }).n, 1);
    f.store.releaseSummary(owner, report.scanId, token);
    assert.deepEqual(tableRows(f.db), before);
    f.store.releaseSummary(owner, report.scanId, token);
    assert.deepEqual(tableRows(f.db), before);
  } finally {
    f.close();
  }
});

test('batch26 deadlines are finite and exact120s maximum remains bounded before any write', (t) => {
  const f = fixture(),
    now = Date.now();
  try {
    t.mock.method(Date, 'now', () => now);
    const before = hashValue(tableRows(f.db));
    for (const deadline of [now, now - 1, now + 120001, Number.NaN, Number.POSITIVE_INFINITY, now + 0.5]) {
      assert.throws(() => f.store.reserveSummary(owner, report.scanId, deadline), conflict);
    }
    assert.equal(hashValue(tableRows(f.db)), before);
    const token = f.store.reserveSummary(owner, report.scanId, now + 120000);
    f.store.releaseSummary(owner, report.scanId, token);
    assert.equal(hashValue(tableRows(f.db)), before);
  } finally {
    f.close();
  }
});

test('batch26 previous unpadded bytes restore exactly; wrong/direct/foreign tokens cannot change slot or dispatch', () => {
  const f = fixture();
  try {
    f.store.writeSummary(owner, report, policy, value);
    const before = tableRows(f.db);
    const token = f.store.reserveSummary(owner, report.scanId, Date.now() + 60000);
    const held = tableRows(f.db);
    assert.equal(Buffer.byteLength(slot(f.db).content), SUMMARY_STORAGE.entryBytes);
    assert.deepEqual(f.competitor.readSummary(owner, report, policy), value);
    const reopened = new HistoryStore(f.path);
    try {
      assert.deepEqual(reopened.readSummary(owner, report, policy), value);
    } finally {
      reopened.close();
    }
    assert.throws(() => f.competitor.writeSummary(owner, report, policy, value), conflict);
    assert.throws(() => f.competitor.writeSummary(owner, report, policy, value, randomUUID()), conflict);
    assert.throws(
      () =>
        f.competitor.guardSummaryReservation('b'.repeat(32), report.scanId, token, () =>
          assert.fail('foreign dispatch'),
        ),
      conflict,
    );
    f.competitor.releaseSummary(owner, report.scanId, randomUUID());
    assert.deepEqual(tableRows(f.db), held);
    f.competitor.releaseSummary(owner, report.scanId, token);
    assert.deepEqual(tableRows(f.db), before);
    f.store.releaseSummary(owner, report.scanId, token);
    assert.deepEqual(tableRows(f.db), before, 'cleanup is idempotent');
  } finally {
    f.close();
  }
});

test('batch26 expired slot stays passive; explicit replacement fences old token and never refunds unknown dispatch', () => {
  const f = fixture(),
    now = Date.now();
  const originalNow = Date.now;
  try {
    f.store.writeSummary(owner, report, policy, value);
    const token = f.store.reserveSummary(owner, report.scanId, now + 1000);
    const attempt = f.ledger.reserveOpenAi(context);
    assert.equal(f.ledger.dispatchOpenAi(attempt, context), true);
    Date.now = () => now + 2000;
    const before = tableRows(f.db),
      files = fingerprint([f.path, f.quotaPath]);
    assert.deepEqual(f.competitor.readSummary(owner, report, policy), value);
    const reopened = new HistoryStore(f.path);
    try {
      assert.deepEqual(reopened.readSummary(owner, report, policy), value);
    } finally {
      reopened.close();
    }
    assert.deepEqual(tableRows(f.db), before);
    assert.deepEqual(fingerprint([f.path, f.quotaPath]), files);
    assert.throws(
      () =>
        f.store.guardSummaryReservation(owner, report.scanId, token, () => assert.fail('expired dispatch')),
      conflict,
    );
    assert.throws(() => f.store.writeSummary(owner, report, policy, value, token), conflict);
    const next = f.competitor.reserveSummary(owner, report.scanId, Date.now() + 60000);
    assert.notEqual(next, token);
    f.store.releaseSummary(owner, report.scanId, token);
    assert.throws(() => f.store.writeSummary(owner, report, policy, value, token), conflict);
    f.competitor.writeSummary(owner, report, policy, value, next);
    f.competitor.releaseSummary(owner, report.scanId, next);
    assert.deepEqual(f.store.readSummary(owner, report, policy), value);
    assert.equal(f.ledger.releaseOpenAi(attempt, context), false);
    const reopenedQuota = new QuotaLedger(f.quotaPath, quotaPolicy);
    try {
      assert.deepEqual(reopenedQuota.snapshotOpenAi(context).scan.held, context.reserve);
    } finally {
      reopenedQuota.close();
    }
  } finally {
    Date.now = originalNow;
    f.close();
  }
});

test('batch26 default 8MiB physical full preserves every chat allocation while held summary completes', () => {
  const f = fixture();
  try {
    f.db.exec(`CREATE TRIGGER batch26_physical_keep_padded BEFORE UPDATE ON llm_summary
      WHEN json_extract(OLD.content,'$.version')='durable-summary-v1'
        AND length(CAST(NEW.content AS BLOB)) < length(CAST(OLD.content AS BLOB))
      BEGIN SELECT RAISE(ABORT,'batch26 keep padded result for physical proof'); END`);
    const token = f.store.reserveSummary(owner, report.scanId, Date.now() + 60000);
    const admitted = fillPhysical(f.competitor, f.db);
    const before = tableRows(f.db).slice(0, 3);
    assert.equal(
      (f.db.prepare('SELECT count(*) n FROM history_completion_space').get() as { n: number }).n,
      admitted,
    );
    f.store.writeSummary(owner, report, policy, value, token);
    assert.equal(
      Buffer.byteLength(slot(f.db).content),
      SUMMARY_STORAGE.entryBytes,
      'equal-size padded completion is retained under real physical pressure',
    );
    assert.deepEqual(f.competitor.readSummary(owner, report, policy), value);
    assert.deepEqual(
      tableRows(f.db).slice(0, 3),
      before,
      'no freed padding or evicted history funds completion',
    );
    assert.ok((f.db.pragma('page_count', { simple: true }) as number) * 4096 <= HISTORY.dbBytes);
    const reopened = new HistoryStore(f.path);
    try {
      assert.deepEqual(reopened.readSummary(owner, report, policy), value);
    } finally {
      reopened.close();
    }
  } finally {
    f.close();
  }
});

test('batch26 failed shrink leaves FULL padded result reusable after reopen and next reserve; padded restore is semantic', () => {
  const f = fixture();
  try {
    const token = f.store.reserveSummary(owner, report.scanId, Date.now() + 60000);
    f.db.exec(`CREATE TRIGGER batch26_fail_shrink BEFORE UPDATE ON llm_summary
      WHEN json_extract(OLD.content,'$.version')='durable-summary-v1'
        AND length(CAST(NEW.content AS BLOB)) < length(CAST(OLD.content AS BLOB))
      BEGIN SELECT RAISE(ABORT,'batch26 synthetic shrink failure'); END`);
    assert.deepEqual(f.store.writeSummary(owner, report, policy, value, token), value);
    const padded = slot(f.db);
    assert.equal(Buffer.byteLength(padded.content), SUMMARY_STORAGE.entryBytes);
    assert.deepEqual(f.competitor.readSummary(owner, report, policy), value);
    const reopened = new HistoryStore(f.path);
    try {
      assert.deepEqual(reopened.readSummary(owner, report, policy), value);
      const next = reopened.reserveSummary(owner, report.scanId, Date.now() + 60000);
      f.store.releaseSummary(owner, report.scanId, token);
      assert.deepEqual(f.store.readSummary(owner, report, policy), value);
      reopened.releaseSummary(owner, report.scanId, next);
    } finally {
      reopened.close();
    }
    const restored = slot(f.db);
    assert.equal(restored.content, padded.content.trimEnd());
    assert.equal(restored.content_hash, summaryRecordHash(restored.scope, restored.content));
    assert.notEqual(restored.content_hash, padded.content_hash, 'padded recovery is not byte/hash equality');
    assert.deepEqual(f.store.readSummary(owner, report, policy), value);
    f.db.exec('DROP TRIGGER batch26_fail_shrink');
    const next = f.store.reserveSummary(owner, report.scanId, Date.now() + 60000);
    f.store.writeSummary(owner, report, policy, value, next);
    assert.deepEqual(f.competitor.readSummary(owner, report, policy), value);
  } finally {
    f.close();
  }
});

test('batch26 escaping overflow preserves previous raw content and refuses before dispatch', () => {
  const f = fixture();
  try {
    f.store.writeSummary(owner, report, policy, value);
    const ordinary = slot(f.db);
    const escaped = ordinary.content.slice(0, -1) + '\n'.repeat(40000) + '}';
    assert.ok(Buffer.byteLength(escaped) < SUMMARY_STORAGE.entryBytes);
    f.db
      .prepare('UPDATE llm_summary SET content=?,content_hash=? WHERE scope=?')
      .run(escaped, summaryRecordHash(ordinary.scope, escaped), ordinary.scope);
    assert.deepEqual(
      f.store.readSummary(owner, report, policy),
      value,
      'previous is a valid ordinary JSON record',
    );
    const before = tableRows(f.db);
    assert.throws(() => f.store.reserveSummary(owner, report.scanId, Date.now() + 60000), capacity);
    assert.deepEqual(tableRows(f.db), before);
    assert.deepEqual(f.competitor.readSummary(owner, report, policy), value);
    const quota = new Database(f.quotaPath, { readonly: true });
    try {
      assert.equal((quota.prepare('SELECT count(*) n FROM quota_attempt').get() as { n: number }).n, 0);
    } finally {
      quota.close();
    }
  } finally {
    f.close();
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { HttpException } from '@nestjs/common';
import { HistoryStore } from '../history-store.js';
import { HistoryRuntime, HISTORY_AUTHORITY } from '../history-runtime.js';
import { HISTORY, hashValue, reportBinding, type Turn, type Pending } from '../history-contract.js';
import { SUMMARY_STORAGE, summaryRecordHash } from '../summary-record.js';
import { validateReply } from '../response.js';
import { PUBLIC_IMAGE_PROFILE } from '../../oci/public-image-policy.js';
import { policyFromEnvironment } from '../policy.js';
import { fixtureEnv, fixtureReport, reply } from './fixtures.js';
import type { ReportContext, SafeFinding } from '../report-context.js';
import { summaryStorageRows } from './summary-storage.fixture.js';
import { HISTORY_OWNER_CAPACITY } from '../history-capacity.js';

const owner = 'a'.repeat(32);
const policy = policyFromEnvironment({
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
const report = {
  ...fixtureReport,
  profile: PUBLIC_IMAGE_PROFILE,
  findingCounts: { byCheck: { vuln: 1, secret: null, sbom: null, config: null }, bySeverity: { LOW: 1 } },
} as const;
const value = {
  ...validateReply(reply(report), report, true),
  findingCount: report.findingCount,
  coverage: report.coverage,
  findingCounts: report.findingCounts,
  contextSelection: {
    totalFindings: 1,
    selectedFindings: 1,
    omittedFindings: 0,
    strategy: 'all-critical-and-unknown-then-severity',
    selectedFindingIds: [report.findings[0].findingId],
  },
};
const error = (status: number, code: string) => (cause: unknown) =>
  cause instanceof HttpException &&
  cause.getStatus() === status &&
  (cause.getResponse() as { errorCode: string }).errorCode === code;
const unavailable = error(503, 'LLM_HISTORY_UNAVAILABLE'),
  capacity = error(409, 'LLM_HISTORY_CAPACITY');
function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'durable-summary-')),
    path = join(directory, 'llm-history.sqlite');
  const store = new HistoryStore(path, true),
    db = new Database(path);

  return {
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

// Each pending scope consumes half an owner's logical byte share. Distinct owners
// ensure this fixture reaches the physical bound rather than testing owner fairness.
function fillPhysicalHistoryAcrossOwners(store: HistoryStore, db: Database.Database): void {
  let tail: { owner: string; scanId: string; epoch: string; revision: number } | undefined;
  const initial = (db.prepare('SELECT count(*) n FROM history_completion_space').get() as { n: number }).n;
  let admitted = 0;
  for (let n = 0; n < HISTORY.heads; n++) {
    const subject = (n + 1).toString(16).padStart(32, '0'),
      scanId = randomUUID();
    const head = store.snapshot(subject, scanId),
      id = randomUUID();
    const turn: Turn = {
      id,
      mutationId: randomUUID(),
      state: 'pending',
      question: 'Сохранить ограничение.',
      report: reportBinding({ ...report, scanId }),
      createdAt: Date.now(),
      inputHash: 'f'.repeat(64),
      consentPolicyVersion: policy.version,
      requestHash: 'e'.repeat(64),
    };
    try {
      store.begin(subject, scanId, head.epoch, head.revision, turn, {
        id,
        sessionId: 'b'.repeat(32),
        generation: 1,
        accessIncarnation: 'c'.repeat(32),
        policyVersion: policy.version,
        deadline: Date.now() + 600000,
        requestHash: turn.requestHash,
      });
      admitted++;
    } catch (cause) {
      assert.ok(capacity(cause));
      tail = { owner: subject, scanId, epoch: head.epoch, revision: head.revision };
      break;
    }
  }
  assert.ok(tail && admitted > 2 && admitted < HISTORY.heads);
  let full = false;
  for (let n = 0; n < HISTORY.decisions; n++) {
    try {
      const next = store.decision(tail.owner, tail.scanId, tail.epoch, tail.revision, {
        id: randomUUID(),
        mutationId: randomUUID(),
        kind: 'user-decision',
        text: 'Проверить вручную. '.repeat(40),
        report: reportBinding({ ...report, scanId: tail.scanId }),
        sources: [],
      });
      tail.revision = next.revision;
    } catch (cause) {
      assert.ok(capacity(cause));
      full = true;
      break;
    }
  }
  assert.ok(full);
  assert.equal(
    (db.prepare('SELECT count(*) n FROM history_completion_space').get() as { n: number }).n,
    initial + admitted,
  );
  assert.ok((db.pragma('page_count', { simple: true }) as number) * 4096 <= HISTORY.dbBytes);
}

function oldRows(db: Database.Database) {
  return ['history_meta', 'history_head', 'history_completion_space'].map((table) =>
    db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all(),
  );
}

function pendingHead(store: HistoryStore) {
  const head = store.snapshot(owner, report.scanId),
    id = randomUUID();
  const turn: Turn = {
    id,
    mutationId: randomUUID(),
    state: 'pending',
    question: 'Сохранить ограничение.',
    report: reportBinding(report),
    createdAt: Date.now(),
    inputHash: 'f'.repeat(64),
    consentPolicyVersion: policy.version,
    requestHash: 'e'.repeat(64),
  };
  const pending: Pending = {
    id,
    sessionId: 'b'.repeat(32),
    generation: 1,
    accessIncarnation: 'c'.repeat(32),
    policyVersion: policy.version,
    deadline: Date.now() - 1,
    requestHash: turn.requestHash,
  };

  return store.begin(owner, report.scanId, head.epoch, head.revision, turn, pending);
}

test('summary methods roundtrip exact validated DTO across reopen; owner/report/policy fencing never erases rows or mutates chat', () => {
  const f = fixture();
  try {
    pendingHead(f.store);
    const before = oldRows(f.db);
    f.store.assertSummaryWritable(owner, report.scanId);
    assert.equal(f.store.readSummary(owner, report, policy), undefined);
    assert.deepEqual(f.store.writeSummary(owner, report, policy, value), value);
    const reopened = new HistoryStore(f.path);
    try {
      assert.deepEqual(reopened.readSummary(owner, report, policy), value);
      assert.equal(reopened.readSummary('b'.repeat(32), report, policy), undefined);
      for (const changed of [
        { ...report, reportVersion: 'd'.repeat(64) },
        { ...report, digest: `sha256:${'d'.repeat(64)}` },
      ]) {
        assert.equal(reopened.readSummary(owner, changed, policy), undefined);
      }
      assert.equal(reopened.readSummary(owner, report, { ...policy, version: 'd'.repeat(64) }), undefined);
      assert.deepEqual(reopened.readSummary(owner, report, policy), value);
    } finally {
      reopened.close();
    }
    assert.deepEqual(oldRows(f.db), before);
  } finally {
    f.close();
  }
});

test('real maximum upsert preflight rolls back successful insert/update and physical-full failures without touching chat padding', () => {
  const f = fixture();
  try {
    pendingHead(f.store);
    const empty = summaryStorageRows(f.db);
    f.store.assertSummaryWritable(owner, report.scanId);
    assert.deepEqual(summaryStorageRows(f.db), empty, 'successful insert probe leaves no row');
    f.store.writeSummary(owner, report, policy, value);
    const saved = summaryStorageRows(f.db);
    f.store.assertSummaryWritable(owner, report.scanId);
    assert.deepEqual(
      summaryStorageRows(f.db),
      saved,
      'successful replacement probe restores exact old row/hash and padding',
    );
    assert.deepEqual(f.store.readSummary(owner, report, policy), value);
    fillPhysicalHistoryAcrossOwners(f.store, f.db);
    const full = summaryStorageRows(f.db);
    const totals = f.db
      .prepare('SELECT count(*) entries,sum(length(CAST(content AS BLOB))) bytes FROM llm_summary')
      .get() as { entries: number; bytes: number };
    assert.ok(
      totals.entries < SUMMARY_STORAGE.entries &&
        totals.bytes + SUMMARY_STORAGE.entryBytes < SUMMARY_STORAGE.bytes,
    );
    for (const scanId of [report.scanId, randomUUID()]) {
      assert.throws(() => f.store.assertSummaryWritable(owner, scanId), capacity);
      assert.deepEqual(
        summaryStorageRows(f.db),
        full,
        'failed insert/update probe cannot free padding or destroy prior summary',
      );
    }
    assert.deepEqual(f.store.readSummary(owner, report, policy), value);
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

test('checksum-valid selection must be mandatory plus severity-ranked optional prefix of at most eight; shortened prefix is accepted', () => {
  const f = fixture();
  try {
    const finding = (id: number, severity: string): SafeFinding => ({
      check: 'vuln',
      findingId: `vuln-${id.toString(16).padStart(64, '0')}`,
      severity,
    });
    const mandatory = [finding(20, 'CRITICAL'), finding(21, 'UNKNOWN')];
    // Deliberately unsorted input and same-severity HIGH tie exercise both rank and ID order.
    const high = [finding(9, 'HIGH'), finding(10, 'HIGH')],
      medium = finding(2, 'MEDIUM');
    const low = Array.from({ length: 7 }, (_, n) => finding(n + 11, 'LOW'));
    const findings = [
      low[3],
      high[1],
      mandatory[1],
      medium,
      ...low.filter((_, n) => n !== 3),
      high[0],
      mandatory[0],
    ];
    const current: ReportContext = {
      ...report,
      findings,
      findingCount: findings.length,
      findingCounts: {
        byCheck: { vuln: findings.length, secret: null, sbom: null, config: null },
        bySeverity: { CRITICAL: 1, UNKNOWN: 1, HIGH: 2, MEDIUM: 1, LOW: 7 },
      },
      coverage: { ...report.coverage, vuln: { outcome: 'checked', findingCount: findings.length } },
    };
    const dto = (selected: SafeFinding[]) => {
      const sorted = [...selected].sort((a, b) => a.findingId.localeCompare(b.findingId));

      return {
        ...validateReply(reply({ ...current, findings: sorted }), { ...current, findings: sorted }, true),
        findingCount: current.findingCount,
        findingCounts: current.findingCounts,
        coverage: current.coverage,
        contextSelection: {
          totalFindings: current.findingCount,
          selectedFindings: sorted.length,
          omittedFindings: current.findingCount - sorted.length,
          strategy: 'all-critical-and-unknown-then-severity',
          selectedFindingIds: sorted.map((f) => f.findingId),
        },
      };
    };
    const scope = hashValue([owner, current.scanId]);
    const persist = (selected: SafeFinding[]) => {
      const candidate = dto(selected),
        content = JSON.stringify({
          version: SUMMARY_STORAGE.version,
          policyVersion: policy.version,
          value: candidate,
        });
      f.db
        .prepare('INSERT OR REPLACE INTO llm_summary VALUES(?,?,?)')
        .run(scope, content, summaryRecordHash(scope, content));

      return candidate;
    };
    for (const selected of [
      [...mandatory, medium], // Skips both HIGH findings but all facts/counts/citations remain consistent.
      [...mandatory, high[1]], // Skips the earlier HIGH ID.
      [...mandatory, ...high, medium, ...low.slice(0, 6)], // Nine optional findings.
      [mandatory[0], ...high], // Omits mandatory UNKNOWN.
    ]) {
      persist(selected);
      assert.throws(() => f.store.readSummary(owner, current, policy), unavailable);
      assert.throws(() => f.store.writeSummary(owner, current, policy, dto(selected)), unavailable);
    }
    for (const selected of [
      mandatory,
      [...mandatory, high[0]],
      [...mandatory, ...high],
      [...mandatory, ...high, medium, ...low.slice(0, 5)],
    ]) {
      const expected = persist(selected);
      assert.deepEqual(f.store.readSummary(owner, current, policy), expected);
      assert.deepEqual(f.store.writeSummary(owner, current, policy, expected), expected);
    }
  } finally {
    f.close();
  }
});

test('v3 migration is explicit, additive, atomic and idempotent; chat works before migration, summary fails closed', () => {
  const f = fixture();
  try {
    const otherScan = randomUUID(),
      otherHead = f.store.snapshot(owner, otherScan);
    f.store.decision(owner, otherScan, otherHead.epoch, otherHead.revision, {
      id: randomUUID(),
      mutationId: randomUUID(),
      kind: 'user-decision',
      text: 'Сохранить решение оператора.',
      report: reportBinding({ ...report, scanId: otherScan }),
      sources: [],
    });
    const head = pendingHead(f.store),
      incarnation = f.store.incarnation;
    f.db.exec('DROP TABLE llm_summary; PRAGMA user_version=3');
    const before = oldRows(f.db);
    const legacy = new HistoryStore(f.path);
    try {
      assert.deepEqual(legacy.snapshot(owner, report.scanId), head);
      assert.throws(() => legacy.requireSummarySchema(), unavailable);
      assert.throws(() => legacy.assertSummaryWritable(owner, report.scanId), unavailable);
      assert.throws(() => legacy.readSummary(owner, report, policy), unavailable);
      assert.throws(() => legacy.writeSummary(owner, report, policy, value), unavailable);
      assert.equal(f.db.pragma('user_version', { simple: true }), 3);
      assert.deepEqual(oldRows(f.db), before);
      legacy.migrateSummarySchema();
      assert.equal(f.db.pragma('user_version', { simple: true }), 4);
      assert.deepEqual(f.db.prepare('SELECT * FROM llm_summary').all(), []);
      assert.equal(legacy.incarnation, incarnation);
      assert.deepEqual(oldRows(f.db), before);
      legacy.migrateSummarySchema();
      assert.deepEqual(oldRows(f.db), before);
    } finally {
      legacy.close();
    }
  } finally {
    f.close();
  }
});

test('schema3 retains chat CAS, pending completion reservation, failure and decision writes without creating summary schema', () => {
  const f = fixture();
  try {
    f.db.exec('DROP TABLE llm_summary; PRAGMA user_version=3');
    const legacy = new HistoryStore(f.path);
    try {
      const pending = pendingHead(legacy);
      assert.equal(legacy.fail(owner, report.scanId, pending.epoch, pending.pending!.id, 'failed'), true);
      const head = legacy.snapshot(owner, report.scanId);
      const saved = legacy.decision(owner, report.scanId, head.epoch, head.revision, {
        id: randomUUID(),
        mutationId: randomUUID(),
        kind: 'user-decision',
        text: 'Проверить находку вручную.',
        report: reportBinding(report),
        sources: [],
      });
      assert.equal(saved.turns[0].state, 'failed');
      assert.equal(saved.decisions.length, 1);
      assert.equal(f.db.pragma('user_version', { simple: true }), 3);
      assert.equal(f.db.prepare("SELECT name FROM sqlite_master WHERE name='llm_summary'").get(), undefined);
      assert.throws(() => legacy.readSummary(owner, report, policy), unavailable);
    } finally {
      legacy.close();
    }
  } finally {
    f.close();
  }
});

test('migration DDL failure rolls back schema version and preserves all v3 rows', () => {
  const f = fixture();
  try {
    pendingHead(f.store);
    f.db.exec('DROP TABLE llm_summary; PRAGMA user_version=3; CREATE TABLE llm_summary(blocker TEXT)');
    const before = oldRows(f.db);
    assert.throws(() => f.store.migrateSummarySchema(), unavailable);
    assert.equal(f.db.pragma('user_version', { simple: true }), 3);
    assert.deepEqual(oldRows(f.db), before);
    assert.deepEqual(
      f.db
        .prepare('PRAGMA table_info(llm_summary)')
        .all()
        .map((row) => (row as { name: string }).name),
      ['blocker'],
    );
  } finally {
    f.close();
  }
});

test('summary corruption, recomputed semantic mismatch and scope copying are unavailable, never a cache miss', () => {
  const f = fixture();
  try {
    f.store.writeSummary(owner, report, policy, value);
    const original = f.db.prepare('SELECT * FROM llm_summary').get() as {
      scope: string;
      content: string;
      content_hash: string;
    };
    type SummaryFixtureRecord = {
      value: Omit<typeof value, 'coverage'> & {
        coverage: { vuln: { findingCount: number } };
        extra?: string;
      };
    };
    const mutations: Array<(record: SummaryFixtureRecord) => void> = [
      (record) => {
        record.value.scannerFacts[0].severity = 'CRITICAL';
      },
      (record) => {
        record.value.findingCount = 900;
      },
      (record) => {
        record.value.coverage.vuln.findingCount = 900;
      },
      (record) => {
        record.value.contextSelection.omittedFindings = 900;
      },
      (record) => {
        record.value.extra = 'synthetic';
      },
      (record) => {
        record.value.hypotheses[0].citations = ['nonexistent'];
      },
    ];
    for (const mutate of mutations) {
      const record: SummaryFixtureRecord = JSON.parse(original.content);
      mutate(record);
      const content = JSON.stringify(record);
      f.db
        .prepare('UPDATE llm_summary SET content=?,content_hash=?')
        .run(content, summaryRecordHash(original.scope, content));
      assert.throws(() => f.store.readSummary(owner, report, policy), unavailable);
    }
    f.db.prepare('UPDATE llm_summary SET content=?,content_hash=?').run(original.content, 'f'.repeat(64));
    assert.throws(() => f.store.readSummary(owner, report, policy), unavailable);
    assert.throws(() => new HistoryStore(f.path), unavailable);
    const copiedScope = hashValue(['b'.repeat(32), report.scanId]);
    f.db
      .prepare('UPDATE llm_summary SET scope=?,content=?,content_hash=?')
      .run(copiedScope, original.content, original.content_hash);
    assert.throws(() => f.store.readSummary('b'.repeat(32), report, policy), unavailable);
  } finally {
    f.close();
  }
});

test('bounded summary capacity refuses without eviction; failed replacement transaction preserves exact previous row', () => {
  const f = fixture();
  try {
    for (let n = 0; n < SUMMARY_STORAGE.entries; n++) {
      const current = { ...report, scanId: randomUUID() };
      f.store.writeSummary(n.toString(16).padStart(32, '0'), current, policy, {
        ...value,
        scanId: current.scanId,
      });
    }
    const rows = f.db.prepare('SELECT * FROM llm_summary ORDER BY scope').all();
    assert.throws(() => f.store.assertSummaryWritable(owner, report.scanId), capacity);
    assert.throws(() => f.store.writeSummary(owner, report, policy, value), capacity);
    assert.deepEqual(f.db.prepare('SELECT * FROM llm_summary ORDER BY scope').all(), rows);
    f.db.exec('DELETE FROM llm_summary');
    f.store.writeSummary(owner, report, policy, value);
    const before = f.db.prepare('SELECT * FROM llm_summary').all();
    f.db.exec(
      "CREATE TRIGGER refuse_summary BEFORE UPDATE ON llm_summary BEGIN SELECT RAISE(ABORT,'synthetic storage failure'); END",
    );
    assert.throws(() => f.store.writeSummary(owner, report, policy, value), unavailable);
    assert.deepEqual(f.db.prepare('SELECT * FROM llm_summary').all(), before);
    assert.deepEqual(f.store.readSummary(owner, report, policy), value);
    f.db.exec('DROP TRIGGER refuse_summary');
    const blocked = new Database(f.path, { timeout: 0 });
    try {
      blocked.exec('BEGIN IMMEDIATE');
      assert.throws(() => f.store.readSummary(owner, report, policy), unavailable);
      assert.throws(() => f.store.writeSummary(owner, report, policy, value), unavailable);
    } finally {
      blocked.exec('ROLLBACK');
      blocked.close();
    }
    assert.deepEqual(f.db.prepare('SELECT * FROM llm_summary').all(), before);
  } finally {
    f.close();
  }
});

test('A4 summary owner8 full slots and557056-byte admission, old over-share readable, rollback probe is NOT a held reservation', () => {
  const f = fixture();
  try {
    assert.equal(HISTORY_OWNER_CAPACITY.summaries, 8);
    assert.equal(HISTORY_OWNER_CAPACITY.summaryBytes, 557056);
    assert.equal(SUMMARY_STORAGE.entryBytes, 69632);
    assert.equal(
      HISTORY_OWNER_CAPACITY.summaryBytes,
      HISTORY_OWNER_CAPACITY.summaries * SUMMARY_STORAGE.entryBytes,
    );
    for (let n = 0; n < 7; n++) {
      const current = { ...report, scanId: randomUUID() };
      f.store.writeSummary(owner, current, policy, { ...value, scanId: current.scanId });
    }
    const competitor = new HistoryStore(f.path);
    try {
      // Both connections can pass the probe for different scopes with only one slot
      // left. The second actual commit refuses: cap integrity, NOT completion capacity.
      const competing = { ...report, scanId: randomUUID() };
      const before = summaryStorageRows(f.db);
      f.store.assertSummaryWritable(owner, report.scanId);
      competitor.assertSummaryWritable(owner, competing.scanId);
      assert.deepEqual(summaryStorageRows(f.db), before);
      competitor.writeSummary(owner, competing, policy, { ...value, scanId: competing.scanId });
      let simulatedProvider = 0;
      assert.throws(() => {
        f.store.assertSummaryWritable(owner, report.scanId);
        simulatedProvider++;
      }, capacity);
      assert.equal(simulatedProvider, 0);
      assert.throws(
        () => f.store.writeSummary(owner, report, policy, value),
        capacity,
        'an earlier successful probe does not reserve the last slot',
      );
    } finally {
      competitor.close();
    }
    const capped = summaryStorageRows(f.db);
    f.store.writeSummary('b'.repeat(32), report, policy, value);
    assert.deepEqual(oldRows(f.db), capped.slice(0, 3), 'summary admission does not alter chat');
    // Seed a valid legacy row beyond the new count share; reads/reopen retain it.
    const content = JSON.stringify({
      version: SUMMARY_STORAGE.version,
      policyVersion: policy.version,
      value,
    });
    const scope = hashValue([owner, report.scanId]);
    f.db
      .prepare('INSERT INTO llm_summary VALUES(?,?,?)')
      .run(scope, content, summaryRecordHash(scope, content));
    assert.deepEqual(f.store.readSummary(owner, report, policy), value);
    const reopened = new HistoryStore(f.path);
    try {
      assert.deepEqual(reopened.readSummary(owner, report, policy), value);
    } finally {
      reopened.close();
    }
    f.db.exec('DELETE FROM llm_summary');
    // Valid trailing JSON whitespace models retained serialized bytes, not provider
    // output. At eight full entries owner count and byte boundaries coincide.
    f.store.writeSummary('b'.repeat(32), report, policy, value);
    const foreignRows = summaryStorageRows(f.db);
    const paddedScans: string[] = [];
    for (let n = 0; n < 9; n++) {
      const current = { ...report, scanId: randomUUID() };
      const stored = JSON.stringify({
        version: SUMMARY_STORAGE.version,
        policyVersion: policy.version,
        value: { ...value, scanId: current.scanId },
      });
      const bytes = stored + ' '.repeat(SUMMARY_STORAGE.entryBytes - Buffer.byteLength(stored));
      const key = hashValue([owner, current.scanId]);
      f.db.prepare('INSERT INTO llm_summary VALUES(?,?,?)').run(key, bytes, summaryRecordHash(key, bytes));
      paddedScans.push(current.scanId);
      const occupancy = f.db
        .prepare(
          'SELECT count(*) entries,sum(length(CAST(content AS BLOB))) bytes FROM llm_summary WHERE scope<>?',
        )
        .get(hashValue(['b'.repeat(32), report.scanId]));
      assert.deepEqual(occupancy, { entries: n + 1, bytes: (n + 1) * 69632 });

      if (n === 2 || n === 6) {
        const before = summaryStorageRows(f.db);
        assert.ok((n + 2) * Buffer.byteLength(bytes) <= 557056);
        assert.doesNotThrow(
          () => f.store.assertSummaryWritable(owner, report.scanId),
          'fourth and eighth full probes fit',
        );
        assert.deepEqual(summaryStorageRows(f.db), before, 'successful rollback probe preserves all rows');
      }

      if (n === 7) {
        const before = summaryStorageRows(f.db);
        assert.equal(8 * Buffer.byteLength(bytes), 557056);
        assert.throws(() => f.store.assertSummaryWritable(owner, report.scanId), capacity);
        assert.throws(() => f.store.writeSummary(owner, report, policy, value), capacity);
        assert.deepEqual(summaryStorageRows(f.db), before, 'ninth admission refuses without eviction');
      }

      // The ninth direct insert is a valid legacy over-share readability control.
      assert.deepEqual(f.store.readSummary(owner, current, policy), { ...value, scanId: current.scanId });
    }
    const overBytes = summaryStorageRows(f.db);
    assert.throws(() => f.store.writeSummary(owner, report, policy, value), capacity);
    assert.deepEqual(summaryStorageRows(f.db), overBytes, 'legacy over-share bytes are not deleted');
    const legacy = new HistoryStore(f.path);
    try {
      for (const scanId of paddedScans) {
        assert.deepEqual(legacy.readSummary(owner, { ...report, scanId }, policy), { ...value, scanId });
      }
      assert.deepEqual(legacy.readSummary('b'.repeat(32), report, policy), value);
      assert.deepEqual(oldRows(f.db), foreignRows.slice(0, 3));
      assert.deepEqual(
        summaryStorageRows(f.db),
        overBytes,
        'reopen/read cannot reclaim over-share rows or foreign data',
      );
    } finally {
      legacy.close();
    }
  } finally {
    f.close();
  }
});

test('aggregate byte capacity rejects preflight and insertion below the entry-count cap without deleting old rows', () => {
  const f = fixture();
  try {
    f.store.writeSummary(owner, report, policy, value);
    const original = f.db.prepare('SELECT content FROM llm_summary').get() as { content: string };
    f.db.exec('DELETE FROM llm_summary');
    const content =
      original.content + ' '.repeat(SUMMARY_STORAGE.entryBytes - Buffer.byteLength(original.content));
    const count = Math.floor(SUMMARY_STORAGE.bytes / SUMMARY_STORAGE.entryBytes);
    for (let n = 0; n < count; n++) {
      const scope = hashValue([owner, randomUUID()]);
      f.db
        .prepare('INSERT INTO llm_summary VALUES(?,?,?)')
        .run(scope, content, summaryRecordHash(scope, content));
    }
    assert.ok(count < SUMMARY_STORAGE.entries);
    const before = f.db.prepare('SELECT * FROM llm_summary ORDER BY scope').all();
    assert.throws(() => f.store.assertSummaryWritable(owner, report.scanId), capacity);
    // A small result still fits: admission uses worst-case size, commit uses actual bytes.
    f.store.writeSummary(owner, report, policy, value);
    const scope = hashValue([owner, report.scanId]);
    const own = f.db.prepare('SELECT content FROM llm_summary WHERE scope=?').get(scope) as {
      content: string;
    };
    const padding =
      SUMMARY_STORAGE.bytes - count * SUMMARY_STORAGE.entryBytes - Buffer.byteLength(own.content);
    const nearLimit = own.content + ' '.repeat(padding);
    f.db
      .prepare('UPDATE llm_summary SET content=?,content_hash=? WHERE scope=?')
      .run(nearLimit, summaryRecordHash(scope, nearLimit), scope);
    const another = { ...report, scanId: randomUUID() };
    assert.throws(
      () => f.store.writeSummary(owner, another, policy, { ...value, scanId: another.scanId }),
      capacity,
    );
    assert.deepEqual(
      f.db.prepare('SELECT * FROM llm_summary WHERE scope<>? ORDER BY scope').all(scope),
      before,
    );
    assert.deepEqual(f.store.readSummary(owner, report, policy), value);
  } finally {
    f.close();
  }
});

test('summaryRuntime never initializes, migrates or recovers expired pending chat; storage faults are not misses', () => {
  const f = fixture(),
    env = {
      LLM_HISTORY_ENABLED: 'true',
      LLM_HISTORY_REVISION: HISTORY.version,
      LLM_HISTORY_AUTHORITY: HISTORY_AUTHORITY,
    };
  const previous = Object.keys(env).map((key) => process.env[key]);
  Object.assign(process.env, env);
  const runtime = new HistoryRuntime(f.path),
    missingPath = join(f.path + '-missing', 'llm-history.sqlite');
  try {
    const empty = oldRows(f.db);
    runtime.summaryStore();
    assert.deepEqual(oldRows(f.db), empty);
    assert.equal(runtime.summaryStore().readSummary(owner, report, policy), undefined);
    assert.deepEqual(oldRows(f.db), empty, 'passive miss must not create a chat head');
    pendingHead(f.store);
    const before = oldRows(f.db);
    runtime.summaryStore();
    assert.deepEqual(oldRows(f.db), before);
    runtime.close();
    f.db.exec('DROP TABLE llm_summary; PRAGMA user_version=3');
    assert.throws(() => runtime.summaryStore(), unavailable);
    assert.equal(f.db.pragma('user_version', { simple: true }), 3);
    assert.deepEqual(oldRows(f.db), before);
    assert.throws(() => new HistoryRuntime(missingPath).summaryStore(), unavailable);
    assert.equal(existsSync(missingPath), false);
    runtime.close();
    chmodSync(f.path, 0o644);
    assert.throws(() => runtime.summaryStore(), unavailable);
    chmodSync(f.path, 0o600);
  } finally {
    runtime.close();
    f.close();
    Object.keys(env).forEach((key, index) => {
      if (previous[index] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previous[index];
      }
    });
  }
});

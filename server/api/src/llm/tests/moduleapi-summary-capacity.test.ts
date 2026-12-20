import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { HttpException } from '@nestjs/common';
import { HistoryStore } from '../history-store.js';
import { HISTORY, hashValue, reportBinding, type Turn } from '../history-contract.js';
import { HISTORY_OWNER_CAPACITY } from '../history-capacity.js';
import { SUMMARY_STORAGE, summaryRecordHash } from '../summary-record.js';
import { summaryReservationContent } from '../summary-reservation.js';
import { validateReply } from '../response.js';
import type { ModuleApiSummaryPolicy } from '../provider-runtime-contract.js';
import { QuotaLedger } from '../quota-ledger.js';
import {
  createModuleApiAccountingPolicy,
  createModuleApiQuotaContext,
  MODULEAPI_BILLING,
  MODULEAPI_COST_BASIS,
} from '../moduleapi-accounting.js';
import { prepareModuleApiSummary } from '../moduleapi-prepared-request.js';
import {
  moduleApiBackendConfiguration,
  moduleApiBackendQuota,
  moduleApiBackendReport,
} from './moduleapi-backend.fixture.js';
import { openAiReply } from './openai-core.fixture.js';

const owner = 'a'.repeat(32),
  foreign = 'b'.repeat(32);
const provider = moduleApiBackendConfiguration().policy;
const policy: ModuleApiSummaryPolicy = {
  provider: 'ModuleAPI',
  version: provider.version,
  policy: provider,
  findings: provider.findings,
  requestBytes: provider.requestBytes,
  responseBytes: provider.responseBytes,
};
const value = validateReply(openAiReply(), moduleApiBackendReport, true);
const error = (code: string) => (cause: unknown) =>
  cause instanceof HttpException && (cause.getResponse() as { errorCode?: string }).errorCode === code;
const capacity = error('LLM_HISTORY_CAPACITY'),
  conflict = error('LLM_HISTORY_CONFLICT');
function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'moduleapi-summary-capacity-')),
    path = join(directory, 'llm-history.sqlite');
  const store = new HistoryStore(path, true),
    competitor = new HistoryStore(path),
    db = new Database(path);
  const rows = () => db.prepare('SELECT rowid,* FROM llm_summary ORDER BY rowid').all();
  const history = () =>
    ['history_meta', 'history_head', 'history_completion_space'].map((table) =>
      db.prepare(`SELECT rowid,* FROM ${table} ORDER BY rowid`).all(),
    );
  const insert = (subject: string, scanId: string, content: string) => {
    const scope = hashValue([subject, scanId]);
    db.prepare('INSERT INTO llm_summary VALUES(?,?,?)').run(
      scope,
      content,
      summaryRecordHash(scope, content),
    );
  };
  const ordinary = (subject = owner, size?: number) => {
    const scanId = randomUUID(),
      report = { ...moduleApiBackendReport, scanId },
      result = { ...value, scanId };
    let content = JSON.stringify({
      version: SUMMARY_STORAGE.version,
      policyVersion: policy.version,
      value: result,
    });

    if (size !== undefined) {
      assert.ok(Buffer.byteLength(content) <= size);
      content += ' '.repeat(size - Buffer.byteLength(content));
    }

    insert(subject, scanId, content);

    return { scanId, report, result };
  };
  const expired = (subject = owner) => {
    const scanId = randomUUID(),
      token = randomUUID();
    insert(subject, scanId, summaryReservationContent(token, scanId, Date.now() - 1000, null));

    return { scanId, token };
  };

  return {
    directory,
    path,
    store,
    competitor,
    db,
    rows,
    history,
    ordinary,
    expired,
    close() {
      db.close();
      competitor.close();
      store.close();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

// Synthetic store rows only. No auth/account lookup, live DB, provider or network.
test('owner five-row 238543-byte regression admits sixth reservation without reclaiming other expired scopes or UNKNOWN quota', () => {
  const f = fixture(),
    quotaPath = join(f.directory, 'llm-usage.sqlite');
  const ledger = new QuotaLedger(quotaPath, moduleApiBackendQuota, Date.now, true),
    quotaDb = new Database(quotaPath, { readonly: true });
  try {
    const first = f.ordinary(owner, 7218),
      second = f.ordinary(owner, 22429);
    const expired = Array.from({ length: 3 }, () => f.expired());
    const before = f.rows(),
      history = f.history();
    assert.equal(
      (f.db.prepare('SELECT sum(length(CAST(content AS BLOB))) n FROM llm_summary').get() as { n: number }).n,
      238543,
    );
    const request = prepareModuleApiSummary(moduleApiBackendReport, provider);
    const approval = createModuleApiAccountingPolicy(
      {
        enabled: true,
        revision: 'summary-capacity-synthetic',
        providerPolicyVersion: provider.version,
        quotaPolicyVersion: moduleApiBackendQuota.version,
        monetaryLimit: 'uncapped',
        billing: MODULEAPI_BILLING,
        costBasis: MODULEAPI_COST_BASIS,
      },
      provider,
      moduleApiBackendQuota,
    )!;
    assert.ok(approval);
    const context = createModuleApiQuotaContext(
      {
        subject: owner,
        scanId: moduleApiBackendReport.scanId,
        reportVersion: moduleApiBackendReport.reportVersion,
        policyVersion: provider.version,
        requestHash: request.hash,
      },
      request,
      provider,
      approval,
    );
    const attempt = ledger.reserveModuleApi(context);
    assert.equal(ledger.dispatchModuleApi(attempt, context), true);
    const unknownRows = quotaDb.prepare('SELECT * FROM quota_attempt').all(),
      lifetime = ledger.snapshot(owner, moduleApiBackendReport.scanId).lifetimeBudget;
    const scanId = randomUUID(),
      token = f.store.reserveSummary(owner, scanId, Date.now() + 60000);
    assert.equal(f.rows().length, 6);
    assert.deepEqual(f.rows().slice(0, 5), before);
    assert.equal(
      (f.db.prepare('SELECT sum(length(CAST(content AS BLOB))) n FROM llm_summary').get() as { n: number }).n,
      308175,
    );
    assert.deepEqual(f.competitor.readSummary(owner, first.report, policy), first.result);
    assert.deepEqual(f.competitor.readSummary(owner, second.report, policy), second.result);
    for (const held of expired) {
      assert.equal(
        f.competitor.readSummary(owner, { ...moduleApiBackendReport, scanId: held.scanId }, policy),
        undefined,
      );
    }
    f.competitor.guardSummaryReservation(owner, scanId, token, () => {});
    f.store.releaseSummary(owner, scanId, token);
    assert.deepEqual(f.rows(), before);
    assert.deepEqual(f.history(), history);
    assert.deepEqual(quotaDb.prepare('SELECT * FROM quota_attempt').all(), unknownRows);
    assert.deepEqual(ledger.snapshot(owner, moduleApiBackendReport.scanId).lifetimeBudget, lifetime);
    assert.equal(
      ledger.releaseModuleApi(attempt, context),
      false,
      'capacity release never refunds dispatched UNKNOWN usage',
    );
  } finally {
    quotaDb.close();
    ledger.close();
    f.close();
  }
});

test('eight maximum owner summary slots admit exactly; ninth refuses and existing rows stay byte-identical', () => {
  const f = fixture();
  try {
    const slots = Array.from({ length: 8 }, () => {
      const scanId = randomUUID();

      return { scanId, token: f.store.reserveSummary(owner, scanId, Date.now() + 60000) };
    });
    assert.equal(HISTORY_OWNER_CAPACITY.summaries, 8);
    assert.equal(HISTORY_OWNER_CAPACITY.summaryBytes, 557056);
    const before = f.rows();
    assert.equal(
      (f.db.prepare('SELECT sum(length(CAST(content AS BLOB))) n FROM llm_summary').get() as { n: number }).n,
      557056,
    );
    assert.throws(() => f.competitor.reserveSummary(owner, randomUUID(), Date.now() + 60000), capacity);
    assert.deepEqual(f.rows(), before);
    for (const slot of slots) {
      f.competitor.guardSummaryReservation(owner, slot.scanId, slot.token, () => {});
    }
  } finally {
    f.close();
  }
});

test('same-scope replacement at eight padded slots preserves guards and commits before optional compaction', () => {
  const f = fixture();
  try {
    const ordinary = f.ordinary(owner, SUMMARY_STORAGE.entryBytes);
    for (let i = 0; i < 7; i++) {
      f.expired();
    }
    const before = f.rows(),
      otherRows = before.slice(1),
      token = f.store.reserveSummary(owner, ordinary.scanId, Date.now() + 60000);
    assert.deepEqual(f.competitor.readSummary(owner, ordinary.report, policy), ordinary.result);
    assert.throws(() => f.competitor.reserveSummary(owner, ordinary.scanId, Date.now() + 60000), conflict);
    assert.throws(
      () =>
        f.competitor.guardSummaryReservation(owner, ordinary.scanId, randomUUID(), () =>
          assert.fail('wrong token'),
        ),
      conflict,
    );
    assert.throws(
      () =>
        f.competitor.guardSummaryReservation(foreign, ordinary.scanId, token, () =>
          assert.fail('foreign token'),
        ),
      conflict,
    );
    f.competitor.releaseSummary(owner, ordinary.scanId, randomUUID());
    f.db.exec(`CREATE TRIGGER capacity_keep_padded BEFORE UPDATE ON llm_summary
      WHEN json_extract(OLD.content,'$.version')='durable-summary-v1'
        AND length(CAST(NEW.content AS BLOB)) < length(CAST(OLD.content AS BLOB))
      BEGIN SELECT RAISE(ABORT,'synthetic compaction failure'); END`);
    f.store.writeSummary(owner, ordinary.report, policy, ordinary.result, token);
    assert.equal(
      (
        f.db
          .prepare('SELECT length(CAST(content AS BLOB)) n FROM llm_summary WHERE scope=?')
          .get(hashValue([owner, ordinary.scanId])) as { n: number }
      ).n,
      69632,
    );
    assert.deepEqual(f.competitor.readSummary(owner, ordinary.report, policy), ordinary.result);
    f.store.releaseSummary(owner, ordinary.scanId, token);
    assert.deepEqual(f.rows().slice(1), otherRows);
    f.db.exec('DROP TRIGGER capacity_keep_padded');
    const next = f.competitor.reserveSummary(owner, ordinary.scanId, Date.now() + 60000);
    assert.throws(
      () => f.store.guardSummaryReservation(owner, ordinary.scanId, token, () => assert.fail('old token')),
      conflict,
    );
    f.store.writeSummary(owner, ordinary.report, policy, ordinary.result, next);
    const compact = (
      f.db
        .prepare('SELECT length(CAST(content AS BLOB)) n FROM llm_summary WHERE scope=?')
        .get(hashValue([owner, ordinary.scanId])) as { n: number }
    ).n;
    assert.ok(compact < 69632);
    assert.deepEqual(f.rows().slice(1), otherRows);
    const reopened = new HistoryStore(f.path);
    try {
      assert.deepEqual(reopened.readSummary(owner, ordinary.report, policy), ordinary.result);
    } finally {
      reopened.close();
    }
  } finally {
    f.close();
  }
});

test('known foreign owner summary slots do not charge this owner; global byte limit still refuses 31st full slot', () => {
  const f = fixture();
  try {
    for (let i = 0; i < 8; i++) {
      f.expired(foreign);
    }
    const before = f.rows(),
      scanId = randomUUID(),
      token = f.store.reserveSummary(owner, scanId, Date.now() + 60000);
    assert.deepEqual(f.rows().slice(0, 8), before);
    f.store.releaseSummary(owner, scanId, token);
    for (let i = 8; i < 30; i++) {
      f.expired((i + 1).toString(16).padStart(32, '0'));
    }
    const full = f.rows();
    assert.equal(
      (f.db.prepare('SELECT sum(length(CAST(content AS BLOB))) n FROM llm_summary').get() as { n: number }).n,
      2088960,
    );
    assert.throws(() => f.store.reserveSummary(owner, randomUUID(), Date.now() + 60000), capacity);
    assert.deepEqual(f.rows(), full);
    assert.ok((f.db.pragma('page_count', { simple: true }) as number) * 4096 < 8388608);
  } finally {
    f.close();
  }
});

test('global 64-entry bound, 2MiB summary bound, 8MiB DB and other history shares remain unchanged', () => {
  const f = fixture();
  try {
    assert.equal(SUMMARY_STORAGE.entries, 64);
    assert.equal(SUMMARY_STORAGE.bytes, 2097152);
    assert.equal(SUMMARY_STORAGE.entryBytes, 69632);
    assert.equal(HISTORY.dbBytes, 8388608);
    const writer = Reflect.get(f.store, 'db') as Database.Database;
    assert.equal(writer.pragma('max_page_count', { simple: true }), 8388608 / 4096);
    assert.equal(HISTORY_OWNER_CAPACITY.heads, 16);
    assert.equal(HISTORY_OWNER_CAPACITY.historyBytes, 1048576);
    assert.equal(HISTORY_OWNER_CAPACITY.version, 'history-owner-capacity-v1');
    for (let i = 0; i < 64; i++) {
      f.ordinary((i + 1).toString(16).padStart(32, '0'));
    }
    const before = f.rows();
    assert.throws(() => f.store.reserveSummary(owner, randomUUID(), Date.now() + 60000), capacity);
    assert.deepEqual(f.rows(), before);
  } finally {
    f.close();
  }
});

test('actual history owner pending-byte share still admits two scopes and refuses third without touching summaries', () => {
  const f = fixture();
  try {
    f.ordinary();
    const summaries = f.rows();
    const begin = () => {
      const scanId = randomUUID(),
        report = { ...moduleApiBackendReport, scanId },
        head = f.store.readSnapshot(owner, scanId),
        id = randomUUID();
      const turn: Turn = {
        id,
        mutationId: randomUUID(),
        state: 'pending',
        question: 'Проверить вручную.',
        report: reportBinding(report),
        createdAt: Date.now(),
        inputHash: 'c'.repeat(64),
        consentPolicyVersion: policy.version,
        requestHash: 'e'.repeat(64),
      };

      return f.store.begin(owner, scanId, head.epoch, head.revision, turn, {
        id,
        sessionId: 'c'.repeat(32),
        generation: 1,
        accessIncarnation: 'd'.repeat(32),
        policyVersion: policy.version,
        deadline: Date.now() + 60000,
        requestHash: turn.requestHash,
      });
    };
    begin();
    begin();
    const history = f.history();
    assert.throws(begin, capacity);
    assert.deepEqual(f.history(), history);
    assert.deepEqual(f.rows(), summaries);
  } finally {
    f.close();
  }
});

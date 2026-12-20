import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import test from 'node:test';
import { IdempotencyConflict, ScanLedger, type PinnedTarget } from './ledger.js';

const target: PinnedTarget = {
  subject: 'alice',
  idempotencyKey: 'key',
  registry: 'registry.example.com',
  repository: 'app',
  digest: `sha256:${'a'.repeat(64)}`,
  platform: 'linux/amd64',
  fingerprint: 'b'.repeat(64),
  checks: '["vuln"]',
  scope: 'image',
};

function fixture(file: string, version: 1 | 2): void {
  const db = new Database(file);
  try {
    db.exec(`CREATE TABLE scans (
      id TEXT PRIMARY KEY, subject TEXT NOT NULL, idempotency_key TEXT NOT NULL,
      registry TEXT NOT NULL, repository TEXT NOT NULL, digest TEXT NOT NULL, platform TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('queued','running','failed','failed','cancelled')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(subject,idempotency_key)
    );
    CREATE TABLE outbox (scan_id TEXT PRIMARY KEY REFERENCES scans(id), delivered_at TEXT);`);

    if (version === 2) {
      db.exec(`ALTER TABLE scans ADD COLUMN fingerprint TEXT;
      ALTER TABLE scans ADD COLUMN checks TEXT NOT NULL DEFAULT '[]';
      ALTER TABLE scans ADD COLUMN scope TEXT NOT NULL DEFAULT 'image';
      ALTER TABLE scans ADD COLUMN terminal_at TEXT;
      ALTER TABLE outbox ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE outbox ADD COLUMN lease_until INTEGER;
      ALTER TABLE outbox ADD COLUMN next_run_at INTEGER NOT NULL DEFAULT 0;`);
    }

    db.prepare(
      `INSERT INTO scans(id,subject,idempotency_key,registry,repository,digest,platform,state)
      VALUES ('existing','alice','key',?,?,?,?, 'queued')`,
    ).run(target.registry, target.repository, target.digest, target.platform);
    db.prepare("INSERT INTO outbox(scan_id) VALUES ('existing')").run();
    db.pragma(`user_version = ${version}`);
  } finally {
    db.close();
  }
}

test('fresh v0 initializes once and enforces foreign keys on every ledger connection', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-fresh-'));
  try {
    const file = join(dir, 'ledger.sqlite');
    const ledger = new ScanLedger(file);
    const second = new ScanLedger(file);
    const created = ledger.enqueue(target);
    assert.equal(second.state(created.scanId, target.subject), 'queued');
    const db = new Database(file);
    try {
      assert.equal(db.pragma('user_version', { simple: true }), 15);
      assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
      assert.deepEqual(db.pragma('foreign_key_check'), []);
      // An external connection must opt in separately; the ledger opts in at construction.
      db.pragma('foreign_keys = ON');
      assert.throws(
        () => db.prepare("INSERT INTO outbox(scan_id) VALUES ('missing')").run(),
        /FOREIGN KEY constraint failed/,
      );
    } finally {
      db.close();
      second.close();
      ledger.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('v1 and v2 fixtures retain rows, defaults, uniqueness, FK and version after reopen', () => {
  for (const version of [1, 2] as const) {
    const dir = mkdtempSync(join(tmpdir(), 'ledger-version-'));
    try {
      const file = join(dir, 'ledger.sqlite');
      fixture(file, version);
      const ledger = new ScanLedger(file);
      assert.deepEqual(ledger.findByKey('alice', 'key'), {
        scanId: 'existing',
        digest: target.digest,
        platform: target.platform,
        fingerprint: null,
      });
      assert.deepEqual(ledger.enqueue({ ...target, fingerprint: undefined }), {
        scanId: 'existing',
        created: false,
      });
      ledger.close();
      const reopened = new ScanLedger(file);
      assert.deepEqual(reopened.pending(), [
        { scanId: 'existing', digest: target.digest, platform: target.platform },
      ]);
      reopened.close();
      const db = new Database(file);
      try {
        assert.equal(db.pragma('user_version', { simple: true }), 15);
        assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
        assert.deepEqual(db.pragma('foreign_key_check'), []);
        assert.equal((db.prepare('SELECT count(*) AS n FROM scans').get() as { n: number }).n, 1);
        assert.deepEqual(db.prepare('SELECT attempts, next_run_at, delivered_at FROM outbox').get(), {
          attempts: 0,
          next_run_at: 0,
          delivered_at: null,
        });
        assert.deepEqual(db.prepare('SELECT checks, scope, terminal_at FROM scans').get(), {
          checks: '[]',
          scope: 'image',
          terminal_at: null,
        });
        assert.throws(
          () =>
            db
              .prepare(
                `INSERT INTO scans (id,subject,idempotency_key,registry,repository,digest,platform,state)
          VALUES ('duplicate','alice','key',?,?,?,?, 'queued')`,
              )
              .run(target.registry, target.repository, target.digest, target.platform),
          /UNIQUE constraint failed/,
        );
      } finally {
        db.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('v3 result upgrades to bounded findings, event and audit tables without losing prior rows', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-v3-'));
  try {
    const file = join(dir, 'ledger.sqlite');
    fixture(file, 2);
    const old = new Database(file);
    old.exec(`CREATE TABLE scan_results (
      scan_id TEXT PRIMARY KEY REFERENCES scans(id), check_name TEXT NOT NULL,
      finding_count INTEGER NOT NULL, coverage TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ); INSERT INTO scan_results(scan_id,check_name,finding_count,coverage) VALUES ('existing','secret',2,'image');
    PRAGMA user_version = 3;`);
    old.close();
    const ledger = new ScanLedger(file);
    assert.deepEqual(ledger.result('existing', 'alice'), {
      findingCount: 2,
      check: 'secret',
      coverage: 'image',
      outcome: 'unsupported',
      errorCode: null,
      scannerVersion: null,
    });
    assert.equal(ledger.events('existing', 'alice', null)?.[0]?.state, 'queued');
    ledger.close();
    const db = new Database(file);
    assert.equal(db.pragma('user_version', { simple: true }), 15);
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('v15 ledger without requested-tag metadata keeps old rows tagless and accepts tags after reopen', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-tag-v15-'));
  try {
    const file = join(dir, 'ledger.sqlite');
    const ledger = new ScanLedger(file);
    const old = ledger.enqueue({ ...target, idempotencyKey: 'old-row' }).scanId;
    ledger.close();
    const raw = new Database(file);
    assert.equal(
      raw.prepare("SELECT name FROM sqlite_master WHERE name='scan_requested_tags'").get(),
      undefined,
    );
    assert.equal(raw.pragma('user_version', { simple: true }), 15);
    raw.close();
    const reopened = new ScanLedger(file);
    try {
      assert.deepEqual(
        reopened.list(target.subject).scans.find((row) => row.scanId === old),
        {
          scanId: old,
          state: 'queued',
          digest: target.digest,
          platform: target.platform,
          targetLabel: `${target.registry}/${target.repository}@${target.digest}`,
          createdAt: reopened.list(target.subject).scans[0].createdAt,
        },
      );
      const tagged = reopened.enqueue({
        ...target,
        idempotencyKey: 'new-tagged-row',
        imageTag: 'alpine',
      }).scanId;
      assert.equal(
        reopened.list(target.subject).scans.find((row) => row.scanId === tagged)?.imageTag,
        'alpine',
      );
      assert.equal(
        reopened.listScanHistory(target.subject).scans.find((row) => row.scanId === old)?.imageTag,
        undefined,
      );
      assert.equal(
        reopened.listScanHistory(target.subject).scans.find((row) => row.scanId === tagged)?.imageTag,
        'alpine',
      );
    } finally {
      reopened.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('failed upgrade rolls back DDL and version; future and ambiguous v0 fail closed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-failure-'));
  try {
    const file = join(dir, 'ledger.sqlite');
    fixture(file, 1);
    const db = new Database(file);
    db.exec('ALTER TABLE scans ADD COLUMN fingerprint TEXT'); // simulate interrupted/manual partial upgrade
    db.close();
    assert.throws(() => new ScanLedger(file), /duplicate column name/);
    const after = new Database(file);
    assert.equal(after.pragma('user_version', { simple: true }), 1);
    assert.equal((after.prepare('SELECT count(*) AS n FROM scans').get() as { n: number }).n, 1);
    assert.equal(
      (
        after.prepare("SELECT count(*) AS n FROM pragma_table_info('scans') WHERE name = 'checks'").get() as {
          n: number;
        }
      ).n,
      0,
    );
    after.pragma('user_version = 16');
    after.close();
    assert.throws(() => new ScanLedger(file), /Unsupported ledger version/);
    const unversioned = join(dir, 'ambiguous.sqlite');
    const legacy = new Database(unversioned);
    legacy.exec('CREATE TABLE scans(id TEXT)');
    legacy.close();
    assert.throws(() => new ScanLedger(unversioned), /Unversioned ledger/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('old v15 schema stays byte-identical across two opens/reads until first tag write, then another open connection sees it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-tag-lazy-'));
  try {
    const file = join(dir, 'ledger.sqlite');
    const schema = (): unknown[] => {
      const db = new Database(file);
      try {
        return db.prepare('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name').all();
      } finally {
        db.close();
      }
    };
    const initial = new ScanLedger(file);
    const old = initial.enqueue({ ...target, idempotencyKey: 'old-row' }).scanId;
    initial.close();
    const before = schema();
    assert.equal(
      before.some((row) => (row as { name: string }).name === 'scan_requested_tags'),
      false,
    );

    const first = new ScanLedger(file),
      second = new ScanLedger(file);
    try {
      assert.deepEqual(schema(), before);
      const readFirst = first.list(target.subject).scans;
      const readSecond = second.list(target.subject).scans;
      const historyFirst = first.listScanHistory(target.subject).scans;
      const historySecond = second.listScanHistory(target.subject).scans;
      assert.deepEqual(
        readFirst.map((row) => row.scanId),
        [old],
      );
      assert.deepEqual(
        readSecond.map((row) => row.scanId),
        [old],
      );
      assert.deepEqual(
        historyFirst.map((row) => row.scanId),
        [old],
      );
      assert.deepEqual(
        historySecond.map((row) => row.scanId),
        [old],
      );
      assert.equal(Object.hasOwn(readFirst[0], 'imageTag'), false);
      assert.equal(Object.hasOwn(historySecond[0], 'imageTag'), false);
      assert.deepEqual(schema(), before);

      const tagged = first.enqueue({ ...target, idempotencyKey: 'tagged-row', imageTag: 'alpine' }).scanId;
      const after = schema();
      const beforeKeys = new Set(
        before.map((row) => `${(row as { type: string }).type}:${(row as { name: string }).name}`),
      );
      const added = after.filter(
        (row) => !beforeKeys.has(`${(row as { type: string }).type}:${(row as { name: string }).name}`),
      );
      assert.deepEqual(
        added.map((row) => `${(row as { type: string }).type}:${(row as { name: string }).name}`).sort(),
        ['index:sqlite_autoindex_scan_requested_tags_1', 'table:scan_requested_tags'],
      );
      assert.deepEqual(
        after.filter((row) =>
          beforeKeys.has(`${(row as { type: string }).type}:${(row as { name: string }).name}`),
        ),
        before,
      );
      const secondRows = second.list(target.subject).scans;
      assert.equal(secondRows.find((row) => row.scanId === tagged)?.imageTag, 'alpine');
      assert.equal(Object.hasOwn(secondRows.find((row) => row.scanId === old)!, 'imageTag'), false);
      const secondHistory = second.listScanHistory(target.subject).scans;
      assert.equal(secondHistory.find((row) => row.scanId === tagged)?.imageTag, 'alpine');
      assert.equal(Object.hasOwn(secondHistory.find((row) => row.scanId === old)!, 'imageTag'), false);
      assert.deepEqual(
        second.listScanHistory(target.subject, { q: 'alpine' }).scans.map((row) => row.scanId),
        [tagged],
      );
      const raw = new Database(file);
      try {
        assert.equal(raw.pragma('user_version', { simple: true }), 15);
        assert.deepEqual(raw.pragma('foreign_key_check'), []);
      } finally {
        raw.close();
      }
    } finally {
      first.close();
      second.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('online SQLite backup includes committed WAL rows and restores a functional ledger', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-backup-'));
  try {
    const file = join(dir, 'ledger.sqlite');
    const backup = join(dir, 'backup.sqlite');
    const ledger = new ScanLedger(file);
    const created = ledger.enqueue({ ...target, imageTag: '1.36' });
    const reader = new Database(file);
    try {
      await reader.backup(backup);
    } finally {
      reader.close();
      ledger.close();
    }
    const restored = new ScanLedger(backup);
    assert.deepEqual(restored.findByKey('alice', 'key'), {
      scanId: created.scanId,
      digest: target.digest,
      platform: target.platform,
      fingerprint: target.fingerprint,
    });
    assert.equal(restored.pending().length, 1);
    assert.equal(restored.snapshot(created.scanId, 'alice')?.state, 'queued');
    assert.equal(restored.listScanHistory('alice').scans[0]?.imageTag, '1.36');
    restored.close();
    const copy = new Database(backup);
    try {
      assert.equal(copy.pragma('user_version', { simple: true }), 15);
      assert.equal(copy.pragma('integrity_check', { simple: true }), 'ok');
      assert.deepEqual(copy.prepare('SELECT tag FROM scan_requested_tags').all(), [{ tag: '1.36' }]);
    } finally {
      copy.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('prune removes requested image tags with the terminal scan without changing v15 snapshot reads', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-tag-prune-'));
  try {
    const file = join(dir, 'ledger.sqlite');
    const ledger = new ScanLedger(file);
    const created = ledger.enqueue({ ...target, imageTag: 'alpine' });
    assert.equal(ledger.snapshot(created.scanId, 'alice')?.state, 'queued');
    assert.equal(ledger.cancel(created.scanId, 'alice'), 'cancelled');
    const raw = new Database(file);
    try {
      raw.prepare("UPDATE scans SET terminal_at=datetime('now','-40 days') WHERE id=?").run(created.scanId);
      assert.equal(ledger.prune(), 1);
      assert.deepEqual(raw.prepare('SELECT count(*) AS n FROM scan_requested_tags').get(), { n: 0 });
      assert.equal(raw.pragma('user_version', { simple: true }), 15);
      assert.deepEqual(raw.pragma('foreign_key_check'), []);
    } finally {
      raw.close();
      ledger.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('outbox insertion failure rolls back the scan and permits a later retry', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-rollback-'));
  try {
    const file = join(dir, 'ledger.sqlite');
    const ledger = new ScanLedger(file);
    const db = new Database(file);
    try {
      db.exec(
        `CREATE TRIGGER reject_outbox BEFORE INSERT ON outbox BEGIN SELECT RAISE(ABORT, 'outbox unavailable'); END`,
      );
      assert.throws(() => ledger.enqueue(target), /outbox unavailable/);
      assert.equal(ledger.findByKey('alice', 'key'), undefined);
      assert.deepEqual(ledger.pending(), []);
      db.exec('DROP TRIGGER reject_outbox');
      assert.equal(ledger.enqueue(target).created, true);
      assert.equal(ledger.pending().length, 1);
    } finally {
      db.close();
      ledger.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('two connections serialize keys and claims; expired owner cannot retry or ack', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-connections-'));
  try {
    const file = join(dir, 'ledger.sqlite');
    let now = 1000;
    const a = new ScanLedger(file, () => now);
    const b = new ScanLedger(file, () => now);
    try {
      const created = a.enqueue(target);
      assert.deepEqual(b.enqueue(target), { scanId: created.scanId, created: false });
      assert.deepEqual(b.enqueue({ ...target, digest: `sha256:${'c'.repeat(64)}` }), {
        scanId: created.scanId,
        created: false,
      });
      assert.throws(() => b.enqueue({ ...target, fingerprint: 'c'.repeat(64) }), IdempotencyConflict);
      assert.equal(b.pending().length, 1);
      const first = a.claim(1000, 100);
      assert.equal(first?.attempts, 1);
      assert.equal(b.claim(1099), undefined);
      now = 1100;
      const second = b.claim(now, 100);
      assert.equal(second?.scanId, created.scanId);
      assert.equal(second?.attempts, 2);
      assert.equal(a.retry(created.scanId, 1, 3000, first?.leaseToken), false);
      assert.equal(a.finish(created.scanId, 1, 'failed', undefined, first?.leaseToken), false);
      assert.equal(b.retry(created.scanId, 2, 2000, second?.leaseToken), true);
      assert.equal(a.claim(1999), undefined);
      now = 2000;
      const third = a.claim(now);
      assert.equal(third?.attempts, 3);
      assert.equal(b.finish(created.scanId, 2, 'failed', undefined, second?.leaseToken), false);
      assert.equal(a.finish(created.scanId, 3, 'failed', undefined, third?.leaseToken), true);
      assert.equal(b.finish(created.scanId, 3, 'failed', undefined, third?.leaseToken), false);
      assert.equal(b.state(created.scanId, 'alice'), 'failed');
    } finally {
      a.close();
      b.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Offline coordinator/SQLite qualification, not a forged positive incident checker.
// All writes are to disposable temp databases. No Docker, provider or live evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as crypto from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import {
  currentLlmFingerprint,
  verifyPublicLlmSummaryMigration,
  executeCurrentPublicLlmMaintenance,
  PUBLIC_LLM_SUMMARY_MIGRATE_PROGRAM,
} from './public-llm-stand.mjs';
import { SUMMARY_BUILD_HOLD } from './public-llm-existing-build-continuation.mjs';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DB = createRequire(new URL('../server/api/package.json', import.meta.url))('better-sqlite3');
const relatives = {
  auth: 'core/auth.sqlite',
  ledger: 'core/ledger.sqlite',
  history: 'llm/auth.sqlite',
  quota: 'llm/ledger.sqlite',
};
function edit(path, sql) {
  const db = new DB(path);
  try {
    db.exec(sql);
  } finally {
    db.close();
  }
}

function fixture(t, emptyHistory = false) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'summary-exact-sqlite-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const live = join(root, 'live'),
    audit = join(root, SUMMARY_BUILD_HOLD.audit, 'summary-current');
  fs.mkdirSync(live, { mode: 0o700 });
  fs.mkdirSync(audit, { recursive: true, mode: 0o700 });
  const stores = {
    auth: join(live, 'auth.sqlite'),
    ledger: join(live, 'ledger.sqlite'),
    history: join(live, 'llm-history.sqlite'),
    quota: join(live, 'llm-usage.sqlite'),
  };
  const head = {
    epoch: '00000000-0000-4000-8000-000000000001',
    revision: 7,
    turns: [],
    decisions: [],
    pending: null,
  };
  for (const [kind, path] of Object.entries(stores)) {
    if (kind === 'auth') {
      edit(path, "CREATE TABLE users(id TEXT);INSERT INTO users VALUES('retained owner')");
    }

    if (kind === 'ledger') {
      edit(path, 'PRAGMA user_version=15;CREATE TABLE scans(id TEXT)');
    }

    if (kind === 'quota') {
      edit(
        path,
        'PRAGMA application_id=1145655601;PRAGMA user_version=1;CREATE TABLE quota_attempt(id TEXT);CREATE TABLE quota_meta(id INTEGER,clock INTEGER);INSERT INTO quota_meta VALUES(1,17)',
      );
    }

    if (kind === 'history') {
      edit(
        path,
        `PRAGMA application_id=1145655602;PRAGMA user_version=3;
        CREATE TABLE history_meta(id INTEGER PRIMARY KEY CHECK(id=1),incarnation TEXT NOT NULL) STRICT;
        INSERT INTO history_meta VALUES(1,'00000000-0000-4000-8000-000000000002');
        CREATE TABLE history_head(scope TEXT PRIMARY KEY,epoch TEXT NOT NULL,revision INTEGER NOT NULL,
          content TEXT NOT NULL CHECK(length(CAST(content AS BLOB))<=524288),content_hash TEXT NOT NULL) STRICT;
        CREATE TABLE history_completion_space(scope TEXT PRIMARY KEY REFERENCES history_head(scope),padding BLOB NOT NULL CHECK(length(padding)=102400)) STRICT;`,
      );

      if (!emptyHistory) {
        const db = new DB(path);
        try {
          db.prepare('INSERT INTO history_head VALUES(?,?,?,?,?)').run(
            'a'.repeat(64),
            head.epoch,
            head.revision,
            JSON.stringify(head),
            crypto.createHash('sha256').update(JSON.stringify(head)).digest('hex'),
          );
        } finally {
          db.close();
        }
      }
    }

    edit(
      path,
      "CREATE TABLE opaque(n INTEGER,b BLOB);INSERT INTO opaque(rowid,n,b) VALUES(17,9007199254740993,X'00ff80')",
    );
    fs.chmodSync(path, 0o600);
  }
  const receipt = (paths) => ({
    core: {
      auth: { logicalSha256: currentLlmFingerprint(DB, fs, crypto, paths.auth, 'auth') },
      ledger: { logicalSha256: currentLlmFingerprint(DB, fs, crypto, paths.ledger, 'ledger') },
    },
    llm: {
      history: currentLlmFingerprint(DB, fs, crypto, paths.history, 'history'),
      quota: currentLlmFingerprint(DB, fs, crypto, paths.quota, 'quota'),
    },
    empty: false,
    historyVersion: (() => {
      const db = new DB(paths.history);
      try {
        return db.pragma('user_version', { simple: true });
      } finally {
        db.close();
      }
    })(),
  });
  const snapshots = new Map(),
    events = [],
    baseline = receipt(stores);
  const ops = Object.fromEntries(
    ['preflight', 'intent', 'candidate', 'startRetained', 'up', 'ready', 'publish', 'complete'].map(
      (name) => [
        name,
        async (role) => {
          events.push([name, role]);
        },
      ],
    ),
  );
  ops.stop = ops.drain = async () => assert.fail('held recovery must not stop/drain retained services');
  ops.initialize = async (fresh) => {
    events.push(['check', fresh]);
    assert.equal(fresh, false);
  };
  ops.snapshot = async (phase) => {
    events.push(['snapshot', phase]);
    const dir = join(audit, phase),
      paths = {};
    for (const [kind, relative] of Object.entries(relatives)) {
      paths[kind] = join(dir, relative);
      fs.mkdirSync(dirname(paths[kind]), { recursive: true, mode: 0o700 });
      fs.copyFileSync(stores[kind], paths[kind]);
    }
    const snapshot = receipt(paths);
    snapshots.set(phase, { dir, receipt: snapshot });

    return snapshot;
  };
  ops.validateBaseline = async (value) => {
    events.push(['validateBaseline']);
    assert.deepEqual(value, baseline);
  };
  ops.migrateSummary = async () => {
    events.push(['migrateSummary']);
    assert(snapshots.has('fenced'));
    const backup = join(root, 'migration-helper');
    fs.mkdirSync(backup, { mode: 0o700 });
    const program = PUBLIC_LLM_SUMMARY_MIGRATE_PROGRAM.replaceAll('/auth/', live + '/')
      .replaceAll("'/auth'", JSON.stringify(live))
      .replaceAll('/backup', backup)
      .replace("process.on('SIGTERM',()=>process.exit(0));", '')
      .replace('setTimeout(()=>process.exit(73),300000);', '');
    const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', program], {
      cwd: join(ROOT, 'server/api'),
      encoding: 'utf8',
      timeout: 15000,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(fs.readFileSync(join(backup, 'ready.json'))), {
      ready: true,
      migration: 'history-summary-v3-to-v4',
    });
  };
  ops.verifyMigration = async (before, after) => {
    events.push(['verifyMigration']);
    assert.equal(
      verifyPublicLlmSummaryMigration({
        DB,
        before,
        after,
        beforeDirectory: snapshots.get('fenced').dir,
        afterDirectory: snapshots.get('post-migration').dir,
      }).oldStoresPreserved,
      true,
    );
  };

  return { root, stores, receipt, baseline, snapshots, events, ops };
}

for (const empty of [false, true]) {
  test(`SUMMARY-RECOVERY real SQLite fresh B0 -> migration -> B1 all-four preservation, ${empty ? 'empty' : 'existing'} history`, async (t) => {
    const x = fixture(t, empty);
    assert.equal(
      (
        await executeCurrentPublicLlmMaintenance(x.ops, {
          migrateSummary: true,
          originalBaseline: x.baseline,
        })
      ).historyMigrated,
      true,
    );
    assert.deepEqual(
      x.events.slice(0, 6).map((e) => e[0]),
      ['preflight', 'intent', 'snapshot', 'validateBaseline', 'candidate', 'migrateSummary'],
    );
    assert.deepEqual(x.snapshots.get('fenced').receipt, x.baseline);
    const b1 = x.snapshots.get('post-migration').receipt;
    assert.notEqual(b1.llm.history, x.baseline.llm.history);
    assert.deepEqual(b1.core, x.baseline.core);
    assert.equal(b1.llm.quota, x.baseline.llm.quota);
    for (const phase of ['before-api', 'after-api']) {
      assert.deepEqual(x.snapshots.get(phase).receipt, b1);
    }
    assert.deepEqual(x.receipt(x.stores), b1);
    assert(x.events.findIndex((e) => e[0] === 'verifyMigration') < x.events.findIndex((e) => e[0] === 'up'));
    assert.deepEqual(
      x.events.filter((e) => e[0] === 'up').map((e) => e[1]),
      ['llm-egress', 'worker', 'api', 'web'],
    );
  });
}
for (const kind of ['auth', 'ledger', 'history', 'quota']) {
  test(`SUMMARY-RECOVERY fresh ${kind} B0 mismatch blocks migration and every writer`, async (t) => {
    const x = fixture(t);
    edit(x.stores[kind], "UPDATE opaque SET b=X'00ff81'");
    await assert.rejects(
      executeCurrentPublicLlmMaintenance(x.ops, { migrateSummary: true, originalBaseline: x.baseline }),
    );
    assert.deepEqual(
      x.events.map((e) => e[0]),
      ['preflight', 'intent', 'snapshot'],
    );
    assert.equal(x.receipt(x.stores).historyVersion, 3);
  });
}
for (const phase of ['before-api', 'after-api']) {
  test(`SUMMARY-RECOVERY ${phase} full-v4 summary drift blocks publication/web`, async (t) => {
    const x = fixture(t),
      snapshot = x.ops.snapshot;
    x.ops.snapshot = async (at) => {
      if (at === phase) {
        edit(
          x.stores.history,
          `INSERT INTO llm_summary VALUES('${'b'.repeat(64)}','changed','${'c'.repeat(64)}')`,
        );
      }

      return snapshot(at);
    };
    await assert.rejects(
      executeCurrentPublicLlmMaintenance(x.ops, { migrateSummary: true, originalBaseline: x.baseline }),
    );
    assert(
      !x.events.some((e) => e[0] === 'publish' || e[0] === 'complete' || (e[0] === 'up' && e[1] === 'web')),
    );
    assert.equal(x.events.filter((e) => e[0] === 'migrateSummary').length, 1);

    if (phase === 'before-api') {
      assert(!x.events.some((e) => e[0] === 'up' && e[1] === 'api'));
    }
  });
}

import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as crypto from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import {
  currentHistorySchema,
  currentLlmFingerprint,
  llmFingerprint,
  currentBackupLlmSqlite,
  verifyPublicLlmSummaryMigration,
  executeCurrentPublicLlmMaintenance,
  currentPublicLlmHelperArguments,
  PUBLIC_LLM_SCHEMA_PREFLIGHT_PROGRAM,
  PUBLIC_LLM_SUMMARY_MIGRATE_PROGRAM,
  publicLlmHistoryHeader,
  publicLlmStand,
  PUBLIC_LLM_SUMMARY_MIGRATION_ACK as ACK,
} from './public-llm-stand.mjs';
import { PROJECT, publicImageStand } from './public-image-stand.mjs';
import { PUBLIC_CVE_SCHEMA5_BACKUP_PROGRAM } from './public-cve-schema5-preservation.mjs';
import { currentLlmBridgeFixture } from './public-cve-bridge-llm-fixtures.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const API = join(ROOT, 'server/api');
const DB = createRequire(new URL('../server/api/package.json', import.meta.url))('better-sqlite3');
function temporary(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'summary-migration-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  return dir;
}

function edit(path, sql) {
  const db = new DB(path);
  try {
    db.exec(sql);
  } finally {
    db.close();
  }
}

function seed(dir) {
  for (const group of ['core', 'llm']) {
    fs.mkdirSync(join(dir, group), { recursive: true, mode: 0o700 });
  }
  for (const [path, sql] of [
    ['core/auth.sqlite', "CREATE TABLE users(id TEXT); INSERT INTO users VALUES('retained');"],
    ['core/ledger.sqlite', 'PRAGMA user_version=15; CREATE TABLE scans(id TEXT);'],
    [
      'llm/ledger.sqlite',
      'PRAGMA application_id=1145655601; PRAGMA user_version=1; CREATE TABLE quota_attempt(id TEXT); CREATE TABLE quota_meta(id INTEGER,clock INTEGER); INSERT INTO quota_meta VALUES(1,0);',
    ],
    [
      'llm/auth.sqlite',
      `PRAGMA application_id=1145655602; PRAGMA user_version=3;
      CREATE TABLE history_meta(id INTEGER PRIMARY KEY CHECK(id=1),incarnation TEXT NOT NULL) STRICT;
      INSERT INTO history_meta VALUES(1,'00000000-0000-4000-8000-000000000001');
      CREATE TABLE history_head(scope TEXT PRIMARY KEY,epoch TEXT NOT NULL,revision INTEGER NOT NULL,
        content TEXT NOT NULL CHECK(length(CAST(content AS BLOB))<=524288),content_hash TEXT NOT NULL) STRICT;
      INSERT INTO history_head VALUES('retained','00000000-0000-4000-8000-000000000003',7,'${JSON.stringify({ epoch: '00000000-0000-4000-8000-000000000003', revision: 7, turns: [], decisions: [], pending: null })}','${crypto
        .createHash('sha256')
        .update(
          JSON.stringify({
            epoch: '00000000-0000-4000-8000-000000000003',
            revision: 7,
            turns: [],
            decisions: [],
            pending: null,
          }),
        )
        .digest('hex')}');
      CREATE TABLE history_completion_space(scope TEXT PRIMARY KEY REFERENCES history_head(scope),
        padding BLOB NOT NULL CHECK(length(padding)=102400)) STRICT;
      CREATE TABLE opaque(id TEXT,payload BLOB); INSERT INTO opaque(rowid,id,payload) VALUES(17,'old',X'00ff80');`,
    ],
  ]) {
    const file = join(dir, path);
    edit(file, sql);
    fs.chmodSync(file, 0o600);
  }
}

function snapshot(dir) {
  const fingerprint = (path, kind) => currentLlmFingerprint(DB, fs, crypto, join(dir, path), kind);
  const db = new DB(join(dir, 'llm/auth.sqlite'));
  let historyVersion;
  try {
    historyVersion = currentHistorySchema(db);
  } finally {
    db.close();
  }

  return {
    historyVersion,
    core: {
      auth: { logicalSha256: fingerprint('core/auth.sqlite', 'auth') },
      ledger: { logicalSha256: fingerprint('core/ledger.sqlite', 'ledger') },
    },
    llm: {
      history: fingerprint('llm/auth.sqlite', 'history'),
      quota: fingerprint('llm/ledger.sqlite', 'quota'),
    },
  };
}

function pair(t) {
  const root = temporary(t),
    beforeDirectory = join(root, 'before'),
    afterDirectory = join(root, 'after');
  seed(beforeDirectory);
  fs.cpSync(beforeDirectory, afterDirectory, { recursive: true });
  // Run the real store migration, not a duplicate DDL implementation in the test.
  const native = join(root, 'llm-history.sqlite');
  fs.copyFileSync(join(afterDirectory, 'llm/auth.sqlite'), native);
  const result = spawnSync(
    process.execPath,
    [
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      `import {HistoryStore} from './src/llm/history-store.ts'; const s=new HistoryStore(${JSON.stringify(native)}); try{s.migrateSummarySchema();}finally{s.close();}`,
    ],
    { cwd: API, encoding: 'utf8', timeout: 15000 },
  );
  assert.equal(result.status, 0, result.stderr);
  fs.copyFileSync(native, join(afterDirectory, 'llm/auth.sqlite'));

  return {
    DB,
    beforeDirectory,
    afterDirectory,
    before: snapshot(beforeDirectory),
    after: snapshot(afterDirectory),
  };
}

function runProgram(program, auth, backup) {
  const code = program
    .replaceAll('/auth', auth)
    .replaceAll('/backup', backup)
    .replace("process.on('SIGTERM',()=>process.exit(0));", '')
    .replace('setTimeout(()=>process.exit(73),300000);', '');

  return spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
    cwd: API,
    encoding: 'utf8',
    timeout: 15000,
  });
}

for (const version of [3, 4, 5]) {
  test(`SUMMARY actual preflight helper schema ${version} is readonly and bounded`, (t) => {
    const p = pair(t),
      auth = join(temporary(t), 'auth'),
      backup = join(temporary(t), 'backup');
    fs.mkdirSync(auth, { mode: 0o700 });
    fs.mkdirSync(backup, { mode: 0o700 });
    fs.copyFileSync(
      join(version === 3 ? p.beforeDirectory : p.afterDirectory, 'llm/auth.sqlite'),
      join(auth, 'llm-history.sqlite'),
    );
    fs.copyFileSync(join(p.afterDirectory, 'llm/ledger.sqlite'), join(auth, 'llm-usage.sqlite'));

    if (version === 5) {
      edit(join(auth, 'llm-history.sqlite'), 'PRAGMA user_version=5');
    }

    const bytes = fs.readFileSync(join(auth, 'llm-history.sqlite'));
    const result = runProgram(PUBLIC_LLM_SCHEMA_PREFLIGHT_PROGRAM, auth, backup);
    assert.equal(result.status, version === 5 ? 70 : 0, result.stderr);
    assert.deepEqual(fs.readFileSync(join(auth, 'llm-history.sqlite')), bytes);

    if (version !== 5) {
      assert.deepEqual(JSON.parse(fs.readFileSync(join(backup, 'ready.json'))), {
        ready: true,
        historyVersion: version,
      });
    }
  });
}
test('SUMMARY actual migration helper runs once and refuses replay on v4', (t) => {
  const p = pair(t),
    auth = join(temporary(t), 'auth'),
    backup = join(temporary(t), 'backup');
  fs.mkdirSync(auth, { mode: 0o700 });
  fs.mkdirSync(backup, { mode: 0o700 });
  fs.copyFileSync(join(p.beforeDirectory, 'llm/auth.sqlite'), join(auth, 'llm-history.sqlite'));
  fs.copyFileSync(join(p.beforeDirectory, 'llm/ledger.sqlite'), join(auth, 'llm-usage.sqlite'));
  const result = runProgram(PUBLIC_LLM_SUMMARY_MIGRATE_PROGRAM, auth, backup);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(join(backup, 'ready.json'))), {
    ready: true,
    migration: 'history-summary-v3-to-v4',
  });
  const bytes = fs.readFileSync(join(auth, 'llm-history.sqlite'));
  assert.equal(runProgram(PUBLIC_LLM_SUMMARY_MIGRATE_PROGRAM, auth, backup).status, 70);
  assert.deepEqual(fs.readFileSync(join(auth, 'llm-history.sqlite')), bytes);
});

test('SUMMARY actual SQLite migration proves exact B0 -> B1 and keeps historical fingerprint v3-only', (t) => {
  const p = pair(t);
  assert.deepEqual(verifyPublicLlmSummaryMigration(p), {
    version: 1,
    migration: 'history-summary-v3-to-v4',
    from: 3,
    to: 4,
    oldStoresPreserved: true,
    newTableEmpty: true,
  });
  assert.notEqual(p.before.llm.history, p.after.llm.history);
  assert.doesNotThrow(() =>
    llmFingerprint(DB, fs, crypto, join(p.beforeDirectory, 'llm/auth.sqlite'), 'history'),
  );
  assert.throws(() => llmFingerprint(DB, fs, crypto, join(p.afterDirectory, 'llm/auth.sqlite'), 'history'));
});
for (const [name, path, sql] of [
  ['old row', 'llm/auth.sqlite', 'UPDATE history_head SET revision=8'],
  ['rowid', 'llm/auth.sqlite', 'UPDATE opaque SET rowid=18'],
  ['blob', 'llm/auth.sqlite', "UPDATE opaque SET payload=X'00ff81'"],
  [
    'incarnation',
    'llm/auth.sqlite',
    "UPDATE history_meta SET incarnation='00000000-0000-4000-8000-000000000002'",
  ],
  ['other history table', 'llm/auth.sqlite', "INSERT INTO opaque VALUES('new',X'01')"],
  ['core auth', 'core/auth.sqlite', "INSERT INTO users VALUES('new')"],
  ['core ledger', 'core/ledger.sqlite', "INSERT INTO scans VALUES('new')"],
  ['quota', 'llm/ledger.sqlite', "INSERT INTO quota_attempt VALUES('new')"],
  [
    'nonempty new table',
    'llm/auth.sqlite',
    `INSERT INTO llm_summary VALUES('${'a'.repeat(64)}','{}','${'b'.repeat(64)}')`,
  ],
  ['old schema', 'llm/auth.sqlite', 'CREATE TABLE unexpected(id TEXT)'],
]) {
  test(`SUMMARY actual SQLite rejects ${name} even with recomputed snapshot receipt`, (t) => {
    const p = pair(t);
    edit(join(p.afterDirectory, path), sql);
    p.after = snapshot(p.afterDirectory);
    assert.throws(() => verifyPublicLlmSummaryMigration(p));
  });
}
test('SUMMARY v4 full fingerprint includes new table rows, rowid, content and hash', (t) => {
  const p = pair(t),
    path = join(p.afterDirectory, 'llm/auth.sqlite');
  const fingerprint = () => currentLlmFingerprint(DB, fs, crypto, path, 'history');
  const empty = fingerprint();
  edit(
    path,
    `INSERT INTO llm_summary(rowid,scope,content,content_hash) VALUES(17,'${'a'.repeat(64)}','retained','${'b'.repeat(64)}')`,
  );
  const populated = fingerprint();
  assert.notEqual(populated, empty);
  for (const [change, restore] of [
    ['UPDATE llm_summary SET rowid=18', 'UPDATE llm_summary SET rowid=17'],
    ["UPDATE llm_summary SET content='changed'", "UPDATE llm_summary SET content='retained'"],
    [
      `UPDATE llm_summary SET content_hash='${'c'.repeat(64)}'`,
      `UPDATE llm_summary SET content_hash='${'b'.repeat(64)}'`,
    ],
  ]) {
    edit(path, change);
    assert.notEqual(fingerprint(), populated);
    edit(path, restore);
    assert.equal(fingerprint(), populated);
  }
});

test('SUMMARY receipts are bound to actual SQLite files, not just mutually matching objects', (t) => {
  const p = pair(t);
  edit(join(p.afterDirectory, 'core/auth.sqlite'), "INSERT INTO users VALUES('drift')");
  assert.throws(() => verifyPublicLlmSummaryMigration(p));
});
for (const version of [2, 5]) {
  test(`SUMMARY unknown schema ${version} refuses fingerprint`, (t) => {
    const dir = temporary(t);
    seed(dir);
    edit(join(dir, 'llm/auth.sqlite'), `PRAGMA user_version=${version}`);
    assert.throws(() => snapshot(dir));
  });
}
test('SUMMARY current backup preserves real v4 typed rows and metadata', async (t) => {
  const p = pair(t),
    output = join(temporary(t), 'backup');
  fs.mkdirSync(output, { mode: 0o700 });
  const receipt = await currentBackupLlmSqlite(
    DB,
    fs,
    crypto,
    { auth: join(p.afterDirectory, 'llm/auth.sqlite'), ledger: join(p.afterDirectory, 'llm/ledger.sqlite') },
    output,
  );
  assert.equal(receipt.auth.logicalSha256, p.after.llm.history);
  assert.equal(receipt.ledger.logicalSha256, p.after.llm.quota);
  assert.equal(
    currentLlmFingerprint(DB, fs, crypto, join(output, 'auth.sqlite'), 'history'),
    p.after.llm.history,
  );
});
function maintenance(fault) {
  const events = [],
    b0 = { core: { auth: 'core' }, llm: { history: 'v3', quota: 'quota' }, historyVersion: 3 };
  const b1 = { ...b0, llm: { ...b0.llm, history: 'v4' }, historyVersion: 4 };
  const ops = Object.fromEntries(
    [
      'preflight',
      'intent',
      'stop',
      'drain',
      'candidate',
      'initialize',
      'startRetained',
      'up',
      'ready',
      'publish',
      'complete',
      'validateBaseline',
      'migrateSummary',
      'verifyMigration',
    ].map((key) => [
      key,
      async (...args) => {
        events.push([key, ...args]);

        if (key === fault) {
          throw Error('synthetic helper failure');
        }

        if (key === 'verifyMigration') {
          assert.equal(args[0], b0);
          assert.equal(args[1], b1);
        }
      },
    ]),
  );
  ops.snapshot = async (phase) => {
    events.push(['snapshot', phase]);

    return phase === 'fenced' ? b0 : phase === fault ? { ...b1, llm: { ...b1.llm, history: 'drift' } } : b1;
  };

  return { ops, events };
}

test('SUMMARY maintenance uses B1 before/after API, publishes only verified data, web last', async () => {
  const { ops, events } = maintenance();
  assert.equal(
    (await executeCurrentPublicLlmMaintenance(ops, { migrateSummary: true })).historyMigrated,
    true,
  );
  assert.deepEqual(
    events.map((e) => e.slice(0, 2)),
    [
      ['preflight'],
      ['intent'],
      ['stop', 'web'],
      ['stop', 'api'],
      ['drain'],
      ['stop', 'worker'],
      ['snapshot', 'fenced'],
      ['validateBaseline', events[7][1]],
      ['candidate'],
      ['migrateSummary'],
      ['snapshot', 'post-migration'],
      ['verifyMigration', events[11][1]],
      ['initialize', false],
      ['startRetained'],
      ['up', 'llm-egress'],
      ['up', 'worker'],
      ['ready', 'worker'],
      ['snapshot', 'before-api'],
      ['up', 'api'],
      ['ready', 'api'],
      ['snapshot', 'after-api'],
      ['publish'],
      ['up', 'web'],
      ['ready', 'web'],
      ['complete'],
    ],
  );
});
for (const fault of ['preflight', 'migrateSummary', 'verifyMigration', 'before-api', 'after-api']) {
  test(`SUMMARY ${fault} failure holds without auto retry or web reopening`, async () => {
    const { ops, events } = maintenance(fault);
    await assert.rejects(executeCurrentPublicLlmMaintenance(ops, { migrateSummary: true }));
    assert.equal(events.filter((e) => e[0] === 'migrateSummary').length, fault === 'preflight' ? 0 : 1);
    assert.ok(
      !events.some((e) => ['publish', 'complete'].includes(e[0]) || (e[0] === 'up' && e[1] === 'web')),
    );

    if (fault === 'before-api') {
      assert.ok(!events.some((e) => e[0] === 'up' && e[1] === 'api'));
    }

    if (fault === 'preflight') {
      assert.ok(!events.some((e) => e[0] === 'stop'));
    }
  });
}
test('SUMMARY helper programs have narrow read/write authority and explicit migration only', () => {
  const image = 'sha256:' + 'a'.repeat(64);
  for (const purpose of ['schema-preflight', 'migrate-summary', 'backup']) {
    const phase = purpose === 'backup' ? 'post-migration' : purpose;
    const args = currentPublicLlmHelperArguments(`${PROJECT}-llm-${'b'.repeat(32)}-${phase}`, image, purpose);
    const mount = args.find((a) => a.includes('dst=/auth,'));
    assert.equal(mount.includes(',readonly,'), purpose !== 'migrate-summary');
    assert.ok(args.includes('tsx'));
    assert.ok(args.includes('TMPDIR=/backup'));

    if (purpose === 'schema-preflight') {
      assert.equal(args.at(-1), PUBLIC_LLM_SCHEMA_PREFLIGHT_PROGRAM);
    }

    if (purpose === 'migrate-summary') {
      assert.equal(args.at(-1), PUBLIC_LLM_SUMMARY_MIGRATE_PROGRAM);
    }
  }
  assert.ok(!PUBLIC_LLM_SCHEMA_PREFLIGHT_PROGRAM.includes('migrateSummarySchema()'));
});
test('SUMMARY ack rejected outside normal up --build before any Docker access', async (t) => {
  const root = temporary(t),
    options = { root, run: () => assert.fail('Docker forbidden'), log() {} };
  for (const args of [
    ['up', ACK],
    ['status', ACK],
    ['up', '--build', ACK, ACK],
    ['up', '--build', '--isolated', ACK],
  ]) {
    await assert.rejects(publicImageStand(args, options));
  }
  for (const args of [
    ['up', '--ack-public-maintenance', ACK],
    ['status', ACK],
    ['up', '--ack-public-maintenance', '--build', ACK, ACK],
  ]) {
    await assert.rejects(publicLlmStand(args, options));
  }
});
for (const version of [3, 4]) {
  test(`SUMMARY current CVE preserves schema v${version} without migration authority`, async (t) => {
    const f = currentLlmBridgeFixture(t);

    if (version === 3) {
      edit(f.llmPaths.auth, 'DROP TABLE llm_summary; PRAGMA user_version=3');
    } else {
      edit(f.llmPaths.auth, 'PRAGMA user_version=4');
    }

    const before = currentLlmFingerprint(DB, fs, crypto, f.llmPaths.auth, 'history');
    assert.equal(
      (await f.refresh([], { integration: undefined, docker: f.llmDocker, run: f.llmRun })).outcome,
      'activated',
    );
    assert.equal(currentLlmFingerprint(DB, fs, crypto, f.llmPaths.auth, 'history'), before);
    const db = new DB(f.llmPaths.auth);
    try {
      assert.equal(currentHistorySchema(db), version);
    } finally {
      db.close();
    }
    const creates = f.calls.filter((c) => c.args[0] === 'create');
    assert.equal(creates.length, 3);
    for (const call of creates) {
      assert.equal(call.args.at(-1), PUBLIC_CVE_SCHEMA5_BACKUP_PROGRAM);
      assert.ok(call.args.some((a) => a.includes('dst=/auth,readonly,')));
      assert.ok(!call.args.includes(PUBLIC_LLM_SUMMARY_MIGRATE_PROGRAM));
    }
  });
}

test('SUMMARY history header reads only temporary mapped files and accepts v3/v4', (t) => {
  const p = pair(t);
  for (const [dir, version] of [
    [p.beforeDirectory, 3],
    [p.afterDirectory, 4],
  ]) {
    const map = (path) =>
      path
        .replace('/auth/llm-history.sqlite', join(dir, 'llm/auth.sqlite'))
        .replace('/auth/llm-usage.sqlite', join(dir, 'llm/ledger.sqlite'));
    const io = {
      ...fs,
      lstatSync: (path, ...args) => fs.lstatSync(map(path), ...args),
      openSync: (path, ...args) => fs.openSync(map(path), ...args),
    };
    assert.deepEqual(publicLlmHistoryHeader(io), { ready: true, historyVersion: version });
  }
});

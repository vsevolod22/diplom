import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { runAuthSchemaProbe } from './deploy-auth-chat-consent.fixture.mjs';
import {
  currentLlmFingerprint,
  PUBLIC_AUTH_CURRENT_SCHEMA_PROBE,
  publicAuthSchemaCurrent,
  qualifyPublicAuthSnapshot,
} from './public-llm-stand.mjs';

const root = fs.realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const api = join(root, 'server/api');
const DB = createRequire(join(api, 'package.json'))('better-sqlite3');
const environment = {
  AUTH_ORIGIN: 'https://auth.example.test',
  AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'false',
  SCAN_BROWSER_ALLOWED_USER_IDS: '',
  SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'false',
};
const expectedSql = `CREATE TABLE account_chat_consent (
          user_id TEXT NOT NULL PRIMARY KEY REFERENCES users(id),
          policy_version TEXT CHECK(policy_version IS NULL OR (length(policy_version) = 64 AND policy_version NOT GLOB '*[^0-9a-f]*')),
          revision TEXT NOT NULL CHECK(length(revision) = 32 AND revision NOT GLOB '*[^0-9a-f]*')
        )`;
const name = 'account_chat_consent';
const fingerprint = (path) => currentLlmFingerprint(DB, fs, crypto, path, 'auth');
const qualify = (snapshotPath, migrate, extra) =>
  qualifyPublicAuthSnapshot(root, { DB, snapshotPath, migrate, environment, targetAuthVersion: 5, ...extra });

function seed(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'auth-a5-test-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'a4.sqlite');
  fs.writeFileSync(path, '', { mode: 0o600, flag: 'wx' });
  const program = `import {AuthStore} from './src/auth/auth.store.ts';const store=new AuthStore();try{store.assertAvailable();}finally{store.onModuleDestroy();}`;
  const r = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', program], {
    cwd: api,
    env: { ...environment, AUTH_DB_PATH: path },
    encoding: 'utf8',
    timeout: 10000,
    maxBuffer: 65536,
  });
  assert.ifError(r.error);
  assert.equal(r.status, 0, r.stderr);
  useDb(path, (db) => {
    assert.equal(publicAuthSchemaCurrent(db), 5);
    db.exec(`DROP TABLE ${name};
      INSERT INTO users VALUES('synthetic','synthetic@example.test','salt',X'0001ff');
      INSERT INTO user_auth_state VALUES('synthetic',7);
      INSERT INTO sessions VALUES('token','synthetic',9007199254740993,NULL);
      INSERT INTO trusted_sessions VALUES('token','id',7);
      INSERT INTO account_report_preferences VALUES('synthetic','ru',1,'report-automation-v4-remediation');
      PRAGMA application_id=1234;`);
    assert.equal(db.pragma('journal_mode=DELETE', { simple: true }), 'delete');
    assert.equal(publicAuthSchemaCurrent(db), 4);
  });

  return path;
}

function useDb(path, work, readonly = false) {
  const db = new DB(path, { fileMustExist: true, readonly });
  try {
    return work(db);
  } finally {
    db.close();
  }
}

function copy(path, filename) {
  const target = join(dirname(path), filename + '.sqlite');
  fs.copyFileSync(path, target, fs.constants.COPYFILE_EXCL);

  return target;
}

function sourceStamp(path) {
  return ['', '-wal', '-shm', '-journal'].map((suffix) => {
    const p = path + suffix,
      s = fs.lstatSync(p, { throwIfNoEntry: false });

    // SQLite read-mark bytes in SHM are not relevant to logical state; the probe
    // nonetheless must not touch them. Capture content and inode for this test.
    return s && [s.ino, s.mode, s.mtimeMs, s.ctimeMs, fs.readFileSync(p)];
  });
}

test('exact A5 adds zero rows, enforces its constraints, and preserves a grant and tombstone on reopen', (t) => {
  const path = seed(t),
    original = sourceStamp(path),
    before = fingerprint(path);
  const expectedPath = copy(path, 'expected');
  useDb(expectedPath, (db) => {
    db.exec(expectedSql);
    assert.equal(publicAuthSchemaCurrent(db), 5);
    assert.equal(db.pragma('application_id', { simple: true }), 1234);
    assert.equal(db.pragma('user_version', { simple: true }), 0);
    assert.deepEqual(
      db
        .prepare('SELECT type,name,tbl_name,sql FROM sqlite_master WHERE tbl_name=? ORDER BY type,name')
        .raw()
        .all(name),
      [
        ['index', 'sqlite_autoindex_account_chat_consent_1', name, null],
        ['table', name, name, expectedSql],
      ],
    );
    assert.deepEqual(db.prepare(`SELECT * FROM ${name}`).all(), []);
  });
  const expected = fingerprint(expectedPath);
  assert.deepEqual(qualify(path, true, { observedAuthVersion: 4 }), {
    version: 1,
    migration: 'auth-a4-to-a5',
    before,
    expected,
    constructorPasses: 2,
  });
  assert.throws(() => qualify(path, false), /refused/);
  assert.throws(() => qualify(path, true, { observedAuthVersion: 5 }), /refused/);
  assert.deepEqual(sourceStamp(path), original);

  const hex = 'a'.repeat(64),
    revision = 'b'.repeat(32),
    revokedRevision = 'c'.repeat(32);
  useDb(expectedPath, (db) => {
    db.pragma('foreign_keys=ON');
    const insert = db.prepare(`INSERT INTO ${name}(user_id,policy_version,revision) VALUES (?,?,?)`);
    for (const [user, policy, version, code] of [
      [null, hex, revision, 'NOTNULL'],
      ['missing', hex, revision, 'FOREIGNKEY'],
      ['synthetic', hex.slice(1), revision, 'CHECK'],
      ['synthetic', hex + 'a', revision, 'CHECK'],
      ['synthetic', hex.toUpperCase(), revision, 'CHECK'],
      ['synthetic', 'z' + hex.slice(1), revision, 'CHECK'],
      ['synthetic', null, null, 'NOTNULL'],
      ['synthetic', null, revision.slice(1), 'CHECK'],
      ['synthetic', hex, revision + 'b', 'CHECK'],
      ['synthetic', hex, revision.toUpperCase(), 'CHECK'],
      ['synthetic', hex, 'z' + revision.slice(1), 'CHECK'],
    ]) {
      assert.throws(() => insert.run(user, policy, version), { code: 'SQLITE_CONSTRAINT_' + code });
    }
    insert.run('synthetic', hex, revision);
    assert.throws(() => insert.run('synthetic', null, revokedRevision), {
      code: 'SQLITE_CONSTRAINT_PRIMARYKEY',
    });
  });
  const assertPreserves = (policy, revision) => {
    const saved = sourceStamp(expectedPath),
      hash = fingerprint(expectedPath);
    assert.deepEqual(qualify(expectedPath, false), {
      version: 1,
      migration: 'none',
      before: hash,
      expected: hash,
      constructorPasses: 2,
    });
    assert.deepEqual(sourceStamp(expectedPath), saved);
    assert.deepEqual(
      useDb(
        expectedPath,
        (db) => db.prepare(`SELECT policy_version,revision FROM ${name}`).raw().all(),
        true,
      ),
      [[policy, revision]],
    );

    return hash;
  };
  const granted = assertPreserves(hex, revision);
  useDb(expectedPath, (db) =>
    db
      .prepare(`UPDATE ${name} SET policy_version=NULL, revision=? WHERE user_id=?`)
      .run(revokedRevision, 'synthetic'),
  );
  assert.notEqual(assertPreserves(null, revokedRevision), granted);
  assert.throws(() => qualify(expectedPath, true), /refused/);
  for (const targetAuthVersion of [3, 4]) {
    assert.throws(() => qualify(expectedPath, false, { targetAuthVersion }), /refused/);
  }
});

test('current classifier and serialized probe reject unknown catalog objects and inspect committed WAL without touching source', (t) => {
  const path = seed(t),
    scratch = dirname(path);
  const probe = (p, mode = 'exact') => runAuthSchemaProbe({ root, path: p, scratch, mode });
  const check = (p, version, mode) => {
    const result = probe(p, mode);
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, JSON.stringify({ version }));
  };
  check(path, 4);
  useDb(path, (db) => {
    db.pragma('journal_mode=WAL');
    db.pragma('wal_autocheckpoint=0');
    assert.equal(db.pragma('wal_checkpoint(TRUNCATE)')[0].busy, 0);
    db.exec(expectedSql);
    const before = sourceStamp(path);
    assert.ok(before[1][4].length > 0);
    check(path, 5);
    check(path, 5, 'legacy');
    assert.deepEqual(sourceStamp(path), before);
    assert.throws(() => qualify(path, false), /refused/);
  });
  const a4 = copy(path, 'base');
  useDb(a4, (db) => db.exec(`DROP TABLE ${name}; PRAGMA journal_mode=DELETE;`));
  for (const [i, sql] of [
    'CREATE TABLE account_chat_consent (user_id TEXT)',
    // The earlier two-column candidate was never an admitted release schema.
    `CREATE TABLE account_chat_consent (
          user_id TEXT NOT NULL PRIMARY KEY REFERENCES users(id),
          policy_version TEXT NOT NULL CHECK(length(policy_version) = 64 AND policy_version NOT GLOB '*[^0-9a-f]*')
        )`,
    expectedSql.replace(name, name.toUpperCase()),
    expectedSql.replace('REFERENCES users(id)', 'REFERENCES sessions(token_hash)'),
    expectedSql.replace('policy_version TEXT CHECK', 'policy_version TEXT NOT NULL CHECK'),
    expectedSql.replace('length(policy_version) = 64', 'length(policy_version) = 63'),
    expectedSql.replace('revision TEXT NOT NULL', 'revision TEXT'),
    expectedSql.replace('length(revision) = 32', 'length(revision) = 31'),
    expectedSql.replace('CREATE TABLE account_chat_consent (', 'CREATE TABLE account_chat_consent('),
    expectedSql + '; CREATE INDEX extra ON account_chat_consent(policy_version)',
    'CREATE VIEW unrelated AS SELECT id FROM users',
    'CREATE TRIGGER unrelated AFTER INSERT ON users BEGIN DELETE FROM account_report_preferences; END',
    'CREATE TABLE unrelated (id INTEGER)',
    'DROP INDEX sessions_user; CREATE INDEX sessions_user ON sessions(expires_at, user_id)',
    'PRAGMA user_version=1',
  ].entries()) {
    const bad = copy(a4, 'bad-' + i);
    useDb(bad, (db) => db.exec(sql));
    const original = sourceStamp(bad);
    assert.throws(() => useDb(bad, publicAuthSchemaCurrent, true), /AUTH_SCHEMA_REFUSED/);
    const result = probe(bad);
    assert.equal(result.status, 70);
    assert.equal(result.stdout, '');
    assert.deepEqual(sourceStamp(bad), original);
  }
});

test('current schema probe accepts historic 0644 main and zero WAL but keeps its scratch copy private', async (t) => {
  const path = seed(t),
    wal = path + '-wal',
    scratch = fs.mkdtempSync(join(dirname(path), 'scratch-'));
  useDb(path, (db) => assert.equal(db.pragma('journal_mode=WAL', { simple: true }), 'wal'));
  fs.writeFileSync(wal, '', { flag: 'wx' });
  for (const p of [path, wal]) {
    fs.chmodSync(p, 0o644);
  }

  function probe(source, wrongOwner) {
    const original = sourceStamp(source);
    const program = PUBLIC_AUTH_CURRENT_SCHEMA_PROBE.replace(
      "'/auth/auth.sqlite'",
      JSON.stringify(source),
    ).replace("'/tmp'", JSON.stringify(scratch));
    const opened = [];
    function ScratchDB(target, options) {
      opened.push([
        dirname(target),
        ...[dirname(target), target, target + '-wal'].map((p) => fs.statSync(p).mode & 0o7777),
      ]);

      return new DB(target, options);
    }

    const io = {
      ...fs,
      lstatSync(p, options) {
        const stat = fs.lstatSync(p, options);

        if (p === wrongOwner) {
          stat.uid += 1;
        }

        return stat;
      },
    };
    let stdout = '';
    const child = {
      argv: [process.execPath, 'exact'],
      getuid: process.getuid,
      stdout: {
        write: (text) => {
          stdout += text;
        },
      },
    };
    runInNewContext(program, {
      Buffer,
      process: child,
      require: (module) => ({ 'better-sqlite3': ScratchDB, 'node:fs': io, 'node:crypto': crypto })[module],
    });
    assert.deepEqual(sourceStamp(source), original);
    assert.deepEqual(fs.readdirSync(scratch), []);

    return { status: child.exitCode ?? 0, stdout, opened };
  }

  const { status, stdout, opened } = probe(path);
  assert.equal(status, 0);
  assert.equal(stdout, '{"version":4}');
  assert.equal(opened.length, 1);
  const [[scratchDir, ...modes]] = opened;
  assert.equal(dirname(scratchDir), scratch);
  assert.deepEqual(modes, [0o700, 0o600, 0o600]);

  const refused = { status: 70, stdout: '', opened: [] };
  for (const [label, p] of [
    ['main', path],
    ['WAL', wal],
  ]) {
    await t.test(`${label} rejects other modes, wrong owner, and symlinks`, () => {
      for (const mode of [0o640, 0o664, 0o646]) {
        fs.chmodSync(p, mode);
        assert.deepEqual(probe(path), refused);
      }
      fs.chmodSync(p, 0o644);
      assert.deepEqual(probe(path, p), refused);
      fs.renameSync(p, p + '.real');
      try {
        fs.symlinkSync(p + '.real', p);
        assert.deepEqual(probe(path), refused);
      } finally {
        fs.renameSync(p + '.real', p);
      }
    });
  }
});

test('sealed qualification refuses corrupt files, FK violations and preexisting rows constructor would repair', (t) => {
  const path = seed(t);
  for (const [i, sql] of [
    "INSERT INTO account_report_preferences VALUES('missing','ru',1,'report-automation-v4-remediation')",
    'DELETE FROM trusted_sessions',
    "UPDATE browser_access SET fingerprint='stale'",
    'DROP TABLE account_report_preferences',
  ].entries()) {
    const bad = copy(path, 'unqualified-' + i);
    useDb(bad, (db) => {
      db.pragma('foreign_keys=OFF');
      db.exec(sql);
    });
    const original = sourceStamp(bad);
    assert.throws(() => qualify(bad, true), /refused|incompatible\/HOLD/);
    assert.deepEqual(sourceStamp(bad), original);
  }
  const worldReadable = copy(path, 'world-readable-snapshot');
  fs.chmodSync(worldReadable, 0o644);
  const readableStamp = sourceStamp(worldReadable);
  assert.throws(() => qualify(worldReadable, true), /refused/);
  assert.deepEqual(sourceStamp(worldReadable), readableStamp);
  const corrupt = copy(path, 'not-sqlite');
  fs.writeFileSync(corrupt, Buffer.alloc(4096));
  const original = sourceStamp(corrupt);
  assert.throws(() => qualify(corrupt, true));
  assert.deepEqual(sourceStamp(corrupt), original);
});

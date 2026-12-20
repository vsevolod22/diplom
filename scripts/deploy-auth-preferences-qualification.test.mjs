import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { consentConstructor } from './deploy-auth-chat-consent.fixture.mjs';
import {
  currentLlmFingerprint,
  PUBLIC_AUTH_A3_DDL,
  publicAuthSchema,
  publicAuthSchemaWithPreferences,
  qualifyPublicAuthSnapshot,
} from './public-llm-stand.mjs';

const root = fs.realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const api = join(root, 'server/api');
const DB = createRequire(join(api, 'package.json'))('better-sqlite3');
const environment = Object.freeze({
  AUTH_ORIGIN: 'https://auth.example.test',
  AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'false',
  SCAN_BROWSER_ALLOWED_USER_IDS: '',
  SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'false',
});
const preferences = 'account_report_preferences';
const revision = 'report-automation-v4-remediation';
const preferencesSql = `CREATE TABLE account_report_preferences (
          user_id TEXT NOT NULL PRIMARY KEY REFERENCES users(id),
          language TEXT NOT NULL CHECK(language IN ('original', 'ru')),
          auto_summary INTEGER NOT NULL CHECK(auto_summary IN (0, 1)),
          revision TEXT NOT NULL CHECK(revision = '${revision}')
        )`;
const preferenceObjects = [
  ['index', 'sqlite_autoindex_account_report_preferences_1', preferences, null],
  ['table', preferences, preferences, preferencesSql],
];

function useDb(path, action, readonly = false) {
  const db = new DB(path, { fileMustExist: true, readonly });
  try {
    return action(db);
  } finally {
    db.close();
  }
}

function runAuth(path, candidate = root, body = '') {
  const program = `import assert from 'node:assert/strict';import fs from 'node:fs';
    const {path,environment}=JSON.parse(fs.readFileSync(0,'utf8'));
    Object.assign(process.env,environment,{AUTH_DB_PATH:path});
    const {AuthStore}=await import('./src/auth/auth.store.ts');const store=new AuthStore();
    try{store.assertAvailable();${body}}finally{store.onModuleDestroy();}`;
  const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', program], {
    cwd: join(candidate, 'server/api'),
    env: {},
    input: JSON.stringify({ path, environment }),
    encoding: 'utf8',
    timeout: 10000,
    maxBuffer: 65536,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
}

function seedA3(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'auth-preferences-test-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'a3.sqlite');
  fs.writeFileSync(path, '', { mode: 0o600, flag: 'wx' });
  runAuth(
    path,
    root,
    `
    for(const email of ['first@example.test','second@example.test']) {
      const user=await store.register(email,'synthetic-fixture-password');assert.ok(user);
      assert.ok(store.createAuthenticatedSession(user));
    }
    assert.equal(store.rateLimit('login','first@example.test','192.0.2.1'),true);
    assert.ok(store.issuePasswordReset('first@example.test'));`,
  );
  useDb(path, (db) => {
    assert.equal(publicAuthSchemaWithPreferences(db), 4);
    assert.equal(db.prepare(`SELECT count(*) FROM ${preferences}`).pluck().get(), 0);
    // Start from the real cold schema, removing only the verified A4 addition.
    db.exec(`DROP TABLE account_chat_consent; DROP TABLE ${preferences};
      UPDATE user_auth_state SET generation=9 WHERE user_id=(SELECT user_id FROM password_resets);
      UPDATE password_resets SET generation=9;
      CREATE TABLE fixture_evidence (integer_value INTEGER, blob_value BLOB);
      INSERT INTO fixture_evidence VALUES (9007199254740993, X'0001FF');`);
    assert.equal(db.pragma('journal_mode=DELETE', { simple: true }), 'delete');
    assert.equal(publicAuthSchemaWithPreferences(db), 3);
  });

  return { dir, path };
}

function copy(path, name) {
  const dest = join(dirname(path), `${name}.sqlite`);
  fs.copyFileSync(path, dest, fs.constants.COPYFILE_EXCL);

  return dest;
}

function state(path) {
  return useDb(
    path,
    (db) => {
      const schema = db
        .prepare('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name,tbl_name,sql')
        .raw()
        .all();
      const rows = Object.fromEntries(
        schema
          .filter(([type]) => type === 'table')
          .map(([, name]) => [
            name,
            db.prepare(`SELECT rowid,* FROM "${name}" ORDER BY rowid`).safeIntegers().raw().all(),
          ]),
      );

      return {
        versions: ['application_id', 'user_version'].map((key) => db.pragma(key, { simple: true })),
        schema,
        rows,
      };
    },
    true,
  );
}

const fingerprint = (path) => currentLlmFingerprint(DB, fs, crypto, path, 'auth');

function unchangedSource(path) {
  const bytes = fs.readFileSync(path);
  const identity = () => {
    const { dev, ino, uid, mode, nlink, size, mtimeMs, ctimeMs } = fs.lstatSync(path);

    return { dev, ino, uid, mode, nlink, size, mtimeMs, ctimeMs };
  };
  const before = identity();

  return () => {
    assert.deepEqual(fs.readFileSync(path), bytes);
    assert.deepEqual(identity(), before);
    for (const suffix of ['-journal', '-wal', '-shm']) {
      assert.equal(fs.existsSync(path + suffix), false);
    }
  };
}

const qualify = (snapshotPath, migrate, targetAuthVersion = 4, candidate = root) =>
  qualifyPublicAuthSnapshot(candidate, { DB, snapshotPath, environment, migrate, targetAuthVersion });

function disposableCandidate(dir, name, needle, replacement) {
  const candidate = join(dir, name);
  const destination = join(candidate, 'server/api');
  fs.mkdirSync(join(destination, 'src/auth'), { recursive: true });
  for (const file of ['package.json', 'tsconfig.json']) {
    fs.copyFileSync(join(api, file), join(destination, file));
  }
  fs.symlinkSync(join(api, 'node_modules'), join(destination, 'node_modules'), 'dir');
  const file = 'src/auth/auth.store.ts';
  const source = fs.readFileSync(join(api, file), 'utf8').replace(consentConstructor, '');

  if (needle !== undefined) {
    assert.equal(source.split(needle).length, 2, 'fixture must alter exactly one candidate fragment');
  }

  fs.writeFileSync(
    join(destination, file),
    needle === undefined ? source : source.replace(needle, () => replacement),
  );

  return candidate;
}

function toA2(path) {
  useDb(path, (db) => db.exec('DROP TABLE password_resets; DROP TABLE user_auth_state;'));
}

test('A3 to A4 matches independent DDL and two actual constructor passes without touching the A3 source', (t) => {
  const { path } = seedA3(t);
  const verifySource = unchangedSource(path);
  const before = fingerprint(path),
    original = state(path);
  assert.deepEqual(
    Object.fromEntries(Object.entries(original.rows).map(([name, rows]) => [name, rows.length])),
    {
      auth_attempts: 2,
      browser_access: 1,
      fixture_evidence: 1,
      password_resets: 1,
      sessions: 2,
      trusted_sessions: 2,
      user_auth_state: 2,
      users: 2,
    },
  );
  const expectedPath = copy(path, 'independent');
  useDb(expectedPath, (db) => db.exec(preferencesSql));
  const expected = fingerprint(expectedPath);
  assert.notEqual(expected, before);
  const projection = state(expectedPath);
  const { [preferences]: newRows, ...existingRows } = projection.rows;
  assert.deepEqual(newRows, []);
  assert.deepEqual(existingRows, original.rows);
  assert.deepEqual(projection.versions, original.versions);
  assert.deepEqual(
    projection.schema.filter((row) => row[2] === preferences),
    preferenceObjects,
  );
  assert.deepEqual(
    projection.schema.filter((row) => row[2] !== preferences),
    original.schema,
  );

  const a4Candidate = disposableCandidate(dirname(path), 'a4-candidate');
  assert.deepEqual(qualify(path, true, 4, a4Candidate), {
    version: 1,
    migration: 'auth-a3-to-a4',
    before,
    expected,
    constructorPasses: 2,
  });
  verifySource();
  const actual = copy(path, 'actual');
  for (let pass = 0; pass < 2; pass++) {
    runAuth(actual, a4Candidate);
    useDb(actual, (db) => db.pragma('journal_mode=DELETE'));
    assert.deepEqual(state(actual), projection);
    assert.equal(fingerprint(actual), expected);
  }
  assert.throws(() => qualify(path, false), /refused/);
  verifySource();
});

test('ordinary A4 qualification preserves both saved preferences and all prior schema and rows', (t) => {
  const { path } = seedA3(t);
  const savedPath = copy(path, 'saved');
  const a4Candidate = disposableCandidate(dirname(path), 'a4-candidate');
  runAuth(
    savedPath,
    a4Candidate,
    `
    for(const [email,language,autoSummary] of [['first@example.test','ru',true],['second@example.test','original',false]]) {
      const user=await store.login(email,'synthetic-fixture-password');assert.ok(user);
      const session=store.sessionForToken(store.createAuthenticatedSession(user));assert.ok(session);
      const saved={subject:user.id,language,autoSummary,revision:'${revision}'};
      assert.deepEqual(store.putReportPreferences(session,saved),saved);
      assert.deepEqual(store.getReportPreferences(session),saved);
    }`,
  );
  useDb(savedPath, (db) => db.pragma('journal_mode=DELETE'));
  const verifySource = unchangedSource(savedPath);
  const saved = state(savedPath);
  assert.deepEqual(
    saved.rows[preferences].map((row) => row.slice(2)),
    [
      ['ru', 1n, revision],
      ['original', 0n, revision],
    ],
  );
  const before = fingerprint(savedPath);
  assert.throws(() => qualify(savedPath, true), /refused/);
  for (let run = 0; run < 2; run++) {
    assert.deepEqual(qualify(savedPath, false, 4, a4Candidate), {
      version: 1,
      migration: 'none',
      before,
      expected: before,
      constructorPasses: 2,
    });
    verifySource();
    assert.deepEqual(state(savedPath), saved);
  }
});

test('serializable classifier rejects partial, extra, incorrect and A2 preferences shapes', (t) => {
  const { path } = seedA3(t);
  const classify = new Function(`return (${publicAuthSchemaWithPreferences.toString()})`)();
  const classifyBase = new Function(`return (${publicAuthSchema.toString()})`)();
  const a2 = copy(path, 'a2');
  toA2(a2);
  assert.equal(
    useDb(a2, (db) => classify(db, classifyBase), true),
    2,
  );
  assert.equal(
    useDb(path, (db) => classify(db, classifyBase), true),
    3,
  );
  const a4 = copy(path, 'a4');
  useDb(a4, (db) => db.exec(preferencesSql));
  assert.equal(
    useDb(a4, (db) => classify(db, classifyBase), true),
    4,
  );
  const verifyA2 = unchangedSource(a2);
  assert.throws(() => qualify(a2, true), /refused/);
  assert.throws(() => qualify(a2, false), /refused/);
  verifyA2();
  assert.throws(() => qualify(path, true, '4'), /refused/);

  const cases = [
    [(a3) => a3.exec('CREATE TABLE account_report_preferences (user_id TEXT)'), path],
    [(db) => db.exec(preferencesSql.replace('TEXT NOT NULL PRIMARY KEY', 'TEXT NOT NULL')), path],
    [(db) => db.exec(preferencesSql.replace("'ru'", "'de'")), path],
    [
      (db) =>
        db.exec(
          preferencesSql.replace(
            'CREATE TABLE account_report_preferences (',
            'CREATE TABLE account_report_preferences(',
          ),
        ),
      path,
    ],
    [(db) => db.exec('CREATE VIEW account_report_preferences AS SELECT id FROM users'), path],
    [(db) => db.exec('CREATE VIEW extra_view AS SELECT * FROM account_report_preferences'), a4],
    [
      (db) =>
        db.exec(
          'CREATE INDEX extra_preferences ON account_report_preferences(language) WHERE auto_summary=1',
        ),
      a4,
    ],
    [
      (db) =>
        db.exec(
          'CREATE TRIGGER extra_trigger AFTER INSERT ON users BEGIN DELETE FROM account_report_preferences WHERE user_id=new.id; END',
        ),
      a4,
    ],
    [(db) => db.exec(preferencesSql), a2],
  ];
  for (const [index, [mutate, base]] of cases.entries()) {
    const bad = copy(base, `bad-${index}`);
    useDb(bad, mutate);
    const verifySource = unchangedSource(bad);
    assert.throws(() => useDb(bad, (db) => classify(db, classifyBase), true), /AUTH_SCHEMA_REFUSED/);
    for (const migrate of [true, false]) {
      assert.throws(() => qualify(bad, migrate), /AUTH_SCHEMA_REFUSED/);
    }
    verifySource();
  }
});

test('constructors that return successfully with wrong DDL or row drift cannot qualify', (t) => {
  const { dir, path } = seedA3(t);
  const verifySource = unchangedSource(path);
  const before = fingerprint(path);
  const wrong = disposableCandidate(dir, 'wrong', "('original', 'ru')", "('original', 'de')");
  const wrongResult = copy(path, 'wrong-result');
  runAuth(wrongResult, wrong);
  useDb(wrongResult, (db) => db.pragma('journal_mode=DELETE'));
  assert.throws(() => useDb(wrongResult, publicAuthSchemaWithPreferences, true), /AUTH_SCHEMA_REFUSED/);
  assert.throws(() => qualify(path, true, 4, wrong), /incompatible\/HOLD/);
  verifySource();

  // This candidate matches the migration on its first pass and drifts only on reopen.
  const marker = 'CREATE TABLE IF NOT EXISTS account_report_preferences (';
  const drift = disposableCandidate(
    dir,
    'drift',
    marker,
    `
    UPDATE fixture_evidence SET blob_value=X'00'
      WHERE EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name='account_report_preferences');
    ${marker}`,
  );
  const a4 = copy(path, 'ordinary');
  useDb(a4, (db) => db.exec(preferencesSql));
  const verifyA4 = unchangedSource(a4),
    expected = fingerprint(a4);
  const driftResult = copy(path, 'drift-result');
  runAuth(driftResult, drift);
  useDb(driftResult, (db) => db.pragma('journal_mode=DELETE'));
  assert.equal(fingerprint(driftResult), expected);
  runAuth(driftResult, drift);
  useDb(driftResult, (db) => db.pragma('journal_mode=DELETE'));
  assert.equal(useDb(driftResult, publicAuthSchemaWithPreferences, true), 4);
  assert.notEqual(fingerprint(driftResult), expected);
  assert.throws(() => qualify(path, true, 4, drift), /incompatible\/HOLD/);
  assert.throws(() => qualify(a4, false, 4, drift), /incompatible\/HOLD/);
  verifyA4();
  verifySource();
  assert.equal(fingerprint(path), before);
});

test('omitting the target retains the historical A2 migration receipt and A3 ordinary receipt', (t) => {
  const { dir, path } = seedA3(t);
  const sourceDdl =
    preferencesSql
      .replace('CREATE TABLE', 'CREATE TABLE IF NOT EXISTS')
      .replace(revision, '${REPORT_PREFERENCES_REVISION}') + ';';
  const historical = disposableCandidate(dir, 'schema-3', sourceDdl, '');
  const a2 = copy(path, 'historical-a2');
  toA2(a2);
  const verifyA2 = unchangedSource(a2),
    before = fingerprint(a2);
  const expectedPath = copy(a2, 'historical-expected');
  useDb(expectedPath, (db) => db.exec(PUBLIC_AUTH_A3_DDL));
  const expected = fingerprint(expectedPath);
  const options = { DB, snapshotPath: a2, environment, migrate: true };
  assert.deepEqual(qualifyPublicAuthSnapshot(historical, options), {
    version: 1,
    migration: 'auth-a2-to-a3',
    before,
    expected,
    constructorPasses: 2,
  });
  verifyA2();
  const verifyA3 = unchangedSource(path),
    a3 = fingerprint(path);
  assert.deepEqual(
    qualifyPublicAuthSnapshot(historical, { ...options, snapshotPath: path, migrate: false }),
    {
      version: 1,
      migration: 'none',
      before: a3,
      expected: a3,
      constructorPasses: 2,
    },
  );
  verifyA3();
});

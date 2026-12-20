import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import test from 'node:test';
import { initializeB0LlmStores, verifyB0LlmStores } from './deploy-moduleapi-bootstrap-stores.mjs';
import { syntheticModuleApiDeployment } from './moduleapi-source.fixture.mjs';
import {
  publicAuthSchemaCurrent,
  reservationLlmFingerprint,
  sealedSnapshotDatabase,
} from './public-llm-stand.mjs';

const api = new URL('../server/api/', import.meta.url);
const DB = createRequire(new URL('package.json', api))('better-sqlite3');
const history = 'llm-history.sqlite',
  quota = 'llm-usage.sqlite';
const llmFiles = [history, quota];
const auth = 'auth.sqlite',
  ledger = 'ledger.sqlite';
const emptyProof = { historyVersion: 5, quotaVersion: 1, empty: true };
const invalid = { code: 'B0_LLM_STORES_INVALID' };
const present = { code: 'B0_LLM_STORES_PRESENT' };
const config = () => syntheticModuleApiDeployment('gpt-6-luna');

function scratch(t) {
  const directory = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'deploy-b0-llm-stores-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));

  return directory;
}

function edit(path, sql) {
  const db = new DB(path, { fileMustExist: true });
  try {
    db.exec(sql);
  } finally {
    db.close();
  }
}

function snapshot(path) {
  const content = fs.readFileSync(path);
  const { dev, ino, mode, nlink, size, mtimeNs, ctimeNs } = fs.lstatSync(path, { bigint: true });

  return { content, dev, ino, mode, nlink, size, mtimeNs, ctimeNs };
}

function copyStores(source, target, files = llmFiles) {
  for (const name of files) {
    fs.copyFileSync(join(source, name), join(target, name), fs.constants.COPYFILE_EXCL);
  }
}

function seedB0Core(directory) {
  const authPath = join(directory, auth);
  const scanPath = join(directory, ledger);
  const seed = spawnSync(
    process.execPath,
    [
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      `
    import DB from 'better-sqlite3';
    import { AuthStore, REPORT_PREFERENCES_REVISION } from './src/auth/auth.store.ts';
    import { ScanLedger } from './src/ledger/ledger.ts';
    process.umask(0o077);
    const auth = new AuthStore();
    auth.assertAvailable();
    auth.onModuleDestroy();
    const db = new DB(process.env.AUTH_DB_PATH, { fileMustExist: true });
    try {
      db.pragma('foreign_keys=ON');
      db.exec("INSERT INTO users VALUES('fixture-account','fixture@example.test','fixture-salt',X'00ff')");
      db.exec("INSERT INTO user_auth_state VALUES('fixture-account',1)");
      db.prepare('INSERT INTO account_report_preferences VALUES(?,?,?,?)')
        .run('fixture-account', 'ru', 1, REPORT_PREFERENCES_REVISION);
      db.prepare('INSERT INTO account_chat_consent VALUES(?,?,?)').run('fixture-account', 'a'.repeat(64), 'b'.repeat(32));
    } finally { db.close(); }
    const scan = new ScanLedger(process.env.SCAN_LEDGER_PATH);
    try {
      scan.enqueue({ subject: 'fixture-account', idempotencyKey: 'fixture-scan', registry: 'example.test',
        repository: 'fixture/image', digest: 'sha256:' + 'c'.repeat(64), platform: 'linux/amd64' });
    } finally { scan.close(); }
    const ledger = new DB(process.env.SCAN_LEDGER_PATH, { fileMustExist: true });
    try {
      ledger.exec("UPDATE scans SET state='completed'; UPDATE outbox SET delivered_at='2026-01-01 00:00:00'");
    } finally { ledger.close(); }
  `,
    ],
    {
      cwd: fileURLToPath(api),
      env: {
        PATH: '/usr/bin:/bin',
        TMPDIR: directory,
        TSX_DISABLE_CACHE: '1',
        AUTH_DB_PATH: authPath,
        SCAN_LEDGER_PATH: scanPath,
      },
      encoding: 'utf8',
      timeout: 15_000,
      killSignal: 'SIGKILL',
    },
  );
  assert.equal(seed.status, 0, seed.error ?? seed.stderr);
}

test('fresh Luna initialization qualifies History 5 and Quota 1 without changing populated B0 Auth A5 / ledger 15 copies', (t) => {
  const seeded = scratch(t),
    directory = scratch(t);
  seedB0Core(seeded);
  const core = [auth, ledger];
  copyStores(seeded, directory, core);
  const paths = core.map((name) => join(directory, name));
  const SnapshotDB = sealedSnapshotDatabase(DB);
  const authDb = new SnapshotDB(paths[0], { readonly: true, fileMustExist: true });
  try {
    assert.equal(publicAuthSchemaCurrent(authDb), 5);
    assert.equal(authDb.prepare('SELECT count(*) FROM account_chat_consent').pluck().get(), 1);
  } finally {
    authDb.close();
  }
  const ledgerDb = new SnapshotDB(paths[1], { readonly: true, fileMustExist: true });
  try {
    assert.equal(ledgerDb.pragma('user_version', { simple: true }), 15);
    assert.equal(ledgerDb.prepare("SELECT count(*) FROM scans WHERE state='completed'").pluck().get(), 1);
  } finally {
    ledgerDb.close();
  }
  const coreHashes = () =>
    paths.map((path, i) => reservationLlmFingerprint(DB, fs, crypto, path, ['auth', 'ledger'][i]));
  const before = paths.map(snapshot),
    hashes = coreHashes();

  const { quotaPolicyVersion, ...proof } = initializeB0LlmStores({ directory, selection: config() });
  assert.match(quotaPolicyVersion, /^[a-f0-9]{64}$/);
  assert.deepEqual(proof, { ...emptyProof, model: 'gpt-6-luna', lifetimeUserCostMicros: 5_000_000 });
  assert.deepEqual(verifyB0LlmStores({ directory }), emptyProof);
  for (const [name, kind] of [
    [history, 'history'],
    [quota, 'quota'],
  ]) {
    const path = join(directory, name);
    const file = fs.lstatSync(path);
    assert.equal(file.mode & 0o7777, 0o600);
    assert.equal(file.nlink, 1);
    assert.match(reservationLlmFingerprint(DB, fs, crypto, path, kind), /^[a-f0-9]{64}$/);
  }
  assert.deepEqual(fs.readdirSync(directory).sort(), [...core, ...llmFiles].sort());
  assert.deepEqual(coreHashes(), hashes);
  assert.deepEqual(paths.map(snapshot), before);
  assert.deepEqual(
    core.map((name) => fs.readFileSync(join(seeded, name))),
    before.map((file) => file.content),
  );

  const allPaths = [...paths, ...llmFiles.map((name) => join(directory, name))];
  const initialized = allPaths.map(snapshot);
  assert.throws(() => initializeB0LlmStores({ directory, selection: config() }), present);
  assert.deepEqual(allPaths.map(snapshot), initialized);
});

test('uses the explicit shared $10 lifetime cap and ignores ambient quota configuration', (t) => {
  const directory = scratch(t),
    selection = config();
  const key = 'LLM_QUOTA_LIFETIME_USER_COST_MICROS';
  selection.environment[key] = selection.openai.environment[key] = '10000000';
  const previous = process.env.LLM_QUOTA_ENABLED;
  process.env.LLM_QUOTA_ENABLED = 'false';
  try {
    const proof = initializeB0LlmStores({ directory, selection });
    assert.equal(proof.lifetimeUserCostMicros, 10_000_000);
    assert.deepEqual(verifyB0LlmStores({ directory }), emptyProof);
  } finally {
    if (previous === undefined) {
      delete process.env.LLM_QUOTA_ENABLED;
    } else {
      process.env.LLM_QUOTA_ENABLED = previous;
    }
  }
});

for (const [label, change] of [
  [
    'shared quota drift',
    (selection) => {
      selection.openai.environment.LLM_QUOTA_LIFETIME_USER_COST_MICROS = '10000000';
    },
  ],
  [
    'missing explicit rate',
    (selection) => {
      delete selection.environment.MODULEAPI_INPUT_PRICE_MICROS_PER_MILLION;
    },
  ],
  [
    'unknown input field',
    (selection) => {
      selection.environment.MODULE_API_KEY = 'synthetic-forbidden';
    },
  ],
]) {
  test(`invalid descriptor (${label}) leaves both targets absent`, (t) => {
    const directory = scratch(t),
      selection = config();
    change(selection);
    assert.throws(() => initializeB0LlmStores({ directory, selection }), {
      code: 'B0_LLM_CONFIGURATION_INVALID',
    });
    assert.deepEqual(fs.readdirSync(directory), []);
  });
}

for (const name of llmFiles) {
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    test(`refuses existing ${name}${suffix}, including a dangling link`, (t) => {
      const directory = scratch(t);
      const target = join(directory, name + suffix);
      fs.symlinkSync('nonexistent-fixture', target);
      assert.throws(() => initializeB0LlmStores({ directory, selection: config() }), present);
      assert.deepEqual(fs.readdirSync(directory), [name + suffix]);
      assert.equal(fs.readlinkSync(target), 'nonexistent-fixture');
    });
  }
}

test('refuses a directory at a destination and preserves its contents', (t) => {
  const directory = scratch(t);
  const occupied = join(directory, quota);
  fs.mkdirSync(occupied);
  fs.writeFileSync(join(occupied, 'sentinel'), 'populated directory');
  assert.throws(() => initializeB0LlmStores({ directory, selection: config() }), present);
  assert.deepEqual(fs.readdirSync(directory), [quota]);
  assert.equal(fs.readFileSync(join(occupied, 'sentinel'), 'utf8'), 'populated directory');
});

test('requires a canonical private scratch directory below TMPDIR', (t) => {
  const directory = scratch(t);
  const target = join(directory, 'target'),
    alias = join(directory, 'alias');
  fs.mkdirSync(target, { mode: 0o700 });
  fs.symlinkSync(target, alias);
  fs.chmodSync(directory, 0o755);
  for (const path of [alias, directory, fs.realpathSync(tmpdir())]) {
    assert.throws(() => initializeB0LlmStores({ directory: path, selection: config() }), {
      code: 'B0_LLM_SCRATCH_REQUIRED',
    });
    assert.throws(() => verifyB0LlmStores({ directory: path }), { code: 'B0_LLM_SCRATCH_REQUIRED' });
  }
  assert.deepEqual(fs.readdirSync(target), []);
});

test('a late quota-file collision preserves that file and removes only the newly linked history', (t) => {
  const directory = scratch(t),
    quotaPath = join(directory, quota);
  const link = fs.linkSync;
  const links = t.mock.method(fs, 'linkSync', (staged, path) => {
    if (path === quotaPath) {
      fs.writeFileSync(path, 'competing file', { flag: 'wx', mode: 0o600 });
    }

    link(staged, path);
  });
  assert.throws(() => initializeB0LlmStores({ directory, selection: config() }), present);
  assert.equal(links.mock.callCount(), 2);
  assert.equal(fs.readFileSync(quotaPath, 'utf8'), 'competing file');
  assert.deepEqual(fs.readdirSync(directory), [quota]);
});

test('a late sidecar blocks the second link and is left intact', (t) => {
  const directory = scratch(t),
    sidecar = quota + '-journal';
  const link = fs.linkSync;
  const links = t.mock.method(fs, 'linkSync', (staged, path) => {
    link(staged, path);
    fs.symlinkSync('late-orphan', join(directory, sidecar));
  });
  assert.throws(() => initializeB0LlmStores({ directory, selection: config() }), present);
  assert.equal(links.mock.callCount(), 1);
  assert.equal(fs.readlinkSync(join(directory, sidecar)), 'late-orphan');
  assert.deepEqual(fs.readdirSync(directory), [sidecar]);
});

test('competing initializer processes leave one qualified pair and no staging directories', async (t) => {
  const directory = scratch(t);
  const program = `
    import { initializeB0LlmStores } from './scripts/deploy-moduleapi-bootstrap-stores.mjs';
    import { syntheticModuleApiDeployment } from './scripts/moduleapi-source.fixture.mjs';
    try {
      initializeB0LlmStores({ directory: process.argv[1], selection: syntheticModuleApiDeployment('gpt-6-luna') });
      process.stdout.write('qualified');
    } catch (error) {
      process.stdout.write(error.code ?? 'unexpected');
    }
  `;
  const exec = promisify(execFile);
  const run = () =>
    exec(process.execPath, ['--input-type=module', '-e', program, directory], {
      cwd: fileURLToPath(new URL('../', import.meta.url)),
      env: { PATH: '/usr/bin:/bin', TMPDIR: fs.realpathSync(tmpdir()) },
      encoding: 'utf8',
      timeout: 45_000,
      killSignal: 'SIGKILL',
    });
  const replies = await Promise.all([run(), run()]);
  assert.deepEqual(replies.map((result) => result.stdout).sort(), [present.code, 'qualified']);
  assert.deepEqual(fs.readdirSync(directory).sort(), llmFiles);
  assert.deepEqual(verifyB0LlmStores({ directory }), emptyProof);
});

test('read-only qualification rejects populated, malformed or legacy stores without changing their copies', async (t) => {
  const seeded = scratch(t);
  initializeB0LlmStores({ directory: seeded, selection: config() });
  for (const [label, name, sql] of [
    ['History v4', history, 'PRAGMA user_version=4'],
    ['wrong History application ID', history, 'PRAGMA application_id=0'],
    ['wrong Quota application ID', quota, 'PRAGMA application_id=0'],
    ['unknown Quota version', quota, 'PRAGMA user_version=2'],
    ['unexpected History table', history, 'CREATE TABLE unexpected(id INTEGER) STRICT'],
    ['unexpected History index', history, 'CREATE INDEX unexpected ON history_head(epoch)'],
    [
      'unexpected summary trigger',
      history,
      'CREATE TRIGGER unexpected AFTER INSERT ON llm_summary BEGIN SELECT 1; END',
    ],
    ['unexpected Quota view', quota, 'CREATE VIEW unexpected AS SELECT clock FROM quota_meta'],
    [
      'Quota index with wrong columns',
      quota,
      'DROP INDEX quota_cleanup; CREATE INDEX quota_cleanup ON quota_attempt(window,state)',
    ],
    [
      'History metadata without its CHECK constraint',
      history,
      `
      DROP TABLE history_meta;
      CREATE TABLE history_meta(id INTEGER PRIMARY KEY,incarnation TEXT NOT NULL) STRICT;
      INSERT INTO history_meta VALUES(1,'00000000-0000-4000-8000-000000000001')`,
    ],
    ['history head', history, "INSERT INTO history_head VALUES('fixture','fixture',0,'{}','fixture')"],
    [
      'completion reservation',
      history,
      "PRAGMA foreign_keys=OFF; INSERT INTO history_completion_space VALUES('fixture',zeroblob(102400))",
    ],
    ['v5 summary row', history, "INSERT INTO llm_summary VALUES(printf('%064d',0),'{}',printf('%064d',0))"],
    [
      'invalid incarnation',
      history,
      "UPDATE history_meta SET incarnation='00000000-0000-0000-0000-000000000001'",
    ],
    ['missing History metadata', history, 'DELETE FROM history_meta'],
    [
      'recorded quota attempt',
      quota,
      `
      INSERT INTO quota_attempt VALUES('id','user','scan','report','policy','request','quota',
        0,1,'settled',1,1,1,1,1,1,NULL)`,
    ],
    ['nonzero quota clock', quota, 'UPDATE quota_meta SET clock=1'],
    ['WAL-mode Quota header without sidecars', quota, 'PRAGMA journal_mode=WAL'],
  ]) {
    await t.test(label, (sub) => {
      const directory = scratch(sub);
      copyStores(seeded, directory);
      edit(join(directory, name), sql);
      const paths = llmFiles.map((file) => join(directory, file)),
        before = paths.map(snapshot);
      assert.throws(() => verifyB0LlmStores({ directory }), invalid);
      assert.deepEqual(paths.map(snapshot), before);
      assert.deepEqual(fs.readdirSync(directory).sort(), llmFiles);
    });
  }
});

test('read-only qualification rejects incomplete or unsafe files', async (t) => {
  const seeded = scratch(t);
  initializeB0LlmStores({ directory: seeded, selection: config() });
  for (const [label, mutate] of [
    ['missing quota', (path) => fs.unlinkSync(path)],
    ['loose permissions', (path) => fs.chmodSync(path, 0o644)],
    ['hard link', (path) => fs.linkSync(path, path + '.link')],
    ['dangling sidecar', (path) => fs.symlinkSync('missing-fixture', path + '-wal')],
  ]) {
    await t.test(label, (sub) => {
      const directory = scratch(sub);
      copyStores(seeded, directory);
      mutate(join(directory, quota));
      const names = fs.readdirSync(directory);
      assert.throws(() => verifyB0LlmStores({ directory }), invalid);
      assert.deepEqual(fs.readdirSync(directory), names);
    });
  }
});

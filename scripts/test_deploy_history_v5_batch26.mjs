// Offline batch26 acceptance: only isolated temporary SQLite and simulated engine transport.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as crypto from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { parseArgs } from './deploy.mjs';
import * as programs from './public-llm-stand.mjs';
import { qualifyAdapterHistoryMigration, assertFourStoreTransition } from './deploy-adapter.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const API = join(ROOT, 'server/api');
const DB = createRequire(join(API, 'package.json'))('better-sqlite3');
const roles = {
  auth: 'core/auth.sqlite',
  ledger: 'core/ledger.sqlite',
  history: 'llm/auth.sqlite',
  quota: 'llm/ledger.sqlite',
};
function temporary(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'history-v5-batch26-')));
  fs.chmodSync(dir, 0o700);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  return dir;
}

function sql(path, action) {
  const db = new DB(path);
  try {
    return typeof action === 'string' ? db.exec(action) : action(db);
  } finally {
    db.close();
  }
}

function child(code, input) {
  return spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
    cwd: API,
    env: { PATH: '/usr/bin:/bin' },
    input: JSON.stringify(input),
    encoding: 'utf8',
    timeout: 20000,
    maxBuffer: 65536,
  });
}

function success(result) {
  assert.equal(result.error, undefined);
  assert.equal(result.signal, null);
  assert.equal(result.status, 0, result.stderr);
}

const seedCode = `import fs from 'node:fs';import Database from 'better-sqlite3';import {randomUUID} from 'node:crypto';
import {HistoryStore} from './src/llm/history-store.ts';import {reportBinding,hashValue} from './src/llm/history-contract.ts';
import {SUMMARY_STORAGE,summaryRecordHash} from './src/llm/summary-record.ts';import {validateReply} from './src/llm/response.ts';
import {policyFromEnvironment} from './src/llm/policy.ts';import {fixtureEnv,fixtureReport,reply} from './src/llm/tests/fixtures.ts';
import {PUBLIC_IMAGE_PROFILE} from './src/oci/public-image-policy.ts';
const {path,opaque=true}=JSON.parse(fs.readFileSync(0,'utf8'));const store=new HistoryStore(path,true);
const owner='a'.repeat(32),report={...fixtureReport,profile:PUBLIC_IMAGE_PROFILE,findingCounts:{byCheck:{vuln:1,secret:null,sbom:null,config:null},bySeverity:{LOW:1}}};
const policy=policyFromEnvironment({...fixtureEnv,LLM_FREE_ONLY:'true',LLM_MODEL:'dots-studio/dots-3-note-preview:free',LLM_PROVIDER_ALLOWLIST:'atlas-cloud/fp8',LLM_RETENTION:'no-training',LLM_REQUEST_BUDGET_USD:'0',LLM_INPUT_PRICE_PER_MILLION_USD:'0',LLM_OUTPUT_PRICE_PER_MILLION_USD:'0',LLM_REQUEST_PRICE_USD:'0'});
const value={...validateReply(reply(report),report,true),findingCount:report.findingCount,coverage:report.coverage,findingCounts:report.findingCounts,contextSelection:{totalFindings:1,selectedFindings:1,omittedFindings:0,strategy:'all-critical-and-unknown-then-severity',selectedFindingIds:[report.findings[0].findingId]}};
const head=store.snapshot(owner,report.scanId);const decided=store.decision(owner,report.scanId,head.epoch,head.revision,{id:randomUUID(),mutationId:randomUUID(),kind:'user-decision',text:'Сохранить решение.',report:reportBinding(report),sources:[]});
const id=randomUUID();store.begin(owner,report.scanId,decided.epoch,decided.revision,{id,mutationId:randomUUID(),state:'pending',question:'Сохранить вопрос.',report:reportBinding(report),createdAt:Date.now(),inputHash:'f'.repeat(64),consentPolicyVersion:policy.version,requestHash:'e'.repeat(64)},{id,sessionId:'b'.repeat(32),generation:1,accessIncarnation:'c'.repeat(32),policyVersion:policy.version,deadline:Date.now()-1,requestHash:'e'.repeat(64)});
store.close();const db=new Database(path);db.pragma('user_version=4');
const insert=db.prepare('INSERT INTO llm_summary(rowid,scope,content,content_hash) VALUES(?,?,?,?)');
for(const [n,padding]of [[17,0],[91,4096]]){const scope=hashValue([owner,n===17?report.scanId:randomUUID()]);const content=JSON.stringify({version:SUMMARY_STORAGE.version,policyVersion:policy.version,value})+' '.repeat(padding);insert.run(n,scope,content,summaryRecordHash(scope,content));}
if(opaque)db.exec("CREATE TABLE opaque(i INTEGER,r REAL,t TEXT,b BLOB,n);INSERT INTO opaque(rowid,i,r,t,b,n)VALUES(47,9007199254740993,1.25,'01',X'0001ff80',NULL)");db.close();fs.chmodSync(path,0o600);`;
function seed(t, { settled = false, opaque = true } = {}) {
  const dir = temporary(t),
    native = join(dir, 'llm-history.sqlite');
  success(child(seedCode, { path: native, opaque }));

  if (settled) {
    success(
      child(
        `import fs from 'node:fs';import {HistoryStore} from './src/llm/history-store.ts';const {path}=JSON.parse(fs.readFileSync(0,'utf8'));const h=new HistoryStore(path);h.recoverExpired();h.close();`,
        { path: native },
      ),
    );
  }

  const b0 = join(dir, 'B0');
  for (const group of ['core', 'llm']) {
    fs.mkdirSync(join(b0, group), { recursive: true, mode: 0o700 });
  }
  fs.copyFileSync(native, join(b0, roles.history));
  for (const role of ['auth', 'ledger', 'quota']) {
    const path = join(b0, roles[role]);
    sql(
      path,
      `PRAGMA application_id=${role === 'quota' ? 1145655601 : 0}; PRAGMA user_version=${role === 'auth' ? 0 : role === 'ledger' ? 15 : 1};
      CREATE TABLE retained(id INTEGER PRIMARY KEY, state TEXT, liability INTEGER, receipt BLOB, optional TEXT);
      INSERT INTO retained VALUES(17,'unknown',9007199254740993,X'00ff80',NULL);
      INSERT INTO retained VALUES(91,'reserved',73,X'010203','  retained  ');`,
    );
    fs.chmodSync(path, 0o600);
  }

  return { dir, native, b0 };
}

// Deliberately independent of production fingerprint/migrator/decoder. Preserve
// SQLite type tags, bigint precision, rowid, every table and exact schema SQL.
export function independentStore(path) {
  const db = new DB(path, { readonly: true, fileMustExist: true });
  try {
    db.defaultSafeIntegers(true);
    db.pragma('query_only=ON');
    db.exec('BEGIN');
    assert.equal(db.pragma('quick_check', { simple: true }), 'ok');
    const schema = db
      .prepare('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name,tbl_name,sql')
      .raw()
      .all();
    const typed = (value) =>
      value === null
        ? ['null']
        : Buffer.isBuffer(value)
          ? ['blob', value.toString('hex')]
          : typeof value === 'bigint'
            ? ['integer', String(value)]
            : [typeof value, value];
    const tables = schema
      .filter((row) => row[0] === 'table')
      .map(([, name]) => {
        const quoted = '"' + name.replaceAll('"', '""') + '"';

        return [
          name,
          db
            .prepare(`SELECT rowid,* FROM ${quoted} ORDER BY rowid`)
            .raw()
            .all()
            .map((row) => row.map(typed)),
        ];
      });
    const result = {
      application: db.pragma('application_id', { simple: true }),
      version: db.pragma('user_version', { simple: true }),
      schema,
      tables,
    };
    db.exec('ROLLBACK');

    return result;
  } finally {
    db.close();
  }
}
function independentFour(dir) {
  return Object.fromEntries(
    Object.entries(roles).map(([role, path]) => [role, independentStore(join(dir, path))]),
  );
}

function expectedTransition(before) {
  const expected = structuredClone(before);
  assert.equal(expected.history.version, 4n);
  expected.history.version = 5n;

  return expected;
}

function migrate(path) {
  return child(
    `import fs from 'node:fs';import {HistoryStore} from './src/llm/history-store.ts';const config=JSON.parse(fs.readFileSync(0,'utf8'));if(typeof HistoryStore.migrateSummaryReservations!=='function')throw Error('MISSING_STATIC_V5_MIGRATOR');await HistoryStore.migrateSummaryReservations(config);`,
    { path },
  );
}

function pair(t, { settled = false } = {}) {
  const f = seed(t, { opaque: false, settled }),
    afterDirectory = join(f.dir, 'B1');
  fs.cpSync(f.b0, afterDirectory, { recursive: true });
  fs.copyFileSync(join(afterDirectory, roles.history), f.native);
  success(migrate(f.native));
  fs.copyFileSync(f.native, join(afterDirectory, roles.history));

  return { ...f, beforeDirectory: f.b0, afterDirectory };
}

test('batch26 separate explicit history CLI consent is not auth consent', () => {
  const history = parseArgs(['app', '--services', 'web,api', '--migrate-history-v4-to-v5']);
  assert.equal(history.migrateHistoryV4ToV5, true);
  assert.equal(history.migrate, false);
  const auth = parseArgs(['app', '--services', 'web,api', '--migrate']);
  assert.equal(auth.migrate, true);
  assert.equal(auth.migrateHistoryV4ToV5, false);
  assert.equal(parseArgs(['app', '--services', 'web,api']).migrateHistoryV4ToV5, false);
});
for (const args of [
  ['web', '--migrate-history-v4-to-v5'],
  ['status', '--migrate-history-v4-to-v5'],
  ['app', '--services', 'web,api', '--migrate', '--migrate-history-v4-to-v5'],
  [
    'app',
    '--services',
    'web,api,worker,egress,llm-egress,openai-egress',
    '--upgrade-operations',
    '--migrate-history-v4-to-v5',
  ],
]) {
  test(`batch26 rejects combined/inapplicable consent ${args.join(' ')}`, () =>
    assert.throws(() => parseArgs(args)));
}

test('batch26 real populated v4 constructor is passive including expired pending/padding', (t) => {
  const f = seed(t),
    before = independentStore(f.native);
  success(
    child(
      `import fs from 'node:fs';import {HistoryStore} from './src/llm/history-store.ts';const {path}=JSON.parse(fs.readFileSync(0,'utf8'));for(let n=0;n<2;n++){const h=new HistoryStore(path,false);h.close();}`,
      { path: f.native },
    ),
  );
  assert.deepEqual(independentStore(f.native), before);
  assert.ok(before.tables.find(([name]) => name === 'history_completion_space')[1].length > 0);
  assert.equal(before.tables.find(([name]) => name === 'llm_summary')[1].length, 2);
});
test('batch26 actual static migration exactly matches independent header-only expected copy; valid5 noop', (t) => {
  const f = pair(t),
    before = independentFour(f.beforeDirectory),
    after = independentFour(f.afterDirectory);
  assert.deepEqual(after, expectedTransition(before));
  assert.notDeepEqual(after, before, 'normal fingerprints must retain the version fence');
  const expected = join(f.dir, 'expected.sqlite');
  fs.copyFileSync(join(f.beforeDirectory, roles.history), expected);
  sql(expected, 'PRAGMA user_version=5');
  assert.deepEqual(independentStore(f.native), independentStore(expected));
  const bytes = fs.readFileSync(f.native);
  success(migrate(f.native));
  assert.deepEqual(independentStore(f.native), after.history);
  assert.deepEqual(fs.readFileSync(f.native), bytes);
});
for (const [name, change] of [
  ['v3', 'PRAGMA user_version=3'],
  ['unknown version', 'PRAGMA user_version=6'],
  ['wrong application', 'PRAGMA application_id=17'],
  ['bad summary hash', "UPDATE llm_summary SET content_hash='" + 'f'.repeat(64) + "'"],
  ['malformed summary', "UPDATE llm_summary SET content='{}'"],
  ['bad history revision', 'UPDATE history_head SET revision=revision+1'],
  ['bad incarnation', "UPDATE history_meta SET incarnation='not-a-uuid'"],
  ['missing completion allocation', 'DELETE FROM history_completion_space'],
]) {
  test(`batch26 static migration refuses ${name} without mutation`, (t) => {
    const f = seed(t, { opaque: false });
    sql(f.native, change);
    const before = independentStore(f.native),
      bytes = fs.readFileSync(f.native);
    const result = migrate(f.native);
    assert.notEqual(result.status, 0);
    assert.equal(result.signal, null);
    assert.doesNotMatch(
      result.stderr,
      /MISSING_STATIC_V5_MIGRATOR/,
      'refusal must exercise implemented validation, not a missing API',
    );
    assert.deepEqual(independentStore(f.native), before);
    assert.deepEqual(fs.readFileSync(f.native), bytes);
  });
}
test('batch26 missing authority is refused, not initialized', (t) => {
  const path = join(temporary(t), 'llm-history.sqlite'),
    result = migrate(path);
  assert.notEqual(result.status, 0);
  assert.doesNotMatch(result.stderr, /MISSING_STATIC_V5_MIGRATOR/);
  assert.equal(fs.existsSync(path), false);
});

const tamperCases = [
  ['history rowid', 'history', 'UPDATE llm_summary SET rowid=rowid+1'],
  ['head rowid', 'history', 'UPDATE history_head SET rowid=rowid+1'],
  ['padding BLOB', 'history', 'UPDATE history_completion_space SET padding=zeroblob(102400)'],
  ['summary whitespace', 'history', "UPDATE llm_summary SET content=content||' '"],
  ['summary checksum', 'history', "UPDATE llm_summary SET content_hash='" + 'c'.repeat(64) + "'"],
  ['head revision', 'history', 'UPDATE history_head SET revision=revision+1'],
  ['lineage', 'history', "UPDATE history_meta SET incarnation='00000000-0000-4000-8000-000000000002'"],
  ['opaque integer type', 'history', 'UPDATE opaque SET n=0'],
  ['opaque text type', 'history', "UPDATE opaque SET n='0'"],
  ['opaque blob', 'history', "UPDATE opaque SET b=X'0001ff81'"],
  ['opaque rowid', 'history', 'UPDATE opaque SET rowid=48'],
  ['schema SQL', 'history', 'CREATE INDEX opaque_extra ON opaque(t)'],
  ...['auth', 'ledger', 'quota'].flatMap((role) => [
    [role + ' liability', role, 'UPDATE retained SET liability=liability+1'],
    [role + ' receipt', role, "UPDATE retained SET receipt=X'00ff81'"],
    [role + ' rowid', role, 'UPDATE retained SET id=id+1'],
    [role + ' null type', role, "UPDATE retained SET optional='' WHERE optional IS NULL"],
    [role + ' header', role, 'PRAGMA user_version=99'],
  ]),
];
for (const [name, role, change] of tamperCases) {
  test(`batch26 independent oracle detects ${name}`, (t) => {
    const f = seed(t),
      b1 = join(f.dir, 'tampered');
    fs.cpSync(f.b0, b1, { recursive: true });
    sql(join(b1, roles.history), 'PRAGMA user_version=5');

    // Give padding a nonzero byte so zeroing it is a real mutation.
    if (name === 'padding BLOB') {
      for (const dir of [f.b0, b1]) {
        sql(
          join(dir, roles.history),
          "UPDATE history_completion_space SET padding=CAST(X'01'||zeroblob(102399) AS BLOB)",
        );
      }
    }

    const expected = expectedTransition(independentFour(f.b0));
    sql(join(b1, roles[role]), change);
    assert.notDeepEqual(independentFour(b1), expected);
  });
}

test('batch26 candidate helper args expose exact purpose/network/image/mount/env boundary', () => {
  const image = 'sha256:' + 'a'.repeat(64),
    name = 'dip-public-images-llm-' + 'b'.repeat(32) + '-migrate-history-v4-to-v5';
  const args = programs.reservationPublicLlmHelperArguments(name, image, 'migrate-history-v4-to-v5');
  assert.ok(args.includes('org.diplom.recovery-purpose=migrate-history-v4-to-v5'));
  assert.equal(args[args.indexOf('--network') + 1], 'none');
  assert.ok(args.includes('--read-only'));
  assert.equal(args.filter((x) => x === image).length, 1);
  assert.equal(args.at(-1), programs.PUBLIC_LLM_RESERVATION_MIGRATE_PROGRAM);
  assert.deepEqual(
    args.filter((_, i) => args[i - 1] === '--env'),
    ['TMPDIR=/backup'],
  );
  const mounts = args.filter((_, i) => args[i - 1] === '--mount');
  assert.equal(mounts.length, 2);
  assert.ok(mounts.includes('type=volume,src=dip-public-images_auth_accounts,dst=/auth,volume-nocopy'));
  assert.ok(
    mounts.includes('type=volume,src=dip-public-images_scan_ledger,dst=/data,readonly,volume-nocopy'),
  );
  assert.throws(() => programs.reservationPublicLlmHelperArguments(name, image, 'backup'));
  assert.throws(() =>
    programs.reservationPublicLlmHelperArguments(name, 'mutable:latest', 'migrate-history-v4-to-v5'),
  );
  assert.throws(() =>
    programs.reservationPublicLlmHelperArguments(
      name.replace('migrate-history-v4-to-v5', 'fenced'),
      image,
      'migrate-history-v4-to-v5',
    ),
  );
});
test('batch26 validated5 noop refuses corrupt rows, never bypasses validation', (t) => {
  const f = pair(t);
  sql(f.native, "UPDATE llm_summary SET content='{}'");
  const before = independentStore(f.native),
    bytes = fs.readFileSync(f.native);
  assert.notEqual(migrate(f.native).status, 0);
  assert.deepEqual(independentStore(f.native), before);
  assert.deepEqual(fs.readFileSync(f.native), bytes);
});
test('batch26 production verifier and v5 helper must be distinct from historical3→4 programs', () => {
  assert.equal(typeof programs.verifyHistoryReservationMigration, 'function');
  assert.equal(typeof programs.PUBLIC_LLM_RESERVATION_MIGRATE_PROGRAM, 'string');
  assert.notEqual(
    programs.PUBLIC_LLM_RESERVATION_MIGRATE_PROGRAM,
    programs.PUBLIC_LLM_SUMMARY_MIGRATE_PROGRAM,
  );
  assert.match(programs.PUBLIC_LLM_SUMMARY_MIGRATE_PROGRAM, /migrateSummarySchema/);
});
test('batch26 mapped actual v5 migration helper preserves populated authority and refuses fresh replay receipt', (t) => {
  const f = seed(t, { opaque: false }),
    backup = join(f.dir, 'helper-backup');
  fs.mkdirSync(backup, { mode: 0o700 });
  fs.copyFileSync(join(f.b0, roles.quota), join(f.dir, 'llm-usage.sqlite'));
  const before = independentStore(f.native),
    quota = fs.readFileSync(join(f.dir, 'llm-usage.sqlite'));
  const code = programs.PUBLIC_LLM_RESERVATION_MIGRATE_PROGRAM.replaceAll('/auth', f.dir)
    .replaceAll('/backup', backup)
    .replace("process.on('SIGTERM',()=>process.exit(0));", '')
    .replace('setTimeout(()=>process.exit(73),300000);', '');
  success(child(code, {}));
  const expected = structuredClone(before);
  expected.version = 5n;
  assert.deepEqual(independentStore(f.native), expected);
  assert.deepEqual(fs.readFileSync(join(f.dir, 'llm-usage.sqlite')), quota);
  assert.deepEqual(JSON.parse(fs.readFileSync(join(backup, 'ready.json'), 'utf8')), {
    ready: true,
    migration: 'history-reservations-v4-to-v5',
    from: 4,
    to: 5,
  });
  const bytes = fs.readFileSync(f.native);
  const replay = child(code, {});
  assert.equal(replay.status, 70);
  assert.deepEqual(fs.readFileSync(f.native), bytes);
});
for (const consent of [
  [],
  ['--migrate'],
  ['--migrate-history-v4-to-v5', '--initialize'],
  ['--migrate-history-v4-to-v5'],
]) {
  test('batch26 actual mapped operator CLI exact action ' + JSON.stringify(consent), (t) => {
    const f = seed(t, { opaque: false }),
      before = independentStore(f.native);
    const code = fs
      .readFileSync(join(API, 'src/llm/history-init.ts'), 'utf8')
      .replace("'./history-store.js'", "'./src/llm/history-store.ts'")
      .replace("'./history-runtime.js'", "'./src/llm/history-runtime.ts'")
      .replaceAll('/auth/llm-history.sqlite', f.native);
    const result = child(
      'process.argv=' + JSON.stringify([process.execPath, 'history-init.ts', ...consent]) + ';\n' + code,
      {},
    );
    const authorized = consent.length === 1 && consent[0] === '--migrate-history-v4-to-v5';
    assert.equal(result.status, authorized ? 0 : 1, result.stderr);
    const expected = structuredClone(before);

    if (authorized) {
      expected.version = 5n;
    }

    assert.deepEqual(independentStore(f.native), expected);
  });
}
function productionSnapshot(directory) {
  const fp = (role) => programs.reservationLlmFingerprint(DB, fs, crypto, join(directory, roles[role]), role);

  return {
    historyVersion: Number(independentStore(join(directory, roles.history)).version),
    core: { auth: { logicalSha256: fp('auth') }, ledger: { logicalSha256: fp('ledger') } },
    llm: { history: fp('history'), quota: fp('quota') },
  };
}

function oraclePair(t) {
  // Generic proof covers every table; migrator separately refuses extra schema.
  const f = seed(t, { settled: true }),
    afterDirectory = join(f.dir, 'oracle-B1');
  fs.cpSync(f.b0, afterDirectory, { recursive: true });
  sql(join(afterDirectory, roles.history), 'PRAGMA user_version=5');

  return {
    DB,
    beforeDirectory: f.b0,
    afterDirectory,
    before: productionSnapshot(f.b0),
    after: productionSnapshot(afterDirectory),
  };
}

test('batch26 real migrated populated copies earn branded four-store proof; copied proof is forged', (t) => {
  const f = pair(t, { settled: true }),
    p = {
      DB,
      beforeDirectory: f.beforeDirectory,
      afterDirectory: f.afterDirectory,
      before: productionSnapshot(f.beforeDirectory),
      after: productionSnapshot(f.afterDirectory),
    };
  const proof = qualifyAdapterHistoryMigration(p);
  assert.equal(proof.migration, 'history-reservations-v4-to-v5');
  assert.equal(proof.allRowsPreserved, true);
  assert.doesNotThrow(() => assertFourStoreTransition(p.before, p.after, null, proof));
  assert.throws(() => assertFourStoreTransition(p.before, p.after, null, { ...proof }));
  assert.throws(() => assertFourStoreTransition(p.before, p.after, null, { preserved: true }));
  assert.doesNotThrow(() => assertFourStoreTransition(p.after, p.after));
  assert.throws(() => assertFourStoreTransition(p.after, p.before, null, proof), 'no downgrade proof');
  assert.throws(() => assertFourStoreTransition(p.after, p.after, null, proof), 'not a later-state waiver');
});
for (const [name, role, change] of tamperCases) {
  test('batch26 production verifier rejects ' + name + ' with refreshed receipts', (t) => {
    const p = oraclePair(t);
    sql(
      join(p.afterDirectory, roles[role]),
      name === 'padding BLOB'
        ? 'INSERT INTO history_completion_space SELECT scope,zeroblob(102400) FROM history_head'
        : change,
    );
    try {
      p.after = productionSnapshot(p.afterDirectory);
    } catch {}
    assert.throws(() => qualifyAdapterHistoryMigration(p));
  });
}
for (const version of [3, 4, 6]) {
  test('batch26 production transition rejects target version ' + version, (t) => {
    const p = oraclePair(t);
    sql(join(p.afterDirectory, roles.history), 'PRAGMA user_version=' + version);
    try {
      p.after = productionSnapshot(p.afterDirectory);
    } catch {}
    assert.throws(() => qualifyAdapterHistoryMigration(p));
  });
}
test('batch26 baseline pending chat makes deployment proof HOLD, not implicit recovery', (t) => {
  const f = seed(t, { opaque: false }),
    before = independentStore(join(f.b0, roles.history));
  assert.throws(() => productionSnapshot(f.b0));
  assert.deepEqual(independentStore(join(f.b0, roles.history)), before);
});
test('batch26 migration refuses busy write transaction without mutation', (t) => {
  const f = seed(t, { opaque: false }),
    before = independentStore(f.native);
  const db = new DB(f.native);
  try {
    db.exec('BEGIN IMMEDIATE');
    const result = migrate(f.native);
    assert.notEqual(result.status, 0);
    assert.equal(result.signal, null);
    db.exec('ROLLBACK');
  } finally {
    db.close();
  }
  assert.deepEqual(independentStore(f.native), before);
});
test('batch26 unknown schema is not repaired by static migrator', (t) => {
  const f = seed(t),
    before = independentStore(f.native);
  assert.notEqual(migrate(f.native).status, 0);
  assert.deepEqual(independentStore(f.native), before);
});
for (const phase of ['before-commit', 'after-commit']) {
  test(
    'batch26 actual migrator subprocess SIGKILL ' + phase + ' retains exact permitted version/rows',
    (t) => {
      const f = seed(t, { opaque: false }),
        before = independentStore(f.native);
      const result = child(
        `import fs from 'node:fs';import {syncBuiltinESMExports} from 'node:module';import Database from 'better-sqlite3';const {path,phase}=JSON.parse(fs.readFileSync(0,'utf8'));
    if(phase==='before-commit'){const pragma=Database.prototype.pragma;Database.prototype.pragma=function(source,...args){const value=pragma.call(this,source,...args);if(/^user_version\\s*=\\s*5$/.test(source))process.kill(process.pid,'SIGKILL');return value;};}
    else{fs.fsyncSync=function(){process.kill(process.pid,'SIGKILL');};syncBuiltinESMExports();}
    const {HistoryStore}=await import('./src/llm/history-store.ts');HistoryStore.migrateSummaryReservations({path});`,
        { path: f.native, phase },
      );
      assert.equal(result.error, undefined);
      assert.equal(result.signal, 'SIGKILL', 'must reach actual driver/flush boundary');
      // Opening this disposable authority writable permits SQLite hot-journal recovery.
      sql(f.native, 'SELECT count(*) FROM sqlite_master');
      const expected = structuredClone(before);

      if (phase === 'after-commit') {
        expected.version = 5n;
      }

      assert.deepEqual(independentStore(f.native), expected);
      success(
        child(
          `import fs from 'node:fs';import {HistoryStore} from './src/llm/history-store.ts';const {path}=JSON.parse(fs.readFileSync(0,'utf8'));const h=new HistoryStore(path);h.close();`,
          { path: f.native },
        ),
      );
      assert.deepEqual(independentStore(f.native), expected);
    },
  );
}

import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';
import {
  assertFourStoreTransition,
  deployAdapterDiagnostic,
  qualifyAdapterAuthCopy,
} from './deploy-adapter.mjs';
import { runDeployment } from './deploy-core.mjs';
import { adapterFixture } from './moduleapi-slot-transition-fixture.mjs';
import {
  PUBLIC_AUTH_A5_SQL,
  publicAuthSchemaCurrent,
  readPublicLlmBinding,
  reservationLlmFingerprint,
  sealedSnapshotDatabase,
} from './public-llm-stand.mjs';

const DB = createRequire(new URL('../server/api/package.json', import.meta.url))('better-sqlite3');
const SnapshotDB = sealedSnapshotDatabase(DB);
const options = { mode: 'app', services: ['api', 'web'] };
const apply = { ...options, apply: true, migrate: true };
const web = { mode: 'web', services: ['web'] };
const migration = 'auth-a4-to-a5';
const intentName = 'auth-chat-consent-migration-intent.json';
const read = (path) => JSON.parse(fs.readFileSync(path, 'utf8'));
const audit = (f) => join(f.stand, 'deploy-adapter-v1', f.operationNonces.at(-1));
const peers = (f) => Object.fromEntries(f.containers().map((c) => [f.role(c), structuredClone(c)]));
const mutations = (f) =>
  f.calls.filter(
    (c) =>
      c[0] === 'build' ||
      c[0] === 'create' ||
      (c[0] === 'compose' && c.includes('up')) ||
      (c[0] === 'image' && !['inspect', 'ls'].includes(c[1])) ||
      (c[0] === 'container' && ['start', 'stop', 'rm'].includes(c[1])),
  );
const check = (f, result, ok = true) =>
  assert.equal(result.ok, ok, JSON.stringify({ result, diagnostics: f.diagnostics, events: f.events }));
const expectCode = (work, code) =>
  assert.rejects(work, (error) => deployAdapterDiagnostic(error).code === code);
const fixture = (t, extra) =>
  adapterFixture(t, { candidateAuthVersion: 5, sourceAuthVersion: 4, installModuleApi: false, ...extra });

function open(path, work, Database = DB) {
  const db = new Database(path, { fileMustExist: true, readonly: Database === SnapshotDB });
  try {
    return work(db);
  } finally {
    db.close();
  }
}

function authState(path, Database) {
  return open(
    path,
    (db) => {
      const schema = db
        .prepare('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name')
        .raw()
        .all();

      return {
        version: publicAuthSchemaCurrent(db),
        schema: schema.filter((row) => row[2] !== 'account_chat_consent'),
        consent: schema.filter((row) => row[2] === 'account_chat_consent'),
        rows: Object.fromEntries(
          schema
            .filter((row) => row[0] === 'table')
            .map(([, name]) => [
              name,
              db.prepare(`SELECT rowid,* FROM "${name}" ORDER BY rowid`).safeIntegers().raw().all(),
            ]),
        ),
      };
    },
    Database,
  );
}

const grant = 'a'.repeat(64),
  grantRevision = 'b'.repeat(32),
  revokedRevision = 'c'.repeat(32);
function insertConsent(db, policyVersion, revision, userOffset = 0) {
  db.pragma('foreign_keys=ON');
  db.prepare(
    `INSERT INTO account_chat_consent(user_id,policy_version,revision)
    VALUES ((SELECT id FROM users ORDER BY email LIMIT 1 OFFSET ?), ?, ?)`,
  ).run(userOffset, policyVersion, revision);
}

test(
  'A4 plan is read-only; A5 intent and four-store preservation precede API and web respectively',
  { timeout: 180000 },
  async (t) => {
    const f = await fixture(t, {
      publishedVersion: 7,
      installModuleApi: true,
      engineHook({ args }) {
        if (args[0] !== 'compose' || !args.includes('up')) {
          return;
        }

        const dir = audit(f),
          path = join(dir, intentName);

        if (!fs.existsSync(path)) {
          assert.equal(read(join(dir, 'qualification.json')).auth.migration, 'none');

          return;
        }

        const intent = read(path);
        assert.equal(intent.nonce, f.operationNonces.at(-1));
        assert.equal(intent.candidateImage, read(args[args.indexOf('-f') + 1]).services.api.image);
        assert.equal(peers(f).web.State.Running, false);

        if (args.at(-1) === 'api') {
          assert.equal(authState(f.paths.auth).version, 4);
        }

        if (args.at(-1) === 'web') {
          assert.equal(read(join(dir, 'preservation.json')).allFourStores, true);
        }
      },
    });
    f.volumes.find((v) => v.Name === 'moduleapi-secrets').Labels = {
      'org.diplom.moduleapi-secret': 'v1',
      'org.diplom.moduleapi-secret.claim': 'e'.repeat(32),
    };
    const beforeAuth = authState(f.paths.auth),
      beforePeers = peers(f);
    const jwt = fs.readFileSync(join(f.stand, 'scan-jwt'));
    assert.equal(beforeAuth.version, 4);
    for (const name of [
      'users',
      'sessions',
      'trusted_sessions',
      'account_report_preferences',
      'user_auth_state',
    ]) {
      assert.equal(beforeAuth.rows[name].length, 2);
    }
    for (const name of ['auth_attempts', 'browser_access', 'password_resets']) {
      assert.ok(beforeAuth.rows[name].length > 0);
    }
    assert.ok(beforeAuth.rows.sessions.some((row) => row.at(-1) !== null));

    const plan = await runDeployment(f.adapter, options);
    check(f, plan);
    assert.equal(plan.authMigration, migration);
    assert.equal(plan.historyVersion, 5);
    assert.deepEqual(plan.interruptedServices, ['api', 'web', 'worker']);
    assert.equal(f.locked(), false);
    assert.equal(fs.existsSync(join(f.stand, 'deploy-adapter-v1')), false);
    await expectCode(f.rawAdapter.prepare(web), 'WEB_BACKEND_AUTH_SCHEMA_UNSUPPORTED');
    const noConsent = await runDeployment(f.adapter, { ...options, apply: true });
    assert.equal(noConsent.code, 'DEPLOY_MIGRATION_REQUIRED');
    assert.equal(noConsent.lock, 'released');
    assert.deepEqual(mutations(f), []);
    f.verifyStores();

    const result = await runDeployment(f.adapter, apply);
    check(f, result);
    assert.equal(result.receipt.authMigration, migration);
    const dir = audit(f);
    const phases = ['fenced', 'before-api', 'after-api'];
    assert.deepEqual(fs.readdirSync(join(dir, 'snapshots')).sort(), [...phases].sort());
    const stores = {
      auth: 'core/auth.sqlite',
      ledger: 'core/ledger.sqlite',
      history: 'llm/auth.sqlite',
      quota: 'llm/ledger.sqlite',
    };
    const pathFor = (phase, kind) => join(dir, 'snapshots', phase, stores[kind]);
    const [before, beforeApi, after] = phases.map((phase) => {
      const proof = read(join(dir, `snapshot-${phase}.json`));
      for (const kind of Object.keys(stores)) {
        assert.equal(
          reservationLlmFingerprint(DB, fs, crypto, pathFor(phase, kind), kind),
          proof.core[kind]?.logicalSha256 ?? proof.llm[kind],
        );
      }

      return proof;
    });
    assert.deepEqual(beforeApi, before);
    assert.deepEqual(authState(pathFor('fenced', 'auth'), SnapshotDB), beforeAuth);
    assert.deepEqual(authState(pathFor('before-api', 'auth'), SnapshotDB), beforeAuth);
    assert.equal(Object.hasOwn(beforeAuth.rows, 'account_chat_consent'), false);
    const upgraded = authState(pathFor('after-api', 'auth'), SnapshotDB);
    assert.equal(upgraded.version, 5);
    assert.deepEqual(upgraded.schema, beforeAuth.schema);
    const { account_chat_consent, ...existing } = upgraded.rows;
    assert.deepEqual(account_chat_consent, []);
    assert.deepEqual(existing, beforeAuth.rows);
    const { auth } = read(join(dir, 'qualification.json'));
    assert.deepEqual(read(join(dir, intentName)), {
      version: 1,
      nonce: f.operationNonces.at(-1),
      migration,
      from: 4,
      to: 5,
      candidateImage: peers(f).api.Image,
      before: beforeApi,
      qualification: auth,
      automaticDatabaseRollback: false,
    });
    assert.deepEqual(read(join(dir, 'published.json')).stores, after);
    assert.equal(read(join(dir, 'published.json')).authMigration, migration);
    assert.equal(f.locked(), false);
    assert.deepEqual(readPublicLlmBinding(f.root), f.publishedSelection);
    assert.deepEqual(fs.readFileSync(join(f.stand, 'scan-jwt')), jwt);
    for (const name of ['worker', 'egress', 'llm-egress', 'openai-egress']) {
      assert.deepEqual(peers(f)[name].Config, beforePeers[name].Config);
      assert.equal(peers(f)[name].Id, beforePeers[name].Id);
    }
    assert.deepEqual(
      f.events.filter((e) => /^(snapshot:|up:|auth:)/.test(e)),
      [
        'snapshot:fenced',
        'snapshot:before-api',
        'auth:constructor',
        'up:api',
        'snapshot:after-api',
        'up:web',
      ],
    );
    assert.deepEqual(f.httpCalls.at(-1), {
      path: '/api/v1/auth/chat-consent',
      status: 401,
      method: 'GET',
      headers: null,
    });

    const allowed = [
      'AUTH_ORIGIN',
      'AUTH_ALLOW_INSECURE_LOCAL_HTTP',
      'SCAN_BROWSER_ALLOWED_USER_IDS',
      'SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS',
    ];
    const authEnv = Object.fromEntries(
      peers(f)
        .api.Config.Env.map((s) => [s.slice(0, s.indexOf('=')), s.slice(s.indexOf('=') + 1)])
        .filter(([k]) => allowed.includes(k)),
    );
    const proof = qualifyAdapterAuthCopy(f.root, {
      DB,
      snapshotPath: pathFor('fenced', 'auth'),
      environment: authEnv,
      migrate: true,
      targetAuthVersion: 5,
      observedAuthVersion: 4,
    });
    assert.deepEqual(proof, auth);
    assertFourStoreTransition(before, after, proof);
    assert.throws(() => assertFourStoreTransition(before, after, { ...proof }), /AUTH_MIGRATION_MISMATCH/);
    for (const kind of Object.keys(stores)) {
      const drift = structuredClone(after);

      if (kind === 'auth' || kind === 'ledger') {
        drift.core[kind].logicalSha256 = '0'.repeat(64);
      } else {
        drift.llm[kind] = '0'.repeat(64);
      }

      assert.throws(() => assertFourStoreTransition(before, drift, proof), /MISMATCH/, kind);
    }

    open(f.paths.auth, (db) => {
      insertConsent(db, grant, grantRevision);
      insertConsent(db, null, revokedRevision, 1);
    });
    const ordinary = await runDeployment(f.adapter, options);
    check(f, ordinary);
    assert.equal(ordinary.migration, false);
    assert.equal(Object.hasOwn(ordinary, 'authMigration'), false);
    check(f, await runDeployment(f.adapter, web));
    const populated = authState(f.paths.auth),
      completed = fs.readFileSync(join(dir, 'complete.json'));
    assert.deepEqual(
      populated.rows.account_chat_consent.map((row) => row.slice(2)),
      [
        [grant, grantRevision],
        [null, revokedRevision],
      ],
    );
    const preserved = await runDeployment(f.adapter, { ...options, apply: true });
    check(f, preserved);
    assert.equal(Object.hasOwn(preserved.receipt, 'authMigration'), false);
    assert.equal(fs.existsSync(join(audit(f), intentName)), false);
    assert.deepEqual(authState(f.paths.auth), populated);
    assert.deepEqual(fs.readFileSync(join(dir, 'complete.json')), completed);
  },
);

test(
  'A5 refuses malformed preflight, A3 leap, wrong targets and mixing before mutation',
  { timeout: 60000 },
  async (t) => {
    let override;
    const f = await fixture(t, { authProbe: () => override });
    for (const text of [
      'not-json',
      '{"version":4,"version":5}',
      '{"version":4,"ready":true}',
      '{"version":"4"}',
    ]) {
      override = text;
      await expectCode(f.rawAdapter.prepare(options), 'AUTH_SCHEMA_UNSUPPORTED');
    }
    override = undefined;
    await expectCode(
      f.rawAdapter.prepare({ ...apply, services: ['api'] }),
      'AUTH_CHAT_CONSENT_MIGRATION_SCOPE',
    );
    await expectCode(
      f.rawAdapter.prepare({ ...apply, migrate: false, migrateHistoryV4ToV5: true }),
      'AUTH_CHAT_CONSENT_MIGRATION_SCOPE',
    );
    await expectCode(
      f.rawAdapter.prepare({ ...apply, migrateHistoryV4ToV5: true }),
      'HISTORY_MIGRATION_SCOPE',
    );
    open(f.paths.history, (db) => db.pragma('user_version=4'));
    await expectCode(f.rawAdapter.prepare(options), 'AUTH_CHAT_CONSENT_MIGRATION_SCOPE');
    open(f.paths.auth, (db) => db.exec('DROP TABLE account_report_preferences'));
    await expectCode(f.rawAdapter.prepare(apply), 'AUTH_SCHEMA_UNSUPPORTED');
    const route = join(f.root, 'server/api/src/auth/auth.controller.ts');
    fs.writeFileSync(
      route,
      fs.readFileSync(route, 'utf8').replace("@Put('chat-consent')", "@Put('wrong-route')"),
    );
    await expectCode(f.rawAdapter.prepare(options), 'AUTH_CHAT_CONSENT_CONTRACT_UNKNOWN');
    assert.deepEqual(mutations(f), []);
    assert.equal(f.locked(), false);
    assert.equal(fs.existsSync(join(f.stand, 'deploy-adapter-v1')), false);
  },
);

test('A5 cannot select an older candidate', { timeout: 30000 }, async (t) => {
  const f = await fixture(t, { candidateAuthVersion: 4 });
  open(f.paths.auth, (db) => db.exec('DROP TABLE deploy_test_evidence; ' + PUBLIC_AUTH_A5_SQL));
  assert.equal(authState(f.paths.auth).version, 5);
  await expectCode(f.rawAdapter.prepare(apply), 'AUTH_SCHEMA_UNSUPPORTED');
  await expectCode(f.rawAdapter.prepare(web), 'WEB_BACKEND_AUTH_SCHEMA_UNSUPPORTED');
  assert.deepEqual(mutations(f), []);
  assert.equal(f.locked(), false);
});

test(
  'A5 web-only refuses a matching schema without matching backend source',
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, { sourceAuthVersion: 5, backendSource: '0'.repeat(64) });
    await expectCode(f.rawAdapter.prepare(web), 'WEB_BACKEND_A5_COMPATIBILITY_UNPROVEN');
    assert.deepEqual(mutations(f), []);
    f.verifyStores();
  },
);

test(
  'disagreement with the fenced auth version HOLDs before any candidate API dispatch',
  { timeout: 90000 },
  async (t) => {
    const f = await fixture(t, { sourceAuthVersion: 5, authProbe: () => '{"version":4}' });
    const result = await runDeployment(f.adapter, apply);
    check(f, result, false);
    assert.equal(result.phase, 'qualifyState');
    assert.equal(result.lock, 'retained');
    assert.equal(result.switchAttempted, false);
    assert.ok(f.events.includes('snapshot:fenced'));
    assert.ok(!f.events.includes('up:api'));
    assert.equal(fs.existsSync(join(audit(f), intentName)), false);
    f.verifyStores();
  },
);

test(
  'even an unexpected tombstone after API startup HOLDs without web or publication',
  { timeout: 90000 },
  async (t) => {
    const f = await fixture(t, {
      tamper({ phase, paths }) {
        if (phase === 'after-api') {
          open(paths.auth, (db) => insertConsent(db, null, revokedRevision));
        }
      },
    });
    const pins = f.pins();
    const result = await runDeployment(f.adapter, apply);
    check(f, result, false);
    assert.equal(result.phase, 'switchServices');
    assert.equal(result.lock, 'retained');
    assert.match(result.nextAction, /Auth may be A5: HOLD; do not restart an A4 binary/);
    assert.ok(f.diagnostics.some((d) => d.code === 'AUTH_MIGRATION_MISMATCH'));
    assert.equal(peers(f).web.State.Running, false);
    assert.deepEqual(
      authState(f.paths.auth).rows.account_chat_consent.map((row) => row.slice(2)),
      [[null, revokedRevision]],
    );
    assert.equal(f.events.includes('up:web'), false);
    assert.equal(fs.existsSync(join(audit(f), 'preservation.json')), false);
    assert.equal(fs.existsSync(join(audit(f), 'publication-submission.json')), false);
    assert.deepEqual(f.pins(), pins);
  },
);

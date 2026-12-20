// Real deployment core/adapter; Docker and HTTP stop at the disposable fixture.
import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';
import { deployAdapterDiagnostic } from './deploy-adapter.mjs';
import { runDeployment } from './deploy-core.mjs';
import { adapterFixture } from './moduleapi-slot-transition-fixture.mjs';
import {
  publicAuthSchemaWithPreferences,
  readPublicLlmBinding,
  reservationLlmFingerprint,
  sealedSnapshotDatabase,
} from './public-llm-stand.mjs';
import { validateModuleApiVolume } from './public-llm-source-build.mjs';

const DB = createRequire(new URL('../server/api/package.json', import.meta.url))('better-sqlite3');
const SnapshotDB = sealedSnapshotDatabase(DB);
const options = { mode: 'app', services: ['api', 'web'] };
const apply = { ...options, apply: true, migrate: true };
const migration = 'auth-a3-to-a4';
const prefs = 'account_report_preferences';
const revision = 'report-automation-v4-remediation';
const read = (path) => JSON.parse(fs.readFileSync(path, 'utf8'));
const audit = (f, nonce = f.operationNonces.at(-1)) => join(f.stand, 'deploy-adapter-v1', nonce);
const current = (f) => Object.fromEntries(f.containers().map((c) => [f.role(c), structuredClone(c)]));
const detail = (f, result) => JSON.stringify({ result, diagnostics: f.diagnostics, events: f.events });
const preferenceProbe = {
  path: '/api/v1/auth/report-preferences',
  method: 'GET',
  headers: null,
  status: 401,
};

async function fixture(t, extra) {
  const f = await adapterFixture(t, { seedAuthA3: true, publishedVersion: 7, ...extra });
  // The shared fake initially gives external volumes OpenAI metadata.
  const volume = f.volumes.find((v) => v.Name === 'moduleapi-secrets');
  volume.Labels = {
    'org.diplom.moduleapi-secret': 'v1',
    'org.diplom.moduleapi-secret.claim': 'e'.repeat(32),
  };
  validateModuleApiVolume(volume, f.publishedSelection);

  return f;
}

function authState(path, Database = DB) {
  const db = new Database(path, { readonly: true, fileMustExist: true });
  try {
    const version = publicAuthSchemaWithPreferences(db);
    const schema = db.prepare('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name').all();
    const rows = Object.fromEntries(
      schema
        .filter((row) => row.type === 'table')
        .map(({ name }) => [
          name,
          db
            .prepare(`SELECT rowid,* FROM "${name.replaceAll('"', '""')}" ORDER BY rowid`)
            .safeIntegers()
            .all(),
        ]),
    );

    return {
      version,
      priorSchema: schema.filter((row) => row.tbl_name !== prefs),
      priorRows: Object.fromEntries(Object.entries(rows).filter(([name]) => name !== prefs)),
      preferences: rows[prefs] ?? null,
    };
  } finally {
    db.close();
  }
}

function savePreferences(path) {
  const db = new DB(path, { fileMustExist: true });
  try {
    db.pragma('foreign_keys=ON');
    const ids = db.prepare('SELECT id FROM users ORDER BY email').pluck().all();
    assert.equal(ids.length, 2);
    const insert = db.prepare(
      `INSERT INTO ${prefs}(user_id,language,auto_summary,revision) VALUES (?,?,?,?)`,
    );
    db.transaction(() => {
      insert.run(ids[0], 'ru', 1, revision);
      insert.run(ids[1], 'original', 0, revision);
    }).immediate();

    return ids;
  } finally {
    db.close();
  }
}

const copyFiles = {
  auth: 'core/auth.sqlite',
  ledger: 'core/ledger.sqlite',
  history: 'llm/auth.sqlite',
  quota: 'llm/ledger.sqlite',
};
const snapshotPath = (dir, phase, kind) => join(dir, 'snapshots', phase, copyFiles[kind]);
const nonAuth = (proof) => [proof.core.ledger, proof.llm, proof.historyVersion];

function assertSnapshots(dir, beforeAuth, afterAuth, authMigration) {
  const phases = ['fenced', 'before-api', 'after-api'];
  assert.deepEqual(fs.readdirSync(join(dir, 'snapshots')).sort(), [...phases].sort());
  const [before, beforeApi, after] = phases.map((phase) => {
    const proof = read(join(dir, `snapshot-${phase}.json`));
    assert.equal(proof.historyVersion, 5);
    for (const kind of Object.keys(copyFiles)) {
      const expected = proof.core[kind]?.logicalSha256 ?? proof.llm[kind];
      assert.match(expected, /^[0-9a-f]{64}$/);
      assert.equal(reservationLlmFingerprint(DB, fs, crypto, snapshotPath(dir, phase, kind), kind), expected);
    }
    assert.deepEqual(
      authState(snapshotPath(dir, phase, 'auth'), SnapshotDB),
      phase === 'after-api' ? afterAuth : beforeAuth,
    );

    return proof;
  });
  assert.deepEqual(beforeApi, before);
  assert.deepEqual(nonAuth(after), nonAuth(before));
  const auth = {
    version: 1,
    migration: authMigration,
    before: before.core.auth.logicalSha256,
    expected: after.core.auth.logicalSha256,
    constructorPasses: 2,
  };

  if (authMigration === migration) {
    assert.notEqual(auth.expected, auth.before);
  } else {
    assert.equal(auth.expected, auth.before);
  }

  assert.deepEqual(read(join(dir, 'qualification.json')), {
    auth,
    constructorPasses: 2,
    ledgerUnchanged: true,
    historyUnchanged: true,
    quotaUnchanged: true,
    historyProof: null,
    liveMigration: false,
  });
  assert.deepEqual(read(join(dir, 'preservation.json')), {
    version: 2,
    before,
    postMigration: null,
    historyProof: null,
    after,
    auth,
    allFourStores: true,
  });
  assert.deepEqual(read(join(dir, 'published.json')).stores, after);

  return { before, auth };
}

const protectedFiles = (f) => [
  join(f.stand, 'scan-jwt'),
  join(f.settings, 'openai-deployment.json'),
  join(f.settings, 'moduleapi-deployment.json'),
  ...Object.entries(f.paths)
    .filter(([kind]) => kind !== 'auth')
    .map(([, path]) => path),
];
const bytesAt = (paths) => paths.map((path) => fs.readFileSync(path));

function assertCompletion(f, dir, nonce, prior, protectedBytes, offset, httpOffset) {
  const peers = current(f);
  assert.deepEqual(Object.keys(peers).sort(), Object.keys(prior).sort());
  assert.deepEqual(readPublicLlmBinding(f.root), f.publishedSelection, 'unchanged ModuleAPI descriptor');
  for (const [name, old] of Object.entries(prior)) {
    if (options.services.includes(name)) {
      assert.notEqual(peers[name].Id, old.Id, name);
      assert.notEqual(peers[name].Image, old.Image, name);
    } else {
      assert.equal(peers[name].Id, old.Id, name);
      assert.equal(peers[name].Image, old.Image, name);
      assert.deepEqual(peers[name].Config, old.Config, name);
    }
  }
  assert.deepEqual(
    f.pins().services,
    Object.fromEntries(Object.entries(peers).map(([name, c]) => [name, { image: c.Image }])),
  );
  assert.deepEqual(bytesAt(protectedFiles(f)), protectedBytes);
  const events = f.events.slice(offset);
  assert.deepEqual(
    events.filter((e) => /^(snapshot:|up:|auth:)/.test(e)),
    ['snapshot:fenced', 'snapshot:before-api', 'auth:constructor', 'up:api', 'snapshot:after-api', 'up:web'],
  );
  assert.deepEqual(
    f.httpCalls.slice(httpOffset).filter((c) => c.path === preferenceProbe.path),
    [preferenceProbe],
  );
  assert.equal(f.httpCalls.at(-1).path, preferenceProbe.path);
  const completion = read(join(dir, 'complete.json'));
  assert.equal(completion.nonce, nonce);
  assert.equal(completion.outcome, 'published');
  assert.equal(f.locked(), false);
}

const engineMutations = (calls) =>
  calls.filter(
    (c) =>
      c[0] === 'build' ||
      c[0] === 'create' ||
      (c[0] === 'compose' && c.includes('up')) ||
      (c[0] === 'image' && !['inspect', 'ls'].includes(c[1])) ||
      (c[0] === 'container' && ['start', 'stop', 'rm'].includes(c[1])),
  );

test(
  'named A3 plan requires consent; apply proves four stores before web and repeats on saved A4 preferences',
  { timeout: 180000 },
  async (t) => {
    const f = await fixture(t, {
      engineHook({ args, paths }) {
        if (args[0] !== 'compose' || !args.includes('up')) {
          return;
        }

        const dir = audit(f);

        if (args.at(-1) === 'api' && authState(paths.auth).version === 3) {
          const intent = read(join(dir, 'auth-preferences-migration-intent.json'));
          const recipe = read(args[args.indexOf('-f') + 1]);
          assert.equal(intent.candidateImage, recipe.services.api.image);
          assert.equal(intent.migration, migration);
          assert.equal(current(f).web.State.Running, false);
        }

        if (args.at(-1) === 'web') {
          assert.equal(
            read(join(dir, 'preservation.json')).allFourStores,
            true,
            'proof must be durable before web dispatch',
          );
          assert.equal(current(f).api.State.Running, true);
        }
      },
    });
    const a3 = authState(f.paths.auth);
    assert.equal(a3.version, 3);
    assert.equal(a3.preferences, null);
    for (const name of ['users', 'sessions', 'trusted_sessions', 'user_auth_state']) {
      assert.equal(a3.priorRows[name].length, 2, name);
    }
    assert.equal(a3.priorRows.password_resets.length, 1);
    const prior = current(f),
      pins = f.pins(),
      protectedBytes = bytesAt(protectedFiles(f));

    const plan = await runDeployment(f.adapter, options);
    assert.equal(plan.ok, true, detail(f, plan));
    assert.equal(plan.phase, 'plan');
    assert.equal(plan.migration, true);
    assert.equal(plan.authMigration, migration);
    assert.equal(plan.historyVersion, 5);
    assert.equal(plan.historyMigration, 'none');
    assert.deepEqual(plan.services, options.services);
    assert.deepEqual(plan.interruptedServices, ['api', 'web', 'worker']);
    assert.match(plan.nextAction, /--migrate/);
    assert.equal(f.locked(), false);
    assert.equal(fs.existsSync(join(f.stand, 'deploy-adapter-v1')), false);
    for (const services of [['api'], ['web', 'api', 'openai-egress']]) {
      await assert.rejects(
        f.rawAdapter.prepare({ ...options, services }),
        (error) => deployAdapterDiagnostic(error).code === 'AUTH_PREFERENCES_MIGRATION_SCOPE',
      );
    }

    const refused = await runDeployment(f.adapter, { ...options, apply: true });
    assert.equal(refused.ok, false);
    assert.equal(refused.code, 'DEPLOY_MIGRATION_REQUIRED', detail(f, refused));
    assert.equal(refused.state, 'old-serving');
    assert.equal(refused.lock, 'released');
    assert.equal(refused.fenceAttempted, false);
    assert.equal(refused.migrationAttempted, false);
    assert.equal(f.locked(), false);
    assert.deepEqual(engineMutations(f.calls), []);
    assert.deepEqual(current(f), prior);
    assert.deepEqual(f.pins(), pins);
    f.verifyStores();

    const result = await runDeployment(f.adapter, apply);
    assert.equal(result.ok, true, detail(f, result));
    assert.equal(result.receipt.migration, true);
    assert.equal(result.receipt.authMigration, migration);
    assert.equal(result.receipt.historyMigration, 'none');
    const nonce = f.operationNonces.at(-1),
      dir = audit(f, nonce);
    const a4 = { ...a3, version: 4, preferences: [] };
    assert.deepEqual(authState(f.paths.auth), a4);
    const proof = assertSnapshots(dir, a3, a4, migration);
    assert.deepEqual(read(join(dir, 'auth-preferences-migration-intent.json')), {
      version: 1,
      migration,
      from: 3,
      to: 4,
      candidateImage: current(f).api.Image,
      before: proof.before,
      qualification: proof.auth,
      automaticDatabaseRollback: false,
    });
    assertCompletion(f, dir, nonce, prior, protectedBytes, 0, 0);

    const ids = savePreferences(f.paths.auth),
      saved = authState(f.paths.auth);
    assert.deepEqual(saved, {
      ...a4,
      preferences: [
        { rowid: 1n, user_id: ids[0], language: 'ru', auto_summary: 1n, revision },
        { rowid: 2n, user_id: ids[1], language: 'original', auto_summary: 0n, revision },
      ],
    });
    const ordinary = await runDeployment(f.adapter, options);
    assert.equal(ordinary.ok, true, detail(f, ordinary));
    assert.equal(ordinary.migration, false);
    assert.equal(Object.hasOwn(ordinary, 'authMigration'), false);
    const offset = f.events.length,
      httpOffset = f.httpCalls.length,
      nextPrior = current(f);
    const completionBytes = fs.readFileSync(join(dir, 'complete.json'));
    const repeated = await runDeployment(f.adapter, { ...options, apply: true });
    assert.equal(repeated.ok, true, detail(f, repeated));
    assert.equal(repeated.receipt.migration, false);
    assert.equal(Object.hasOwn(repeated.receipt, 'authMigration'), false);
    const nextNonce = f.operationNonces.at(-1),
      nextDir = audit(f, nextNonce);
    assert.notEqual(nextNonce, nonce);
    assert.equal(fs.existsSync(join(nextDir, 'auth-preferences-migration-intent.json')), false);
    assert.deepEqual(authState(f.paths.auth), saved);
    assertSnapshots(nextDir, saved, saved, 'none');
    assertCompletion(f, nextDir, nextNonce, nextPrior, protectedBytes, offset, httpOffset);
    assert.deepEqual(fs.readFileSync(join(dir, 'complete.json')), completionBytes);
  },
);

test('A3 with history v4 refuses to combine migrations before writes', { timeout: 30000 }, async (t) => {
  const f = await fixture(t, { historyVersion: 4 });
  await assert.rejects(
    f.rawAdapter.prepare(options),
    (error) => deployAdapterDiagnostic(error).code === 'HISTORY_MIGRATION_SCOPE',
  );
  assert.deepEqual(engineMutations(f.calls), []);
  assert.equal(f.locked(), false);
  assert.equal(fs.existsSync(join(f.stand, 'deploy-adapter-v1')), false);
  f.verifyStores();
});

test(
  'post-start drift in a preexisting auth row holds A4 without web publication or old binary restart',
  { timeout: 90000 },
  async (t) => {
    let changed = false;
    const f = await fixture(t, {
      tamper({ phase, paths, DB }) {
        if (phase !== 'after-api') {
          return;
        }

        const db = new DB(paths.auth, { fileMustExist: true });
        try {
          assert.equal(publicAuthSchemaWithPreferences(db), 4);
          assert.equal(
            db
              .prepare(
                'UPDATE sessions SET expires_at=expires_at+1 WHERE rowid=(SELECT min(rowid) FROM sessions)',
              )
              .run().changes,
            1,
          );
          changed = true;
        } finally {
          db.close();
        }
      },
    });
    const prior = current(f),
      pins = f.pins(),
      beforeAuth = authState(f.paths.auth);
    const protectedBytes = bytesAt(protectedFiles(f));
    const result = await runDeployment(f.adapter, apply);
    assert.equal(changed, true, detail(f, result));
    assert.equal(result.ok, false);
    assert.equal(result.phase, 'switchServices');
    assert.equal(result.code, 'DEPLOY_SWITCH');
    assert.ok(
      f.diagnostics.some((d) => d.method === 'switchServices' && d.code === 'AUTH_MIGRATION_MISMATCH'),
      detail(f, result),
    );
    assert.equal(result.state, 'recovery-required');
    assert.equal(result.lock, 'retained');
    assert.equal(result.rollback, 'unsafe');
    assert.equal(result.migrationAttempted, true);
    assert.equal(result.publishAttempted, false);
    assert.match(result.nextAction, /Auth may be A4: HOLD; do not restart an A3 binary/);
    assert.equal(f.locked(), true);
    const dir = audit(f),
      before = read(join(dir, 'snapshot-before-api.json')),
      after = read(join(dir, 'snapshot-after-api.json'));
    const intent = read(join(dir, 'auth-preferences-migration-intent.json'));
    assert.equal(intent.automaticDatabaseRollback, false);
    assert.equal(intent.qualification.before, before.core.auth.logicalSha256);
    assert.notEqual(intent.qualification.expected, after.core.auth.logicalSha256);
    assert.deepEqual(nonAuth(after), nonAuth(before));
    const drifted = authState(f.paths.auth);
    assert.deepEqual(authState(snapshotPath(dir, 'before-api', 'auth'), SnapshotDB), beforeAuth);
    assert.deepEqual(authState(snapshotPath(dir, 'after-api', 'auth'), SnapshotDB), drifted);
    assert.equal(drifted.version, 4);
    assert.deepEqual(drifted.preferences, []);
    assert.equal(drifted.priorRows.sessions[0].expires_at, beforeAuth.priorRows.sessions[0].expires_at + 1n);
    assert.deepEqual(
      f.events.filter((e) => /^(up:|auth:)/.test(e)),
      ['auth:constructor', 'up:api'],
    );
    assert.deepEqual(f.httpCalls, []);
    assert.equal(current(f).web.Id, prior.web.Id);
    assert.equal(current(f).web.State.Running, false);
    assert.equal(current(f).api.Image, intent.candidateImage);
    assert.notEqual(current(f).api.Id, prior.api.Id);
    assert.deepEqual(f.pins(), pins);
    assert.deepEqual(bytesAt(protectedFiles(f)), protectedBytes);
    for (const name of [
      'preservation.json',
      'publication-submission.json',
      'published.json',
      'complete.json',
    ]) {
      assert.equal(fs.existsSync(join(dir, name)), false, name);
    }
  },
);

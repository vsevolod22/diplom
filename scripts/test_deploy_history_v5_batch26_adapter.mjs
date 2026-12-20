import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { adapterFixture } from './test_deploy_history_v5_batch26_fixture.mjs';
import { runDeployment } from './deploy-core.mjs';
const DB = createRequire(new URL('../server/api/package.json', import.meta.url))('better-sqlite3');
const options = { mode: 'app', services: ['web', 'api'], apply: true, migrateHistoryV4ToV5: true };
function dump(path) {
  const db = new DB(path, { readonly: true, fileMustExist: true });
  try {
    db.defaultSafeIntegers(true);
    const typed = (x) =>
      x === null
        ? ['null']
        : Buffer.isBuffer(x)
          ? ['blob', x.toString('hex')]
          : typeof x === 'bigint'
            ? ['integer', String(x)]
            : [typeof x, x];
    const schema = db
      .prepare('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name,tbl_name,sql')
      .raw()
      .all();

    return {
      version: db.pragma('user_version', { simple: true }),
      application: db.pragma('application_id', { simple: true }),
      schema,
      tables: schema
        .filter((r) => r[0] === 'table')
        .map(([, name]) => [
          name,
          db
            .prepare('SELECT rowid,* FROM "' + name.replaceAll('"', '""') + '" ORDER BY rowid')
            .raw()
            .all()
            .map((row) => row.map(typed)),
        ]),
    };
  } finally {
    db.close();
  }
}

function stores(f) {
  return Object.fromEntries(Object.entries(f.paths).map(([role, path]) => [role, dump(path)]));
}

function evidence(f) {
  const base = join(f.stand, 'deploy-adapter-v1');
  const walk = (dir) =>
    fs.existsSync(dir)
      ? fs
          .readdirSync(dir, { withFileTypes: true })
          .flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]))
      : [];

  return walk(base);
}

test('batch26 actual adapter4→5 executes mapped production helper; B0→B1→before→after; independent preservation', async (t) => {
  const f = await adapterFixture(t),
    before = stores(f),
    result = await runDeployment(f.adapter, options);
  assert.equal(
    result.ok,
    true,
    JSON.stringify({
      result,
      diagnostics: f.diagnostics,
      events: f.events,
      helpers: f.calls
        .filter((c) => c[0] === 'create')
        .map((c) => ({
          purpose: c.find((x) => x.startsWith('org.diplom.recovery-purpose=')),
          name: c[c.indexOf('--name') + 1],
        })),
    }),
  );
  const expected = structuredClone(before);
  expected.history.version = 5n;
  assert.deepEqual(stores(f), expected, 'no authority row/schema/type/padding may change');
  assert.equal(result.receipt.historyMigration, 'history-reservations-v4-to-v5');
  assert.equal(result.receipt.migration, false);
  const ordered = [
    'snapshot:fenced',
    'migration:dispatch',
    'migration:committed',
    'snapshot:post-migration',
    'snapshot:before-api',
    'snapshot:after-api',
    'up:web',
  ];
  let previous = -1;
  for (const event of ordered) {
    const n = f.events.indexOf(event);
    assert.ok(n > previous, event + ' order ' + JSON.stringify(f.events));
    previous = n;
  }
  const files = evidence(f);
  assert.ok(
    files.some((p) => p.endsWith('snapshot-fenced.json')),
    'B0 receipt retained',
  );
  assert.ok(
    files.some((p) => p.endsWith('snapshot-post-migration.json')),
    'B1 receipt retained',
  );
  assert.ok(!f.locked());
});
test('batch26 actual adapter normal5→5 does not invoke migrator or require history consent', async (t) => {
  const f = await adapterFixture(t, { historyVersion: 5 }),
    before = stores(f);
  const result = await runDeployment(f.adapter, { ...options, migrateHistoryV4ToV5: false });
  assert.equal(result.ok, true, JSON.stringify({ result, diagnostics: f.diagnostics }));
  assert.deepEqual(stores(f), before);
  assert.ok(!f.events.includes('migration:dispatch'));
  assert.equal(result.receipt.historyMigration, 'none');
});
for (const migrationFault of ['before-commit', 'after-commit']) {
  test(
    'batch26 actual adapter ' + migrationFault + ' HOLD no downgrade/stale restore/old restart',
    async (t) => {
      const f = await adapterFixture(t, { migrationFault }),
        before = stores(f),
        result = await runDeployment(f.adapter, options);
      assert.equal(result.ok, false);
      assert.ok(f.events.includes('migration:dispatch'), 'failure must reach real migration boundary');
      assert.equal(result.lock, 'retained');
      assert.equal(result.needsRecovery, true);
      assert.equal(result.rollback, 'unsafe');
      const expected = structuredClone(before);

      if (migrationFault === 'after-commit') {
        expected.history.version = 5n;
      }

      assert.deepEqual(stores(f), expected);
      assert.ok(
        !f.events.includes('up:api') && !f.events.includes('up:web'),
        'no old or candidate API/web restart after uncertain dispatch',
      );
    },
  );
}
for (const method of ['health', 'publishReceipt']) {
  test(
    'batch26 actual adapter late ' + method + ' failure HOLD records running candidate, never stale rollback',
    async (t) => {
      const f = await adapterFixture(t),
        before = stores(f),
        original = f.adapter[method];
      f.adapter[method] = async (ctx) => {
        await original(ctx);
        throw Error('synthetic acknowledgement lost after ' + method);
      };
      const result = await runDeployment(f.adapter, options);
      assert.equal(result.ok, false);
      assert.equal(result.lock, 'retained');
      assert.equal(result.needsRecovery, true);
      assert.equal(result.rollback, 'unsafe');
      assert.equal(result.state, method === 'publishReceipt' ? 'publication-uncertain' : 'recovery-required');
      const expected = structuredClone(before);
      expected.history.version = 5n;
      assert.deepEqual(stores(f), expected);
      for (const role of ['api', 'worker', 'web']) {
        assert.equal(
          f.containers().find((c) => f.role(c) === role).State.Running,
          true,
          'HOLD must not be described as all services stopped',
        );
      }
      assert.equal(f.events.filter((e) => e === 'up:api').length, 1);
      assert.equal(f.events.filter((e) => e === 'up:web').length, 1);
    },
  );
}
for (const phase of ['post-migration', 'before-api', 'after-api']) {
  test('batch26 actual adapter rejects later ' + phase + ' B1 drift', async (t) => {
    let changed = false;
    const f = await adapterFixture(t, {
      tamper({ phase: observed, paths, DB }) {
        if (!changed && observed === phase) {
          const db = new DB(paths.quota);
          try {
            db.exec("UPDATE deploy_test_evidence SET value=X'0002ff'");
          } finally {
            db.close();
          }
          changed = true;
        }
      },
    });
    const result = await runDeployment(f.adapter, options);
    assert.equal(changed, true, 'must reach requested drift boundary');
    assert.equal(result.ok, false);
    assert.equal(result.lock, 'retained');
    assert.equal(result.rollback, 'unsafe');
    assert.ok(!f.events.includes('up:web'));
    assert.equal(dump(f.paths.history).version, 5n, 'no stale B0 restoration');
  });
}
for (const fault of ['image', 'network', 'env', 'purpose', 'command', 'writable-ledger', 'extra-mount']) {
  test('batch26 actual adapter rejects migrator helper ' + fault + ' before start', async (t) => {
    let changed = false;
    const f = await adapterFixture(t, {
        helperTamper(c, { purpose }) {
          if (purpose !== 'migrate-history-v4-to-v5') {
            return;
          }

          changed = true;

          if (fault === 'image') {
            c.Image = 'sha256:' + 'f'.repeat(64);
          }

          if (fault === 'network') {
            c.HostConfig.NetworkMode = 'bridge';
          }

          if (fault === 'env') {
            c.Config.Env.push('OPENAI_API_KEY=synthetic-never-a-real-key');
          }

          if (fault === 'purpose') {
            c.Config.Labels['org.diplom.recovery-purpose'] = 'backup';
          }

          if (fault === 'command') {
            c.Config.Cmd = ['-e', 'unreviewed'];
          }

          if (fault === 'writable-ledger') {
            c.HostConfig.Mounts[1].ReadOnly = false;
            c.Mounts[1].RW = true;
          }

          if (fault === 'extra-mount') {
            c.Mounts.push({ ...c.Mounts[0], Destination: '/extra' });
          }
        },
      }),
      before = stores(f);
    const result = await runDeployment(f.adapter, options);
    assert.equal(changed, true, 'must construct migration helper');
    assert.equal(result.ok, false);
    assert.ok(!f.events.includes('migration:dispatch'));
    assert.deepEqual(stores(f), before);
    assert.equal(result.lock, 'retained');
  });
}

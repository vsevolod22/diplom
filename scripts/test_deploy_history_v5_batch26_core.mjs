// Core control-flow tests are NOT SQLite preservation evidence. The companion
// batch26 suite compares real typed rows and runs the actual migrator separately.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runDeployment } from './deploy-core.mjs';
import { adapterFixture } from './deploy-adapter.test.mjs';

const transition = 'history-reservations-v4-to-v5';
const options = { mode: 'app', services: ['web', 'api'], apply: true, migrateHistoryV4ToV5: true };
function control({ historyMigration = transition, migration = false, fault = null } = {}) {
  const events = [];
  const adapter = Object.fromEntries(
    [
      'acquireLock',
      'releaseLock',
      'preflight',
      'build',
      'validateCandidate',
      'waitForIdle',
      'prepareRecovery',
      'fenceAdmissions',
      'snapshot',
      'qualifyState',
      'switchServices',
      'health',
      'publishReceipt',
      'restoreOld',
    ].map((name) => [
      name,
      async (ctx) => {
        events.push({ name, ctx });

        if (name === 'switchServices') {
          assert.equal(
            ctx.historyMigrationAttempted,
            historyMigration !== 'none',
            'intent flag must precede dispatch, including rejected dispatch',
          );
          assert.equal(ctx.fenceAttempted, true);
        }

        if (name === fault) {
          throw Error('synthetic phase failure');
        }

        if (name === 'preflight') {
          return {
            services: ctx.services,
            interruptedServices: ['web', 'api', 'worker'],
            migration,
            historyMigration,
            historyVersion: historyMigration === 'none' ? 5 : 4,
            rollbackSafe: false,
            availableCapabilities: [],
          };
        }

        return {
          acquireLock: { owner: 'synthetic' },
          releaseLock: { released: true },
          build: { image: 'candidate' },
          validateCandidate: { valid: true, requiredCapabilities: [], availableCapabilities: [] },
          waitForIdle: { idle: true },
          prepareRecovery: { durable: true },
          fenceAdmissions: { fenced: true },
          snapshot: { durable: true },
          qualifyState: { qualified: true, migration, historyMigration },
          switchServices: { switched: true },
          health: { healthy: true },
          publishReceipt: { published: true },
          restoreOld: { restored: true },
        }[name];
      },
    ]),
  );

  return { adapter, events, names: () => events.map((e) => e.name) };
}

test('batch26 history4 absent consent refuses before build/fence despite auth consent', async () => {
  for (const migrate of [false, true]) {
    const f = control();
    const result = await runDeployment(f.adapter, { ...options, migrateHistoryV4ToV5: false, migrate });
    assert.equal(result.ok, false);
    assert.ok(['DEPLOY_HISTORY_MIGRATION_REQUIRED', 'DEPLOY_HISTORY_MIGRATION_SCOPE'].includes(result.code));
    assert.ok(!f.names().some((name) => ['build', 'fenceAdmissions', 'switchServices'].includes(name)));
  }
});
test('batch26 initial history migration refuses combined auth plan before build', async () => {
  const f = control({ migration: true });
  const result = await runDeployment(f.adapter, options);
  assert.equal(result.ok, false);
  assert.equal(result.code, 'DEPLOY_HISTORY_MIGRATION_SCOPE');
  assert.ok(!f.names().includes('build'));
});
test('batch26 control receipt explicitly distinguishes history transition from auth', async () => {
  const f = control();
  const result = await runDeployment(f.adapter, options);
  assert.equal(result.ok, true);
  assert.equal(result.receipt.historyMigration, transition);
  assert.equal(result.receipt.migration, false);
  const names = f.names();
  for (const [a, b] of [
    ['build', 'fenceAdmissions'],
    ['fenceAdmissions', 'snapshot'],
    ['snapshot', 'qualifyState'],
    ['qualifyState', 'switchServices'],
    ['switchServices', 'health'],
    ['health', 'publishReceipt'],
  ]) {
    assert.ok(names.indexOf(a) < names.indexOf(b));
  }
});
for (const fault of [
  'fenceAdmissions',
  'snapshot',
  'qualifyState',
  'switchServices',
  'health',
  'publishReceipt',
]) {
  test(`batch26 ${fault} failure HOLD never restores old app or releases lock`, async () => {
    const f = control({ fault });
    const result = await runDeployment(f.adapter, options);
    assert.equal(result.ok, false);
    assert.equal(result.lock, 'retained');
    assert.equal(result.needsRecovery, true);
    assert.equal(result.rollback, 'unsafe');
    assert.ok(!f.names().includes('restoreOld'));
    assert.ok(!f.names().includes('releaseLock'));
    assert.equal(
      result.historyMigrationAttempted,
      ['switchServices', 'health', 'publishReceipt'].includes(fault),
    );

    if (result.historyMigrationAttempted) {
      assert.match(result.nextAction, /no old-v4 binary, header downgrade, stale snapshot restore/);
    }
  });
}
test('batch26 ordinary5→5 core rollout needs no migration consent', async () => {
  const f = control({ historyMigration: 'none' });
  const result = await runDeployment(f.adapter, { ...options, migrateHistoryV4ToV5: false });
  assert.equal(result.ok, true);
  assert.equal(result.receipt.historyMigration, 'none');
  assert.equal(result.receipt.migration, false);
});

test('batch26 actual adapter does not accept caller forged history preservation qualification', async (t) => {
  const f = await adapterFixture(t);
  const result = await f.adapter
    .switchServices({
      options,
      mode: 'app',
      services: options.services,
      plan: { historyMigration: transition },
      qualification: { qualified: true, migration: false, historyMigration: transition, preserved: true },
    })
    .catch((error) => error);
  assert.notEqual(result?.switched, true);
  assert.ok(
    !f.events.some((event) => /^(up|stop|start):/.test(event)),
    'forged caller proof cannot dispatch lifecycle',
  );
  f.verifyStores();
});

// Persisted checkpoint-crash -> NEW process/NEW adapter qualification.
// Never invokes Docker, a provider, a deploy CLI, or a shared service.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { DEPLOY_SUPERVISOR_PROGRAM, inspectDeploySupervisor } from './deploy-supervisor.mjs';
const worker = fileURLToPath(new URL('./test_deploy_supervisor_batch27_persist_worker.mjs', import.meta.url));
const DB = createRequire(new URL('../server/api/package.json', import.meta.url))('better-sqlite3');
const hash = (b) => createHash('sha256').update(b).digest('hex');
const env = { PATH: '/usr/bin:/bin' };
const frozen = {
  'scripts/deploy.mjs': '4391363bdc113ec828365ccd38bc65fa8c2793bad3f90a0e53829ff958e4cf5b',
  'scripts/deploy-core.mjs': '591b0be17689603ef0fb84c2a1f317e83473f4095e11fe0800b490c989065d4d',
  'scripts/deploy-adapter.mjs': '85f8b665f621db7beb2314a300c38c8c7bce617e19075111b7aa24d8a975e293',
  'scripts/deploy-adapter-stores.mjs': 'd5d93ab6578a31fe1c1bb84570a60674f393629c5f556c96d99958b5cbab5d90',
  'scripts/deploy-authority.mjs': '07ab2a29d9c0c120af8a1f0662d95a20825bd3b183329cd367d9a12ffee1ad11',
  'scripts/deploy-supervisor.mjs': 'c0ce63556a67df5f71fac9c8726f5444bc6385f2ee1858a419e22a7dbe585590',
  'scripts/public-llm-stand.mjs': '99958c17adba455000e4aa4ad015dd4442e5ad8146a743dbe92282a9353e0cf5',
  'server/api/src/llm/history-init.ts': 'c62628541548f8cc4946e04ad514910b0079ea8b8543de0fbdd7db69eeca6d56',
};
function assertFrozen() {
  for (const [path, digest] of Object.entries(frozen)) {
    assert.equal(hash(fs.readFileSync(join(dirname(dirname(worker)), path))), digest, 'frozen626 ' + path);
  }
}

function child(t, args, { supervised = null } = {}) {
  const p = supervised
    ? spawn(
        '/usr/bin/python3',
        [
          '-I',
          '-c',
          DEPLOY_SUPERVISOR_PROGRAM,
          supervised.root,
          supervised.stand,
          process.execPath,
          worker,
          'recover',
          ...args,
        ],
        { cwd: supervised.root, env, stdio: ['ignore', 'pipe', 'pipe'] },
      )
    : spawn(process.execPath, [worker, ...args], {
        cwd: dirname(worker),
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
  let stdout = '',
    stderr = '';
  p.stdout.on('data', (b) => (stdout += b));
  p.stderr.on('data', (b) => (stderr += b));
  const done = new Promise((resolve, reject) => {
    p.once('error', reject);
    p.once('exit', (code, signal) => resolve({ code, signal, stdout, stderr }));
  });
  const timer = setTimeout(() => p.kill('SIGKILL'), 110000);
  done.finally(() => clearTimeout(timer));
  t.after(() => {
    if (p.exitCode === null && p.signalCode === null) {
      p.kill('SIGKILL');
    }
  });

  return { p, done };
}

function tree(dir) {
  return Object.fromEntries(
    fs
      .readdirSync(dir, { withFileTypes: true })
      .flatMap((e) =>
        e.isDirectory()
          ? Object.entries(tree(join(dir, e.name))).map(([key, value]) => [e.name + '/' + key, value])
          : [[e.name, hash(fs.readFileSync(join(dir, e.name)))]],
      ),
  );
}

function dump(paths) {
  return Object.fromEntries(
    Object.entries(paths).map(([role, path]) => {
      const db = new DB(path, { readonly: true, fileMustExist: true });
      db.defaultSafeIntegers();
      try {
        const schema = db
          .prepare('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name,tbl_name,sql')
          .raw()
          .all();
        const typed = (x) =>
          x === null
            ? ['null']
            : Buffer.isBuffer(x)
              ? ['blob', x.toString('hex')]
              : typeof x === 'bigint'
                ? ['integer', String(x)]
                : [typeof x, x];

        return [
          role,
          {
            version: String(db.pragma('user_version', { simple: true })),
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
          },
        ];
      } finally {
        db.close();
      }
    }),
  );
}

async function checkpoint(t, profile = 'plain') {
  assertFrozen();
  t.after(assertFrozen);
  const directory = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'batch27-persist-'))),
    stateFile = join(directory, 'state.json');
  const result = await child(t, ['init', stateFile, profile]).done;
  assert.equal(result.signal, 'SIGKILL', JSON.stringify(result));
  fs.copyFileSync(stateFile, stateFile + '.initial');
  const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8')),
    crash = JSON.parse(fs.readFileSync(stateFile + '.crash', 'utf8'));
  assert.equal(crash.root, saved.root);
  assert.ok(inspectDeploySupervisor(saved.root));
  assert.equal(saved.events.filter((e) => e === 'migration:dispatch').length, 1);
  assert.ok(!saved.events.some((e) => ['start:worker', 'up:api', 'up:web'].includes(e)));
  const audit = crash.audit,
    cp = JSON.parse(fs.readFileSync(join(audit, 'history-v5-prestart.json'), 'utf8'));
  assert.equal(cp.version, 3);
  assert.equal(cp.before.historyVersion, 4);
  assert.equal(cp.after.historyVersion, 5);
  const sealed = tree(audit);
  const snapshotPaths = (phase) => {
    // Even readonly SQLite opens can create WAL/SHM sidecars. Inspect disposable
    // byte copies, never the sealed originals used as recovery authority.
    const copied = join(directory, 'oracle-' + phase);
    fs.cpSync(join(audit, 'snapshots', phase), copied, { recursive: true });

    return Object.fromEntries(
      Object.entries({
        auth: 'core/auth.sqlite',
        ledger: 'core/ledger.sqlite',
        history: 'llm/auth.sqlite',
        quota: 'llm/ledger.sqlite',
      }).map(([role, path]) => [role, join(copied, path)]),
    );
  };
  const b0 = dump(snapshotPaths('fenced')),
    b1 = dump(snapshotPaths('post-migration'));
  assert.deepEqual(tree(audit), sealed, 'independent oracle never changes sealed originals');
  assert.equal(b0.history.version, '4');
  assert.equal(b1.history.version, '5');
  const expected = structuredClone(b0);
  expected.history.version = '5';
  assert.deepEqual(
    b1,
    expected,
    'independent all-table typed B0/B1 oracle permits ONLY history user_version4→5',
  );
  assert.deepEqual(dump(saved.paths), b1, 'current stores equal sealed B1 before adversarial change');
  const old = tree(audit);
  const logical = dump(saved.paths),
    os = inspectDeploySupervisor(saved.root);
  console.log(JSON.stringify({ fixtureDirectory: directory, profile, crashedPid: crash.pid, audit }));

  return {
    directory,
    stateFile,
    saved,
    audit,
    cp,
    old,
    logical,
    os,
    profile,
    crash,
    profileBytes: fs.readFileSync(join(saved.stand, 'profile.json')),
    cveOverlayBytes: profile === 'cve' ? fs.readFileSync(join(saved.stand, 'compose.cve.json')) : null,
  };
}

async function execute(t, f, action = 'apply', fault = 'none') {
  const result = await child(t, [action, f.stateFile, f.profile, fault], {
    supervised: action === 'apply' ? f.saved : null,
  }).done;
  assert.notEqual(result.code, 32, JSON.stringify(result));
  const output = JSON.parse(fs.readFileSync(f.stateFile + '.result', 'utf8'));
  assert.notEqual(output.pid, f.crash.pid, 'fresh coordinator process required');
  const state = JSON.parse(fs.readFileSync(f.stateFile + '.result-state', 'utf8'));

  return { result, output, state };
}

function originals(f) {
  const now = tree(f.audit);
  for (const [name, digest] of Object.entries(f.old)) {
    assert.equal(now[name], digest, 'original evidence preserved: ' + name);
  }
  assert.deepEqual(dump(f.saved.paths), f.logical, 'all four stores retain every typed row/rowid/schema');
  assert.deepEqual(inspectDeploySupervisor(f.saved.root), f.os, 'persistent OS lock inode retained and free');
}

function success(f, r) {
  assert.equal(r.result.code, 0, JSON.stringify(r));
  assert.equal(r.output.value.recovered, true);
  assert.equal(r.output.value.migrationReplay, false);
  assert.equal(r.output.value.phase, 'published');
  assert.equal(r.state.events.filter((e) => e === 'migration:dispatch').length, 1);
  for (const event of ['start:worker', 'up:api', 'up:web']) {
    assert.equal(r.state.events.filter((e) => e === event).length, 1, event + ' once');
  }
  assert.ok(!fs.existsSync(join(f.saved.stand, '.operation.lock')));
  assert.ok(fs.existsSync(join(f.audit, 'complete.json')));
  assert.ok(fs.existsSync(join(f.audit, 'operation.lock')));
  originals(f);
}

for (const profile of ['plain', 'cve']) {
  test(
    'batch27 persisted real checkpoint crash fresh-process recovery positive ' + profile,
    { timeout: 150000 },
    async (t) => {
      const f = await checkpoint(t, profile),
        planned = await execute(t, f, 'plan');
      assert.equal(planned.result.code, 0, JSON.stringify(planned));
      assert.equal(planned.output.value.eligible, true);
      assert.deepEqual(tree(f.audit), f.old, 'read-only plan creates no evidence');
      const result = await execute(t, f);
      success(f, result);

      if (profile === 'cve') {
        assert.ok(JSON.parse(fs.readFileSync(join(f.saved.stand, 'profile.json'), 'utf8')).cve);
        assert.equal(result.state.model.services.api.environment.SCAN_VULN_ENABLED, 'true');
        assert.deepEqual(fs.readFileSync(join(f.saved.stand, 'profile.json')), f.profileBytes);
        assert.deepEqual(fs.readFileSync(join(f.saved.stand, 'compose.cve.json')), f.cveOverlayBytes);
        for (const role of ['api', 'worker']) {
          const current = result.state.containers.find(
            (c) => c.Config.Labels['com.docker.compose.service'] === role,
          );
          assert.ok(current.Config.Env.includes('SCAN_VULN_ENABLED=true'));
          const old = f.saved.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === role);
          assert.deepEqual(
            current.Mounts.filter((m) => m.Destination === '/opt/release'),
            old.Mounts.filter((m) => m.Destination === '/opt/release'),
          );
        }
      }
    },
  );
}

test('batch27 persisted valid checkpoint refuses running writer', { timeout: 150000 }, async (t) => {
  const f = await checkpoint(t),
    writer = f.saved.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === 'worker');
  writer.State = { ...writer.State, Running: true, Status: 'running', Pid: 777 };
  // A real resumed writer also reappears in engine network membership. Keep
  // inspect views consistent so this reaches authority/writer validation.
  for (const network of f.saved.networks) {
    if (Object.hasOwn(writer.NetworkSettings.Networks, network.Name)) {
      const endpoint = writer.NetworkSettings.Networks[network.Name];
      network.Containers[writer.Id] = {
        Name: writer.Name.slice(1),
        EndpointID: endpoint.EndpointID,
        MacAddress: endpoint.MacAddress,
        IPv4Address: '172.20.0.2/24',
        IPv6Address: '',
      };
    }
  }
  fs.writeFileSync(f.stateFile, JSON.stringify(f.saved));
  const r = await execute(t, f);
  assert.equal(r.result.code, 31);
  assert.equal(r.output.error.code, 'RECOVERY_AUTHORITY_CHANGED');
  assert.ok(!r.state.events.includes('up:api'));
  assert.ok(!fs.existsSync(join(f.audit, 'recovery-v5')));
  originals(f);
});

test(
  'batch27 persisted valid checkpoint refuses current store drift before starting writer',
  { timeout: 150000 },
  async (t) => {
    const f = await checkpoint(t),
      db = new DB(f.saved.paths.quota);
    try {
      db.exec("UPDATE deploy_test_evidence SET value=X'0002ff'");
    } finally {
      db.close();
    }
    const changed = dump(f.saved.paths),
      r = await execute(t, f);
    assert.equal(r.result.code, 31);
    assert.equal(r.output.error.code, 'STORE_MISMATCH');
    assert.ok(!r.state.events.includes('start:worker'));
    assert.ok(!r.state.events.includes('up:api'));
    assert.deepEqual(dump(f.saved.paths), changed, 'no stale B1 restore');
    const now = tree(f.audit);
    for (const [name, value] of Object.entries(f.old)) {
      assert.equal(now[name], value, name);
    }
  },
);

for (const fault of ['b1', 'source', 'pending', 'forbidden', 'start', 'publication']) {
  test('batch27 persisted valid checkpoint rejects ' + fault, { timeout: 150000 }, async (t) => {
    const f = await checkpoint(t);

    if (fault === 'b1') {
      const path = join(f.audit, 'snapshots/post-migration/llm/auth.sqlite');
      assert.ok(fs.existsSync(path));
      const db = new DB(path);
      try {
        db.exec('PRAGMA user_version=4');
      } finally {
        db.close();
      }
    }

    if (fault === 'source') {
      fs.appendFileSync(join(f.saved.root, 'scripts/deploy-core.mjs'), '\n// synthetic source drift\n');
    }

    if (fault === 'pending' || fault === 'forbidden') {
      const path = join(f.audit, 'engine.jsonl'),
        rows = fs.readFileSync(path, 'utf8').trim().split('\n'),
        seq = rows.length / 2 + 1;
      fs.appendFileSync(
        path,
        JSON.stringify({ seq, state: 'submitted', code: 'START_API' }) +
          '\n' +
          (fault === 'forbidden' ? JSON.stringify({ seq, state: 'settled', exit: 0 }) + '\n' : ''),
      );
    }

    if (fault === 'start' || fault === 'publication') {
      fs.writeFileSync(
        join(f.audit, fault === 'start' ? 'start-api-submission.json' : 'publication-submission.json'),
        '{}',
        { mode: 0o600 },
      );
    }

    const before = tree(f.audit),
      r = await execute(t, f);
    assert.equal(r.result.code, 31, JSON.stringify(r));
    assert.equal(
      r.output.error.code,
      {
        b1: 'RECOVERY_EVIDENCE_DRIFT',
        source: 'RECOVERY_SOURCE_DRIFT',
        pending: 'ADAPTER_REFUSED',
        forbidden: 'RECOVERY_POST_CHECKPOINT_DISPATCH',
        start: 'RECOVERY_NOT_PRESTART',
        publication: 'RECOVERY_NOT_PRESTART',
      }[fault],
    );
    assert.ok(!r.state.events.includes('start:worker'));
    assert.ok(!r.state.events.includes('up:api'));
    assert.deepEqual(tree(f.audit), before, 'refusal preserves even adversarial evidence');
    assert.deepEqual(dump(f.saved.paths), f.logical);
  });
}

test(
  'batch27 persisted recovery concurrency exactly one OS owner/adopter',
  { timeout: 150000 },
  async (t) => {
    const f = await checkpoint(t),
      first = child(t, ['apply', f.stateFile, f.profile, 'hold'], { supervised: f.saved });
    const deadline = Date.now() + 15000;
    while (!fs.existsSync(f.stateFile + '.held')) {
      assert.ok(Date.now() < deadline, 'first holder ready');
      await delay(25);
    }
    const contender = await child(t, ['apply', f.stateFile, f.profile], { supervised: f.saved }).done;
    assert.equal(contender.code, 2, JSON.stringify(contender));
    assert.ok(!fs.existsSync(join(f.audit, 'recovery-v5')));
    fs.writeFileSync(f.stateFile + '.go', 'go', { mode: 0o600 });
    const result = await first.done;
    assert.equal(result.code, 0, result.stdout + result.stderr);
    const output = JSON.parse(fs.readFileSync(f.stateFile + '.result')),
      state = JSON.parse(fs.readFileSync(f.stateFile + '.result-state'));
    success(f, { result, output, state });
  },
);

test(
  'batch27 persisted late recovery publication failure HOLD keeps original evidence and refuses second adoption',
  { timeout: 150000 },
  async (t) => {
    const f = await checkpoint(t),
      r = await execute(t, f, 'apply', 'late-publication');
    assert.equal(r.result.code, 31);
    assert.equal(r.state.events.filter((e) => e === 'migration:dispatch').length, 1);
    for (const event of ['start:worker', 'up:api', 'up:web']) {
      assert.equal(r.state.events.filter((e) => e === event).length, 1);
    }
    assert.ok(fs.existsSync(join(f.saved.stand, '.operation.lock')));
    assert.ok(!fs.existsSync(join(f.audit, 'complete.json')));
    assert.ok(fs.existsSync(join(f.audit, 'recovery-v5/publication-submission.json')));
    originals(f);
    const again = await execute(t, f, 'plan');
    assert.equal(again.result.code, 31);
    assert.equal(again.output.error.code, 'RECOVERY_ALREADY_ATTEMPTED');
  },
);

test(
  'batch27 persisted SIGKILL during recovery publication cannot be adopted again',
  { timeout: 150000 },
  async (t) => {
    const f = await checkpoint(t);
    const interrupted = await child(t, ['apply', f.stateFile, f.profile, 'crash-publication'], {
      supervised: f.saved,
    }).done;
    assert.equal(interrupted.code, 1, JSON.stringify(interrupted));
    const marker = JSON.parse(fs.readFileSync(f.stateFile + '.recovery-crash'));
    assert.notEqual(marker.pid, f.crash.pid);
    const state = JSON.parse(fs.readFileSync(f.stateFile + '.interrupted-state'));
    assert.equal(state.events.filter((e) => e === 'migration:dispatch').length, 1);
    for (const event of ['start:worker', 'up:api', 'up:web']) {
      assert.equal(state.events.filter((e) => e === event).length, 1);
    }
    assert.ok(fs.existsSync(join(f.saved.stand, '.operation.lock')));
    assert.ok(!fs.existsSync(join(f.audit, 'complete.json')));
    originals(f);
    const before = tree(f.audit),
      again = await execute(t, f, 'plan');
    assert.equal(again.result.code, 31);
    assert.equal(again.output.error.code, 'RECOVERY_ALREADY_ATTEMPTED');
    assert.deepEqual(tree(f.audit), before, 'new process cannot mutate interrupted recovery evidence');
  },
);

import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { spawnSync } from 'node:child_process';
import { DEPLOY_SUPERVISOR_PROGRAM } from './deploy-supervisor.mjs';
import { ATTEMPT } from './deploy-exact-restore-b97d0c7.mjs';
import {
  prepareExactRestore,
  parseRestoreArgs,
  superviseExactRestore,
  main,
  oldWorkerReadinessProgram,
} from './deploy-exact-restore-b97d0c7-cli.mjs';
import { createHash } from 'node:crypto';
import { ADAPTER_READY_PROBE } from './deploy-adapter.mjs';

const PROJECT = 'dip-public-images',
  STATE = '.local-public-images';
const DAEMON = 'e885af45-d5ea-4456-ad7e-9d1dfa757bf2';
const TARGETS = ['api', 'egress', 'llm-egress', 'openai-egress', 'web', 'worker'];
const pinned = {
  api: [
    'df6a6e0f770bf66cf713831b18a3e90062ce50536d0f68e448703f71d56732be',
    'sha256:4e6bfd6d7d17397c7b7f221017071bfb89c36eedc981931404bcec1fcc6ec271',
  ],
  worker: [
    '880ab21ac73b4b7cfe6e70fe733bf57c020a95487a19219957999bb3e87d0e26',
    'sha256:69bfb4e368e8f08e7ddfe162b628e94c35a5e6b72fa00749c5eaa213929787c1',
  ],
  web: [
    '26605392fb98ca8c5fc3c4a4b82c4d867a0aa9b51f6eb7a2b14b69e8d3571cb5',
    'sha256:2600bed41d215a0bddb31f141050510e09e20fb3bb8c12a3ba402616780c255d',
  ],
};
const WRITERS = ['api', 'worker', 'web'];
const TEST_JWT = 'a1b2c3'.repeat(16);
function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'exact-restore-test-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const state = join(root, STATE),
    audit = join(state, 'deploy-adapter-v1', ATTEMPT),
    lock = join(state, '.operation.lock');
  const home = join(root, 'home'),
    settings = join(home, '.local/state/diplom-public-images/llm');
  const mkdir = (p) => fs.mkdirSync(p, { recursive: true, mode: 0o700 });
  [audit, lock, settings, join(root, 'scripts')].forEach(mkdir);
  const put = (path, value) => {
    fs.writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value), { mode: 0o600 });
  };
  const save = (name, value) => put(join(audit, name), value);
  put(join(root, 'scripts/fixture.mjs'), '// source');
  for (const n of ['profile.json', 'llm-profile.json', 'compose.images.json', 'compose.llm-env.json']) {
    put(join(state, n), {});
  }
  put(join(state, 'profile.json'), { version: 1, project: PROJECT, cve: null });
  put(join(state, 'llm-profile.json'), { version: 6 });
  put(join(state, 'scan-jwt'), TEST_JWT);
  put(join(settings, 'llm.env'), 'UNPUBLISHED-NEW-CONFIG');
  put(join(settings, 'openrouter.key'), 'DO-NOT-READ-SECRET');
  fs.chmodSync(join(settings, 'openrouter.key'), 0o400);
  const identity = { dev: 7, ino: 11 };
  put(join(lock, 'deploy-adapter-owner.json'), { version: 2, nonce: ATTEMPT, kind: 'preserving-deployment' });
  save('supervisor.json', { version: 1, session: 'a'.repeat(64), identity });
  save('lease.json', { version: 2, project: PROJECT, nonce: ATTEMPT });
  const roles = [...TARGETS, 'auth-volume-init', 'scan-volume-init'];
  const old = roles.map((role, i) => ({
    role,
    id: pinned[role]?.[0] ?? String(i + 1).repeat(64),
    image: pinned[role]?.[1] ?? 'sha256:' + 'e'.repeat(64),
    startedAt: '2026-11-07T10:00:00.000Z',
  }));
  const custody = { version: 1, old: [], candidates: [] };
  const candidates = Object.fromEntries(
    TARGETS.map((role) => [
      role,
      {
        image: 'sha256:' + 'c'.repeat(64),
        tag: `dip-deploy-${role}:candidate-${ATTEMPT}`,
        oldImage: old.find((c) => c.role === role).image,
        oldTag: 'retained-old-tag',
      },
    ]),
  );
  save('recovery.json', {
    version: 2,
    nonce: ATTEMPT,
    project: PROJECT,
    daemon: DAEMON,
    services: TARGETS,
    interruptedServices: TARGETS,
    oldRecipe: 'recipe-old.json',
    candidateRecipe: 'recipe-candidate.json',
    old,
    migration: false,
    historyMigration: 'none',
    historyVersion: 5,
    referenceCustody: custody,
  });
  save('intent.json', {
    version: 2,
    nonce: ATTEMPT,
    project: PROJECT,
    daemon: DAEMON,
    kind: 'preserving-deployment',
    mode: 'app',
    services: TARGETS,
    old: old.filter((c) => TARGETS.includes(c.role)).map(({ role, id, image }) => ({ role, id, image })),
    lifecycle: false,
    referenceCustody: custody,
  });
  save('built.json', {
    version: 1,
    nonce: ATTEMPT,
    lifecycle: false,
    outcome: 'candidate-built-old-site-unchanged',
    candidates,
    referenceCustody: custody,
  });
  save('reference-custody.json', custody);
  save('recipe-old.json', { placeholder: '0'.repeat(96) });
  save('recipe-candidate.json', { placeholder: '0'.repeat(96) });
  for (const role of TARGETS) {
    save(`built-${role}.json`, { role, ...candidates[role] });
    save(`borrow-${role}.json`, {});
    save(`build-${role}-submission.json`, {});
  }
  for (const role of WRITERS) {
    const c = old.find((c) => c.role === role);
    save(`stop-${role}-submission.json`, { role, id: c.id, image: c.image });
    save(`stop-${role}-complete.json`, {
      id: c.id,
      exit: 0,
      startedAt: c.startedAt,
      finishedAt: '2026-11-07T11:00:00.000Z',
    });
    save(`stop-${role}-observation.json`, {
      role,
      dispatch: 'exit-zero',
      acknowledgement: 'id',
      sameControl: true,
      sameStart: true,
      exited: true,
      running: false,
      zeroPid: true,
      cleanWriterStop: true,
      exitCode: 0,
    });
  }
  const codes = [
    ...Array(6).fill('CANDIDATE_BUILD_FAILED'),
    ...Array(3).fill(['STOP_DISPATCH_FAILED', 'STOP_INSPECT_FAILED']).flat(),
    'RETAINED_IMAGE_INSPECT_FAILED',
  ];
  const journal = codes.flatMap((code, i) => [
    { seq: i + 1, state: 'submitted', code },
    ...(i === codes.length - 1 ? [] : [{ seq: i + 1, state: 'settled', exit: 0 }]),
  ]);
  save('engine.jsonl', journal.map((r) => JSON.stringify(r)).join('\n') + '\n');
  const calls = [],
    started = new Set();
  let statusCalls = 0;
  const topology = {
    network: [{ Name: 'synthetic-net', Id: 'd'.repeat(64), Containers: {} }],
    volume: [{ Name: 'synthetic-store', CreatedAt: '2026-11-07T09:00:00Z' }],
  };
  const containers = old.map((c) => ({
    Id: c.id,
    Image: c.image,
    Name: '/' + PROJECT + '-' + c.role + '-1',
    Path: 'node',
    Args: ['app'],
    Config: {
      Labels: { 'com.docker.compose.service': c.role },
      Entrypoint: ['node'],
      Cmd: ['app'],
      Env: c.role === 'api' ? ['SCAN_JWT_SECRET=' + TEST_JWT] : [],
    },
    HostConfig: {},
    NetworkSettings: { Networks: { 'synthetic-net': { NetworkID: 'd'.repeat(64) } } },
    Mounts: [{ Type: 'volume', Name: 'synthetic-store', Destination: '/data', Source: '/synthetic-store' }],
    RestartCount: 0,
    State: {
      StartedAt: c.startedAt,
      FinishedAt: '2026-11-07T11:00:00.000Z',
      Running: !WRITERS.includes(c.role) && !c.role.endsWith('volume-init'),
      Status: !WRITERS.includes(c.role) && !c.role.endsWith('volume-init') ? 'running' : 'exited',
      Pid: !WRITERS.includes(c.role) && !c.role.endsWith('volume-init') ? 10 : 0,
      ExitCode: 0,
      Error: '',
      OOMKilled: false,
      Paused: false,
      Restarting: false,
      Dead: false,
    },
  }));
  const run = async (args, options) => {
    calls.push(['engine', args]);
    assert.ok(options.timeout > 0 && options.timeout <= 30000);
    assert.equal(options.env.DOCKER_CONTEXT, undefined);

    if (args[0] === 'context') {
      return JSON.stringify('unix:///synthetic/docker.sock');
    }

    assert.equal(options.env.DOCKER_HOST, 'unix:///synthetic/docker.sock');

    if (['network', 'volume'].includes(args[0])) {
      assert.equal(args[1], 'inspect');

      return JSON.stringify(topology[args[0]]);
    }

    if (args[1] === 'exec') {
      assert.equal(args[0], 'container');
      assert.equal(args[2], pinned.worker[0]);
      assert.deepEqual(args.slice(3, 9), [
        'node',
        '--import',
        'tsx',
        '--input-type=module',
        '-e',
        ADAPTER_READY_PROBE,
      ]);

      return JSON.stringify({ ready: true });
    }

    if (args[1] === 'inspect') {
      assert.equal(args[0], 'container');

      if (args[2] !== '--format') {
        return JSON.stringify(containers);
      }

      assert.equal(args[2], '--format');

      return containers
        .map((c) =>
          JSON.stringify({
            ...c,
            Config: { ...c.Config, Env: [null], __keyPresent: false, __end: null },
            __end: null,
          }),
        )
        .join('\n');
    }

    assert.deepEqual(args.slice(0, 2), ['container', 'start']);
    assert.ok(!started.has(args[2]));
    started.add(args[2]);
    const c = containers.find((c) => c.Id === args[2]);
    assert.ok(c && WRITERS.includes(c.Config.Labels['com.docker.compose.service']));
    Object.assign(c.State, {
      Running: true,
      Status: 'running',
      Pid: 42,
      StartedAt: '2026-11-07T12:00:00.000Z',
      FinishedAt: '0001-01-01T00:00:00Z',
    });

    return c.Id + '\n';
  };
  const adapterFactory = (options) => ({
    async status() {
      statusCalls++;
      calls.push(['status']);
      const raw = await options.run(['container', 'inspect', ...containers.map((c) => c.Id)], {
        root,
        env: { DOCKER_HOST: 'unix:///synthetic/docker.sock' },
        timeout: 30000,
      });
      assert.deepEqual(
        JSON.parse(raw),
        containers,
        'raw private inspection must reach the validator unmodified',
      );

      return {
        project: PROJECT,
        daemon: DAEMON,
        hold: true,
        services: containers.map((c) => ({
          name: c.Config.Labels['com.docker.compose.service'],
          id: c.Id,
          image: c.Image,
          running: c.State.Running,
          healthy: c.State.Running,
          restartCount: c.RestartCount,
        })),
      };
    },
  });
  const options = {
    root,
    home,
    run,
    adapterFactory,
    inspectSupervisor: () => identity,
    requireSupervisor: () => ({
      identity,
      session: 'b'.repeat(64),
      verify() {
        calls.push(['lease']);
      },
    }),
    requestStatus: async (path) => {
      calls.push(['http', path]);

      return path === '/' ? 200 : 401;
    },
  };

  return {
    root,
    home,
    state,
    audit,
    lock,
    settings,
    save,
    put,
    calls,
    options,
    containers,
    topology,
    started,
    statusCalls: () => statusCalls,
  };
}

const engineStarts = (f) => f.calls.filter((c) => c[0] === 'engine' && c[1][1] === 'start');
const apply = async (f) => {
  const p = await prepareExactRestore(f.options);

  return prepareExactRestore({ ...f.options, apply: true, review: p.summary.review });
};

test('plan is read-only; apply starts exact IDs under lease, leaves evidence and operation lock intact', async (t) => {
  const f = fixture(t),
    before = fs.readdirSync(f.audit).sort();
  const original = fs.readFileSync(join(f.audit, 'engine.jsonl'));
  const p = await prepareExactRestore(f.options);
  assert.equal(p.summary.outcome, 'eligible-held');
  assert.match(p.summary.review, /^[a-f0-9]{64}$/);
  assert.deepEqual(fs.readdirSync(f.audit).sort(), before);
  assert.equal(engineStarts(f).length, 0);
  await assert.rejects(p.execute(), /EXACT_APPLY_REQUIRED/);
  const a = await prepareExactRestore({ ...f.options, apply: true, review: p.summary.review });
  const result = await a.execute();
  assert.equal(result.outcome, 'restored-held');
  assert.equal(result.siteServing, true);
  assert.equal(result.terminalized, false);
  assert.deepEqual(
    engineStarts(f).map((c) => c[1][2]),
    WRITERS.map((r) => pinned[r][0]),
  );
  assert.ok(f.statusCalls() > 20);
  assert.deepEqual(
    f.calls.filter((c) => c[0] === 'http').map((c) => c[1]),
    ['/', '/api/v1/auth/me'],
  );
  assert.deepEqual(fs.readFileSync(join(f.audit, 'engine.jsonl')), original);
  assert.deepEqual(fs.readdirSync(f.lock), ['deploy-adapter-owner.json']);
  assert.equal(fs.existsSync(join(f.audit, 'complete.json')), false);
  await assert.rejects(prepareExactRestore(f.options), /EXACT_ALREADY_ATTEMPTED/);
});

test('wrong review hash refuses without staging or starts', async (t) => {
  const f = fixture(t);
  await assert.rejects(
    prepareExactRestore({ ...f.options, apply: true, review: '0'.repeat(64) }),
    /EXACT_REVIEW_MISMATCH/,
  );
  assert.equal(engineStarts(f).length, 0);
  assert.ok(!fs.existsSync(join(f.audit, 'exact-old-restore-b97d0c7-v1')));
});

for (const artifact of [
  'fenced.json',
  'helper-created.json',
  'start-api-intent.json',
  'history-migration-intent.json',
  'complete.json',
]) {
  test(`reject ${artifact} before engine access`, async (t) => {
    const f = fixture(t);
    f.save(artifact, {});
    await assert.rejects(prepareExactRestore(f.options));
    assert.equal(f.calls.length, 0);
  });
}

test('pending mutation, unknown dispatch and settled tails refuse before engine access', async (t) => {
  for (const replacement of ['START_DISPATCH_FAILED', 'FUTURE_READ_FAILED']) {
    const f = fixture(t),
      path = join(f.audit, 'engine.jsonl');
    f.put(path, fs.readFileSync(path, 'utf8').replace('RETAINED_IMAGE_INSPECT_FAILED', replacement));
    await assert.rejects(prepareExactRestore(f.options));
    assert.equal(f.calls.length, 0);
  }
});

test('busy supervisor refuses apply before any filesystem or engine work', async (t) => {
  const f = fixture(t);
  f.options.requireSupervisor = () => {
    throw Error('busy');
  };
  await assert.rejects(prepareExactRestore({ ...f.options, apply: true, review: '0'.repeat(64) }), /busy/);
  assert.equal(f.calls.length, 0);
});

test('status failure is admission failure; stopped old state is otherwise supported', async (t) => {
  const f = fixture(t);
  f.options.adapterFactory = () => ({
    status: async () => {
      throw Error('namespace-refused');
    },
  });
  await assert.rejects(prepareExactRestore(f.options), /namespace-refused/);
  assert.equal(engineStarts(f).length, 0);
});

for (const target of ['published', 'new-config', 'owner', 'journal', 'source']) {
  test(`review binds ${target} drift`, async (t) => {
    const f = fixture(t),
      p = await prepareExactRestore(f.options);
    const paths = {
      published: join(f.state, 'compose.images.json'),
      'new-config': join(f.settings, 'llm.env'),
      owner: join(f.lock, 'deploy-adapter-owner.json'),
      journal: join(f.audit, 'engine.jsonl'),
      source: join(f.root, 'scripts/fixture.mjs'),
    };
    fs.appendFileSync(paths[target], ' ');
    await assert.rejects(prepareExactRestore({ ...f.options, apply: true, review: p.summary.review }));
    assert.equal(engineStarts(f).length, 0);
  });
}

test('exact old stopped epoch drift refuses', async (t) => {
  const f = fixture(t);
  f.containers[0].State.FinishedAt = '2026-11-07T11:01:00.000Z';
  await assert.rejects(prepareExactRestore(f.options), /EXACT_STOPPED_EPOCH/);
});

test('symlinked owner refuses without following it', async (t) => {
  const f = fixture(t),
    path = join(f.lock, 'deploy-adapter-owner.json');
  fs.renameSync(path, join(f.root, 'owner.json'));
  fs.symlinkSync(join(f.root, 'owner.json'), path);
  await assert.rejects(prepareExactRestore(f.options));
  assert.equal(engineStarts(f).length, 0);
});

test('uncertain start produces HOLD, retains intent, never retries or starts another writer', async (t) => {
  const f = fixture(t),
    run = f.options.run;
  f.options.run = async (args, opts) => {
    if (args[1] === 'start') {
      await run(args, opts);
      throw Error('ambiguous-timeout');
    }

    return run(args, opts);
  };
  const a = await apply(f);
  await assert.rejects(a.execute(), /EXACT_RESTORE_HOLD/);
  assert.equal(engineStarts(f).length, 1);
  const records = fs.readdirSync(join(f.audit, 'exact-old-restore-b97d0c7-v1'));
  assert.ok(records.includes('start-api-intent.json'));
  assert.ok(records.includes('hold.json'));
  assert.ok(!records.includes('restored-held.json'));
});

test('readiness error leaves all starts held without falsely claiming serving', async (t) => {
  const f = fixture(t);
  f.options.requestStatus = async () => 503;
  const a = await apply(f);
  await assert.rejects(a.execute(), /EXACT_RESTORE_HOLD/);
  assert.equal(engineStarts(f).length, 3);
  assert.ok(!fs.existsSync(join(f.audit, 'exact-old-restore-b97d0c7-v1/restored-held.json')));
});

test('adapter status transport cannot submit mutations', async (t) => {
  const f = fixture(t);
  f.options.adapterFactory = (options) => ({
    status: () =>
      options.run(['container', 'start', pinned.api[0]], {
        env: { DOCKER_HOST: 'unix:///synthetic/docker.sock' },
        timeout: 1000,
      }),
  });
  await assert.rejects(prepareExactRestore(f.options), /EXACT_STATUS_MUTATION_FORBIDDEN/);
  assert.equal(engineStarts(f).length, 0);
});

test('network/volume identity changes invalidate reviewed plan', async (t) => {
  for (const kind of ['network', 'volume']) {
    const f = fixture(t),
      p = await prepareExactRestore(f.options);

    if (kind === 'network') {
      f.topology.network[0].Id = 'f'.repeat(64);
    } else {
      f.topology.volume[0].CreatedAt = '2026-11-07T10:00:00Z';
    }

    await assert.rejects(
      prepareExactRestore({ ...f.options, apply: true, review: p.summary.review }),
      /EXACT_REVIEW_MISMATCH/,
    );
    assert.equal(engineStarts(f).length, 0);
  }
});

test('control drift after first start halts before any further start', async (t) => {
  const f = fixture(t),
    run = f.options.run;
  f.options.run = async (args, opts) => {
    const out = await run(args, opts);

    if (args[1] === 'start') {
      f.containers[0].HostConfig = { Privileged: true };
    }

    return out;
  };
  const a = await apply(f);
  await assert.rejects(a.execute(), /EXACT_RESTORE_HOLD/);
  assert.equal(engineStarts(f).length, 1);
});

for (const invalid of [
  'mismatch',
  'missing',
  'duplicate',
  'nonhex',
  'short',
  'long',
  'newline',
  'mode',
  'symlink',
]) {
  test(`JWT binding rejects ${invalid} before starts`, async (t) => {
    const f = fixture(t),
      api = f.containers.find((c) => c.Id === pinned.api[0]),
      path = join(f.state, 'scan-jwt');

    if (invalid === 'mismatch') {
      api.Config.Env = ['SCAN_JWT_SECRET=' + 'f'.repeat(96)];
    }

    if (invalid === 'missing') {
      api.Config.Env = [];
    }

    if (invalid === 'duplicate') {
      api.Config.Env.push('SCAN_JWT_SECRET=' + TEST_JWT);
    }

    if (invalid === 'nonhex') {
      f.put(path, 'z'.repeat(96));
    }

    if (invalid === 'short') {
      f.put(path, 'a'.repeat(95));
    }

    if (invalid === 'long') {
      f.put(path, 'a'.repeat(97));
    }

    if (invalid === 'newline') {
      f.put(path, 'a'.repeat(95) + '\n');
    }

    if (invalid === 'mode') {
      fs.chmodSync(path, 0o644);
    }

    if (invalid === 'symlink') {
      fs.renameSync(path, join(f.root, 'private-jwt'));
      fs.symlinkSync(join(f.root, 'private-jwt'), path);
    }

    await assert.rejects(prepareExactRestore(f.options));
    assert.equal(engineStarts(f).length, 0);
  });
}

test('0400 JWT matches raw API Env without persisting bytes/hash or emitting raw stdout', async (t) => {
  const f = fixture(t);
  fs.chmodSync(join(f.state, 'scan-jwt'), 0o400);
  const logs = [],
    streams = [],
    output = [];
  for (const method of ['log', 'error', 'warn', 'info', 'debug']) {
    t.mock.method(console, method, (...args) => logs.push(args));
  }
  for (const stream of [process.stdout, process.stderr]) {
    t.mock.method(stream, 'write', (chunk, ...args) => {
      streams.push(String(chunk));
      args.find((a) => typeof a === 'function')?.();

      return true;
    });
  }
  const plan = await prepareExactRestore(f.options);
  assert.equal(
    await main(['--apply', '--nonce', ATTEMPT, '--review', plan.summary.review], {
      ...f.options,
      hasSupervisor: () => true,
      print: (text) => output.push(text),
    }),
    0,
  );
  const recovery = join(f.audit, 'exact-old-restore-b97d0c7-v1');
  const audit = fs
    .readdirSync(recovery)
    .map((name) => fs.readFileSync(join(recovery, name), 'utf8'))
    .join('\n');
  const visible = JSON.stringify({ logs, streams, output, summary: plan.summary }) + audit;
  assert.ok(!visible.includes(TEST_JWT));
  assert.ok(!visible.includes(createHash('sha256').update(TEST_JWT).digest('hex')));
  assert.ok(!visible.includes('SCAN_JWT_SECRET='));
  assert.deepEqual(logs, []);
  assert.deepEqual(streams, []);
  assert.equal(JSON.parse(output[0]).outcome, 'restored-held');
  assert.ok(fs.existsSync(join(recovery, 'worker-readiness.json')));
});

test('raw transport failure stdout/stderr and secret message never escape the wrapper', async (t) => {
  const f = fixture(t),
    run = f.options.run,
    output = [],
    logs = [];
  for (const method of ['log', 'error', 'warn']) {
    t.mock.method(console, method, (...args) => logs.push(args));
  }
  f.options.run = async (args, options) => {
    if (args[0] === 'container' && args[1] === 'inspect' && !args.includes('--format')) {
      const error = Error('RAW-INSPECT-' + TEST_JWT);
      error.stdout = 'SCAN_JWT_SECRET=' + TEST_JWT;
      error.stderr = TEST_JWT;
      throw error;
    }

    return run(args, options);
  };
  assert.equal(await main(['--plan'], { ...f.options, print: (text) => output.push(text) }), 1);
  assert.equal(JSON.parse(output[0]).code, 'EXACT_ENGINE_FAILED');
  assert.ok(!JSON.stringify({ logs, output }).includes(TEST_JWT));
  assert.deepEqual(logs, []);
  assert.equal(engineStarts(f).length, 0);
});

test('a status adapter which skips raw JWT binding cannot authorize starts', async (t) => {
  const f = fixture(t);
  f.options.adapterFactory = () => ({ status: async () => ({}) });
  await assert.rejects(prepareExactRestore(f.options), /EXACT_JWT_BINDING_NOT_OBSERVED/);
  assert.equal(engineStarts(f).length, 0);
});

test('running worker returning CHAIN_NOT_READY times out held; web never starts', async (t) => {
  const f = fixture(t),
    run = f.options.run;
  let clock = 0,
    probes = 0;
  f.options.now = () => clock;
  f.options.sleep = async () => {
    clock += 120001;
  };
  f.options.run = async (args, options) => {
    if (args[1] === 'exec') {
      probes++;
      assert.equal(args[2], pinned.worker[0]);

      return JSON.stringify({ ready: false, reason: 'CHAIN_NOT_READY' });
    }

    return run(args, options);
  };
  const a = await apply(f);
  await assert.rejects(a.execute(), /EXACT_RESTORE_HOLD/);
  assert.ok(probes > 0);
  assert.equal(engineStarts(f).length, 2);
  const held = JSON.parse(fs.readFileSync(join(f.audit, 'exact-old-restore-b97d0c7-v1/hold.json')));
  assert.equal(held.code, 'EXACT_READINESS_TIMEOUT');
  assert.ok(!fs.existsSync(join(f.audit, 'exact-old-restore-b97d0c7-v1/worker-readiness.json')));
  assert.ok(!fs.existsSync(join(f.audit, 'exact-old-restore-b97d0c7-v1/restored-held.json')));
});

test('worker probe uses published operations/CVE contract and binds receipt to published bundle', async (t) => {
  const profile = { cve: { manifestDigest: 'sha256:' + '6'.repeat(64), artifactSha256: '7'.repeat(64) } };
  const program = oldWorkerReadinessProgram(profile, { operations: true });
  assert.ok(program.includes('publicResourceEnvelope'));
  assert.ok(program.includes("policy!=='public-hub-resources-v2'"));
  assert.ok(program.includes('preflightVulnDbBundle'));
  assert.ok(program.includes('CHAIN_NOT_READY'));
  assert.ok(!program.includes('localWorkerReady'));
  assert.equal(oldWorkerReadinessProgram({ cve: null }, {}), ADAPTER_READY_PROBE);
  const f = fixture(t),
    run = f.options.run;
  f.put(join(f.state, 'profile.json'), profile);
  f.put(join(f.state, 'llm-profile.json'), { version: 6, operations: true });
  f.options.run = async (args, options) => {
    if (args[1] === 'exec') {
      assert.equal(args[8], program);
      assert.ok(options.timeout <= 15000);

      return JSON.stringify({ ready: true, manifest: 'wrong-manifest', bundle: profile.cve.artifactSha256 });
    }

    return run(args, options);
  };
  const a = await apply(f);
  await assert.rejects(a.execute(), /EXACT_RESTORE_HOLD/);
  assert.equal(engineStarts(f).length, 2);
  const held = JSON.parse(fs.readFileSync(join(f.audit, 'exact-old-restore-b97d0c7-v1/hold.json')));
  assert.equal(held.code, 'EXACT_WORKER_CVE_BINDING');
});

test('supervisor wrapper uses existing recover action and this CLI entry, strips inherited FD environment', async () => {
  let captured;
  const code = await superviseExactRestore(
    '/synthetic',
    ['--apply', '--nonce', ATTEMPT, '--review', 'a'.repeat(64)],
    (...args) => {
      captured = args;
      const child = new EventEmitter();
      queueMicrotask(() => child.emit('exit', 0, null));

      return child;
    },
  );
  assert.equal(code, 0);
  assert.equal(captured[0], '/usr/bin/python3');
  assert.ok(captured[1].some((s) => s.endsWith('/deploy-exact-restore-b97d0c7-cli.mjs')));
  assert.equal(captured[1][7], 'recover');
  assert.equal(captured[2].env.DIP_DEPLOY_SUPERVISOR_FD, undefined);
});

test('real existing OS supervisor lease is inherited and excludes independent probes; inode retained', (t) => {
  const f = fixture(t),
    path = join(f.state, '.deploy-supervisor-v1.lock');
  f.put(path, '');
  const before = fs.lstatSync(path);
  const worker = join(f.root, 'synthetic-supervisor-worker.mjs');
  const module = new URL('./deploy-supervisor.mjs', import.meta.url).href;
  f.put(
    worker,
    `import { requireDeploySupervisor, inspectDeploySupervisor } from ${JSON.stringify(module)};
    const root = process.argv[2]; const lease = requireDeploySupervisor(root); lease.verify();
    let busy = false; try { inspectDeploySupervisor(root); } catch { busy = true; }
    if (!busy) process.exit(9); console.log(JSON.stringify({ owned: true, busy }));`,
  );
  const r = spawnSync(
    '/usr/bin/python3',
    ['-I', '-c', DEPLOY_SUPERVISOR_PROGRAM, f.root, f.state, process.execPath, worker, 'recover', f.root],
    { cwd: f.root, encoding: 'utf8', timeout: 10000 },
  );
  assert.equal(r.error, undefined);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { owned: true, busy: true });
  const after = fs.lstatSync(path);
  assert.equal(after.ino, before.ino);
  assert.equal(after.size, 0);
});

test('real recover supervisor never creates a missing lock or runs child', (t) => {
  const f = fixture(t),
    worker = join(f.root, 'must-not-run.mjs');
  f.put(worker, 'process.exit(9);');
  const r = spawnSync(
    '/usr/bin/python3',
    ['-I', '-c', DEPLOY_SUPERVISOR_PROGRAM, f.root, f.state, process.execPath, worker, 'recover', '--apply'],
    { cwd: f.root, encoding: 'utf8', timeout: 10000 },
  );
  assert.equal(r.status, 1);
  assert.equal(fs.existsSync(join(f.state, '.deploy-supervisor-v1.lock')), false);
});

test('CLI strictly parses exact nonce/review and returns sanitized HOLD only', async () => {
  assert.deepEqual(parseRestoreArgs(['--plan']), { apply: false });
  for (const args of [
    [],
    ['--apply'],
    ['--plan', '--apply'],
    ['--apply', '--nonce', '0'.repeat(32), '--review', 'a'.repeat(64)],
  ]) {
    assert.throws(() => parseRestoreArgs(args));
  }
  const output = [];
  assert.equal(
    await main(['--plan'], {
      prepare: async () => {
        throw Error('SECRET-RAW-ERROR');
      },
      print: (s) => output.push(s),
    }),
    1,
  );
  assert.ok(!output.join('').includes('SECRET'));
  assert.equal(JSON.parse(output[0]).outcome, 'hold');
});

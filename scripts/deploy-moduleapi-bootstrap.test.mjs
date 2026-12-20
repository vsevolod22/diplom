// Fake engine only. The probes run on disposable SQLite/filesystem fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { main, parseArgs } from './deploy.mjs';
import { createAdapter, MODULEAPI_BOOTSTRAP_STORE_PROBE } from './deploy-adapter.mjs';
import { runAuthSchemaProbe } from './deploy-auth-chat-consent.fixture.mjs';
import { PUBLIC_AUTH_CURRENT_SCHEMA_PROBE } from './public-llm-stand.mjs';
import { PROJECT, expectedConfig } from './public-image-stand.mjs';
import { ROOT, fixture, sha } from './public-refresh-cve-fixtures.mjs';

const stateFiles = ['profile.json', 'compose.images.json'];
const settingsNames = ['llm.env', 'openai-deployment.json', 'moduleapi-deployment.json'];
const service = (container) => container.Config.Labels['com.docker.compose.service'];
const writePrivate = (path, text) => fs.writeFileSync(path, text, { mode: 0o600 });

function baseline(t) {
  const f = fixture(t);
  const model = expectedConfig(f.root);
  const home = join(f.root, 'test-home');
  const settings = join(home, '.local/state/diplom-public-images/llm');
  const auth = join(f.root, 'auth-fixture');
  const scratch = join(f.root, 'scratch');
  for (const dir of [home, auth, scratch]) {
    fs.mkdirSync(dir, { mode: 0o700 });
  }
  writePrivate(join(f.stand, 'profile.json'), JSON.stringify({ version: 1, project: PROJECT, cve: null }));
  fs.unlinkSync(join(f.stand, 'compose.cve.json'));
  fs.unlinkSync(join(f.stand, 'scan-jwt')); // Probe must not open the host JWT.
  for (const name of [
    'server/api/src/auth/auth.store.ts',
    'server/api/src/auth/auth.controller.ts',
    'server/deploy/public-stand.nginx.conf',
    'src/shared/api/auth/accountSecurity.ts',
    'src/shared/api/auth/chatConsent.ts',
  ]) {
    const destination = join(f.root, name);
    fs.mkdirSync(dirname(destination), { recursive: true });
    fs.copyFileSync(join(ROOT, name), destination);
  }
  f.containers = Object.entries(model.services).map(([name, spec], index) => {
    const container = f.makeContainer(name, spec, index);
    const command = [...(container.Config.Entrypoint ?? []), ...container.Config.Cmd];
    container.Path = command[0];
    container.Args = command.slice(1);
    for (const mount of container.Mounts) {
      mount.Driver = 'local';
      mount.Source = `/fixture/volumes/${mount.Name}`;
    }

    return container;
  });
  f.volumes.forEach((volume) => {
    volume.Scope = 'local';
  });
  f.attachments();
  const credentialVolume = {
    Name: 'moduleapi-secrets',
    Driver: 'local',
    Scope: 'local',
    Mountpoint: '/fixture/volumes/moduleapi-secrets',
    Options: null,
    Labels: { 'org.diplom.moduleapi-secret': 'v1', 'org.diplom.moduleapi-secret.claim': 'b'.repeat(32) },
  };
  const calls = [];
  const injected = { consumers: '', authReply: '{"version":5}', useRealAuth: false };
  const run = async (args, options) => {
    calls.push(args);
    assert.ok(
      (args[0] === 'context' && args[1] === 'inspect') ||
        args[0] === 'info' ||
        (['image', 'volume', 'network'].includes(args[0]) && ['ls', 'inspect'].includes(args[1])) ||
        (args[0] === 'container' && ['ls', 'inspect', 'exec'].includes(args[1])),
      `unexpected Docker command ${args.slice(0, 2)}`,
    );
    assert.ok(!args.some((arg) => arg.includes('dip-local-full') || arg.includes('.local-stand')));
    assert.ok(!Object.hasOwn(options.env, 'SCAN_JWT_SECRET'));

    if (args[0] !== 'context') {
      assert.equal(options.env.DOCKER_HOST, f.endpoint);
    }

    if (args[0] === 'info') {
      return JSON.stringify({ id: 'fixture-daemon-8081', memory: 8 * 1024 ** 3, cpus: 4 });
    }

    if (args[0] === 'volume' && args[1] === 'inspect' && args[2] === credentialVolume.Name) {
      return JSON.stringify(injected.missingVolume ? [] : [credentialVolume]);
    }

    if (args[0] === 'container' && args[1] === 'ls' && args.includes(`volume=${credentialVolume.Name}`)) {
      assert.ok(args.includes('--all'), 'stopped credential consumers must count');

      return injected.consumers;
    }

    if (args[0] === 'container' && args[1] === 'exec') {
      const api = f.containers.find((container) => service(container) === 'api');
      assert.equal(api.State.Running, true);
      assert.deepEqual(args.slice(2, 5), [api.Id, 'node', '-e']);

      if (args[5] === PUBLIC_AUTH_CURRENT_SCHEMA_PROBE) {
        assert.deepEqual(args.slice(6), ['exact']);

        if (!injected.useRealAuth) {
          return injected.authReply;
        }

        const probe = runAuthSchemaProbe({
          root: ROOT,
          path: join(auth, 'auth.sqlite'),
          scratch,
          mode: 'exact',
        });

        if (probe.status !== 0) {
          throw Error('synthetic auth probe failure');
        }

        return probe.stdout;
      }

      assert.deepEqual(args.slice(5), [MODULEAPI_BOOTSTRAP_STORE_PROBE]);
      const program = MODULEAPI_BOOTSTRAP_STORE_PROBE.replaceAll('/auth/', `${auth}/`);
      const probe = spawnSync(process.execPath, ['-e', program], {
        env: {},
        encoding: 'utf8',
        timeout: 5000,
      });
      assert.equal(probe.status, 0, probe.stderr);
      injected.afterStoreProbe?.(api);

      return probe.stdout;
    }

    return f.docker(args, options);
  };
  const factory = () =>
    createAdapter({
      root: f.root,
      home,
      run,
      checkSource: () => assert.fail('candidate qualification is not a plan operation'),
      http: () => assert.fail('HTTP is not a plan operation'),
    });

  return Object.assign(f, {
    auth,
    scratch,
    settings,
    credentialVolume,
    injected,
    adapterCalls: calls,
    factory,
    model,
  });
}

async function cli(t, f, argv = ['moduleapi-bootstrap']) {
  const names = fs.readdirSync(f.stand);
  const before = stateFiles.map((name) => fs.readFileSync(join(f.stand, name)));
  const output = t.mock.method(console, 'log', () => {});
  const exit = await main(argv, f.factory);
  assert.equal(output.mock.callCount(), 1);
  const result = JSON.parse(output.mock.calls[0].arguments[0]);
  assert.deepEqual(fs.readdirSync(f.stand), names, 'plan must not create locks, receipts, or pending state');
  assert.deepEqual(
    stateFiles.map((name) => fs.readFileSync(join(f.stand, name))),
    before,
  );

  return { exit, result };
}

test('real CLI accepts only plan flags and refuses --apply before loading any adapter', async (t) => {
  for (const option of [[], ['--plan'], ['--dry-run']]) {
    assert.equal(parseArgs(['moduleapi-bootstrap', ...option]).apply, false);
  }
  for (const [flags, code] of [
    [['--apply'], 'DEPLOY_BOOTSTRAP_PLAN_ONLY'],
    [['--services', 'api'], 'DEPLOY_USAGE'],
    [['--plan', '--dry-run'], 'DEPLOY_USAGE'],
  ]) {
    const output = t.mock.method(console, 'log', () => {});
    try {
      assert.equal(
        await main(['moduleapi-bootstrap', ...flags], () => assert.fail('adapter must not load')),
        1,
      );
      assert.equal(JSON.parse(output.mock.calls[0].arguments[0]).code, code);
    } finally {
      output.mock.restore();
    }
  }
});

test('B0 with real A5 account data and no descriptors reports origin observations only', async (t) => {
  const f = baseline(t);
  const path = join(f.auth, 'auth.sqlite');
  const { environment } = f.model.services.api;
  const keys = [
    'AUTH_ORIGIN',
    'AUTH_ALLOW_INSECURE_LOCAL_HTTP',
    'SCAN_BROWSER_ALLOWED_USER_IDS',
    'SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS',
  ];
  const authEnvironment = Object.fromEntries(keys.map((key) => [key, environment[key]]));
  const seed = spawnSync(
    process.execPath,
    [
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      `
    import {AuthStore} from './src/auth/auth.store.ts';
    import DB from 'better-sqlite3';
    const auth = new AuthStore(); auth.assertAvailable(); auth.onModuleDestroy();
    const db = new DB(process.env.AUTH_DB_PATH);
    db.exec("INSERT INTO users VALUES('fixture-account','fixture@example.test','fixture-salt',X'00ff')");
    db.close();`,
    ],
    {
      cwd: join(ROOT, 'server/api'),
      env: { PATH: '/usr/bin:/bin', ...authEnvironment, TMPDIR: f.scratch, AUTH_DB_PATH: path },
      encoding: 'utf8',
      timeout: 10000,
    },
  );
  assert.equal(seed.status, 0, seed.stderr);
  const before = fs.readFileSync(path);
  f.injected.useRealAuth = true;
  const { exit, result } = await cli(t, f, ['moduleapi-bootstrap', '--plan']);
  assert.equal(exit, 0);
  assert.deepEqual(result, {
    ok: true,
    mode: 'moduleapi-bootstrap',
    phase: 'plan',
    state: 'unchanged',
    ready: false,
    applySupported: false,
    origin: {
      profile: 'B0',
      cve: null,
      authSchema: 5,
      llmStores: 'absent',
      moduleApiVolume: 'metadata-valid-unused',
    },
    services: ['api', 'egress', 'llm-egress', 'openai-egress', 'web', 'worker'],
    interruptedServices: ['api', 'egress', 'web', 'worker'],
    addedNetworks: ['llm_internal', 'llm_uplink', 'openai_internal', 'openai_uplink'],
    settings: { status: 'missing', missingFiles: settingsNames },
    candidateQualified: false,
    preservationVerified: false,
  });
  assert.deepEqual(fs.readFileSync(path), before);
  assert.deepEqual(fs.readdirSync(f.auth), ['auth.sqlite']);
});

test('protected settings presence is metadata-only and never counts as candidate qualification', async (t) => {
  const f = baseline(t);
  fs.mkdirSync(f.settings, { recursive: true, mode: 0o700 });
  for (const name of settingsNames) {
    writePrivate(join(f.settings, name), 'fixture sentinel, deliberately not a configuration');
  }
  const { exit, result } = await cli(t, f);
  assert.equal(exit, 0);
  assert.deepEqual(result.settings, { status: 'present-unvalidated', missingFiles: [] });
  assert.equal(result.ready, false);
  assert.equal(result.candidateQualified, false);
  assert.ok(!JSON.stringify(result).includes('fixture sentinel'));
});

test('unsafe protected settings remain separate from the observed origin', async (t) => {
  const f = baseline(t);
  fs.mkdirSync(f.settings, { recursive: true, mode: 0o700 });
  fs.symlinkSync('inert-missing-fixture', join(f.settings, 'moduleapi-deployment.json'));
  const { exit, result } = await cli(t, f);
  assert.equal(exit, 0);
  assert.deepEqual(result.settings, { status: 'unsafe', missingFiles: [] });
  assert.equal(result.origin.authSchema, 5);
  assert.equal(result.ready, false);
});

for (const [label, change, error] of [
  [
    'stopped B0',
    (f) => {
      for (const container of f.containers) {
        Object.assign(container.State, { Running: false, Status: 'exited', Pid: 0 });
      }
      f.attachments();
    },
    'DEPLOY_BOOTSTRAP_ORIGIN_STOPPED',
  ],
  [
    'foreign namespace member',
    (f) => {
      f.extraCensus = { container: [`${PROJECT}-stray-1\tforeign`] };
    },
    'DEPLOY_BOOTSTRAP_ORIGIN',
  ],
  [
    'mismatched image pin',
    (f) => {
      const path = join(f.stand, 'compose.images.json');
      const pins = JSON.parse(fs.readFileSync(path, 'utf8'));
      pins.services.api.image = `sha256:${sha('different-pinned-image')}`;
      writePrivate(path, JSON.stringify(pins));
    },
    'DEPLOY_BOOTSTRAP_ORIGIN',
  ],
  [
    'existing publication',
    (f) => {
      writePrivate(join(f.stand, 'llm-profile.json'), '{}');
    },
    'DEPLOY_BOOTSTRAP_ORIGIN',
  ],
  [
    'shared HOLD',
    (f) => {
      fs.mkdirSync(join(f.stand, '.operation.lock'), { mode: 0o700 });
    },
    'DEPLOY_LOCKED',
  ],
  [
    'pending publication',
    (f) => {
      writePrivate(join(f.stand, '.adapter-pending-llm-profile.json'), '{}');
    },
    'DEPLOY_BOOTSTRAP_ORIGIN',
  ],
  [
    'unproved A5 candidate',
    (f) => {
      fs.unlinkSync(join(f.root, 'src/shared/api/auth/chatConsent.ts'));
    },
    'DEPLOY_BOOTSTRAP_A5_REQUIRED',
  ],
  [
    'missing credential volume',
    (f) => {
      f.injected.missingVolume = true;
    },
    'DEPLOY_BOOTSTRAP_VOLUME',
  ],
  [
    'unexpected provisioning metadata',
    (f) => {
      f.credentialVolume.Labels['org.diplom.moduleapi-secret.claim'] = 'bad';
    },
    'DEPLOY_BOOTSTRAP_VOLUME',
  ],
  [
    'stopped credential consumer',
    (f) => {
      f.injected.consumers = sha('stopped-consumer');
    },
    'DEPLOY_BOOTSTRAP_VOLUME',
  ],
]) {
  test(`refuses ${label} without executing a container probe or writing state`, async (t) => {
    const f = baseline(t);
    change(f);
    const { exit, result } = await cli(t, f);
    assert.equal(exit, error === 'DEPLOY_LOCKED' ? 2 : 1);
    assert.equal(result.code, error);
    assert.ok(!f.adapterCalls.some((args) => args[1] === 'exec'));

    if (label === 'foreign namespace member') {
      assert.ok(!f.adapterCalls.some((args) => args[0] === 'container' && args[1] === 'inspect'));
    }
  });
}

test('existing A4 and malformed Auth receipts refuse without a store probe', async (t) => {
  for (const authReply of ['{"version":4}', '{"version":5,"extra":"private fixture"}']) {
    await t.test(authReply.includes('extra') ? 'malformed' : 'A4', async (sub) => {
      const f = baseline(sub);
      f.injected.authReply = authReply;
      const { exit, result } = await cli(sub, f);
      assert.equal(exit, 1);
      assert.equal(result.code, 'DEPLOY_BOOTSTRAP_A5_REQUIRED');
      assert.equal(f.adapterCalls.filter((args) => args[1] === 'exec').length, 1);
      assert.ok(!JSON.stringify(result).includes('private fixture'));
    });
  }
});

for (const name of [
  'llm-history.sqlite',
  'llm-usage.sqlite-journal',
  'llm-history.sqlite-wal',
  'llm-history.sqlite-shm',
]) {
  test(`refuses ${name}, even as a dangling link`, async (t) => {
    const f = baseline(t);
    fs.symlinkSync('inert-missing-fixture', join(f.auth, name));
    const { exit, result } = await cli(t, f);
    assert.equal(exit, 1);
    assert.equal(result.code, 'DEPLOY_BOOTSTRAP_STORES');
    assert.equal(fs.readlinkSync(join(f.auth, name)), 'inert-missing-fixture');
  });
}

test('API epoch drift across the two probes cannot earn a plan', async (t) => {
  const f = baseline(t);
  f.injected.afterStoreProbe = (api) => {
    api.State.StartedAt = '2026-10-02T00:00:00Z';
  };
  const { exit, result } = await cli(t, f);
  assert.equal(exit, 1);
  assert.equal(result.code, 'DEPLOY_BOOTSTRAP_ORIGIN');
});

test('ordinary web and app plans on unpublished B0 still refuse before contacting the engine', async (t) => {
  const f = baseline(t);
  const adapter = await f.factory();
  await assert.rejects(adapter.preflight({ mode: 'web', services: ['web'], options: {} }), {
    code: 'DEPLOY_PREFLIGHT',
  });
  await assert.rejects(
    adapter.preflight({ mode: 'app', services: ['api', 'web', 'openai-egress'], options: {} }),
    { code: 'DEPLOY_PREFLIGHT' },
  );
  assert.deepEqual(f.adapterCalls, []);
});

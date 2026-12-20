// Pure offline descriptor/config/coordinator tests: no Docker, native stores or live migration.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import {
  PUBLIC_LLM_ENV,
  PUBLIC_LLM_CURRENT_ENV,
  PUBLIC_LLM_NVIDIA_ENV,
  PUBLIC_LLM_NVIDIA_PROFILE,
  PUBLIC_LLM_DOTS_ENV,
  PUBLIC_LLM_DOTS_PROFILE,
  PUBLIC_LLM_REPORT4K_ENV,
  PUBLIC_LLM_REPORT4K_PROFILE,
  PUBLIC_LLM_TIMING,
  parsePublicLlmConfig,
  validateLlmSelection,
  validatePublicLlmTransition,
  validatePublicLlmExistingBuildSelection,
  loadPublicLlmSettings,
  readPublicLlmBinding,
  publicLlmEnvironmentOverlay,
  expectedPublicLlmConfig,
  validatePublicLlmConfig,
  validatePublicLlmContainer,
  upgradePublicLlmTimeout,
  publicLlmStand,
} from './public-llm-stand.mjs';
import { loadCveRuntime } from './public-cve-bridge-runtime.mjs';
import { publicCveConfig } from './refresh-public-cve.mjs';
import { fixture, ROOT } from './public-refresh-cve-fixtures.mjs';

const legacy = { version: 1, keyVolume: null };
const current = { version: 2, keyVolume: null, timing: PUBLIC_LLM_TIMING };
const nvidia = { version: 3, keyVolume: null, timing: PUBLIC_LLM_TIMING, profile: PUBLIC_LLM_NVIDIA_PROFILE };
const dots = { version: 4, keyVolume: null, timing: PUBLIC_LLM_TIMING, profile: PUBLIC_LLM_DOTS_PROFILE };
const report4k = {
  version: 5,
  keyVolume: null,
  timing: PUBLIC_LLM_TIMING,
  profile: PUBLIC_LLM_REPORT4K_PROFILE,
};
const key = 'diplom-public-8081-llm-key-' + 'a'.repeat(32);
const text = (env) =>
  Object.entries(env)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n') + '\n';
function bind(f, selection) {
  fs.writeFileSync(join(f.stand, 'llm-profile.json'), JSON.stringify(selection), { mode: 0o600 });
  fs.writeFileSync(
    join(f.stand, 'compose.llm-env.json'),
    JSON.stringify(publicLlmEnvironmentOverlay(selection)),
    { mode: 0o600 },
  );
}

function configFixture(t, environment = PUBLIC_LLM_ENV) {
  const f = fixture(t),
    home = join(f.root, 'operator-home'),
    dir = join(home, '.local/state/diplom-public-images/llm');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(join(dir, 'llm.env'), text(environment), { mode: 0o600 });
  fs.symlinkSync('/forbidden-key-read', join(dir, 'openrouter.key'));

  return { ...f, home, dir };
}

test('TIMING historical Xing30/Xing90/NVIDIA90/Dots2048 identities remain exact; prepare selects report4096', () => {
  assert.deepEqual(PUBLIC_LLM_CURRENT_ENV, { ...PUBLIC_LLM_ENV, LLM_TIMEOUT_MS: '90000' });
  assert.equal(PUBLIC_LLM_ENV.LLM_TIMEOUT_MS, '30000');
  assert.equal(parsePublicLlmConfig(text(PUBLIC_LLM_ENV)), PUBLIC_LLM_ENV);
  assert.equal(parsePublicLlmConfig(text(PUBLIC_LLM_CURRENT_ENV)), PUBLIC_LLM_CURRENT_ENV);
  const python = fs.readFileSync(join(ROOT, 'scripts/public-llm-config.py'), 'utf8');
  assert.equal(parsePublicLlmConfig(python.match(/CONFIG = """([\s\S]*?)"""/)[1]), PUBLIC_LLM_REPORT4K_ENV);
  for (const env of [PUBLIC_LLM_ENV, PUBLIC_LLM_CURRENT_ENV, PUBLIC_LLM_NVIDIA_ENV, PUBLIC_LLM_DOTS_ENV]) {
    assert.equal(env.LLM_OUTPUT_TOKENS, '2048');
  }
  for (const env of [
    PUBLIC_LLM_ENV,
    PUBLIC_LLM_CURRENT_ENV,
    PUBLIC_LLM_NVIDIA_ENV,
    PUBLIC_LLM_DOTS_ENV,
    PUBLIC_LLM_REPORT4K_ENV,
  ]) {
    for (const [name, value] of Object.entries(env)) {
      assert.throws(() => parsePublicLlmConfig(text({ ...env, [name]: value + 'changed' })), name);
    }
    for (const ms of ['30001', '60000', '89999', '90001', '120000']) {
      assert.throws(() => parsePublicLlmConfig(text({ ...env, LLM_TIMEOUT_MS: ms })));
    }
    assert.throws(() => parsePublicLlmConfig(text(env) + 'OPENROUTER_API_KEY=forbidden\n'));
  }
});

test('TIMING settings select explicit v1/v2/v3/v4/v5 without reading host key; fences remain strict', (t) => {
  for (const [env, selection] of [
    [PUBLIC_LLM_ENV, legacy],
    [PUBLIC_LLM_CURRENT_ENV, current],
    [PUBLIC_LLM_NVIDIA_ENV, nvidia],
    [PUBLIC_LLM_DOTS_ENV, dots],
    [PUBLIC_LLM_REPORT4K_ENV, report4k],
  ]) {
    const f = configFixture(t, env),
      settings = loadPublicLlmSettings(f.home);
    assert.deepEqual(settings.selection, selection);
    settings.verify();
    fs.writeFileSync(
      join(f.dir, 'key-volume.json'),
      JSON.stringify({
        version: 1,
        volume: key,
        uid: 65532,
        gid: 65532,
        fileMode: '0400',
        directoryMode: '0500',
        target: PUBLIC_LLM_ENV.OPENROUTER_API_KEY_FILE,
        initializerImage: 'sha256:' + 'f'.repeat(64),
      }),
      { mode: 0o600 },
    );
    const supplied = loadPublicLlmSettings(f.home);
    assert.deepEqual(supplied.selection, { ...selection, keyVolume: key });
    supplied.verify();
    assert.throws(settings.verify); // receipt appearance cannot change an existing fenced selection
    fs.appendFileSync(join(f.dir, 'llm.env'), '# changed\n');
    assert.throws(supplied.verify);
  }
});

test('TIMING descriptor transition only upgrades timing and preserves supplied key authority', () => {
  for (const prior of [legacy, { ...legacy, keyVolume: key }]) {
    const next = { ...current, keyVolume: prior.keyVolume };
    validatePublicLlmTransition(prior, next);
    validatePublicLlmTransition(next, next);
    assert.throws(() => validatePublicLlmTransition(next, prior));
  }
  validatePublicLlmTransition(legacy, { ...legacy, keyVolume: key }); // existing activation
  validatePublicLlmTransition(current, { ...current, keyVolume: key });
  assert.throws(() => validatePublicLlmTransition(legacy, { ...current, keyVolume: key }));
  for (const next of [legacy, current, { ...current, keyVolume: key.replace(/a$/, 'b') }]) {
    assert.throws(() => validatePublicLlmTransition({ ...legacy, keyVolume: key }, next));
  }
  for (const bad of [
    { version: 2, keyVolume: null },
    { ...current, timing: 'arbitrary' },
    { ...legacy, timing: PUBLIC_LLM_TIMING },
    { ...current, timeout: 90000 },
    { ...current, version: 3 },
  ]) {
    assert.throws(() => validateLlmSelection(bad));
  }
});

for (const selection of [legacy, current, nvidia, dots, report4k]) {
  for (const keyVolume of [null, key]) {
    test(`TIMING v${selection.version} ${keyVolume ? 'supplied' : 'absent'} persisted overlay and runtime are exact, never a broad either-timeout override`, (t) => {
      const f = fixture(t),
        s = { ...selection, keyVolume };
      bind(f, s);
      assert.deepEqual(readPublicLlmBinding(f.root), s);
      const model = expectedPublicLlmConfig(f.root, null, s);
      validatePublicLlmConfig(model, f.root, null, s);
      const api = f.makeContainer('api', model.services.api, 4);
      for (const m of api.Mounts.filter((m) => m.Type === 'volume')) {
        m.Driver = 'local';
        m.Source = `/fixture/volumes/${m.Name}`;
      }

      if (keyVolume) {
        const declared = api.HostConfig.Mounts.find((m) => m.Target === '/run/secrets');
        declared.Source = keyVolume;
        declared.VolumeOptions = { NoCopy: true };
        Object.assign(
          api.Mounts.find((m) => m.Destination === '/run/secrets'),
          { Name: keyVolume, Source: `/fixture/volumes/${keyVolume}` },
        );
      }

      const validate = (c) =>
        validatePublicLlmContainer(
          c,
          'api',
          model.services.api,
          f.images.api,
          model,
          { images: f.images },
          s,
        );
      validate(api);
      const other = selection.version === 1 ? '90000' : '30000';
      const changed = structuredClone(api);
      changed.Config.Env = changed.Config.Env.map((e) =>
        e.startsWith('LLM_TIMEOUT_MS=') ? `LLM_TIMEOUT_MS=${other}` : e,
      );
      assert.throws(() => validate(changed));
      const wrong = structuredClone(model);
      wrong.services.api.environment.LLM_TIMEOUT_MS = other;
      assert.throws(() => validatePublicLlmConfig(wrong, f.root, null, s));
      fs.writeFileSync(
        join(f.stand, 'compose.llm-env.json'),
        JSON.stringify(
          publicLlmEnvironmentOverlay({ ...(selection.version === 1 ? current : legacy), keyVolume }),
        ),
      );
      assert.throws(() => readPublicLlmBinding(f.root));
    });
  }
}

for (const selection of [legacy, current, nvidia, dots, report4k]) {
  test(`TIMING CVE shared runtime keeps v${selection.version} across current/prospective models without external config`, async (t) => {
    const f = fixture(t);
    bind(f, selection);
    fs.copyFileSync(
      join(ROOT, 'server/deploy/compose.public-llm.yaml'),
      join(f.root, 'server/deploy/compose.public-llm.yaml'),
    );
    const runtime = await loadCveRuntime(f.root);
    assert.deepEqual(runtime.selection, selection);
    for (const cve of [null, publicCveConfig(f.root, f.current)]) {
      const model = runtime.model(cve);
      runtime.validateConfig(model, cve);
      assert.equal(
        model.services.api.environment.LLM_TIMEOUT_MS,
        selection.version === 1 ? '30000' : '90000',
      );
      assert.deepEqual(model.services['llm-egress'].command, [
        'python',
        '-I',
        'openrouter.py',
        ...(selection.version >= 2 ? ['--public-90s'] : []),
      ]);
    }
    for (const prospective of [false, true]) {
      const args = runtime.compose(['config', '--format', 'json'], { prospective });
      assert(args.includes(join(f.stand, 'compose.llm-env.json')));
      assert(
        args.includes(join(f.stand, prospective ? '.operation.lock/candidate.cve.json' : 'compose.cve.json')),
      );
    }
    runtime.verify();
    fs.appendFileSync(join(f.stand, 'compose.llm-env.json'), ' ');
    assert.throws(runtime.verify);
  });
}

test('TIMING Dots v4 is explicit, non-ZDR, monotonic and changes only model/provider/revision from NVIDIA v3', () => {
  assert.deepEqual(PUBLIC_LLM_DOTS_ENV, {
    ...PUBLIC_LLM_NVIDIA_ENV,
    LLM_MODEL: 'dots-studio/dots-3-note-preview:free',
    LLM_PROVIDER_ALLOWLIST: 'atlas-cloud/fp8',
    LLM_POLICY_REVISION: 'public-8081-dots-v1',
  });
  assert.equal(PUBLIC_LLM_DOTS_ENV.LLM_RETENTION, 'no-training');
  for (const k of [
    'LLM_REQUEST_BUDGET_USD',
    'LLM_INPUT_PRICE_PER_MILLION_USD',
    'LLM_OUTPUT_PRICE_PER_MILLION_USD',
    'LLM_REQUEST_PRICE_USD',
  ]) {
    assert.equal(PUBLIC_LLM_DOTS_ENV[k], '0');
  }
  assert(!Object.hasOwn(PUBLIC_LLM_DOTS_ENV, 'LLM_DATA_COLLECTION')); // API owns the deny wire setting.
  for (const keyVolume of [null, key]) {
    const next = { ...dots, keyVolume };
    validatePublicLlmTransition({ ...nvidia, keyVolume }, next);
    validatePublicLlmTransition(next, next);
    for (const prior of [legacy, current, nvidia]) {
      assert.throws(() => validatePublicLlmTransition(next, { ...prior, keyVolume }));
    }
    const model = expectedPublicLlmConfig(ROOT, null, { ...nvidia, keyVolume });
    Object.assign(model.services.api.environment, PUBLIC_LLM_DOTS_ENV);
    assert.deepEqual(expectedPublicLlmConfig(ROOT, null, next), model);
  }
  validatePublicLlmTransition(dots, { ...dots, keyVolume: key });
  assert.throws(() => validatePublicLlmTransition(nvidia, { ...dots, keyVolume: key }));
  assert.throws(() => validatePublicLlmTransition({ ...dots, keyVolume: key }, dots));
  assert.throws(() =>
    validatePublicLlmTransition({ ...dots, keyVolume: key }, { ...dots, keyVolume: key.replace(/a$/, 'b') }),
  );
  for (const bad of [
    { ...dots, profile: PUBLIC_LLM_NVIDIA_PROFILE },
    { ...dots, timing: 'arbitrary' },
    { ...dots, version: 3 },
    { ...dots, version: 5 },
    { ...dots, extra: true },
    { version: 4, keyVolume: null, timing: PUBLIC_LLM_TIMING },
  ]) {
    assert.throws(() => validateLlmSelection(bad));
  }
});

test('REPORT4K v5 changes only output cap/revision, preserves timing/key/stores authority and rejects hybrid profiles', () => {
  assert.deepEqual(PUBLIC_LLM_REPORT4K_ENV, {
    ...PUBLIC_LLM_DOTS_ENV,
    LLM_OUTPUT_TOKENS: '4096',
    LLM_POLICY_REVISION: 'public-8081-remediation-4k-v1',
  });
  for (const keyVolume of [null, key]) {
    const prior = { ...dots, keyVolume },
      next = { ...report4k, keyVolume };
    validatePublicLlmTransition(prior, next);
    validatePublicLlmTransition(next, next);
    for (const historical of [legacy, current, nvidia, dots]) {
      assert.throws(() => validatePublicLlmTransition(next, { ...historical, keyVolume }));
    }
    const model = expectedPublicLlmConfig(ROOT, null, prior);
    Object.assign(model.services.api.environment, PUBLIC_LLM_REPORT4K_ENV);
    assert.deepEqual(expectedPublicLlmConfig(ROOT, null, next), model);
    assert.deepEqual(publicLlmEnvironmentOverlay(next).services['llm-egress'].command, [
      'python',
      '-I',
      'openrouter.py',
      '--public-90s',
    ]);
  }
  assert.throws(() => validatePublicLlmTransition(dots, { ...report4k, keyVolume: key }));
  assert.throws(() => validatePublicLlmTransition({ ...report4k, keyVolume: key }, report4k));
  assert.throws(() =>
    validatePublicLlmTransition(
      { ...dots, keyVolume: key },
      { ...report4k, keyVolume: key.replace(/a$/, 'b') },
    ),
  );
  for (const bad of [
    { ...report4k, profile: PUBLIC_LLM_DOTS_PROFILE },
    { ...report4k, timing: 'arbitrary' },
    { ...report4k, version: 4 },
    { ...report4k, version: 6 },
    { ...report4k, extra: true },
    { version: 5, keyVolume: null, timing: PUBLIC_LLM_TIMING },
  ]) {
    assert.throws(() => validateLlmSelection(bad));
  }
  for (const env of [
    { ...PUBLIC_LLM_DOTS_ENV, LLM_OUTPUT_TOKENS: '4096' },
    { ...PUBLIC_LLM_REPORT4K_ENV, LLM_OUTPUT_TOKENS: '2048' },
  ]) {
    assert.throws(() => parsePublicLlmConfig(text(env)));
  }
  const v3 = { ...nvidia, keyVolume: key },
    v4 = { ...dots, keyVolume: key },
    v5 = { ...report4k, keyVolume: key };
  assert.equal(
    validatePublicLlmExistingBuildSelection('deploy-1cb54172f8cd83708f64067371069fa5', v3, v4),
    true,
  );
  for (const audit of [
    'deploy-1cb54172f8cd83708f64067371069fa5',
    'deploy-2c9ed08b8269264b09bf14eb6189a649',
  ]) {
    for (const prior of [v3, v4]) {
      assert.throws(() => validatePublicLlmExistingBuildSelection(audit, prior, v5));
    }
  }
});

function coordinatorFixture(t) {
  const f = fixture(t);
  bind(f, legacy);
  fs.mkdirSync(join(f.root, 'scripts'));
  for (const n of ['public-llm-stand.mjs', 'public-llm-config.py']) {
    fs.copyFileSync(join(ROOT, 'scripts', n), join(f.root, 'scripts', n));
  }

  return f;
}

const eligibilityReceipt = {
  version: 1,
  eligible: true,
  directory: ['1', '2', '3', '448'],
  config: ['1', '2', '3', '33152', '1', '100', '1', '1'],
};
test('TIMING config coordinator uses exact check/commit phases and pinned intent; no lifecycle', (t) => {
  const f = coordinatorFixture(t);
  let calls = 0;
  const result = upgradePublicLlmTimeout({
    root: f.root,
    home: '/synthetic-operator-home',
    log() {},
    spawn(exe, args, options) {
      calls++;
      assert.equal(exe, '/usr/bin/python3');
      assert.deepEqual(args, [
        '-I',
        '-S',
        '-B',
        join(f.root, 'scripts/public-llm-config.py'),
        calls === 1 ? '--coordinator-check-timeout' : '--coordinator-commit-timeout',
      ]);
      assert(fs.fstatSync(options.stdio[3]).isDirectory());
      assert.equal(options.env.HOME, '/synthetic-operator-home');
      const inputs = JSON.parse(options.input);
      assert.deepEqual(Object.keys(inputs.sources).sort(), ['public-llm-config.py', 'public-llm-stand.mjs']);
      assert.deepEqual(options.env, {
        PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
        HOME: '/synthetic-operator-home',
        LANG: 'C',
        TZ: 'UTC',
      });
      assert.equal(options.timeout, 10000);

      if (calls === 1) {
        assert.deepEqual(fs.readdirSync(join(f.stand, '.operation.lock')), []);

        return { status: 0, signal: null, stdout: JSON.stringify(eligibilityReceipt) };
      }

      assert.deepEqual(inputs.eligibility, eligibilityReceipt);
      assert.equal(
        fs.readFileSync(options.stdio[4], 'utf8'),
        '{"version":1,"project":"dip-public-images","command":"public-llm-config-30-to-90","lifecycle":false}',
      );

      return { status: 0, signal: null };
    },
  });
  assert.deepEqual(result, { configUpgraded: true, lifecycle: false });
  assert.equal(calls, 2);
  assert(!fs.existsSync(join(f.stand, '.operation.lock')));
});
for (const failure of ['child', 'source']) {
  test(`TIMING config coordinator ${failure} uncertainty retains HOLD and refuses retry before child`, (t) => {
    const f = coordinatorFixture(t);
    let calls = 0;
    const options = {
      root: f.root,
      home: '/synthetic-operator-home',
      log() {},
      spawn() {
        calls++;

        if (calls === 1) {
          return { status: 0, signal: null, stdout: JSON.stringify(eligibilityReceipt) };
        }

        if (failure === 'source') {
          fs.appendFileSync(join(f.root, 'scripts/public-llm-config.py'), '\n# drift\n');
        }

        return { status: failure === 'child' ? 1 : 0, signal: null };
      },
    };
    assert.throws(() => upgradePublicLlmTimeout(options), /HOLD/);
    assert(fs.existsSync(join(f.stand, '.operation.lock/mutation.json')));
    assert.throws(() => upgradePublicLlmTimeout(options));
    assert.equal(calls, 2);
  });
}
test('TIMING config coordinator rejects v2 and wrong CLI acknowledgement without dispatch', async (t) => {
  const f = coordinatorFixture(t);
  bind(f, current);
  assert.throws(() =>
    upgradePublicLlmTimeout({ root: f.root, spawn: () => assert.fail('must not dispatch') }),
  );
  assert(!fs.existsSync(join(f.stand, '.operation.lock')));
  await assert.rejects(
    publicLlmStand(['upgrade-config-timeout', '--build'], {
      root: f.root,
      run: () => assert.fail('no Docker'),
    }),
  );
});

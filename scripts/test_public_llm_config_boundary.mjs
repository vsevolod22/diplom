// Actual Node -> isolated Python subprocesses; temporary synthetic public fixtures ONLY.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { execFile, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fixture, ROOT } from './public-refresh-cve-fixtures.mjs';
import {
  PUBLIC_LLM_CURRENT_ENV,
  PUBLIC_LLM_NVIDIA_ENV,
  PUBLIC_LLM_NVIDIA_PROFILE,
  PUBLIC_LLM_DOTS_ENV,
  PUBLIC_LLM_DOTS_PROFILE,
  PUBLIC_LLM_REPORT4K_ENV,
  PUBLIC_LLM_REPORT4K_PROFILE,
  PUBLIC_LLM_TIMING,
  publicLlmEnvironmentOverlay,
  upgradePublicLlmTimeout,
  migratePublicLlmNvidia,
  migratePublicLlmDots,
  migratePublicLlmReport4k,
  publicLlmStand,
} from './public-llm-stand.mjs';

const intent =
  '{"version":1,"project":"dip-public-images","command":"public-llm-config-30-to-90","lifecycle":false}';
const sourceNames = ['public-llm-stand.mjs', 'public-llm-config.py'];
const fixedEnv = (home) => ({ PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: home, LANG: 'C', TZ: 'UTC' });
const python = '/usr/bin/python3';
function synthetic(t, migration, supplied = false) {
  const f = fixture(t);
  fs.mkdirSync(join(f.root, 'scripts'), { mode: 0o700 });
  for (const n of sourceNames) {
    fs.copyFileSync(join(ROOT, 'scripts', n), join(f.root, 'scripts', n));
  }
  const home = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'public-config-boundary-home-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dir = join(home, '.local/state/diplom-public-images/llm');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const xing =
    '# Public image-only 8081 API settings; no credentials in this file.\n' +
    Object.entries(PUBLIC_LLM_CURRENT_ENV)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n') +
    '\n';
  const text = (env) =>
    '# Public image-only 8081 API settings; no credentials in this file.\n' +
    Object.entries(env)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n') +
    '\n';
  const current =
    migration === 'timeout'
      ? xing
      : text(
          migration === 'nvidia'
            ? PUBLIC_LLM_NVIDIA_ENV
            : migration === 'dots'
              ? PUBLIC_LLM_DOTS_ENV
              : PUBLIC_LLM_REPORT4K_ENV,
        );
  const old =
    migration === 'timeout'
      ? xing.replace('LLM_TIMEOUT_MS=90000\n', 'LLM_TIMEOUT_MS=30000\n')
      : migration === 'nvidia'
        ? xing
        : text(migration === 'dots' ? PUBLIC_LLM_NVIDIA_ENV : PUBLIC_LLM_DOTS_ENV);
  const config = join(dir, 'llm.env'),
    backup = join(
      dir,
      migration === 'timeout'
        ? 'llm.env.timeout-30-original'
        : migration === 'nvidia'
          ? 'llm.env.xing-90-original-before-nvidia-v1'
          : migration === 'dots'
            ? 'llm.env.nvidia-90-original-before-dots-v1'
            : 'llm.env.dots-2048-original-before-report4k-v1',
    );
  fs.writeFileSync(config, old, { mode: 0o600 });
  fs.symlinkSync('/forbidden-host-key', join(dir, 'openrouter.key'));
  // Deny accidental JWT/DB access even though the base fixture was synthetic already.
  fs.unlinkSync(join(f.stand, 'scan-jwt'));
  fs.symlinkSync('/forbidden-jwt', join(f.stand, 'scan-jwt'));
  fs.symlinkSync('/forbidden-database', join(f.stand, 'auth.sqlite'));
  const keyVolume = supplied ? 'diplom-public-8081-llm-key-' + 'a'.repeat(32) : null;
  const selection =
    migration === 'timeout'
      ? { version: 1, keyVolume }
      : migration === 'nvidia'
        ? { version: 2, keyVolume, timing: PUBLIC_LLM_TIMING }
        : migration === 'dots'
          ? { version: 3, keyVolume, timing: PUBLIC_LLM_TIMING, profile: PUBLIC_LLM_NVIDIA_PROFILE }
          : { version: 4, keyVolume, timing: PUBLIC_LLM_TIMING, profile: PUBLIC_LLM_DOTS_PROFILE };
  fs.symlinkSync('/forbidden-receipt-access', join(dir, 'key-volume.json'));
  fs.writeFileSync(join(dir, 'llm.env.timeout-previous-evidence'), 'synthetic prior migration evidence', {
    mode: 0o600,
  });
  fs.mkdirSync(join(f.stand, 'llm-deployments'), { mode: 0o700 });
  const archive = join(f.stand, 'llm-deployments', 'deploy-' + 'a'.repeat(32));
  fs.mkdirSync(archive, { mode: 0o700 });
  fs.writeFileSync(
    join(archive, 'complete.json'),
    JSON.stringify({ version: 1, project: 'dip-public-images', preserved: true }),
    { mode: 0o600 },
  );
  fs.writeFileSync(join(archive, 'historical-evidence'), 'synthetic archived recovery', { mode: 0o600 });
  fs.writeFileSync(join(f.stand, 'llm-profile.json'), JSON.stringify(selection), { mode: 0o600 });
  fs.writeFileSync(
    join(f.stand, 'compose.llm-env.json'),
    JSON.stringify(publicLlmEnvironmentOverlay(selection)),
    { mode: 0o600 },
  );

  return {
    ...f,
    home,
    dir,
    config,
    backup,
    old,
    current,
    selection,
    migration,
    migrate:
      migration === 'timeout'
        ? upgradePublicLlmTimeout
        : migration === 'nvidia'
          ? migratePublicLlmNvidia
          : migration === 'dots'
            ? migratePublicLlmDots
            : migratePublicLlmReport4k,
    intent:
      migration === 'timeout'
        ? intent
        : intent.replace(
            'public-llm-config-30-to-90',
            migration === 'nvidia'
              ? 'public-llm-config-xing90-to-nvidia-v1'
              : migration === 'dots'
                ? 'public-llm-config-nvidia90-to-dots-v1'
                : 'public-llm-config-dots2048-to-report4096-v1',
          ),
    pending: join(
      dir,
      migration === 'timeout'
        ? 'llm.env.timeout-90-pending'
        : migration === 'nvidia'
          ? 'llm.env.nvidia-v1-pending'
          : migration === 'dots'
            ? 'llm.env.dots-v1-pending'
            : 'llm.env.report4k-v1-pending',
    ),
    lock: join(f.stand, '.operation.lock'),
  };
}

async function coordinatorChild(f, env = fixedEnv(f.home)) {
  const name =
    f.migration === 'timeout'
      ? 'upgradePublicLlmTimeout'
      : f.migration === 'nvidia'
        ? 'migratePublicLlmNvidia'
        : f.migration === 'dots'
          ? 'migratePublicLlmDots'
          : 'migratePublicLlmReport4k';
  const code = `import {${name}} from ${JSON.stringify(pathToFileURL(join(ROOT, 'scripts/public-llm-stand.mjs')).href)};try{${name}(${JSON.stringify({ root: f.root, home: f.home })});}catch(e){console.error(e.message);process.exitCode=1;}`;

  return new Promise((resolve) =>
    execFile(
      process.execPath,
      ['--input-type=module', '-e', code],
      { cwd: f.root, env, encoding: 'utf8', timeout: 20000, maxBuffer: 8192 },
      (error, stdout, stderr) => resolve({ error, stdout, stderr }),
    ),
  );
}

function phase(f, check, receipt, { intentFd, lockFd } = {}) {
  const own = lockFd === undefined,
    fd = own
      ? fs.openSync(f.lock, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW)
      : lockFd;
  try {
    const sources = Object.fromEntries(
      sourceNames.map((n) => [
        n,
        createHash('sha256')
          .update(fs.readFileSync(join(f.root, 'scripts', n)))
          .digest('hex'),
      ]),
    );

    return spawnSync(
      python,
      [
        '-I',
        '-S',
        '-B',
        join(f.root, 'scripts/public-llm-config.py'),
        `--coordinator-${check ? 'check' : 'commit'}-${f.migration}`,
      ],
      {
        cwd: f.root,
        env: fixedEnv(f.home),
        encoding: 'utf8',
        timeout: 10000,
        maxBuffer: 8192,
        stdio: ['pipe', 'pipe', 'pipe', fd, ...(!check ? [intentFd ?? fd] : [])],
        input: JSON.stringify({ sources, ...(!check ? { eligibility: receipt } : {}) }),
      },
    );
  } finally {
    if (own) {
      fs.closeSync(fd);
    }
  }
}

function checked(f) {
  fs.mkdirSync(f.lock, { mode: 0o700 });
  const result = phase(f, true);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(fs.readdirSync(f.lock), []);
  assert.equal(fs.readFileSync(f.config, 'utf8'), f.old);
  assert(!fs.existsSync(f.backup));

  return JSON.parse(result.stdout);
}

for (const migration of ['timeout', 'nvidia', 'dots', 'report4k']) {
  for (const supplied of [false, true]) {
    test(`BOUNDARY ${migration} supplied=${supplied} actual execFile Node coordinator -> fixed -I -S Python upgrades exact bytes with exclusive original backup; ambient PATH/PYTHON ignored`, async (t) => {
      const f = synthetic(t, migration, supplied),
        bin = join(f.home, 'untrusted-bin');
      fs.mkdirSync(bin);
      const binding = fs.readFileSync(join(f.stand, 'compose.llm-env.json'));
      fs.writeFileSync(join(bin, 'python3'), '#!/bin/sh\nexit 97\n', { mode: 0o700 });
      const result = await coordinatorChild(f, {
        ...fixedEnv(f.home),
        PATH: bin,
        PYTHONPATH: bin,
        PYTHONHOME: bin,
        PROVIDER_KEY: 'SYNTHETIC_MUST_NOT_BE_FORWARDED',
      });
      assert.equal(result.error, null, result.stderr);
      assert(
        !result.stdout.includes('SYNTHETIC_MUST_NOT_BE_FORWARDED') &&
          !result.stderr.includes('SYNTHETIC_MUST_NOT_BE_FORWARDED'),
      );
      assert.equal(fs.readFileSync(f.config, 'utf8'), f.current);
      assert.equal(fs.readFileSync(f.backup, 'utf8'), f.old);
      for (const p of [f.config, f.backup]) {
        const s = fs.lstatSync(p);
        assert.equal(s.mode & 0o777, 0o600);
        assert.equal(s.nlink, 1);
      }
      assert(!fs.existsSync(f.pending));
      assert(!fs.existsSync(f.lock));
      assert.deepEqual(JSON.parse(fs.readFileSync(join(f.stand, 'llm-profile.json'))), f.selection);
      assert.deepEqual(fs.readFileSync(join(f.stand, 'compose.llm-env.json')), binding);
      assert.equal(fs.readlinkSync(join(f.dir, 'key-volume.json')), '/forbidden-receipt-access');
      assert.equal(
        fs.readFileSync(join(f.dir, 'llm.env.timeout-previous-evidence'), 'utf8'),
        'synthetic prior migration evidence',
      );
      assert.equal(
        fs.readFileSync(
          join(f.stand, 'llm-deployments', 'deploy-' + 'a'.repeat(32), 'historical-evidence'),
          'utf8',
        ),
        'synthetic archived recovery',
      );
    });
  }
  for (const fault of ['current90', 'drift', 'backup', 'pending', 'alias', 'hardlink', 'permissions']) {
    test(`BOUNDARY ${migration} read-only ${fault} ineligibility refuses BEFORE intent, no manufactured HOLD`, async (t) => {
      const f = synthetic(t, migration),
        originalInode = fs.statSync(f.config).ino;

      if (fault === 'current90') {
        fs.writeFileSync(f.config, f.current);
      }

      if (fault === 'drift') {
        fs.appendFileSync(f.config, '# drift\n');
      }

      if (fault === 'backup') {
        fs.writeFileSync(f.backup, 'original evidence', { mode: 0o600 });
      }

      if (fault === 'pending') {
        fs.writeFileSync(f.pending, 'pending evidence', { mode: 0o600 });
      }

      if (fault === 'alias') {
        fs.renameSync(f.config, f.config + '.target');
        fs.symlinkSync(f.config + '.target', f.config);
      }

      if (fault === 'hardlink') {
        fs.linkSync(f.config, f.config + '.alias');
      }

      if (fault === 'permissions') {
        fs.chmodSync(f.config, 0o644);
      }

      const before = fs.readFileSync(f.config),
        names = fs.readdirSync(f.dir).sort();
      const result = await coordinatorChild(f);
      assert(result.error);
      assert.match(result.stderr, /config upgrade refused/);
      assert(!fs.existsSync(f.lock));
      assert.deepEqual(fs.readFileSync(f.config), before);
      assert.deepEqual(fs.readdirSync(f.dir).sort(), names);
      assert.equal(fs.statSync(f.config).ino, originalInode);

      if (fault === 'backup') {
        assert.equal(fs.readFileSync(f.backup, 'utf8'), 'original evidence');
      }
    });
  }
  for (const fault of [
    'empty',
    'unrelated',
    'wrong-migration',
    'wrong-project',
    'wrong-version',
    'wrong-lifecycle',
    'unknown-field',
    'extra-entry',
    'replaced-inode',
    'symlink',
    'hardlink',
    'writable-fd',
  ]) {
    test(`BOUNDARY ${migration} commit rejects ${fault} authority before config access`, (t) => {
      const f = synthetic(t, migration),
        receipt = checked(f),
        path = join(f.lock, 'mutation.json'),
        intent = f.intent;
      let intentFd;

      if (fault !== 'empty') {
        const body =
          fault === 'unrelated'
            ? intent.replace(/public-llm-config-[^"]+/, 'public-llm-up')
            : fault === 'wrong-migration'
              ? intent.replace(
                  /public-llm-config-[^"]+/,
                  migration === 'timeout'
                    ? 'public-llm-config-xing90-to-nvidia-v1'
                    : 'public-llm-config-30-to-90',
                )
              : fault === 'wrong-project'
                ? intent.replace('dip-public-images', 'foreign-project')
                : fault === 'wrong-version'
                  ? intent.replace('"version":1', '"version":2')
                  : fault === 'wrong-lifecycle'
                    ? intent.replace('false', 'true')
                    : fault === 'unknown-field'
                      ? intent.slice(0, -1) + ',"extra":1}'
                      : intent;
        fs.writeFileSync(path, body, { mode: 0o600 });
        intentFd = fs.openSync(path, fault === 'writable-fd' ? fs.constants.O_RDWR : fs.constants.O_RDONLY);

        if (fault === 'extra-entry') {
          fs.writeFileSync(join(f.lock, 'unrelated'), 'HOLD', { mode: 0o600 });
        }

        if (['replaced-inode', 'symlink'].includes(fault)) {
          fs.renameSync(path, join(f.root, 'original-intent'));

          if (fault === 'symlink') {
            fs.symlinkSync(join(f.root, 'original-intent'), path);
          } else {
            fs.writeFileSync(path, body, { mode: 0o600 });
          }
        }

        if (fault === 'hardlink') {
          fs.linkSync(path, join(f.root, 'intent-alias'));
        }
      }

      // Missing config would produce a different error if authority validation reached it.
      fs.renameSync(f.config, f.config + '.unavailable');
      try {
        const result = phase(f, false, receipt, { intentFd });
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /lock contents|migration intent|unrelated HOLD/);
        assert(!fs.existsSync(f.backup));
        assert(!fs.existsSync(f.config));
        assert.equal(fs.readFileSync(f.config + '.unavailable', 'utf8'), f.old);
      } finally {
        if (intentFd !== undefined) {
          fs.closeSync(intentFd);
        }
      }
    });
  }
  test(`BOUNDARY ${migration} source drift after actual read-only child refuses before intent/commit and releases empty lock`, (t) => {
    const f = synthetic(t, migration);
    let calls = 0;
    assert.throws(
      () =>
        f.migrate({
          root: f.root,
          home: f.home,
          log() {},
          spawn(exe, args, options) {
            calls++;
            const result = spawnSync(exe, args, options);
            assert.equal(result.status, 0, result.stderr);
            fs.appendFileSync(join(f.root, 'scripts/public-llm-config.py'), '\n# synthetic source drift\n');

            return result;
          },
        }),
      /config upgrade refused/,
    );
    assert.equal(calls, 1);
    assert(!fs.existsSync(f.lock));
    assert(!fs.existsSync(f.backup));
    assert.equal(fs.readFileSync(f.config, 'utf8'), f.old);
  });
  test(`BOUNDARY ${migration} check receipt pins config identity; commit-phase refusal retains HOLD, never blindly unlocks`, (t) => {
    const f = synthetic(t, migration);
    let calls = 0;
    assert.throws(
      () =>
        f.migrate({
          root: f.root,
          home: f.home,
          log() {},
          spawn(exe, args, options) {
            calls++;
            const result = spawnSync(exe, args, options);

            if (calls === 1) {
              assert.equal(result.status, 0, result.stderr);
              fs.renameSync(f.config, f.config + '.prior');
              fs.writeFileSync(f.config, f.old, { mode: 0o600 });
            }

            return result;
          },
        }),
      /HOLD/,
    );
    assert.equal(calls, 2);
    assert(!fs.existsSync(f.backup));
    assert.equal(fs.readFileSync(f.config, 'utf8'), f.old);
    assert.equal(fs.readFileSync(join(f.lock, 'mutation.json'), 'utf8'), f.intent);
  });
  test(`BOUNDARY ${migration} lost commit acknowledgement keeps durable original/restore evidence and HOLD; no automatic rollback or retry`, (t) => {
    const f = synthetic(t, migration);
    let calls = 0;
    const options = {
      root: f.root,
      home: f.home,
      log() {},
      spawn(exe, args, child) {
        calls++;
        const result = spawnSync(exe, args, child);
        assert.equal(result.status, 0, result.stderr);

        return calls === 2 ? { ...result, status: 1 } : result;
      },
    };
    assert.throws(() => f.migrate(options), /HOLD/);
    assert.equal(fs.readFileSync(f.config, 'utf8'), f.current);
    assert.equal(fs.readFileSync(f.backup, 'utf8'), f.old);
    assert.equal(fs.readFileSync(join(f.lock, 'mutation.json'), 'utf8'), f.intent);
    assert.throws(() => f.migrate(options));
    assert.equal(calls, 2);
  });
}
for (const migration of ['nvidia', 'dots', 'report4k']) {
  test(`BOUNDARY reviewed ${migration} CLI dispatches only guarded config migration, never Docker`, async (t) => {
    const f = synthetic(t, migration);
    assert.deepEqual(
      await publicLlmStand(
        migration === 'nvidia'
          ? ['migrate-config-nvidia', '--ack-public-xing90-to-nvidia-non-zdr']
          : migration === 'dots'
            ? ['migrate-config-dots', '--ack-public-nvidia90-to-dots-non-zdr']
            : ['migrate-config-report4k', '--ack-public-dots2048-to-report4096'],
        { root: f.root, home: f.home, run: () => assert.fail('no Docker'), log() {} },
      ),
      { configUpgraded: true, lifecycle: false },
    );
    assert.equal(fs.readFileSync(f.config, 'utf8'), f.current);
    assert.equal(fs.readFileSync(f.backup, 'utf8'), f.old);
    assert.deepEqual(JSON.parse(fs.readFileSync(join(f.stand, 'llm-profile.json'))), f.selection);
    assert(!fs.existsSync(f.lock));
  });
}
test('BOUNDARY report4k CLI requires the single fixed acknowledgement, no activation/profile/key arguments', async (t) => {
  const f = synthetic(t, 'report4k');
  for (const flags of [
    [],
    ['--build'],
    ['--ack-public-nvidia90-to-dots-non-zdr'],
    ['--ack-public-dots2048-to-report4096', '--build'],
    ['--ack-public-dots2048-to-report4096', '--ack-public-maintenance'],
    ['--ack-public-dots2048-to-report4096', '--set-key'],
    ['--ack-public-dots2048-to-report4096', '--profile', PUBLIC_LLM_REPORT4K_PROFILE],
    ['--ack-public-dots2048-to-report4096', '--ack-public-dots2048-to-report4096'],
  ]) {
    await assert.rejects(
      publicLlmStand(['migrate-config-report4k', ...flags], {
        root: f.root,
        home: f.home,
        run: () => assert.fail('no Docker'),
      }),
    );
  }
  assert.equal(fs.readFileSync(f.config, 'utf8'), f.old);
  assert(!fs.existsSync(f.backup));
  assert(!fs.existsSync(f.lock));
});
for (const migration of ['nvidia', 'dots', 'report4k']) {
  for (const fault of [
    'v1-binding',
    'incoherent-overlay',
    'v1-config',
    'shared-lock',
    ...(migration === 'dots'
      ? ['v2-binding', 'v4-binding', 'wrong-profile']
      : migration === 'report4k'
        ? ['v2-binding', 'v3-binding', 'v5-binding', 'wrong-profile']
        : []),
  ]) {
    test(`BOUNDARY ${migration} rejects ${fault} without config mutation`, (t) => {
      const f = synthetic(t, migration);

      if (['v2-binding', 'v3-binding', 'v4-binding', 'v5-binding', 'wrong-profile'].includes(fault)) {
        const prior =
          fault === 'v2-binding'
            ? { version: 2, keyVolume: null, timing: PUBLIC_LLM_TIMING }
            : fault === 'v3-binding'
              ? { ...f.selection, version: 3, profile: PUBLIC_LLM_NVIDIA_PROFILE }
              : fault === 'v5-binding'
                ? { ...f.selection, version: 5, profile: PUBLIC_LLM_REPORT4K_PROFILE }
                : { ...f.selection, version: 4, profile: PUBLIC_LLM_DOTS_PROFILE };
        fs.writeFileSync(
          join(f.stand, 'llm-profile.json'),
          JSON.stringify(
            fault === 'wrong-profile' ? { ...prior, profile: PUBLIC_LLM_NVIDIA_PROFILE } : prior,
          ),
        );
        fs.writeFileSync(
          join(f.stand, 'compose.llm-env.json'),
          JSON.stringify(publicLlmEnvironmentOverlay(prior)),
        );
      }

      if (fault === 'v1-binding') {
        const prior = { version: 1, keyVolume: null };
        fs.writeFileSync(join(f.stand, 'llm-profile.json'), JSON.stringify(prior));
        fs.writeFileSync(
          join(f.stand, 'compose.llm-env.json'),
          JSON.stringify(publicLlmEnvironmentOverlay(prior)),
        );
      }

      if (fault === 'incoherent-overlay') {
        fs.writeFileSync(join(f.stand, 'compose.llm-env.json'), '{}');
      }

      if (fault === 'v1-config') {
        fs.writeFileSync(f.config, f.old.replace('LLM_TIMEOUT_MS=90000', 'LLM_TIMEOUT_MS=30000'));
      }

      if (fault === 'shared-lock') {
        fs.mkdirSync(f.lock, { mode: 0o700 });
        fs.writeFileSync(join(f.lock, 'unrelated-hold'), 'untouched', { mode: 0o600 });
      }

      const original = fs.readFileSync(f.config);
      let calls = 0;
      assert.throws(() =>
        f.migrate({
          root: f.root,
          home: f.home,
          log() {},
          spawn(...args) {
            calls++;

            return spawnSync(...args);
          },
        }),
      );
      assert.equal(calls, fault === 'v1-config' ? 1 : 0);
      assert.deepEqual(fs.readFileSync(f.config), original);
      assert(!fs.existsSync(f.backup));

      if (fault === 'shared-lock') {
        assert.equal(fs.readFileSync(join(f.lock, 'unrelated-hold'), 'utf8'), 'untouched');
      } else {
        assert(!fs.existsSync(f.lock));
      }
    });
  }
}

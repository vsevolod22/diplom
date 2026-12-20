import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';

import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const setup = fileURLToPath(new URL('./setup-diplom-mac.sh', import.meta.url));
const repo = 'git@github.com:vsevolod22/diplom.git';
const branch = 'feat/dip-task-30-21st-components';
const systemDesktop = '/Applications/Docker.app';
const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";

// Nothing here invokes the host's brew, gh, git, Docker, open, curl, lsof or package managers.
// A real temporary Unix socket node (not a Docker server) exercises the socket gate.
function dispatch(tool, args, dir) {
  const { readFileSync, appendFileSync, mkdirSync, symlinkSync, writeFileSync } = require('node:fs');
  const { dirname, join } = require('node:path');
  const { spawnSync } = require('node:child_process');
  const cfg = JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8'));
  const log = join(dir, 'calls.jsonl');
  const calls = readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
  const cloned = calls.some(({ tool, args }) => tool === 'git' && args[2] === 'clone');
  const started = calls.some(({ tool, args }) => tool === 'node' && args[1] === 'up');
  const endpoint = `unix://${join(process.env.HOME, '.docker/run/docker.sock')}`;
  const keys = [
    'DOCKER_HOST',
    'DOCKER_CONTEXT',
    'DOCKER_CONFIG',
    'BUILDX_BUILDER',
    'COMPOSE_FILE',
    'HTTP_PROXY',
    'NODE_OPTIONS',
    'GIT_CONFIG_GLOBAL',
    'GIT_ALLOW_PROTOCOL',
    'GIT_SSH_COMMAND',
    'SSH_ASKPASS_REQUIRE',
    'npm_config_registry',
    'npm_config_userconfig',
    'npm_config_globalconfig',
    'NPM_CONFIG_REGISTRY',
    'NPM_TOKEN',
    'COREPACK_NPM_REGISTRY',
    'COREPACK_NPM_TOKEN',
    'COREPACK_DEFAULT_TO_LATEST',
    'COREPACK_ENV_FILE',
  ];
  appendFileSync(
    log,
    JSON.stringify({
      tool,
      args,
      cwd: process.cwd(),
      env: Object.fromEntries(keys.map((key) => [key, process.env[key]])),
    }) + '\n',
  );
  const say = (text) => console.log(text);
  const status = (code) => {
    process.exitCode = code;
  };
  const unexpected = () => {
    console.error('Unexpected double invocation:', tool, args);
    status(90);
  };
  const pinnedPnpm = (argv) => {
    if (!cloned) {
      return unexpected();
    }

    if (argv.join(' ') === '--version') {
      return say(cfg.pnpm ?? '10.10.0');
    }

    if (argv.join(' ') !== 'install --frozen-lockfile') {
      return unexpected();
    }

    if (cfg.installFails) {
      return status(1);
    }

    mkdirSync(join(process.cwd(), 'node_modules'));
  };
  switch (tool) {
    case 'uname':
      return say(args[0] === '-s' ? (cfg.os ?? 'Darwin') : (cfg.arch ?? 'arm64'));
    case 'df':
      return say('Filesystem 512-blocks Used Available Capacity Mounted on\n/dev/disk1s2 100 20 80 20% /');
    case 'diskutil':
      return say(`   Type (Bundle):             ${cfg.fsType ?? 'apfs'}`);
    case 'lsof':
      if (cfg.portError) {
        console.error('lsof: unavailable');

        return status(2);
      }

      if (cfg.portBusy || (cfg.latePortBusy && cloned)) {
        return say('listener');
      }

      return status(1);
    case 'brew':
      if (args[0] === 'list') {
        if (cfg.installed) {
          return say('installed');
        }

        // Missing formula may be reported by empty stdout instead of exit 1.
        if (args[1] === '--cask') {
          status(1);
        }

        return;
      }

      if (args[0] === 'install') {
        return;
      }

      if (args[0] === '--prefix') {
        return say(args[1] ? join(dir, 'node24') : join(dir, 'brew'));
      }

      return unexpected();
    case 'node':
      if (args[0] === '-p') {
        return say(cfg.nodeVersion ?? '24/arm64');
      }

      if (args[0] === '-e' && args[2] === '--') {
        if (cfg.realProbe) {
          return status(spawnSync(process.execPath, args, { stdio: 'inherit' }).status ?? 91);
        }

        return dispatch('docker', args.slice(3), dir);
      }

      if (process.env.DOCKER_HOST !== endpoint || args[0] !== 'scripts/public-image-stand.mjs') {
        return unexpected();
      }

      if (args[1] === 'up') {
        if (cfg.upFails) {
          return status(1);
        }

        return say('fake stand started');
      }

      if (args[1] === 'status' && started) {
        return say(
          cfg.hold
            ? 'HOLD: incomplete operation'
            : 'dip-public-images isolated qualification only; CVE disabled; no updater integration.',
        );
      }

      return unexpected();
    case 'corepack':
      return args[0] === 'pnpm@10.10.0' ? pinnedPnpm(args.slice(1)) : unexpected();
    case 'npm':
      return args[0] === 'exec' && args[5] === 'pnpm' ? pinnedPnpm(args.slice(6)) : unexpected();
    case 'pnpm':
    case 'global-corepack':
      return say('11.0.0');
    case 'open':
    case 'sleep':
      return;
    case 'docker': {
      if (args[0] === 'context' && !process.env.DOCKER_HOST && !process.env.DOCKER_CONTEXT) {
        if (args[1] === 'show') {
          return say((cloned && cfg.lateContext) || cfg.context || 'desktop-linux');
        }

        if (args[1] === 'inspect') {
          return say(cfg.endpoint ?? endpoint);
        }
      }

      if (process.env.DOCKER_HOST !== endpoint) {
        return unexpected();
      }

      if (args[0] === 'version') {
        const versions = calls.filter((entry) => entry.tool === 'docker' && entry.args[0] === 'version');

        if (versions.length < (cfg.notReadyFor ?? 0)) {
          return status(1);
        }

        return say(cfg.server ?? 'linux/arm64');
      }

      if (args.join(' ') === 'compose version --short') {
        return cfg.composeFails ? status(1) : say('2.34.0-desktop.1');
      }

      if (args.join(' ') === 'buildx inspect desktop-linux') {
        if (cfg.builderFails) {
          return status(1);
        }

        const info = (cloned && cfg.lateBuilder) || cfg.builder;

        return say(
          info ??
            'Name: desktop-linux\nDriver: docker\n\nNodes:\nName: desktop-linux\nEndpoint: desktop-linux\nStatus: running\nDevices:\n Name: gpu=webgpu',
        );
      }

      if (args[1] === 'ls') {
        if (cfg.listFails === args[0]) {
          return status(1);
        }

        if (args[0] === cfg.collision && (!cfg.lateCollision || cloned)) {
          if (args[0] !== 'image' || Boolean(cfg.imageLabel) === args.includes('--filter')) {
            say(cfg.resource);
          }
        }

        return;
      }

      return unexpected();
    }
    case 'gh':
      if (args[1] === 'status') {
        if (cfg.auth === 'none') {
          console.error('You are not logged into any GitHub hosts. To log in, run: gh auth login');

          return status(1);
        }

        if (cfg.auth === 'broken') {
          console.error('Existing active credential failed: private-status-marker');

          return status(1);
        }

        return say('Active account (private-status-marker)');
      }

      if (args[1] === 'login' && cfg.auth === 'none') {
        return status(cfg.loginFails ? 1 : 0);
      }

      return unexpected();
    case 'git':
      if (args[2] === 'clone') {
        if (cfg.cloneFails) {
          return status(1);
        }

        const dest = args.at(-1);
        mkdirSync(join(dest, 'scripts'));
        writeFileSync(join(dest, 'scripts/public-image-stand.mjs'), '');

        if (cfg.state) {
          symlinkSync(join(dirname(dest), 'missing-old-state'), join(dest, cfg.state));
        }

        return;
      }

      if (args[2] === 'symbolic-ref') {
        return say(cfg.branch ?? 'feat/dip-task-30-21st-components');
      }

      if (args[2] === 'config') {
        return say('git@github.com:vsevolod22/diplom.git');
      }

      return unexpected();
    case 'curl': {
      if (!started) {
        return unexpected();
      }

      const auth = args.at(-1).endsWith('/api/v1/auth/me');
      say(auth ? (cfg.authHttp ?? '401') : (cfg.webHttp ?? '200'));

      return status(auth ? (cfg.authCurlExit ?? 0) : (cfg.webCurlExit ?? 0));
    }
    default:
      return unexpected();
  }
}

async function fixture(t, cfg = {}) {
  // Darwin's sockaddr_un limits paths to ~103 bytes; $TMPDIR can already be long.
  const dir = realpathSync(mkdtempSync('/tmp/dip-mac-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const home = join(dir, 'home');
  const drive = join(dir, 'SSD with spaces');
  const bin = join(dir, 'bin');
  const brewBin = join(dir, 'brew/bin');
  const nodeBin = join(dir, 'node24/bin');
  for (const path of [drive, bin, brewBin, nodeBin, join(home, '.docker/run')]) {
    mkdirSync(path, { recursive: true });
  }
  const socket = join(home, '.docker/run/docker.sock');

  if (!cfg.noSocket) {
    const server = createServer((connection) => connection.destroy());
    await new Promise((ok, fail) => server.once('error', fail).listen(socket, ok));
    server.unref();
    t.after(() => server.close());
  }

  const dispatchFile = join(dir, 'dispatch.cjs');
  writeFileSync(
    dispatchFile,
    `(${dispatch.toString()})(process.argv[2], process.argv.slice(3), __dirname);\n`,
  );
  const logfile = join(dir, 'calls.jsonl');
  writeFileSync(join(dir, 'config.json'), JSON.stringify(cfg));
  const stub = (where, tool, name = tool) =>
    writeFileSync(
      join(where, name),
      `#!/bin/bash\nexec ${quote(process.execPath)} ${quote(dispatchFile)} ${tool} "$@"\n`,
      { mode: 0o700 },
    );
  for (const tool of [
    'uname',
    'df',
    'diskutil',
    'lsof',
    'brew',
    'open',
    'sleep',
    'git',
    'curl',
    'docker',
    'gh',
    'node',
    'pnpm',
  ]) {
    stub(bin, tool);
  }

  if (cfg.manualDesktop) {
    mkdirSync(join(home, 'Applications/Docker.app'), { recursive: true });
  }

  for (const tool of ['gh', 'pnpm', 'docker']) {
    stub(brewBin, tool);
  }
  stub(brewBin, 'global-corepack', 'corepack');
  // The fake PATH exposes only these system utilities and the explicit doubles.
  for (const utility of ['/bin/cat', '/usr/bin/env', '/bin/mkdir', '/usr/bin/awk']) {
    symlinkSync(utility, join(bin, utility.split('/').at(-1)));
  }

  if (!cfg.noCorepack) {
    stub(nodeBin, 'corepack');
  }

  stub(nodeBin, 'node');
  stub(nodeBin, 'npm');
  const dest = join(drive, 'diplom clone');
  const run = (args, { tty = true, overrides = {} } = {}) => {
    writeFileSync(logfile, '');
    const command = ['/bin/bash', setup, ...args];
    const pty =
      process.platform === 'darwin'
        ? ['-q', '/dev/null', ...command]
        : ['-q', '-e', '-c', command.map(quote).join(' '), '/dev/null'];
    const result = spawnSync(tty ? '/usr/bin/script' : command[0], tty ? pty : command.slice(1), {
      cwd: drive,
      env: { HOME: home, PATH: bin, TERM: 'dumb', ...overrides },
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
      timeout: 55_000,
    });
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    const calls = readFileSync(logfile, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);

    return { status: result.status, output: result.stdout + result.stderr, calls };
  };

  return { run, home, dest, socket, apply: (opts) => run(['--dest', dest, '--apply'], opts) };
}

const called = (result, tool, ...prefix) =>
  result.calls.filter((call) => call.tool === tool && prefix.every((part, i) => call.args[i] === part));
const refused = (result, message) => {
  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, message);
  assert.equal(called(result, 'node', 'scripts/public-image-stand.mjs', 'up').length, 0);
};

test('help has no probes; default and --check are read-only; apply requires a terminal', async (t) => {
  const { run, home, dest } = await fixture(t);
  const help = run(['--help'], { tty: false });
  assert.equal(help.status, 0);
  assert.deepEqual(help.calls, []);
  assert.match(help.output, /Intel not qualified/);
  assert.match(help.output, /with AI\s+and CVE off/);
  assert.match(help.output, /BEFORE the first 8081 up/);
  for (const args of [['--prepare-only'], ['--check', '--prepare-only']]) {
    const result = run(args, { tty: false });
    refused(result, /--prepare-only requires --apply/);
    assert.deepEqual(result.calls, []);
  }
  for (const args of [[], ['--check', '--dest', 'diplom clone'], ['check', '--dest', 'diplom clone']]) {
    const result = run(args, { tty: false });
    assert.equal(result.status, 0, result.output);
    assert.deepEqual(
      result.calls.map((call) => call.tool),
      ['uname', 'uname', 'df', 'diskutil', 'lsof'],
    );
    assert.ok(result.output.includes(args.length ? dest : join(home, 'Developer/diplom')));
    assert.ok(!existsSync(dest) && !existsSync(join(home, 'Developer')));
  }
  refused(run(['--apply', '--check'], { tty: false }), /Choose exactly one mode/);
  refused(run(['--dest'], { tty: false }), /requires one non-empty path/);
  refused(run(['--apply'], { tty: false }), /requires an interactive terminal/);
});

test('apply on a new Mac installs only requested tools, logs in via gh and starts only the pinned baseline', async (t) => {
  const { apply, dest, socket } = await fixture(t, { auth: 'none', notReadyFor: 1, realProbe: true });
  const result = apply({
    overrides: {
      COMPOSE_FILE: '/old/compose.yaml',
      NODE_OPTIONS: '--no-warnings',
      HTTP_PROXY: 'http://old.invalid',
      GIT_SSH_COMMAND: 'ssh -o StrictHostKeyChecking=no',
      GIT_CONFIG_GLOBAL: '/old/gitconfig',
    },
  });
  assert.equal(result.status, 0, result.output);
  assert.deepEqual(
    called(result, 'brew', 'install').map(({ args }) => args),
    [
      ['install', 'gh'],
      ['install', 'node@24'],
      ...(existsSync(systemDesktop) ? [] : [['install', '--cask', 'docker-desktop']]),
    ],
  );
  for (const tool of ['corepack', 'global-corepack', 'npm', 'pnpm']) {
    assert.equal(called(result, tool).length, 0);
  }
  assert.equal(existsSync(join(dest, 'node_modules')), false);
  assert.deepEqual(called(result, 'open')[0].args, ['-a', systemDesktop]);
  assert.equal(called(result, 'sleep').length, 1);
  assert.deepEqual(
    called(result, 'gh', 'auth', 'login').map(({ args }) => args),
    [['auth', 'login', '--hostname', 'github.com', '--web', '--git-protocol', 'ssh']],
  );
  const [clone] = called(result, 'git', '-C', '/', 'clone');
  assert.deepEqual(clone.args, [
    '-C',
    '/',
    'clone',
    '--template=',
    '--depth',
    '1',
    '--single-branch',
    '--branch',
    branch,
    '--',
    repo,
    dest,
  ]);
  assert.equal(clone.env.GIT_ALLOW_PROTOCOL, 'ssh');
  assert.equal(clone.env.GIT_CONFIG_GLOBAL, '/dev/null');
  assert.equal(clone.env.SSH_ASKPASS_REQUIRE, 'never');
  assert.match(clone.env.GIT_SSH_COMMAND, /\/usr\/bin\/ssh -F \/dev\/null .*StrictHostKeyChecking=ask/);
  assert.doesNotMatch(clone.env.GIT_SSH_COMMAND, /StrictHostKeyChecking=no/);
  assert.match(result.output, /githubs-ssh-key-fingerprints/);
  assert.ok(called(result, 'docker', 'context', 'show').length >= 2);
  assert.deepEqual(called(result, 'docker', 'context', 'inspect')[0].args.slice(0, 3), [
    'context',
    'inspect',
    'desktop-linux',
  ]);
  for (const call of called(result, 'docker').filter(({ args }) => args[0] !== 'context')) {
    assert.equal(call.env.DOCKER_HOST, `unix://${socket}`);
    assert.equal(call.env.DOCKER_CONTEXT, undefined);
  }
  const launch = called(result, 'node', 'scripts/public-image-stand.mjs');
  assert.deepEqual(
    launch.map(({ args }) => args),
    [
      ['scripts/public-image-stand.mjs', 'up', '--build', '--isolated', '--desktop-builder'],
      ['scripts/public-image-stand.mjs', 'status'],
    ],
  );
  for (const call of launch) {
    assert.equal(call.cwd, resolve(dest));
    assert.deepEqual(call.env, { DOCKER_HOST: `unix://${socket}` });
  }
  const smoke = called(result, 'curl');
  assert.deepEqual(
    smoke.map(({ args }) => args.at(-1)),
    ['http://127.0.0.1:8081/', 'http://127.0.0.1:8081/api/v1/auth/me'],
  );
  for (const { args, env } of smoke) {
    assert.deepEqual(args.slice(0, 6), ['-q', '--noproxy', '*', '--proxy', '', '--no-location']);
    assert.equal(env.HTTP_PROXY, undefined);
  }
  const index = (call) => result.calls.indexOf(call);
  assert.ok(index(clone) < index(launch[0]) && index(launch[1]) < index(smoke[0]));
  for (const args of [
    ['compose', 'version', '--short'],
    ['buildx', 'inspect', 'desktop-linux'],
  ]) {
    const probes = called(result, 'docker', ...args);
    assert.equal(probes.length, 2);
    assert.ok(
      index(probes[0]) < index(clone) &&
        index(clone) < index(probes[1]) &&
        index(probes[1]) < index(launch[0]),
    );
  }
  for (const kind of ['container', 'volume', 'network', 'image']) {
    const lists = called(result, 'docker', kind, 'ls');
    assert.ok(
      index(lists[0]) < index(clone) &&
        index(clone) < index(lists.at(-1)) &&
        index(lists.at(-1)) < index(launch[0]),
    );
  }
  assert.match(result.output, /Register NEW accounts: http:\/\/127\.0\.0\.1:8081\/register/);
});

test('local refusal gates run before any setup mutation', async (t) => {
  const { apply, dest } = await fixture(t);
  for (const override of [
    'DOCKER_HOST',
    'DOCKER_CONTEXT',
    'DOCKER_CONFIG',
    'DOCKER_TLS_VERIFY',
    'BUILDKIT_HOST',
    'GH_TOKEN',
  ]) {
    const result = apply({ overrides: { [override]: 'sensitive-marker' } });
    refused(result, new RegExp(`Unset ${override}`));
    assert.doesNotMatch(result.output, /sensitive-marker/);
    assert.equal(called(result, 'brew').length, 0);
  }
  symlinkSync(join(dirname(dest), 'missing-target'), dest);
  const existing = apply();
  refused(existing, /Destination already exists/);
  assert.equal(called(existing, 'brew').length, 0);
  assert.equal(existsSync(join(dirname(dest), 'missing-target')), false);
  for (const [cfg, pattern] of [
    [{ arch: 'x86_64' }, /Intel\/Rosetta are not qualified/],
    [{ portBusy: true }, /TCP port 8081 is already in use/],
    [{ portError: true }, /lsof failed/],
    [{ fsType: 'exfat' }, /verifiable APFS volume/],
  ]) {
    const result = (await fixture(t, cfg)).apply();
    refused(result, pattern);
    assert.equal(called(result, 'brew').length, 0);
  }
});

test('no engine contact on the wrong context/endpoint, and Desktop wait is bounded', async (t) => {
  for (const cfg of [{ context: 'default' }, { endpoint: 'ssh://other.invalid' }, { noSocket: true }]) {
    const result = (await fixture(t, cfg)).apply();
    refused(result, /select context desktop-linux/);
    assert.equal(called(result, 'docker', 'version').length, 0);
    assert.equal(called(result, 'sleep').length, 40);
    assert.equal(called(result, 'gh').length, 0);
  }
});

test('uses an existing manual Docker Desktop without installing its cask', async (t) => {
  const { apply, home } = await fixture(t, { manualDesktop: true });
  const result = apply();
  assert.equal(result.status, 0, result.output);
  assert.equal(called(result, 'brew', 'install', '--cask').length, 0);
  const app = existsSync(systemDesktop) ? systemDesktop : join(home, 'Applications/Docker.app');
  assert.deepEqual(called(result, 'open')[0].args, ['-a', app]);
});

test('requires Compose and a single local context-backed Docker builder before launching', async (t) => {
  const describe = (driver, endpoint) =>
    `Name: desktop-linux\nDriver: ${driver}\nNodes:\nName: desktop-linux\nEndpoint: ${endpoint}`;
  for (const cfg of [
    { composeFails: true },
    { builderFails: true },
    { builder: describe('remote', 'desktop-linux') },
    { builder: describe('docker', 'ssh://other.invalid') },
    { builder: `${describe('docker', 'desktop-linux')}\nName: other\nEndpoint: ssh://other.invalid` },
    { builder: describe('docker', '') },
    { lateBuilder: describe('docker-container', 'desktop-linux') },
  ]) {
    const result = (await fixture(t, cfg)).apply();
    refused(result, cfg.composeFails ? /Compose plugin is unavailable/ : /Buildx must report the local/);
    assert.equal(called(result, 'git', '-C', '/', 'clone').length, cfg.lateBuilder ? 1 : 0);
    assert.ok(!called(result, 'docker', 'buildx').some(({ args }) => args.includes('--bootstrap')));
  }
});

test('refuses occupied or unverifiable Docker namespaces and rechecks after clone', async (t) => {
  for (const cfg of [
    { collision: 'container', resource: 'other-name\tdip-public-images' },
    { collision: 'volume', resource: 'dip-public-images_auth_accounts\t' },
    { collision: 'network', resource: 'dip-public-images_web_edge\t' },
    { collision: 'image', resource: 'dip-public-images-api' },
    { collision: 'image', resource: '12345678', imageLabel: true },
    { listFails: 'volume' },
    { collision: 'volume', resource: 'dip-public-images_auth_accounts', lateCollision: true },
    { lateContext: 'other-desktop' },
    { latePortBusy: true },
    { state: '.local-stand' },
  ]) {
    const result = (await fixture(t, cfg)).apply();
    refused(
      result,
      /namespace .*is not empty|Could not list Docker resources|context, socket or engine changed|8081 is already in use|Unexpected \.local-stand/,
    );

    if (!cfg.lateContext && !cfg.lateCollision && !cfg.latePortBusy && !cfg.state) {
      assert.equal(called(result, 'git').length, 0);
    }
  }
});

test('keeps logged-in identity and fails SSH without HTTPS or automatic retry', async (t) => {
  const badAuth = (await fixture(t, { auth: 'broken' })).apply();
  refused(badAuth, /Could not verify the active GitHub login/);
  assert.doesNotMatch(badAuth.output, /private-status-marker/);
  assert.equal(called(badAuth, 'gh', 'auth', 'login').length, 0);
  const denied = (await fixture(t, { auth: 'none', loginFails: true })).apply();
  refused(denied, /GitHub SSH login was not completed/);
  assert.equal(called(denied, 'git').length, 0);
  const failed = await fixture(t, { cloneFails: true });
  const result = failed.apply();
  refused(result, /SSH clone failed.*No HTTPS fallback/);
  assert.deepEqual(
    called(result, 'git').map(({ args }) => args[2]),
    ['clone'],
  );
  assert.ok(existsSync(failed.dest));
  refused(failed.apply(), /Destination already exists/);
});

test('prepare-only installs frozen host dependencies after SSH clone and never calls the launcher', async (t) => {
  const registry = 'https://registry.npmjs.org/';
  const versionsAndInstall = [['--version'], ['install', '--frozen-lockfile']];
  for (const noCorepack of [false, true]) {
    const { run, dest } = await fixture(t, { installed: true, noCorepack });
    const result = run(['--dest', dest, '--apply', '--prepare-only'], {
      overrides: {
        npm_config_registry: 'http://old.invalid',
        NPM_CONFIG_REGISTRY: 'http://old.invalid',
        npm_config_userconfig: '/old/.npmrc',
        npm_config_globalconfig: '/old/global.npmrc',
        NPM_TOKEN: 'old-token',
        COREPACK_NPM_REGISTRY: 'http://old.invalid',
        COREPACK_NPM_TOKEN: 'old-token',
        HTTP_PROXY: 'http://old.invalid',
      },
    });
    assert.equal(result.status, 0, result.output);
    assert.equal(called(result, 'brew', 'install').length, 0);
    assert.equal(called(result, 'gh', 'auth', 'login').length, 0);
    assert.doesNotMatch(result.output, /private-status-marker|old-token/);
    assert.equal(called(result, 'node', 'scripts/public-image-stand.mjs').length, 0);
    assert.equal(called(result, 'curl').length, 0);
    assert.equal(called(result, 'pnpm').length, 0);
    assert.equal(called(result, 'global-corepack').length, 0);
    assert.equal(called(result, noCorepack ? 'corepack' : 'npm').length, 0);
    const [clone] = called(result, 'git', '-C', '/', 'clone');
    const pin = noCorepack
      ? ['exec', '--yes', `--registry=${registry}`, '--package=pnpm@10.10.0', '--', 'pnpm']
      : ['pnpm@10.10.0'];
    const invocations = called(result, noCorepack ? 'npm' : 'corepack');
    assert.deepEqual(
      invocations.map(({ args }) => args),
      versionsAndInstall.map((args) => [...pin, ...args]),
    );
    for (const call of invocations) {
      assert.ok(result.calls.indexOf(clone) < result.calls.indexOf(call));
      assert.equal(call.cwd, dest);
      assert.deepEqual(call.env, {
        npm_config_registry: registry,
        npm_config_userconfig: '/dev/null',
        npm_config_globalconfig: '/dev/null',
        ...(noCorepack
          ? {}
          : { COREPACK_NPM_REGISTRY: registry, COREPACK_DEFAULT_TO_LATEST: '0', COREPACK_ENV_FILE: '0' }),
      });
    }
    assert.ok(existsSync(join(dest, 'node_modules')));
    assert.equal(existsSync(join(dest, '.local-public-images')), false);
    assert.equal(existsSync(join(dest, '.local-stand')), false);
    assert.match(result.output, /BEFORE the first 8081 up/);
    assert.match(result.output, /cve:null will not adopt a release/);
  }
});

test('prepare-only leaves a failed host install for inspection without starting the launcher', async (t) => {
  const { run, dest } = await fixture(t, { installFails: true, noCorepack: true });
  const result = run(['--prepare-only', '--apply', '--dest', dest]);
  refused(result, /Host dependency install failed/);
  assert.equal(called(result, 'node', 'scripts/public-image-stand.mjs').length, 0);
  assert.equal(existsSync(join(dest, '.local-public-images')), false);
  assert.doesNotMatch(result.output, /host dependencies ready/);
});

test('Docker and smoke failures never report success or do cleanup', async (t) => {
  for (const [cfg, expected, curlCount] of [
    [{ upFails: true }, /Stand launch failed/, 0],
    [{ hold: true }, /stand reported HOLD/, 0],
    [{ webHttp: '302' }, /expected 200 for \//, 1],
    [{ webCurlExit: 18 }, /expected 200 for \//, 1],
    [{ authHttp: '200' }, /expected 401/, 2],
  ]) {
    const result = (await fixture(t, cfg)).apply();
    assert.notEqual(result.status, 0, result.output);
    assert.match(result.output, expected);
    assert.doesNotMatch(result.output, /smoke passed/);
    assert.equal(called(result, 'curl').length, curlCount);
    assert.ok(
      called(result, 'node', 'scripts/public-image-stand.mjs').every(({ args }) =>
        ['up', 'status'].includes(args[1]),
      ),
    );
  }
});

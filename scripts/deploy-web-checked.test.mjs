import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runChecked } from './deploy-web-checked.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const HEAD = 'a'.repeat(40);
const APPLY = ['--apply', '--expect-head', HEAD];
const NOW = Date.parse('2026-12-09T12:00:00.000Z');
const STATUS = { ok: true, mode: 'status', phase: 'status', ready: true, locked: false };
const PLAN = {
  ok: true,
  mode: 'web',
  phase: 'plan',
  state: 'unchanged',
  services: ['web'],
  interruptedServices: ['web'],
  migration: false,
  rollbackSafe: true,
  verify: false,
  upgradeOperations: false,
  operations: 'public-images-v2',
  historyMigration: 'none',
  historyVersion: null,
  historyMigrationConsent: false,
  nextAction: 'Review the plan.',
};
const RECEIPT = {
  version: 1,
  mode: 'web',
  services: ['web'],
  interruptedServices: ['web'],
  migration: false,
  historyMigration: 'none',
  healthy: true,
  verified: false,
  completedAt: new Date(NOW).toISOString(),
};
const COMPLETE = {
  ok: true,
  mode: 'web',
  phase: 'complete',
  state: 'new-healthy',
  lock: 'released',
  receipt: RECEIPT,
};
const output = (value, code = 0) => ({ code, stdout: JSON.stringify(value) });
const head = (oid) => ({ code: 0, stdout: `\n${oid}\n` });
const LOCK = {
  ok: false,
  mode: 'web',
  code: 'DEPLOY_LOCKED',
  state: 'unchanged',
  lock: 'not-acquired',
  needsRecovery: false,
};
const commands = {
  'git status': [
    'git',
    '--no-optional-locks',
    '--no-replace-objects',
    '-c',
    'core.fsmonitor=false',
    '-c',
    'core.untrackedCache=false',
    'status',
    '--porcelain=v1',
    '-z',
    '--untracked-files=all',
    '--ignore-submodules=none',
  ],
  'git index': ['git', '--no-optional-locks', '--no-replace-objects', 'ls-files', '-v', '-z'],
  'git ignored': [
    'git',
    '--no-optional-locks',
    '--no-replace-objects',
    'ls-files',
    '--others',
    '--ignored',
    '--exclude-standard',
    '-z',
    '--',
    'src/',
    'public/',
  ],
  'git head': [
    'git',
    '--no-optional-locks',
    '--no-replace-objects',
    'rev-parse',
    '--show-prefix',
    '--verify',
    'HEAD',
  ],
  status: [process.execPath, 'scripts/deploy.mjs', 'status'],
  plan: [process.execPath, 'scripts/deploy.mjs', 'web', '--plan'],
  apply: [process.execPath, 'scripts/deploy.mjs', 'web', '--apply'],
};
const git = ['git status', 'git index', 'git ignored', 'git head'];
const preflight = [...git, 'status', 'plan', ...git];
const postflight = [...preflight, 'apply', ...git, 'status'];
const defaults = {
  'git status': { code: 0, stdout: '' },
  'git index': { code: 0, stdout: 'H scripts/deploy.mjs\0' },
  'git ignored': { code: 0, stdout: '' },
  'git head': head(HEAD),
  status: output(STATUS),
  plan: output(PLAN),
  apply: output(COMPLETE),
};

// Only the double gets commands; an unexpected call still appears in the final trace assertion.
function fixture(overrides = {}) {
  const calls = [];

  return {
    calls,
    check: (argv = []) =>
      runChecked(argv, {
        now: () => NOW,
        async run(command, args, { cwd, env }) {
          const name = Object.keys(commands).find(
            (key) => JSON.stringify(commands[key]) === JSON.stringify([command, ...args]),
          );
          calls.push(name ?? [command, ...args]);
          assert.equal(cwd, ROOT);

          if (name?.startsWith('git ')) {
            assert.equal(env.GIT_ALLOW_PROTOCOL, '');
            assert.equal(env.GIT_NO_LAZY_FETCH, '1');
            assert.equal(env.GIT_DIR, undefined);
            assert.equal(env.GIT_WORK_TREE, undefined);
            assert.equal(env.GIT_INDEX_FILE, undefined);
          }

          const occurrence = calls.filter((value) => value === name).length;
          const result = overrides[`${name}:${occurrence}`] ?? overrides[name] ?? defaults[name];

          if (result instanceof Error) {
            throw result;
          }

          return result;
        },
      }),
  };
}

function refused(actual, exitCode, phase, code, apply = 'not-attempted') {
  assert.equal(actual.exitCode, exitCode);
  assert.equal(actual.result.ok, false);
  assert.equal(actual.result.phase, phase);
  assert.equal(actual.result.code, code);
  assert.equal(actual.result.apply, apply);
}

test('help and invalid intent run nothing', async () => {
  const f = fixture();
  for (const flag of ['--help', '-h']) {
    const result = await f.check([flag]);
    assert.equal(result.exitCode, 0);
    assert.match(result.help, /--apply --expect-head <full HEAD>/);
  }
  for (const argv of [
    ['--apply'],
    ['--expect-head', HEAD],
    ['--apply', '--commit', HEAD],
    ['--apply', '--expect-head', HEAD.slice(0, 7)],
    ['--apply', '--expect-head', HEAD.toUpperCase()],
    ['--apply', '--expect-head', `${HEAD}\n`],
    ['--apply', '--expect-head', 'HEAD'],
    ['--apply', `--expect-head=${HEAD}`],
    [...APPLY, '--apply'],
    ['--plan'],
    ['--dry-run'],
    ['--help', '--apply'],
    ['app'],
    ['web'],
    ['--services', 'api'],
    ...['--migrate', '--migrate-history-v4-to-v5', '--upgrade-operations', '--verify'].map((flag) => [
      ...APPLY,
      flag,
    ]),
  ]) {
    refused(await f.check(argv), 64, 'arguments', 'USAGE');
  }
  assert.deepEqual(f.calls, []);
});

test('default only reads status and plan; current operations preset is not an upgrade', async () => {
  const f = fixture();
  const result = await f.check();
  assert.deepEqual(result, {
    exitCode: 0,
    result: {
      ok: true,
      phase: 'plan',
      apply: 'not-attempted',
      status: { ready: true, locked: false },
      plan: {
        services: ['web'],
        interruptedServices: ['web'],
        migration: false,
        historyMigration: 'none',
        upgradeOperations: false,
        operations: 'public-images-v2',
        rollbackSafe: true,
      },
    },
  });
  assert.deepEqual(f.calls, ['status', 'plan']);
});

test('CLI subprocess only exposes checked output from a local deploy double', (t) => {
  const scratch = mkdtempSync(join(realpathSync(tmpdir()), 'deploy-web-checked-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const scripts = join(scratch, 'scripts');
  mkdirSync(scripts);
  for (const name of ['deploy-web-checked.mjs', 'deploy-core.mjs']) {
    copyFileSync(new URL(name, import.meta.url), join(scripts, name));
  }
  writeFileSync(
    join(scripts, 'deploy.mjs'),
    `
    const args = JSON.stringify(process.argv.slice(2));
    console.error('private diagnostic');
    if (args === '["status"]') console.log(${JSON.stringify(JSON.stringify(STATUS))});
    else if (args === '["web","--plan"]') console.log(${JSON.stringify(JSON.stringify(PLAN))});
    else process.exitCode = 99;
  `,
  );
  const result = spawnSync(process.execPath, [join(scripts, 'deploy-web-checked.mjs')], {
    cwd: tmpdir(),
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const value = JSON.parse(result.stdout);
  assert.equal(value.phase, 'plan');
  assert.equal(value.apply, 'not-attempted');
  assert.doesNotMatch(result.stdout, /private diagnostic|Review the plan/);
});

test('apply rejects dirty, unsafe, unavailable, or mismatched checkout before touching deploy', async () => {
  for (const [command, reply, code, calls] of [
    ...[' M src/file\0', 'M  src/file\0', '?? new-file\0'].map((stdout) => [
      'git status',
      { code: 0, stdout },
      'GIT_DIRTY',
      git.slice(0, 1),
    ]),
    ...['h src/file\0', 'S src/file\0'].map((stdout) => [
      'git index',
      { code: 0, stdout },
      'GIT_INDEX_UNSAFE',
      git.slice(0, 2),
    ]),
    ['git status', new Error('private Git failure'), 'GIT_CHECK_FAILED', git.slice(0, 1)],
    ['git ignored', { code: 1, stdout: '' }, 'GIT_CHECK_FAILED', git.slice(0, 3)],
    ['git head', head('b'.repeat(40)), 'GIT_HEAD_MISMATCH', git],
    ['git head', { code: 128, stdout: '' }, 'GIT_CHECK_FAILED', git],
    ['git head', { code: 0, stdout: `nested/\n${HEAD}\n` }, 'GIT_CHECK_FAILED', git],
  ]) {
    const f = fixture({ [command]: reply });
    refused(await f.check(APPLY), 1, 'git', code);
    assert.deepEqual(f.calls, calls);
  }
});

test('Git-ignored files under either recursive web COPY source block apply, not .local-* outside', async (t) => {
  const scratch = mkdtempSync(join(tmpdir(), 'deploy-web-checked-ignored-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const options = {
    cwd: scratch,
    encoding: 'utf8',
    timeout: 5000,
    env: { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
  };
  const init = spawnSync('git', ['init', '--quiet', '--template='], options);
  assert.ifError(init.error);
  assert.equal(init.status, 0);
  writeFileSync(join(scratch, '.gitignore'), 'local-only\n/.local-*/\n');
  mkdirSync(join(scratch, '.local-stand'));
  writeFileSync(join(scratch, '.local-stand', 'state'), 'local fixture');

  const [command, ...args] = commands['git ignored'];
  const readIgnored = () => {
    const child = spawnSync(command, args, options);
    assert.ifError(child.error);
    assert.equal(child.status, 0);

    return { code: child.status, stdout: child.stdout };
  };
  const outside = fixture({ 'git ignored': readIgnored() });
  assert.equal((await outside.check(APPLY)).exitCode, 0);
  assert.deepEqual(outside.calls, postflight);

  for (const dir of ['src', 'public']) {
    mkdirSync(join(scratch, dir));
    const file = join(scratch, dir, 'local-only');
    writeFileSync(file, 'local fixture');
    const f = fixture({ 'git ignored': readIgnored() });
    const result = await f.check(APPLY);
    refused(result, 1, 'git', 'GIT_IGNORED_WEB_SOURCE');
    assert.doesNotMatch(JSON.stringify(result), /local-only/);
    assert.deepEqual(f.calls, git.slice(0, 3));
    rmSync(file);
  }
});

test('preflight status is fail-closed in read-only and apply modes', async () => {
  for (const argv of [[], APPLY]) {
    for (const [reply, exit, code] of [
      [output({ ...STATUS, locked: true }), 2, 'LOCK_BUSY'],
      [output({ ...STATUS, ready: false }), 1, 'NOT_READY'],
      [output({ ...STATUS, ready: 'true' }), 1, 'STATUS_FAILED'],
      [output({ ...STATUS, locked: undefined }), 1, 'STATUS_FAILED'],
      [output({ ...STATUS, phase: 'plan' }), 1, 'STATUS_FAILED'],
      [output(STATUS, 1), 1, 'STATUS_FAILED'],
      [{ code: 0, stdout: 'private-not-json' }, 1, 'STATUS_FAILED'],
    ]) {
      const f = fixture({ status: reply });
      refused(await f.check(argv), exit, 'status', code);
      assert.deepEqual(f.calls, [...(argv.length ? git : []), 'status']);
    }
  }
});

test('apply requires an explicit web-only plan with no migration or upgrade', async () => {
  for (const changed of [
    { mode: 'app' },
    { state: 'new-healthy' },
    { services: ['web', 'api'] },
    { services: ['web', 'web'] },
    { interruptedServices: ['api'] },
    { interruptedServices: [] },
    { interruptedServices: undefined },
    { migration: true },
    { migration: undefined },
    { historyMigration: 'history-reservations-v4-to-v5' },
    { historyMigrationConsent: true },
    { authMigration: 'auth-a4-to-a5' },
    { upgradeOperations: true },
    { upgradeOperations: undefined },
    { operations: '' },
    { verify: true },
    { rollbackSafe: false },
  ]) {
    const f = fixture({ plan: output({ ...PLAN, ...changed }) });
    refused(await f.check(APPLY), 1, 'plan', 'PLAN_UNCONFIRMED');
    assert.deepEqual(f.calls, [...git, 'status', 'plan']);
  }
  for (const [reply, exit, code] of [
    [output(LOCK, 2), 2, 'LOCK_BUSY'],
    [output({ ...LOCK, code: 'DEPLOY_PREFLIGHT' }, 1), 1, 'PLAN_FAILED'],
    [output(PLAN, 1), 1, 'PLAN_UNCONFIRMED'],
  ]) {
    const f = fixture({ plan: reply });
    refused(await f.check(APPLY), exit, 'plan', code);
    assert.deepEqual(f.calls, [...git, 'status', 'plan']);
  }
});

test('apply rechecks HEAD and cleanliness after this invocation’s status and plan', async () => {
  const moved = fixture({ 'git head:2': head('b'.repeat(40)) });
  refused(await moved.check(APPLY), 1, 'git', 'GIT_HEAD_MISMATCH');
  assert.deepEqual(moved.calls, preflight);
  const dirty = fixture({ 'git status:2': { code: 0, stdout: '?? created-during-plan\0' } });
  refused(await dirty.check(APPLY), 1, 'git', 'GIT_DIRTY');
  assert.deepEqual(dirty.calls, [...git, 'status', 'plan', 'git status']);
  const ignored = fixture({ 'git ignored:2': { code: 0, stdout: 'public/created-during-plan\0' } });
  refused(await ignored.check(APPLY), 1, 'git', 'GIT_IGNORED_WEB_SOURCE');
  assert.deepEqual(ignored.calls, [...git, 'status', 'plan', ...git.slice(0, 3)]);
});

test('checks a full SHA-1 or SHA-256 HEAD, applies once, and qualifies fresh checkout and status', async () => {
  for (const expectedHead of [HEAD, 'b'.repeat(64)]) {
    const f = fixture({ 'git head': head(expectedHead) });
    const result = await f.check(['--apply', '--expect-head', expectedHead]);
    assert.deepEqual(result, {
      exitCode: 0,
      result: {
        ok: true,
        phase: 'complete',
        apply: 'completed',
        expectedHead,
        state: 'new-healthy',
        lock: 'released',
        receipt: RECEIPT,
        qualification: 'confirmed',
        checkout: { ok: true },
        status: { ready: true, locked: false },
      },
    });
    assert.deepEqual(f.calls, postflight);
  }
});

test('native lock and HOLD failures preserve safe diagnostics and do not retry', async () => {
  const locked = fixture({ apply: output(LOCK, 2) });
  const busy = await locked.check(APPLY);
  refused(busy, 2, 'apply', 'LOCK_BUSY', 'failed');
  assert.equal(busy.result.deployCode, 'DEPLOY_LOCKED');
  assert.deepEqual(locked.calls, [...preflight, 'apply']);

  const held = fixture({
    apply: output(
      {
        ...LOCK,
        code: 'DEPLOY_RECEIPT',
        state: 'publication-uncertain',
        lock: 'retained',
        needsRecovery: true,
        nextAction: 'private child text',
      },
      1,
    ),
  });
  const result = await held.check(APPLY);
  refused(result, 3, 'apply', 'APPLY_FAILED', 'failed');
  assert.equal(result.result.state, 'publication-uncertain');
  assert.equal(result.result.lock, 'retained');
  assert.equal(result.result.needsRecovery, true);
  assert.doesNotMatch(JSON.stringify(result), /private child text/);
  assert.deepEqual(held.calls, [...preflight, 'apply']);
});

test('an invalid or stale receipt, unexpected exit, or invalid state never proves apply', async () => {
  for (const reply of [
    output({ ...COMPLETE, receipt: null }),
    output({ ...COMPLETE, phase: 'plan' }),
    output({ ...COMPLETE, lock: 'retained' }),
    output({ ...COMPLETE, state: 'old-restored' }),
    output(COMPLETE, 1),
    output(LOCK, 1),
    new Error('private launch error'),
    { code: null, stdout: '' },
    { code: 0, stdout: `private line\n${JSON.stringify(COMPLETE)}` },
    ...[
      { version: 2 },
      { healthy: false },
      { verified: undefined },
      { mode: 'app' },
      { services: ['api'] },
      { interruptedServices: ['web', 'worker'] },
      { migration: true },
      { historyMigration: undefined },
      { authMigration: 'auth-a3-to-a4' },
      { upgradeOperations: true },
      { completedAt: 'yesterday' },
      { completedAt: new Date(NOW - 1).toISOString() },
      { completedAt: new Date(NOW + 1).toISOString() },
    ].map((changed) => output({ ...COMPLETE, receipt: { ...RECEIPT, ...changed } })),
  ]) {
    const f = fixture({ apply: reply });
    const result = await f.check(APPLY);
    refused(result, 3, 'apply', 'APPLY_UNCONFIRMED', 'unconfirmed');
    assert.doesNotMatch(JSON.stringify(result), /private/);
    assert.deepEqual(f.calls, [...preflight, 'apply']);
  }
});

test('postflight failure reports completed apply and independent observed status, without retry or rollback', async () => {
  for (const [reply, code, status] of [
    [output({ ...STATUS, ready: false }), 'NOT_READY', { ready: false, locked: false }],
    [output({ ...STATUS, locked: true }), 'LOCK_BUSY', { ready: true, locked: true }],
    [output({ ...STATUS, locked: 'false' }), 'STATUS_FAILED', null],
    [
      output({ ok: false, mode: 'status', code: 'DEPLOY_STATUS', message: 'private child text' }, 1),
      'STATUS_FAILED',
      null,
    ],
    [new Error('private transport error'), 'STATUS_FAILED', null],
  ]) {
    const f = fixture({ 'status:2': reply });
    const result = await f.check(APPLY);
    refused(result, 4, 'postflight', code, 'completed');
    assert.deepEqual(result.result.receipt, RECEIPT);
    assert.equal(result.result.state, 'new-healthy');
    assert.equal(result.result.lock, 'released');
    assert.equal(result.result.qualification, 'unconfirmed');
    assert.deepEqual(result.result.checkout, { ok: true });
    assert.deepEqual(result.result.status, status);
    assert.equal(result.result.statusCode, code);
    assert.doesNotMatch(JSON.stringify(result), /private/);
    assert.deepEqual(f.calls, postflight);
  }
});

test('post-apply HEAD drift gives exit 4 even with ready status, and never skips the status check', async () => {
  for (const locked of [false, true]) {
    const f = fixture({ 'git head:3': head('c'.repeat(40)), 'status:2': output({ ...STATUS, locked }) });
    const result = await f.check(APPLY);
    refused(result, 4, 'postflight', 'GIT_HEAD_MISMATCH', 'completed');
    assert.equal(result.result.expectedHead, HEAD);
    assert.equal(result.result.qualification, 'unconfirmed');
    assert.deepEqual(result.result.receipt, RECEIPT);
    assert.deepEqual(result.result.checkout, { ok: false, code: 'GIT_HEAD_MISMATCH' });
    assert.deepEqual(result.result.status, { ready: true, locked });
    assert.equal(result.result.statusCode, locked ? 'LOCK_BUSY' : undefined);
    assert.deepEqual(f.calls, postflight);
  }
});

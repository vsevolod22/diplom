// Offline: the fixture owns the stand, OS lease, SQLite, Docker and HTTP doubles.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { inspect } from 'node:util';
import { createAdapter, createDeployAdapter, deployAdapterDiagnostic } from './deploy-adapter.mjs';
import { runDeployment } from './deploy-core.mjs';
import { PUBLIC_DRAIN_PROBE } from './refresh-public-cve.mjs';
import { runChild } from './setup-local-cve.mjs';
import { adapterFixture } from './test_deploy_supervisor_batch27_fixture.mjs';

const APP = { mode: 'app', services: ['api', 'web'] };
const APPLY = { ...APP, apply: true };
const RAW_MARKER = 'SYNTHETIC_UNTRUSTED_OUTPUT';
const HEADROOM = 32 * 1024 ** 3;
const worker = (f) => f.containers().find((c) => f.role(c) === 'worker');
const exec = (args) => args[0] === 'container' && args[1] === 'exec';
const attemptsRoot = (f) => join(f.stand, 'deploy-adapter-v1');
const attemptDirs = (f) => (fs.existsSync(attemptsRoot(f)) ? fs.readdirSync(attemptsRoot(f)) : []);

function bumpWorkerEpoch(f) {
  const state = worker(f).State;
  state.StartedAt = new Date(Date.parse(state.StartedAt) + 1000).toISOString();
}

function assertOpaque(value) {
  assert.ok(
    !inspect(value, { depth: null, showHidden: true }).includes(RAW_MARKER),
    'untrusted output was exposed',
  );
}

function assertNoAttempt(f) {
  assert.equal(f.locked(), false);
  assert.equal(fs.existsSync(attemptsRoot(f)), false);
  assert.deepEqual(f.events, [], 'no build, tag, or service lifecycle effect');
  const readOnly = {
    context: ['inspect'],
    info: null,
    container: ['ls', 'inspect', 'exec'],
    image: ['ls', 'inspect'],
    network: ['ls', 'inspect'],
    volume: ['ls', 'inspect'],
  };
  assert.ok(
    f.calls.every(
      ([command, subcommand]) =>
        Object.hasOwn(readOnly, command) &&
        (readOnly[command] === null || readOnly[command].includes(subcommand)),
    ),
    'only read-only engine commands are allowed',
  );
}

function workerDouble(f, reply = (text) => text) {
  const probes = [];
  const run = async (args, options) => {
    const text = await f.adapterOptions.run(args, options);

    if (!exec(args) || args[2] !== worker(f).Id || !args.includes('--input-type=module')) {
      return text;
    }

    // The delegate checks the exact existing readiness program, not a substring.
    probes.push({ invocation: args.slice(0, -1), locked: f.locked(), attempts: attemptDirs(f) });

    return reply(text, options);
  };

  return { probes, options: { ...f.adapterOptions, run } };
}

function assertOnePrelockProbe(f, probes) {
  assert.deepEqual(probes, [
    {
      invocation: ['container', 'exec', worker(f).Id, 'node', '--import', 'tsx', '--input-type=module', '-e'],
      locked: false,
      attempts: [],
    },
  ]);
}

function failExec() {
  throw Object.assign(new Error(RAW_MARKER), { stderr: RAW_MARKER, stdout: RAW_MARKER });
}

function assertFailure(result, expected) {
  assertOpaque(result);
  assert.deepEqual(Object.fromEntries(Object.keys(expected).map((key) => [key, result[key]])), expected);
}

test('pre-lock app worker admission: exact pinned readiness, finite refusals, no effect on web', async (t) => {
  const f = await adapterFixture(t, { pinnedCve: true, historyVersion: 5 });
  let verifierAttempts = 0;
  const noVerifier = async () => {
    verifierAttempts++;
    assert.fail('host verifier is not a pre-lock probe');
  };
  t.after(() => assert.equal(verifierAttempts, 0));
  const ready = workerDouble(f);
  const adapter = await createAdapter({ ...ready.options, runCveVerifier: noVerifier });
  const web = await runDeployment(adapter, { mode: 'web' });
  assertFailure(web, { ok: true, phase: 'plan' });
  assert.deepEqual(ready.probes, []);
  const app = await runDeployment(adapter, APP);
  assertFailure(app, { ok: true, phase: 'plan', state: 'unchanged' });
  assertOnePrelockProbe(f, ready.probes);
  assertNoAttempt(f);

  const modify = (change) => (text) => JSON.stringify(change(JSON.parse(text)));
  const cases = [
    ['worker not ready', 'PRELOCK_WORKER_NOT_READY', () => '{"ready":false,"reason":"CHAIN_NOT_READY"}'],
    ['malformed JSON', 'PRELOCK_WORKER_RECEIPT_INVALID', () => RAW_MARKER],
    ['oversized receipt', 'PRELOCK_WORKER_RECEIPT_INVALID', (text) => text.padEnd(513, ' ')],
    ['exec failed', 'PRELOCK_WORKER_EXEC_FAILED', failExec],
    [
      'exec timeout',
      'PRELOCK_WORKER_EXEC_FAILED',
      (_text, { timeout }) => {
        assert.ok(timeout > 0 && timeout <= 60_000);
        throw Object.assign(new Error(RAW_MARKER), { code: 'ETIMEDOUT', killed: true });
      },
    ],
    [
      'manifest drift',
      'PRELOCK_WORKER_BINDING_CHANGED',
      modify((r) => ({ ...r, manifest: `sha256:${'1'.repeat(64)}` })),
    ],
    ['bundle drift', 'PRELOCK_WORKER_BINDING_CHANGED', modify((r) => ({ ...r, bundle: '2'.repeat(64) }))],
    ['missing db digest', 'PRELOCK_WORKER_BINDING_CHANGED', modify(({ db, ...r }) => r)],
    ['uppercase db digest', 'PRELOCK_WORKER_BINDING_CHANGED', modify((r) => ({ ...r, db: 'A'.repeat(64) }))],
    ['extra receipt field', 'PRELOCK_WORKER_BINDING_CHANGED', modify((r) => ({ ...r, extra: RAW_MARKER }))],
  ];
  for (const [label, code, reply] of cases) {
    await t.test(label, async () => {
      const { probes, options } = workerDouble(f, reply);
      const raw = createDeployAdapter({ ...options, runCveVerifier: noVerifier });
      await assert.rejects(raw.prepare(APP), (error) => {
        assertOpaque(error);
        assert.equal(deployAdapterDiagnostic(error).code, code);

        return true;
      });
      assertOnePrelockProbe(f, probes);
      assertNoAttempt(f);
    });
  }

  await t.test('apply maps refusal before the shared lock, attempt or build', async () => {
    const { probes, options } = workerDouble(f, () => '{"ready":false,"reason":"CHAIN_NOT_READY"}');
    const result = await runDeployment(
      await createAdapter({ ...options, runCveVerifier: noVerifier }),
      APPLY,
    );
    assertFailure(result, {
      ok: false,
      code: 'DEPLOY_WORKER_NOT_READY',
      phase: 'acquireLock',
      lock: 'not-acquired',
      fenceAttempted: false,
      switchAttempted: false,
    });
    assertOnePrelockProbe(f, probes);
    assertNoAttempt(f);
  });

  await t.test('valid receipt from a worker which changes epoch does not authorize apply', async () => {
    const { probes, options } = workerDouble(f, (text) => {
      bumpWorkerEpoch(f);

      return text;
    });
    const raw = createDeployAdapter({ ...options, runCveVerifier: noVerifier });
    await assert.rejects(raw.prepare(APP), (error) => {
      assert.equal(deployAdapterDiagnostic(error).code, 'RUNTIME_CHANGED_DURING_BUILD');

      return true;
    });
    assertOnePrelockProbe(f, probes);
    probes.length = 0;
    const result = await runDeployment(
      await createAdapter({ ...options, runCveVerifier: noVerifier }),
      APPLY,
    );
    assertFailure(result, { ok: false, code: 'DEPLOY_IDENTITY', phase: 'acquireLock', lock: 'not-acquired' });
    assertOnePrelockProbe(f, probes);
    assertNoAttempt(f);
  });
  await t.test('leased preflight cannot quietly replace the pre-lock worker observation', async () => {
    const { probes, options } = workerDouble(f);
    const cli = await createAdapter({ ...options, runCveVerifier: noVerifier });
    const result = await runDeployment(
      {
        ...cli,
        async acquireLock(ctx) {
          const lock = await cli.acquireLock(ctx);
          bumpWorkerEpoch(f);

          return lock;
        },
      },
      APPLY,
    );
    assertFailure(result, {
      ok: false,
      code: 'DEPLOY_IDENTITY',
      phase: 'preflight',
      lock: 'released',
      fenceAttempted: false,
    });
    assertOnePrelockProbe(f, probes);
    assert.deepEqual(f.events, []);
    assert.equal(f.locked(), false);
  });
  f.verifyStores();
});

async function launch(t, { scenario, pinnedCve = true, failedStart } = {}) {
  let drained = false;
  const diskReads = [];
  const f = await adapterFixture(t, {
    pinnedCve,
    historyVersion: 5,
    failedStart,
    availableBytes() {
      diskReads.push(drained);

      return drained && scenario === 'low disk' ? 1 * 1024 ** 3 : HEADROOM;
    },
  });
  const { probes, options } = workerDouble(f);
  const verifierCalls = [];
  let recoveryCallRange;
  const cli = await createAdapter({
    ...options,
    runCveVerifier: async (executable, args, childOptions) => {
      verifierCalls.push({
        executable,
        args,
        cwd: childOptions.cwd,
        drained,
        insideRecovery: recoveryCallRange?.length === 1,
        locked: f.locked(),
        effects: [...f.events],
      });

      if (scenario === 'invalid receipt') {
        return RAW_MARKER;
      }

      if (scenario === 'verification failed with epoch drift') {
        bumpWorkerEpoch(f);

        return failExec();
      }

      if (scenario === 'verification failed with CVE binding drift') {
        const descriptor = join(args[args.indexOf('--release-dir') + 1], 'descriptor.json');
        fs.chmodSync(descriptor, 0o644);
        fs.appendFileSync(descriptor, '\n');
        fs.chmodSync(descriptor, 0o444);

        return failExec();
      }

      if (failedStart) {
        return options.runCveVerifier(executable, args, childOptions);
      }

      return runChild(executable, args, childOptions);
    },
  });
  const result = await runDeployment(
    {
      ...cli,
      async waitForIdle(ctx) {
        const idle = await cli.waitForIdle(ctx);
        drained = idle.idle;

        return idle;
      },
      async prepareRecovery(ctx) {
        recoveryCallRange = [f.calls.length];
        try {
          return await cli.prepareRecovery(ctx);
        } finally {
          recoveryCallRange.push(f.calls.length);
        }
      },
      fenceAdmissions: scenario
        ? () => assert.fail('a pre-fence refusal must not dispatch fencing')
        : cli.fenceAdmissions,
    },
    APPLY,
  );
  assert.ok(
    drained && f.calls.some((args) => exec(args) && args.at(-1) === PUBLIC_DRAIN_PROBE),
    `real offline drain must pass before recovery (phase=${result.phase}, code=${result.code ?? 'none'})`,
  );
  assert.ok(recoveryCallRange?.length === 2, 'the real prepareRecovery ran');
  assert.ok(!f.calls.slice(...recoveryCallRange).some(exec), 'prepareRecovery must not exec in a container');
  const [nonce, ...more] = attemptDirs(f);
  assert.match(nonce ?? '', /^[a-f0-9]{32}$/);
  assert.deepEqual(more, []);
  const dir = join(attemptsRoot(f), nonce);

  return {
    f,
    result,
    diskReads,
    verifierCalls,
    probes,
    file: (name) => fs.existsSync(join(dir, name)),
    read: (name) => JSON.parse(fs.readFileSync(join(dir, name), 'utf8')),
  };
}

function assertHostVerifier(f, calls) {
  assert.equal(calls.length, 1);
  const [{ executable, args, cwd, drained, insideRecovery, locked, effects }] = calls;
  assert.equal(executable, process.execPath);
  assert.equal(cwd, f.root);
  assert.ok(
    drained && insideRecovery && locked,
    'host verifier must run under the lease, after drain and inside prepareRecovery',
  );
  assert.ok(
    effects.some((event) => event.startsWith('build:')) &&
      !effects.some((event) => event.startsWith('stop:')),
  );
  const profile = JSON.parse(fs.readFileSync(join(f.stand, 'profile.json'), 'utf8')).cve;
  const flag = (name) => args[args.indexOf(name) + 1];
  assert.ok(args.includes(join(f.root, 'scripts', 'verify-local-cve.mjs')));
  assert.equal(flag('--release-dir'), join(f.stand, profile.release));
  assert.equal(flag('--public-key'), join(f.stand, 'trust', `${profile.publicKeySha256}.pub.pem`));
  assert.equal(flag('--public-key-sha256'), profile.publicKeySha256);
  assert.equal(flag('--manifest'), profile.manifestDigest);
  assert.equal(flag('--bundle'), profile.artifactSha256);
  assert.equal(flag('--db'), f.pinnedDescriptor().dbSha256);
}

function assertUnfenced({ f, probes, file }) {
  assertOnePrelockProbe(f, probes);
  assert.ok(!f.events.some((event) => /^(stop|start|up|snapshot):/.test(event)));
  assert.ok(
    f
      .containers()
      .filter((c) => APP.services.includes(f.role(c)) || f.role(c) === 'worker')
      .every((c) => c.State.Running),
  );
  assert.ok(!file('fenced.json') && !file('published.json'));
  f.verifyStores();
}

for (const [scenario, code, pinnedCve] of [
  ['invalid receipt', 'DEPLOY_CVE_PREFLIGHT', true],
  ['low disk', 'DEPLOY_DISK_HEADROOM', false],
]) {
  test(`pre-fence ${scenario}: OLD stays serving and owned lock is safely released`, async (t) => {
    const attempt = await launch(t, { scenario, pinnedCve });
    const { f, result, diskReads, verifierCalls, file, read } = attempt;
    assertFailure(result, {
      ok: false,
      phase: 'prepareRecovery',
      code,
      state: 'old-serving',
      lock: 'released',
      fenceAttempted: false,
      switchAttempted: false,
      needsRecovery: false,
    });
    assertUnfenced(attempt);
    assert.equal(f.locked(), false);
    assert.ok(file('operation.lock'), 'the owned lock was archived through the existing release path');
    assert.equal(read('complete.json').outcome, 'pre-mutation-aborted');

    if (pinnedCve) {
      assertHostVerifier(f, verifierCalls);
    } else {
      assert.deepEqual(verifierCalls, [], 'no verifier invocation without CVE binding');
      assert.ok(diskReads.includes(false) && diskReads.includes(true), 'disk was rechecked after drain');
    }
  });
}

test('pre-fence verifier failure does not bypass the existing release guard', async (t) => {
  const attempt = await launch(t, { scenario: 'verification failed with epoch drift' });
  const { f, result, verifierCalls, file, read } = attempt;
  assertFailure(result, {
    ok: false,
    phase: 'releaseLock',
    code: 'DEPLOY_UNLOCK',
    causePhase: 'prepareRecovery',
    causeCode: 'DEPLOY_CVE_PREFLIGHT',
    lock: 'retained',
    fenceAttempted: false,
    switchAttempted: false,
    needsRecovery: true,
  });
  assertHostVerifier(f, verifierCalls);
  assertUnfenced(attempt);
  assert.equal(f.locked(), true);
  assert.ok(!file('operation.lock') && !file('complete.json'));
  assert.equal(read('failure-releaselock.json').code, 'RUNTIME_CHANGED_DURING_BUILD');
});

test('a failed verifier with changed CVE files refuses before fencing and keeps evidence', async (t) => {
  const attempt = await launch(t, { scenario: 'verification failed with CVE binding drift' });
  const { f, result, verifierCalls, file, read } = attempt;
  assertFailure(result, {
    ok: false,
    code: 'DEPLOY_UNLOCK',
    causeCode: 'DEPLOY_CVE_PREFLIGHT',
    lock: 'retained',
    fenceAttempted: false,
    switchAttempted: false,
  });
  assertHostVerifier(f, verifierCalls);
  assertUnfenced(attempt);
  assert.equal(f.locked(), true);
  assert.ok(!file('complete.json'));
  assert.equal(read('failure-preparerecovery.json').code, 'PREFENCE_CVE_BINDING_CHANGED');
  assert.equal(read('failure-releaselock.json').code, 'PREFENCE_CVE_BINDING_CHANGED');
});

test('valid pinned host receipt proceeds through fencing; an actual fake switch failure still holds', async (t) => {
  const { f, result, diskReads, verifierCalls, probes, file } = await launch(t, { failedStart: 'api' });
  assertFailure(result, {
    ok: false,
    phase: 'switchServices',
    code: 'DEPLOY_SWITCH',
    state: 'recovery-required',
    lock: 'retained',
    fenceAttempted: true,
    switchAttempted: true,
    publishAttempted: false,
    needsRecovery: true,
  });
  assertHostVerifier(f, verifierCalls);
  assert.ok(diskReads.includes(true));
  assertOnePrelockProbe(
    f,
    probes.filter((p) => !p.locked),
  );
  assert.deepEqual(
    probes.map((p) => p.locked),
    [false, true],
    'one admission probe and one existing worker restart probe',
  );
  assert.ok(f.events.includes('failed-start:api'));
  assert.equal(f.locked(), true);
  assert.ok(
    file('recovery.json') && file('fenced.json') && file('qualification.json') && !file('complete.json'),
  );
  f.verifyStores();
});

test('valid pinned app is published and releases the shared lock after health', async (t) => {
  const { f, result, verifierCalls, probes, file, read } = await launch(t);
  assertFailure(result, { ok: true, phase: 'complete', state: 'new-healthy', lock: 'released' });
  assertHostVerifier(f, verifierCalls);
  assertOnePrelockProbe(
    f,
    probes.filter((p) => !p.locked),
  );
  assert.deepEqual(
    probes.map((p) => p.locked),
    [false, true],
  );
  assert.equal(f.locked(), false);
  assert.ok(file('operation.lock'));
  assert.equal(read('complete.json').outcome, 'published');
  const api = f.events.lastIndexOf('up:api'),
    web = f.events.lastIndexOf('up:web');
  assert.ok(api >= 0 && web > api, 'web is restored after the API');
  f.verifyStores();
});

// Offline only: disposable config plus recorded PUBLIC timestamps/IDs.
// Original stop stdout/immediate inspect were NOT retained; synthetic replacements
// below exercise possible paths, not evidence of the original incident's cause.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import {
  createPublicStopTrace,
  createPublicStopJournal,
  executePublicLlmStop,
  dispatchPublicLlmStopDocker,
  inspectPublicLlmStop,
  publicStopDiagnostic,
  validatePublicLlmContainer,
  validateLegacyGatewayStop,
} from './public-llm-stand.mjs';
import {
  LEGACY_GATEWAY_STOP_IDS,
  validatePublicStopDiagnostic,
  ordinaryDeployment,
} from './public-llm-deployment-catalog.mjs';
import { expectedConfig, runIsolatedDocker, PROJECT } from './public-image-stand.mjs';
import { fixture } from './public-refresh-cve-fixtures.mjs';

const submittedMs = 1793631404168;
const finished = '2026-11-02T14:57:14.251304922Z';
const canary = 'SYNTHETIC_PRIVATE_PAYLOAD_NOT_FOR_DIAGNOSTICS';
const role = (c) => c.Config.Labels['com.docker.compose.service'];
async function dockerFailure(root, kind) {
  return runIsolatedDocker(
    [],
    { root, env: { PATH: '/usr/bin:/bin' }, timeout: 15000 },
    (_bin, _args, _opts, cb) => {
      cb(
        Object.assign(
          new Error(canary),
          kind === 'timeout' ? { killed: true, signal: 'SIGKILL' } : { code: 73 },
        ),
        canary,
        canary,
      );
    },
  );
}

function harness(t, change = () => {}) {
  const f = fixture(t),
    model = expectedConfig(f.root);
  const image = f.images.egress;
  image.Id = LEGACY_GATEWAY_STOP_IDS.egress[1];
  const before = f.makeContainer('egress', model.services.egress, 5);
  before.Id = LEGACY_GATEWAY_STOP_IDS.egress[0];
  before.Path = before.Config.Cmd[0];
  before.Args = before.Config.Cmd.slice(1);
  Object.assign(before.State, {
    StartedAt: '2026-11-02T13:37:59.202516305Z',
    FinishedAt: '0001-01-01T00:00:00Z',
    OOMKilled: false,
    Error: '',
    Dead: false,
    Paused: false,
    Restarting: false,
  });
  const after = structuredClone(before);
  Object.assign(after.State, {
    Running: false,
    Status: 'exited',
    Pid: 0,
    ExitCode: 137,
    FinishedAt: finished,
  });
  const events = [
    { id: before.Id, action: 'kill', signal: '15', exit: null, time: 1793631404 },
    { id: before.Id, action: 'kill', signal: '9', exit: null, time: 1793631434 },
    { id: before.Id, action: 'die', signal: null, exit: '137', time: 1793631434 },
  ];
  const writers = ['web', 'api', 'worker'].map((name) => ({
    Config: { Labels: { 'com.docker.compose.service': name } },
    RestartCount: 0,
    State: { Running: false, Status: 'exited', Pid: 0, ExitCode: 0, Error: '', OOMKilled: false },
  }));
  const peers = new Map([...writers, before].map((c) => [role(c), c]));
  const rows = [],
    calls = [],
    records = new Map(),
    proofs = new Map();
  const h = {
    f,
    before,
    after,
    events,
    writers,
    rows,
    calls,
    records,
    proofs,
    peers,
    stopOutput: before.Id + '\n',
    inspectText: null,
    eventText: null,
    fault: null,
    tick: 0,
    validate: (c) =>
      validatePublicLlmContainer(c, 'egress', model.services.egress, image, model, { images: f.images }),
  };
  h.trace = createPublicStopTrace('egress', (row) => rows.push(row), {
    now: () => h.tick,
    wall: () => submittedMs,
  });
  const fail = (step) => {
    if (h.fault === step) {
      throw new Error(canary);
    }
  };
  h.d = (args, extra, trace, prefix) =>
    dispatchPublicLlmStopDocker({
      args,
      extra,
      trace,
      prefix,
      fence: () => fail(prefix + '_FENCE'),
      endpoint: 'unix:///fixture/docker.sock',
      end: 1200000,
      now: () => h.tick,
      options: {},
      run: async (args, options) => {
        calls.push({ args, timeout: options.timeout });

        if (h.fault === prefix + '_TIMEOUT_IN_ENGINE') {
          return dockerFailure(f.root, 'timeout');
        }

        if (h.fault === prefix + '_EXIT') {
          return dockerFailure(f.root, 'exit');
        }

        if (args[0] === 'events') {
          return h.eventText ?? events.map((e) => JSON.stringify(e)).join('\n');
        }

        if (args[1] === 'stop') {
          return h.stopOutput;
        }

        assert.equal(args[1], 'inspect');

        return h.inspectText ?? JSON.stringify([after]);
      },
    });
  h.run = () =>
    executePublicLlmStop({
      name: 'egress',
      stoppedStand: false,
      legacyGatewayStop: true,
      peers,
      peerModels: new Map([['egress', { model, images: f.images, selection: null }]]),
      healthy: new Set(['egress']),
      verifyPeers: () => fail('VERIFY_PEERS'),
      users: () => fail('VERIFY_CONSUMERS'),
      census: () => fail('CENSUS'),
      record: (name, value) => {
        fail(name.endsWith('submission.json') ? 'SUBMISSION_RECORD' : 'PROOF_RECORD');
        records.set(name, value);
      },
      addRecordFence: (name) => fail(name.endsWith('submission.json') ? 'SUBMISSION_FENCE' : 'PROOF_FENCE'),
      d: h.d,
      inspect: (id, _name, _model, _images, _selection, trace) =>
        inspectPublicLlmStop({ id, d: h.d, trace, validate: h.validate }),
      acknowledgedGatewayStops: proofs,
      trace: h.trace,
      wall: () => submittedMs,
    });
  change(h);

  return h;
}

test('tracing does not add an await between source fence and engine dispatch', async () => {
  const order = [],
    trace = createPublicStopTrace('egress', () => {});
  const result = dispatchPublicLlmStopDocker({
    args: [],
    trace,
    prefix: 'STOP',
    fence: () => {
      order.push('fence');
      Promise.resolve().then(() => order.push('microtask'));
    },
    endpoint: 'fixture',
    end: 1200000,
    now: () => 0,
    options: {},
    run: () => {
      order.push('dispatch');

      return Promise.resolve('ok');
    },
  });
  assert.deepEqual(order, ['fence', 'dispatch']);
  await result;
});

test('recorded public event tuple + synthetic missing data traverses real admission and complete stop path', async (t) => {
  const h = harness(t);
  await h.run();
  assert.equal(h.proofs.size, 1);
  assert.equal(h.peers.get('egress').State.ExitCode, 137);
  assert.deepEqual(
    h.calls.map((c) => [c.args[0], c.args[1], c.timeout]),
    [
      ['container', 'stop', 45000],
      ['container', 'inspect', 30000],
      ['events', '--since', 15000],
    ],
  );
  const args = h.calls[2].args;
  assert.equal(args[2], new Date(submittedMs).toISOString());
  assert.equal(args[4], new Date(Date.parse(finished) + 1000).toISOString());
  assert.equal(h.rows.at(-1).step, 'PEER_COMMIT');
  assert.equal(h.rows.at(-1).state, 'PASS');
  h.rows.forEach(validatePublicStopDiagnostic);
});

const failures = {
  VERIFY_PEERS: (h) => {
    h.fault = 'VERIFY_PEERS';
  },
  VERIFY_CONSUMERS: (h) => {
    h.fault = 'VERIFY_CONSUMERS';
  },
  WRITERS_CLEAN: (h) => {
    h.writers[0].State.Running = true;
  },
  CENSUS: (h) => {
    h.fault = 'CENSUS';
  },
  SUBMISSION_RECORD: (h) => {
    h.fault = 'SUBMISSION_RECORD';
  },
  SUBMISSION_FENCE: (h) => {
    h.fault = 'SUBMISSION_FENCE';
  },
  STOP_FENCE: (h) => {
    h.fault = 'STOP_FENCE';
  },
  STOP_TIMEOUT: (h) => {
    h.tick = 1200000;
  },
  STOP_ENGINE: (h) => {
    h.fault = 'STOP_EXIT';
  },
  INSPECT_FENCE: (h) => {
    h.fault = 'INSPECT_FENCE';
  },
  INSPECT_ENGINE: (h) => {
    h.fault = 'INSPECT_TIMEOUT_IN_ENGINE';
  },
  INSPECT_PARSE: (h) => {
    h.inspectText = canary;
  },
  INSPECT_CARDINALITY: (h) => {
    h.inspectText = '[]';
  },
  INSPECT_VALIDATOR: (h) => {
    h.after.HostConfig.Privileged = true;
  },
  INSPECT_COMMAND: (h) => {
    h.after.Path = 'unexpected';
  },
  CONTROL_EQUAL: (h) => {
    h.after.Config.Labels['com.docker.compose.config-hash'] = 'changed';
  },
  EVENTS_FENCE: (h) => {
    h.fault = 'EVENTS_FENCE';
  },
  EVENTS_ENGINE: (h) => {
    h.fault = 'EVENTS_TIMEOUT_IN_ENGINE';
  },
  EVENTS_PARSE: (h) => {
    h.eventText = canary;
  },
  PROOF_VALIDATE: (h) => {
    h.stopOutput = canary;
  },
  PROOF_RECORD: (h) => {
    h.fault = 'PROOF_RECORD';
  },
  PROOF_FENCE: (h) => {
    h.fault = 'PROOF_FENCE';
  },
};
for (const [step, change] of Object.entries(failures)) {
  test(`full path: ${step} retains exact finite boundary; never retries`, async (t) => {
    const h = harness(t, change);
    let failure;
    await assert.rejects(h.run(), (e) => {
      failure = e;

      return true;
    });
    assert.equal(publicStopDiagnostic(failure)?.step, step);
    assert.ok(h.calls.filter((c) => c.args[1] === 'stop').length <= 1);
    assert.equal(h.peers.get('egress'), h.before);
    assert.equal(
      h.rows.some((r) => r.step === 'PEER_COMMIT'),
      false,
    );
    assert.equal(JSON.stringify(h.rows).includes(canary), false);
    h.rows.forEach(validatePublicStopDiagnostic);
  });
}

test('later proof PASS cannot distinguish original events timeout from immediate inspect failure', async (t) => {
  for (const fault of ['EVENTS_TIMEOUT_IN_ENGINE', 'INSPECT_TIMEOUT_IN_ENGINE']) {
    const h = harness(t, (h) => {
      h.fault = fault;
    });
    assert.doesNotThrow(() =>
      validateLegacyGatewayStop({
        before: h.before,
        after: h.after,
        events: h.events,
        submittedMs,
        stopOutput: h.stopOutput,
        writers: h.writers,
      }),
    );
    await assert.rejects(h.run(), (e) => publicStopDiagnostic(e)?.cause === 'TIMEOUT');
    assert.ok(h.records.has('legacy-stop-egress-submission.json'));
    assert.equal(h.records.has('legacy-stop-egress-verified.json'), false);
  }
});

test('legacy no-trace path loses deepest boundary; traced path retains it without foreign payload', async (t) => {
  const h = harness(t, (h) => {
    h.fault = 'EVENTS_TIMEOUT_IN_ENGINE';
  });
  h.trace = undefined;
  await assert.rejects(h.run(), (e) => publicStopDiagnostic(e) === null);
  const traced = harness(t, (h) => {
    h.fault = 'EVENTS_TIMEOUT_IN_ENGINE';
  });
  await assert.rejects(traced.run(), (e) => {
    assert.deepEqual(publicStopDiagnostic(e), { role: 'egress', step: 'EVENTS_ENGINE', cause: 'TIMEOUT' });

    return true;
  });
});

test('append-only journal: exclusive files, modes, byte fences; no existing-role reuse', async (t) => {
  const f = fixture(t),
    audit = join(f.root, 'synthetic-audit');
  fs.mkdirSync(audit, { mode: 0o700 });
  let lockChecks = 0;
  const journal = createPublicStopJournal(audit, 'egress', () => {
    lockChecks++;
  });
  const trace = createPublicStopTrace('egress', (row) => journal.append(row));
  await trace.step('PEER_COMMIT', () => {});
  journal.verify();
  const directory = join(audit, 'stop-diagnostics', 'egress'),
    file = join(directory, '0001.json');
  assert.equal(fs.statSync(directory).mode & 0o777, 0o700);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(fs.readdirSync(directory).length, 2);
  assert.ok(lockChecks > 0);
  assert.throws(() => createPublicStopJournal(audit, 'egress', () => {}));
  fs.appendFileSync(file, ' ');
  assert.throws(journal.verify);
});

test('journal failure after successful side effect is HOLD, never re-execution', async () => {
  let calls = 0,
    writes = 0;
  const trace = createPublicStopTrace('egress', () => {
    if (++writes === 2) {
      throw Object.assign(new Error(canary), { code: 'ENOSPC' });
    }
  });
  await assert.rejects(
    trace.step('STOP_ENGINE', () => {
      calls++;
    }),
    (e) => publicStopDiagnostic(e)?.cause === 'JOURNAL',
  );
  assert.equal(calls, 1);
});

test('current catalog accepts complete bounded trace, fences its bytes and refuses incomplete/failed traces', async (t) => {
  const h = harness(t);
  await h.run();
  const name = 'deploy-' + 'f'.repeat(32),
    audit = join(h.f.root, name);
  fs.mkdirSync(audit, { mode: 0o700 });
  for (const part of ['fenced', 'before-api', 'after-api']) {
    fs.mkdirSync(join(audit, part), { mode: 0o700 });
  }
  const put = (file, value) => fs.writeFileSync(join(audit, file), JSON.stringify(value), { mode: 0o600 });
  put('complete.json', { version: 1, project: PROJECT, preserved: true });
  put('build-checkpoint.json', {
    version: 1,
    phase: 'validated-before-build',
    sourceBasis: 'validated-before-build',
    retirementPolicy: null,
    baseline: {},
    imageMetadata: {},
    jwtIdentity: {},
    peers: [],
    pins: {},
    publicProfile: {},
    source: {},
  });
  const journal = createPublicStopJournal(audit, 'egress', () => {});
  h.rows.forEach((row) => journal.append(row));
  const captured = ordinaryDeployment(audit, name);
  captured.verify();
  const file = join(audit, 'stop-diagnostics/egress/0002.json'),
    saved = fs.readFileSync(file);
  const row = JSON.parse(saved);
  row.state = 'FAIL';
  fs.writeFileSync(file, JSON.stringify(row));
  assert.throws(captured.verify);
  assert.throws(() => ordinaryDeployment(audit, name));
  row.state = 'PASS';
  row.step = 'PEER_COMMIT';
  fs.writeFileSync(file, JSON.stringify(row));
  assert.throws(() => ordinaryDeployment(audit, name));
  fs.writeFileSync(file, saved);
  ordinaryDeployment(audit, name).verify();
  fs.writeFileSync(join(audit, 'stop-diagnostics/egress/0257.json'), '{}', { mode: 0o600 });
  assert.throws(() => ordinaryDeployment(audit, name));
});

test('diagnostic schema rejects raw payload, arbitrary enums and unbounded counts', async () => {
  const rows = [],
    trace = createPublicStopTrace('egress', (row) => rows.push(row));
  await trace.step('PEER_COMMIT', () => {});
  for (const patch of [
    { detail: { stdout: canary } },
    { step: canary },
    { detail: { cause: canary } },
    { sequence: 257 },
    { detail: { stdoutBytes: Infinity } },
  ]) {
    assert.throws(() => validatePublicStopDiagnostic({ ...rows[0], ...patch }));
  }
});

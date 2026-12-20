// New keeper-budget regressions only. Never registers/reruns the frozen43 tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import {
  reservationPublicLlmHelperArguments,
  validateReservationPublicLlmHelper,
} from './public-llm-stand.mjs';
import { DB } from './deploy-compensate-af1327-fixture.mjs';
import { exactRestoreFile } from './deploy-exact-restore-b97d0c7-cli.mjs';
import {
  virtualKeeper,
  virtualEngineClock,
  compensationKeeperFixture,
  expiredExportContinuationFixture,
  treeHashes,
  sha,
  read,
  PRODUCTION_KEEPER,
  MIB,
  ROOT,
  PARENT_ACTUAL_STORE_BYTES,
  resizeFixtureStores,
  startVerifierCpuProfile,
  executePhysicalProgram,
} from './deploy-compensate-af1327-keeper-fixture.mjs';
import { acquireLock, PROJECT } from './public-image-stand.mjs';
import { readEngineJournal } from './deploy-authority.mjs';
import {
  runAf1327ReadBatch,
  exportContinuationDiagnostic,
  readAf1327PhysicalStores,
  captureAf1327PhysicalBaseline,
  AF1327_PHYSICAL_PROOF_PROGRAM,
  EXPORT_CONTINUATION_AF1327_CHILD as NEXT,
} from './deploy-compensate-af1327-export-continuation.mjs';
import { AF1327_DIAGNOSTIC_ENDPOINT } from './deploy-af1327-diagnose.mjs';
import { captureBuildHistory, evidenceIndex } from './deploy-adapter.mjs';
import { AF1327_READY_PROGRAM } from './deploy-af1327-observe-ready.mjs';

const CHILD = 'compensate-published-old-af1327';
const fixedStarts = (s, offset) =>
  s.calls
    .slice(offset)
    .filter(
      (args) =>
        args[0] === 'container' &&
        args[1] === 'start' &&
        [s.current.api.Id, s.current.web.Id].includes(args[2]),
    );

test('unit actual production keeper fires exit73 at300s without renewal, retries or wall-clock waiting', () => {
  let now = 0;
  const exits = [];
  const keeper = virtualKeeper({ now: () => now, onExit: (code) => exits.push(code) });
  assert.equal(PRODUCTION_KEEPER.timer, 'setTimeout(()=>process.exit(73),300000);');
  assert.equal(keeper.deadline, 300000);
  assert.equal(keeper.scheduledCount, 1);
  now = 299999;
  keeper.advance();
  assert.deepEqual(exits, []);
  now = 300000;
  keeper.advance();
  assert.deepEqual(exits, [73]);
  now = 600000;
  keeper.advance();
  assert.deepEqual(exits, [73]);
  assert.equal(keeper.scheduledCount, 1);
});

test('unit only SIGTERM before expiry exits0; an expired keeper cannot be revived by later stop', () => {
  let now = 0;
  const clean = [];
  const keeper = virtualKeeper({ now: () => now, onExit: (code) => clean.push(code) });
  now = 299999;
  keeper.signal();
  now = 300001;
  keeper.advance();
  assert.deepEqual(clean, [0]);
  const late = [];
  const expired = virtualKeeper({ now: () => now, onExit: (code) => late.push(code) });
  now += 300000;
  expired.advance();
  expired.signal();
  assert.deepEqual(late, [73]);
});

test('unit RPC model charges200ms per sequential call and one200ms wave for bounded parallel calls, not zero latency', async () => {
  const sequential = virtualEngineClock({ realHostCost: false, ledgerPayloadBytes: 0 });
  sequential.enable();
  for (let n = 0; n < 8; n++) {
    await sequential.beforeRPC(['container', 'inspect', String(n)]);
  }
  assert.equal(sequential.elapsedMs, 1600);
  assert.equal(sequential.waves.length, 8);
  const parallel = virtualEngineClock({ realHostCost: false, ledgerPayloadBytes: 0 });
  parallel.enable();
  await Promise.all(
    Array.from({ length: 8 }, (_, n) => parallel.beforeRPC(['container', 'inspect', String(n)])),
  );
  assert.equal(parallel.elapsedMs, 200);
  assert.equal(parallel.waves.length, 1);
  assert.equal(parallel.waves[0].rpcs.length, 8);
});

test(
  'RED old actual compensation export expires its unchanged300s keeper before OLD API/web with real64MiB SQLite payload and200ms RPCs',
  { timeout: 420000 },
  async (t) => {
    const realStart = performance.now();
    const s = await compensationKeeperFixture(t, { ledgerPayloadBytes: 64 * MIB });
    const sizes = s.manifestSizes();
    assert.ok(sizes.ledger >= 64 * MIB, 'real on-disk SQLite, not a synthetic manifest-only byte count');
    const offset = s.calls.length,
      original = fs.readFileSync(join(s.original, 'engine.jsonl')),
      forward = fs.readFileSync(join(s.forward, 'engine.jsonl'));
    s.beginLatency();
    const plan = await s.compensation.prepareAf1327Compensation(s.options({ now: () => s.kernel.elapsedMs }));
    s.f.acquireSupervisor();
    const executor = await s.compensation.prepareAf1327Compensation(
      s.options({
        apply: true,
        review: plan.summary.review,
        ackDegradedOld: true,
        now: () => s.kernel.elapsedMs,
      }),
    );
    let failure;
    try {
      await executor.execute();
    } catch (error) {
      failure = error;
    }
    assert.ok(failure, 'RED production algorithm must not complete despite expired helper');
    const expired = s.kernel.exits.filter((row) => row.code === 73);
    assert.equal(expired.length, 1, 'exactly one real keeper callback; no restart or timer reset');
    assert.equal(expired[0].ageMs, 300000);
    const row = s.kernel.helpers.get(expired[0].id);
    assert.equal(row.keeper.scheduledCount, 1);
    assert.equal(row.container.State.ExitCode, 73);
    assert.equal(row.container.State.Running, false);
    const child = join(s.original, CHILD),
      partial = join(child, 'snapshots/fenced/core/.ledger.sqlite.exporting');
    assert.ok(fs.existsSync(partial), 'immutable partial evidence survives expiry');
    const partialBytes = fs.statSync(partial).size;
    assert.ok(partialBytes > 0 && partialBytes < sizes.ledger);
    assert.equal(partialBytes % MIB, 0, 'unchanged1MiB chunk protocol');
    assert.equal(
      fs.existsSync(join(child, 'snapshots/fenced/core/ledger.sqlite')),
      false,
      'no partial publication',
    );
    assert.equal(fixedStarts(s, offset).length, 0);
    assert.equal(fs.existsSync(join(s.original, 'complete.json')), false);
    assert.throws(() => acquireLock(s.root), /locked\/HOLD/);
    assert.deepEqual(fs.readFileSync(join(s.original, 'engine.jsonl')), original);
    assert.deepEqual(fs.readFileSync(join(s.forward, 'engine.jsonl')), forward);
    s.f.verifyStores();
    s.inspectPreserved();
    const report = {
      kind: 'old-export-RED',
      sizes,
      rpcMs: 200,
      keeperMs: 300000,
      partialBytes,
      virtualElapsedMs: s.kernel.elapsedMs,
      helper: expired[0],
      rpcCount: s.kernel.waves.reduce((n, wave) => n + wave.rpcs.length, 0),
      waves: s.kernel.waves.length,
      hostElapsedMs: performance.now() - realStart,
      failureMessage: failure.message,
      apiWebStarts: 0,
    };
    t.diagnostic(JSON.stringify(report));
  },
);

const batchEnv = {
  PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin',
  COMPOSE_DISABLE_ENV_FILE: '1',
  DOCKER_HOST: AF1327_DIAGNOSTIC_ENDPOINT,
};
const jobs = () => [
  {
    key: 'context',
    args: ['context', 'inspect', 'desktop-linux', '--format', '{{json .Endpoints.docker.Host}}'],
  },
  { key: 'info', args: ['info', '--format', '{"id":{{json .ID}}}'] },
  {
    key: 'labelCensus',
    args: [
      'container',
      'ls',
      '--all',
      '--filter',
      'label=com.docker.compose.project=' + PROJECT,
      '--format',
      '{{.ID}}',
      '--no-trunc',
    ],
  },
  {
    key: 'nameCensus',
    args: ['container', 'ls', '--all', '--filter', 'name=' + PROJECT, '--format', '{{.ID}}', '--no-trunc'],
  },
  {
    key: 'networkCensus',
    args: [
      'network',
      'ls',
      '--filter',
      'label=com.docker.compose.project=' + PROJECT,
      '--format',
      '{{.Name}}',
    ],
  },
  {
    key: 'peers',
    args: ['container', 'inspect', ...Array.from({ length: 8 }, (_, i) => String(i + 1).repeat(64))],
  },
  { key: 'expiredHelper', args: ['container', 'inspect', 'a'.repeat(64)] },
  { key: 'activeHelper', args: ['container', 'inspect', 'b'.repeat(64)] },
];
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });

  return { promise, resolve };
};

test('unit production read batch has bounded8 concurrency, drains two waves and exactly one truthful journal envelope', async () => {
  let active = 0,
    max = 0,
    guards = 0,
    clock = 0;
  const journal = [],
    metrics = [];
  const result = await runAf1327ReadBatch(jobs(), {
    options: { env: batchEnv },
    guard: () => {
      guards++;
    },
    now: () => clock,
    journal: { submit: (code) => journal.push(code), settle: () => journal.push('settled') },
    run: async (_args, options) => {
      assert.equal(options.timeout, 5000);
      active++;
      max = Math.max(max, active);
      await Promise.resolve();
      active--;

      return 'observation';
    },
    nextWave: () => {
      assert.equal(active, 0);
      clock += 200;

      return jobs();
    },
    onBatch: (value) => metrics.push(value),
    validate: (first, second) => {
      clock += 200;
      assert.equal(active, 0);
      assert.equal(Object.keys(first).length, 8);
      assert.equal(Object.keys(second).length, 8);

      return 'all-validated';
    },
  });
  assert.equal(result, 'all-validated');
  assert.equal(max, 8);
  assert.equal(active, 0);
  assert.equal(guards, 35);
  assert.deepEqual(journal, ['EXPORT_CONTINUATION_READONLY_BATCH', 'settled']);
  assert.deepEqual(metrics, [{ jobs: 16, maxInFlight: 8, elapsedMs: 400, ok: true }]);
});

test('unit production batch failure waits for EVERY started job and post-guard; never settles failed reads or starts next wave', async () => {
  const gate = deferred(),
    journal = [],
    metrics = [];
  let started = 0,
    finished = 0,
    guards = 0,
    escaped = false;
  const batch = runAf1327ReadBatch(jobs(), {
    options: { env: batchEnv },
    guard: () => {
      guards++;
    },
    journal: { submit: (code) => journal.push(code), settle: () => journal.push('settled') },
    onBatch: (value) => metrics.push(value),
    run: async () => {
      const n = started++;
      try {
        if (n === 0) {
          throw Error('SYNTHETIC_ONE_JOB_FAILURE');
        }

        await gate.promise;

        return 'ok';
      } finally {
        finished++;
      }
    },
    nextWave: () => assert.fail('failed first wave must not dispatch a dependent wave'),
    validate: () => assert.fail('no validation on partial outcomes'),
  });
  const checked = assert.rejects(batch, (error) => {
    escaped = true;
    assert.equal(finished, 8);
    assert.equal(exportContinuationDiagnostic(error).job, 'context');

    return error.message === 'SYNTHETIC_ONE_JOB_FAILURE';
  });
  for (let n = 0; n < 4; n++) {
    await Promise.resolve();
  }
  assert.equal(started, 8);
  assert.equal(finished, 1);
  assert.equal(escaped, false);
  gate.resolve();
  await checked;
  assert.equal(guards, 17);
  assert.deepEqual(journal, ['EXPORT_CONTINUATION_READONLY_BATCH']);
  assert.equal(metrics[0].ok, false);
  assert.equal(metrics[0].jobs, 8);
  assert.equal(metrics[0].maxInFlight, 8);
});

test('unit production batch post-dispatch guard drift drains all jobs and cannot escape as validated authority', async () => {
  let guards = 0,
    finished = 0;
  const journal = [];
  await assert.rejects(
    runAf1327ReadBatch(jobs(), {
      options: { env: batchEnv },
      guard: () => {
        if (++guards > 9) {
          throw Error('SYNTHETIC_SOURCE_STAMP_DRIFT');
        }
      },
      journal: { submit: (code) => journal.push(code), settle: () => journal.push('settled') },
      run: async () => {
        await Promise.resolve();
        finished++;

        return 'observation';
      },
      validate: () => assert.fail('drift must fence validation'),
    }),
    { message: 'SYNTHETIC_SOURCE_STAMP_DRIFT' },
  );
  assert.equal(finished, 8);
  assert.equal(guards, 17);
  assert.deepEqual(journal, ['EXPORT_CONTINUATION_READONLY_BATCH']);
});

test('unit production batch refuses unbounded, duplicate, mutation, exec, deadline and oversized-output jobs without weakening its allowlist', async (t) => {
  for (const [title, mutate, expected] of [
    [
      'over8',
      (value) => value.push({ key: 'consumer0', args: ['container', 'ls'] }),
      /EXPORT_CONTINUATION_BATCH_BOUND/,
    ],
    [
      'duplicate',
      (value) => {
        value[1] = value[0];
      },
      /EXPORT_CONTINUATION_BATCH_BOUND/,
    ],
    [
      'mutation',
      (value) => {
        value[0].args = ['container', 'start', 'a'.repeat(64)];
      },
      /EXPORT_CONTINUATION_BATCH_COMMAND/,
    ],
    [
      'exec',
      (value) => {
        value[0].args = ['container', 'exec', 'a'.repeat(64), 'node', '-e', '0'];
      },
      /EXPORT_CONTINUATION_BATCH_COMMAND/,
    ],
  ]) {
    await t.test(title, async () => {
      const value = jobs();
      mutate(value);
      let dispatched = 0;
      await assert.rejects(
        runAf1327ReadBatch(value, {
          options: { env: batchEnv },
          guard: () => {},
          run: () => {
            dispatched++;

            return 'bad';
          },
        }),
        expected,
      );
      assert.equal(dispatched, 0);
    });
  }
  await t.test('zero deadline', async () => {
    let calls = 0;
    await assert.rejects(
      runAf1327ReadBatch(jobs(), {
        options: { env: batchEnv },
        guard: () => {},
        remaining: () => 0,
        run: () => {
          calls++;
        },
      }),
      /EXPORT_CONTINUATION_BATCH_DEADLINE/,
    );
    assert.equal(calls, 0);
  });
  await t.test('bounded output', async () => {
    let finished = 0;
    await assert.rejects(
      runAf1327ReadBatch(jobs(), {
        options: { env: batchEnv },
        guard: () => {},
        run: async () => {
          finished++;

          return 'x'.repeat(4 * MIB + 1);
        },
      }),
      /EXPORT_CONTINUATION_BATCH_OUTPUT/,
    );
    assert.equal(finished, 8);
  });
});

function failedAttemptData(s) {
  const get = (name) => read(join(s.original, name));
  const originalStage = s.compensation.qualifyAf1327CompensationEvidence({
    intent: get('intent.json'),
    recovery: get('recovery.json'),
    built: get('built.json'),
    qualification: get('qualification.json'),
    baseline: get('snapshot-fenced.json'),
    custody: get('reference-custody.json'),
    adoption: get('forward-ready-worker-af1327/adoption.json'),
    originalJournal: fs.readFileSync(join(s.original, 'engine.jsonl'), 'utf8'),
    childJournal: fs.readFileSync(join(s.forward, 'engine.jsonl'), 'utf8'),
    childFailure: read(join(s.forward, 'failure.json')),
  });

  return {
    adoption: read(join(s.oldChild, 'adoption.json')),
    copyQualification: read(join(s.oldChild, 'copy-qualification.json')),
    submission: read(join(s.oldChild, 'helper-fenced-submission.json')),
    created: read(join(s.oldChild, 'helper-fenced-created.json')),
    startSubmission: read(join(s.oldChild, 'helper-fenced-start-submission.json')),
    failure: read(join(s.oldChild, 'failure.json')),
    journal: fs.readFileSync(join(s.oldChild, 'engine.jsonl'), 'utf8'),
    originalStage,
    baseline: get('snapshot-fenced.json'),
    custody: get('reference-custody.json'),
    root: s.root,
    home: s.home,
  };
}

function held(s) {
  assert.throws(() => acquireLock(s.root), /locked\/HOLD/);
}

// The one full large-store continuation positive. Read-only refusals reuse this
// genuine incident; source/journal negatives mutate memory, never original rows.
async function largeContinuationCase(t, ledgerPayloadBytes) {
  const hostStart = performance.now(),
    s = await expiredExportContinuationFixture(t, { ledgerPayloadBytes, chunkBaseline: true }),
    sizes = s.manifestSizes(),
    nextDir = join(s.original, NEXT);
  assert.ok(sizes.ledger >= ledgerPayloadBytes);
  s.preserve();
  held(s);
  const oldHelper = s.f.containers().find((c) => c.Id === s.oldHelper.Id),
    qualify = s.continuation.qualifyAf1327ExpiredExportAttempt;
  const base = failedAttemptData(s);
  assert.equal(qualify(base).pending.code, 'COMPENSATION_EXPORT');
  for (const [name, change, expected] of [
    [
      'source identity',
      (data) => {
        data.adoption.seals['executor/deploy-compensate-af1327.mjs'].sha256 = '0'.repeat(64);
        const { review, newSupervisorSession, ...authority } = data.adoption;
        data.adoption.review = sha(JSON.stringify(authority));
      },
      /EXPORT_CONTINUATION_FAILED_SOURCE/,
    ],
    [
      'pending mutation',
      (data) => {
        const rows = data.journal.trimEnd().split('\n').map(JSON.parse);
        rows.at(-1).code = 'COMPENSATION_HELPER_START';
        data.journal = rows.map(JSON.stringify).join('\n') + '\n';
      },
      /EXPORT_CONTINUATION_EXACT_PHASE/,
    ],
    [
      'invented settlement',
      (data) => {
        data.journal += JSON.stringify({ seq: 9999, state: 'settled', exit: 0 }) + '\n';
      },
      /EXPORT_CONTINUATION_PENDING_SEQUENCE/,
    ],
  ]) {
    await t.test('fence ' + name, () => {
      const data = structuredClone(base);
      change(data);
      assert.throws(() => qualify(data), expected);
      s.preserve();
    });
  }
  const rejectCheck = async (expected) => {
    const offset = s.calls.length;
    await assert.rejects(s.continuation.prepareAf1327ExportContinuation(s.continuationOptions()), expected);
    assert.equal(fixedStarts(s, offset).length, 0);
    assert.equal(fs.existsSync(nextDir), false);
    held(s);
  };
  await t.test('fence exact failed prefix', async () => {
    const path = join(s.oldChild, 'unexpected.json');
    fs.writeFileSync(path, '{}', { mode: 0o600 });
    try {
      await rejectCheck(/EXPORT_CONTINUATION_EXACT_PREFIX/);
    } finally {
      fs.rmSync(path);
    }
    s.preserve();
  });
  await t.test('fence expired helper must be exact exited73 epoch', async () => {
    const state = structuredClone(oldHelper.State);
    oldHelper.State.ExitCode = 0;
    try {
      await rejectCheck(/EXPORT_CONTINUATION_EXPIRED_HELPER_EPOCH/);
    } finally {
      oldHelper.State = structuredClone(state);
    }
    oldHelper.State.StartedAt = '2026-11-02T00:00:00.000Z';
    try {
      await rejectCheck(/EXPORT_CONTINUATION_EXPIRED_HELPER_EPOCH/);
    } finally {
      oldHelper.State = structuredClone(state);
    }
  });
  await t.test('fence worker epoch and full namespace topology', async () => {
    const worker = s.f.containers().find((c) => s.f.role(c) === 'worker'),
      state = structuredClone(worker.State);
    worker.State.StartedAt = '2026-11-02T00:00:00.000Z';
    try {
      await rejectCheck(/COMPENSATION_WORKER_EPOCH/);
    } finally {
      worker.State = state;
    }
    const network = s.f.networks[0],
      internal = network.Internal;
    network.Internal = !internal;
    try {
      await rejectCheck(/COMPENSATION_NETWORK_POLICY/);
    } finally {
      network.Internal = internal;
    }
  });
  const check = await s.continuation.prepareAf1327ExportContinuation(s.continuationOptions());
  assert.equal(check.summary.eligible, true);
  assert.equal(check.authority.helperBudgetMs, 280000);
  assert.equal(check.authority.keeperMs, 300000);
  assert.equal(check.authority.batchConcurrency, 8);
  const chunks = [],
    phases = [],
    offset = s.calls.length,
    waveOffset = s.kernel.waves.length,
    greenStarted = s.kernel.elapsedMs;
  s.hooks.afterTransport = (args, result) => {
    if (args[0] === 'container' && args[1] === 'exec' && args.at(-1).startsWith('{')) {
      const request = JSON.parse(args.at(-1));

      if (request.request?.action === 'chunk') {
        assert.ok(request.request.bytes > 0 && request.request.bytes <= MIB);
        chunks.push({ index: s.calls.length - 1, id: args[2], ...request });
      }
    }

    return result;
  };
  let fresh = false,
    retired = false,
    guardInode;
  s.f.acquireSupervisor();
  const apply = await s.continuation.prepareAf1327ExportContinuation(
    s.continuationOptions({
      apply: true,
      review: check.summary.review,
      ackExpiredExport: true,
      checkpoint: (phase) => {
        phases.push(phase);
        s.preserve();

        if (phase === 'fresh-equality') {
          fresh = true;
          assert.equal(read(join(nextDir, 'fresh-original-equality.json')).equalOriginal, true);
          assert.ok(s.f.containers().some((c) => c.Id === s.oldHelper.Id));
        }

        if (phase === 'expired-helper-retire-submitted') {
          assert.equal(fresh, true);
          assert.equal(fixedStarts(s, offset).length, 0);
          assert.equal(read(join(nextDir, 'retire-expired-helper-submission.json')).force, false);
        }

        if (phase === 'expired-helper-retired') {
          retired = true;
          assert.equal(fresh, true);
          assert.equal(
            s.f.containers().some((c) => c.Id === s.oldHelper.Id),
            false,
          );
        }

        if (phase === 'api-start-submitted') {
          assert.equal(retired, true);
        }

        if (phase === 'after-api-equality') {
          assert.deepEqual(
            fixedStarts(s, offset).map((args) => args[2]),
            [s.current.api.Id],
          );
        }

        if (phase === 'terminal-guard-created') {
          guardInode = fs.lstatSync(join(s.f.stand, '.recover-build-and-redeploy.lock')).ino;
        }

        if (
          [
            'terminal-guard-created',
            'completion-written',
            'operation-archived',
            'before-guard-archive',
          ].includes(phase)
        ) {
          held(s);
        }
      },
    }),
  );
  let result;
  try {
    result = await apply.execute();
  } catch (error) {
    const helpers = ['fenced', 'before-api', 'after-api'].map((phase) => {
      const path = join(nextDir, 'helper-' + phase + '-complete.json');

      return fs.existsSync(path) ? { phase, ...read(path) } : { phase, completed: false };
    });
    t.diagnostic(
      JSON.stringify({
        kind: 'continuation-HOLD',
        sizes,
        ledgerPayloadBytes,
        helpers,
        diagnostic: s.continuation.exportContinuationDiagnostic(error),
        chunks: chunks.length,
        virtualElapsedMs: s.kernel.elapsedMs - greenStarted,
        hostElapsedMs: performance.now() - hostStart,
      }),
    );
    throw error;
  }
  t.diagnostic(
    JSON.stringify({
      kind: 'coordinator-returned',
      outcome: result.outcome,
      sizes,
      helpers: ['fenced', 'before-api', 'after-api'].map((phase) => ({
        phase,
        ...read(join(nextDir, 'helper-' + phase + '-complete.json')),
      })),
      virtualElapsedMs: s.kernel.elapsedMs - greenStarted,
      hostElapsedMs: performance.now() - hostStart,
    }),
  );
  assert.equal(result.outcome, 'old-restored-terminalized');
  assert.equal(result.hold, false);
  assert.equal(result.siteServing, true);
  assert.equal(result.cveReady, false);
  assert.equal(result.globalReadOnly, false);
  assert.equal(result.publication, false);
  assert.deepEqual(
    fixedStarts(s, offset).map((args) => args[2]),
    [s.current.api.Id, s.current.web.Id],
  );
  assert.equal(
    s.calls
      .slice(offset)
      .filter((args) => args[0] === 'container' && args[1] === 'rm' && args[2] === s.oldHelper.Id).length,
    1,
  );
  assert.equal(
    s.calls
      .slice(offset)
      .some(
        (args) =>
          args[0] === 'container' && ['start', 'stop'].includes(args[1]) && args.at(-1) === s.oldHelper.Id,
      ),
    false,
  );
  assert.equal(s.kernel.exits.filter((row) => row.code === 73).length, 1, 'no new helper expires');
  const helperTimings = [];
  for (const phase of ['fenced', 'before-api', 'after-api']) {
    const started = read(join(nextDir, 'helper-' + phase + '-started.json')),
      ready = read(join(nextDir, 'helper-' + phase + '-ready.json')),
      complete = read(join(nextDir, 'helper-' + phase + '-complete.json'));
    assert.equal(started.keeperMs, 300000);
    assert.equal(ready.ready, true);
    assert.equal(ready.startedAt, started.startedAt);
    assert.equal(complete.exit, 0);
    assert.equal(complete.removed, true);
    assert.equal(complete.maxInFlight, 8);
    assert.ok(complete.elapsedMs < 280000);
    const model = s.kernel.helpers.get(complete.id);
    assert.equal(model.keeper.scheduledCount, 1);
    assert.equal(model.keeper.exitCode, 0);
    assert.equal(model.keeper.deadline, model.started + 300000);
    helperTimings.push({ phase, ...complete });
  }
  for (let n = 0; n < chunks.length; n++) {
    const chunk = chunks[n],
      before = s.calls.slice(n ? chunks[n - 1].index + 1 : offset, chunk.index),
      after = s.calls.slice(chunk.index + 1, n + 1 < chunks.length ? chunks[n + 1].index : s.calls.length);
    for (const calls of [before, after]) {
      assert.ok(
        calls.some((args) => args[0] === 'container' && args[1] === 'inspect' && args.length === 10),
        'full8-peer inspection before AND after each chunk',
      );
      assert.ok(
        calls.some(
          (args) =>
            args[0] === 'container' && args[1] === 'inspect' && args.length === 3 && args[2] === chunk.id,
        ),
        'same active helper before AND after each chunk',
      );
      assert.ok(
        calls.some((args) => args[0] === 'volume' && args[1] === 'inspect' && args.length === 7),
        'all5 volumes inspected',
      );
    }
  }
  assert.equal(
    chunks.filter((chunk) => chunk.group === 'core' && chunk.request.role === 'ledger').length,
    3 * Math.ceil(sizes.ledger / MIB),
    'every real ledger chunk exported in each of the three phases',
  );
  for (const wave of s.kernel.waves.slice(waveOffset)) {
    assert.ok(wave.rpcs.length <= 8);
    assert.ok(Math.abs(wave.finish - wave.start - 200) < 0.001);
  }
  s.preserve();
  s.inspectPreserved();
  s.f.verifyStores();
  const oldPartial = join(s.oldChild, 'snapshots/fenced/core/.ledger.sqlite.exporting'),
    freshLedger = join(nextDir, 'snapshots/fenced/core/ledger.sqlite');
  assert.notEqual(
    fs.lstatSync(oldPartial).ino,
    fs.lstatSync(freshLedger).ino,
    'fresh proof never reuses the consumed partial inode',
  );
  assert.equal(fs.statSync(freshLedger).size, sizes.ledger);
  assert.equal(fs.existsSync(join(nextDir, 'snapshots/fenced/core/.ledger.sqlite.exporting')), false);
  const complete = read(join(s.original, 'complete.json'));
  assert.equal(complete.outcome, 'old-restored');
  assert.deepEqual(complete.evidence, evidenceIndex(s.original));
  const history = captureBuildHistory(s.root, null, []);
  history.verify();
  assert.equal(history.completions.length, 2);
  assert.equal(
    fs.lstatSync(
      join(s.f.stand, 'exact-recovery-compensations', 'adapter-export-1116-' + s.audit, 'operation.lock'),
    ).ino,
    guardInode,
  );
  assert.equal(s.f.locked(), false);
  assert.equal(phases.at(-1), 'guard-archived');
  const stillExpired = s.runtime.execute(AF1327_READY_PROGRAM);
  assert.equal(stillExpired.status, 1);
  assert.match(stillExpired.stderr, /Vulnerability DB bundle preflight failed/);
  t.diagnostic(
    JSON.stringify({
      kind: 'continuation-GREEN',
      sizes,
      ledgerPayloadBytes,
      rpcMs: 200,
      keeperMs: 300000,
      budgetMs: 280000,
      helperTimings,
      chunks: chunks.length,
      virtualElapsedMs: s.kernel.elapsedMs - greenStarted,
      hostElapsedMs: performance.now() - hostStart,
      oldSetupFault: s.injection,
      oldPartialsImmutable: true,
    }),
  );
}

test(
  'GREEN actual67MB continuation with200ms RPCs and actual host CPU preserves chunk fences, fresh equality, exact73 retirement, API/web and guard-last completion',
  { timeout: 850000 },
  (t) => largeContinuationCase(t, 64 * MIB),
);
test(
  'GREEN literal67MiB payload continuation retains the SAME280s budget,300s keeper,200ms RPCs and full host-cost/identity guards',
  { timeout: 850000 },
  (t) => largeContinuationCase(t, 67 * MIB),
);

test(
  'fence actual source and old partial drift before dispatch, then ambiguous exact73 retirement stays pending/HOLD without API/web or retry',
  { timeout: 450000 },
  async (t) => {
    // Small real stores for selected failure fences, not feasibility evidence. An
    // explicitly uncooperative setup export lets the REAL unchanged keeper expire;
    // all continuation RPCs remain200ms and all production guards remain enabled.
    const s = await expiredExportContinuationFixture(t, {
        ledgerPayloadBytes: 2 * MIB,
        expireExportAtAge: 0,
        chunkBaseline: true,
      }),
      nextDir = join(s.original, NEXT),
      offset = s.calls.length;
    for (const [name, path, change, expected] of [
      [
        'current executor source',
        join(s.root, 'scripts/deploy-compensate-af1327-export-continuation.mjs'),
        (bytes) => Buffer.concat([bytes, Buffer.from('\n// synthetic executor drift\n')]),
        /EXACT_FILE_CHANGED/,
      ],
      [
        'consumed partial',
        join(s.oldChild, 'snapshots/fenced/core/.ledger.sqlite.exporting'),
        (bytes) => {
          const next = Buffer.from(bytes);
          next[0] ^= 1;

          return next;
        },
        /COMPENSATION_ORIGINAL_EVIDENCE_DRIFT/,
      ],
    ]) {
      await t.test(name, async () => {
        const check = await s.continuation.prepareAf1327ExportContinuation(s.continuationOptions());
        s.f.acquireSupervisor();
        const apply = await s.continuation.prepareAf1327ExportContinuation(
          s.continuationOptions({ apply: true, review: check.summary.review, ackExpiredExport: true }),
        );
        const bytes = fs.readFileSync(path),
          calls = s.calls.length;
        fs.writeFileSync(path, change(bytes));
        try {
          await assert.rejects(apply.execute(), expected);
          assert.equal(s.calls.length, calls);
          assert.equal(fs.existsSync(nextDir), false);
          held(s);
        } finally {
          fs.writeFileSync(path, bytes);
          s.f.releaseSupervisor();
        }
        s.preserve();
      });
    }
    const check = await s.continuation.prepareAf1327ExportContinuation(s.continuationOptions());
    let removes = 0;
    s.hooks.afterTransport = (args, result) => {
      if (args[0] === 'container' && args[1] === 'rm' && args[2] === s.oldHelper.Id) {
        removes++;
        assert.equal(read(join(nextDir, 'fresh-original-equality.json')).equalOriginal, true);
        throw Error('SYNTHETIC_LOST_ACK_AFTER_ACTUAL_RETIREMENT');
      }

      return result;
    };
    s.f.acquireSupervisor();
    const apply = await s.continuation.prepareAf1327ExportContinuation(
      s.continuationOptions({ apply: true, review: check.summary.review, ackExpiredExport: true }),
    );
    await assert.rejects(apply.execute(), { message: 'SYNTHETIC_LOST_ACK_AFTER_ACTUAL_RETIREMENT' });
    assert.equal(removes, 1);
    assert.equal(
      s.f.containers().some((c) => c.Id === s.oldHelper.Id),
      false,
      'engine really removed the exact exited73 helper',
    );
    assert.equal(fixedStarts(s, offset).length, 0);
    assert.equal(fs.existsSync(join(s.original, 'complete.json')), false);
    assert.equal(fs.existsSync(join(nextDir, 'retire-expired-helper-complete.json')), false);
    const lines = fs
      .readFileSync(join(nextDir, 'engine.jsonl'), 'utf8')
      .trimEnd()
      .split('\n')
      .map(JSON.parse);
    assert.equal(lines.at(-1).state, 'submitted');
    assert.equal(lines.at(-1).code, 'EXPORT_CONTINUATION_RETIRE_EXPIRED_HELPER');
    assert.throws(() => readEngineJournal(join(nextDir, 'engine.jsonl')));
    const failure = read(join(nextDir, 'failure.json'));
    assert.equal(failure.hold, true);
    assert.equal(failure.retry, false);
    assert.equal(failure.code, 'EXPORT_CONTINUATION_RETIRE_EXPIRED_HELPER');
    const count = s.calls.length;
    await assert.rejects(apply.execute(), /COMPENSATION_APPLY_REQUIRED/);
    s.f.releaseSupervisor();
    await assert.rejects(
      s.continuation.prepareAf1327ExportContinuation(s.continuationOptions()),
      /COMPENSATION_ALREADY_ATTEMPTED_OR_FOREIGN_GUARD/,
    );
    assert.equal(s.calls.length, count);
    held(s);
    s.preserve();
    s.inspectPreserved();
    s.f.verifyStores();
    t.diagnostic(
      JSON.stringify({
        kind: 'ambiguous-retirement-HOLD',
        oldSetupFault: s.injection,
        oldPartialImmutable: true,
        retireDispatches: removes,
        apiWebStarts: 0,
      }),
    );
  },
);

test('unit actual-size page allocation preserves final schema/user_version/application_id and exact valid cold SQLite lengths', (t) => {
  const directory = fs.mkdtempSync(join(tmpdir(), 'af1327-size-allocator-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const paths = {},
    targets = { auth: 32768, ledger: 49152, history: 618496, quota: 81920 };
  for (const kind of Object.keys(targets)) {
    const path = join(directory, kind + '.sqlite');
    paths[kind] = path;
    const db = new DB(path);
    try {
      db.exec(
        "CREATE TABLE retained(value BLOB);INSERT INTO retained VALUES(X'0001ff');PRAGMA user_version=37;PRAGMA application_id=12345;",
      );

      if (kind === 'history') {
        db.exec(
          "CREATE TABLE history_head(content TEXT NOT NULL CHECK(length(CAST(content AS BLOB))<=524288)) STRICT;INSERT INTO history_head VALUES('retained head');CREATE TABLE llm_summary(content TEXT NOT NULL CHECK(length(CAST(content AS BLOB))<=69632)) STRICT;INSERT INTO llm_summary VALUES('retained summary1'),('retained summary2');",
        );
      }
    } finally {
      db.close();
    }
  }
  const result = resizeFixtureStores(DB, paths, targets);
  assert.equal(result.length, 4);
  for (const kind of Object.keys(paths)) {
    assert.equal(fs.statSync(paths[kind]).size, targets[kind]);
    const db = new DB(paths[kind], { readonly: true });
    try {
      assert.deepEqual(db.prepare('SELECT hex(value) value FROM retained').get(), { value: '0001FF' });
      assert.equal(
        db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table'").get().n,
        kind === 'history' ? 3 : 1,
      );

      if (kind === 'history') {
        assert.deepEqual(db.prepare('SELECT content FROM llm_summary ORDER BY rowid').all(), [
          { content: 'retained summary1' },
          { content: 'retained summary2' },
        ]);
      }

      assert.equal(db.pragma('user_version', { simple: true }), 37);
      assert.equal(db.pragma('application_id', { simple: true }), 12345);
      assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
    } finally {
      db.close();
    }
  }
});

test('unit mid-batch actual file mutations and late post-guard drift drain every job before any settlement or lifecycle', async (t) => {
  for (const variant of ['same-inode-bytes-restored-mtime', 'replacement-inode', 'last-job-postguard']) {
    await t.test(variant, async (st) => {
      const directory = fs.mkdtempSync(join(tmpdir(), 'af1327-parallel-fence-'));
      st.after(() => fs.rmSync(directory, { recursive: true, force: true }));
      const path = join(directory, 'source.mjs');
      fs.writeFileSync(path, '// original source\n', { mode: 0o600 });
      const original = fs.statSync(path),
        proof = exactRestoreFile(path, { source: true }),
        gate = deferred(),
        lateGate = deferred(),
        events = [];
      let started = 0,
        finished = 0,
        guardChecks = 0,
        escaped = false;
      const mutate = () => {
        if (variant === 'replacement-inode') {
          const replacement = join(directory, 'replacement.mjs');
          fs.writeFileSync(replacement, '// original source\n', { mode: 0o600 });
          fs.renameSync(replacement, path);
        } else {
          fs.writeFileSync(path, '// modified source\n');
        }

        fs.utimesSync(path, original.atime, original.mtime);
      };
      const batch = runAf1327ReadBatch(jobs(), {
        options: { env: batchEnv },
        guard: () => {
          proof.verify();

          if (++guardChecks === 16 && variant === 'last-job-postguard') {
            lateGate.resolve();
          }
        },
        journal: { submit: (code) => events.push(code), settle: () => events.push('settled') },
        run: async () => {
          const n = started++;
          await gate.promise;

          if (variant === 'last-job-postguard' && n === 7) {
            await lateGate.promise;
            mutate();
          }

          finished++;

          return 'observation';
        },
        validate: () => assert.fail('mutation cannot become validated authority/lifecycle'),
      });
      const checked = assert.rejects(batch, (error) => {
        escaped = true;
        assert.equal(finished, 8);

        return error.message === 'EXACT_FILE_CHANGED';
      });
      for (let n = 0; n < 4; n++) {
        await Promise.resolve();
      }
      assert.equal(started, 8);
      assert.equal(escaped, false);

      if (variant !== 'last-job-postguard') {
        mutate();
      }

      gate.resolve();
      await checked;
      assert.equal(finished, 8);
      assert.deepEqual(events, ['EXPORT_CONTINUATION_READONLY_BATCH']);
    });
  }
});

test(
  'ACTUAL RED parent-reported96MB four-store sizes exceed current280s helper budget with200ms RPCs and measured verifier cost',
  { timeout: 850000 },
  async (t) => {
    const hostStart = performance.now();
    const s = await expiredExportContinuationFixture(t, {
        ledgerPayloadBytes: 95 * MIB,
        storeSizes: PARENT_ACTUAL_STORE_BYTES,
        chunkBaseline: true,
      }),
      sizes = s.manifestSizes(),
      nextDir = join(s.original, NEXT);
    assert.deepEqual(sizes, PARENT_ACTUAL_STORE_BYTES);
    assert.ok(s.kernel.storePadding.every((row) => row.finalSchemaUnchanged));
    const check = await s.continuation.prepareAf1327ExportContinuation(s.continuationOptions());
    s.f.acquireSupervisor();
    let profiler,
      profileData,
      startMono = null,
      captureStart = false,
      crossedBudget = false,
      waveStart = 0,
      journalStart = 0;
    const chunks = [],
      phases = [],
      callsStart = s.calls.length,
      virtualStart = s.kernel.elapsedMs;
    const now = () => {
      const value = s.kernel.elapsedMs;

      if (captureStart) {
        startMono = value;
        captureStart = false;
      }

      if (startMono !== null && value >= startMono + 280000) {
        crossedBudget = true;
      }

      return value;
    };
    s.hooks.afterTransport = (args, result) => {
      if (args[0] === 'container' && args[1] === 'exec' && args.at(-1).startsWith('{')) {
        const request = JSON.parse(args.at(-1));

        if (request.request?.action === 'chunk') {
          chunks.push({ id: args[2], ...request });
        }
      }

      return result;
    };
    const apply = await s.continuation.prepareAf1327ExportContinuation(
      s.continuationOptions({
        apply: true,
        review: check.summary.review,
        ackExpiredExport: true,
        now,
        checkpoint: async (phase) => {
          phases.push(phase);

          if (phase === 'helper-fenced-start-submitted') {
            profiler = await startVerifierCpuProfile();
            waveStart = s.kernel.waves.length;
            journalStart = fs
              .readFileSync(join(nextDir, 'engine.jsonl'), 'utf8')
              .trimEnd()
              .split('\n').length;
            captureStart = true;
          }
        },
      }),
    );
    let failure;
    try {
      await apply.execute();
    } catch (error) {
      failure = error;
    } finally {
      if (profiler) {
        profileData = await profiler.stop();
      }
    }
    assert.ok(failure, 'current implementation must not be treated as ACTUAL-size GREEN');
    assert.ok(profileData, 'critical helper window profiled');
    const profilePath = join(
      ROOT,
      'test-results/completion20261111-compensation-af1327-actual-size-tests',
      'actual-red-' + Math.round(performance.timeOrigin) + '-' + process.pid + '.cpuprofile',
    );
    const profileBytes = JSON.stringify(profileData.profile);
    fs.writeFileSync(profilePath, profileBytes, { flag: 'wx', mode: 0o600 });
    const diagnostic = s.continuation.exportContinuationDiagnostic(failure),
      record = read(join(nextDir, 'failure.json'));
    const rows = fs.readFileSync(join(nextDir, 'engine.jsonl'), 'utf8').trimEnd().split('\n').map(JSON.parse),
      critical = rows.slice(journalStart);
    const batches = critical.filter(
        (row) => row.state === 'submitted' && row.code === 'EXPORT_CONTINUATION_READONLY_BATCH',
      ),
      settled = new Set(critical.filter((row) => row.state === 'settled').map((row) => row.seq));
    const waves = s.kernel.waves.slice(waveStart),
      rpcKinds = {};
    for (const wave of waves) {
      for (const args of wave.rpcs) {
        const key = args.slice(0, 2).join('/');
        rpcKinds[key] = (rpcKinds[key] ?? 0) + 1;
      }
    }
    const partialPath = join(nextDir, 'snapshots/fenced/core/.ledger.sqlite.exporting'),
      partialBytes = fs.existsSync(partialPath) ? fs.statSync(partialPath).size : 0;
    const metrics = {
      kind: 'actual-size-capped-RED',
      manifestProvenance: 'Parent-reported counts, not read from live/private state',
      sizes,
      fixturePadding: s.kernel.storePadding,
      rpcMs: 200,
      keeperMs: 300000,
      budgetMs: 280000,
      startMono,
      criticalElapsedMs: startMono === null ? null : s.kernel.elapsedMs - startMono,
      crossedBudget,
      totalVirtualElapsedMs: s.kernel.elapsedMs - virtualStart,
      hostElapsedMs: performance.now() - hostStart,
      criticalRpcCount: waves.reduce((sum, wave) => sum + wave.rpcs.length, 0),
      criticalLatencyWaves: waves.length,
      criticalRpcKinds: rpcKinds,
      criticalBatchesSubmitted: batches.length,
      criticalBatchesSettled: batches.filter((row) => settled.has(row.seq)).length,
      productionBatchMetrics: record.batchMetrics,
      chunksRead: chunks.length,
      partialBytes,
      diagnostic,
      errorMessage: failure.message,
      cpu: profileData.summary,
      cpuProfile: { path: profilePath, bytes: Buffer.byteLength(profileBytes), sha256: sha(profileBytes) },
    };
    t.diagnostic(JSON.stringify(metrics));
    assert.equal(crossedBudget, true);
    assert.ok(
      startMono !== null && metrics.criticalElapsedMs >= 280000 && metrics.criticalElapsedMs < 300000,
    );
    assert.equal(record.helperBudgetMs, 280000);
    assert.equal(record.hold, true);
    assert.equal(record.retry, false);
    assert.ok(record.batchMetrics.maxInFlight <= 8);
    assert.match(failure.message, /EXPORT_CONTINUATION_HELPER_DEADLINE|Current backup export refused/);

    if (diagnostic.backup) {
      const backup = diagnostic.backup;
      assert.equal(backup.phase, 'fenced');
      assert.equal(backup.group, 'core');
      assert.equal(backup.role, 'ledger');
      assert.equal(backup.requestedBytes, MIB);
      assert.ok(
        (backup.cause === 'GUARD' && backup.stage.endsWith('guard')) ||
          (backup.stage === 'dispatch' &&
            backup.cause === 'UNKNOWN' &&
            diagnostic.firstFailure?.code === 'EXPORT_CONTINUATION_READ_JOB'),
        'only capped guard/read-batch boundary refusal is admitted',
      );
      assert.equal(backup.validatedBytes, backup.writtenBytes);
      assert.equal(backup.writtenBytes, partialBytes);
    }

    assert.ok(partialBytes > 0 && partialBytes < sizes.ledger);
    assert.equal(partialBytes % MIB, 0);
    assert.equal(fs.existsSync(join(nextDir, 'snapshots/fenced/core/ledger.sqlite')), false);
    assert.equal(fs.existsSync(join(nextDir, 'fresh-original-equality.json')), false);
    assert.equal(fs.existsSync(join(nextDir, 'retire-expired-helper-submission.json')), false);
    assert.ok(s.f.containers().some((c) => c.Id === s.oldHelper.Id));
    assert.equal(fixedStarts(s, callsStart).length, 0);
    assert.equal(fs.existsSync(join(s.original, 'complete.json')), false);
    const ready = read(join(nextDir, 'helper-fenced-ready.json')),
      model = s.kernel.helpers.get(ready.id);
    assert.equal(ready.keeperMs, 300000);
    assert.equal(model.keeper.scheduledCount, 1);
    assert.equal(model.keeper.deadline, model.started + 300000);
    assert.equal(model.keeper.exitCode, null, '280s source cap fires before unchanged300s keeper');
    assert.equal(
      s.kernel.exits.filter((row) => row.code === 73).length,
      1,
      'only consumed setup helper expired',
    );
    const callsAfterFailure = s.calls.length;
    await Promise.resolve();
    assert.equal(s.calls.length, callsAfterFailure, 'no post-failure dispatch or lifecycle');
    held(s);
    s.preserve();
    s.inspectPreserved();
    s.f.verifyStores();
  },
);

function measuredWholeSqlite(path) {
  const stamp = (value) =>
    ['dev', 'ino', 'uid', 'mode', 'nlink', 'size', 'mtimeNs', 'ctimeNs'].map((key) => String(value[key]));
  const before = fs.lstatSync(path, { bigint: true });
  assert.equal(before.isFile(), true);
  assert.equal(before.isSymbolicLink(), false);
  assert.equal(before.nlink, 1n);
  const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK),
    hash = createHash('sha256'),
    buffer = Buffer.alloc(65536),
    header = Buffer.alloc(100);
  let bytes = 0;
  try {
    assert.deepEqual(stamp(fs.fstatSync(fd, { bigint: true })), stamp(before));
    assert.equal(fs.readSync(fd, header, 0, 100, 0), 100);
    for (;;) {
      const n = fs.readSync(fd, buffer, 0, buffer.length, null);

      if (!n) {
        break;
      }

      bytes += n;
      hash.update(buffer.subarray(0, n));
    }
    assert.equal(bytes, Number(before.size));
    assert.deepEqual(stamp(fs.fstatSync(fd, { bigint: true })), stamp(before));
    assert.deepEqual(stamp(fs.lstatSync(path, { bigint: true })), stamp(before));
  } finally {
    fs.closeSync(fd);
  }

  return {
    bytes,
    sha256: hash.digest('hex'),
    headerSha256: sha(header),
    fileChangeCounter: header.readUInt32BE(24),
    versionValidFor: header.readUInt32BE(92),
    schemaCookie: header.readUInt32BE(40),
  };
}

function nativeSidecarShape(directory) {
  return Object.values(physicalPaths).flatMap((relative) =>
    ['-wal', '-shm', '-journal'].map((suffix) => {
      const path = relative + suffix,
        stat = fs.lstatSync(join(directory, path), { throwIfNoEntry: false });

      return {
        path,
        present: stat !== undefined,
        ...(stat
          ? {
              bytes: stat.size,
              type: stat.isSymbolicLink()
                ? 'symlink'
                : stat.isFile()
                  ? 'regular'
                  : stat.isDirectory()
                    ? 'directory'
                    : 'other',
            }
          : {}),
      };
    }),
  );
}

test(
  'NATIVE SHAPE real disposable native producer records all WAL SHM journal sizes and types without touching sidecars',
  { timeout: 120000 },
  async (t) => {
    const s = await compensationKeeperFixture(t, { ledgerPayloadBytes: 0 });
    s.beginLatency();
    s.f.acquireSupervisor();
    const image = s.f.images.get(s.current.api.Image),
      name = PROJECT + '-llm-' + sha('native-sidecar-shape-only').slice(0, 32) + '-fenced';
    const options = {
      root: s.root,
      env: { ...batchEnv, DOCKER_HOST: 'unix:///fixture/docker.sock', HOME: s.home },
      timeout: 30000,
    };
    const id = (await s.run(reservationPublicLlmHelperArguments(name, image.Id, 'backup'), options)).trim();
    const inspect = async (state) => {
      const rows = JSON.parse(await s.run(['container', 'inspect', id], options));
      assert.equal(rows.length, 1);
      validateReservationPublicLlmHelper(rows[0], name, image, 'backup', state);

      return rows[0];
    };
    await inspect('created');
    assert.equal((await s.run(['container', 'start', id], options)).trim(), id);
    await inspect('running');
    const model = s.kernel.helpers.get(id);
    assert.deepEqual(read(join(model.backupDirectory, 'ready.json')), { ready: true, llmPresent: true });
    const sidecars = nativeSidecarShape(model.backupDirectory);
    assert.equal(sidecars.length, 12);
    t.diagnostic(
      JSON.stringify({
        kind: 'native-sidecar-shape-only',
        fixture: 'disposable actual native SQLite producer; not live/private',
        sidecars,
      }),
    );
    for (const path of Object.values(physicalPaths)) {
      assert.equal(fs.lstatSync(join(model.backupDirectory, path)).isFile(), true);
    }
    assert.equal((await s.run(['container', 'stop', '--timeout', '10', id], options)).trim(), id);
    assert.equal((await inspect('exited')).State.ExitCode, 0);
    assert.equal((await s.run(['container', 'rm', id], options)).trim(), id);
    assert.equal(model.keeper.scheduledCount, 1);
    assert.equal(model.keeper.exitCode, 0);
    s.f.verifyStores();
    s.inspectPreserved();
    held(s);
  },
);

test(
  'NATIVE exact parent-size SQLite producer must match all four original sealed files byte-for-byte including header/counters; no masking or fallback',
  { timeout: 450000 },
  async (t) => {
    const hostStart = performance.now(),
      s = await compensationKeeperFixture(t, {
        ledgerPayloadBytes: 95 * MIB,
        storeSizes: PARENT_ACTUAL_STORE_BYTES,
      });
    assert.deepEqual(s.manifestSizes(), PARENT_ACTUAL_STORE_BYTES);
    s.beginLatency();
    s.f.acquireSupervisor();
    const image = s.f.images.get(s.current.api.Image),
      name = PROJECT + '-llm-' + sha('actual-size-native-byte-feasibility').slice(0, 32) + '-fenced';
    const options = {
      root: s.root,
      env: { ...batchEnv, DOCKER_HOST: 'unix:///fixture/docker.sock', HOME: s.home },
      timeout: 30000,
    };
    const id = (await s.run(reservationPublicLlmHelperArguments(name, image.Id, 'backup'), options)).trim();
    const inspect = async (state) => {
      const rows = JSON.parse(await s.run(['container', 'inspect', id], options));
      assert.equal(rows.length, 1);
      validateReservationPublicLlmHelper(rows[0], name, image, 'backup', state);

      return rows[0];
    };
    await inspect('created');
    const started = s.kernel.elapsedMs;
    assert.equal((await s.run(['container', 'start', id], options)).trim(), id);
    await inspect('running');
    const model = s.kernel.helpers.get(id);
    assert.ok(model.backupDirectory);
    assert.deepEqual(read(join(model.backupDirectory, 'ready.json')), { ready: true, llmPresent: true });
    const sidecars = nativeSidecarShape(model.backupDirectory);
    t.diagnostic(
      JSON.stringify({
        kind: 'native-sidecar-shape-only',
        fixture: 'disposable exact parent-size native SQLite producer; not live/private',
        sidecars,
      }),
    );
    const actualProgram = executePhysicalProgram(AF1327_PHYSICAL_PROOF_PROGRAM, model.backupDirectory);
    t.diagnostic(
      JSON.stringify({
        kind: 'native-producer-physical-program',
        status: actualProgram.status,
        trace: actualProgram.trace,
      }),
    );
    assert.equal(actualProgram.status, 0);
    const paths = {
        auth: 'core/auth.sqlite',
        ledger: 'core/ledger.sqlite',
        history: 'llm/auth.sqlite',
        quota: 'llm/ledger.sqlite',
      },
      comparisons = [];
    for (const [kind, path] of Object.entries(paths)) {
      const original = measuredWholeSqlite(join(s.original, 'snapshots/fenced', path)),
        fresh = measuredWholeSqlite(join(model.backupDirectory, path));
      comparisons.push({
        kind,
        original,
        fresh,
        equal: original.bytes === fresh.bytes && original.sha256 === fresh.sha256,
      });
    }
    t.diagnostic(
      JSON.stringify({
        kind: 'native-byte-feasibility',
        parentReportedSizes: PARENT_ACTUAL_STORE_BYTES,
        comparisons,
        hostElapsedMs: performance.now() - hostStart,
        virtualHelperElapsedMs: s.kernel.elapsedMs - started,
        rpcMs: 200,
        keeperMs: 300000,
        normalization: false,
        fallback: false,
      }),
    );
    assert.deepEqual(
      comparisons.filter((row) => !row.equal).map((row) => row.kind),
      [],
      'any exact-byte mismatch blocks the physical-proof approach; do NOT normalize counters/header or use logical fallback',
    );
    assert.equal((await s.run(['container', 'stop', '--timeout', '10', id], options)).trim(), id);
    const exited = await inspect('exited');
    assert.equal(exited.State.ExitCode, 0);
    assert.equal((await s.run(['container', 'rm', id], options)).trim(), id);
    assert.equal(model.keeper.scheduledCount, 1);
    assert.equal(model.keeper.exitCode, 0);
    s.f.verifyStores();
    s.inspectPreserved();
    held(s);
  },
);

const physicalPaths = {
  auth: 'core/auth.sqlite',
  ledger: 'core/ledger.sqlite',
  history: 'llm/auth.sqlite',
  quota: 'llm/ledger.sqlite',
};
function physicalUnitTree(t, exact = false) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'af1327-physical-unit-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(join(root, 'core'), { mode: 0o700 });
  fs.mkdirSync(join(root, 'llm'), { mode: 0o700 });
  const paths = {};
  for (const [kind, name] of Object.entries(physicalPaths)) {
    const path = join(root, name);
    paths[kind] = path;
    const db = new DB(path);
    try {
      db.exec("CREATE TABLE retained(value BLOB);INSERT INTO retained VALUES(X'0001ff');");

      if (exact && kind === 'ledger') {
        const insert = db.prepare('INSERT INTO retained VALUES(zeroblob(?))');
        db.transaction(() => {
          for (let n = 0; n < 95; n++) {
            insert.run(MIB);
          }
        }).immediate();
      }
    } finally {
      db.close();
    }
    fs.chmodSync(path, 0o600);
  }

  if (exact) {
    resizeFixtureStores(DB, paths, PARENT_ACTUAL_STORE_BYTES);
  }

  return { root, paths };
}

function flipPhysicalByte(path, offset = 24) {
  const fd = fs.openSync(path, fs.constants.O_RDWR | fs.constants.O_NOFOLLOW),
    value = Buffer.alloc(1);
  try {
    assert.equal(fs.readSync(fd, value, 0, 1, offset), 1);
    const before = value[0];
    value[0] ^= 1;
    assert.equal(fs.writeSync(fd, value, 0, 1, offset), 1);

    return () => {
      const restore = fs.openSync(path, fs.constants.O_RDWR | fs.constants.O_NOFOLLOW);
      try {
        fs.writeSync(restore, Buffer.from([before]), 0, 1, offset);
      } finally {
        fs.closeSync(restore);
      }
    };
  } finally {
    fs.closeSync(fd);
  }
}

test('unit physical serialized program really executes builtin fs/crypto over all bytes with only a virtual backup mount', (t) => {
  const tree = physicalUnitTree(t),
    result = executePhysicalProgram(AF1327_PHYSICAL_PROOF_PROGRAM, tree.root);
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout), readAf1327PhysicalStores(fs, { createHash }, tree.root));
  assert.equal(result.trace.opens.length, 4);
  assert.equal(
    result.trace.bytes,
    Object.values(tree.paths).reduce((n, path) => n + fs.statSync(path).size, 0),
  );
  assert.equal(result.trace.unclosed, 0);
});

test('unit physical proof rejects each four-file counter-bit mismatch and malformed proof without logical/header fallback', async (t) => {
  const tree = physicalUnitTree(t, true),
    fresh = physicalUnitTree(t, false);
  for (const kind of Object.keys(physicalPaths)) {
    fs.copyFileSync(tree.paths[kind], fresh.paths[kind]);
  }
  const baseline = captureAf1327PhysicalBaseline({ directory: tree.root, guard: () => {} }),
    good = readAf1327PhysicalStores(fs, { createHash }, fresh.root);
  assert.equal(baseline.accept(good), true);
  assert.equal(JSON.stringify(baseline.metadata).includes('sha256'), false);
  for (const kind of Object.keys(physicalPaths)) {
    await t.test(kind + ' counter bit', () => {
      const restore = flipPhysicalByte(fresh.paths[kind]);
      try {
        const bad = readAf1327PhysicalStores(fs, { createHash }, fresh.root);
        assert.throws(() => baseline.accept(bad), { message: 'EXPORT_CONTINUATION_PHYSICAL_MISMATCH' });
      } finally {
        restore();
      }
      baseline.verify();
    });
  }
  for (const [name, change] of [
    [
      'version',
      (value) => {
        value.version = 2;
      },
    ],
    [
      'missing store',
      (value) => {
        delete value.files.quota;
      },
    ],
    [
      'extra top field',
      (value) => {
        value.normalizedBytes = true;
      },
    ],
    [
      'foreign field',
      (value) => {
        value.files.auth.path = '/elsewhere';
      },
    ],
    [
      'bad SHA',
      (value) => {
        value.files.ledger.sha256 = 'g'.repeat(64);
      },
    ],
  ]) {
    await t.test(name, () => {
      const bad = structuredClone(good);
      change(bad);
      assert.throws(() => baseline.accept(bad), { message: 'EXPORT_CONTINUATION_PHYSICAL_RESPONSE' });
    });
  }
  await t.test('host original bytes/stamp drift', () => {
    const restore = flipPhysicalByte(tree.paths.auth);
    try {
      assert.throws(() => baseline.verify(), { message: 'EXPORT_CONTINUATION_PHYSICAL_BASELINE_DRIFT' });
    } finally {
      restore();
    }
  });
});

test('unit physical reader NOFOLLOW, sidecars, hardlinks, mid-read stamps and deadline fail closed with all fds closed', async (t) => {
  for (const variant of ['symlink-race', 'hardlink', 'sidecar', 'stamp-during-read', 'deadline']) {
    await t.test(variant, (st) => {
      const tree = physicalUnitTree(st),
        target = tree.paths.ledger,
        opened = new Set();
      let targetFd,
        changed = false,
        deadlineCalls = 0;
      const io = {
        ...fs,
        openSync: (path, flags, ...args) => {
          assert.equal(flags & fs.constants.O_NOFOLLOW, fs.constants.O_NOFOLLOW);

          if (path === target && variant === 'symlink-race') {
            fs.renameSync(target, target + '.saved');
            fs.symlinkSync(target + '.saved', target);
          }

          const fd = fs.openSync(path, flags, ...args);
          opened.add(fd);

          if (path === target) {
            targetFd = fd;
          }

          return fd;
        },
        closeSync: (fd) => {
          opened.delete(fd);

          return fs.closeSync(fd);
        },
        readSync: (fd, ...args) => {
          const count = fs.readSync(fd, ...args);

          if (fd === targetFd && variant === 'stamp-during-read' && !changed) {
            changed = true;
            const s = fs.statSync(target);
            fs.utimesSync(target, s.atime, new Date(s.mtimeMs + 1000));
          }

          return count;
        },
      };

      if (variant === 'hardlink') {
        fs.linkSync(target, target + '.alias');
      }

      if (variant === 'sidecar') {
        fs.writeFileSync(target + '-wal', 'not accepted');
      }

      const work = () =>
        readAf1327PhysicalStores(io, { createHash }, tree.root, () => {
          if (variant === 'deadline' && ++deadlineCalls === 4) {
            throw Error('SYNTHETIC_PROOF_DEADLINE');
          }
        });

      if (variant === 'symlink-race') {
        assert.throws(work, { code: 'ELOOP' });
      } else if (variant === 'deadline') {
        assert.throws(work, { message: 'SYNTHETIC_PROOF_DEADLINE' });
      } else {
        assert.throws(work, { message: 'AF1327_PHYSICAL_READ_REFUSED' });
      }

      assert.equal(opened.size, 0);

      if (variant === 'stamp-during-read') {
        assert.equal(changed, true);
      }
    });
  }
});

test('SIDECAR sealed zero regular WAL and native32768-byte SHM preserve exact four-file hashes without writes', (t) => {
  const tree = physicalUnitTree(t),
    before = Object.fromEntries(
      Object.entries(tree.paths).map(([kind, path]) => [kind, measuredWholeSqlite(path)]),
    );
  for (const kind of ['auth', 'ledger']) {
    fs.writeFileSync(tree.paths[kind] + '-wal', '', { mode: 0o600 });
    fs.writeFileSync(tree.paths[kind] + '-shm', Buffer.alloc(32768), { mode: 0o600 });
  }
  const beforeTree = treeHashes(tree.root),
    proof = readAf1327PhysicalStores(fs, { createHash }, tree.root);
  for (const [kind, row] of Object.entries(before)) {
    assert.deepEqual(proof.files[kind], { bytes: row.bytes, sha256: row.sha256 });
  }
  assert.deepEqual(
    treeHashes(tree.root),
    beforeTree,
    'proof neither deletes/checkpoints sidecars nor normalizes database bytes',
  );
  const serialized = executePhysicalProgram(AF1327_PHYSICAL_PROOF_PROGRAM, tree.root);
  assert.equal(serialized.status, 0);
  assert.deepEqual(JSON.parse(serialized.stdout), proof);
  assert.equal(serialized.trace.unclosed, 0);
});

test('SIDECAR nonzero or unsealed WAL SHM journal and mid-proof transitions fail closed with all opened fds closed', async (t) => {
  for (const variant of [
    'wal-one-byte',
    'wal-symlink',
    'wal-symlink-open-race',
    'wal-hardlink',
    'wal-mode',
    'shm-without-wal',
    'shm-size',
    'shm-symlink',
    'shm-hardlink',
    'journal-even-zero',
    'wal-grows-during-main-read',
    'wal-replaced-during-main-read',
    'wal-disappears',
    'absent-wal-appears',
    'shm-drift-mtime-restored',
    'main-path-drift',
    'late-wal-growth',
  ]) {
    await t.test(variant, (st) => {
      const tree = physicalUnitTree(st),
        target = tree.paths.auth,
        wal = target + '-wal',
        shm = target + '-shm',
        opened = new Set();
      let targetFd,
        quotaFd,
        changed = false;
      fs.writeFileSync(wal, '', { mode: 0o600 });
      fs.writeFileSync(shm, Buffer.alloc(32768), { mode: 0o600 });

      if (variant === 'wal-one-byte') {
        fs.writeFileSync(wal, 'x');
      }

      if (variant === 'wal-symlink') {
        fs.renameSync(wal, wal + '.saved');
        fs.symlinkSync(wal + '.saved', wal);
      }

      if (variant === 'wal-hardlink') {
        fs.linkSync(wal, wal + '.alias');
      }

      if (variant === 'wal-mode') {
        fs.chmodSync(wal, 0o644);
      }

      if (variant === 'shm-without-wal') {
        fs.rmSync(wal);
      }

      if (variant === 'shm-size') {
        fs.truncateSync(shm, 32767);
      }

      if (variant === 'shm-symlink') {
        fs.renameSync(shm, shm + '.saved');
        fs.symlinkSync(shm + '.saved', shm);
      }

      if (variant === 'shm-hardlink') {
        fs.linkSync(shm, shm + '.alias');
      }

      if (variant === 'journal-even-zero') {
        fs.writeFileSync(target + '-journal', '', { mode: 0o600 });
      }

      if (variant === 'absent-wal-appears') {
        fs.rmSync(wal);
        fs.rmSync(shm);
      }

      const mutate = () => {
        changed = true;

        if (variant === 'wal-grows-during-main-read' || variant === 'late-wal-growth') {
          fs.writeFileSync(wal, 'x');
        }

        if (variant === 'wal-replaced-during-main-read') {
          fs.renameSync(wal, wal + '.saved');
          fs.writeFileSync(wal, '', { mode: 0o600 });
        }

        if (variant === 'wal-disappears') {
          fs.rmSync(wal);
        }

        if (variant === 'absent-wal-appears') {
          fs.writeFileSync(wal, '', { mode: 0o600 });
        }

        if (variant === 'shm-drift-mtime-restored') {
          const stat = fs.statSync(shm),
            fd = fs.openSync(shm, 'r+');
          try {
            fs.writeSync(fd, Buffer.from([1]), 0, 1, 100);
          } finally {
            fs.closeSync(fd);
          }
          fs.utimesSync(shm, stat.atime, stat.mtime);
        }

        if (variant === 'main-path-drift') {
          fs.renameSync(target, target + '.saved');
          fs.copyFileSync(target + '.saved', target);
          fs.chmodSync(target, 0o600);
        }
      };
      const io = {
        ...fs,
        openSync: (path, flags, ...args) => {
          assert.equal(flags & fs.constants.O_NOFOLLOW, fs.constants.O_NOFOLLOW);

          if (path === wal && variant === 'wal-symlink-open-race') {
            changed = true;
            fs.renameSync(wal, wal + '.saved');
            fs.symlinkSync(wal + '.saved', wal);
          }

          const fd = fs.openSync(path, flags, ...args);
          opened.add(fd);

          if (path === target) {
            targetFd = fd;
          }

          if (path === tree.paths.quota) {
            quotaFd = fd;
          }

          return fd;
        },
        closeSync: (fd) => {
          opened.delete(fd);

          return fs.closeSync(fd);
        },
        readSync: (fd, ...args) => {
          const n = fs.readSync(fd, ...args);

          if (!changed && variant === 'late-wal-growth' && fd === quotaFd && n === 0) {
            mutate();
          }

          if (
            !changed &&
            fd === targetFd &&
            n > 0 &&
            [
              'wal-grows-during-main-read',
              'wal-replaced-during-main-read',
              'wal-disappears',
              'absent-wal-appears',
              'shm-drift-mtime-restored',
              'main-path-drift',
            ].includes(variant)
          ) {
            mutate();
          }

          return n;
        },
      };
      assert.throws(
        () => readAf1327PhysicalStores(io, { createHash }, tree.root),
        (error) =>
          error.message === 'AF1327_PHYSICAL_READ_REFUSED' || ['ELOOP', 'ENOENT'].includes(error.code),
      );
      assert.equal(opened.size, 0, 'every sidecar/main fd closes on refusal');

      if (
        [
          'wal-symlink-open-race',
          'wal-grows-during-main-read',
          'wal-replaced-during-main-read',
          'wal-disappears',
          'absent-wal-appears',
          'shm-drift-mtime-restored',
          'main-path-drift',
          'late-wal-growth',
        ].includes(variant)
      ) {
        assert.equal(changed, true, 'fault actually reached its intended proof phase');
      }
    });
  }
});

// Current physical protocol, not the historical chunk-baseline measurements.
test(
  'PHYSICAL GREEN exact parent96MB native backups, zero chunks, strict whole-byte identity and30s budget margin complete guarded OLD compensation',
  { timeout: 850000 },
  async (t) => {
    const hostStart = performance.now(),
      s = await expiredExportContinuationFixture(t, {
        ledgerPayloadBytes: 95 * MIB,
        storeSizes: PARENT_ACTUAL_STORE_BYTES,
      }),
      nextDir = join(s.original, NEXT);
    assert.deepEqual(s.manifestSizes(), PARENT_ACTUAL_STORE_BYTES);
    assert.ok(s.continuation.AF1327_PHYSICAL_PROOF_PROGRAM);
    const sourceSha = sha(
        fs.readFileSync(join(ROOT, 'scripts/deploy-compensate-af1327-export-continuation.mjs')),
      ),
      offset = s.calls.length,
      waveStart = s.kernel.waves.length,
      virtualStart = s.kernel.elapsedMs;
    const originalFingerprints = read(join(s.original, 'snapshot-fenced.json')),
      phases = [],
      phaseTimes = [],
      operationCpuStart = process.cpuUsage();
    let guardInode, profiler, cpu;
    const check = await s.continuation.prepareAf1327ExportContinuation(s.continuationOptions());
    assert.equal(check.authority.physicalProof.method, 'full-physical-sha256-v1');
    assert.equal(check.authority.physicalProof.zeroChunks, true);
    assert.deepEqual(check.authority.physicalProof.sizes, PARENT_ACTUAL_STORE_BYTES);
    s.f.acquireSupervisor();
    const apply = await s.continuation.prepareAf1327ExportContinuation(
      s.continuationOptions({
        apply: true,
        review: check.summary.review,
        ackExpiredExport: true,
        checkpoint: async (phase) => {
          phases.push(phase);
          phaseTimes.push({
            phase,
            observedAtUtc: new Date().toISOString(),
            virtualAtMs: s.kernel.elapsedMs,
          });
          s.preserve();

          if (phase === 'helper-fenced-start-submitted') {
            profiler = await startVerifierCpuProfile();
          }

          if (phase === 'helper-fenced-complete' && profiler) {
            cpu = await profiler.stop();
            profiler = null;
          }

          if (phase === 'fresh-equality') {
            assert.deepEqual(read(join(nextDir, 'snapshot-fenced.json')), originalFingerprints);
            assert.ok(s.f.containers().some((c) => c.Id === s.oldHelper.Id));
            assert.equal(fixedStarts(s, offset).length, 0);
          }

          if (phase === 'expired-helper-retire-submitted') {
            assert.ok(phases.includes('fresh-equality'));
            assert.equal(fixedStarts(s, offset).length, 0);
          }

          if (phase === 'after-api-equality') {
            assert.deepEqual(
              fixedStarts(s, offset).map((args) => args[2]),
              [s.current.api.Id],
            );
          }

          if (phase === 'terminal-guard-created') {
            guardInode = fs.lstatSync(join(s.f.stand, '.recover-build-and-redeploy.lock')).ino;
          }

          if (
            [
              'terminal-guard-created',
              'completion-written',
              'operation-archived',
              'before-guard-archive',
            ].includes(phase)
          ) {
            held(s);
          }
        },
      }),
    );
    let result;
    try {
      result = await apply.execute();
    } catch (error) {
      t.diagnostic(
        JSON.stringify({
          kind: 'physical-HOLD',
          diagnostic: s.continuation.exportContinuationDiagnostic(error),
          phases,
          physicalExecs: s.kernel.physicalExecs,
        }),
      );
      throw error;
    } finally {
      if (profiler) {
        cpu = await profiler.stop();
      }
    }
    assert.equal(result.outcome, 'old-restored-terminalized');
    assert.equal(result.hold, false);
    assert.equal(result.cveReady, false);
    assert.equal(result.publication, false);
    assert.equal(result.globalReadOnly, false);
    const timings = [];
    for (const phase of ['fenced', 'before-api', 'after-api']) {
      const physical = read(join(nextDir, 'physical-' + phase + '.json')),
        complete = read(join(nextDir, 'helper-' + phase + '-complete.json')),
        ready = read(join(nextDir, 'helper-' + phase + '-ready.json'));
      assert.equal(physical.byteEqual, true);
      assert.equal(physical.chunks, 0);
      assert.equal(physical.normalizedBytes, false);
      assert.deepEqual(physical.sizes, PARENT_ACTUAL_STORE_BYTES);
      assert.deepEqual(read(join(nextDir, 'snapshot-' + phase + '.json')), originalFingerprints);
      assert.ok(complete.elapsedMs <= 250000, 'at least30s below unchanged280s helper budget');
      assert.equal(complete.exit, 0);
      assert.equal(complete.removed, true);
      assert.equal(complete.maxInFlight, 8);
      assert.equal(ready.keeperMs, 300000);
      const model = s.kernel.helpers.get(complete.id);
      assert.equal(model.keeper.scheduledCount, 1);
      assert.equal(model.keeper.exitCode, 0);
      assert.equal(model.keeper.deadline, model.started + 300000);
      timings.push({
        phase,
        ...complete,
        headroomMs: 280000 - complete.elapsedMs,
        startedAt: model.container.State.StartedAt,
        finishedAt: model.container.State.FinishedAt,
        readyObservedAtUtc: ready.observedAtUtc,
        readyElapsedMs: ready.elapsedMs,
        keeperActiveMs: s.kernel.exits.find((row) => row.id === complete.id)?.ageMs,
      });
    }
    assert.equal(s.kernel.physicalExecs.length, 3);
    for (const execution of s.kernel.physicalExecs) {
      assert.equal(execution.status, 0);
      assert.equal(execution.programSha256, sha(s.continuation.AF1327_PHYSICAL_PROOF_PROGRAM));
      assert.equal(
        execution.bytes,
        Object.values(PARENT_ACTUAL_STORE_BYTES).reduce((sum, n) => sum + n, 0),
      );
      assert.deepEqual(
        execution.opens.map((row) => row.path).sort(),
        [
          ...Object.values(physicalPaths).map((path) => '/backup/' + path),
          '/backup/core/auth.sqlite-wal',
          '/backup/core/auth.sqlite-shm',
          '/backup/core/ledger.sqlite-wal',
          '/backup/core/ledger.sqlite-shm',
        ].sort(),
        'each four main and four sealed native sidecars opened exactly once',
      );
      assert.ok(execution.stdoutBytes <= 2048);
    }
    const after = s.calls.slice(offset);
    assert.equal(
      after.some((args) => args[0] === 'container' && args[1] === 'exec' && args.at(-1).startsWith('{')),
      false,
      'no legacy manifest/chunk transfer',
    );
    assert.deepEqual(
      fixedStarts(s, offset).map((args) => args[2]),
      [s.current.api.Id, s.current.web.Id],
    );
    assert.equal(
      after.filter((args) => args[0] === 'container' && args[1] === 'rm' && args[2] === s.oldHelper.Id)
        .length,
      1,
    );
    assert.equal(s.kernel.exits.filter((row) => row.code === 73).length, 1);
    s.preserve();
    s.inspectPreserved();
    s.f.verifyStores();
    const complete = read(join(s.original, 'complete.json'));
    assert.equal(complete.outcome, 'old-restored');
    assert.deepEqual(complete.evidence, evidenceIndex(s.original));
    captureBuildHistory(s.root, null, []).verify();
    assert.equal(
      fs.lstatSync(
        join(s.f.stand, 'exact-recovery-compensations', 'adapter-export-1116-' + s.audit, 'operation.lock'),
      ).ino,
      guardInode,
    );
    assert.equal(phases.at(-1), 'guard-archived');
    assert.equal(s.f.locked(), false);
    const expired = s.runtime.execute(AF1327_READY_PROGRAM);
    assert.equal(expired.status, 1);
    assert.match(expired.stderr, /Vulnerability DB bundle preflight failed/);
    let profileReceipt;

    if (cpu) {
      const path = join(
          ROOT,
          'test-results/completion20261111-compensation-af1327-physical-tests',
          'physical-green-' + process.pid + '.cpuprofile',
        ),
        bytes = JSON.stringify(cpu.profile);
      fs.writeFileSync(path, bytes, { flag: 'wx', mode: 0o600 });
      profileReceipt = { path, sha256: sha(bytes), bytes: Buffer.byteLength(bytes), summary: cpu.summary };
    }

    const waves = s.kernel.waves.slice(waveStart),
      operationCpu = process.cpuUsage(operationCpuStart),
      virtualElapsedMs = s.kernel.elapsedMs - virtualStart;
    t.diagnostic(
      JSON.stringify({
        kind: 'physical-GREEN',
        sourceSha,
        parentReportedSizes: PARENT_ACTUAL_STORE_BYTES,
        timings,
        phaseTimes,
        totalHelperElapsedMs: timings.reduce((sum, row) => sum + row.elapsedMs, 0),
        minimumHelperHeadroomMs: Math.min(...timings.map((row) => row.headroomMs)),
        physicalExecs: s.kernel.physicalExecs,
        rpcCount: waves.reduce((n, w) => n + w.rpcs.length, 0),
        latencyWaves: waves.length,
        virtualRpcLatencyMs: waves.length * 200,
        chargedHostMs: virtualElapsedMs - waves.length * 200,
        operationParentCpuMs: { user: operationCpu.user / 1000, system: operationCpu.system / 1000 },
        virtualElapsedMs,
        hostElapsedMs: performance.now() - hostStart,
        chunks: 0,
        normalizedBytes: false,
        fallback: false,
        profile: profileReceipt,
      }),
    );
  },
);

test(
  'PHYSICAL HOLD four native backup counter-bit changes fail before fresh equality/retirement/API/web with no fallback',
  { timeout: 600000 },
  async (t) => {
    const s = await expiredExportContinuationFixture(t, {
        ledgerPayloadBytes: 95 * MIB,
        storeSizes: PARENT_ACTUAL_STORE_BYTES,
      }),
      nextDir = join(s.original, NEXT),
      offset = s.calls.length;
    let mutations = 0;
    s.kernel.beforePhysical = ({ backupDirectory }) => {
      mutations++;
      for (const path of Object.values(physicalPaths)) {
        flipPhysicalByte(join(backupDirectory, path));
      }
    };
    const check = await s.continuation.prepareAf1327ExportContinuation(s.continuationOptions());
    s.f.acquireSupervisor();
    const apply = await s.continuation.prepareAf1327ExportContinuation(
      s.continuationOptions({ apply: true, review: check.summary.review, ackExpiredExport: true }),
    );
    await assert.rejects(apply.execute(), { message: 'EXPORT_CONTINUATION_PHYSICAL_MISMATCH' });
    assert.equal(mutations, 1);
    assert.equal(s.kernel.physicalExecs.length, 1);
    assert.equal(
      s.kernel.physicalExecs[0].status,
      0,
      'actual helper hashes changed bytes successfully; host equality refuses them',
    );
    assert.equal(fs.existsSync(join(nextDir, 'fresh-original-equality.json')), false);
    assert.equal(fs.existsSync(join(nextDir, 'retire-expired-helper-submission.json')), false);
    assert.equal(fixedStarts(s, offset).length, 0);
    assert.equal(fs.existsSync(join(s.original, 'complete.json')), false);
    assert.ok(s.f.containers().some((c) => c.Id === s.oldHelper.Id));
    assert.equal(
      s.calls
        .slice(offset)
        .some((args) => args[0] === 'container' && args[1] === 'exec' && args.at(-1).startsWith('{')),
      false,
    );
    held(s);
    s.preserve();
    s.inspectPreserved();
    s.f.verifyStores();
    t.diagnostic(
      JSON.stringify({
        kind: 'physical-mismatch-HOLD',
        storesChanged: Object.keys(physicalPaths),
        offset: 24,
        normalizedBytes: false,
        fallback: false,
        apiWebStarts: 0,
      }),
    );
  },
);

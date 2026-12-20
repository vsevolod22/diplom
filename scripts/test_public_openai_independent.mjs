import assert from 'node:assert/strict';
import test from 'node:test';
import * as fs from 'node:fs';
import fsDefault from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { Readable, Writable } from 'node:stream';
import { createHash } from 'node:crypto';
import * as crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  OPENAI_DEPLOYMENT,
  validateOpenAiDeployment,
  validateOpenAiBuildDeployment,
  openAiEnvironment,
  assertNoOpenAiDockerSecret,
  validateOpenAiVolume,
} from './public-openai-descriptor.mjs';
import {
  expectedOpenAiConfig,
  validateOpenAiConfig,
  executeOpenAiMaintenance,
} from './public-openai-deployment.mjs';
import { normalizeOpenAiConfiguration } from './public-openai-config.mjs';
import * as bootstrap from '../server/deploy/openai-secret-bootstrap.mjs';
import {
  expectedPublicLlmConfig,
  capturePublicLlmSource,
  publicLlmStand,
  PUBLIC_LLM_REPORT4K_ENV,
  publicLlmEnvironmentOverlay,
  PUBLIC_LLM_ENV,
  PUBLIC_LLM_SCHEMA_PREFLIGHT_PROGRAM,
  PUBLIC_LLM_CURRENT_BACKUP_PROGRAM,
  validatePublicLlmContainer,
  validateCurrentAuditHistory,
  capturePublicLlmRetentions,
  publicLlmRetentionTag,
  PUBLIC_LLM_GATEWAY_PROBE,
} from './public-llm-stand.mjs';
import {
  PUBLIC_LLM_EXECUTION_MODULES,
  capturePublicLlmExecutionClosure,
  privateFile,
} from './public-llm-build-continuation.mjs';
import { PROJECT, LABEL, backupExportOperation, runIsolatedDocker } from './public-image-stand.mjs';
import {
  checkOpenAiQuotaSnapshot,
  selectOpenAiOperations,
  PUBLIC_IMAGE_OPERATIONS,
  PUBLIC_IMAGE_OPERATIONS_ACK,
  PUBLIC_IMAGE_LOGGING,
  PUBLIC_IMAGE_OPERATION_ROLES,
  PUBLIC_IMAGE_EGRESS_COMMAND,
} from './public-llm-source-build.mjs';
import {
  stripOpenAiContainer,
  openAiEnvironmentOverlay,
  validatePublicLlmRetentionReceipt,
  publicAuthSchema,
  qualifyPublicAuthSnapshot,
  PUBLIC_AUTH_A3_DDL,
  PUBLIC_AUTH_A3_MIGRATION_ACK,
  PUBLIC_AUTH_SCHEMA_PREFLIGHT_PROGRAM,
  currentLlmFingerprint,
  sealedSnapshotDatabase,
} from './public-llm-stand.mjs';
import { readCurrentBackupExport, transferCurrentBackupSnapshot } from './public-current-backup-transfer.mjs';
import {
  constructOpenAiRestoreFixtureBinding,
  loadOpenAiRestoreContinuationFixture,
  loadOpenAiReadyWorkerContinuationFixture,
} from './public-openai-restore-fixture.mjs';
import {
  OPENAI_PREBUILD_RESTORE,
  OPENAI_FAILED_FENCED,
  openAiPrebuildRestore,
  captureOpenAiRestoreSource,
  prepareOpenAiRestoreV5,
  executeOpenAiRestoreV5,
  readOpenAiRestoreBaseline,
  decodeOpenAiRestoreBatch,
  collectOpenAiRestoreMetadata,
  openAiRestoreReadyProgram,
  OPENAI_FAILED_READY_WORKER,
  readOpenAiFailedFencedEvidence,
  openAiRestoreFailure,
} from './public-openai-prebuild-restore.mjs';
import { fixture as baseEngineFixture } from './public-refresh-cve-fixtures.mjs';
import { PUBLIC_READY_PROBE } from './refresh-public-cve.mjs';
import {
  createIncidentTerminalFixture,
  executeIncidentTerminalization,
  captureIncidentTerminalSource,
  TERMINAL,
} from './public-images-v6-terminalize-03abeabc.mjs';
import { INCIDENT, OLD } from './public-images-v6-restore-03abeabc.mjs';
import { readProfile } from './public-image-stand.mjs';
import { inspectCurrentPublicLlmNamespace } from './public-llm-stand.mjs';
import {
  DEPLOYMENT_CAPACITY_POLICY,
  captureDeploymentCatalog,
  archiveHash,
  DEPLOYMENT_ARCHIVE,
  DEPLOYMENT_ARCHIVE_OPERATIONS,
  ordinaryDeployment,
  LEGACY_GATEWAY_STOP_ACK,
  LEGACY_GATEWAY_STOP_IDS,
} from './public-llm-deployment-catalog.mjs';

// Execute the unmodified readiness program with public source imports. These cases
// stop at the heartbeat fence, before any network or release/cache access.
for (const markerCase of ['missing', 'malformed', 'stale', 'future']) {
  test(`real worker readiness probe rejects ${markerCase} heartbeat offline`, { timeout: 15000 }, (t) => {
    const directory = fs.mkdtempSync(join(tmpdir(), 'openai-worker-probe-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const marker = join(directory, 'worker.ready');
    const values = { malformed: 'not-a-timestamp', stale: '1000000000000', future: '9999999999999' };

    if (markerCase !== 'missing') {
      fs.writeFileSync(marker, values[markerCase]);
    }

    const prelude = `import net from 'node:net';
      import {syncBuiltinESMExports} from 'node:module';
      net.connect=()=>{throw Error('UNEXPECTED_NETWORK');};syncBuiltinESMExports();\n`;
    const result = spawnSync(
      process.execPath,
      ['--import', 'tsx', '--input-type=module', '-e', prelude + PUBLIC_READY_PROBE],
      {
        cwd: join(ROOT, 'server/api'),
        timeout: 10000,
        maxBuffer: 16384,
        encoding: 'utf8',
        env: {
          SCAN_VULN_ENABLED: 'true',
          SCAN_WORKER_READY_PATH: marker,
          SCAN_LEDGER_PATH: join(directory, 'ledger.sqlite'),
        },
      },
    );
    assert.equal(result.error, undefined);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Error: not ready/);
    assert.doesNotMatch(result.stderr, /UNEXPECTED_NETWORK|ERR_MODULE_NOT_FOUND/);
    assert.equal(fs.existsSync(join(directory, 'ledger.sqlite')), false);
  });
}

async function readyWorkerFixture(t, { exactSize = false } = {}) {
  const x = await failedContinuationFixture(t, { exactSize });
  const run = x.options.run;
  const worker = x.f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === 'worker');
  let rejected = 0;
  x.options.run = async (args, opts) => {
    if (
      args[0] === 'container' &&
      args[1] === 'exec' &&
      args[2] === worker.Id &&
      args.at(-1) === openAiRestoreReadyProgram('worker')
    ) {
      rejected++;

      return runIsolatedDocker(args, opts, (_file, _args, _opts, cb) =>
        cb(Object.assign(Error('synthetic readiness'), { code: 1 }), '', 'x'.repeat(252)),
      );
    }

    return run(args, opts);
  };
  try {
    await assert.rejects(x.fixture.continue(x.checked.source));
  } finally {
    x.options.run = run;
  }
  assert.equal(rejected, 1);
  const failure = JSON.parse(fs.readFileSync(join(x.attemptPath, 'failure.json')));
  assert.deepEqual(failure, {
    version: 1,
    phase: 'ready-worker',
    reason: 'RESTORE_REFUSED',
    backup: null,
    docker: { cause: 'EXIT_NONZERO', exitCode: 1, signal: null, stdoutBytes: 0, stderrBytes: 252 },
  });
  assert.equal(worker.State.Running, true);
  const readySeal = captureOpenAiRestoreEvidenceForTest(x.attemptPath);
  const readyFixture = await loadOpenAiReadyWorkerContinuationFixture({
    ...x.bindingArgs,
    options: x.options,
    expectedContinuationSource: x.checked.source,
    worker,
  });

  return {
    ...x,
    worker,
    readyFixture,
    readySeal,
    readyPath: join(x.audit, OPENAI_FAILED_READY_WORKER.attempt),
  };
}

for (const markerCase of ['missing', 'malformed', 'stale', 'future', 'disabled']) {
  test(
    `ready-worker native exact probe ${markerCase} is network-free and explicitly classified`,
    { timeout: 15000 },
    (t) => {
      const directory = fs.mkdtempSync(join(tmpdir(), 'openai-ready-native-'));
      t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
      const marker = join(directory, 'worker.ready');

      if (markerCase !== 'missing') {
        fs.writeFileSync(
          marker,
          { malformed: 'bad', stale: '1000000000000', future: '9999999999999', disabled: String(Date.now()) }[
            markerCase
          ],
        );
      }

      const prelude = `import net from 'node:net';import {syncBuiltinESMExports} from 'node:module';net.connect=()=>{throw Error('UNEXPECTED_NETWORK');};syncBuiltinESMExports();\n`;
      const r = spawnSync(
        process.execPath,
        ['--import', 'tsx', '--input-type=module', '-e', prelude + openAiRestoreReadyProgram('worker')],
        {
          cwd: join(ROOT, 'server/api'),
          timeout: 10000,
          maxBuffer: 16384,
          encoding: 'utf8',
          env: {
            SCAN_VULN_ENABLED: markerCase === 'disabled' ? 'false' : 'true',
            SCAN_WORKER_READY_PATH: marker,
            SCAN_LEDGER_PATH: join(directory, 'ledger.sqlite'),
          },
        },
      );
      assert.equal(r.error, undefined);
      assert.doesNotMatch(r.stderr, /UNEXPECTED_NETWORK|ERR_MODULE_NOT_FOUND/);

      if (markerCase === 'disabled') {
        assert.equal(r.status, 1);
        assert.equal(r.stdout, '');
        assert.match(r.stderr, /restore-config/);
      } else {
        assert.equal(r.status, 0);
        assert.equal(r.stderr, '');
        assert.equal(r.stdout, '{"version":1,"status":"CHAIN_NOT_READY"}');
      }

      assert.equal(fs.existsSync(join(directory, 'ledger.sqlite')), false);
    },
  );
}

test(
  'ready-worker continuation synthetic exact-size positive delayed worker/API +500ms host-time two captures archive replay',
  { timeout: 1200000 },
  async (t) => {
    const x = await readyWorkerFixture(t, { exactSize: true });
    const timing = installContinuationTiming(x),
      run = x.options.run,
      probes = { worker: 0, api: 0 };
    x.options.run = async (args, opts) => {
      const text = await run(args, opts);
      const name = ['worker', 'api'].find((name) => args.at(-1) === openAiRestoreReadyProgram(name));

      if (args[0] === 'container' && args[1] === 'exec' && name && ++probes[name] <= 2) {
        return '{"version":1,"status":"CHAIN_NOT_READY"}';
      }

      return text;
    };
    const checked = await x.readyFixture.check();
    assert.equal(checked.restartWorker, false);
    assert.equal(checked.repeatFenced, false);
    assert.equal(checked.workerEpochBound, true);
    const context = await x.readyFixture.prepare(),
      count = x.calls.length;
    await assert.rejects(context.restore(checked.review, '0'.repeat(64)));
    assert.equal(x.calls.length, count);
    const start = x.events.length,
      calls = x.calls.length;
    let result;
    try {
      result = await x.readyFixture.continue(checked.source);
    } catch (error) {
      t.diagnostic(JSON.stringify({ metrics: timing.metrics(), diagnostic: openAiRestoreFailure(error) }));
      throw error;
    }
    assert.equal(result.outcome, 'compensated-to-v5');
    assert.deepEqual(probes, { worker: 3, api: 3 });
    assert.deepEqual(
      x.events.slice(start).filter((e) => /^start:(worker|api|web)$/.test(e)),
      ['start:api', 'start:web'],
    );
    const creates = x.calls.slice(calls).filter((a) => a[0] === 'create');
    assert.equal(creates.length, 2);
    assert.ok(creates.every((a) => /-(before-api|after-api)$/.test(a[a.indexOf('--name') + 1])));
    const m = timing.metrics();
    assert.equal(m.completed.length, 2);
    assert.equal(m.expired, false);
    assert.equal(m.coreBytes, OPENAI_FAILED_FENCED.ledgerBytes * 2);
    assert.deepEqual(m.firstOffsets, [0, 0]);
    assert.ok(m.modeledElapsedMs < 1800000);
    x.failedSeal.verifyAt(join(x.archive, 'incident', OPENAI_PREBUILD_RESTORE.attempt));
    x.readySeal.verifyAt(join(x.archive, 'incident', OPENAI_FAILED_FENCED.attempt));
    x.originals.verifyAt(join(x.archive, 'incident'));
    x.originalLock.verifyAt(join(x.archive, 'operation.lock'));
    x.stores.verify();
    const before = x.calls.length;
    await assert.rejects(x.readyFixture.continue(checked.source));
    assert.equal(x.calls.length, before);
    t.diagnostic(JSON.stringify({ probes, ...m }));
  },
);

test(
  'ready-worker continuation saved bindings and epoch negatives through production admission',
  { timeout: 300000 },
  async (t) => {
    const x = await readyWorkerFixture(t);
    const set = (object, key, value) => {
      const old = object[key];
      object[key] = value;

      return () => {
        object[key] = old;
      };
    };
    const file = (name, mutate) => {
      const path = join(x.attemptPath, name),
        bytes = fs.readFileSync(path),
        value = JSON.parse(bytes);
      mutate(value);
      fs.writeFileSync(path, JSON.stringify(value));

      return () => fs.writeFileSync(path, bytes);
    };
    const cases = [
      ['PID', () => set(x.worker.State, 'Pid', x.worker.State.Pid + 1)],
      ['start epoch', () => set(x.worker.State, 'StartedAt', '2026-01-01T00:00:00Z')],
      ['restart', () => set(x.worker, 'RestartCount', 1)],
      ['stopped', () => set(x.worker.State, 'Running', false)],
      ['command', () => set(x.worker, 'Args', [...x.worker.Args, '--bad'])],
      ['privilege', () => set(x.worker.HostConfig, 'Privileged', true)],
      [
        'failure',
        () =>
          file('failure.json', (v) => {
            v.docker.stderrBytes = 251;
          }),
      ],
      [
        'source',
        () =>
          file('authority.json', (v) => {
            v.qualifiedSource = '0'.repeat(64);
          }),
      ],
      [
        'verified fenced',
        () =>
          file('verified-fenced.json', (v) => {
            v.equalOriginal = false;
          }),
      ],
      [
        'start receipt',
        () =>
          file('started-worker.json', (v) => {
            v.epoch[3]++;
          }),
      ],
      [
        'uncertain missing receipt',
        () => {
          const p = join(x.attemptPath, 'started-worker.json'),
            q = p + '.saved';
          fs.renameSync(p, q);

          return () => fs.renameSync(q, p);
        },
      ],
      [
        'unknown stage',
        () => {
          const p = join(x.attemptPath, 'ready-worker.json');
          fs.writeFileSync(p, '{}', { mode: 0o600 });

          return () => fs.unlinkSync(p);
        },
      ],
      [
        'replay',
        () => {
          fs.mkdirSync(x.readyPath, { mode: 0o700 });

          return () => fs.rmdirSync(x.readyPath);
        },
      ],
    ];
    for (const [label, mutate] of cases) {
      await t.test(label, async () => {
        const undo = mutate(),
          before = x.calls.length;
        try {
          await assert.rejects(x.readyFixture.check());
          assert.ok(!x.calls.slice(before).some(lifecycle));
        } finally {
          undo();
        }
      });
    }
    await x.readyFixture.check();
    x.stores.verify();
    x.failedSeal.verifyAt(x.failedPath);
  },
);

for (const fault of [
  'unknown-receipt',
  'extra-transient',
  'malformed-json',
  'exec-fatal',
  'late-success',
  'metadata-deadline',
  'epoch-after-transient',
  'api-health-after-probe',
  'api-start-uncertain',
  'web-start-uncertain',
  'archive-uncertain',
  ...['before-api', 'after-api'].flatMap((phase) =>
    ['auth', 'report', 'history', 'quota'].map((kind) => phase + ':' + kind),
  ),
]) {
  test(`ready-worker continuation runtime HOLD ${fault}`, { timeout: 240000 }, async (t) => {
    const x = await readyWorkerFixture(t),
      checked = await x.readyFixture.check(),
      run = x.options.run;
    const api = x.f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === 'api');
    const web = x.f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === 'web');
    let injected = false,
      probeCount = 0,
      elapsed = 0;
    x.options.now = () => elapsed;
    x.options.sleep = async (ms) => {
      elapsed += ms;
    };
    const callStart = x.calls.length;
    x.options.run = async (args, opts) => {
      const workerProbe =
        args[0] === 'container' &&
        args[1] === 'exec' &&
        args[2] === x.worker.Id &&
        args.at(-1) === openAiRestoreReadyProgram('worker');

      if (workerProbe) {
        probeCount++;

        if (
          [
            'unknown-receipt',
            'extra-transient',
            'malformed-json',
            'exec-fatal',
            'late-success',
            'metadata-deadline',
            'epoch-after-transient',
          ].includes(fault)
        ) {
          injected = true;

          if (fault === 'exec-fatal') {
            throw Error('synthetic fatal config/trust/cache/exec');
          }

          if (fault === 'unknown-receipt') {
            return '{"version":1,"status":"UNKNOWN"}';
          }

          if (fault === 'extra-transient') {
            return '{"version":1,"status":"CHAIN_NOT_READY","extra":true}';
          }

          if (fault === 'malformed-json') {
            return 'not-json';
          }

          if (fault === 'late-success') {
            assert.ok(opts.timeout <= 120000);
            elapsed += 120001;
          }

          if (fault === 'metadata-deadline') {
            elapsed += 119999;

            return '{"version":1,"status":"CHAIN_NOT_READY"}';
          }

          if (fault === 'epoch-after-transient') {
            x.worker.State.Pid++;

            return '{"version":1,"status":"CHAIN_NOT_READY"}';
          }
        }
      }

      if (injected && fault === 'metadata-deadline' && args[1] === 'inspect') {
        elapsed += 2;
      }

      if (!injected && fault.includes(':') && args[0] === 'create') {
        const [phase, kind] = fault.split(':');

        if (args[args.indexOf('--name') + 1].endsWith('-' + phase)) {
          injected = true;
          const db = new DB(x.stores.paths[kind]);
          try {
            if (kind === 'auth' || kind === 'report') {
              db.prepare('UPDATE evidence SET value=?').run(Buffer.from('synthetic drift'));
            } else if (kind === 'quota') {
              db.exec('UPDATE quota_meta SET clock=clock+1');
            } else {
              db.prepare('UPDATE history_meta SET incarnation=?').run('00000000-0000-4000-8000-000000000001');
            }
          } finally {
            db.close();
          }
        }
      }

      const text = await run(args, opts);

      if (fault === 'api-health-after-probe' && args.at(-1) === openAiRestoreReadyProgram('api')) {
        injected = true;
        api.State.Health = { Status: 'unhealthy' };
      }

      if (
        args[0] === 'container' &&
        args[1] === 'start' &&
        ((fault === 'api-start-uncertain' && args[2] === api.Id) ||
          (fault === 'web-start-uncertain' && args[2] === web.Id))
      ) {
        injected = true;
        throw Error('synthetic accepted start with lost reply');
      }

      return text;
    };
    const rename = fsDefault.renameSync;

    if (fault === 'archive-uncertain') {
      fsDefault.renameSync = (from, to) => {
        const value = rename(from, to);

        if (from === x.audit) {
          injected = true;
          throw Error('synthetic accepted rename with lost reply');
        }

        return value;
      };
      syncBuiltinESMExports();
    }

    let error;
    try {
      await assert.rejects(x.readyFixture.continue(checked.source), (e) => {
        error = e;

        return true;
      });
    } finally {
      if (fault === 'archive-uncertain') {
        fsDefault.renameSync = rename;
        syncBuiltinESMExports();
      }
    }
    assert.ok(injected, 'must reach selected production dispatch/fence');

    if (
      [
        'unknown-receipt',
        'extra-transient',
        'malformed-json',
        'exec-fatal',
        'late-success',
        'metadata-deadline',
        'epoch-after-transient',
      ].includes(fault)
    ) {
      assert.equal(probeCount, 1, 'fatal/expired/changed-epoch result must never be retried');
      assert.equal(api.State.Running, false);
      assert.equal(web.State.Running, false);
    }

    if (['late-success', 'metadata-deadline'].includes(fault)) {
      assert.equal(openAiRestoreFailure(error)?.reason, 'READINESS_TIMEOUT');
    }

    if (fault.startsWith('before-api:')) {
      assert.equal(api.State.Running, false);
    }

    if (fault.startsWith('after-api:') || fault === 'api-health-after-probe') {
      assert.equal(web.State.Running, false);
    }

    const calls = x.calls.slice(callStart);
    assert.ok(!calls.some((a) => a[0] === 'container' && a[1] === 'start' && a[2] === x.worker.Id));
    assert.ok(!calls.some((a) => a[0] === 'create' && a[a.indexOf('--name') + 1].endsWith('-fenced')));

    if (fault.endsWith('start-uncertain')) {
      const id = fault.startsWith('api') ? api.Id : web.Id;
      assert.equal(calls.filter((a) => a[0] === 'container' && a[1] === 'start' && a[2] === id).length, 1);
    }

    assert.ok(
      fs.existsSync(x.lock) ||
        fs.existsSync(join(x.f.root, '.local-public-images/.recover-build-and-redeploy.lock')),
    );
    const before = x.calls.length;
    await assert.rejects(x.readyFixture.continue(checked.source));
    assert.equal(x.calls.length, before, 'replay refuses before dispatch');

    if (fault !== 'archive-uncertain') {
      x.failedSeal.verifyAt(x.failedPath);
      x.readySeal.verifyAt(x.attemptPath);
    }
  });
}

// Synthetic ordinary completed audits and durable archive operations. All reads,
// hashes, directory identities and receipt validators below are production code.
function capacityCatalog(root, { active = 23, archived = 9, batch = 8 } = {}) {
  const state = join(root, '.local-public-images');
  fs.mkdirSync(state, { recursive: true, mode: 0o700 });
  const write = (path, value) => fs.writeFileSync(path, JSON.stringify(value), { mode: 0o600 });
  const activePath = join(state, 'llm-deployments'),
    archivePath = join(state, DEPLOYMENT_ARCHIVE),
    operationsPath = join(state, DEPLOYMENT_ARCHIVE_OPERATIONS);
  for (const path of [activePath, archivePath, operationsPath]) {
    fs.mkdirSync(path, { mode: 0o700 });
  }
  const entries = [];
  for (let i = 0; i < active + archived; i++) {
    const name = 'deploy-' + (i + 1).toString(16).padStart(32, '0'),
      isArchive = i >= active;
    const path = join(isArchive ? archivePath : activePath, name);
    fs.mkdirSync(path, { mode: 0o700 });
    for (const phase of ['fenced', 'before-api', 'after-api']) {
      fs.mkdirSync(join(path, phase), { mode: 0o700 });
    }
    const build = {
      version: 1,
      phase: 'validated-before-build',
      sourceBasis: 'validated-before-build',
      retirementPolicy: null,
      baseline: { historyVersion: 4, llm: {} },
      imageMetadata: {},
      jwtIdentity: {},
      peers: [],
      pins: {},
      publicProfile: {},
      source: 'a'.repeat(64),
    };
    write(join(path, 'build-checkpoint.json'), build);
    write(join(path, 'complete.json'), { version: 1, project: PROJECT, preserved: true });
    entries.push({ name, path, archived: isArchive });
  }
  const rebuildOperations = () => {
    for (const name of fs.readdirSync(operationsPath)) {
      fs.rmSync(join(operationsPath, name), { recursive: true });
    }
    const archivedEntries = entries.filter((e) => e.archived);
    for (let i = 0; i < archivedEntries.length; i += batch) {
      const selected = archivedEntries.slice(i, i + batch);
      const trees = selected.map((e) => {
        const stat = fs.statSync(e.path),
          names = fs.readdirSync(e.path).sort();

        return {
          name: e.name,
          directories: [{ path: '', dev: stat.dev, ino: stat.ino, names }],
          files: names
            .filter((n) => n.endsWith('.json'))
            .map((n) => ({ path: n, digest: archiveHash(fs.readFileSync(join(e.path, n))) })),
        };
      });
      const plan = {
        version: 1,
        root,
        catalog: [],
        cve: null,
        selected: selected.map((e) => e.name),
        source: 'a'.repeat(64),
        trees,
      };
      const review = archiveHash(plan),
        path = join(operationsPath, review);
      fs.mkdirSync(path, { mode: 0o700 });
      write(join(path, 'intent.json'), {
        version: 1,
        project: PROJECT,
        command: 'archive-completed-deployments',
        review,
        plan,
      });
      write(join(path, 'complete.json'), {
        version: 1,
        project: PROJECT,
        review,
        archived: plan.selected,
        preserved: true,
      });
    }
  };
  rebuildOperations();

  return { entries, activePath, archivePath, operationsPath, write, rebuildOperations };
}

test('capacity-v2 focused frozen hashes and immutable resource policy', () => {
  assert.deepEqual(DEPLOYMENT_CAPACITY_POLICY, {
    version: 2,
    active: 32,
    archived: 16,
    total: 48,
    archiveBatch: 8,
    retainedReferences: 128,
  });
  assert.ok(Object.isFrozen(DEPLOYMENT_CAPACITY_POLICY));
  for (const [file, digest] of [
    ['public-llm-deployment-catalog.mjs', '921354f1a9fa1ddb074d100c63cb819cff877bd2bf0177a77187456eed8a68b0'],
    ['public-llm-stand.mjs', '9d89531d0e41b93cea7fbacdaa0701d3f8881bb1de98cd4d92cef40bc9c35489'],
  ]) {
    assert.equal(
      createHash('sha256')
        .update(fs.readFileSync(join(ROOT, 'scripts', file)))
        .digest('hex'),
      digest,
    );
  }
});

for (const [active, archived, admitted] of [
  [23, 9, true],
  [24, 9, true],
  [31, 16, true],
  [32, 16, false],
  [33, 16, false],
  [32, 0, false],
  [33, 0, false],
  [16, 17, false],
]) {
  test(`capacity-v2 focused catalog active${active} archive${archived} total${active + archived}`, (t) => {
    const root = temporaryRoot(t);
    capacityCatalog(root, { active, archived });

    if (active > 32 || archived > 16 || active + archived > 48) {
      assert.throws(() => captureDeploymentCatalog(root), /HOLD/);
    } else {
      const catalog = captureDeploymentCatalog(root);
      assert.equal(catalog.entries.length, active + archived);
      catalog.verify();
    }

    if (admitted) {
      assert.doesNotThrow(() => validateCurrentAuditHistory(root));
    } else {
      assert.throws(() => validateCurrentAuditHistory(root), /HOLD|refused/i);
    }
  });
}

test('capacity-v2 focused batch8 allowed batch9 and unknown duplicate bad receipts remain refused', async (t) => {
  for (const fault of ['batch8', 'batch9', 'unknown', 'duplicate', 'bad-receipt', 'missing-operation']) {
    await t.test(fault, (t) => {
      const root = temporaryRoot(t),
        c = capacityCatalog(root, { batch: fault === 'batch9' ? 9 : 8 });

      if (fault === 'unknown') {
        fs.mkdirSync(join(c.activePath, 'unknown'), { mode: 0o700 });
      }

      if (fault === 'duplicate') {
        fs.cpSync(
          c.entries.find((e) => e.archived).path,
          join(c.activePath, c.entries.find((e) => e.archived).name),
          { recursive: true },
        );
      }

      const operation = join(c.operationsPath, fs.readdirSync(c.operationsPath)[0]);

      if (fault === 'bad-receipt') {
        c.write(join(operation, 'complete.json'), { version: 1, project: PROJECT, preserved: true });
      }

      if (fault === 'missing-operation') {
        fs.rmSync(operation, { recursive: true });
      }

      if (fault === 'batch8') {
        assert.equal(captureDeploymentCatalog(root).entries.length, 32);
      } else {
        assert.throws(() => captureDeploymentCatalog(root), /HOLD/);
      }
    });
  }
});

test('capacity-v2 focused real retention validators accept128 reject129 exact references', (t) => {
  const x = fullV6Engine(t),
    c = capacityCatalog(x.f.root, { active: 32, archived: 0 });
  const roles = ['api', 'worker', 'web', 'llm-egress'];
  const addReceipt = (entry, extra = false) => {
    const metadata = Object.fromEntries(
      roles.map((role) => {
        const image = x.f.images[role];

        return [role, { Id: image.Id, Os: image.Os, Config: structuredClone(image.Config) }];
      }),
    );

    if (extra) {
      metadata['openai-egress'] = structuredClone(metadata['llm-egress']);
      metadata['openai-egress'].Config.Cmd = [...OPENAI_DEPLOYMENT.gatewayCommand];
    }

    const path = join(entry.path, 'build-checkpoint.json'),
      build = JSON.parse(fs.readFileSync(path));
    build.imageMetadata = metadata;
    build.pins = {
      services: Object.fromEntries(
        Object.entries(metadata).map(([role, image]) => [role, { image: image.Id }]),
      ),
    };

    if (extra) {
      build.version = 2;
      build.deployment = { prior: selection(), next: selection() };
    }

    c.write(path, build);
    const receipt = {
      version: build.version,
      project: PROJECT,
      audit: entry.name,
      checkpointSha256: archiveHash(fs.readFileSync(path)),
      ...(extra ? { deployment: build.deployment } : {}),
      images: Object.fromEntries(
        Object.entries(metadata).map(([role, image]) => [
          role,
          { image, tag: publicLlmRetentionTag(entry.name, role) },
        ]),
      ),
    };
    for (const file of ['image-retention-intent.json', 'image-retention.json']) {
      c.write(join(entry.path, file), receipt);
    }
  };
  c.entries.forEach((e) => addReceipt(e));
  assert.equal(capturePublicLlmRetentions(x.f.root).tags.length, 128);
  addReceipt(c.entries[0], true);
  // The extra fifth role is independently valid: only the aggregate cap fails.
  const oneRoot = temporaryRoot(t),
    one = capacityCatalog(oneRoot, { active: 1, archived: 0 });
  for (const file of ['build-checkpoint.json', 'image-retention-intent.json', 'image-retention.json']) {
    fs.copyFileSync(join(c.entries[0].path, file), join(one.entries[0].path, file));
  }
  assert.equal(capturePublicLlmRetentions(oneRoot).tags.length, 5);
  assert.throws(() => capturePublicLlmRetentions(x.f.root), /HOLD|refused/i);
});

test(
  'capacity-v2 focused ONE preserving v6 fake workflow mixed32 becomes33 with valid archive operations',
  { timeout: 180000 },
  async (t) => {
    const x = fullV6Engine(t);
    capacityCatalog(x.f.root, { active: 23, archived: 9 });
    const before = captureDeploymentCatalog(x.f.root);
    assert.equal(before.entries.length, 32);
    const seals = before.entries.map((e) => [e, captureOpenAiRestoreEvidenceForTest(e.path)]);
    const result = await publicLlmStand(x.argv, x.options);
    assert.equal(result.outcome, 'ready');
    const after = captureDeploymentCatalog(x.f.root);
    assert.equal(after.entries.length, 33);
    assert.equal(after.active.length, 24);
    assert.equal(after.archived.length, 9);
    for (const [entry, seal] of seals) {
      seal.verifyAt(entry.path);
    }
    assert.deepEqual(after.records, before.records);
    after.verify();
    x.stores.verify();
    for (const role of ['auth-volume-init', 'scan-volume-init', 'worker', 'egress', 'llm-egress']) {
      const prior = x.before.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === role);
      const current = x.f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === role);
      assert.equal(current.Id, prior.Id);
      assert.equal(current.Image, prior.Image);
      assert.deepEqual(current.Config, prior.Config);
    }
    assert.equal(x.f.containers.length, 8);
    assert.equal(x.f.networks.length, 8);
    for (const n of x.before.networks) {
      assert.equal(x.f.networks.find((v) => v.Name === n.Name).Id, n.Id);
    }
    assert.deepEqual(x.f.volumes, x.before.volumes);
    assert.deepEqual(
      x.events.filter((e) => e.startsWith('up:')),
      ['up:openai-egress', 'up:api', 'up:web'],
    );
    assert.ok(x.events.indexOf('ready:api') < x.events.indexOf('up:web'));
    assert.ok(!fs.existsSync(join(x.f.stand, '.operation.lock')));
  },
);

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DB = createRequire(new URL('../server/api/package.json', import.meta.url))('better-sqlite3');
const secret = 'synthetic_not_a_real_secret_0123456789';
const caps = [
  'OPENAI_REQUEST_BUDGET_MICROS',
  'OPENAI_USER_BUDGET_MICROS',
  'OPENAI_SCAN_BUDGET_MICROS',
  'LLM_QUOTA_USER_COST_USD',
  'LLM_QUOTA_SCAN_COST_USD',
];
function selection(mode = 'capped') {
  const environment = {
    LLM_PROVIDER: 'openai',
    OPENAI_ENABLED: 'true',
    OPENAI_MODEL: OPENAI_DEPLOYMENT.model,
    OPENAI_ROUTING_APPROVED: 'true',
    OPENAI_RETENTION: 'no-training',
    OPENAI_POLICY_REVISION: 'independent-v1',
    OPENAI_ACCOUNTING_REVISION: 'independent-v1',
    OPENAI_MONETARY_LIMIT: mode,
    OPENAI_INPUT_PRICE_MICROS_PER_MILLION: '1000000',
    OPENAI_OUTPUT_PRICE_MICROS_PER_MILLION: '2000000',
    OPENAI_TIMEOUT_MS: '1000',
    OPENAI_REQUEST_BYTES: '65536',
    OPENAI_RESPONSE_BYTES: '8192',
    OPENAI_INPUT_TOKENS: '4096',
    OPENAI_OUTPUT_TOKENS: '256',
    OPENAI_FINDINGS: '100',
    OPENAI_MAX_CONCURRENT: '2',
    LLM_QUOTA_ENABLED: 'true',
    LLM_QUOTA_REVISION: 'independent-v1',
    LLM_QUOTA_WINDOW: 'utc-day',
    LLM_QUOTA_MONETARY_LIMIT: mode,
    LLM_QUOTA_USER_INPUT: '100000',
    LLM_QUOTA_USER_OUTPUT: '10000',
    LLM_QUOTA_SCAN_INPUT: '100000',
    LLM_QUOTA_SCAN_OUTPUT: '10000',
    LLM_QUOTA_WARNING_PERCENT: '80',
    LLM_QUOTA_REQUEST_INPUT: '4096',
    LLM_QUOTA_OBSERVATION_TOKENS: '65536',
    LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
    LLM_QUOTA_RECEIPT_MS: '30000',
    LLM_QUOTA_REPLAY_DAYS: '7',
    LLM_QUOTA_MAX_ROWS: '100',
    LLM_QUOTA_DB_BYTES: '1048576',
    LLM_QUOTA_DISK_HEADROOM_BYTES: '134217728',
    LLM_QUOTA_BUSY_MS: '10',
    LLM_QUOTA_CLEANUP_BATCH: '10',
  };

  if (mode === 'capped') {
    Object.assign(environment, {
      OPENAI_REQUEST_BUDGET_MICROS: '100000',
      OPENAI_USER_BUDGET_MICROS: '200000',
      OPENAI_SCAN_BUDGET_MICROS: '200000',
      LLM_QUOTA_USER_COST_USD: '0.2',
      LLM_QUOTA_SCAN_COST_USD: '0.2',
    });
  }

  const openrouter = {
    version: 5,
    keyVolume: 'diplom-public-8081-llm-key-' + 'a'.repeat(32),
    timing: 'public-8081-90s-v1',
    profile: 'public-8081-remediation-4k-v1',
  };

  return {
    version: 6,
    provider: 'OpenAI',
    keyVolume: openrouter.keyVolume,
    openrouter,
    monetaryLimit: mode,
    credentialVolume: 'openai-secrets',
    environment,
  };
}

const hold = (error) => {
  assert.match(error.message, /HOLD/);
  assert.ok(!error.message.includes(secret));

  return true;
};

test('descriptor capped/uncapped is exact, explicit and secretless; no zero/stale caps', async () => {
  for (const mode of ['capped', 'uncapped']) {
    const input = selection(mode),
      valid = validateOpenAiDeployment(input);
    assert.ok(Object.isFrozen(valid.environment));
    assert.deepEqual(valid.openrouter, input.openrouter);
    let output = '';
    await normalizeOpenAiConfiguration(
      Readable.from([JSON.stringify(input)]),
      new Writable({
        write(chunk, _encoding, done) {
          output += chunk;
          done();
        },
      }),
    );
    assert.deepEqual(JSON.parse(output), valid);
    for (const name of Object.keys(input.environment)) {
      const missing = structuredClone(input);
      delete missing.environment[name];
      assert.throws(() => validateOpenAiDeployment(missing), hold);
    }
    for (const field of [
      'OPENAI_API_KEY',
      'NODE_OPTIONS',
      'OPENAI_KEY_FILE',
      'LLM_QUOTA_OBSERVATION_COST_USD',
    ]) {
      const bad = structuredClone(input);
      bad.environment[field] = secret;
      assert.throws(() => validateOpenAiDeployment(bad), hold);
    }
    for (const patch of [
      { credentialVolume: null },
      { keyVolume: null },
      { extra: 'no' },
      { monetaryLimit: undefined },
    ]) {
      assert.throws(() => validateOpenAiDeployment({ ...input, ...patch }), hold);
    }
    for (const value of ['0', '01', '+1', '1e3', ' 1', '9007199254740992']) {
      assert.throws(
        () =>
          validateOpenAiDeployment({
            ...input,
            environment: { ...input.environment, OPENAI_TIMEOUT_MS: value },
          }),
        hold,
      );
    }
  }
  for (const name of caps) {
    for (const value of ['0', '1']) {
      const input = selection('uncapped');
      input.environment[name] = value;
      assert.throws(() => validateOpenAiDeployment(input), hold);
    }
  }
  const getter = selection();
  Object.defineProperty(getter.environment, 'OPENAI_API_KEY', {
    enumerable: true,
    get() {
      assert.fail('getter evaluated');
    },
  });
  assert.throws(() => validateOpenAiDeployment(getter), hold);
  await assert.rejects(
    normalizeOpenAiConfiguration(
      Readable.from(['x'.repeat(16385)]),
      new Writable({
        write() {
          assert.fail('partial output');
        },
      }),
    ),
  );
  assert.throws(
    () =>
      validateOpenAiBuildDeployment({
        prior: selection(),
        next: {
          ...selection(),
          credentialVolume: null,
          environment: { ...selection().environment, OPENAI_ENABLED: 'false' },
        },
      }),
    hold,
  );
});

test(
  'both descriptor modes construct real server config/quota/runtime without provider dispatch',
  { timeout: 30000 },
  () => {
    const code = `import assert from 'node:assert/strict';
    import fs from 'node:fs';
    import {readOpenAiEnvironment} from './src/llm/openai-environment.ts';
    import {quotaPolicyFromEnvironment} from './src/llm/quota-policy.ts';
    import {createOpenAiRuntime} from './src/llm/provider-runtime.ts';
    import {OPENAI_PROMPTS} from './src/llm/openai-prompts.ts';
    for (const env of JSON.parse(fs.readFileSync(0, 'utf8'))) {
      const config = readOpenAiEnvironment(OPENAI_PROMPTS, env), quota = quotaPolicyFromEnvironment(env);
      assert.ok(config); assert.ok(quota);
      assert.ok(createOpenAiRuntime(config, quota, () => { throw Error('provider must not be constructed'); }));
      if (env.OPENAI_MONETARY_LIMIT === 'uncapped') {
        assert.equal(config.spending.userBudgetMicros, null); assert.equal(quota.user.costMicros, null);
        assert.equal(readOpenAiEnvironment(OPENAI_PROMPTS, {...env, OPENAI_USER_BUDGET_MICROS: '0'}), null);
        assert.equal(quotaPolicyFromEnvironment({...env, LLM_QUOTA_USER_COST_USD: '0'}), null);
      }
    }`;
    const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
      cwd: join(ROOT, 'server/api'),
      env: { PATH: process.env.PATH },
      input: JSON.stringify(['capped', 'uncapped'].map((mode) => selection(mode).environment)),
      encoding: 'utf8',
      timeout: 25000,
      maxBuffer: 1024 * 1024,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, '');
  },
);

test('quota replacement preserves unrelated legacy environment; Docker Env rejects even redacted credentials', () => {
  const old = {
    LLM_QUOTA_USER_COST_USD: '0',
    LLM_QUOTA_OBSERVATION_COST_USD: '0',
    HISTORY_REVISION: 'unchanged',
    OPENROUTER_MODEL: 'unchanged',
  };
  const env = openAiEnvironment(selection('uncapped'), old);
  assert.equal(env.HISTORY_REVISION, old.HISTORY_REVISION);
  assert.equal(env.OPENROUTER_MODEL, old.OPENROUTER_MODEL);
  for (const field of [...caps, 'LLM_QUOTA_OBSERVATION_COST_USD']) {
    assert.ok(!Object.hasOwn(env, field));
  }
  for (const value of [secret, '<redacted>', '', createHash('sha256').update(secret).digest('hex')]) {
    assert.throws(() => assertNoOpenAiDockerSecret({ Env: ['OPENAI_API_KEY=' + value] }), hold);
  }
});

test('descriptor bootstrap exports, Dockerfile public COPY delta and documented command agree', () => {
  assert.deepEqual(OPENAI_DEPLOYMENT.entrypoint, bootstrap.API_ENTRYPOINT);
  assert.deepEqual(OPENAI_DEPLOYMENT.command, bootstrap.API_COMMAND);
  assert.equal(OPENAI_DEPLOYMENT.target, bootstrap.SECRET_PATH);
  assert.equal(OPENAI_DEPLOYMENT.volumeKey, bootstrap.SECRET_VOLUME);
  const legacy = fs.readFileSync(join(ROOT, 'server/deploy/api.Dockerfile'), 'utf8');
  const dockerfile = fs.readFileSync(join(ROOT, 'server/deploy/openai-api.Dockerfile'), 'utf8');
  assert.equal(
    dockerfile,
    legacy.replace(
      'WORKDIR /app/server/api\n',
      `COPY ${bootstrap.BOOTSTRAP_SOURCE} ${bootstrap.BOOTSTRAP_SOURCE}\nWORKDIR /app/server/api\n`,
    ),
  );
  assert.doesNotMatch(dockerfile, /(?:ENV|ARG)\s+OPENAI_API_KEY|COPY\s+.*server\.env/);
  const doc = fs.readFileSync(join(ROOT, 'server/deploy/openai-deployment.md'), 'utf8');
  assert.ok(doc.includes(bootstrap.API_COMMAND.join(' ')));
  assert.ok(doc.includes(bootstrap.API_ENTRYPOINT.join(' ')));
});

test('exact eight services/eight networks; API-only readonly secret and isolated egress', () => {
  const s = selection(),
    model = expectedOpenAiConfig(ROOT, null, s);
  validateOpenAiConfig(model, ROOT, null, s);
  assert.equal(Object.keys(model.services).length, 8);
  assert.equal(Object.keys(model.networks).length, 8);
  const legacy = expectedPublicLlmConfig(ROOT, null, s.openrouter);
  for (const role of ['worker', 'auth-volume-init', 'scan-volume-init', 'egress', 'llm-egress']) {
    assert.deepEqual(model.services[role], legacy.services[role], `retained ${role} must not change`);
  }
  for (const [name, network] of Object.entries(legacy.networks)) {
    assert.deepEqual(model.networks[name], network);
  }
  for (const [name, volume] of Object.entries(legacy.volumes)) {
    assert.deepEqual(model.volumes[name], volume);
  }
  assert.deepEqual(Object.keys(model.services['openai-egress'].networks).sort(), [
    'openai_internal',
    'openai_uplink',
  ]);
  for (const [name, service] of Object.entries(model.services)) {
    const mounts = (service.volumes ?? []).filter((m) => m.target === '/run/openai-secrets');
    assert.equal(mounts.length, name === 'api' ? 1 : 0);

    if (mounts.length) {
      assert.equal(mounts[0].read_only, true);
      assert.equal(mounts[0].volume.nocopy, true);
    }

    if (!['api', 'openai-egress'].includes(name)) {
      assert.ok(!Object.hasOwn(service.networks ?? {}, 'openai_internal'));
    }
  }
  for (const mutate of [
    (m) => {
      m.services.extra = structuredClone(m.services.worker);
    },
    (m) => {
      m.networks.extra = {};
    },
    (m) => {
      m.services.worker.networks.openai_internal = null;
    },
    (m) => {
      m.services.api.networks.openai_uplink = null;
    },
    (m) => {
      m.services['openai-egress'].ports = ['8080:8080'];
    },
    (m) => {
      m.services.api.volumes.at(-1).read_only = false;
    },
    (m) => {
      m.services.api.environment.OPENAI_API_KEY = '<redacted>';
    },
    (m) => {
      m.services.api.entrypoint = ['/bin/sh'];
    },
  ]) {
    const changed = structuredClone(model);
    mutate(changed);
    assert.throws(() => validateOpenAiConfig(changed, ROOT, null, s));
  }
  const volume = {
    Name: 'openai-secrets',
    Driver: 'local',
    Scope: 'local',
    Mountpoint: '/synthetic/volume',
    Options: {},
    Labels: { 'org.diplom.openai-secret': 'v1', 'org.diplom.openai-secret.claim': 'a'.repeat(32) },
  };
  validateOpenAiVolume(volume, s);
  assert.throws(() => validateOpenAiVolume({ ...volume, Options: { device: '/foreign' } }, s), hold);
});

test('incident renderer: exact Compose core:{} represents explicit zero only at v6 config boundary', () => {
  const s = selection(),
    model = expectedOpenAiConfig(ROOT, null, s);
  model.services.api.ulimits = { core: {} };
  assert.doesNotThrow(() => validateOpenAiConfig(model, ROOT, null, s));
  for (const ulimits of [
    { core: { soft: 0 } },
    { core: { hard: 0 } },
    { core: { soft: 1, hard: 0 } },
    { core: { soft: 0, hard: 1 } },
    { core: { soft: -1, hard: -1 } },
    { core: { extra: 0 } },
    { core: {}, extra: {} },
    { core: { soft: 0, hard: 0, extra: 0 } },
    {},
    { core: null },
  ]) {
    const bad = structuredClone(model);
    bad.services.api.ulimits = ulimits;
    assert.throws(() => validateOpenAiConfig(bad, ROOT, null, s), JSON.stringify(ulimits));
  }
});

function maintenanceFixture(t, failAt, corruptAt) {
  const root = fs.mkdtempSync(join(tmpdir(), 'openai-offline-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const stores = ['auth', 'report', 'history', 'quota'].map((name) => {
    const path = join(root, name + '.sqlite'),
      db = new DB(path);
    db.exec('CREATE TABLE evidence(id INTEGER PRIMARY KEY, payload BLOB, note TEXT)');
    db.prepare('INSERT INTO evidence VALUES(?, ?, ?)').run(1, Buffer.from([0, 255, 1]), name);
    db.close();

    return path;
  });
  const resources = {
    worker: 'retained-worker-id',
    initializer: 'retained-init-id',
    registry: 'retained-registry-id',
    router: 'retained-router-id',
    env: { SCAN_JWT_SECRET: '<redacted>', HISTORY_REVISION: 'v4', OPENROUTER_MODEL: 'unchanged' },
  };
  const originalResources = structuredClone(resources),
    bytes = stores.map((path) => fs.readFileSync(path));
  const events = [];
  let state = 'NEW';
  const ops = Object.fromEntries(
    [
      'preflight',
      'intent',
      'stop',
      'drain',
      'validateBaseline',
      'candidate',
      'verifyExistingStores',
      'startRetained',
      'resumeExisting',
      'up',
      'ready',
      'publish',
      'complete',
    ].map((name) => [
      name,
      async (arg) => {
        const event = name + (typeof arg === 'string' ? ':' + arg : '');
        events.push(event);

        if (name === 'intent') {
          state = 'HOLD';
        }

        if (event === failAt) {
          throw Error('synthetic injected failure');
        }

        if (name === 'complete') {
          state = 'READY';
        }
      },
    ]),
  );
  ops.snapshot = async (phase) => {
    events.push('snapshot:' + phase);

    if ('snapshot:' + phase === failAt) {
      throw Error('synthetic snapshot failure');
    }

    if (phase === corruptAt) {
      const db = new DB(stores[3]);
      db.prepare('UPDATE evidence SET note=?').run('changed');
      db.close();
    }

    const fingerprints = stores.map((path) => {
      const db = new DB(path, { readonly: true });
      try {
        return db.prepare('SELECT id, hex(payload) AS payload, note FROM evidence ORDER BY id').all();
      } finally {
        db.close();
      }
    });

    return { core: fingerprints.slice(0, 2), llm: fingerprints.slice(2), historyVersion: 4 };
  };

  return {
    ops,
    events,
    stores,
    state: () => state,
    verify() {
      assert.deepEqual(resources, originalResources);

      if (!corruptAt) {
        stores.forEach((path, index) => assert.deepEqual(fs.readFileSync(path), bytes[index]));
      }
    },
  };
}

const sequence = [
  'preflight',
  'intent',
  'stop:web',
  'stop:api',
  'drain',
  'stop:worker',
  'snapshot:fenced',
  'validateBaseline',
  'candidate',
  'verifyExistingStores',
  'startRetained',
  'resumeExisting:llm-egress',
  'up:openai-egress',
  'resumeExisting:worker',
  'ready:worker',
  'snapshot:before-api',
  'up:api',
  'ready:api',
  'snapshot:after-api',
  'publish',
  'up:web',
  'ready:web',
  'complete',
];

test('guarded sequence preserves four real temp SQLite stores; retained resources unchanged, web last', async (t) => {
  const f = maintenanceFixture(t);
  assert.deepEqual(await executeOpenAiMaintenance(f.ops), {
    outcome: 'ready',
    generationVerified: false,
    historyMigrated: false,
  });
  assert.deepEqual(f.events, sequence);
  assert.equal(f.state(), 'READY');
  f.verify();
});
for (const failAt of sequence.slice(2)) {
  test(`fatal ${failAt}: HOLD, no retry or later step`, async (t) => {
    const f = maintenanceFixture(t, failAt);
    await assert.rejects(executeOpenAiMaintenance(f.ops));
    assert.deepEqual(f.events, sequence.slice(0, sequence.indexOf(failAt) + 1));
    assert.equal(f.state(), 'HOLD');
    f.verify();
  });
}
for (const phase of ['before-api', 'after-api']) {
  test(`store mutation at ${phase} refuses publication and leaves HOLD`, async (t) => {
    const f = maintenanceFixture(t, undefined, phase);
    await assert.rejects(executeOpenAiMaintenance(f.ops), {
      message: 'PUBLIC LLM integration refused; details withheld.',
    });
    assert.ok(!f.events.includes('publish'));
    assert.ok(!f.events.includes('up:web'));
    assert.equal(f.state(), 'HOLD');
    f.verify();
  });
}

for (const baseline of [
  { core: {}, llm: null, historyVersion: 4 },
  { core: {}, llm: {}, historyVersion: 3 },
]) {
  test(`maintenance refuses missing stores or stale history v${baseline.historyVersion} before candidate`, async (t) => {
    const f = maintenanceFixture(t);
    f.ops.snapshot = async () => baseline;
    await assert.rejects(executeOpenAiMaintenance(f.ops), {
      message: 'PUBLIC LLM integration refused; details withheld.',
    });
    assert.ok(!f.events.includes('candidate'));
    assert.ok(!f.events.includes('publish'));
    assert.equal(f.state(), 'HOLD');
    f.verify();
  });
}

test(
  'config CLI rejects malformed/secret-bearing input with finite output and no echo/hash',
  { timeout: 10000 },
  () => {
    for (const input of [
      secret,
      JSON.stringify({ ...selection(), secret }),
      JSON.stringify({ ...selection(), environment: { ...selection().environment, OPENAI_API_KEY: secret } }),
    ]) {
      const result = spawnSync(process.execPath, ['scripts/public-openai-config.mjs'], {
        cwd: ROOT,
        env: {},
        input,
        encoding: 'utf8',
        timeout: 3000,
        maxBuffer: 16384,
      });
      assert.equal(result.status, 1);
      assert.equal(result.stdout, '');
      assert.equal(result.stderr, 'OPENAI_CONFIG_REJECTED\n');
      assert.ok(!(result.stdout + result.stderr).includes(createHash('sha256').update(secret).digest('hex')));
    }
  },
);

test('bootstrap injects secret only into fixed execve environment, clears ambient key and rejects overrides', () => {
  let calls = 0;
  const env = { OPENAI_ENABLED: 'true', OPENAI_API_KEY: 'ambient_forbidden', SAFE: 'preserved' };
  const options = {
    argv: [...bootstrap.API_COMMAND],
    env,
    cwd: bootstrap.API_WORKDIR,
    executable: bootstrap.API_EXECUTABLE,
    uid: 65532,
    gid: 65532,
    readKey: () => secret,
    exec: (path, argv, childEnv) => {
      calls++;
      assert.equal(path, bootstrap.API_EXECUTABLE);
      assert.deepEqual(argv, [path, ...bootstrap.API_COMMAND.slice(1)]);
      assert.equal(childEnv.OPENAI_API_KEY, secret);
      assert.equal(childEnv.OPENAI_ENABLED, 'true');
      assert.ok(!argv.join(' ').includes(secret));
      throw Error(secret);
    },
  };
  assert.throws(
    () => bootstrap.bootstrap(options),
    (error) => error.code === 'E_EXEC' && !String(error).includes(secret),
  );
  assert.equal(calls, 1);
  assert.ok(!Object.hasOwn(env, 'OPENAI_API_KEY'));
  for (const patch of [
    { argv: ['sh', '-c', 'echo bad'] },
    { cwd: '/' },
    { uid: 0 },
    { executable: '/bin/node' },
    { env: { NODE_OPTIONS: '--inspect', OPENAI_API_KEY: secret } },
    { readKey: () => '' },
  ]) {
    assert.throws(() =>
      bootstrap.bootstrap({ ...options, exec: () => assert.fail('unexpected exec'), ...patch }),
    );
  }
});

// Only explicit public source paths are copied; no operator state, dependencies or dotenv.
function copyQualificationSources(root) {
  const files = [
    ...PUBLIC_LLM_EXECUTION_MODULES,
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'index.html',
    'admin.html',
    'vite.config.ts',
    'tsconfig.json',
    '.gitignore',
    '.dockerignore',
    'server/api/package.json',
    'server/api/tsconfig.json',
    'server/deploy/trust/db-signing-key.pub.pem',
    'server/deploy/compose.public-images.yaml',
    'server/deploy/compose.public-llm.yaml',
    'server/deploy/public-stand.Dockerfile',
    'server/deploy/public-stand.nginx.conf',
    'server/deploy/api.Dockerfile',
    'server/deploy/worker.Dockerfile',
    'server/deploy/gateway/Dockerfile',
    'server/deploy/gateway/proxy.py',
    'server/deploy/gateway/openrouter.Dockerfile',
    'server/deploy/gateway/openrouter.py',
    'server/deploy/gateway/openai.Dockerfile',
    'server/deploy/gateway/openai.py',
    'server/deploy/openai-api.Dockerfile',
    'server/deploy/openai-secret-bootstrap.mjs',
    'server/deploy/openai-secret-init.py',
    'scripts/openai-secret-provision.py',
    'scripts/public-llm-config.py',
    'scripts/public-openai-descriptor.mjs',
    'scripts/public-openai-deployment.mjs',
    'scripts/public-openai-config.mjs',
    'scripts/public-openai-prebuild-restore.mjs',
  ];
  for (const file of new Set(files)) {
    fs.mkdirSync(dirname(join(root, file)), { recursive: true, mode: 0o700 });
    fs.copyFileSync(join(ROOT, file), join(root, file));
  }
  for (const directory of ['src', 'public', 'server/api/src', 'server/runtime/src']) {
    fs.mkdirSync(join(root, directory), { recursive: true, mode: 0o700 });
  }
}

function temporaryRoot(t) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'openai-p2-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  return root;
}

for (const path of [
  'scripts/public-image-stand-profile.mjs',
  'scripts/public-cve-provision.mjs',
  'server/deploy/trust/fetch-db-layer.mjs',
]) {
  test(`P2 #2 v6 source fence detects transitive execution tamper: ${path}`, (t) => {
    const root = temporaryRoot(t);
    copyQualificationSources(root);
    const frozen = [...PUBLIC_LLM_EXECUTION_MODULES];
    assert.ok(
      !frozen.some((name) => name.startsWith('scripts/public-openai-')),
      'historical recovery must not gain v6 loader authority',
    );
    const closure = capturePublicLlmExecutionClosure(root);
    assert.ok(
      closure.manifest.modules.includes(path),
      'fixture must exercise an actual transitive dependency',
    );
    const source = capturePublicLlmSource(root, { openai: true });
    fs.appendFileSync(join(root, path), '\n// independent transitive tamper\n');
    assert.throws(() => source.verify(), 'v6 source fence must bind the whole first-party execution closure');
    assert.deepEqual(PUBLIC_LLM_EXECUTION_MODULES, frozen, 'do not widen frozen historical authority');
  });
}

function earlyCoordinatorFixture(t) {
  const f = baseEngineFixture(t);
  copyQualificationSources(f.root);
  const home = temporaryRoot(t),
    settingsPath = join(home, '.local/state/diplom-public-images/llm');
  fs.mkdirSync(settingsPath, { recursive: true, mode: 0o700 });
  fs.writeFileSync(
    join(settingsPath, 'llm.env'),
    Object.entries(PUBLIC_LLM_ENV)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n') + '\n',
    { mode: 0o600 },
  );
  const s = selection();
  s.openrouter = { version: 1, keyVolume: null };
  s.keyVolume = null;
  s.credentialVolume = null;
  s.environment.OPENAI_ENABLED = 'false';
  fs.writeFileSync(join(settingsPath, 'openai-deployment.json'), JSON.stringify(s), { mode: 0o600 });
  fs.writeFileSync(join(f.stand, 'llm-profile.json'), JSON.stringify(s.openrouter), { mode: 0o600 });
  fs.writeFileSync(
    join(f.stand, 'compose.llm-env.json'),
    JSON.stringify(publicLlmEnvironmentOverlay(s.openrouter)),
    { mode: 0o600 },
  );
  const calls = [],
    diagnostics = [];

  return {
    f,
    home,
    settingsPath,
    s,
    calls,
    diagnostics,
    options: {
      root: f.root,
      home,
      Database: DB,
      ambient: {},
      checkSource: async () => ({ openai: true, typescript: true, bundle: true }),
      run: async (args) => {
        calls.push([...args]);
        throw Error('synthetic engine boundary reached');
      },
      request: () => assert.fail('network forbidden'),
      log: () => {},
      onDiagnostic: (value) => diagnostics.push(value),
    },
  };
}

const upOpenAi = ['up-openai', '--ack-public-maintenance', '--build', '--ack-openai-extension'];

test(
  'P2 #4 fixture control reaches real coordinator engine boundary without a race',
  { timeout: 15000 },
  async (t) => {
    const x = earlyCoordinatorFixture(t);
    capturePublicLlmSource(x.f.root, { openai: true }).verify();
    await assert.rejects(publicLlmStand(upOpenAi, x.options));
    assert.equal(x.calls.length, 1, JSON.stringify(x.diagnostics));
    assert.ok(!fs.existsSync(join(x.f.stand, '.operation.lock')), 'pre-mutation failure releases lock');
  },
);
for (const name of ['profile.json', 'llm-profile.json', 'scan-jwt']) {
  test(
    `P2 #4 real coordinator refuses ${name} replaced after value read but before later fences`,
    { timeout: 15000 },
    async (t) => {
      const x = earlyCoordinatorFixture(t),
        target = join(x.f.stand, name),
        originalOpen = fsDefault.openSync,
        originalClose = fsDefault.closeSync;
      let watched,
        injected = false;
      const openMock = t.mock.method(fsDefault, 'openSync', (...args) => {
        const fd = originalOpen(...args);

        if (args[0] === target && !injected) {
          watched = fd;
        }

        return fd;
      });
      const closeMock = t.mock.method(fsDefault, 'closeSync', (fd) => {
        originalClose(fd);

        if (fd === watched && !injected) {
          injected = true;
          watched = undefined;
          const old = fsDefault.readFileSync(target, 'utf8');
          fsDefault.writeFileSync(target, name === 'scan-jwt' ? 'cd'.repeat(48) : old + '\n');
        }
      });
      syncBuiltinESMExports();
      try {
        await assert.rejects(publicLlmStand(upOpenAi, x.options));
        assert.ok(injected, 'must hit the actual read-close boundary');
        assert.equal(x.calls.length, 0, 'stale parsed authority must refuse before Docker');
        assert.ok(!fs.existsSync(join(x.f.stand, '.operation.lock')), 'no mutation intent: release lock');
      } finally {
        openMock.mock.restore();
        closeMock.mock.restore();
        syncBuiltinESMExports();
      }
    },
  );
}

test(
  'real v6 coordinator uncertain schema-helper submission persists HOLD and retained resource IDs; retry refuses',
  { timeout: 20000 },
  async (t) => {
    const x = earlyCoordinatorFixture(t),
      f = x.f;
    const api = f.containers.find((c) => c.Name.endsWith('-api-1'));
    const profile = JSON.parse(fs.readFileSync(join(f.stand, 'profile.json')));
    const cve = {
      ...profile.cve,
      releaseHostDir: api.Mounts.find((m) => m.Destination === '/opt/release').Source,
      publicKeyPath: api.Mounts.find((m) => m.Destination === '/opt/local-db-trust/public.pem').Source,
    };
    const model = expectedPublicLlmConfig(f.root, cve, x.s.openrouter);
    f.images['llm-egress'] = structuredClone(f.images.egress);
    Object.assign(f.images['llm-egress'], {
      Id: 'sha256:' + 'e'.repeat(64),
      RepoTags: [`${PROJECT}-llm-egress:local`],
    });
    f.images['llm-egress'].Config.Cmd = ['python', '-I', 'openrouter.py'];
    f.containers = Object.entries(model.services).map(([name, spec], index) => {
      const c = f.makeContainer(name, spec, index);

      if (name === 'llm-egress') {
        c.Config.Env = [...f.images[name].Config.Env];
      }

      const command = [...(c.Config.Entrypoint ?? []), ...c.Config.Cmd];
      c.Path = command[0];
      c.Args = command.slice(1);
      for (const mount of c.Mounts.filter((m) => m.Type === 'volume')) {
        mount.Driver = 'local';
        mount.Source = `/fixture/volumes/${mount.Name}`;
      }

      return c;
    });
    f.networks = Object.values(model.networks).map((n) => ({
      Name: n.name,
      Id: createHash('sha256').update(n.name).digest('hex'),
      Driver: 'bridge',
      Labels: { [LABEL]: 'v1', 'com.docker.compose.project': PROJECT },
      Internal: Boolean(n.internal),
      Options: null,
      Containers: {},
    }));
    f.attachments();
    fs.writeFileSync(
      join(f.stand, 'compose.images.json'),
      JSON.stringify({
        services: Object.fromEntries(
          Object.entries(f.images).map(([name, image]) => [name, { image: image.Id }]),
        ),
      }),
    );
    const before = structuredClone({ containers: f.containers, networks: f.networks, volumes: f.volumes });
    const calls = [],
      diagnostics = [];
    let submissions = 0;
    const options = {
      ...x.options,
      onDiagnostic: (value) => diagnostics.push(value),
      run: async (args, opts) => {
        calls.push([...args]);

        if (args[0] === 'context') {
          return JSON.stringify(f.endpoint);
        }

        if (args[0] === 'create') {
          submissions++;
          throw Error('synthetic uncertain submission');
        }

        if (args[0] === 'image' && args[1] === 'ls') {
          return Object.values(f.images)
            .flatMap((image) => image.RepoTags)
            .join('\n');
        }

        if (
          args[0] === 'container' &&
          args[1] === 'ls' &&
          args[args.indexOf('--format') + 1]?.startsWith('{{.ID}}\t')
        ) {
          return f.containers.map((c) => `${c.Id}\t${c.Name.slice(1)}\t${PROJECT}`).join('\n');
        }

        return f.docker(args, opts);
      },
    };
    await assert.rejects(publicLlmStand(upOpenAi, options));
    assert.equal(submissions, 1, JSON.stringify(diagnostics));
    const lock = join(f.stand, '.operation.lock');
    assert.ok(fs.existsSync(lock));
    const entries = fs.readdirSync(lock).sort();
    assert.ok(
      entries.includes('helper-schema-preflight-submission.json'),
      'uncertain create must retain durable intent',
    );
    const intent = fs.readFileSync(join(lock, 'helper-schema-preflight-submission.json'));
    assert.deepEqual({ containers: f.containers, networks: f.networks, volumes: f.volumes }, before);
    assert.ok(
      !calls.some(
        (args) => args[0] === 'compose' || (args[0] === 'container' && ['stop', 'start'].includes(args[1])),
      ),
    );
    const count = calls.length;
    await assert.rejects(publicLlmStand(upOpenAi, options));
    assert.equal(calls.length, count, 'a held operation must refuse before any engine retry');
    assert.deepEqual(fs.readdirSync(lock).sort(), entries);
    assert.deepEqual(fs.readFileSync(join(lock, 'helper-schema-preflight-submission.json')), intent);
  },
);

const infraAuthEnvironment = Object.freeze({
  AUTH_ORIGIN: 'http://127.0.0.1:8081',
  AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
  SCAN_BROWSER_ALLOWED_USER_IDS: '',
  SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'true',
});
function actualAuthConstructor(root, path, environment = infraAuthEnvironment) {
  const code = `import fs from 'node:fs';const x=JSON.parse(fs.readFileSync(0,'utf8'));
    Object.assign(process.env,x.environment,{AUTH_DB_PATH:x.path});
    const {AuthStore}=await import('./src/auth/auth.store.ts');const store=new AuthStore();
    try{store.assertAvailable();}finally{store.onModuleDestroy();}`;
  const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
    cwd: join(root, 'server/api'),
    env: { PATH: process.env.PATH },
    input: JSON.stringify({ path, environment }),
    timeout: 10000,
    maxBuffer: 65536,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.equal(result.error, undefined);
}

function authRows(path) {
  const db = new DB(path, { readonly: true });
  try {
    return Object.fromEntries(
      ['users', 'sessions', 'auth_attempts', 'trusted_sessions', 'browser_access', 'evidence'].map((name) => [
        name,
        db.prepare(`SELECT rowid,* FROM ${name} ORDER BY rowid`).safeIntegers().raw().all(),
      ]),
    );
  } finally {
    db.close();
  }
}

function existingFourStores(t, { ledgerMiB = 0, ledgerBytes = null, authA2 = false } = {}) {
  const root = temporaryRoot(t);
  const paths = Object.fromEntries(
    ['auth', 'report', 'history', 'quota'].map((name) => [
      name,
      join(
        root,
        {
          auth: 'auth.sqlite',
          report: 'ledger.sqlite',
          history: 'llm-history.sqlite',
          quota: 'llm-usage.sqlite',
        }[name],
      ),
    ]),
  );
  for (const kind of ['auth', 'report']) {
    const db = new DB(paths[kind]);

    if (kind === 'report' && ledgerBytes !== null) {
      db.pragma('auto_vacuum = FULL');
    }

    db.exec('CREATE TABLE evidence(id INTEGER PRIMARY KEY, value BLOB) STRICT');
    db.prepare('INSERT INTO evidence VALUES(1, ?)').run(Buffer.from([0, 1, 255]));

    if (kind === 'auth') {
      db.close();
      actualAuthConstructor(ROOT, paths.auth);
      const auth = new DB(paths.auth);
      auth.pragma('foreign_keys=ON');
      for (let i = 1; i <= 2; i++) {
        const id = String(i).repeat(32),
          token = String(i).repeat(64);
        auth
          .prepare('INSERT INTO users VALUES(?,?,?,?)')
          .run(id, `synthetic-${i}@example.invalid`, 'f'.repeat(32), Buffer.alloc(64, i));
        auth.prepare('INSERT INTO user_auth_state VALUES(?,1)').run(id);
        auth
          .prepare('INSERT INTO sessions VALUES(?,?,?,?)')
          .run(token, id, 4102444800000, i === 2 ? 123 : null);
        auth
          .prepare('INSERT INTO trusted_sessions VALUES(?,?,?)')
          .run(token, String(i + 2).repeat(32), i + 4);
      }
      auth.prepare('INSERT INTO auth_attempts VALUES(?,?,?)').run('a'.repeat(64), 2, 4102444800000);

      if (authA2) {
        auth.exec('DROP TABLE password_resets; DROP TABLE user_auth_state;');
      }

      auth.close();
      fs.chmodSync(paths.auth, 0o600);
      continue;
    } else {
      db.exec(
        "CREATE TABLE scans(state TEXT); CREATE TABLE outbox(delivered_at TEXT); CREATE TABLE reports(n INTEGER,b BLOB); INSERT INTO reports VALUES(9007199254740993,X'000102'); PRAGMA user_version=15;",
      );
      const insert = db.prepare('INSERT INTO reports VALUES(?,zeroblob(?))');
      const blocks = ledgerBytes === null ? ledgerMiB : Math.max(0, Math.floor(ledgerBytes / 1024 ** 2) - 1);
      db.transaction(() => {
        for (let n = 0; n < blocks; n++) {
          insert.run(n + 1, 1024 ** 2);
        }
      })();

      if (ledgerBytes !== null) {
        assert.ok(Number.isInteger(ledgerBytes / 4096));
        const base = Number(db.pragma('page_count', { simple: true })) * 4096;
        insert.run(-1, 0);
        const resize = db.prepare('UPDATE reports SET b=zeroblob(?) WHERE n=-1');
        let low = 0,
          high = ledgerBytes - base + 65536,
          found = false;
        while (low <= high) {
          const length = Math.floor((low + high) / 2);
          resize.run(length);
          const bytes = Number(db.pragma('page_count', { simple: true })) * 4096;

          if (bytes === ledgerBytes) {
            found = true;
            break;
          }

          if (bytes < ledgerBytes) {
            low = length + 1;
          } else {
            high = length - 1;
          }
        }
        assert.ok(found, 'construct an exact-size valid SQLite DB, never fake a manifest size');
      }
    }

    db.close();
    fs.chmodSync(paths[kind], 0o600);
  }
  const code = `import fs from 'node:fs';
    import {HistoryStore} from './src/llm/history-store.ts';
    import {QuotaLedger} from './src/llm/quota-ledger.ts';
    import {quotaPolicyFromEnvironment} from './src/llm/quota-policy.ts';
    const {paths,env}=JSON.parse(fs.readFileSync(0,'utf8'));
    const history=new HistoryStore(paths.history,true); history.close();
    const policy=quotaPolicyFromEnvironment(env); if(!policy)throw Error('invalid seed policy');
    const ledger=new QuotaLedger(paths.quota,policy,Date.now,true);
    for(let n=0;n<2;n++)ledger.reserve({subject:'synthetic-user-'+n,scanId:'synthetic-scan-'+n,
      reportVersion:'a'.repeat(64),policyVersion:'b'.repeat(64),requestHash:'c'.repeat(64)}, {input:1,output:1,costMicros:0});
    ledger.close();`;
  const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
    cwd: join(ROOT, 'server/api'),
    env: { PATH: process.env.PATH },
    input: JSON.stringify({ paths, env: PUBLIC_LLM_REPORT4K_ENV }),
    encoding: 'utf8',
    timeout: 20000,
    maxBuffer: 65536,
  });
  assert.equal(result.status, 0, result.stderr);
  const db = new DB(paths.quota, { readonly: true });
  try {
    assert.equal(db.prepare('SELECT count(*) AS n FROM quota_attempt').get().n, 2);
  } finally {
    db.close();
  }
  const bytes = Object.fromEntries(
    Object.entries(paths).map(([name, path]) => [name, fs.readFileSync(path)]),
  );

  return {
    paths,
    verify() {
      for (const [name, path] of Object.entries(paths)) {
        assert.deepEqual(fs.readFileSync(path), bytes[name], name + ' must remain byte-identical');
      }
    },
  };
}

for (const mode of ['capped', 'uncapped']) {
  test(
    `P2 #1 ${mode}: maxRows=2 with two existing attempts refuses actual quota constructor on snapshot`,
    { timeout: 40000 },
    (t) => {
      const stores = existingFourStores(t),
        next = selection(mode);
      next.environment.LLM_QUOTA_MAX_ROWS = '2';
      validateOpenAiDeployment(next);
      assert.throws(
        () => checkOpenAiQuotaSnapshot(ROOT, { selection: next, snapshotPath: stores.paths.quota }),
        /quota snapshot incompatible\/HOLD/,
      );
      stores.verify();
      next.environment.LLM_QUOTA_MAX_ROWS = '3';
      assert.deepEqual(
        checkOpenAiQuotaSnapshot(ROOT, { selection: next, snapshotPath: stores.paths.quota }),
        { compatible: true },
      );
      stores.verify();
    },
  );
}

test(
  'P2 #2 real coordinator refuses transitive source mutation during async qualification before Docker',
  { timeout: 15000 },
  async (t) => {
    const x = earlyCoordinatorFixture(t);
    let qualified = false;
    x.options.checkSource = async () => {
      qualified = true;
      fs.appendFileSync(
        join(x.f.root, 'scripts/public-cve-provision.mjs'),
        '\n// changed during qualification\n',
      );

      return { openai: true, typescript: true, bundle: true };
    };
    await assert.rejects(publicLlmStand(upOpenAi, x.options));
    assert.ok(qualified);
    assert.equal(x.calls.length, 0);
    assert.ok(
      !fs.existsSync(join(x.f.stand, '.operation.lock')),
      'refusal before mutation intent releases lock',
    );
  },
);

for (const edge of [
  "export { unsafe } from './independent-not-approved.mjs';",
  "const name='./public-image-stand-profile.mjs'; import(name);",
]) {
  test(`P2 #2 v6 execution walker refuses undeclared/computed edge without executing it: ${edge}`, (t) => {
    const root = temporaryRoot(t);
    copyQualificationSources(root);
    fs.appendFileSync(join(root, 'scripts/public-cve-provision.mjs'), '\n' + edge + '\n');
    fs.writeFileSync(
      join(root, 'scripts/independent-not-approved.mjs'),
      'globalThis.INDEPENDENT_UNAPPROVED_EXECUTED = true; export const unsafe=1;',
    );
    assert.throws(() => capturePublicLlmSource(root, { openai: true }));
    assert.equal(globalThis.INDEPENDENT_UNAPPROVED_EXECUTED, undefined);
  });
}

function overlayWorkerProbe(code) {
  const source = fs.readFileSync(join(ROOT, 'scripts/public-llm-stand.mjs'), 'utf8');
  const match = source.match(
    /const workerProbe = name === 'worker' && settings\.selection\.operations \? `([\s\S]*?)` : '';/,
  );
  assert.ok(match, 'fixed v2 worker probe must be present');

  return code === match[1] + PUBLIC_READY_PROBE;
}

// Stateful fake daemon; production coordinator, validators, helper programs,
// export/transfer, SQLite fingerprints and quota compatibility checker stay real.
function fullV6Engine(
  t,
  {
    failBuild = false,
    maxRows = '100',
    prebuildHold = false,
    priorV5 = false,
    ledgerMiB = 0,
    ledgerBytes = null,
    authA2 = false,
    priorV6 = false,
  } = {},
) {
  const x = earlyCoordinatorFixture(t),
    f = x.f,
    stores = existingFourStores(t, { ledgerMiB, ledgerBytes, authA2 });

  if (priorV5) {
    x.s.openrouter = selection().openrouter;
    x.s.keyVolume = x.s.openrouter.keyVolume;
    fs.writeFileSync(
      join(x.settingsPath, 'llm.env'),
      Object.entries(PUBLIC_LLM_REPORT4K_ENV)
        .map(([key, value]) => `${key}=${value}`)
        .join('\n') + '\n',
    );
    fs.writeFileSync(
      join(x.settingsPath, 'key-volume.json'),
      JSON.stringify({
        version: 1,
        volume: x.s.keyVolume,
        uid: 65532,
        gid: 65532,
        fileMode: '0400',
        directoryMode: '0500',
        target: '/run/secrets/public_openrouter_key',
        initializerImage: 'sha256:' + 'b'.repeat(64),
      }),
      { mode: 0o600 },
    );
    fs.writeFileSync(join(f.stand, 'llm-profile.json'), JSON.stringify(x.s.openrouter));
    fs.writeFileSync(
      join(f.stand, 'compose.llm-env.json'),
      JSON.stringify(publicLlmEnvironmentOverlay(x.s.openrouter)),
    );
  }

  for (const directory of ['server/api/src', 'server/runtime/src']) {
    fs.cpSync(join(ROOT, directory), join(f.root, directory), { recursive: true });
  }
  fs.symlinkSync(join(ROOT, 'node_modules'), join(f.root, 'node_modules'), 'dir');
  fs.symlinkSync(join(ROOT, 'server/api/node_modules'), join(f.root, 'server/api/node_modules'), 'dir');
  x.s.credentialVolume = 'openai-secrets';
  x.s.environment.OPENAI_ENABLED = 'true';
  x.s.environment.LLM_QUOTA_MAX_ROWS = maxRows;
  fs.writeFileSync(join(x.settingsPath, 'openai-deployment.json'), JSON.stringify(x.s));
  const baseApi = f.containers.find((c) => c.Name.endsWith('-api-1'));
  const profile = JSON.parse(fs.readFileSync(join(f.stand, 'profile.json')));
  const cve = {
    ...profile.cve,
    releaseHostDir: baseApi.Mounts.find((m) => m.Destination === '/opt/release').Source,
    publicKeyPath: baseApi.Mounts.find((m) => m.Destination === '/opt/local-db-trust/public.pem').Source,
  };
  let priorModel = expectedPublicLlmConfig(f.root, cve, x.s.openrouter);
  f.images['llm-egress'] = structuredClone(f.images.egress);
  Object.assign(f.images['llm-egress'], {
    Id: 'sha256:' + 'e'.repeat(64),
    RepoTags: [`${PROJECT}-llm-egress:local`],
  });
  f.images['llm-egress'].Config.Cmd = ['python', '-I', 'openrouter.py'];

  if (priorV6) {
    f.images['openai-egress'] = structuredClone(f.images.egress);
    Object.assign(f.images['openai-egress'], {
      Id: 'sha256:' + 'd'.repeat(64),
      RepoTags: [`${PROJECT}-openai-egress:local`],
    });
    f.images['openai-egress'].Config.Cmd = [...OPENAI_DEPLOYMENT.gatewayCommand];
    priorModel = expectedOpenAiConfig(f.root, cve, x.s);
    fs.writeFileSync(join(f.stand, 'llm-profile.json'), JSON.stringify(validateOpenAiDeployment(x.s)));
    fs.writeFileSync(join(f.stand, 'compose.llm-env.json'), JSON.stringify(openAiEnvironmentOverlay(x.s)));
  }

  if (priorV5) {
    f.volumes.push({
      Name: x.s.keyVolume,
      Driver: 'local',
      Scope: 'local',
      Mountpoint: `/fixture/volumes/${x.s.keyVolume}`,
      Options: null,
      Labels: { 'diplom.public-llm': 'key-v1' },
    });
  }

  const allImages = new Map(Object.values(f.images).map((image) => [image.Id, structuredClone(image)]));
  const helpers = new Map(),
    events = [],
    calls = [],
    diagnostics = [],
    logs = [];
  let generation = 0,
    clock = 0;
  const timestamp = () => new Date(Date.UTC(2026, 10, 1, 0, 0, ++clock)).toISOString();
  const materialize = (name, spec, image) => {
    const previous = f.images[name];
    f.images[name] = image;
    const c = f.makeContainer(name, spec, 8, ++generation);
    f.images[name] = previous;
    c.Config.Entrypoint = spec.entrypoint ?? c.Config.Entrypoint;

    if (name.endsWith('egress')) {
      c.Config.Env = [...image.Config.Env];
    }

    const command = [...(c.Config.Entrypoint ?? []), ...c.Config.Cmd];
    c.Path = command[0];
    c.Args = command.slice(1);

    if (spec.ulimits) {
      c.HostConfig.Ulimits = [{ Name: 'core', Soft: 0, Hard: 0 }];
    }

    if (spec.logging) {
      c.HostConfig.LogConfig = { Type: spec.logging.driver, Config: structuredClone(spec.logging.options) };
    }

    for (const mount of c.Mounts.filter((m) => m.Type === 'volume')) {
      const declaration = c.HostConfig.Mounts.find((m) => m.Target === mount.Destination);

      if (mount.Destination === '/run/openai-secrets' || mount.Destination === '/run/secrets') {
        const volume = mount.Destination === '/run/secrets' ? x.s.keyVolume : 'openai-secrets';
        declaration.Source = volume;
        declaration.VolumeOptions = { NoCopy: true };
        mount.Name = volume;
      }

      mount.Driver = 'local';
      mount.Source = `/fixture/volumes/${mount.Name}`;
    }

    if (name.endsWith('volume-init')) {
      c.State.FinishedAt = timestamp();
    }

    return c;
  };
  f.containers = Object.entries(priorModel.services).map(([name, spec]) =>
    materialize(name, spec, f.images[name]),
  );
  f.networks = Object.values(priorModel.networks).map((n) => ({
    Name: n.name,
    Id: createHash('sha256').update(n.name).digest('hex'),
    Driver: 'bridge',
    Labels: { [LABEL]: 'v1', 'com.docker.compose.project': PROJECT },
    Internal: Boolean(n.internal),
    Options: null,
    Containers: {},
  }));
  f.volumes.push({
    Name: 'openai-secrets',
    Driver: 'local',
    Scope: 'local',
    Mountpoint: '/fixture/volumes/openai-secrets',
    Options: null,
    Labels: { 'org.diplom.openai-secret': 'v1', 'org.diplom.openai-secret.claim': 'f'.repeat(32) },
  });
  f.attachments();
  fs.writeFileSync(
    join(f.stand, 'compose.images.json'),
    JSON.stringify({
      services: Object.fromEntries(
        Object.entries(f.images).map(([name, image]) => [name, { image: image.Id }]),
      ),
    }),
  );
  const before = structuredClone({ containers: f.containers, networks: f.networks, volumes: f.volumes });
  const originalState = Object.fromEntries(
    [
      'profile.json',
      'scan-jwt',
      'compose.cve.json',
      'llm-profile.json',
      'compose.llm-env.json',
      'compose.images.json',
    ].map((name) => [name, fs.readFileSync(join(f.stand, name))]),
  );
  const native = (program, backup) => {
    assert.ok(
      [
        PUBLIC_LLM_SCHEMA_PREFLIGHT_PROGRAM,
        PUBLIC_AUTH_SCHEMA_PREFLIGHT_PROGRAM,
        PUBLIC_LLM_CURRENT_BACKUP_PROGRAM,
      ].includes(program),
      'no writable initialize/migration helper',
    );
    const code = program
      .replaceAll('/auth/', dirname(stores.paths.auth) + '/')
      .replaceAll("'/auth'", JSON.stringify(dirname(stores.paths.auth)))
      .replaceAll('/data/', dirname(stores.paths.report) + '/')
      .replaceAll('/backup', backup)
      .replace("process.on('SIGTERM',()=>process.exit(0));", '')
      .replace('setTimeout(()=>process.exit(73),300000);', '');
    const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
      cwd: join(ROOT, 'server/api'),
      env: { TMPDIR: backup },
      encoding: 'utf8',
      timeout: 20000,
      maxBuffer: 65536,
    });
    assert.equal(result.status, 0, `native helper failed: ${result.stderr}`);
  };
  const run = async (args, opts) => {
    calls.push(args);
    assert.ok(!args.some((value) => /dip-local-full|\.local-auth/.test(value)));

    if (args[0] === 'context') {
      return JSON.stringify(f.endpoint);
    }

    if (args[0] === 'info') {
      return JSON.stringify('synthetic-reviewed-daemon');
    }

    assert.equal(opts.env.DOCKER_HOST, f.endpoint);
    assert.ok(opts.timeout > 0 && opts.timeout <= 600000);

    if (
      ['container', 'image', 'network', 'volume'].includes(args[0]) &&
      args[1] === 'inspect' &&
      args.length > 3
    ) {
      const refs = args.slice(2);
      assert.ok(
        refs.every((ref) => !ref.startsWith('-')),
        'unsupported batch inspect flags',
      );
      const rows = refs.map((ref) =>
        args[0] === 'image'
          ? (allImages.get(ref) ?? [...allImages.values()].find((image) => image.RepoTags.includes(ref)))
          : f[args[0] + 's'].find((item) => item.Id === ref || item.Name === ref || item.Name === '/' + ref),
      );
      assert.ok(rows.every(Boolean), 'every requested batch identity must exist');

      return JSON.stringify(rows); // Docker inspect emits one ordered row per requested reference.
    }

    if (args[0] === 'compose') {
      const files = args.filter((_, index) => args[index - 1] === '-f');
      const overlay = JSON.parse(
        fs.readFileSync(files.find((path) => path.endsWith('compose.llm-env.json'))),
      );
      const isOpenAi = overlay.services.api.environment.LLM_PROVIDER === 'openai';
      const selected = {
        ...x.s,
        ...(overlay.services.egress?.logging ? { operations: PUBLIC_IMAGE_OPERATIONS } : {}),
      };
      const model = isOpenAi
        ? expectedOpenAiConfig(f.root, cve, selected)
        : expectedPublicLlmConfig(f.root, cve, x.s.openrouter);
      const pins = files.find((path) => path.endsWith('compose.images.json'));

      if (pins) {
        for (const [name, row] of Object.entries(JSON.parse(fs.readFileSync(pins)).services)) {
          model.services[name].image = row.image;
        }
      }

      if (args.includes('config')) {
        // Compose omits zero-valued scalar members, but actual HostConfig must retain both zeros.
        if (isOpenAi) {
          model.services.api.ulimits = prebuildHold ? { core: { soft: 1, hard: 0 } } : { core: {} };
        }

        return JSON.stringify(model);
      }

      if (args.includes('build')) {
        const name = args.at(-1);
        assert.ok(['api', 'web', 'openai-egress', 'worker', 'egress'].includes(name));
        events.push('build:' + name);
        assert.ok(
          f.containers
            .filter((c) => ['api', 'web', 'worker'].includes(c.Config.Labels['com.docker.compose.service']))
            .every((c) => !c.State.Running),
        );

        if (failBuild && name === 'web') {
          throw Error('synthetic candidate build failure');
        }

        const image = structuredClone(f.images[name === 'openai-egress' ? 'egress' : name]);

        if (name === 'openai-egress') {
          image.Config.Cmd = [...OPENAI_DEPLOYMENT.gatewayCommand];
        }

        image.Id =
          'sha256:' +
          createHash('sha256')
            .update('candidate-' + name + '-' + generation)
            .digest('hex');
        image.RepoTags = [`${PROJECT}-${name}:local`];
        for (const old of allImages.values()) {
          old.RepoTags = old.RepoTags.filter((tag) => tag !== image.RepoTags[0]);
        }
        allImages.set(image.Id, image);

        return '';
      }

      if (args.includes('up')) {
        const name = args.at(-1);
        assert.ok(['api', 'web', 'openai-egress', 'worker', 'egress', 'llm-egress'].includes(name));
        assert.ok(pins);
        events.push('up:' + name);
        const image = allImages.get(model.services[name].image);
        assert.ok(image, 'immutable candidate pin required');
        f.containers = f.containers.filter((c) => c.Name !== `/${PROJECT}-${name}-1`);
        f.containers.push(materialize(name, model.services[name], image));

        if (name === 'api' && isOpenAi) {
          const environment = Object.fromEntries(
            Object.keys(infraAuthEnvironment).map((k) => [k, model.services.api.environment[k]]),
          );
          actualAuthConstructor(f.root, stores.paths.auth, environment);
        }

        for (const network of Object.values(model.networks)) {
          if (!f.networks.some((n) => n.Name === network.name)) {
            f.networks.push({
              Name: network.name,
              Id: createHash('sha256').update(network.name).digest('hex'),
              Driver: 'bridge',
              Labels: { [LABEL]: 'v1', 'com.docker.compose.project': PROJECT },
              Internal: Boolean(network.internal),
              Options: null,
              Containers: {},
            });
          }
        }
        f.attachments();

        return '';
      }

      assert.fail('unsupported compose operation');
    }

    if (args[0] === 'image') {
      if (args[1] === 'ls') {
        const reference = args.find((value) => value.startsWith('reference='))?.slice(10);

        return [...allImages.values()]
          .flatMap((image) => image.RepoTags)
          .filter(
            (tag) =>
              !reference ||
              (reference.endsWith('*') ? tag.startsWith(reference.slice(0, -1)) : reference === tag),
          )
          .join('\n');
      }

      const image =
        allImages.get(args[2]) ?? [...allImages.values()].find((image) => image.RepoTags.includes(args[2]));
      assert.ok(image, 'unknown image ' + args[2]);

      if (args[1] === 'tag') {
        assert.ok(
          ![...allImages.values()].some((image) => image.RepoTags.includes(args[3])),
          'retention cannot overwrite existing reference',
        );
        events.push('retain:' + args[3]);
        image.RepoTags.push(args[3]);

        return '';
      }

      return JSON.stringify([image]);
    }

    if (args[0] === 'create') {
      const name = args[args.indexOf('--name') + 1],
        image = allImages.get(args.find((value) => value.startsWith('sha256:')));
      assert.ok(image);
      const program = args.at(-1),
        backup = join(temporaryRoot(t), 'backup');
      fs.mkdirSync(backup, { mode: 0o700 });
      assert.ok(args.includes('--read-only') && args[args.indexOf('--network') + 1] === 'none');
      assert.ok(
        args
          .filter((value) => value.startsWith('type=volume'))
          .every((value) => value.includes('readonly,volume-nocopy')),
      );
      const template = before.containers.find((c) => c.Name.endsWith('-api-1'));
      const helper = {
        ...structuredClone(template),
        Id: createHash('sha256').update(name).digest('hex'),
        Name: '/' + name,
        Image: image.Id,
        Created: timestamp(),
        RestartCount: 0,
        Path: 'node',
        Args: args.slice(args.indexOf(image.Id) + 1),
        Config: {
          ...structuredClone(image.Config),
          Image: image.Id,
          Entrypoint: ['node'],
          Cmd: args.slice(args.indexOf(image.Id) + 1),
          Env: [...image.Config.Env, 'TMPDIR=/backup'],
          Labels: {
            [LABEL]: 'v1',
            'com.docker.compose.project': PROJECT,
            'org.diplom.recovery-helper': 'v1',
            'org.diplom.recovery-purpose': 'backup',
          },
        },
        State: { Status: 'created', Running: false, Pid: 0, ExitCode: 0, StartedAt: '0001-01-01T00:00:00Z' },
        NetworkSettings: { Networks: {}, Ports: {} },
      };
      Object.assign(helper.HostConfig, {
        Memory: 1073741824,
        MemorySwap: 1073741824,
        NanoCpus: 1e9,
        PidsLimit: 32,
        NetworkMode: 'none',
        PortBindings: {},
        RestartPolicy: { Name: 'no', MaximumRetryCount: 0 },
        Tmpfs: { '/backup': 'rw,noexec,nosuid,uid=65532,gid=65532,size=512m' },
        Mounts: [
          ['auth_accounts', '/auth'],
          ['scan_ledger', '/data'],
        ].map(([name, target]) => ({
          Type: 'volume',
          Source: `${PROJECT}_${name}`,
          Target: target,
          ReadOnly: true,
          VolumeOptions: { NoCopy: true, DriverConfig: {} },
        })),
      });
      helper.Mounts = helper.HostConfig.Mounts.map((m) => ({
        Type: 'volume',
        Name: m.Source,
        Source: `/fixture/volumes/${m.Source}`,
        Driver: 'local',
        Destination: m.Target,
        RW: false,
        Propagation: 'rprivate',
      }));
      // docker create does not inherit the running API's per-container ulimits.
      delete helper.HostConfig.Ulimits;
      helpers.set(helper.Id, { program, backup });
      f.containers.push(helper);

      return helper.Id + '\n';
    }

    if (args[0] === 'container') {
      if (args[1] === 'ls') {
        const volume = args.find((value) => value.startsWith('volume='))?.slice(7),
          format = args[args.indexOf('--format') + 1];
        const filters = args.filter((_, index) => args[index - 1] === '--filter');
        const containers = f.containers.filter(
          (c) =>
            (args.includes('--all') || c.State.Running) &&
            (!volume || c.Mounts.some((m) => m.Name === volume)) &&
            filters.every(
              (filter) =>
                filter.startsWith('volume=') ||
                (filter.startsWith('name=') && new RegExp(filter.slice(5)).test(c.Name)) ||
                (filter.startsWith('label=') &&
                  c.Config.Labels[filter.slice(6).split('=')[0]] === filter.slice(6).split('=')[1]) ||
                filter === 'id=' + c.Id,
            ),
        );

        return containers
          .map((c) =>
            format === '{{.ID}}'
              ? c.Id
              : format.startsWith('{{.ID}}\t')
                ? `${c.Id}\t${c.Name.slice(1)}\t${PROJECT}`
                : `${c.Name.slice(1)}\t${PROJECT}`,
          )
          .join('\n');
      }

      const c = f.containers.find(
        (c) => c.Id === args[2] || c.Id === args.at(-1) || c.Name === '/' + args[2],
      );
      assert.ok(c, 'unknown container');
      const name = c.Config.Labels['com.docker.compose.service'],
        helper = helpers.get(c.Id);

      if (args[1] === 'inspect') {
        return JSON.stringify([c]);
      }

      if (args[1] === 'rm') {
        assert.ok(helper, 'only one-shot helper removal permitted');
        f.containers = f.containers.filter((item) => item !== c);

        return '';
      }

      if (args[1] === 'start') {
        assert.equal(c.State.Running, false);
        events.push('start:' + (name ?? 'helper'));
        c.State = {
          ...c.State,
          Running: true,
          Status: 'running',
          Pid: 123,
          ExitCode: 0,
          StartedAt: timestamp(),
          FinishedAt: '0001-01-01T00:00:00Z',
        };

        if (helper) {
          c.NetworkSettings.Networks = { none: {} };
          c.HostConfig.OomKillDisable = false;
          native(helper.program, helper.backup);
        }

        if (name === 'api') {
          c.State.Health = { Status: 'healthy' };
        }

        f.attachments();

        return '';
      }

      if (args[1] === 'stop') {
        events.push('stop:' + (name ?? 'helper'));
        c.State = {
          ...c.State,
          Running: false,
          Status: 'exited',
          Pid: 0,
          ExitCode: 0,
          FinishedAt: timestamp(),
        };

        if (name === 'api') {
          c.State.Health = { Status: 'unhealthy' };
        }

        f.attachments();

        return '';
      }

      if (args[1] === 'exec') {
        assert.ok(c.State.Running);

        if (helper) {
          if (args.at(-1).startsWith('{') && args.at(-1).includes('"group"')) {
            const { group, request } = JSON.parse(args.at(-1));

            if (request.action === 'chunk') {
              request.stamp.uid = String(process.getuid());
            }

            const value = backupExportOperation(fs, crypto, request, {
              backup: join(helper.backup, group),
              auth: group === 'core' ? stores.paths.auth : stores.paths.history,
              ledger: group === 'core' ? stores.paths.report : stores.paths.quota,
            });

            if (request.action === 'manifest') {
              for (const role of ['auth', 'ledger']) {
                value.files[role].uid = '65532';
                for (const source of value.sources[role]) {
                  source.stamp.uid = '65532';
                }
              }
            }

            return JSON.stringify(value);
          }

          return fs.readFileSync(join(helper.backup, 'ready.json'), 'utf8');
        }

        if (args.at(-1).includes('AS jobs')) {
          events.push('drain:worker');

          return '{"jobs":0,"leases":0,"outbox":0}';
        }

        assert.ok(['worker', 'api'].includes(name), 'readiness exec must target an application');
        assert.deepEqual(args.slice(3, 9), [
          'node',
          '--import',
          'tsx',
          '--input-type=module',
          '-e',
          args.at(-1),
        ]);
        const gatewayProbe = name === 'api' ? PUBLIC_LLM_GATEWAY_PROBE : '';
        const openAiGatewayProbe =
          name === 'api'
            ? PUBLIC_LLM_GATEWAY_PROBE.replaceAll('llmGateway', 'openAiGateway')
                .replaceAll('connectLlmGateway', 'connectOpenAiGateway')
                .replaceAll('llm-egress', 'openai-egress')
            : '';
        assert.ok(
          [
            openAiRestoreReadyProgram(name),
            gatewayProbe + PUBLIC_READY_PROBE,
            gatewayProbe + openAiGatewayProbe + PUBLIC_READY_PROBE,
          ].includes(args.at(-1)) ||
            (name === 'worker' && overlayWorkerProbe(args.at(-1))),
          'unknown exec must not become synthetic readiness success',
        );
        // This engine models the successful container boundary, not heartbeat,
        // isolated routing, CVE signatures or cache inode readiness semantics.
        events.push('ready:' + name);

        return JSON.stringify({ ready: true, manifest: cve.manifestDigest, bundle: cve.artifactSha256 });
      }

      assert.fail('unsupported container operation');
    }

    if (['volume', 'network'].includes(args[0]) && args[1] === 'ls') {
      const filters = args.filter((_, index) => args[index - 1] === '--filter');

      return f[args[0] + 's']
        .filter((item) =>
          filters.every(
            (filter) =>
              (filter.startsWith('name=') && new RegExp(filter.slice(5)).test(item.Name)) ||
              (filter.startsWith('label=') &&
                item.Labels[filter.slice(6).split('=')[0]] === filter.slice(6).split('=')[1]),
          ),
        )
        .map((item) => `${item.Name}\t${item.Labels['com.docker.compose.project'] ?? ''}`)
        .join('\n');
    }

    return f.docker(args, opts);
  };
  const options = {
    ...x.options,
    run,
    onDiagnostic: (value) => diagnostics.push(value),
    log: (value) => logs.push(value),
    request: async (url, init) => {
      assert.ok(url.startsWith('http://127.0.0.1:8081/api/'));
      assert.equal(init.redirect, 'error');
      events.push('web:unauthorized-probe');

      return { status: 401, body: { cancel: async () => {} } };
    },
  };

  return {
    ...x,
    stores,
    before,
    originalState,
    allImages,
    events,
    calls,
    diagnostics,
    logs,
    options,
    candidateApi() {
      const model = expectedOpenAiConfig(f.root, cve, x.s),
        image = allImages.get(f.images.api.Id);

      return { container: materialize('api', model.services.api, image), model, image };
    },
    argv: [...upOpenAi, '--ack-openai-activation'],
  };
}

const terminalCanonical = (v) =>
  Array.isArray(v)
    ? v.map(terminalCanonical)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, terminalCanonical(v[k])]),
        )
      : v;
const terminalHash = (v) =>
  createHash('sha256')
    .update(typeof v === 'string' ? v : JSON.stringify(terminalCanonical(v)))
    .digest('hex');
const terminalEpoch = (c) => [
  c.Id,
  c.State.StartedAt,
  c.State.FinishedAt,
  c.State.Pid,
  c.RestartCount,
  c.State.Running,
  c.State.Status,
  c.State.ExitCode,
  c.State.Error,
];
const terminalStamp = (s) => [s.dev, s.ino, s.uid, s.mode, s.nlink, s.size, s.mtimeMs, s.ctimeMs];
function terminalControl(c) {
  const config = structuredClone(c.Config);
  config.Env = config.Env.filter((v) => !v.startsWith('SCAN_JWT_SECRET='));

  return terminalHash({
    Name: c.Name,
    Image: c.Image,
    Path: c.Path,
    Args: c.Args,
    Config: config,
    HostConfig: c.HostConfig,
    Mounts: [...c.Mounts].sort((a, b) => a.Destination.localeCompare(b.Destination)),
  });
}

async function terminalFixture(t) {
  const x = fullV6Engine(t, { authA2: true, priorV6: true, priorV5: true }),
    { f } = x;
  for (const file of [
    'scripts/public-images-v6-terminalize-03abeabc.mjs',
    'scripts/public-images-v6-restore-03abeabc.mjs',
  ]) {
    fs.copyFileSync(join(ROOT, file), join(f.root, file));
  }
  // Exact incident identities are modeled, never fetched from a real daemon.
  x.allImages.clear();
  for (const [name, [id, imageId]] of Object.entries(OLD)) {
    const image = f.images[name];
    image.Id = imageId;

    if (x.allImages.has(imageId)) {
      image.RepoTags = [...new Set([...image.RepoTags, ...x.allImages.get(imageId).RepoTags])];
    }

    x.allImages.set(imageId, image);
    const c = f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === name);
    c.Id = id;
    c.Image = imageId;
    c.Config.Image = imageId;
    c.State.Error = '';
    c.State.OOMKilled = false;
    c.State.Paused = false;
    c.State.Restarting = false;
    c.State.Dead = false;
    c.State.FinishedAt ??= '0001-01-01T00:00:00Z';
  }
  f.attachments();
  fs.writeFileSync(
    join(f.stand, 'compose.images.json'),
    JSON.stringify({
      services: Object.fromEntries(Object.entries(OLD).map(([n, v]) => [n, { image: v[1] }])),
    }),
  );
  const lock = join(f.stand, '.operation.lock'),
    stage = join(lock, 'llm-candidate');
  fs.mkdirSync(lock, { mode: 0o700 });
  fs.mkdirSync(stage, { mode: 0o700 });
  const write = (p, v) => fs.writeFileSync(p, JSON.stringify(v), { mode: 0o600 });
  write(join(lock, 'mutation.json'), {
    version: 1,
    project: PROJECT,
    command: 'public-openai-worker-egress-upgrade',
    phase: 'fence-web',
    endpoint: f.endpoint,
    authMigration: 'auth-a2-to-a3',
    authMigrationAck: PUBLIC_AUTH_A3_MIGRATION_ACK,
  });
  fs.copyFileSync(join(f.stand, 'compose.cve.json'), join(stage, 'compose.cve.json'));
  write(
    join(stage, 'compose.llm-env.json'),
    openAiEnvironmentOverlay({ ...x.s, operations: PUBLIC_IMAGE_OPERATIONS }),
  );
  const parent = join(f.stand, 'llm-deployments'),
    audit = join(parent, INCIDENT.audit),
    restored = join(audit, INCIDENT.attempt);
  fs.mkdirSync(parent, { mode: 0o700 });
  fs.mkdirSync(audit, { mode: 0o700 });
  fs.mkdirSync(restored, { mode: 0o700 });
  write(join(audit, 'history-schema-preflight.json'), {
    version: 1,
    historyVersion: 4,
    migrateSummary: false,
  });
  const profile = readProfile(f.root),
    selection = validateOpenAiDeployment(x.s);
  const originals = [
    join(lock, 'mutation.json'),
    join(audit, 'history-schema-preflight.json'),
    join(f.stand, 'compose.images.json'),
    join(stage, 'compose.cve.json'),
    join(stage, 'compose.llm-env.json'),
  ];
  const observed = await inspectCurrentPublicLlmNamespace(
    x.options.run,
    { root: f.root, env: { DOCKER_HOST: f.endpoint }, timeout: 30000 },
    f.root,
    profile.cve,
    selection,
    { secret: x.originalState['scan-jwt'].toString(), images: f.images },
  );
  const saved = {
    source: INCIDENT.source,
    entry: TERMINAL.restoreEntry,
    audit: INCIDENT.audit,
    profile,
    selection,
    jwtIdentity: terminalStamp(fs.lstatSync(join(f.stand, 'scan-jwt'))),
    peers: observed.containers.map((c) => ({
      name: c.Config.Labels['com.docker.compose.service'],
      id: c.Id,
      image: c.Image,
      control: terminalControl(c),
      epoch: terminalEpoch(c),
    })),
    networks: structuredClone(observed.networks),
    volumes: structuredClone(observed.volumes),
    originalEvidence: originals.map((p) => ({
      path: p.slice(f.stand.length + 1),
      identity: privateFile(p).identity,
      digest: terminalHash(fs.readFileSync(p, 'utf8')),
    })),
  };
  const restoreAuthority = terminalHash(saved);
  write(join(restored, 'authority.json'), saved);
  write(join(restored, 'restored-existing-v6.json'), {
    version: 1,
    audit: INCIDENT.audit,
    review: restoreAuthority,
    source: INCIDENT.source,
    entry: TERMINAL.restoreEntry,
    outcome: 'restored-old-v6-maintenance-hold',
    preserved: true,
    authSchema: 'A2',
    migration: false,
    publishedProfileUnchanged: true,
    lockRetained: true,
    web: 200,
    auth: 401,
  });
  for (const name of ['egress', 'worker', 'api', 'web']) {
    write(join(restored, 'start-' + name + '-submission.json'), {
      id: OLD[name][0],
      image: OLD[name][1],
      operation: 'start-same-id',
    });
    write(join(restored, 'started-' + name + '.json'), {
      id: OLD[name][0],
      epoch: terminalEpoch(f.containers.find((c) => c.Id === OLD[name][0])),
    });
  }
  for (const name of ['api', 'worker']) {
    write(join(restored, 'ready-' + name + '.json'), { ready: true });
  }
  write(join(restored, 'ready-web.json'), { web: 200, auth: 401 });
  const backup = join(temporaryRoot(t), 'backup');
  fs.mkdirSync(backup, { mode: 0o700 });
  const program = PUBLIC_LLM_CURRENT_BACKUP_PROGRAM.replaceAll('/auth/', dirname(x.stores.paths.auth) + '/')
    .replaceAll("'/auth'", JSON.stringify(dirname(x.stores.paths.auth)))
    .replaceAll('/data/', dirname(x.stores.paths.report) + '/')
    .replaceAll('/backup', backup)
    .replace("process.on('SIGTERM',()=>process.exit(0));", '')
    .replace('setTimeout(()=>process.exit(73),300000);', '');
  const native = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', program], {
    cwd: join(ROOT, 'server/api'),
    env: { TMPDIR: backup },
    timeout: 20000,
    encoding: 'utf8',
    maxBuffer: 65536,
  });
  assert.equal(native.status, 0, native.stderr);
  for (const label of ['fenced', 'before-api', 'after-api']) {
    const output = join(restored, label);
    fs.mkdirSync(output, { mode: 0o700 });
    for (const group of ['core', 'llm']) {
      const dir = join(output, group);
      fs.mkdirSync(dir, { mode: 0o700 });
      for (const role of ['auth', 'ledger']) {
        fs.copyFileSync(join(backup, group, role + '.sqlite'), join(dir, role + '.sqlite'));
      }
      const paths = {
        backup: join(backup, group),
        auth: group === 'core' ? x.stores.paths.auth : x.stores.paths.history,
        ledger: group === 'core' ? x.stores.paths.report : x.stores.paths.quota,
      };
      const manifest = backupExportOperation(fs, crypto, { action: 'manifest' }, paths);
      // Fake Engine maps host-owned fixture files to the declared container UID.
      for (const role of ['auth', 'ledger']) {
        manifest.files[role].uid = '65532';
        for (const source of manifest.sources[role]) {
          source.stamp.uid = '65532';
        }
      }
      write(join(dir, 'private-manifest.json'), manifest);
    }
    const proof = await readOpenAiRestoreBaseline(output, DB);
    write(join(restored, 'verified-' + label + '.json'), {
      version: 1,
      stores: proof.value,
      authSchema: 'A2',
      equalB0: true,
    });
    const id = createHash('sha256')
      .update('historical-helper-' + label)
      .digest('hex');
    write(join(restored, 'helper-' + label + '.json'), { id, image: OLD.api[1] });
    write(join(restored, 'helper-' + label + '-submission.json'), {
      version: 1,
      name: PROJECT + '-llm-' + restoreAuthority.slice(0, 32) + '-' + label,
      image: OLD.api[1],
      purpose: 'backup',
    });
    for (const step of ['start', 'stop', 'remove']) {
      write(join(restored, 'helper-' + label + '-' + step + '-submission.json'), { id });
    }
    write(join(restored, 'helper-' + label + '-retired.json'), { id, exit: 0 });
  }
  // Legitimate post-restoration writes are not required to equal old snapshots.
  const db = new DB(x.stores.paths.report);
  db.prepare('INSERT INTO reports VALUES(?,?)').run(7, Buffer.from([7, 0, 255]));
  db.close();
  const currentBytes = Object.fromEntries(
    Object.entries(x.stores.paths).map(([n, p]) => [n, fs.readFileSync(p)]),
  );
  const run = async (args, opts) => {
    assert.ok(
      !args.includes('compose') && !['build', 'rm'].includes(args[0]),
      'terminalization has no Compose/build/image removal authority',
    );

    if (args[0] === 'info') {
      return JSON.stringify(INCIDENT.daemon);
    }

    if (args[0] === 'container' && ['start', 'stop', 'rm'].includes(args[1])) {
      assert.ok(
        !Object.values(OLD).some((v) => v[0] === args.at(-1)),
        'no application lifecycle or retirement',
      );
    }

    return x.options.run(args, opts);
  };
  const requests = [];
  const options = {
    root: f.root,
    ambient: {},
    run,
    sleep: async () => {},
    request: async (url, init) => {
      requests.push(url);
      assert.equal(init.redirect, 'error');
      assert.ok(['http://127.0.0.1:8081/', 'http://127.0.0.1:8081/api/v1/auth/me'].includes(url));

      return { status: url.endsWith('/me') ? 401 : 200, body: { cancel: async () => {} } };
    },
  };
  const prepare = createIncidentTerminalFixture(restoreAuthority);

  return { ...x, options, prepare, audit, lock, restored, requests, restoreAuthority, currentBytes };
}

test(
  'TERMINAL actual fixture two fresh SQLite snapshots, readiness and whole incident+lock archival',
  { timeout: 120000 },
  async (t) => {
    const x = await terminalFixture(t),
      restoredSeal = captureOpenAiRestoreEvidenceForTest(x.restored),
      lockSeal = captureOpenAiRestoreEvidenceForTest(x.lock);
    const schemaBytes = fs.readFileSync(join(x.audit, 'history-schema-preflight.json'));
    let prepared;
    try {
      prepared = await x.prepare(x.options);
    } catch (e) {
      const cve = readProfile(x.f.root).cve;
      t.diagnostic(
        JSON.stringify({
          phase: e.phase,
          claimed: e.claimed,
          recent: x.calls.slice(-2).map((a) => a.slice(0, 3)),
          release: [
            cve.releaseHostDir,
            join(cve.releaseHostDir, 'db'),
            cve.publicKeyPath,
            ...['descriptor.json', 'descriptor.sig', 'bundle.bin', 'db/metadata.json', 'db/trivy.db'].map(
              (n) => join(cve.releaseHostDir, n),
            ),
          ].map((p) => ({
            name: p.split('/').at(-1),
            owned: p.startsWith(x.f.stand + '/'),
            exists: fs.existsSync(p),
            canonical: fs.existsSync(p) && fs.realpathSync(p) === p,
          })),
        }),
      );
      throw e;
    }
    const result = await prepared.execute({
      review: prepared.summary.review,
      source: prepared.summary.source,
    });
    assert.deepEqual(result, {
      outcome: 'restored-old-v6-terminalized',
      preserved: true,
      migration: false,
      appLifecycle: false,
      lockRetained: false,
    });
    const target = join(x.f.stand, 'exact-recovery-compensations', 'images-v6-' + INCIDENT.audit.slice(7));
    assert.equal(fs.existsSync(x.audit), false);
    assert.equal(fs.existsSync(x.lock), false);
    lockSeal.verifyAt(join(target, 'operation.lock'));
    // The incident gains only the new terminal attempt; every original byte survives.
    restoredSeal.verifyAt(join(target, 'incident', INCIDENT.attempt));
    assert.deepEqual(fs.readFileSync(join(target, 'incident', 'history-schema-preflight.json')), schemaBytes);
    const receipt = JSON.parse(fs.readFileSync(join(target, 'terminalized-v6.json')));
    assert.equal(receipt.historicalEqualityClaimed, false);
    assert.equal(receipt.freshStoresEqual, true);
    assert.equal(receipt.authSchema, 'A2');
    for (const n of Object.keys(x.currentBytes)) {
      assert.deepEqual(fs.readFileSync(x.stores.paths[n]), x.currentBytes[n]);
    }
    const attempt = join(target, 'incident', TERMINAL.attempt);
    for (const phase of ['fresh-before', 'fresh-after']) {
      assert.ok(fs.existsSync(join(attempt, 'verified-' + phase + '.json')));
    }
    assert.deepEqual(x.requests, ['http://127.0.0.1:8081/', 'http://127.0.0.1:8081/api/v1/auth/me']);
    await assert.rejects(x.prepare(x.options));
  },
);

const terminalSequence = [
  'verify:1',
  'idle:1',
  'intent:1',
  'snapshot:fresh-before',
  'idle:2',
  'snapshot:fresh-after',
  'idle:3',
  'ready:worker',
  'ready:api',
  'ready:web',
  'verify:2',
  'archive:1',
];
for (const failed of terminalSequence) {
  test(`TERMINAL failure ${failed} retains HOLD and stops at exact boundary`, async (t) => {
    const root = temporaryRoot(t),
      incident = join(root, 'incident'),
      lock = join(root, '.operation.lock');
    fs.mkdirSync(incident, { mode: 0o700 });
    fs.mkdirSync(lock, { mode: 0o700 });
    fs.writeFileSync(join(incident, 'original.json'), '{"original":true}', { mode: 0o600 });
    fs.writeFileSync(join(lock, 'mutation.json'), '{"held":true}', { mode: 0o600 });
    const seal = captureOpenAiRestoreEvidenceForTest(root),
      paths = ['auth', 'report', 'history', 'quota'].map((n) => join(root, n + '.sqlite'));
    for (const p of paths) {
      const db = new DB(p);
      db.exec(
        "CREATE TABLE evidence(n INTEGER,b BLOB);INSERT INTO evidence VALUES(9007199254740993,X'00ff')",
      );
      db.close();
    }
    const snapshot = () =>
      paths.map((p) => {
        const db = new DB(p, { readonly: true });
        try {
          return db.prepare('SELECT * FROM evidence').safeIntegers().raw().all();
        } finally {
          db.close();
        }
      });
    const events = [],
      counts = {},
      ops = {};
    for (const name of ['verify', 'idle', 'intent', 'archive', 'ready', 'snapshot']) {
      ops[name] = async (arg) => {
        const key = name + ':' + (arg ?? (counts[name] = (counts[name] ?? 0) + 1));
        events.push(key);

        if (key === failed) {
          throw Error('synthetic bounded failure');
        }

        if (name === 'snapshot') {
          const rows = snapshot();

          return { core: rows.slice(0, 2), llm: rows.slice(2), historyVersion: 4 };
        }
      };
    }
    await assert.rejects(executeIncidentTerminalization(ops));
    assert.deepEqual(events, terminalSequence.slice(0, terminalSequence.indexOf(failed) + 1));
    seal.verifyAt(root);
    assert.ok(fs.existsSync(lock));
    assert.ok(fs.existsSync(incident));
  });
}

test(
  'TERMINAL prepared source and exact restore receipt guards reject before any unlock',
  { timeout: 90000 },
  async (t) => {
    const x = await terminalFixture(t),
      seal = captureOpenAiRestoreEvidenceForTest(x.audit),
      lock = captureOpenAiRestoreEvidenceForTest(x.lock);
    const receiptPath = join(x.restored, 'restored-existing-v6.json'),
      original = fs.readFileSync(receiptPath),
      receipt = JSON.parse(original);
    for (const patch of [
      { review: 'f'.repeat(64) },
      { lockRetained: false },
      { authSchema: 'A3' },
      { migration: true },
      { web: 500 },
      { extra: true },
    ]) {
      fs.writeFileSync(receiptPath, JSON.stringify({ ...receipt, ...patch }));
      const calls = x.calls.length;
      await assert.rejects(x.prepare(x.options));
      assert.equal(x.calls.length, calls);
    }
    fs.writeFileSync(receiptPath, original);
    const prepared = await x.prepare(x.options),
      sourceGuard = captureIncidentTerminalSource(x.f.root);
    sourceGuard.verify();
    await assert.rejects(prepared.execute({ review: '0'.repeat(64), source: prepared.summary.source }));
    assert.equal(fs.existsSync(join(x.audit, TERMINAL.attempt)), false);
    const source = join(x.f.root, 'server/deploy/gateway/proxy.py');
    fs.appendFileSync(source, '\n# independent source drift\n');
    assert.throws(() => sourceGuard.verify());
    await assert.rejects(
      prepared.execute({ review: prepared.summary.review, source: prepared.summary.source }),
    );
    assert.equal(fs.existsSync(join(x.audit, TERMINAL.attempt)), false);
    seal.verifyAt(x.audit);
    lock.verifyAt(x.lock);
    assert.ok(fs.existsSync(x.lock));
    const factory = createIncidentTerminalFixture(x.restoreAuthority);
    assert.throws(() => factory({ ...x.options, root: ROOT }));
    assert.throws(() => factory({ ...x.options, run: runIsolatedDocker }));
    assert.throws(() => factory({ ...x.options, request: fetch }));
    assert.throws(() => factory({ ...x.options, ambient: { DOCKER_HOST: 'unix:///unapproved' } }));
  },
);

test(
  'TERMINAL actual fresh-after SQLite drift keeps original incident/lock and durable failure HOLD',
  { timeout: 120000 },
  async (t) => {
    const x = await terminalFixture(t),
      run = x.options.run,
      originals = captureOpenAiRestoreEvidenceForTest(x.restored),
      lock = captureOpenAiRestoreEvidenceForTest(x.lock);
    const prepared = await x.prepare({
      ...x.options,
      run: async (args, opts) => {
        if (args[0] === 'create' && args[args.indexOf('--name') + 1].endsWith('-before-api')) {
          const db = new DB(x.stores.paths.report);
          db.prepare('UPDATE evidence SET value=?').run(Buffer.from([9]));
          db.close();
        }

        return run(args, opts);
      },
    });
    await assert.rejects(
      prepared.execute({ review: prepared.summary.review, source: prepared.summary.source }),
      (e) => e.claimed === true && e.phase === 'snapshot-fresh-after',
    );
    originals.verifyAt(x.restored);
    lock.verifyAt(x.lock);
    const failure = JSON.parse(fs.readFileSync(join(x.audit, TERMINAL.attempt, 'failure.json')));
    assert.equal(failure.phase, 'snapshot-fresh-after');
    assert.equal(fs.existsSync(join(x.f.stand, 'exact-recovery-compensations')), false);
    const calls = x.calls.length;
    await assert.rejects(x.prepare(x.options));
    assert.equal(x.calls.length, calls);
  },
);

test(
  'TERMINAL partial archive failure retains operation lock and recognized guard; evidence moved not destroyed',
  { timeout: 120000 },
  async (t) => {
    const x = await terminalFixture(t),
      original = captureOpenAiRestoreEvidenceForTest(x.audit),
      lock = captureOpenAiRestoreEvidenceForTest(x.lock);
    const prepared = await x.prepare(x.options),
      rename = fsDefault.renameSync;
    let failed = false;
    fsDefault.renameSync = (from, to) => {
      if (from === x.lock) {
        failed = true;
        throw Error('synthetic archive lock rename failure');
      }

      return rename(from, to);
    };
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        prepared.execute({ review: prepared.summary.review, source: prepared.summary.source }),
        (e) => {
          // archive() calls idle() before its renames; the current diagnostic retains
          // that last phase. The safety assertion below requires the actual rename fault.
          t.diagnostic(JSON.stringify({ injected: 'operation-lock-rename', reportedPhase: e.phase }));

          return e.claimed === true;
        },
      );
    } finally {
      fsDefault.renameSync = rename;
      syncBuiltinESMExports();
    }
    assert.equal(failed, true);
    const target = join(x.f.stand, 'exact-recovery-compensations', 'images-v6-' + INCIDENT.audit.slice(7));
    original.verifyAt(join(target, 'incident'));
    lock.verifyAt(x.lock);
    assert.ok(fs.existsSync(join(x.f.stand, '.recover-build-and-redeploy.lock', 'intent.json')));
    assert.equal(fs.existsSync(join(target, 'operation.lock')), false);
    const calls = x.calls.length;
    await assert.rejects(x.prepare(x.options));
    assert.equal(x.calls.length, calls);
  },
);

test(
  'A3 independent DDL qualification runs real AuthStore twice, preserves A2 input and populated A3',
  { timeout: 30000 },
  (t) => {
    const stores = existingFourStores(t, { authA2: true }),
      path = stores.paths.auth;
    const beforeRows = authRows(path),
      before = currentLlmFingerprint(DB, fs, crypto, path, 'auth');
    const db = new DB(path);
    assert.equal(publicAuthSchema(db), 2);
    db.close();
    const receipt = qualifyPublicAuthSnapshot(ROOT, {
      DB,
      snapshotPath: path,
      environment: infraAuthEnvironment,
      migrate: true,
    });
    assert.deepEqual(
      { ...receipt, expected: null },
      { version: 1, migration: 'auth-a2-to-a3', before, expected: null, constructorPasses: 2 },
    );
    assert.notEqual(receipt.expected, before);
    stores.verify();
    const expectedPath = join(dirname(path), 'expected-auth.sqlite');
    fs.copyFileSync(path, expectedPath);
    fs.chmodSync(expectedPath, 0o600);
    const expected = new DB(expectedPath);
    expected.pragma('foreign_keys=ON');
    expected.transaction(() => expected.exec(PUBLIC_AUTH_A3_DDL)).immediate();
    assert.equal(publicAuthSchema(expected), 3);
    assert.deepEqual(
      expected.prepare('SELECT * FROM user_auth_state ORDER BY user_id').all(),
      ['1', '2'].map((i) => ({ user_id: i.repeat(32), generation: 1 })),
    );
    assert.equal(expected.prepare('SELECT count(*) n FROM password_resets').get().n, 0);
    expected.close();
    assert.equal(currentLlmFingerprint(DB, fs, crypto, expectedPath, 'auth'), receipt.expected);
    assert.deepEqual(authRows(expectedPath), beforeRows);
    // Actual constructors on a separate disposable copy must match the independent DDL.
    actualAuthConstructor(ROOT, path);
    actualAuthConstructor(ROOT, path);
    assert.equal(currentLlmFingerprint(DB, fs, crypto, path, 'auth'), receipt.expected);
    assert.deepEqual(authRows(path), beforeRows);
    const populated = new DB(path);
    populated.prepare('UPDATE user_auth_state SET generation=9 WHERE user_id=?').run('1'.repeat(32));
    populated
      .prepare('INSERT INTO password_resets VALUES(?,?,?,?)')
      .run('b'.repeat(64), '1'.repeat(32), 9, 4102444800000);
    populated.pragma('journal_mode=DELETE');
    populated.close();
    const fingerprint = currentLlmFingerprint(DB, fs, crypto, path, 'auth');
    const ordinary = qualifyPublicAuthSnapshot(ROOT, {
      DB,
      snapshotPath: path,
      environment: infraAuthEnvironment,
      migrate: false,
    });
    assert.deepEqual(ordinary, {
      version: 1,
      migration: 'none',
      before: fingerprint,
      expected: fingerprint,
      constructorPasses: 2,
    });
    assert.throws(() =>
      qualifyPublicAuthSnapshot(ROOT, {
        DB,
        snapshotPath: path,
        environment: infraAuthEnvironment,
        migrate: true,
      }),
    );
    assert.equal(currentLlmFingerprint(DB, fs, crypto, path, 'auth'), fingerprint);
  },
);

test('A3 catalog migration receipt rejects malformed, missing fields and extra authority metadata', (t) => {
  const root = temporaryRoot(t),
    catalog = capacityCatalog(root, { active: 1, archived: 0 });
  const { path, name } = catalog.entries[0],
    checkpoint = join(path, 'build-checkpoint.json');
  const build = JSON.parse(fs.readFileSync(checkpoint));
  Object.assign(build, {
    version: 2,
    deployment: { prior: selection(), next: selection() },
    baseline: { historyVersion: 4, llm: {}, core: { auth: { logicalSha256: 'b'.repeat(64) } } },
  });
  fs.writeFileSync(checkpoint, JSON.stringify(build));
  const file = join(path, 'auth-schema-migration.json'),
    receipt = {
      version: 1,
      migration: 'auth-a2-to-a3',
      before: 'b'.repeat(64),
      expected: 'c'.repeat(64),
      constructorPasses: 2,
    };
  fs.writeFileSync(file, JSON.stringify(receipt), { mode: 0o600 });
  ordinaryDeployment(path, name).verify();
  const cases = [
    null,
    [],
    { ...receipt, extra: true },
    { ...receipt, constructorPasses: '2' },
    { ...receipt, constructorPasses: 1 },
    { ...receipt, migration: 'none' },
    { ...receipt, version: 2 },
    { ...receipt, before: 'd'.repeat(64) },
    { ...receipt, expected: receipt.before },
    { ...receipt, expected: 'c'.repeat(64) + '\n' },
  ];
  for (const key of Object.keys(receipt)) {
    const bad = { ...receipt };
    delete bad[key];
    cases.push(bad);
  }
  for (const bad of cases) {
    fs.writeFileSync(file, JSON.stringify(bad));
    assert.throws(() => ordinaryDeployment(path, name));
  }
  fs.writeFileSync(file, JSON.stringify(receipt));
  const guard = ordinaryDeployment(path, name);
  fs.writeFileSync(file, JSON.stringify({ ...receipt, constructorPasses: 1 }));
  assert.throws(() => guard.verify());
});

test(
  'A3 classifier/qualification reject partial, unknown schema and browser-incarnation constructor drift',
  { timeout: 30000 },
  (t) => {
    const stores = existingFourStores(t, { authA2: true }),
      original = fs.readFileSync(stores.paths.auth);
    const mutations = [
      (db) => db.exec('CREATE TABLE user_auth_state(user_id TEXT PRIMARY KEY,generation INTEGER)'),
      (db) => db.exec('CREATE TABLE password_resets(token_hash TEXT PRIMARY KEY)'),
      (db) => {
        db.exec(PUBLIC_AUTH_A3_DDL);
        db.exec('CREATE INDEX unapproved_auth_index ON user_auth_state(generation)');
      },
      (db) => {
        db.exec(PUBLIC_AUTH_A3_DDL);
        db.exec('CREATE TRIGGER unknown_reset_trigger AFTER INSERT ON password_resets BEGIN SELECT 1; END');
      },
      (db) => db.pragma('user_version=1'),
    ];
    for (const [i, mutate] of mutations.entries()) {
      const path = join(dirname(stores.paths.auth), `bad-${i}.sqlite`);
      fs.writeFileSync(path, original, { mode: 0o600 });
      const db = new DB(path);
      mutate(db);
      assert.throws(() => publicAuthSchema(db));
      db.close();
      const bytes = fs.readFileSync(path);
      for (const migrate of [false, true]) {
        assert.throws(() =>
          qualifyPublicAuthSnapshot(ROOT, {
            DB,
            snapshotPath: path,
            environment: infraAuthEnvironment,
            migrate,
          }),
        );
      }
      assert.deepEqual(fs.readFileSync(path), bytes);
    }
    assert.throws(() =>
      qualifyPublicAuthSnapshot(ROOT, {
        DB,
        snapshotPath: stores.paths.auth,
        environment: infraAuthEnvironment,
        migrate: false,
      }),
    );
    const sealed = join(dirname(stores.paths.auth), 'sealed.sqlite');
    fs.writeFileSync(sealed, original, { mode: 0o600 });
    const clean = new DB(sealed);
    clean.pragma('journal_mode=DELETE');
    clean.close();
    assert.throws(
      () =>
        qualifyPublicAuthSnapshot(ROOT, {
          DB,
          snapshotPath: sealed,
          environment: { ...infraAuthEnvironment, SCAN_BROWSER_ALLOWED_USER_IDS: 'changed-enrollment' },
          migrate: true,
        }),
      /incompatible\/HOLD/,
    );
    stores.verify();
  },
);

function a3Ops(t, { driftAt, store = 'auth', uncertain = false, corruptReceipt = false } = {}) {
  const stores = existingFourStores(t, { authA2: true }),
    events = [];
  let state = 'NEW',
    receipt;
  const fingerprint = (name) =>
    currentLlmFingerprint(DB, fs, crypto, stores.paths[name], name === 'report' ? 'ledger' : name);
  const ops = Object.fromEntries(
    [
      'preflight',
      'intent',
      'stop',
      'drain',
      'validateBaseline',
      'candidate',
      'startRetained',
      'resumeExisting',
      'ready',
      'publish',
      'complete',
    ].map((name) => [
      name,
      async (arg) => {
        events.push(name + (typeof arg === 'string' ? ':' + arg : ''));

        if (name === 'intent') {
          state = 'HOLD';
        }

        if (name === 'complete') {
          state = 'READY';
        }
      },
    ]),
  );
  ops.verifyExistingStores = async () => {
    events.push('verifyExistingStores');
    // This seam qualifies a sealed DELETE-journal snapshot; the full coordinator
    // below separately exercises the production WAL backup/transfer boundary.
    const db = new DB(stores.paths.auth);
    db.pragma('journal_mode=DELETE');
    db.close();
    const schema = new DB(stores.paths.auth, { readonly: true });
    let migrate;
    try {
      migrate = publicAuthSchema(schema) === 2;
    } finally {
      schema.close();
    }
    receipt = qualifyPublicAuthSnapshot(ROOT, {
      DB,
      snapshotPath: stores.paths.auth,
      environment: infraAuthEnvironment,
      migrate,
    });

    return corruptReceipt ? { ...receipt, expected: receipt.before } : receipt;
  };
  ops.up = async (name) => {
    events.push('up:' + name);

    if (name === 'api') {
      actualAuthConstructor(ROOT, stores.paths.auth);

      if (uncertain) {
        throw Error('accepted API migration, reply lost');
      }
    }
  };
  ops.snapshot = async (phase) => {
    events.push('snapshot:' + phase);

    if (phase === driftAt) {
      const db = new DB(stores.paths[store]);

      if (store === 'auth' || store === 'report') {
        db.prepare('UPDATE evidence SET value=? WHERE id=1').run(Buffer.from([9]));
      } else {
        db.pragma('application_id=123');
      }

      db.close();
    }

    return {
      core: {
        auth: { logicalSha256: fingerprint('auth') },
        ledger: { logicalSha256: fingerprint('report') },
      },
      llm: { history: fingerprint('history'), quota: fingerprint('quota') },
      historyVersion: 4,
    };
  };

  return { ops, stores, events, state: () => state, receipt: () => receipt };
}

test(
  'A3 real maintenance migration and populated ordinary followup preserve sessions/incarnation and other stores',
  { timeout: 20000 },
  async (t) => {
    const f = a3Ops(t),
      rows = authRows(f.stores.paths.auth);
    const other = Object.fromEntries(
      ['report', 'history', 'quota'].map((k) => [k, fs.readFileSync(f.stores.paths[k])]),
    );
    assert.deepEqual(await executeOpenAiMaintenance(f.ops, { migrateAuth: true }), {
      outcome: 'ready',
      generationVerified: false,
      historyMigrated: false,
      authMigrated: true,
    });
    assert.equal(f.state(), 'READY');
    assert.deepEqual(authRows(f.stores.paths.auth), rows);
    const db = new DB(f.stores.paths.auth);
    assert.equal(publicAuthSchema(db), 3);
    assert.deepEqual(
      db.prepare('SELECT * FROM user_auth_state ORDER BY user_id').all(),
      ['1', '2'].map((i) => ({ user_id: i.repeat(32), generation: 1 })),
    );
    assert.equal(db.prepare('SELECT count(*) n FROM password_resets').get().n, 0);
    db.prepare('UPDATE user_auth_state SET generation=13 WHERE user_id=?').run('1'.repeat(32));
    db.prepare('INSERT INTO password_resets VALUES(?,?,?,?)').run(
      'd'.repeat(64),
      '1'.repeat(32),
      13,
      4102444800000,
    );
    db.close();
    const before = currentLlmFingerprint(DB, fs, crypto, f.stores.paths.auth, 'auth');
    assert.deepEqual(await executeOpenAiMaintenance(f.ops), {
      outcome: 'ready',
      generationVerified: false,
      historyMigrated: false,
    });
    assert.equal(currentLlmFingerprint(DB, fs, crypto, f.stores.paths.auth, 'auth'), before);
    assert.deepEqual(authRows(f.stores.paths.auth), rows);
    for (const k of Object.keys(other)) {
      assert.deepEqual(fs.readFileSync(f.stores.paths[k]), other[k]);
    }
    const firstApi = f.events.indexOf('up:api'),
      firstBefore = f.events.indexOf('snapshot:before-api');
    assert.ok(firstBefore < firstApi);
    assert.ok(f.events.indexOf('snapshot:after-api') < f.events.indexOf('publish'));
  },
);

for (const phase of ['before-api', 'after-api']) {
  for (const store of ['auth', 'report', 'history', 'quota']) {
    test(
      `A3 migration rejects ${store} drift at ${phase} and retains HOLD`,
      { timeout: 15000 },
      async (t) => {
        const f = a3Ops(t, { driftAt: phase, store });
        await assert.rejects(executeOpenAiMaintenance(f.ops, { migrateAuth: true }));
        assert.equal(f.state(), 'HOLD');
        assert.ok(!f.events.includes('publish'));
        assert.ok(!f.events.includes('up:web'));

        if (phase === 'before-api') {
          assert.ok(!f.events.includes('up:api'));
        }
      },
    );
  }
}
for (const fault of ['uncertain', 'corruptReceipt']) {
  test(`A3 migration ${fault} never publishes or opens web`, { timeout: 15000 }, async (t) => {
    const f = a3Ops(t, { [fault]: true });
    await assert.rejects(executeOpenAiMaintenance(f.ops, { migrateAuth: true }));
    assert.equal(f.state(), 'HOLD');
    assert.ok(!f.events.includes('publish'));
    assert.ok(!f.events.includes('up:web'));

    if (fault === 'corruptReceipt') {
      assert.ok(!f.events.includes('up:api'));
    } else {
      const db = new DB(f.stores.paths.auth);
      assert.equal(publicAuthSchema(db), 3);
      db.close();
    }
  });
}

test(
  'A3 full fake coordinator migrates only expected auth delta then preserves populated A3 ordinary followup',
  { timeout: 240000 },
  async (t) => {
    const x = fullV6Engine(t, { authA2: true, priorV6: true });
    // Start from an explicit populated A2 under an existing v6 binding, without
    // requiring a previous rollout to somehow bypass the new auth gate.
    const oldRows = authRows(x.stores.paths.auth),
      original = Object.fromEntries(Object.entries(x.stores.paths).map(([k, p]) => [k, fs.readFileSync(p)]));
    const before = currentLlmFingerprint(DB, fs, crypto, x.stores.paths.auth, 'auth');
    const sealed = join(dirname(x.stores.paths.auth), 'sealed-auth.sqlite');
    fs.writeFileSync(sealed, fs.readFileSync(x.stores.paths.auth), { mode: 0o600 });
    const sealing = new DB(sealed);
    sealing.pragma('journal_mode=DELETE');
    sealing.close();
    const qualified = qualifyPublicAuthSnapshot(ROOT, {
      DB,
      snapshotPath: sealed,
      environment: infraAuthEnvironment,
      migrate: true,
    });
    const argv = [...x.argv, PUBLIC_IMAGE_OPERATIONS_ACK, PUBLIC_AUTH_A3_MIGRATION_ACK],
      at = x.events.length;
    let result;
    try {
      result = await publicLlmStand(argv, x.options);
    } catch (error) {
      const p = join(x.f.stand, 'llm-deployments');
      for (const n of fs.existsSync(p) ? fs.readdirSync(p) : []) {
        const auth = join(p, n, 'fenced/core/auth.sqlite');

        if (fs.existsSync(auth)) {
          t.diagnostic(
            JSON.stringify({
              journalHeader: [...fs.readFileSync(auth).subarray(18, 20)],
              wal: fs.existsSync(auth + '-wal'),
              shm: fs.existsSync(auth + '-shm'),
            }),
          );
        }
      }
      t.diagnostic(
        JSON.stringify({
          error: String(error),
          diagnostic: x.diagnostics.at(-1),
          events: x.events.slice(at),
          recent: x.calls.slice(-3).map((a) => a.slice(0, 3)),
        }),
      );
      throw error;
    }
    assert.equal(result.outcome, 'ready');
    assert.equal(result.authMigrated, true);
    assert.deepEqual(authRows(x.stores.paths.auth), oldRows);
    assert.equal(currentLlmFingerprint(DB, fs, crypto, x.stores.paths.auth, 'auth'), qualified.expected);
    for (const name of ['report', 'history', 'quota']) {
      assert.deepEqual(fs.readFileSync(x.stores.paths[name]), original[name]);
    }
    const parent = join(x.f.stand, 'llm-deployments');
    const name = fs
      .readdirSync(parent)
      .find((n) => fs.existsSync(join(parent, n, 'auth-schema-migration.json')));
    assert.ok(name);
    const audit = join(parent, name),
      receiptPath = join(audit, 'auth-schema-migration.json');
    const receipt = JSON.parse(fs.readFileSync(receiptPath));
    assert.deepEqual(receipt, qualified);
    assert.equal(receipt.before, before);
    ordinaryDeployment(audit, name).verify();
    const receiptBytes = fs.readFileSync(receiptPath);
    const invalid = [
      null,
      { ...receipt, extra: true },
      { ...receipt, constructorPasses: 1 },
      { ...receipt, migration: 'none' },
      { ...receipt, before: 'f'.repeat(64) },
      { ...receipt, expected: receipt.before },
      { ...receipt, expected: 'invalid' },
    ];
    for (const key of Object.keys(receipt)) {
      const bad = { ...receipt };
      delete bad[key];
      invalid.push(bad);
    }
    for (const bad of invalid) {
      fs.writeFileSync(receiptPath, JSON.stringify(bad));
      assert.throws(() => ordinaryDeployment(audit, name));
    }
    fs.writeFileSync(receiptPath, receiptBytes);
    ordinaryDeployment(audit, name).verify();
    for (const phase of ['fenced', 'before-api', 'after-api']) {
      const snapshot = join(audit, phase, 'core/auth.sqlite');
      assert.equal(
        currentLlmFingerprint(DB, fs, crypto, snapshot, 'auth'),
        phase === 'after-api' ? receipt.expected : receipt.before,
      );
    }
    const populated = new DB(x.stores.paths.auth);
    populated.prepare('UPDATE user_auth_state SET generation=8 WHERE user_id=?').run('1'.repeat(32));
    populated
      .prepare('INSERT INTO password_resets VALUES(?,?,?,?)')
      .run('c'.repeat(64), '1'.repeat(32), 8, 4102444800000);
    populated.close();
    const populatedHash = currentLlmFingerprint(DB, fs, crypto, x.stores.paths.auth, 'auth');
    const atReplay = x.events.length;
    await assert.rejects(publicLlmStand(argv, x.options));
    assert.ok(
      !x.events.slice(atReplay).some((e) => /^(stop:(web|api|worker|egress|llm-egress)|up:|build:)/.test(e)),
    );
    assert.equal(fs.existsSync(join(x.f.stand, '.operation.lock')), false);
    assert.equal((await publicLlmStand(x.argv, x.options)).outcome, 'ready');
    assert.equal(currentLlmFingerprint(DB, fs, crypto, x.stores.paths.auth, 'auth'), populatedHash);
    assert.deepEqual(authRows(x.stores.paths.auth), oldRows);
    for (const name of ['report', 'history', 'quota']) {
      assert.deepEqual(fs.readFileSync(x.stores.paths[name]), original[name]);
    }
    assert.deepEqual(x.f.volumes, x.before.volumes);
    assert.equal(
      JSON.parse(fs.readFileSync(join(x.f.stand, 'llm-profile.json'))).operations,
      PUBLIC_IMAGE_OPERATIONS,
    );
  },
);

for (const mode of ['missing-ack', 'replayed-ack', 'partial', 'unknown']) {
  test(`A3 ${mode} refuses before application lifecycle`, { timeout: 30000 }, async (t) => {
    const x = fullV6Engine(t, { authA2: mode !== 'replayed-ack', priorV6: true });

    if (mode === 'partial' || mode === 'unknown') {
      const db = new DB(x.stores.paths.auth);

      if (mode === 'partial') {
        db.exec('CREATE TABLE user_auth_state(user_id TEXT PRIMARY KEY,generation INTEGER)');
      } else {
        db.pragma('user_version=1');
      }

      db.close();
    }

    const argv = mode === 'missing-ack' ? x.argv : [...x.argv, PUBLIC_AUTH_A3_MIGRATION_ACK];
    const at = x.events.length;
    await assert.rejects(publicLlmStand(argv, x.options));
    assert.ok(
      x.calls.some((a) => a[0] === 'create' && a.at(-1) === PUBLIC_AUTH_SCHEMA_PREFLIGHT_PROGRAM),
      'must exercise actual auth preflight, not an earlier unrelated fixture rejection',
    );
    assert.ok(
      !x.events.slice(at).some((e) => /^(stop:(web|api|worker|egress|llm-egress)|up:|build:)/.test(e)),
    );

    if (fs.existsSync(join(x.f.stand, '.operation.lock'))) {
      const calls = x.calls.length;
      await assert.rejects(publicLlmStand(argv, x.options));
      assert.equal(x.calls.length, calls);
    }
  });
}

test(
  'A3 sealed snapshot sidecars refuse and retain exact source bytes and identities',
  { timeout: 15000 },
  (t) => {
    const stores = existingFourStores(t, { authA2: true }),
      original = fs.readFileSync(stores.paths.auth);
    for (const suffix of ['-wal', '-shm', '-journal']) {
      const path = join(dirname(stores.paths.auth), 'sealed-' + suffix.slice(1) + '.sqlite');
      fs.writeFileSync(path, original, { mode: 0o600 });
      fs.writeFileSync(path + suffix, Buffer.from('synthetic retained sidecar evidence'), { mode: 0o600 });
      const stamp = (p) => {
        const s = fs.lstatSync(p);

        return [s.dev, s.ino, s.mode, s.nlink, s.size, s.mtimeMs, s.ctimeMs];
      };
      const before = [stamp(path), stamp(path + suffix)],
        sidecar = fs.readFileSync(path + suffix);
      const Reader = sealedSnapshotDatabase(DB);
      assert.throws(() => new Reader(path, { readonly: true, fileMustExist: true }));
      for (const migrate of [true, false]) {
        assert.throws(() =>
          qualifyPublicAuthSnapshot(ROOT, {
            DB,
            snapshotPath: path,
            environment: infraAuthEnvironment,
            migrate,
          }),
        );
      }
      assert.deepEqual(fs.readFileSync(path), original);
      assert.deepEqual(fs.readFileSync(path + suffix), sidecar);
      assert.deepEqual([stamp(path), stamp(path + suffix)], before);
    }
    stores.verify();
  },
);

test(
  'A3 real WAL SQLite backup plus fingerprint must qualify without weakening snapshot fences',
  { timeout: 15000 },
  async (t) => {
    const stores = existingFourStores(t, { authA2: true });
    const target = join(dirname(stores.paths.auth), 'wal-backup.sqlite');
    const source = new DB(stores.paths.auth, { readonly: true });
    try {
      await source.backup(target);
    } finally {
      source.close();
    }
    fs.chmodSync(target, 0o600);
    const bytes = fs.readFileSync(target),
      identity = fs.lstatSync(target);
    for (const suffix of ['-wal', '-shm', '-journal']) {
      assert.equal(fs.existsSync(target + suffix), false);
    }
    const before = currentLlmFingerprint(DB, fs, crypto, target, 'auth');
    t.diagnostic(
      JSON.stringify({
        journalHeader: [...fs.readFileSync(target).subarray(18, 20)],
        wal: fs.existsSync(target + '-wal'),
        shm: fs.existsSync(target + '-shm'),
      }),
    );
    // Mirrors verifyExistingStores: fingerprint precedes qualification. Do not
    // switch journal mode or unlink sidecars to manufacture a coordinator PASS.
    const receipt = qualifyPublicAuthSnapshot(ROOT, {
      DB,
      snapshotPath: target,
      environment: infraAuthEnvironment,
      migrate: true,
    });
    assert.equal(receipt.before, before);
    assert.equal(receipt.constructorPasses, 2);
    assert.deepEqual(fs.readFileSync(target), bytes);
    const after = fs.lstatSync(target);
    assert.deepEqual(
      [after.dev, after.ino, after.mode, after.size, after.mtimeMs, after.ctimeMs],
      [identity.dev, identity.ino, identity.mode, identity.size, identity.mtimeMs, identity.ctimeMs],
    );
    for (const suffix of ['-wal', '-shm', '-journal']) {
      assert.equal(fs.existsSync(target + suffix), false);
    }
  },
);

test('INFRA operations selection persists on ordinary followup and rejects downgrade or spurious first activation', () => {
  const old = selection(),
    upgraded = selectOpenAiOperations(old, old, true);
  assert.equal(upgraded.operations, PUBLIC_IMAGE_OPERATIONS);
  assert.deepEqual(selectOpenAiOperations(old, upgraded), upgraded);
  assert.equal(Object.hasOwn(old, 'operations'), false);
  assert.throws(() => selectOpenAiOperations(upgraded, old));
  assert.throws(() => selectOpenAiOperations(old, old.openrouter, true));
  assert.throws(() => validateOpenAiBuildDeployment({ prior: upgraded, next: old }));
  for (const operations of [null, '', 'public-images-v1', true]) {
    assert.throws(() => validateOpenAiDeployment({ ...old, operations }));
  }
});

test('INFRA operations strict logging and exact egress command preserve other limits', () => {
  const old = selection(),
    s = selectOpenAiOperations(old, old, true);
  const before = expectedOpenAiConfig(ROOT, null, old),
    model = expectedOpenAiConfig(ROOT, null, s);
  validateOpenAiConfig(model, ROOT, null, s);
  for (const role of PUBLIC_IMAGE_OPERATION_ROLES) {
    assert.deepEqual(model.services[role].logging, {
      driver: 'json-file',
      options: { 'max-size': '10m', 'max-file': '3' },
    });
    const normalized = structuredClone(model.services[role]);
    delete normalized.logging;

    if (role === 'egress') {
      assert.deepEqual(normalized.command, PUBLIC_IMAGE_EGRESS_COMMAND);
      normalized.command = before.services.egress.command;
    }

    assert.deepEqual(normalized, before.services[role]);
    for (const logging of [
      undefined,
      { driver: 'none', options: {} },
      { driver: 'json-file', options: {} },
      { driver: 'json-file', options: { 'max-size': '11m', 'max-file': '3' } },
      { driver: 'json-file', options: { 'max-size': '10m', 'max-file': '4' } },
      { ...structuredClone(PUBLIC_IMAGE_LOGGING), extra: true },
    ]) {
      const bad = structuredClone(model);
      bad.services[role].logging = logging;
      assert.throws(() => validateOpenAiConfig(bad, ROOT, null, s));
    }
  }
  assert.deepEqual(model.networks, before.networks);
  assert.deepEqual(model.volumes, before.volumes);
  for (const command of [
    ['python', '-I', 'proxy.py'],
    ['python', '-I', 'proxy.py', '--public-images-v'],
    ['sh', '-c', 'python proxy.py --public-images-v2'],
    [...PUBLIC_IMAGE_EGRESS_COMMAND, '--extra'],
  ]) {
    const bad = structuredClone(model);
    bad.services.egress.command = command;
    assert.throws(() => validateOpenAiConfig(bad, ROOT, null, s));
  }
  const spec = model.services.egress,
    image = { Config: {} };
  const container = {
    Config: { Env: [], Cmd: [...PUBLIC_IMAGE_EGRESS_COMMAND] },
    HostConfig: { LogConfig: { Type: 'json-file', Config: { 'max-size': '10m', 'max-file': '3' } } },
    Path: 'python',
    Args: PUBLIC_IMAGE_EGRESS_COMMAND.slice(1),
  };
  const stripped = stripOpenAiContainer(container, 'egress', spec, image, s);
  assert.deepEqual(stripped.item.Config.Cmd, ['python', '-I', 'proxy.py']);
  assert.deepEqual(container.Config.Cmd, PUBLIC_IMAGE_EGRESS_COMMAND, 'inspection must not mutate input');
  for (const change of [
    (c) => {
      c.HostConfig.LogConfig.Config['max-size'] = '1g';
    },
    (c) => {
      c.Config.Cmd.pop();
    },
    (c) => {
      c.Path = 'sh';
    },
    (c) => {
      c.Args = ['-I', 'proxy.py'];
    },
  ]) {
    const bad = structuredClone(container);
    change(bad);
    assert.throws(() => stripOpenAiContainer(bad, 'egress', spec, image, s));
  }
});

function infraMaintenance(t, { failure, phase, store } = {}) {
  const f = maintenanceFixture(t, failure);

  if (phase) {
    const snapshot = f.ops.snapshot;
    f.ops.snapshot = async (name) => {
      if (name === phase) {
        const db = new DB(f.stores[store]);
        try {
          db.prepare('UPDATE evidence SET note=?').run('drift');
        } finally {
          db.close();
        }
      }

      return snapshot(name);
    };
  }

  return f;
}

const infraSequence = [
  'preflight',
  'intent',
  'stop:web',
  'stop:api',
  'drain',
  'stop:worker',
  'stop:egress',
  'stop:llm-egress',
  'snapshot:fenced',
  'validateBaseline',
  'candidate',
  'verifyExistingStores',
  'up:egress',
  'up:llm-egress',
  'up:openai-egress',
  'up:worker',
  'ready:worker',
  'snapshot:before-api',
  'up:api',
  'ready:api',
  'snapshot:after-api',
  'publish',
  'up:web',
  'ready:web',
  'complete',
];
test('INFRA preserving upgrade maintenance orders replacements and four-store fences before web-last', async (t) => {
  const f = infraMaintenance(t);
  assert.deepEqual(await executeOpenAiMaintenance(f.ops, { upgradeWorkerEgress: true }), {
    outcome: 'ready',
    generationVerified: false,
    historyMigrated: false,
  });
  assert.deepEqual(f.events, infraSequence);
  assert.equal(f.state(), 'READY');
  f.verify();
});
for (const phase of ['before-api', 'after-api']) {
  for (let store = 0; store < 4; store++) {
    test(`INFRA upgrade ${phase} store ${store} drift holds admission closed`, async (t) => {
      const f = infraMaintenance(t, { phase, store });
      await assert.rejects(executeOpenAiMaintenance(f.ops, { upgradeWorkerEgress: true }));
      assert.equal(f.state(), 'HOLD');
      assert.ok(!f.events.includes('publish'));
      assert.ok(!f.events.includes('up:web'));

      if (phase === 'before-api') {
        assert.ok(!f.events.includes('up:api'));
      }

      const db = new DB(f.stores[store], { readonly: true });
      try {
        assert.equal(db.prepare('SELECT note FROM evidence').get().note, 'drift');
      } finally {
        db.close();
      }
    });
  }
}
for (const failure of [
  'stop:egress',
  'stop:llm-egress',
  'candidate',
  'up:egress',
  'up:llm-egress',
  'up:worker',
  'ready:worker',
]) {
  test(`INFRA uncertain ${failure} stops at first boundary without automatic retry`, async (t) => {
    const f = infraMaintenance(t, { failure });
    await assert.rejects(executeOpenAiMaintenance(f.ops, { upgradeWorkerEgress: true }));
    assert.deepEqual(f.events, infraSequence.slice(0, infraSequence.indexOf(failure) + 1));
    assert.equal(f.state(), 'HOLD');
    f.verify();
  });
}

test(
  'INFRA full coordinator upgrade READY then ordinary followup retains operations and immutable egress metadata',
  { timeout: 240000 },
  async (t) => {
    const x = fullV6Engine(t);
    await publicLlmStand(x.argv, x.options); // Establish an actual persisted v6, not a fabricated profile.
    const previous = structuredClone(x.f.containers),
      at = x.events.length;
    let result;
    try {
      result = await publicLlmStand([...x.argv, PUBLIC_IMAGE_OPERATIONS_ACK], x.options);
    } catch (error) {
      t.diagnostic(
        JSON.stringify({
          diagnostic: x.diagnostics.at(-1),
          events: x.events.slice(at),
          recent: x.calls.slice(-2),
        }),
      );
      throw error;
    }
    assert.equal(result.outcome, 'ready');
    x.stores.verify();
    assert.equal(
      JSON.parse(fs.readFileSync(join(x.f.stand, 'llm-profile.json'))).operations,
      PUBLIC_IMAGE_OPERATIONS,
    );
    for (const role of ['worker', 'egress', 'llm-egress']) {
      const current = x.f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === role);
      assert.notEqual(
        current.Id,
        previous.find((c) => c.Config.Labels['com.docker.compose.service'] === role).Id,
      );
      assert.deepEqual(current.HostConfig.LogConfig, {
        Type: 'json-file',
        Config: { 'max-size': '10m', 'max-file': '3' },
      });
    }
    assert.deepEqual(
      x.events.slice(at).filter((e) => e.startsWith('up:')),
      ['up:egress', 'up:llm-egress', 'up:openai-egress', 'up:worker', 'up:api', 'up:web'],
    );
    const audits = fs.readdirSync(join(x.f.stand, 'llm-deployments'));
    const upgradedAudit = audits.find(
      (n) =>
        JSON.parse(fs.readFileSync(join(x.f.stand, 'llm-deployments', n, 'build-checkpoint.json'))).deployment
          .next.operations,
    );
    const audit = join(x.f.stand, 'llm-deployments', upgradedAudit);
    const receipt = JSON.parse(fs.readFileSync(join(audit, 'image-retention.json')));
    validatePublicLlmRetentionReceipt(receipt, upgradedAudit);
    assert.deepEqual(Object.keys(receipt.images).sort(), [
      'api',
      'egress',
      'llm-egress',
      'openai-egress',
      'web',
      'worker',
    ]);
    for (const role of ['egress', 'worker']) {
      const old = previous.find((c) => c.Config.Labels['com.docker.compose.service'] === role);
      assert.equal(receipt.images[role].image.Id, old.Image);
      assert.deepEqual(x.allImages.get(old.Image).Config, receipt.images[role].image.Config);
    }
    const bad = structuredClone(receipt);
    delete bad.images.egress;
    assert.throws(() => validatePublicLlmRetentionReceipt(bad, upgradedAudit));
    for (const phase of ['fenced', 'before-api', 'after-api']) {
      for (const group of ['core', 'llm']) {
        for (const role of ['auth', 'ledger']) {
          assert.ok(fs.statSync(join(audit, phase, group, role + '.sqlite')).size > 0);
        }
      }
    }
    for (const group of ['core', 'llm']) {
      for (const role of ['auth', 'ledger']) {
        const snapshots = ['fenced', 'before-api', 'after-api'].map((phase) =>
          createHash('sha256')
            .update(fs.readFileSync(join(audit, phase, group, role + '.sqlite')))
            .digest('hex'),
        );
        assert.equal(new Set(snapshots).size, 1, `${group}/${role} snapshot bytes differ`);
      }
    }
    const retained = structuredClone(x.f.containers),
      followupAt = x.events.length;
    // The original operator descriptor deliberately still lacks operations.
    assert.equal(
      Object.hasOwn(
        JSON.parse(fs.readFileSync(join(x.settingsPath, 'openai-deployment.json'))),
        'operations',
      ),
      false,
    );
    assert.equal((await publicLlmStand(x.argv, x.options)).outcome, 'ready');
    x.stores.verify();
    assert.equal(
      JSON.parse(fs.readFileSync(join(x.f.stand, 'llm-profile.json'))).operations,
      PUBLIC_IMAGE_OPERATIONS,
    );
    for (const role of ['worker', 'egress', 'llm-egress']) {
      const current = x.f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === role);
      const prior = retained.find((c) => c.Config.Labels['com.docker.compose.service'] === role);
      assert.deepEqual({ ...current, State: null }, { ...prior, State: null });
      assert.equal(current.State.Running, true);
    }
    assert.deepEqual(
      x.events.slice(followupAt).filter((e) => e.startsWith('up:')),
      ['up:openai-egress', 'up:api', 'up:web'],
    );
    assert.deepEqual(x.f.volumes, x.before.volumes);
    for (const network of x.before.networks) {
      assert.equal(x.f.networks.find((n) => n.Name === network.Name).Id, network.Id);
    }
    for (const name of ['profile.json', 'scan-jwt', 'compose.cve.json']) {
      assert.deepEqual(fs.readFileSync(join(x.f.stand, name)), x.originalState[name]);
    }
    assert.equal(fs.existsSync(join(x.f.stand, '.operation.lock')), false);
    // A saved receipt or retained name cannot stand in for lost immutable metadata.
    x.allImages.delete(receipt.images.egress.image.Id);
    const beforeMissing = x.events.length;
    await assert.rejects(publicLlmStand(x.argv, x.options));
    assert.ok(!x.events.slice(beforeMissing).some((e) => /^(stop:|up:|build:)/.test(e)));
    x.stores.verify();
  },
);

test(
  'INFRA full coordinator uncertain worker replacement retains persisted HOLD and rejects blind retry before dispatch',
  { timeout: 180000 },
  async (t) => {
    const x = fullV6Engine(t);
    await publicLlmStand(x.argv, x.options);
    const run = x.options.run;
    let replaced = false;
    x.options.run = async (args, opts) => {
      const result = await run(args, opts);

      if (args[0] === 'compose' && args.includes('up') && args.at(-1) === 'worker') {
        replaced = true;
        throw Error('synthetic lost reply after accepted replacement');
      }

      return result;
    };
    const at = x.events.length,
      argv = [...x.argv, PUBLIC_IMAGE_OPERATIONS_ACK];
    await assert.rejects(publicLlmStand(argv, x.options), /HOLD/);
    assert.equal(replaced, true);
    x.stores.verify();
    assert.ok(fs.existsSync(join(x.f.stand, '.operation.lock/mutation.json')));
    assert.ok(!x.events.slice(at).includes('up:api'));
    assert.ok(!x.events.slice(at).includes('up:web'));
    assert.equal(
      x.f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === 'web').State.Running,
      false,
    );
    assert.equal(JSON.parse(fs.readFileSync(join(x.f.stand, 'llm-profile.json'))).operations, undefined);
    const calls = x.calls.length;
    await assert.rejects(publicLlmStand(argv, x.options));
    assert.equal(x.calls.length, calls);
  },
);

test(
  'full v6 fake engine reaches actual READY with retained identities, four stores, immutable pins and web LAST',
  { timeout: 120000 },
  async (t) => {
    const x = fullV6Engine(t);
    let result;
    try {
      result = await publicLlmStand(x.argv, x.options);
    } catch (error) {
      assert.fail(
        `actual coordinator refused: ${error.message}; diagnostic=${JSON.stringify(x.diagnostics)}; recent=${JSON.stringify(x.calls.slice(-3).map((args) => args.slice(0, 3)))}`,
      );
    }
    assert.equal(result.outcome, 'ready');
    assert.equal(x.f.containers.length, 8);
    assert.equal(x.f.networks.length, 8);
    x.stores.verify();
    for (const role of ['auth-volume-init', 'scan-volume-init', 'worker', 'egress', 'llm-egress']) {
      const old = x.before.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === role);
      const current = x.f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === role);
      assert.equal(current.Id, old.Id);
      assert.equal(current.Image, old.Image);
      assert.deepEqual(current.Config, old.Config);
    }
    for (const network of x.before.networks) {
      assert.equal(x.f.networks.find((n) => n.Name === network.Name).Id, network.Id);
    }
    assert.deepEqual(x.f.volumes, x.before.volumes);
    for (const name of ['profile.json', 'scan-jwt', 'compose.cve.json']) {
      assert.deepEqual(fs.readFileSync(join(x.f.stand, name)), x.originalState[name]);
    }
    const ups = x.events.filter((event) => event.startsWith('up:'));
    assert.deepEqual(ups, ['up:openai-egress', 'up:api', 'up:web']);
    assert.ok(x.events.indexOf('ready:api') < x.events.indexOf('up:web'));
    assert.equal(x.events.filter((event) => event === 'web:unauthorized-probe').length, 3);
    assert.ok(!fs.existsSync(join(x.f.stand, '.operation.lock')));
    const audits = fs.readdirSync(join(x.f.stand, 'llm-deployments'));
    assert.equal(audits.length, 1);
    const audit = join(x.f.stand, 'llm-deployments', audits[0]);
    assert.equal(JSON.parse(fs.readFileSync(join(audit, 'complete.json'))).preserved, true);
    const checkpoint = JSON.parse(fs.readFileSync(join(audit, 'build-checkpoint.json')));
    assert.equal(checkpoint.version, 2);
    assert.equal(checkpoint.deployment.next.version, 6);
    const retention = JSON.parse(fs.readFileSync(join(audit, 'image-retention.json')));
    assert.equal(retention.version, 2);
    for (const phase of ['fenced', 'before-api', 'after-api']) {
      for (const group of ['core', 'llm']) {
        for (const role of ['auth', 'ledger']) {
          assert.ok(fs.statSync(join(audit, phase, group, role + '.sqlite')).size > 0);
        }
      }
    }
    for (const c of x.f.containers) {
      assertNoOpenAiDockerSecret(c.Config);
    }
    const api = x.f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === 'api');
    assert.deepEqual(api.Config.Entrypoint, bootstrap.API_ENTRYPOINT);
    assert.deepEqual(api.Config.Cmd, bootstrap.API_COMMAND);
    assert.equal(api.Mounts.find((m) => m.Destination === '/run/openai-secrets').RW, false);
    const pins = JSON.parse(fs.readFileSync(join(x.f.stand, 'compose.images.json'))).services;
    assert.equal(Object.keys(pins).length, 8);
    assert.equal(JSON.parse(fs.readFileSync(join(x.f.stand, 'llm-profile.json'))).version, 6);
    for (const c of x.f.containers) {
      assert.equal(pins[c.Config.Labels['com.docker.compose.service']].image, c.Image);
    }
    assert.deepEqual(
      Object.keys(retention.images).sort(),
      ['api', 'llm-egress', 'web', 'worker'],
      'exact legacy-to-v6 retention roles',
    );
    for (const old of x.before.containers) {
      assert.ok(x.allImages.has(old.Image), 'all prior immutable image IDs remain available');
    }
    for (const row of Object.values(retention.images)) {
      assert.ok(x.allImages.get(row.image.Id).RepoTags.includes(row.tag));
    }
    const jwt = x.originalState['scan-jwt'].toString(),
      jwtHash = createHash('sha256').update(jwt).digest('hex');
    const inspectArtifacts = (directory) => {
      for (const name of fs.readdirSync(directory)) {
        const path = join(directory, name);

        if (fs.statSync(path).isDirectory()) {
          inspectArtifacts(path);
        } else if (name.endsWith('.json')) {
          const text = fs.readFileSync(path, 'utf8');
          assert.ok(!text.includes(jwt) && !text.includes(jwtHash), 'no raw/hashed JWT in audit artifacts');
          assert.ok(!text.includes(secret), 'no synthetic API key in audit artifacts');
        }
      }
    };
    inspectArtifacts(audit);
    assert.ok(x.logs.some((line) => line.includes('READY')));
    assert.ok(
      x.logs.every((line) => !line.includes(jwt) && !line.includes(jwtHash) && !line.includes(secret)),
    );
  },
);

for (const fault of ['candidate-web-build', 'existing-quota-incompatible']) {
  test(
    `full v6 fake engine ${fault}: persisted HOLD, no reopening/publication, no blind retry`,
    { timeout: 120000 },
    async (t) => {
      const x = fullV6Engine(t, fault === 'candidate-web-build' ? { failBuild: true } : { maxRows: '2' });
      await assert.rejects(publicLlmStand(x.argv, x.options), (error) => {
        assert.match(
          error.message,
          fault === 'candidate-web-build' ? /phase=build-submit-web/ : /phase=verify-existing-quota/,
        );

        return true;
      });
      x.stores.verify();
      assert.ok(
        !x.events.some((event) => event.startsWith('up:')),
        'no candidate service or web may reopen after failure',
      );
      assert.ok(!x.logs.some((line) => line.includes('READY')));
      for (const [name, bytes] of Object.entries(x.originalState)) {
        assert.deepEqual(fs.readFileSync(join(x.f.stand, name)), bytes, 'unpublished prior state ' + name);
      }
      for (const old of x.before.containers) {
        const current = x.f.containers.find((c) => c.Id === old.Id);
        assert.ok(current, 'prior resource ID retained');
        assert.equal(current.Image, old.Image);
        assert.deepEqual(current.Config, old.Config);
      }
      const lock = join(x.f.stand, '.operation.lock');
      assert.ok(fs.existsSync(lock));
      const auditNames = fs.readdirSync(join(x.f.stand, 'llm-deployments'));
      assert.equal(auditNames.length, 1);
      const audit = join(x.f.stand, 'llm-deployments', auditNames[0]);
      assert.ok(!fs.existsSync(join(audit, 'complete.json')));
      assert.equal(JSON.parse(fs.readFileSync(join(lock, 'mutation.json'))).command, 'public-openai-up');
      assert.equal(JSON.parse(fs.readFileSync(join(lock, 'build-checkpoint.json'))).version, 2);
      assert.equal(JSON.parse(fs.readFileSync(join(audit, 'image-retention.json'))).version, 2);

      if (fault === 'candidate-web-build') {
        assert.deepEqual(JSON.parse(fs.readFileSync(join(lock, 'build-failure.json'))), {
          version: 2,
          phase: 'build-submit-web',
          role: 'web',
          category: 'guard',
        });
      }

      const evidence = fs
        .readdirSync(lock)
        .sort()
        .map((name) => [
          name,
          fs.statSync(join(lock, name)).isFile() ? fs.readFileSync(join(lock, name)) : null,
        ]);
      const beforeRetry = x.calls.length;
      await assert.rejects(publicLlmStand(x.argv, x.options));
      assert.equal(x.calls.length, beforeRetry, 'held deployment must refuse before touching fake engine');
      for (const [name, bytes] of evidence) {
        if (bytes) {
          assert.deepEqual(fs.readFileSync(join(lock, name)), bytes, 'retry preserves evidence');
        }
      }
    },
  );
}

test(
  'incident renderer never relaxes actual API HostConfig core=0/0 requirement',
  { timeout: 15000 },
  (t) => {
    const x = fullV6Engine(t),
      { container, model, image } = x.candidateApi();
    const validate = (value) =>
      validatePublicLlmContainer(
        value,
        'api',
        model.services.api,
        image,
        model,
        { secret: x.originalState['scan-jwt'].toString() },
        x.s,
      );
    assert.doesNotThrow(() => validate(container));
    for (const limits of [
      undefined,
      [],
      [{}],
      [{ Name: 'core' }],
      [{ Name: 'core', Soft: 0 }],
      [{ Name: 'core', Hard: 0 }],
      [{ Name: 'core', Soft: 1, Hard: 0 }],
      [{ Name: 'core', Soft: 0, Hard: 1 }],
      [{ Name: 'core', Soft: -1, Hard: -1 }],
      [{ Name: 'core', Soft: 0, Hard: 0, Extra: 0 }],
      [
        { Name: 'core', Soft: 0, Hard: 0 },
        { Name: 'core', Soft: 0, Hard: 0 },
      ],
    ]) {
      const bad = structuredClone(container);
      bad.HostConfig.Ulimits = limits;
      assert.throws(() => validate(bad), JSON.stringify(limits));
    }
  },
);

async function prebuildIncidentFixture(t) {
  const x = fullV6Engine(t, { prebuildHold: true });
  await assert.rejects(publicLlmStand(x.argv, x.options), /phase=build-config/);
  const lock = join(x.f.stand, '.operation.lock');
  const audits = fs.readdirSync(join(x.f.stand, 'llm-deployments'));
  assert.equal(audits.length, 1);
  const audit = join(x.f.stand, 'llm-deployments', audits[0]);

  return { ...x, lock, audit, auditName: audits[0] };
}

test(
  'prebuild incident HOLD reproduces unchanged 7/6 IDs and fenced four stores with no build/retention/start',
  { timeout: 60000 },
  async (t) => {
    const x = await prebuildIncidentFixture(t);
    x.stores.verify();
    assert.equal(x.f.containers.length, 7);
    assert.equal(x.f.networks.length, 6);
    assert.ok(!x.events.some((event) => /^(build:|retain:|up:)/.test(event)));
    assert.ok(!fs.existsSync(join(x.lock, 'build-checkpoint.json')));
    assert.ok(!fs.existsSync(join(x.audit, 'image-retention.json')));
    assert.ok(!fs.existsSync(join(x.audit, 'complete.json')));
    for (const old of x.before.containers) {
      const current = x.f.containers.find((c) => c.Id === old.Id);
      assert.ok(current);
      assert.equal(current.Image, old.Image);
      assert.deepEqual(current.Config, old.Config);
    }
    for (const [name, bytes] of Object.entries(x.originalState)) {
      assert.deepEqual(fs.readFileSync(join(x.f.stand, name)), bytes);
    }
    const evidence = fs.readdirSync(x.lock).sort();
    for (const group of ['core', 'llm']) {
      for (const role of ['auth', 'ledger']) {
        assert.ok(fs.statSync(join(x.audit, 'fenced', group, role + '.sqlite')).size > 0);
      }
    }
    const calls = x.calls.length;
    await assert.rejects(publicLlmStand(x.argv, x.options));
    assert.equal(x.calls.length, calls, 'normal rollout never re-enters an active HOLD');
    assert.deepEqual(fs.readdirSync(x.lock).sort(), evidence);
  },
);

const restoreCheckArgs = ['check-restore-v5', '--audit', OPENAI_PREBUILD_RESTORE.audit];
const restoreArgs = (review) => [
  'restore-v5-first',
  '--audit',
  OPENAI_PREBUILD_RESTORE.audit,
  '--review',
  review,
  '--ack-new-current-authority',
  '--ack-restore-v5-only',
];
const lifecycle = (args) =>
  args[0] === 'create' ||
  (args[0] === 'compose' && !args.includes('config')) ||
  (args[0] === 'container' && ['start', 'stop', 'rm', 'exec'].includes(args[1]));
async function restoreV5Fixture(t, { ledgerMiB = 0, ledgerBytes = null } = {}) {
  const x = fullV6Engine(t, { prebuildHold: true, priorV5: true, ledgerMiB, ledgerBytes });
  await assert.rejects(publicLlmStand(x.argv, x.options), /phase=build-config/);
  const parent = join(x.f.stand, 'llm-deployments'),
    oldName = fs.readdirSync(parent)[0];
  const audit = join(parent, OPENAI_PREBUILD_RESTORE.audit),
    lock = join(x.f.stand, '.operation.lock');
  fs.renameSync(join(parent, oldName), audit);
  const path = join(lock, 'helper-fenced-submission.json'),
    submission = JSON.parse(fs.readFileSync(path));
  submission.name = `${PROJECT}-llm-${OPENAI_PREBUILD_RESTORE.audit.slice(7)}-fenced`;
  fs.writeFileSync(path, JSON.stringify(submission));
  const engine = x.options.run;
  function HostCopiesOnlyDatabase(path, ...args) {
    assert.ok(
      !String(path).startsWith(audit + '/fenced/'),
      'original incident snapshot must never be opened by host SQLite',
    );
    assert.ok(
      !Object.values(x.stores.paths).includes(path),
      'live store must never be opened by host SQLite',
    );

    return new DB(path, ...args);
  }

  const options = {
    root: x.f.root,
    home: x.home,
    Database: HostCopiesOnlyDatabase,
    ambient: {},
    run: engine,
    request: async (url, init) => {
      assert.equal(init.redirect, 'error');
      assert.ok(url.startsWith('http://127.0.0.1:8081/'));
      x.events.push('restore-web:' + new URL(url).pathname);

      return { status: new URL(url).pathname === '/' ? 200 : 401, body: { cancel: async () => {} } };
    },
  };
  const originals = captureOpenAiRestoreEvidenceForTest(audit),
    originalLock = captureOpenAiRestoreEvidenceForTest(lock);

  return {
    ...x,
    options,
    audit,
    lock,
    originals,
    originalLock,
    engine,
    archive: join(
      x.f.stand,
      'exact-recovery-compensations',
      'openai-prebuild-' + OPENAI_PREBUILD_RESTORE.audit.slice(7),
    ),
  };
}

function captureOpenAiRestoreEvidenceForTest(root) {
  const files = new Map();
  const walk = (directory) => {
    for (const name of fs.readdirSync(directory)) {
      const path = join(directory, name);

      if (fs.statSync(path).isDirectory()) {
        walk(path);
      } else {
        files.set(path.slice(root.length + 1), {
          bytes: fs.readFileSync(path),
          inode: fs.statSync(path).ino,
        });
      }
    }
  };
  walk(root);

  return {
    files,
    verifyAt(target) {
      for (const [path, expected] of files) {
        assert.deepEqual(fs.readFileSync(join(target, path)), expected.bytes, path);
        assert.equal(
          fs.statSync(join(target, path)).ino,
          expected.inode,
          'original evidence must move, not be reconstructed',
        );
      }
    },
  };
}

test(
  'restore-v5 production entrypoint: readonly check, full compensation, archive and replay refusal',
  { timeout: 300000 },
  async (t) => {
    const x = await restoreV5Fixture(t),
      first = x.calls.length;
    const summary = await openAiPrebuildRestore(restoreCheckArgs, x.options);
    assert.equal(summary.publishedVersion, 5);
    assert.equal(summary.historicalPeerAuthority, false);
    assert.equal(summary.authority, 'new-current-v5-control-and-fenced-stores-v1');
    assert.equal(summary.lifecycle, false);
    const jwt = x.originalState['scan-jwt'].toString();
    assert.ok(!JSON.stringify(summary).includes(jwt));
    assert.ok(!JSON.stringify(summary).includes(createHash('sha256').update(jwt).digest('hex')));
    assert.ok(!x.calls.slice(first).some(lifecycle), 'check performs metadata/render only');
    x.originals.verifyAt(x.audit);
    x.originalLock.verifyAt(x.lock);
    x.stores.verify();
    const badTokenCalls = x.calls.length;
    await assert.rejects(openAiPrebuildRestore(restoreArgs('0'.repeat(64)), x.options));
    assert.ok(!x.calls.slice(badTokenCalls).some(lifecycle));
    assert.ok(!fs.existsSync(join(x.audit, OPENAI_PREBUILD_RESTORE.attempt)));
    const start = x.events.length;
    const result = await openAiPrebuildRestore(restoreArgs(summary.review), x.options);
    assert.deepEqual(result, {
      outcome: 'compensated-to-v5',
      generationVerified: false,
      openaiActivated: false,
    });
    assert.deepEqual(
      x.events.slice(start).filter((value) => /^start:(worker|api|web)$/.test(value)),
      ['start:worker', 'start:api', 'start:web'],
    );
    assert.equal(x.f.containers.length, 7);
    assert.equal(x.f.networks.length, 6);
    x.stores.verify();
    for (const old of x.before.containers) {
      const current = x.f.containers.find((c) => c.Id === old.Id);
      assert.ok(current);
      assert.equal(current.Image, old.Image);
      assert.deepEqual(current.Config, old.Config);
    }
    for (const [name, bytes] of Object.entries(x.originalState)) {
      assert.deepEqual(fs.readFileSync(join(x.f.stand, name)), bytes);
    }
    x.originals.verifyAt(join(x.archive, 'incident'));
    x.originalLock.verifyAt(join(x.archive, 'operation.lock'));
    assert.ok(!fs.existsSync(x.lock));
    assert.ok(!fs.existsSync(x.audit));
    assert.ok(!fs.existsSync(join(x.f.stand, '.recover-build-and-redeploy.lock')));
    assert.ok(fs.existsSync(join(x.archive, 'terminal-operation.lock/intent.json')));
    assert.ok(
      !fs.existsSync(join(x.archive, 'incident/complete.json')),
      'never fabricate deployment completion',
    );
    const receipt = JSON.parse(fs.readFileSync(join(x.archive, 'restored-v5.json')));
    assert.equal(receipt.outcome, 'compensated-to-v5');
    assert.equal(receipt.historicalPeerAuthority, false);
    const count = x.calls.length;
    await assert.rejects(openAiPrebuildRestore(restoreArgs(summary.review), x.options));
    assert.equal(x.calls.length, count, 'successful compensation cannot replay engine operations');
  },
);

test(
  'restore-v5 reviewed 30-minute continuation source remains pinned at 506 files / 24 modules',
  { timeout: 15000 },
  () => {
    const source = captureOpenAiRestoreSource(ROOT);
    assert.equal(source.digest, '64981cf5c5c1f7e68765b6839aa050671f879f25a7a9f91a65832678b7c01096');
    assert.equal(
      createHash('sha256')
        .update(fs.readFileSync(join(ROOT, 'scripts/public-openai-restore-fixture.mjs')))
        .digest('hex'),
      '29b84b0d4828d0c420ac715b78d698f5fc7027db4b6dca91d14661b90fbe974e',
    );
    assert.equal(source.files, 506);
    assert.equal(source.modules, 24);
    source.verify();
  },
);

test(
  'restore-v5 concrete check rejects adversarial prefix/schema/config/source/identity/consumer drift with zero lifecycle',
  { timeout: 300000 },
  async (t) => {
    const x = await restoreV5Fixture(t);
    await openAiPrebuildRestore(restoreCheckArgs, x.options); // Positive control before running any negative.
    const fileCases = [
      ['unknown stage', join(x.lock, 'llm-candidate/unapproved.json'), () => '{}'],
      ['unknown lock entry', join(x.lock, 'build-checkpoint.json'), () => '{}'],
      ['existing attempt replay', join(x.audit, 'restore-v5-first'), null],
      [
        'history schema3 receipt',
        join(x.audit, 'history-schema-preflight.json'),
        () => JSON.stringify({ version: 1, historyVersion: 3, migrateSummary: false }),
      ],
      [
        'wrong published v5',
        join(x.f.stand, 'llm-profile.json'),
        (text) => JSON.stringify({ ...JSON.parse(text), version: 4 }),
      ],
      [
        'unknown descriptor environment',
        join(x.settingsPath, 'openai-deployment.json'),
        (text) => {
          const s = JSON.parse(text);
          s.environment.UNKNOWN = 'no';

          return JSON.stringify(s);
        },
      ],
      [
        'candidate overlay drift',
        join(x.lock, 'llm-candidate/compose.llm-env.json'),
        (text) => {
          const c = JSON.parse(text);
          c.services.api.environment.OPENAI_TIMEOUT_MS = '2';

          return JSON.stringify(c);
        },
      ],
      ['JWT rotation', join(x.f.stand, 'scan-jwt'), () => 'cd'.repeat(48)],
      [
        'computed source import',
        join(x.f.root, 'scripts/public-cve-provision.mjs'),
        (text) => text + '\nconst p="./local-stand.mjs"; import(p);\n',
      ],
      ['extra snapshot file', join(x.audit, 'fenced/core/unknown.sqlite'), () => 'not sqlite'],
      ['snapshot byte drift', join(x.audit, 'fenced/llm/ledger.sqlite'), () => 'not sqlite'],
    ];
    for (const [label, path, transform] of fileCases) {
      await t.test(label, async () => {
        const before = fs.existsSync(path) ? fs.readFileSync(path) : null;
        const count = x.calls.length;
        try {
          if (transform === null) {
            fs.mkdirSync(path, { mode: 0o700 });
          } else {
            fs.writeFileSync(path, transform(before?.toString() ?? ''), { mode: 0o600 });
          }

          await assert.rejects(openAiPrebuildRestore(restoreCheckArgs, x.options), label);
          assert.ok(!x.calls.slice(count).some(lifecycle), label + ' must refuse before lifecycle');
        } finally {
          if (before) {
            fs.writeFileSync(path, before);
          } else {
            fs.rmSync(path, { recursive: true, force: true });
          }
        }
      });
    }
    const oldEngine = x.options.run;
    const metadataCases = [
      ['daemon drift', (args) => args[0] === 'info', () => JSON.stringify('foreign-daemon')],
      [
        'endpoint drift',
        (args) => args[0] === 'context',
        () => JSON.stringify('unix:///synthetic/foreign.sock'),
      ],
      ['missing image', (args) => args[0] === 'image' && args[1] === 'inspect', () => '[]'],
      [
        'image execution drift',
        (args) => args[0] === 'image' && args[1] === 'inspect',
        (text) => {
          const rows = JSON.parse(text);
          rows[0].Config.Cmd = ['sh'];

          return JSON.stringify(rows);
        },
      ],
      [
        'container control drift',
        (args) => args[0] === 'container' && args[1] === 'inspect',
        (text) => {
          const rows = JSON.parse(text);
          rows[0].HostConfig.Privileged = true;

          return JSON.stringify(rows);
        },
      ],
      [
        'container identity drift',
        (args) => args[0] === 'container' && args[1] === 'inspect',
        (text) => {
          const rows = JSON.parse(text);
          rows[0].Id = 'f'.repeat(64);

          return JSON.stringify(rows);
        },
      ],
      [
        'container epoch invalid',
        (args) => args[0] === 'container' && args[1] === 'inspect',
        (text) => {
          const rows = JSON.parse(text);
          rows[0].State.StartedAt = '0001-01-01T00:00:00Z';

          return JSON.stringify(rows);
        },
      ],
      [
        'foreign network endpoint',
        (args) => args[0] === 'network' && args[1] === 'inspect',
        (text) => {
          const rows = JSON.parse(text);
          rows[0].Containers['f'.repeat(64)] = {};

          return JSON.stringify(rows);
        },
      ],
      [
        'secret volume identity/options drift',
        (args) => args[0] === 'volume' && args[1] === 'inspect' && args[2] === 'openai-secrets',
        (text) => {
          const rows = JSON.parse(text);
          rows[0].Options = { device: '/foreign' };

          return JSON.stringify(rows);
        },
      ],
      [
        'foreign OpenAI secret consumer',
        (args) => args[0] === 'container' && args[1] === 'ls' && args.includes('volume=openai-secrets'),
        () => 'f'.repeat(64),
      ],
      [
        'foreign namespace collision',
        (args) => args[0] === 'container' && args[1] === 'ls' && !args.some((v) => v.startsWith('volume=')),
        (text, args) =>
          text +
          '\n' +
          (args[args.indexOf('--format') + 1].startsWith('{{.ID}}') ? 'f'.repeat(64) + '\t' : '') +
          PROJECT +
          '-foreign-1\t' +
          PROJECT,
      ],
    ];
    for (const [label, matches, transform] of metadataCases) {
      await t.test(label, async () => {
        const count = x.calls.length;
        let injected = 0;
        x.options.run = async (args, opts) => {
          const text = await oldEngine(args, opts);

          if (!matches(args)) {
            return text;
          }

          injected++;

          if (label === 'daemon drift' && injected === 1) {
            return text;
          }

          return transform(text, args);
        };
        try {
          await assert.rejects(openAiPrebuildRestore(restoreCheckArgs, x.options), label);
          assert.ok(injected, 'must reach actual metadata guard');
          assert.ok(!x.calls.slice(count).some(lifecycle));
        } finally {
          x.options.run = oldEngine;
        }
      });
    }
    for (const args of [
      ['check-restore-v5', '--audit', 'deploy-' + 'f'.repeat(32)],
      [...restoreCheckArgs, '--force'],
      [
        'restore-v5-first',
        '--audit',
        OPENAI_PREBUILD_RESTORE.audit,
        '--review',
        'a'.repeat(64),
        '--ack-restore-v5-only',
        '--ack-new-current-authority',
      ],
    ]) {
      const count = x.calls.length;
      await assert.rejects(openAiPrebuildRestore(args, x.options));
      assert.equal(x.calls.length, count);
    }
    x.stores.verify();
    x.originals.verifyAt(x.audit);
    x.originalLock.verifyAt(x.lock);
  },
);

for (const fault of [
  'helper-before-accept',
  'helper-after-accept',
  'worker-before-accept',
  'worker-after-accept',
]) {
  test(
    `restore-v5 production uncertain ${fault}: append-only HOLD and replay refusal`,
    { timeout: 150000 },
    async (t) => {
      const x = await restoreV5Fixture(t),
        summary = await openAiPrebuildRestore(restoreCheckArgs, x.options);
      const run = x.options.run,
        observed = [];
      let injected = false;
      const worker = x.f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === 'worker');
      x.options.run = async (args, opts) => {
        observed.push(args);
        const match = fault.startsWith('helper-')
          ? args[0] === 'create'
          : args[0] === 'container' && args[1] === 'start' && args[2] === worker.Id;

        if (!match || injected) {
          return run(args, opts);
        }

        injected = true;

        if (fault.endsWith('after-accept')) {
          await run(args, opts);
        }

        throw Error('synthetic timeout: command outcome unknown');
      };
      await assert.rejects(openAiPrebuildRestore(restoreArgs(summary.review), x.options), /REFUSED_OR_HOLD/);
      assert.ok(injected, 'fault must reach actual dispatch');
      const attempt = join(x.audit, OPENAI_PREBUILD_RESTORE.attempt);
      assert.ok(fs.existsSync(join(attempt, 'authority.json')));
      assert.ok(
        fs.existsSync(
          join(
            attempt,
            fault.startsWith('helper-') ? 'helper-fenced-submission.json' : 'start-worker-submission.json',
          ),
        ),
      );
      assert.ok(
        !fs.existsSync(
          join(attempt, fault.startsWith('helper-') ? 'helper-fenced.json' : 'started-worker.json'),
        ),
        'uncertain success must not be recorded',
      );
      assert.ok(
        !observed.some(
          (args) =>
            args[0] === 'container' &&
            args[1] === 'start' &&
            x.f.containers.some(
              (c) =>
                c.Id === args[2] && ['api', 'web'].includes(c.Config.Labels['com.docker.compose.service']),
            ),
        ),
      );
      assert.equal(
        observed.filter((args) =>
          fault.startsWith('helper-')
            ? args[0] === 'create'
            : args[0] === 'container' && args[1] === 'start' && args[2] === worker.Id,
        ).length,
        1,
      );
      assert.ok(!fs.existsSync(x.archive));
      assert.ok(fs.existsSync(x.lock));
      x.stores.verify();
      x.originals.verifyAt(x.audit);
      x.originalLock.verifyAt(x.lock);
      const sealed = captureOpenAiRestoreEvidenceForTest(attempt),
        count = observed.length;
      await assert.rejects(openAiPrebuildRestore(restoreArgs(summary.review), x.options));
      assert.equal(observed.length, count, 'replay must refuse before metadata or lifecycle');
      sealed.verifyAt(attempt);
    },
  );
}

test(
  'restore-v5 bad worker readiness blocks API/web start and retains attempt',
  { timeout: 150000 },
  async (t) => {
    const x = await restoreV5Fixture(t),
      summary = await openAiPrebuildRestore(restoreCheckArgs, x.options),
      run = x.options.run;
    const worker = x.f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === 'worker');
    let injected = false;
    x.options.run = async (args, opts) => {
      const text = await run(args, opts);

      if (args[0] === 'container' && args[1] === 'exec' && args[2] === worker.Id) {
        injected = true;

        return '{"ready":false}';
      }

      return text;
    };
    await assert.rejects(openAiPrebuildRestore(restoreArgs(summary.review), x.options));
    assert.ok(injected);
    const attempt = join(x.audit, OPENAI_PREBUILD_RESTORE.attempt);
    assert.ok(fs.existsSync(join(attempt, 'started-worker.json')));
    assert.ok(!fs.existsSync(join(attempt, 'ready-worker.json')));
    assert.ok(!fs.existsSync(join(attempt, 'start-api-submission.json')));
    assert.ok(!fs.existsSync(x.archive));
    x.stores.verify();
    x.originals.verifyAt(x.audit);
    x.originalLock.verifyAt(x.lock);
  },
);

for (const [kind, phase] of ['fenced', 'before-api', 'after-api'].flatMap((phase) =>
  ['auth', 'report', 'history', 'quota'].map((kind) => [kind, phase]),
)) {
  test(
    `restore-v5 production live ${kind} drift at ${phase} capture refuses equality and later starts`,
    { timeout: 300000 },
    async (t) => {
      const x = await restoreV5Fixture(t),
        summary = await openAiPrebuildRestore(restoreCheckArgs, x.options),
        run = x.options.run;
      const bytes = Object.fromEntries(
        Object.entries(x.stores.paths).map(([kind, path]) => [kind, fs.readFileSync(path)]),
      );
      let injected = false;
      x.options.run = async (args, opts) => {
        if (!injected && args[0] === 'create' && args[args.indexOf('--name') + 1].endsWith('-' + phase)) {
          injected = true;
          const db = new DB(x.stores.paths[kind]);
          try {
            if (kind === 'auth' || kind === 'report') {
              db.prepare('UPDATE evidence SET value=?').run(Buffer.from('independent drift'));
            } else if (kind === 'quota') {
              db.exec('UPDATE quota_meta SET clock=clock+1');
            } else {
              db.prepare('UPDATE history_meta SET incarnation=?').run('00000000-0000-4000-8000-000000000001');
            }
          } finally {
            db.close();
          }
        }

        return run(args, opts);
      };
      await assert.rejects(openAiPrebuildRestore(restoreArgs(summary.review), x.options));
      assert.ok(injected);
      const attempt = join(x.audit, OPENAI_PREBUILD_RESTORE.attempt);
      const verified = JSON.parse(fs.readFileSync(join(attempt, `verified-${phase}.json`)));
      assert.equal(
        verified.equalOriginal,
        false,
        'actual transferred snapshot must detect logical inequality',
      );
      const blocked = phase === 'fenced' ? 'worker' : phase === 'before-api' ? 'api' : 'web';
      assert.ok(!fs.existsSync(join(attempt, `start-${blocked}-submission.json`)));
      assert.ok(!fs.existsSync(x.archive));
      for (const [name, path] of Object.entries(x.stores.paths)) {
        if (name === kind) {
          assert.notDeepEqual(fs.readFileSync(path), bytes[name], 'restore never resets drifted source');
        } else {
          assert.deepEqual(fs.readFileSync(path), bytes[name]);
        }
      }
      x.originals.verifyAt(x.audit);
      x.originalLock.verifyAt(x.lock);
      const count = x.calls.length;
      await assert.rejects(openAiPrebuildRestore(restoreArgs(summary.review), x.options));
      assert.equal(x.calls.length, count);
    },
  );
}

test(
  'restore-v5 production partial archive after accepted incident rename retains terminal guard and refuses replay',
  { timeout: 300000 },
  async (t) => {
    const x = await restoreV5Fixture(t),
      summary = await openAiPrebuildRestore(restoreCheckArgs, x.options);
    const originalRename = fsDefault.renameSync;
    let injected = false;
    const renameMock = t.mock.method(fsDefault, 'renameSync', (source, destination) => {
      originalRename(source, destination);

      if (source === x.audit && destination === join(x.archive, 'incident')) {
        injected = true;
        throw Error('synthetic uncertain archive rename after acceptance');
      }
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(openAiPrebuildRestore(restoreArgs(summary.review), x.options));
    } finally {
      renameMock.mock.restore();
      syncBuiltinESMExports();
    }
    assert.ok(injected, 'must reach real archive commit sequence');
    assert.ok(fs.existsSync(join(x.f.stand, '.recover-build-and-redeploy.lock/intent.json')));
    assert.ok(fs.existsSync(x.lock));
    assert.ok(!fs.existsSync(x.audit));
    x.originals.verifyAt(join(x.archive, 'incident'));
    x.originalLock.verifyAt(x.lock);
    x.stores.verify();
    assert.ok(!fs.existsSync(join(x.archive, 'restored-v5.json')));
    const count = x.calls.length;
    await assert.rejects(openAiPrebuildRestore(restoreArgs(summary.review), x.options));
    assert.equal(x.calls.length, count);
    await assert.rejects(publicLlmStand(x.argv, x.options));
    assert.equal(x.calls.length, count, 'ordinary lifecycle must also honor surviving guards');
  },
);

for (const badReady of ['api-health', 'web-response']) {
  test(
    `restore-v5 production bad ${badReady} never seals compensation or releases HOLD`,
    { timeout: 210000 },
    async (t) => {
      const x = await restoreV5Fixture(t),
        summary = await openAiPrebuildRestore(restoreCheckArgs, x.options),
        run = x.options.run;
      const api = x.f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === 'api');
      let injected = false,
        clock = 0;
      x.options.now = () => clock;
      x.options.sleep = async () => {
        clock += 130000;
      };
      x.options.run = async (args, opts) => {
        const text = await run(args, opts);

        if (
          badReady === 'api-health' &&
          args[0] === 'container' &&
          args[1] === 'start' &&
          args[2] === api.Id
        ) {
          injected = true;
          api.State.Health = { Status: 'unhealthy' };
        }

        return text;
      };

      if (badReady === 'web-response') {
        x.options.request = async () => {
          injected = true;

          return { status: 500, body: { cancel: async () => {} } };
        };
      }

      await assert.rejects(openAiPrebuildRestore(restoreArgs(summary.review), x.options));
      assert.ok(injected);
      const attempt = join(x.audit, OPENAI_PREBUILD_RESTORE.attempt);
      assert.ok(!fs.existsSync(join(attempt, 'terminal-prepared.json')));
      assert.ok(!fs.existsSync(x.archive));
      assert.ok(fs.existsSync(x.lock));

      if (badReady === 'api-health') {
        assert.ok(!fs.existsSync(join(attempt, 'start-web-submission.json')));
      } else {
        assert.ok(!fs.existsSync(join(attempt, 'ready-web.json')));
      }

      x.stores.verify();
      x.originals.verifyAt(x.audit);
      x.originalLock.verifyAt(x.lock);
    },
  );
}

test(
  'restore-v5 review token binds changed valid current source without claiming historical source authority',
  { timeout: 90000 },
  async (t) => {
    const x = await restoreV5Fixture(t),
      original = await openAiPrebuildRestore(restoreCheckArgs, x.options);
    fs.appendFileSync(
      join(x.f.root, 'scripts/public-cve-provision.mjs'),
      '\n// independently changed current source\n',
    );
    const changed = await openAiPrebuildRestore(restoreCheckArgs, x.options);
    assert.notEqual(changed.source, original.source);
    assert.notEqual(changed.review, original.review);
    assert.equal(changed.historicalPeerAuthority, false);
    const count = x.calls.length;
    await assert.rejects(openAiPrebuildRestore(restoreArgs(original.review), x.options));
    assert.ok(!x.calls.slice(count).some(lifecycle));
    assert.ok(!fs.existsSync(join(x.audit, OPENAI_PREBUILD_RESTORE.attempt)));
    x.stores.verify();
    x.originals.verifyAt(x.audit);
    x.originalLock.verifyAt(x.lock);
  },
);

test(
  'restore-v5 required-prefix absence/symlink and post-review CVE metadata drift refuse without lifecycle',
  { timeout: 90000 },
  async (t) => {
    const x = await restoreV5Fixture(t);
    for (const relative of ['helper-fenced.json', 'llm-candidate/compose.llm-env.json']) {
      const path = join(x.lock, relative),
        held = join(x.settingsPath, 'synthetic-held-proof');
      fs.renameSync(path, held);
      try {
        let count = x.calls.length;
        await assert.rejects(openAiPrebuildRestore(restoreCheckArgs, x.options));
        assert.ok(!x.calls.slice(count).some(lifecycle), 'missing required prefix refuses');
        fs.symlinkSync(held, path);
        count = x.calls.length;
        await assert.rejects(openAiPrebuildRestore(restoreCheckArgs, x.options));
        assert.ok(!x.calls.slice(count).some(lifecycle), 'a symlink cannot replace a required proof');
      } finally {
        if (fs.existsSync(path)) {
          fs.unlinkSync(path);
        }

        fs.renameSync(held, path);
      }
    }
    const context = await prepareOpenAiRestoreV5(x.options);
    const release = x.before.containers
      .find((c) => c.Name.endsWith('-api-1'))
      .Mounts.find((m) => m.Destination === '/opt/release').Source;
    const path = join(release, 'bundle.bin'),
      before = fs.statSync(path);
    fs.utimesSync(path, before.atime, new Date(before.mtimeMs + 5000));
    const count = x.calls.length;
    await assert.rejects(context.restore(context.summary.review));
    assert.equal(x.calls.length, count, 'real captured CVE fence refuses before dispatch');
    assert.ok(!fs.existsSync(join(x.audit, OPENAI_PREBUILD_RESTORE.attempt)));
    x.stores.verify();
    x.originals.verifyAt(x.audit);
    x.originalLock.verifyAt(x.lock);
  },
);

test(
  'restore-v5 command admission rejects wrong top-level Path and Args despite valid Config command before intent',
  { timeout: 90000 },
  async (t) => {
    const x = await restoreV5Fixture(t);
    await openAiPrebuildRestore(restoreCheckArgs, x.options); // Healthy admission control.
    for (const api of x.f.containers) {
      const role = api.Config.Labels['com.docker.compose.service'];
      const config = structuredClone(api.Config),
        path = api.Path,
        args = [...api.Args];
      for (const field of ['Path', 'Args']) {
        await t.test(role + ': wrong ' + field, async () => {
          const count = x.calls.length;
          try {
            if (field === 'Path') {
              api.Path = '/synthetic/wrong-executable';
            } else {
              api.Args = [...args, '--synthetic-unapproved-argument'];
            }

            assert.deepEqual(api.Config, config, 'Config.Entrypoint/Cmd remain valid and unchanged');
            await assert.rejects(
              openAiPrebuildRestore(restoreCheckArgs, x.options),
              'initial admission must bind exact effective ' + field,
            );
            assert.ok(
              !x.calls.slice(count).some(lifecycle),
              'no helper/create/start/exec while command is invalid',
            );
            assert.ok(
              !fs.existsSync(join(x.audit, OPENAI_PREBUILD_RESTORE.attempt)),
              'no authority intent before command admission',
            );
            x.originals.verifyAt(x.audit);
            x.originalLock.verifyAt(x.lock);
            x.stores.verify();
          } finally {
            api.Path = path;
            api.Args = [...args];
          }
        });
      }
    }
  },
);

test(
  'restore-v5 command Path/Args drift after admission refuses before intent/helper/start',
  { timeout: 90000 },
  async (t) => {
    const x = await restoreV5Fixture(t),
      api = x.f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === 'api');
    for (const field of ['Path', 'Args']) {
      await t.test(field + ' drift', async () => {
        const context = await prepareOpenAiRestoreV5(x.options),
          original = structuredClone(api[field]),
          config = structuredClone(api.Config);
        const count = x.calls.length;
        try {
          api[field] =
            field === 'Path' ? '/synthetic/drifted-executable' : [...api.Args, '--synthetic-drift'];
          assert.deepEqual(api.Config, config);
          await assert.rejects(context.restore(context.summary.review));
          assert.ok(!x.calls.slice(count).some(lifecycle));
          assert.ok(!fs.existsSync(join(x.audit, OPENAI_PREBUILD_RESTORE.attempt)));
          x.stores.verify();
          x.originals.verifyAt(x.audit);
          x.originalLock.verifyAt(x.lock);
        } finally {
          api[field] = original;
        }
      });
    }
  },
);

test(
  'keeper73 native backup reaches ready successfully before its retained-process watchdog exits 73',
  { timeout: 30000 },
  (t) => {
    const stores = existingFourStores(t),
      backup = temporaryRoot(t);
    const program = PUBLIC_LLM_CURRENT_BACKUP_PROGRAM.replaceAll('/auth/', dirname(stores.paths.auth) + '/')
      .replaceAll("'/auth'", JSON.stringify(dirname(stores.paths.auth)))
      .replaceAll('/data/', dirname(stores.paths.report) + '/')
      .replaceAll('/backup', backup);
    assert.ok(
      program.includes('setTimeout(()=>process.exit(73),300000);'),
      'exercise the actual keeper, do not delete it',
    );
    // Only advance the keeper clock. Keep the production backup/ready/error paths intact.
    const clock =
      'const originalTimer=globalThis.setTimeout;globalThis.setTimeout=(f,ms,...args)=>originalTimer(f,ms===300000?25:ms,...args);';
    const result = spawnSync(
      process.execPath,
      ['--import', 'tsx', '--input-type=module', '-e', clock + program],
      {
        cwd: join(ROOT, 'server/api'),
        env: { TMPDIR: backup },
        encoding: 'utf8',
        timeout: 20000,
        maxBuffer: 65536,
      },
    );
    assert.equal(result.status, 73, result.stderr);
    assert.equal(result.signal, null);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(fs.readFileSync(join(backup, 'ready.json'))), {
      ready: true,
      llmPresent: true,
    });
    for (const group of ['core', 'llm']) {
      for (const role of ['auth', 'ledger']) {
        assert.ok(fs.statSync(join(backup, group, role + '.sqlite')).size > 0);
      }
    }
    stores.verify();
  },
);

test(
  'keeper73 production restore reproducer: metadata latency exhausts keeper during export, before verified/start',
  { timeout: 180000 },
  async (t) => {
    const x = await restoreV5Fixture(t),
      engine = x.options.run;
    const lifetime = 300000,
      latency = 500;
    let clock = 0,
      helperId,
      startedAt,
      expired = false,
      readyObserved = false,
      metadataCalls = 0,
      exportCalls = 0;
    x.options.now = () => clock;
    x.options.sleep = async (ms) => {
      clock += ms;
    };
    x.options.run = async (args, opts) => {
      clock += latency;

      if (args[1] === 'inspect' || args[1] === 'ls' || args[0] === 'info') {
        metadataCalls++;
      }

      if (helperId && !expired && clock - startedAt >= lifetime) {
        const helper = x.f.containers.find((c) => c.Id === helperId);
        assert.ok(helper);
        helper.State = {
          ...helper.State,
          Running: false,
          Status: 'exited',
          Pid: 0,
          ExitCode: 73,
          FinishedAt: new Date(Date.parse(helper.State.StartedAt) + lifetime).toISOString(),
        };
        expired = true;
      }

      const result = await engine(args, opts);

      if (
        args[0] === 'container' &&
        args[1] === 'start' &&
        x.f.containers.some((c) => c.Id === args[2] && c.Config.Labels['org.diplom.recovery-helper'] === 'v1')
      ) {
        helperId = args[2];
        startedAt = clock; // Native backup has completed and installed its keeper.
      }

      if (args[0] === 'container' && args[1] === 'exec' && args[2] === helperId) {
        if (args.at(-1).includes('/backup/ready.json')) {
          readyObserved = JSON.parse(result).ready === true;
        } else if (args.at(-1).startsWith('{')) {
          exportCalls++;
        }
      }

      return result;
    };
    const summary = await openAiPrebuildRestore(restoreCheckArgs, x.options);
    const begin = x.calls.length;
    await assert.rejects(openAiPrebuildRestore(restoreArgs(summary.review), x.options));
    assert.ok(expired, 'must reproduce keeper expiry, not another refusal');
    assert.ok(readyObserved, 'backup readiness was observed before export');
    assert.ok(exportCalls > 0, 'expiry must occur during guarded export, not backup initialization');
    const attempt = join(x.audit, OPENAI_PREBUILD_RESTORE.attempt);
    for (const name of ['authority.json', 'helper-fenced-submission.json', 'helper-fenced.json']) {
      assert.ok(fs.existsSync(join(attempt, name)));
    }
    assert.ok(!fs.existsSync(join(attempt, 'verified-fenced.json')));
    assert.ok(!fs.readdirSync(attempt).some((name) => name.startsWith('start-')));
    const helper = x.f.containers.find((c) => c.Id === helperId);
    assert.equal(helper.State.ExitCode, 73);
    assert.ok(
      x.f.containers
        .filter((c) => ['api', 'worker', 'web'].includes(c.Config.Labels['com.docker.compose.service']))
        .every((c) => !c.State.Running),
    );
    assert.ok(
      !x.calls.slice(begin).some((args) => args[0] === 'container' && args[1] === 'rm'),
      'no automatic cleanup/retry',
    );
    x.stores.verify();
    x.originals.verifyAt(x.audit);
    x.originalLock.verifyAt(x.lock);
    t.diagnostic(
      JSON.stringify({
        helperLifetimeMs: lifetime,
        simulatedDispatchLatencyMs: latency,
        helperAgeMs: clock - startedAt,
        metadataCalls,
        exportCalls,
        readyObserved,
      }),
    );
  },
);

test(
  'large-ledger preparation: actual ~60MiB SQLite native backup and multi-chunk export preserve both transfer guards',
  { timeout: 90000 },
  async (t) => {
    const stores = existingFourStores(t, { ledgerMiB: 60 }),
      backup = temporaryRoot(t),
      output = temporaryRoot(t);
    const bytes = fs.statSync(stores.paths.report).size;
    assert.ok(
      bytes >= 60 * 1024 ** 2 && bytes < 62 * 1024 ** 2,
      'use a real large SQLite file, not inflated manifest metadata',
    );
    const program = PUBLIC_LLM_CURRENT_BACKUP_PROGRAM.replaceAll('/auth/', dirname(stores.paths.auth) + '/')
      .replaceAll("'/auth'", JSON.stringify(dirname(stores.paths.auth)))
      .replaceAll('/data/', dirname(stores.paths.report) + '/')
      .replaceAll('/backup', backup);
    const acceleratedKeeper =
      'const independentKeeperTimer=globalThis.setTimeout;globalThis.setTimeout=(f,ms,...args)=>independentKeeperTimer(f,ms===300000?25:ms,...args);';
    const result = spawnSync(
      process.execPath,
      ['--import', 'tsx', '--input-type=module', '-e', acceleratedKeeper + program],
      {
        cwd: join(ROOT, 'server/api'),
        env: { TMPDIR: backup },
        encoding: 'utf8',
        timeout: 45000,
        maxBuffer: 65536,
      },
    );
    assert.equal(result.status, 73, result.stderr); // Data-fidelity baseline only; not a continuation/lease qualification.
    assert.deepEqual(JSON.parse(fs.readFileSync(join(backup, 'ready.json'))), {
      ready: true,
      llmPresent: true,
    });
    const paths = { backup: join(backup, 'core'), auth: stores.paths.auth, ledger: stores.paths.report };
    const manifest = backupExportOperation(fs, crypto, { action: 'manifest' }, paths);
    // Represent the container's UID65532 on the wire, exactly as the full fake engine does.
    // Only the synthetic host syscall adapter maps that UID back; no stamp/hash guard is skipped.
    for (const role of ['auth', 'ledger']) {
      manifest.files[role].uid = '65532';
      for (const source of manifest.sources[role]) {
        source.stamp.uid = '65532';
      }
    }
    const snapshot = join(paths.backup, 'ledger.sqlite'),
      identity = fs.statSync(snapshot);
    let transferGuards = 0,
      readGuards = 0,
      chunks = 0,
      exportedBytes = 0;
    const fence = () => {
      const current = fs.statSync(snapshot);
      assert.equal(current.ino, identity.ino);
      assert.equal(current.size, identity.size);
      assert.equal(current.mtimeMs, identity.mtimeMs);
    };
    await transferCurrentBackupSnapshot({
      dir: output,
      role: 'ledger',
      manifest,
      phase: 'fenced',
      group: 'core',
      verify: () => {
        transferGuards++;
        fence();
      },
      readChunk: (request) =>
        readCurrentBackupExport({
          request,
          phase: 'fenced',
          group: 'core',
          check: () => {
            readGuards++;
            fence();
          },
          dispatch: async (request) => {
            chunks++;
            exportedBytes += request.bytes;
            const hostRequest = { ...request, stamp: { ...request.stamp, uid: String(process.getuid()) } };

            return JSON.stringify(backupExportOperation(fs, crypto, hostRequest, paths));
          },
        }),
    });
    assert.ok(chunks >= 60);
    assert.equal(readGuards, chunks);
    assert.equal(transferGuards, chunks + 1);
    assert.equal(exportedBytes, manifest.receipt.ledger.bytes);
    assert.deepEqual(fs.readFileSync(join(output, 'ledger.sqlite')), fs.readFileSync(snapshot));
    const db = new DB(join(output, 'ledger.sqlite'), { readonly: true });
    try {
      assert.equal(db.prepare('SELECT sum(length(b)) AS n FROM reports').get().n, 60 * 1024 ** 2 + 3);
    } finally {
      db.close();
    }
    stores.verify();
    t.diagnostic(JSON.stringify({ actualLedgerBytes: bytes, chunks, readGuards, transferGuards }));
  },
);

test('restore-only batch decoder preserves exact identity/cardinality without trusting response order', async () => {
  for (const kind of ['container', 'image', 'volume', 'network']) {
    const key = ['container', 'image'].includes(kind) ? 'Id' : 'Name',
      refs = ['synthetic-a', 'synthetic-b'];
    const rows = refs.map((ref, index) => ({ [key]: ref, marker: index }));
    const decoded = decodeOpenAiRestoreBatch(kind, refs, JSON.stringify([...rows].reverse()));
    assert.equal(decoded.get(refs[0]).marker, 0);
    assert.equal(decoded.get(refs[1]).marker, 1);
    for (const invalid of [
      rows.slice(0, 1),
      [...rows, { [key]: 'extra' }],
      [rows[0], rows[0]],
      [rows[0], { [key]: 'wrong' }],
      null,
      {},
    ]) {
      assert.throws(() => decodeOpenAiRestoreBatch(kind, refs, JSON.stringify(invalid)));
    }
    assert.throws(() => decodeOpenAiRestoreBatch(kind, [refs[0], refs[0]], JSON.stringify(rows)));
  }
  let release;
  let returned = false;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  const operation = collectOpenAiRestoreMetadata([
    () => Promise.reject(Error('synthetic refusal')),
    () => pending,
  ]);
  const observed = operation.then(
    () => {
      returned = true;
    },
    () => {
      returned = true;
    },
  );
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(returned, false, 'failed parallel admission must wait for every in-flight read');
  release('settled');
  await observed;
  assert.equal(returned, true);
});

test(
  'restore-only production entry batch rejects wrong cardinality/identity and accepts reordered exact rows',
  { timeout: 180000 },
  async (t) => {
    const x = await restoreV5Fixture(t),
      run = x.options.run;
    let reordered = 0;
    x.options.run = async (args, opts) => {
      const text = await run(args, opts);

      if (
        ['container', 'image', 'network', 'volume'].includes(args[0]) &&
        args[1] === 'inspect' &&
        args.length > 3
      ) {
        reordered++;

        return JSON.stringify(JSON.parse(text).reverse());
      }

      return text;
    };
    const before = x.calls.length;
    await openAiPrebuildRestore(restoreCheckArgs, x.options);
    assert.ok(reordered >= 4);
    assert.ok(!x.calls.slice(before).some(lifecycle));
    for (const kind of ['container', 'image', 'volume', 'network']) {
      for (const fault of ['missing', 'extra', 'duplicate', 'wrong-id']) {
        await t.test(kind + ':' + fault, async () => {
          const count = x.calls.length;
          let injected = false;
          x.options.run = async (args, opts) => {
            const text = await run(args, opts);

            if (args[0] !== kind || args[1] !== 'inspect' || args.length <= 3) {
              return text;
            }

            injected = true;
            const rows = JSON.parse(text),
              key = ['container', 'image'].includes(kind) ? 'Id' : 'Name';

            if (fault === 'missing') {
              rows.pop();
            } else if (fault === 'extra') {
              rows.push({ ...rows[0], [key]: 'unapproved' });
            } else if (fault === 'duplicate') {
              rows[rows.length - 1] = rows[0];
            } else {
              rows[0][key] = 'unapproved';
            }

            return JSON.stringify(rows);
          };
          await assert.rejects(openAiPrebuildRestore(restoreCheckArgs, x.options));
          assert.ok(injected);
          assert.ok(!x.calls.slice(count).some(lifecycle));
          assert.ok(!fs.existsSync(join(x.audit, OPENAI_PREBUILD_RESTORE.attempt)));
        });
      }
    }
    x.stores.verify();
    x.originals.verifyAt(x.audit);
    x.originalLock.verifyAt(x.lock);
  },
);

function parallelLatencyClock(milliseconds) {
  const origin = performance.now();
  let offset = 0,
    scheduled = false;
  const pending = [];
  const now = () => offset + performance.now() - origin;
  const flush = () => {
    scheduled = false;
    pending.sort((a, b) => a.due - b.due);
    offset += Math.max(0, pending[0].due - now());
    const ready = pending.filter((item) => item.due <= now());
    for (const item of ready) {
      pending.splice(pending.indexOf(item), 1);
      item.finish();
    }

    if (pending.length) {
      scheduled = true;
      queueMicrotask(flush);
    }
  };

  return {
    now,
    sleep: async (ms) => {
      offset += ms;
    },
    async dispatch() {
      // Concurrent RPC waits overlap; synchronous source/DB/guard work still consumes real host time.
      await new Promise((finish) => {
        pending.push({ due: now() + milliseconds, finish });

        if (!scheduled) {
          scheduled = true;
          queueMicrotask(flush);
        }
      });
    },
  };
}

test(
  'restore-only batch production route: exact incident ledger at 500ms RPC latency finishes under finite helper keepers',
  { timeout: 1200000 },
  async (t) => {
    const x = await restoreV5Fixture(t, { ledgerBytes: OPENAI_FAILED_FENCED.ledgerBytes }),
      engine = x.options.run,
      clock = parallelLatencyClock(500);
    const ledgerBytes = fs.statSync(x.stores.paths.report).size;
    assert.equal(ledgerBytes, OPENAI_FAILED_FENCED.ledgerBytes);
    const leases = new Map(),
      completed = [];
    let expired = false,
      batchGuards = 0,
      priorExportGuard = 0,
      chunks = 0,
      coreBytes = 0;
    x.options.now = clock.now;
    x.options.sleep = clock.sleep;
    x.options.run = async (args, opts) => {
      await clock.dispatch();
      for (const [helperId, lease] of leases) {
        if (lease.readyAt !== null && clock.now() - lease.readyAt >= lease.ttl) {
          const helper = x.f.containers.find((c) => c.Id === helperId);

          if (helper?.State.Running) {
            expired = true;
            helper.State = {
              ...helper.State,
              Running: false,
              Status: 'exited',
              Pid: 0,
              ExitCode: 73,
              FinishedAt: new Date(Date.parse(helper.State.StartedAt) + lease.ttl).toISOString(),
            };
          }
        }
      }

      if (args[0] === 'container' && args[1] === 'inspect' && args.length > 3) {
        batchGuards++;
      }

      const isExport = args[0] === 'container' && args[1] === 'exec' && args.at(-1).startsWith('{');

      if (isExport) {
        const { request, group } = JSON.parse(args.at(-1));

        if (request.action === 'chunk') {
          assert.ok(
            batchGuards - priorExportGuard >= 2,
            'both pre-chunk guards must perform real batched admission',
          );
          chunks++;

          if (group === 'core' && request.role === 'ledger') {
            coreBytes += request.bytes;
          }
        }

        priorExportGuard = batchGuards;
      }

      const result = await engine(args, opts);

      if (args[0] === 'create') {
        const match = args.at(-1).match(/setTimeout\(\(\)=>process\.exit\(73\),(\d+)\)/);
        assert.ok(match, 'production helper must retain an explicit finite keeper');
        const ttl = Number(match[1]);
        assert.ok(ttl > 0 && ttl <= 15 * 60 * 1000);
        leases.set(result.trim(), { ttl, readyAt: null });
      }

      if (args[0] === 'container' && args[1] === 'start' && leases.has(args[2])) {
        leases.get(args[2]).readyAt = clock.now();
      }

      if (args[0] === 'container' && args[1] === 'stop' && leases.has(args.at(-1))) {
        const lease = leases.get(args.at(-1)),
          age = clock.now() - lease.readyAt;
        assert.ok(age < lease.ttl, 'stop must precede expiry');
        completed.push({ ageMs: age, keeperMs: lease.ttl });
      }

      if (args[0] === 'container' && args[1] === 'rm') {
        leases.delete(args[2]);
      }

      return result;
    };
    const summary = await openAiPrebuildRestore(restoreCheckArgs, x.options);
    let result;
    try {
      result = await openAiPrebuildRestore(restoreArgs(summary.review), x.options);
    } catch (error) {
      t.diagnostic(
        JSON.stringify({
          diagnostic: openAiRestoreFailure(error),
          expired,
          simulatedElapsedMs: clock.now(),
          chunks,
          coreBytes,
          completed,
          activeLeases: [...leases.values()].map((lease) => ({
            ageMs: lease.readyAt === null ? null : clock.now() - lease.readyAt,
            keeperMs: lease.ttl,
          })),
        }),
      );
      throw error;
    }
    assert.equal(result.outcome, 'compensated-to-v5');
    assert.equal(expired, false);
    assert.equal(completed.length, 3);
    assert.ok(chunks >= 174);
    assert.equal(coreBytes, ledgerBytes * 3);
    x.stores.verify();
    x.originals.verifyAt(join(x.archive, 'incident'));
    x.originalLock.verifyAt(join(x.archive, 'operation.lock'));
    t.diagnostic(
      JSON.stringify({ ledgerBytes, chunks, coreBytes, simulatedElapsedMs: clock.now(), completed }),
    );
  },
);

test('exact failed-fenced continuation cannot replace saved authority with a fresh synthetic authority', (t) => {
  assert.equal(
    OPENAI_FAILED_FENCED.review,
    '22bd9a64ba7da5110f93cfa9fbf9315aa90c1a7a4d96967f0173447c44d7b3b5',
  );
  assert.equal(
    OPENAI_FAILED_FENCED.source,
    'cfed7643ee2897fef688c99976b0912b0fbb6756b1dffa1d40029d63488bf6b2',
  );
  assert.equal(
    OPENAI_FAILED_FENCED.helper,
    '5fd24089ebf4a56a8e653ea3afd0720d9c12488a9ab29a94692fffdb56bead86',
  );
  const audit = temporaryRoot(t),
    failed = join(audit, OPENAI_PREBUILD_RESTORE.attempt),
    core = join(failed, 'fenced/core');
  fs.mkdirSync(core, { recursive: true, mode: 0o700 });
  for (const file of ['auth.sqlite', '.ledger.sqlite.exporting', 'private-manifest.json']) {
    fs.writeFileSync(join(core, file), '{}', { mode: 0o600 });
  }
  for (const file of ['helper-fenced-submission.json', 'helper-fenced.json']) {
    fs.writeFileSync(join(failed, file), '{}', { mode: 0o600 });
  }
  const authority = join(failed, 'authority.json');
  for (const replacement of [
    {},
    {
      version: 1,
      kind: OPENAI_PREBUILD_RESTORE.authority,
      audit: OPENAI_PREBUILD_RESTORE.audit,
      source: OPENAI_FAILED_FENCED.source,
      historicalPeerAuthority: false,
      review: OPENAI_FAILED_FENCED.review,
    },
  ]) {
    const bytes = JSON.stringify(replacement);
    fs.writeFileSync(authority, bytes, { mode: 0o600 });
    assert.throws(() => readOpenAiFailedFencedEvidence(audit));
    assert.equal(fs.readFileSync(authority, 'utf8'), bytes, 'refusal must not rewrite saved authority');
  }
  // This exercises only the first immutable-authority gate. It does not claim to
  // qualify downstream helper/partial bindings without the exact saved preimage.
});

test('exact failed-fenced CLI rejects generic retry/review/ack overrides before IO or dispatch', async () => {
  const base = [
    'continue-restore-v5-fenced',
    '--audit',
    OPENAI_PREBUILD_RESTORE.audit,
    '--review',
    OPENAI_FAILED_FENCED.review,
    '--source',
    'a'.repeat(64),
    '--ack-saved-authority',
    '--ack-restore-v5-only',
  ];
  for (const change of [
    (args) => {
      args[4] = 'b'.repeat(64);
    },
    (args) => {
      args[6] = 'not-a-source';
    },
    (args) => {
      args[7] = '--ack-new-current-authority';
    },
    (args) => {
      args.push('--force');
    },
    (args) => {
      args[2] = 'deploy-' + 'f'.repeat(32);
    },
  ]) {
    const args = [...base];
    change(args);
    await assert.rejects(
      openAiPrebuildRestore(args, {
        run: () => assert.fail('invalid exact-continuation flags must never dispatch'),
      }),
    );
  }
});

// The production algorithm below runs under an explicitly synthetic incident
// binding, loaded by the reviewed AST-only support module. Crypto/guards stay real.
async function failedContinuationFixture(t, { exactSize = false } = {}) {
  const x = await restoreV5Fixture(
    t,
    exactSize ? { ledgerBytes: OPENAI_FAILED_FENCED.ledgerBytes } : { ledgerMiB: 2 },
  );
  for (const c of x.f.containers) {
    c.State.Error = '';

    if (c.State.Running) {
      c.State.FinishedAt = '0001-01-01T00:00:00Z';
    }
  }
  const originalCheck = await openAiPrebuildRestore(restoreCheckArgs, x.options),
    run = x.options.run;
  const stopOffset = exactSize ? OPENAI_FAILED_FENCED.partialBytes : 1024 ** 2;
  let expiredHelper;
  x.options.run = async (args, opts) => {
    const exported =
      args[0] === 'container' && args[1] === 'exec' && args.at(-1).startsWith('{')
        ? JSON.parse(args.at(-1))
        : null;

    if (
      !expiredHelper &&
      exported?.group === 'core' &&
      exported.request.action === 'chunk' &&
      exported.request.role === 'ledger' &&
      exported.request.offset === stopOffset
    ) {
      expiredHelper = x.f.containers.find((c) => c.Id === args[2]);
      assert.ok(expiredHelper);
      expiredHelper.State = {
        ...expiredHelper.State,
        Running: false,
        Status: 'exited',
        Pid: 0,
        ExitCode: 73,
        Error: '',
        FinishedAt: new Date(Date.parse(expiredHelper.State.StartedAt) + 300000).toISOString(),
      };
      throw Error('synthetic exact failed-fenced exec: helper keeper expired');
    }

    const text = await run(args, opts);

    if (args[0] === 'create') {
      const helper = x.f.containers.find((c) => c.Id === text.trim());
      assert.ok(helper);
      helper.State.Error = '';
      helper.State.FinishedAt = '0001-01-01T00:00:00Z';
    }

    return text;
  };
  try {
    await assert.rejects(openAiPrebuildRestore(restoreArgs(originalCheck.review), x.options));
  } finally {
    x.options.run = run;
  }
  assert.ok(expiredHelper);
  const failedPath = join(x.audit, OPENAI_PREBUILD_RESTORE.attempt),
    failure = join(failedPath, 'failure.json');

  // Only the disposable producer's new diagnostic is removed to model the exact
  // historical prefix, as required by the reviewed fixture contract.
  if (fs.existsSync(failure)) {
    fs.unlinkSync(failure);
  }

  assert.deepEqual(fs.readdirSync(failedPath).sort(), [
    'authority.json',
    'fenced',
    'helper-fenced-submission.json',
    'helper-fenced.json',
  ]);
  const partial = join(failedPath, 'fenced/core/.ledger.sqlite.exporting');
  assert.equal(fs.statSync(partial).size, stopOffset);
  x.stores.verify();
  const failedSeal = captureOpenAiRestoreEvidenceForTest(failedPath);
  const bindingArgs = {
    root: x.f.root,
    expectedReview: originalCheck.review,
    expectedSource: originalCheck.source,
    helper: expiredHelper,
  };
  const fixture = await loadOpenAiRestoreContinuationFixture({ options: x.options, ...bindingArgs });
  assert.equal(fixture.binding.review, originalCheck.review);
  const checked = await fixture.check();

  return {
    ...x,
    originalCheck,
    fixture,
    checked,
    failedPath,
    partial,
    failedSeal,
    expiredHelper,
    bindingArgs,
    attemptPath: join(x.audit, OPENAI_FAILED_FENCED.attempt),
  };
}

function installContinuationTiming(x) {
  const run = x.options.run,
    clock = parallelLatencyClock(500),
    leases = new Map(),
    completed = [];
  let expired = false,
    batchGuards = 0,
    lastExportGuard = 0,
    chunks = 0,
    coreBytes = 0;
  const firstOffsets = [];
  x.options.now = clock.now;
  x.options.sleep = clock.sleep;
  x.options.run = async (args, opts) => {
    await clock.dispatch();
    for (const [id, lease] of leases) {
      if (lease.readyAt !== null && clock.now() - lease.readyAt >= lease.ttl) {
        const helper = x.f.containers.find((c) => c.Id === id);

        if (helper?.State.Running) {
          expired = true;
          helper.State = {
            ...helper.State,
            Running: false,
            Status: 'exited',
            Pid: 0,
            ExitCode: 73,
            FinishedAt: new Date(Date.parse(helper.State.StartedAt) + lease.ttl).toISOString(),
          };
        }
      }
    }

    if (args[0] === 'container' && args[1] === 'inspect' && args.length > 3) {
      batchGuards++;
    }

    if (args[0] === 'container' && args[1] === 'exec' && args.at(-1).startsWith('{')) {
      const { group, request } = JSON.parse(args.at(-1));

      if (request.action === 'chunk') {
        assert.ok(batchGuards - lastExportGuard >= 2, 'continuation must retain both pre-chunk admissions');
        chunks++;

        if (group === 'core' && request.role === 'ledger') {
          coreBytes += request.bytes;

          if (request.offset === 0) {
            firstOffsets.push(0);
          }
        }
      }

      lastExportGuard = batchGuards;
    }

    const text = await run(args, opts);

    if (args[0] === 'create') {
      const match = args.at(-1).match(/setTimeout\(\(\)=>process\.exit\(73\),(\d+)\)/);
      assert.ok(match);
      assert.equal(Number(match[1]), 300000, 'keeper must not be extended to make this test pass');
      leases.set(text.trim(), { ttl: Number(match[1]), readyAt: null });
    }

    if (args[0] === 'container' && args[1] === 'start' && leases.has(args[2])) {
      leases.get(args[2]).readyAt = clock.now();
    }

    if (args[0] === 'container' && args[1] === 'stop' && leases.has(args.at(-1))) {
      const lease = leases.get(args.at(-1)),
        ageMs = clock.now() - lease.readyAt;
      assert.ok(ageMs < lease.ttl);
      completed.push({ ageMs, keeperMs: lease.ttl });
    }

    if (args[0] === 'container' && args[1] === 'rm') {
      leases.delete(args[2]);
    }

    return text;
  };

  return {
    metrics: () => ({
      ledgerBytes: fs.statSync(x.stores.paths.report).size,
      expired,
      chunks,
      coreBytes,
      firstOffsets,
      modeledElapsedMs: clock.now(),
      completed,
    }),
  };
}

test(
  'synthetic continuation full positive: exact incident ledger, host time +500ms RPC, finite keepers, terminal archive/replay',
  { timeout: 1200000 },
  async (t) => {
    const x = await failedContinuationFixture(t, { exactSize: true }),
      timing = installContinuationTiming(x);
    const checked = await x.fixture.check(),
      context = await x.fixture.prepare();
    const count = x.calls.length;
    await assert.rejects(context.restore(checked.review, '0'.repeat(64)));
    assert.equal(x.calls.length, count, 'wrong qualified source refuses before intent or dispatch');
    const callStart = x.calls.length,
      eventStart = x.events.length;
    let result;
    try {
      result = await x.fixture.continue(checked.source);
    } catch (error) {
      t.diagnostic(JSON.stringify(timing.metrics()));
      throw error;
    }
    assert.deepEqual(result, {
      outcome: 'compensated-to-v5',
      generationVerified: false,
      openaiActivated: false,
    });
    const metrics = timing.metrics();
    assert.equal(metrics.expired, false);
    assert.equal(metrics.completed.length, 3);
    assert.equal(metrics.coreBytes, OPENAI_FAILED_FENCED.ledgerBytes * 3);
    assert.deepEqual(metrics.firstOffsets, [0, 0, 0]);
    assert.ok(metrics.modeledElapsedMs < 30 * 60 * 1000);
    assert.deepEqual(
      x.events.slice(eventStart).filter((event) => /^start:(worker|api|web)$/.test(event)),
      ['start:worker', 'start:api', 'start:web'],
    );
    const calls = x.calls.slice(callStart);
    assert.ok(
      !calls.some((args) => args[0] === 'container' && args[1] === 'start' && args[2] === x.expiredHelper.Id),
    );
    const retired = calls.filter(
      (args) => args[0] === 'container' && args[1] === 'rm' && args[2] === x.expiredHelper.Id,
    );
    assert.equal(retired.length, 1);
    assert.ok(!calls.some((args) => args.includes('--force')));
    x.failedSeal.verifyAt(join(x.archive, 'incident', OPENAI_PREBUILD_RESTORE.attempt));
    x.originals.verifyAt(join(x.archive, 'incident'));
    x.originalLock.verifyAt(join(x.archive, 'operation.lock'));
    x.stores.verify();
    const archivedAttempt = join(x.archive, 'incident', OPENAI_FAILED_FENCED.attempt);
    const intent = JSON.parse(fs.readFileSync(join(archivedAttempt, 'authority.json')));
    assert.equal(intent.savedReview, x.originalCheck.review);
    assert.equal(intent.savedSource, x.originalCheck.source);
    assert.equal(intent.qualifiedSource, checked.source);
    assert.ok(!fs.existsSync(join(x.archive, 'incident/complete.json')));
    const beforeReplay = x.calls.length;
    await assert.rejects(x.fixture.continue(checked.source));
    assert.equal(x.calls.length, beforeReplay);
    t.diagnostic(JSON.stringify(metrics));
  },
);

test(
  'synthetic continuation bindings reject changed saved authority/helper/partial and never expose production root',
  { timeout: 240000 },
  async (t) => {
    const x = await failedContinuationFixture(t),
      helper = x.expiredHelper;
    assert.ok(Object.isFrozen(x.fixture.binding));
    assert.throws(() => constructOpenAiRestoreFixtureBinding({ ...x.bindingArgs, root: ROOT }));
    await assert.rejects(
      loadOpenAiRestoreContinuationFixture({ ...x.bindingArgs, options: { ...x.options, root: ROOT } }),
    );
    assert.throws(() =>
      constructOpenAiRestoreFixtureBinding({ ...x.bindingArgs, expectedReview: '0'.repeat(64) }),
    );
    assert.throws(() =>
      constructOpenAiRestoreFixtureBinding({ ...x.bindingArgs, expectedSource: '0'.repeat(64) }),
    );
    const set = (object, key, value) => {
      const previous = object[key];
      object[key] = value;

      return () => {
        object[key] = previous;
      };
    };
    const changeFile = (path, bytes) => {
      const previous = fs.readFileSync(path);
      fs.writeFileSync(path, bytes);

      return () => fs.writeFileSync(path, previous);
    };
    const cases = [
      ['helper wrong ID', () => set(helper, 'Id', 'f'.repeat(64))],
      ['helper wrong image', () => set(helper, 'Image', 'sha256:' + 'f'.repeat(64))],
      ['helper exit0 is not saved exit73', () => set(helper.State, 'ExitCode', 0)],
      ['helper PID not zero', () => set(helper.State, 'Pid', 123)],
      ['helper started epoch', () => set(helper.State, 'StartedAt', '2026-01-01T00:00:00Z')],
      ['helper finished epoch', () => set(helper.State, 'FinishedAt', '2026-01-01T00:05:00Z')],
      ['helper path', () => set(helper, 'Path', '/synthetic/wrong-node')],
      ['helper args', () => set(helper, 'Args', [...helper.Args, '--unexpected'])],
      ['helper privilege', () => set(helper.HostConfig, 'Privileged', true)],
      ['helper foreign mountpoint', () => set(helper.Mounts[0], 'Source', '/synthetic/foreign-volume')],
      ['helper writable mount', () => set(helper.Mounts[0], 'RW', true)],
      [
        'saved authority replacement',
        () => {
          const path = join(x.failedPath, 'authority.json'),
            value = JSON.parse(fs.readFileSync(path));
          value.historicalPeerAuthority = true;

          return changeFile(path, JSON.stringify(value));
        },
      ],
      [
        'saved receipt helper replacement',
        () => {
          const path = join(x.failedPath, 'helper-fenced.json'),
            value = JSON.parse(fs.readFileSync(path));
          value.id = 'f'.repeat(64);

          return changeFile(path, JSON.stringify(value));
        },
      ],
      [
        'partial bytes drift',
        () => {
          const bytes = fs.readFileSync(x.partial);
          bytes[0] ^= 1;

          return changeFile(x.partial, bytes);
        },
      ],
      [
        'partial cannot be reused as completed ledger',
        () => {
          const completed = join(x.failedPath, 'fenced/core/ledger.sqlite');
          fs.renameSync(x.partial, completed);

          return () => fs.renameSync(completed, x.partial);
        },
      ],
      [
        'unknown failed-attempt stage',
        () => {
          const path = join(x.failedPath, 'failure.json');
          fs.writeFileSync(path, '{}', { mode: 0o600 });

          return () => fs.unlinkSync(path);
        },
      ],
      [
        'continuation replay prefix',
        () => {
          fs.mkdirSync(x.attemptPath, { mode: 0o700 });

          return () => fs.rmdirSync(x.attemptPath);
        },
      ],
    ];
    for (const [label, mutate] of cases) {
      await t.test(label, async () => {
        const undo = mutate(),
          count = x.calls.length;
        try {
          await assert.rejects(x.fixture.check(), label);
          assert.ok(!x.calls.slice(count).some(lifecycle), 'changed binding refuses before any lifecycle');
        } finally {
          undo();
        }
      });
    }
    await x.fixture.check(); // Negative mutations did not poison the fixture or silently rebind its original review.
    const context = await x.fixture.prepare(),
      authority = join(x.failedPath, 'authority.json'),
      backup = join(x.settingsPath, 'saved-authority.original');
    fs.renameSync(authority, backup);
    fs.writeFileSync(authority, fs.readFileSync(backup), { mode: 0o600 });
    const count = x.calls.length;
    try {
      await assert.rejects(context.restore(x.checked.review, x.checked.source));
      assert.equal(x.calls.length, count);
    } finally {
      fs.unlinkSync(authority);
      fs.renameSync(backup, authority);
    }
    x.failedSeal.verifyAt(x.failedPath);
    x.originals.verifyAt(x.audit);
    x.originalLock.verifyAt(x.lock);
    x.stores.verify();
    assert.equal(
      OPENAI_FAILED_FENCED.review,
      '22bd9a64ba7da5110f93cfa9fbf9315aa90c1a7a4d96967f0173447c44d7b3b5',
    );
  },
);

test(
  'synthetic continuation batch admission includes the expired helper and rejects substituted/missing rows',
  { timeout: 120000 },
  async (t) => {
    const x = await failedContinuationFixture(t),
      run = x.options.run;
    let reordered = 0;
    x.options.run = async (args, opts) => {
      const text = await run(args, opts);

      if (
        ['container', 'image', 'volume', 'network'].includes(args[0]) &&
        args[1] === 'inspect' &&
        args.length > 3
      ) {
        reordered++;

        return JSON.stringify(JSON.parse(text).reverse());
      }

      return text;
    };
    await x.fixture.check();
    assert.ok(reordered >= 4);
    for (const fault of ['missing-expired', 'duplicate-expired', 'wrong-expired-id']) {
      await t.test(fault, async () => {
        const before = x.calls.length;
        let injected = false;
        x.options.run = async (args, opts) => {
          const text = await run(args, opts);

          if (
            args[0] !== 'container' ||
            args[1] !== 'inspect' ||
            args.length <= 3 ||
            !args.includes(x.expiredHelper.Id)
          ) {
            return text;
          }

          injected = true;
          let rows = JSON.parse(text);

          if (fault === 'missing-expired') {
            rows = rows.filter((c) => c.Id !== x.expiredHelper.Id);
          } else if (fault === 'duplicate-expired') {
            rows[0] = rows.find((c) => c.Id === x.expiredHelper.Id);
          } else {
            rows.find((c) => c.Id === x.expiredHelper.Id).Id = 'f'.repeat(64);
          }

          return JSON.stringify(rows);
        };
        await assert.rejects(x.fixture.check());
        assert.ok(injected);
        assert.ok(!x.calls.slice(before).some(lifecycle));
        assert.ok(!fs.existsSync(x.attemptPath));
      });
    }
    x.failedSeal.verifyAt(x.failedPath);
    x.stores.verify();
  },
);

for (const fault of [
  'helper-before-accept',
  'helper-after-accept',
  'worker-after-accept',
  'retire-after-accept',
]) {
  test(
    `synthetic continuation uncertain ${fault} preserves saved evidence and refuses replay`,
    { timeout: 240000 },
    async (t) => {
      const x = await failedContinuationFixture(t),
        checked = await x.fixture.check(),
        run = x.options.run;
      const worker = x.f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === 'worker');
      let injected = false;
      const begin = x.calls.length;
      x.options.run = async (args, opts) => {
        const match = fault.startsWith('helper-')
          ? args[0] === 'create'
          : fault.startsWith('worker-')
            ? args[0] === 'container' && args[1] === 'start' && args[2] === worker.Id
            : args[0] === 'container' && args[1] === 'rm' && args[2] === x.expiredHelper.Id;

        if (!match || injected) {
          return run(args, opts);
        }

        injected = true;

        if (fault.startsWith('retire-')) {
          assert.ok(fs.existsSync(join(x.attemptPath, 'ready-web.json')));
          assert.ok(fs.existsSync(join(x.attemptPath, 'verified-after-api.json')));
        }

        if (fault.endsWith('after-accept')) {
          await run(args, opts);
        }

        throw Error('synthetic uncertain continuation dispatch');
      };
      await assert.rejects(x.fixture.continue(checked.source));
      assert.ok(injected);
      const intent = JSON.parse(fs.readFileSync(join(x.attemptPath, 'authority.json')));
      assert.equal(intent.savedReview, x.originalCheck.review);
      assert.equal(intent.qualifiedSource, checked.source);
      const submission = fault.startsWith('helper-')
        ? 'helper-fenced-submission.json'
        : fault.startsWith('worker-')
          ? 'start-worker-submission.json'
          : 'retire-expired-helper-submission.json';
      assert.ok(fs.existsSync(join(x.attemptPath, submission)));
      const missingReceipt = fault.startsWith('helper-')
        ? 'helper-fenced.json'
        : fault.startsWith('worker-')
          ? 'started-worker.json'
          : 'retired-expired-helper.json';
      assert.ok(!fs.existsSync(join(x.attemptPath, missingReceipt)));
      assert.ok(
        !x.calls
          .slice(begin)
          .some((args) => args[0] === 'container' && args[1] === 'start' && args[2] === x.expiredHelper.Id),
      );
      assert.ok(!fs.existsSync(x.archive));
      assert.ok(fs.existsSync(x.lock));
      x.failedSeal.verifyAt(x.failedPath);
      x.originals.verifyAt(x.audit);
      x.originalLock.verifyAt(x.lock);
      x.stores.verify();
      const sealed = captureOpenAiRestoreEvidenceForTest(x.attemptPath),
        count = x.calls.length;
      await assert.rejects(x.fixture.continue(checked.source));
      assert.equal(x.calls.length, count);
      sealed.verifyAt(x.attemptPath);
    },
  );
}

test(
  'synthetic continuation uncertain partial archive retains terminal guard, original partial and replay refusal',
  { timeout: 300000 },
  async (t) => {
    const x = await failedContinuationFixture(t),
      checked = await x.fixture.check(),
      rename = fsDefault.renameSync;
    let injected = false;
    const mock = t.mock.method(fsDefault, 'renameSync', (source, destination) => {
      rename(source, destination);

      if (source === x.audit && destination === join(x.archive, 'incident')) {
        injected = true;
        throw Error('synthetic accepted continuation archive rename');
      }
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(x.fixture.continue(checked.source));
    } finally {
      mock.mock.restore();
      syncBuiltinESMExports();
    }
    assert.ok(injected);
    assert.ok(fs.existsSync(join(x.f.stand, '.recover-build-and-redeploy.lock/intent.json')));
    assert.ok(fs.existsSync(x.lock));
    assert.ok(!fs.existsSync(join(x.archive, 'restored-v5.json')));
    x.failedSeal.verifyAt(join(x.archive, 'incident', OPENAI_PREBUILD_RESTORE.attempt));
    x.originals.verifyAt(join(x.archive, 'incident'));
    x.originalLock.verifyAt(x.lock);
    x.stores.verify();
    const before = x.calls.length;
    await assert.rejects(x.fixture.continue(checked.source));
    assert.equal(x.calls.length, before);
    await assert.rejects(publicLlmStand(x.argv, x.options));
    assert.equal(x.calls.length, before);
  },
);

// Full coordinator stop boundary, with native adapter callbacks but no daemon.
for (const fault of [
  'none',
  'stop-timeout',
  'stop-nonzero',
  'inspect-error',
  'control-drift',
  'events-timeout',
  'events-nonzero',
  'events-empty',
  'events-invalid',
  'events-missing-signal',
  'stop-empty',
]) {
  test(`STOPPATH actual coordinator CLI boundary ${fault}`, { timeout: 90000 }, async (t) => {
    const x = fullV6Engine(t, { authA2: true, priorV6: true, priorV5: true });
    for (const [name, [id, imageId]] of Object.entries(LEGACY_GATEWAY_STOP_IDS)) {
      const image = x.f.images[name],
        oldImage = image.Id;
      image.Id = imageId;
      x.allImages.delete(oldImage);
      x.allImages.set(imageId, structuredClone(image));
      const c = x.f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === name);
      c.Id = id;
      c.Image = imageId;
      c.Config.Image = imageId;
    }
    for (const c of x.f.containers) {
      c.State.Error = '';
      c.State.OOMKilled = false;
      c.State.Paused = false;
      c.State.Restarting = false;
      c.State.Dead = false;
      c.State.FinishedAt ??= '0001-01-01T00:00:00Z';
    }
    x.f.attachments();
    fs.writeFileSync(
      join(x.f.stand, 'compose.images.json'),
      JSON.stringify({
        services: Object.fromEntries(
          Object.entries(x.f.images).map(([n, image]) => [n, { image: image.Id }]),
        ),
      }),
    );
    const run = x.options.run,
      stages = [],
      cli = [],
      lock = join(x.f.stand, '.operation.lock');
    const target = LEGACY_GATEWAY_STOP_IDS.egress[0];
    let submitted,
      stopped = false;
    const adapter = (args, opts, output, fail = false) =>
      runIsolatedDocker(args, opts, (file, actual, settings, cb) => {
        assert.equal(file, 'docker');
        assert.deepEqual(actual, args);
        assert.ok(Number.isInteger(settings.timeout) && settings.timeout > 0);
        assert.equal(settings.killSignal, 'SIGKILL');
        cli.push({ operation: args[0], timeout: settings.timeout });
        cb(
          fail
            ? Object.assign(
                Error('PRIVATE_ERROR_CANARY'),
                fail === 'nonzero' ? { code: 1 } : { killed: true, signal: 'SIGKILL' },
              )
            : null,
          output,
          fail ? 'PRIVATE_STDERR_CANARY' : '',
        );
      });
    x.options.run = async (args, opts) => {
      if (args[0] === 'container' && args[1] === 'stop' && args.at(-1) === target) {
        stages.push('stop');
        assert.deepEqual(args.slice(0, 4), ['container', 'stop', '--time', '30']);
        submitted = JSON.parse(fs.readFileSync(join(lock, 'legacy-stop-egress-submission.json'))).submittedMs;

        if (fault === 'stop-timeout' || fault === 'stop-nonzero') {
          return adapter(args, opts, '', fault === 'stop-nonzero' ? 'nonzero' : true);
        }

        const result = await run(args, opts),
          c = x.f.containers.find((c) => c.Id === target);
        assert.equal(result, '');
        c.State.ExitCode = 137;
        c.State.FinishedAt = new Date(submitted + 30083).toISOString();
        stopped = true;

        if (fault === 'control-drift') {
          c.HostConfig.ReadonlyRootfs = false;
        }

        return adapter(args, opts, fault === 'stop-empty' ? '' : target + '\n');
      }

      if (stopped && args[0] === 'container' && args[1] === 'inspect' && args[2] === target) {
        stages.push('inspect');

        if (fault === 'inspect-error') {
          return adapter(args, opts, '', true);
        }
      }

      if (args[0] === 'events') {
        stages.push('events');
        assert.ok(args.includes('container=' + target));
        assert.equal(args[args.indexOf('--since') + 1], new Date(submitted).toISOString());
        const time = Math.floor(submitted / 1000);
        const events = [
          { id: target, action: 'kill', signal: '15', exit: null, time },
          { id: target, action: 'kill', signal: '9', exit: null, time: time + 30 },
          { id: target, action: 'die', signal: null, exit: '137', time: time + 30 },
        ];

        if (fault === 'events-missing-signal') {
          events[0].signal = null;
        }

        return adapter(
          args,
          opts,
          fault === 'events-empty'
            ? ''
            : fault === 'events-invalid'
              ? 'PRIVATE_INVALID_JSON'
              : events.map((e) => JSON.stringify(e)).join('\n') + '\n',
          fault === 'events-nonzero' ? 'nonzero' : fault === 'events-timeout',
        );
      }

      // Deliberate safe stop AFTER actual receipt, before any further gateway lifecycle.
      if (fs.existsSync(join(lock, 'legacy-stop-egress-verified.json'))) {
        stages.push('verified');
        throw Error('AFTER_VERIFIED_TEST_BOUNDARY');
      }

      return run(args, opts);
    };
    let failure;
    try {
      await publicLlmStand(
        [...x.argv, PUBLIC_IMAGE_OPERATIONS_ACK, PUBLIC_AUTH_A3_MIGRATION_ACK, LEGACY_GATEWAY_STOP_ACK],
        x.options,
      );
    } catch (e) {
      failure = e;
    }
    assert.ok(failure);
    assert.match(failure.message, /HOLD/);
    t.diagnostic(JSON.stringify({ fault, stages, cli, phase: failure.phase, diagnostics: x.diagnostics }));
    assert.ok(stages.includes('stop'), 'must reach actual stop-egress submission');
    assert.equal(fs.existsSync(join(lock, 'legacy-stop-egress-verified.json')), fault === 'none');
    assert.ok(fs.existsSync(join(lock, 'mutation.json')));
    assert.doesNotMatch(JSON.stringify([failure.message, x.logs, x.diagnostics]), /PRIVATE_/);
    assert.ok(!x.events.some((e) => e.startsWith('up:') || e === 'stop:llm-egress'));

    if (fault === 'none') {
      assert.ok(stages.includes('verified'));
    } else {
      assert.match(failure.message, /phase=stop-egress/);
    }
  });
}

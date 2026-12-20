// Independent current-runtime admission tests. Frozen58/43/90 tests are not imported or edited.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import {
  ROOT,
  MIB,
  expiredExportContinuationFixture,
  read,
} from './deploy-compensate-af1327-keeper-fixture.mjs';
import { deploymentAuthority } from './deploy-authority.mjs';
import { PROJECT, acquireLock } from './public-image-stand.mjs';
import { EXACT_FORWARD_AF1327 as INCIDENT } from './deploy-forward-af1327.mjs';
import { AF1327_READY_PROGRAM } from './deploy-af1327-observe-ready.mjs';
import { COMPENSATION_AF1327_GUARD } from './deploy-compensate-af1327.mjs';
import {
  AF1327_CURRENT_RUNTIME_ROLES,
  AF1327_PHYSICAL_PROOF_PROGRAM,
  EXPIRED_EXPORT_CORE_NAMES,
  qualifyAf1327CurrentRuntimeAuthority,
  observeAf1327CurrentFilesystem,
  prepareAf1327ExportContinuation,
} from './deploy-compensate-af1327-export-continuation.mjs';
import {
  parseExportContinuationAf1327,
  exportContinuationAf1327Main,
} from './deploy-compensate-af1327-export-continuation-cli.mjs';

const evidence = join(ROOT, 'test-results/completion20261111-compensation-af1327-runtime-authority-tests');
const routePath = join(ROOT, 'scripts/deploy-compensate-af1327-export-continuation.mjs');
const sha = (value) => createHash('sha256').update(value).digest('hex');
const runtimeRoles = ['worker', 'egress', 'llm-egress', 'openai-egress'];
const strictRoles = ['api', 'web', 'auth-volume-init', 'scan-volume-init'];
const role = (c) => c.Config.Labels['com.docker.compose.service'];
const UUID = '00000001-0002-4003-8004-000000000005';
const rawReceipts = {
  originalSupervisorSha256: sha('synthetic original raw receipt'),
  forwardAdoptionSha256: sha('synthetic forward raw receipt'),
  failedAdoptionSha256: sha('synthetic failed raw receipt'),
};
const rawProcess = (c) => [
  c.State.StartedAt,
  c.State.FinishedAt,
  c.State.Running,
  c.State.Status,
  c.State.Pid,
  c.RestartCount,
  c.State.ExitCode,
];
const mutations = (calls) =>
  calls.filter(
    (args) =>
      args[0] === 'container' &&
      ['create', 'start', 'restart', 'stop', 'rm', 'kill', 'update', 'rename', 'pause', 'unpause'].includes(
        args[1],
      ),
  );

function declaration(source, name, kind = 'variable') {
  const tree = ts.createSourceFile(
      'actual-continuation.mjs',
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.JS,
    ),
    found = [];
  const visit = (node) => {
    if (kind === 'function' && ts.isFunctionDeclaration(node) && node.name?.text === name) {
      found.push(node.getText(tree));
    }

    if (
      kind === 'variable' &&
      ts.isVariableDeclaration(node) &&
      node.name.getText(tree) === name &&
      (name !== 'backup' || ts.isArrowFunction(node.initializer))
    ) {
      found.push(node.initializer.getText(tree));
    }

    ts.forEachChild(node, visit);
  };
  visit(tree);
  assert.equal(found.length, 1, name + ' has one actual declaration');

  return found[0];
}

test('runtime addition preserves frozen58 physical/readbatch/helper declarations and exact unrebased failed partial names', (t) => {
  const baseline = fs.readFileSync(
    join(
      ROOT,
      'test-results/completion20261111-compensation-af1327-filesystem-tests/continuation-25dec-before.mjs',
    ),
    'utf8',
  );
  assert.equal(sha(baseline), '25dec2351f8053c1420a9bae5faf4f4949491623f99185da0a4b023785e8bac1');
  const current = fs.readFileSync(routePath, 'utf8'),
    declarations = [];
  for (const [kind, names] of [
    ['function', ['readAf1327PhysicalStores', 'captureAf1327PhysicalBaseline', 'runAf1327ReadBatch']],
    ['variable', ['AF1327_PHYSICAL_PROOF_PROGRAM', 'AF1327_PHYSICAL_STORE_BYTES', 'backup', 'captures']],
  ]) {
    for (const name of names) {
      const actual = declaration(current, name, kind);
      assert.equal(actual, declaration(baseline, name, kind), name + ' changed: frozen58 is not reusable');
      declarations.push({ name, sha256: sha(actual) });
    }
  }
  assert.equal(
    sha(AF1327_PHYSICAL_PROOF_PROGRAM),
    '02a92e94213c3f1301eceb73460aaae0ae5598c96d832250089ad4d94add2edc',
  );
  assert.deepEqual(EXPIRED_EXPORT_CORE_NAMES, {
    auth: 'auth.sqlite',
    ledger: '.ledger.sqlite.exporting',
    manifest: 'private-manifest.json',
  });
  t.diagnostic(
    JSON.stringify({
      kind: 'physical58-runtime-reuse',
      sourceSha256: sha(current),
      declarations,
      physicalProgramSha256: sha(AF1327_PHYSICAL_PROOF_PROGRAM),
      scope: 'Physical declarations only; runtime admission is tested independently, no new actual-size run',
    }),
  );
});

function typedRuntimeFixture({ changed = true } = {}) {
  const all = [...runtimeRoles, ...strictRoles],
    historicalRaw = all.map((name, index) => {
      const running = runtimeRoles.includes(name),
        worker = name === 'worker';

      return {
        Id: worker ? INCIDENT.worker.id : sha('synthetic peer ' + name),
        Image: worker ? INCIDENT.worker.image : 'sha256:' + sha('synthetic image ' + name),
        Created: '2026-01-01T00:00:00.000000000Z',
        Name: '/' + PROJECT + '-' + name + '-1',
        Path: 'node',
        Args: ['synthetic.mjs'],
        Config: {
          Labels: { 'com.docker.compose.service': name },
          Entrypoint: ['node'],
          Cmd: ['synthetic.mjs'],
          Env: ['SYNTHETIC_PRIVATE_VALUE=not-for-authority'],
        },
        HostConfig: { ReadonlyRootfs: true, RestartPolicy: { Name: 'no', MaximumRetryCount: 0 } },
        Mounts: [],
        NetworkSettings: { Networks: {} },
        RestartCount: 0,
        State: {
          StartedAt: worker ? INCIDENT.worker.startedAt : '2026-11-01T00:00:00.000000000Z',
          FinishedAt: running ? '0001-01-01T00:00:00Z' : '2026-11-01T00:01:00.000000000Z',
          Running: running,
          Status: running ? 'running' : 'exited',
          Pid: running ? 2000 + index : 0,
          ExitCode: 0,
          Error: '',
          Paused: false,
          OOMKilled: false,
        },
      };
    });
  const historical = deploymentAuthority({ containers: historicalRaw, networks: [], volumes: [] }),
    containers = structuredClone(historicalRaw);

  if (changed) {
    for (const [index, name] of runtimeRoles.entries()) {
      const c = containers.find((c) => role(c) === name);
      c.State.StartedAt = '2026-11-11T12:00:00.000000000Z';
      c.State.Pid = 9000 + index;
    }
  }

  return {
    acknowledged: changed,
    historical,
    current: deploymentAuthority({ containers, networks: [], volumes: [] }),
    containers,
    recoveryOld: historicalRaw.map((c) => ({
      role: role(c),
      id: c.Id,
      image: c.Image,
      startedAt: c.State.StartedAt,
    })),
    rawReceipts: { ...rawReceipts },
    atMs: Date.parse('2026-11-11T17:00:00Z'),
  };
}

function refreshProjection(value) {
  value.current = deploymentAuthority({
    containers: value.containers,
    networks: value.current.networks,
    volumes: value.current.volumes,
  });
}

test('runtime strict default accepts exact historical four epochs only; changed four roles require boolean acknowledgement', () => {
  assert.deepEqual(AF1327_CURRENT_RUNTIME_ROLES, runtimeRoles);
  const historical = typedRuntimeFixture({ changed: false }),
    before = structuredClone(historical),
    accepted = qualifyAf1327CurrentRuntimeAuthority(historical);
  assert.equal(accepted.mode, 'historical-runtime-strict');
  assert.equal(accepted.historicalRuntimeContinuity, 'strict-epochs-matched');
  assert.deepEqual(historical, before);
  for (const acknowledged of [undefined, false]) {
    assert.throws(() => qualifyAf1327CurrentRuntimeAuthority({ ...typedRuntimeFixture(), acknowledged }), {
      message: 'EXPORT_CONTINUATION_RUNTIME_ACK_REQUIRED',
    });
  }
  for (const acknowledged of ['true', 1, null]) {
    assert.throws(() => qualifyAf1327CurrentRuntimeAuthority({ ...typedRuntimeFixture(), acknowledged }), {
      message: 'EXPORT_CONTINUATION_RUNTIME_SCOPE',
    });
  }
});

test('runtime explicit four-role projection preserves historical bytes full public controls and raw digests without Env disclosure', () => {
  const value = typedRuntimeFixture(),
    before = structuredClone(value),
    accepted = qualifyAf1327CurrentRuntimeAuthority(value);
  assert.equal(accepted.mode, 'new-current-runtime');
  assert.equal(accepted.acknowledgement, 'ack-current-runtime-authority');
  assert.equal(accepted.historicalRuntimeContinuity, 'unverified');
  assert.deepEqual(accepted.roles, runtimeRoles);
  assert.equal(accepted.epochs.length, 4);
  assert.equal(accepted.restartWorker, false);
  assert.equal(accepted.restartGateways, false);
  assert.deepEqual(accepted.rawReceipts, rawReceipts);
  for (const row of accepted.epochs) {
    assert.deepEqual(row.historical, value.historical.containers.find((c) => c.role === row.role).process);
    assert.deepEqual(row.current, value.current.containers.find((c) => c.role === row.role).process);
    assert.notDeepEqual(row.historical, row.current);
  }
  for (const name of strictRoles) {
    assert.deepEqual(
      value.current.containers.find((c) => c.role === name),
      value.historical.containers.find((c) => c.role === name),
    );
  }
  assert.deepEqual(value, before);
  assert.equal(JSON.stringify(accepted).includes('SYNTHETIC_PRIVATE_VALUE'), false);
  assert.equal(JSON.stringify(accepted).includes('not-for-authority'), false);
  accepted.epochs[0].historical[0] = 'altered-return-only';
  assert.deepEqual(value, before);
});

test('runtime authority rejects every nonprocess control role namespace and invalid epoch drift', async (t) => {
  const cases = [
    [
      'ID',
      (v) => {
        v.containers[0].Id = sha('wrong id');
      },
    ],
    [
      'image',
      (v) => {
        v.containers[0].Image = 'sha256:' + sha('wrong image');
      },
    ],
    [
      'Created',
      (v) => {
        v.containers[0].Created = '2026-01-02T00:00:00.000000000Z';
      },
    ],
    [
      'name',
      (v) => {
        v.containers[0].Name += '-wrong';
      },
    ],
    [
      'command',
      (v) => {
        v.containers[0].Args = ['wrong.mjs'];
      },
    ],
    [
      'control',
      (v) => {
        v.containers[0].HostConfig.ReadonlyRootfs = false;
      },
    ],
    [
      'mount',
      (v) => {
        v.containers[0].Mounts = [{ Destination: '/wrong', Source: '/synthetic', Type: 'bind' }];
      },
    ],
    [
      'network endpoint',
      (v) => {
        v.containers[0].NetworkSettings.Networks.extra = { NetworkID: sha('foreign network') };
      },
    ],
    [
      'role',
      (v) => {
        v.containers[0].Config.Labels['com.docker.compose.service'] = 'other-worker';
      },
    ],
    [
      'duplicate role',
      (v) => {
        v.containers[1].Config.Labels['com.docker.compose.service'] = 'worker';
      },
    ],
    [
      'missing peer',
      (v) => {
        v.containers.pop();
      },
    ],
    [
      'extra peer',
      (v) => {
        v.containers.push(structuredClone(v.containers[0]));
      },
    ],
    ...strictRoles.map((name) => [
      'unauthorized ' + name + ' epoch',
      (v) => {
        v.containers.find((c) => role(c) === name).State.StartedAt = '2026-11-11T12:00:00.000000000Z';
      },
    ]),
    [
      'future start',
      (v) => {
        v.containers[0].State.StartedAt = '9999-01-01T00:00:00.000000000Z';
      },
    ],
    [
      'start before Created',
      (v) => {
        v.containers[0].State.StartedAt = '2025-01-01T00:00:00.000000000Z';
      },
    ],
    [
      'malformed start',
      (v) => {
        v.containers[0].State.StartedAt = 'not-a-time';
      },
    ],
    [
      'same old epoch',
      (v) => {
        v.containers[1].State.StartedAt = v.historical.containers.find((c) => c.role === 'egress').process[0];
      },
    ],
    ...[0, -1, -0, 1.5, Number.MAX_SAFE_INTEGER + 1, '9001'].map((pid) => [
      'invalid PID ' + String(pid) + (Object.is(pid, -0) ? ' negative-zero' : ''),
      (v) => {
        v.containers[0].State.Pid = pid;
      },
    ]),
    [
      'restart count',
      (v) => {
        v.containers[0].RestartCount = 1;
      },
    ],
    [
      'nonzero exit',
      (v) => {
        v.containers[0].State.ExitCode = 1;
      },
    ],
    [
      'not running',
      (v) => {
        v.containers[0].State.Running = false;
      },
    ],
    [
      'wrong status',
      (v) => {
        v.containers[0].State.Status = 'restarting';
      },
    ],
    [
      'future FinishedAt',
      (v) => {
        v.containers[0].State.FinishedAt = '9999-01-01T00:00:00.000000000Z';
      },
    ],
    [
      'paused',
      (v) => {
        v.containers[0].State.Paused = true;
      },
    ],
    [
      'OOM',
      (v) => {
        v.containers[0].State.OOMKilled = true;
      },
    ],
    [
      'state error',
      (v) => {
        v.containers[0].State.Error = 'synthetic fault';
      },
    ],
    [
      'unhealthy',
      (v) => {
        v.containers[0].State.Health = { Status: 'unhealthy' };
      },
    ],
    [
      'historical role binding',
      (v) => {
        v.recoveryOld[0].id = sha('other old id');
      },
    ],
    [
      'historical start binding',
      (v) => {
        v.recoveryOld[1].startedAt = '2026-11-02T00:00:00.000000000Z';
      },
    ],
    [
      'network census',
      (v) => {
        v.current.networks = [{ Name: 'foreign' }];
      },
    ],
    [
      'volume census',
      (v) => {
        v.current.volumes = [{ Name: 'foreign' }];
      },
    ],
    [
      'raw receipt missing',
      (v) => {
        delete v.rawReceipts.failedAdoptionSha256;
      },
    ],
    [
      'raw receipt malformed',
      (v) => {
        v.rawReceipts.forwardAdoptionSha256 = 'bad';
      },
    ],
    [
      'caller role override',
      (v) => {
        v.roles = ['worker'];
      },
    ],
    [
      'caller time malformed',
      (v) => {
        v.atMs = Infinity;
      },
    ],
  ];
  for (const [name, mutate] of cases) {
    await t.test(name, () => {
      const value = typedRuntimeFixture();
      mutate(value);
      refreshProjection(value);
      assert.throws(
        () => qualifyAf1327CurrentRuntimeAuthority(value),
        (error) => /^EXPORT_CONTINUATION_RUNTIME_/.test(error.message),
        'actual runtime guard must reject ' + name,
      );
    });
  }
});

test('runtime CLI ack is mandatory on check and continue with no role epoch PID or engine override', async (t) => {
  const base = ['--audit', INCIDENT.audit, '--ack-current-filesystem-authority'],
    ack = '--ack-current-runtime-authority',
    review = 'a'.repeat(64);
  assert.deepEqual(parseExportContinuationAf1327(['check', ...base, ack]), {
    apply: false,
    audit: INCIDENT.audit,
    ackCurrentFilesystemAuthority: true,
    ackCurrentRuntimeAuthority: true,
  });
  const good = ['continue', ...base, ack, '--review', review, '--ack-expired-export'];
  assert.deepEqual(parseExportContinuationAf1327(good), {
    apply: true,
    audit: INCIDENT.audit,
    ackCurrentFilesystemAuthority: true,
    ackCurrentRuntimeAuthority: true,
    review,
    ackExpiredExport: true,
  });
  const invalid = [
    ['check', ...base],
    ['continue', ...base, '--review', review, '--ack-expired-export'],
    ['check', ...base, ack, ack],
    ['check', ...base, ack, 'false'],
    ['check', '--audit', INCIDENT.audit, ack],
    ...[
      '--role',
      '--started-at',
      '--pid',
      '--container',
      '--worker',
      '--run',
      '--root',
      '--historical-runtime',
    ].map((flag) => ['check', ...base, ack, flag, 'forbidden']),
  ];
  for (const args of invalid) {
    await t.test(args.join(' '), async () => {
      let prepared = 0,
        supervised = 0;
      assert.throws(() => parseExportContinuationAf1327(args), { message: 'EXPORT_CONTINUATION_USAGE' });
      const exit = await exportContinuationAf1327Main(args, {
        prepare: () => {
          prepared++;
          assert.fail('invalid syntax cannot inspect engine');
        },
        supervise: () => {
          supervised++;
          assert.fail('invalid syntax cannot acquire supervisor');
        },
        log: () => {},
      });
      assert.equal(exit, 1);
      assert.equal(prepared, 0);
      assert.equal(supervised, 0);
    });
  }
  let prepared = 0,
    executed = 0;
  const exit = await exportContinuationAf1327Main(good, {
    root: '/synthetic-no-open',
    hasSupervisor: () => true,
    prepare: (options) => {
      prepared++;
      assert.deepEqual(options, {
        root: '/synthetic-no-open',
        apply: true,
        ackCurrentFilesystemAuthority: true,
        ackCurrentRuntimeAuthority: true,
        review,
        ackExpiredExport: true,
      });

      return {
        execute: () => {
          executed++;

          return { outcome: 'synthetic-cli-wiring-only' };
        },
      };
    },
    log: () => {},
  });
  assert.equal(exit, 0);
  assert.equal(prepared, 1);
  assert.equal(executed, 1);
  for (const ackCurrentRuntimeAuthority of ['true', 1, null]) {
    await assert.rejects(
      prepareAf1327ExportContinuation({ ackCurrentFilesystemAuthority: true, ackCurrentRuntimeAuthority }),
      { message: 'EXPORT_CONTINUATION_ARGUMENTS' },
    );
  }
  await assert.rejects(
    prepareAf1327ExportContinuation({
      ackCurrentFilesystemAuthority: false,
      ackCurrentRuntimeAuthority: true,
    }),
    { message: 'EXPORT_CONTINUATION_ARGUMENTS' },
  );
});

async function genuineRuntimeFixture(t) {
  const s = await expiredExportContinuationFixture(t, { ledgerPayloadBytes: 2 * MIB, expireExportAtAge: 0 }),
    path = join(s.root, 'scripts/deploy-compensate-af1327-export-continuation.mjs');
  let code = fs.readFileSync(path, 'utf8');
  const production = fs.readFileSync(routePath, 'utf8');
  for (const [name, replacement] of [
    ['EXPIRED_EXPORT_CORE_NAMES', declaration(production, 'EXPIRED_EXPORT_CORE_NAMES')],
    ['AF1327_PHYSICAL_STORE_BYTES', 'Object.freeze(' + JSON.stringify(s.manifestSizes()) + ')'],
  ]) {
    const original = declaration(code, name),
      index = code.indexOf(original);
    assert.equal(code.indexOf(original, index + original.length), -1);
    const before = code;
    code = before.slice(0, index) + replacement + before.slice(index + original.length);
    assert.equal(code.slice(0, index), before.slice(0, index));
    assert.equal(
      code.slice(index + replacement.length),
      before.slice(index + original.length),
      'only disposable DATA initializer changes, no predicate rewrite',
    );
  }
  fs.writeFileSync(path, code);
  const continuation = await import(pathToFileURL(path).href + '?independent-current-runtime');
  assert.deepEqual(
    continuation.EXPIRED_EXPORT_CORE_NAMES,
    EXPIRED_EXPORT_CORE_NAMES,
    'production partial names are unrebased',
  );
  s.kernel.physicalProgram = continuation.AF1327_PHYSICAL_PROOF_PROGRAM;
  const historical = Object.fromEntries(s.f.containers().map((c) => [role(c), structuredClone(c)]));
  for (const [index, name] of runtimeRoles.entries()) {
    const c = s.f.containers().find((c) => role(c) === name);
    c.State.StartedAt = new Date(Date.parse(c.State.StartedAt) + 60000).toISOString();
    c.State.Pid = 20000 + index;
  }
  const current = Object.fromEntries(s.f.containers().map((c) => [role(c), structuredClone(c)]));
  for (const name of runtimeRoles) {
    const { State: oldState, ...oldControl } = historical[name],
      { State: newState, ...newControl } = current[name];
    assert.deepEqual(
      newControl,
      oldControl,
      'all immutable ' + name + ' controls preserved before first check',
    );
    assert.notEqual(newState.StartedAt, oldState.StartedAt);
    assert.ok(newState.Pid > 0);
    assert.equal(newState.Running, true);
  }
  for (const name of strictRoles) {
    assert.deepEqual(current[name], historical[name], name + ' full historical state remains strict');
  }

  return { ...s, continuation, historical, currentRuntime: current };
}

test(
  'genuine runtime admission rejects controls JWT strict old roles and post-review epoch drift without execute',
  { timeout: 240000 },
  async (t) => {
    const executionMarker = join(evidence, 'one-small-coordinator-execution.json'),
      markerBefore = fs.existsSync(executionMarker) ? fs.readFileSync(executionMarker) : null;
    const s = await genuineRuntimeFixture(t),
      child = join(s.original, s.continuation.EXPORT_CONTINUATION_AF1327_CHILD);
    const rawNames = [
        'supervisor.json',
        'forward-ready-worker-af1327/adoption.json',
        'compensate-published-old-af1327/adoption.json',
      ],
      rawBefore = Object.fromEntries(rawNames.map((name) => [name, fs.readFileSync(join(s.original, name))]));
    const observeFilesystem = ({ root }) => observeAf1327CurrentFilesystem({ root, readVolume: () => UUID });
    const options = (extra) =>
      s.continuationOptions({
        ackCurrentFilesystemAuthority: true,
        ackCurrentRuntimeAuthority: true,
        observeFilesystem,
        ...extra,
      });
    const noLifecycleSince = (at) => {
      assert.deepEqual(mutations(s.calls.slice(at)), [], 'rejected authority must dispatch no lifecycle');
      assert.equal(fs.existsSync(child), false);
      assert.equal(s.f.locked(), true);
      s.preserve();
    };
    t.diagnostic(
      JSON.stringify({
        kind: 'genuine-runtime-changes-before-first-check',
        roles: runtimeRoles,
        allFourStartedAtAndPidChanged: true,
        strictRolesUntouched: strictRoles,
        rawHistoricalReceiptsRewritten: false,
        privateEnvDisclosed: false,
      }),
    );
    for (const acknowledged of [undefined, false]) {
      await t.test('missing or false runtime ack ' + String(acknowledged), async () => {
        const at = s.calls.length;
        await assert.rejects(
          s.continuation.prepareAf1327ExportContinuation(
            options({ ackCurrentRuntimeAuthority: acknowledged }),
          ),
          { message: 'EXPORT_CONTINUATION_RUNTIME_ACK_REQUIRED' },
        );
        noLifecycleSince(at);
      });
    }
    const wrongControls = [
      [
        'ID',
        (c) => {
          s.hooks.afterTransport = (args, text) => {
            if (
              args[0] !== 'container' ||
              args[1] !== 'inspect' ||
              args.length !== 10 ||
              !args.includes(c.Id)
            ) {
              return text;
            }

            const rows = JSON.parse(text),
              worker = rows.find((row) => role(row) === 'worker');
            assert.equal(worker.Id, c.Id);
            worker.Id = sha('wrong genuine id');

            return JSON.stringify(rows);
          };
        },
      ],
      [
        'image',
        (c) => {
          c.Image = 'sha256:' + sha('wrong genuine image');
        },
      ],
      [
        'Created',
        (c) => {
          c.Created = new Date(Date.parse(c.Created) + 1).toISOString();
        },
      ],
      [
        'Env',
        (c) => {
          c.Config.Env.push('UNEXPECTED_SYNTHETIC_ENV=wrong');
        },
      ],
      [
        'JWT Env',
        (_c, containers) => {
          const api = containers.find((c) => role(c) === 'api'),
            index = api.Config.Env.findIndex((value) => value.startsWith('SCAN_JWT_SECRET='));
          assert.notEqual(index, -1, 'genuine API has the JWT contract');
          const replacement =
            'SCAN_JWT_SECRET=' + (api.Config.Env[index].endsWith('a') ? 'b' : 'a').repeat(96);
          assert.notEqual(api.Config.Env[index], replacement);
          api.Config.Env[index] = replacement;
        },
      ],
      [
        'control',
        (c) => {
          c.HostConfig.ReadonlyRootfs = !c.HostConfig.ReadonlyRootfs;
        },
      ],
      [
        'role',
        (c) => {
          c.Config.Labels['com.docker.compose.service'] = 'other-worker';
        },
      ],
      [
        'future epoch',
        (c) => {
          c.State.StartedAt = '9999-01-01T00:00:00.000000000Z';
        },
      ],
      [
        'nonpositive PID',
        (c) => {
          c.State.Pid = 0;
        },
      ],
      ...strictRoles.map((name) => [
        'strict ' + name + ' historical epoch',
        (_c, containers) => {
          containers.find((c) => role(c) === name).State.StartedAt = '2026-11-01T00:00:00.000000000Z';
        },
      ]),
    ];
    for (const [name, mutate] of wrongControls) {
      await t.test('actual full-validator refusal ' + name, async () => {
        const containers = s.f.containers(),
          saved = containers.map((c) => structuredClone(c)),
          worker = containers.find((c) => role(c) === 'worker'),
          at = s.calls.length;
        let guard;
        try {
          mutate(worker, containers);
          await assert.rejects(s.continuation.prepareAf1327ExportContinuation(options()), (error) => {
            guard = s.continuation.exportContinuationDiagnostic(error).code;

            if (name === 'ID') {
              return error.message === 'COMPENSATION_OLD_ID_IMAGE';
            }

            if (['Env', 'JWT Env'].includes(name)) {
              return (
                error.message ===
                'Isolated container command, credentials, entrypoint or image identity drift.'
              );
            }

            return (
              /^(COMPENSATION_|EXPORT_CONTINUATION_)/.test(error.message) ||
              [
                'PUBLIC LLM integration refused; details withheld.',
                'Isolated qualification stand refused unsafe configuration or namespace collision.',
              ].includes(error.message)
            );
          });
          noLifecycleSince(at);
          t.diagnostic(
            JSON.stringify({ kind: 'genuine-runtime-negative', case: name, guard, noLifecycle: true }),
          );
        } finally {
          s.hooks.afterTransport = null;
          for (let index = 0; index < containers.length; index++) {
            for (const key of Object.keys(containers[index])) {
              delete containers[index][key];
            }
            Object.assign(containers[index], saved[index]);
          }
        }
      });
    }
    const plan = await s.continuation.prepareAf1327ExportContinuation(options()),
      authority = plan.authority.runtimeAuthority;
    assert.equal(authority.mode, 'new-current-runtime');
    assert.equal(authority.historicalRuntimeContinuity, 'unverified');
    assert.deepEqual(authority.roles, runtimeRoles);
    assert.equal(authority.epochs.length, 4);
    for (const row of authority.epochs) {
      assert.deepEqual(row.current, rawProcess(s.currentRuntime[row.role]));
      assert.deepEqual(row.historical, rawProcess(s.historical[row.role]));
      assert.notDeepEqual(row.current, row.historical);
    }
    assert.deepEqual(
      authority.rawReceipts,
      Object.fromEntries(
        Object.entries(rawBefore).map(([name, bytes], index) => [
          ['originalSupervisorSha256', 'forwardAdoptionSha256', 'failedAdoptionSha256'][index],
          sha(bytes),
        ]),
      ),
    );
    assert.notEqual(
      plan.summary.review,
      read(join(s.oldChild, 'adoption.json')).review,
      'new current runtime cannot reuse old consumed review',
    );
    s.f.acquireSupervisor();
    await t.test('post-review runtime epoch drift binds new token before lifecycle', async () => {
      const worker = s.f.containers().find((c) => role(c) === 'worker'),
        before = worker.State.StartedAt,
        at = s.calls.length;
      worker.State.StartedAt = new Date(Date.parse(before) + 1).toISOString();
      try {
        await assert.rejects(
          s.continuation.prepareAf1327ExportContinuation(
            options({ apply: true, review: plan.summary.review, ackExpiredExport: true }),
          ),
          { message: 'COMPENSATION_REVIEW_MISMATCH' },
        );
        noLifecycleSince(at);
      } finally {
        worker.State.StartedAt = before;
      }
    });
    for (const name of rawNames) {
      assert.deepEqual(fs.readFileSync(join(s.original, name)), rawBefore[name]);
    }
    s.preserve();
    s.inspectPreserved();
    s.f.verifyStores();

    if (markerBefore === null) {
      assert.equal(
        fs.existsSync(executionMarker),
        false,
        'admission-only test cannot consume an execution marker',
      );
    } else {
      assert.deepEqual(
        fs.readFileSync(executionMarker),
        markerBefore,
        'prior sole execution marker stays immutable',
      );
    }
  },
);

test(
  'coordinator genuine changed-four-runtime adoption restores exact OLD API web and archives last once',
  { timeout: 330000 },
  async (t) => {
    const startedAt = new Date().toISOString(),
      sourceSha256 = sha(fs.readFileSync(routePath)),
      s = await genuineRuntimeFixture(t),
      child = join(s.original, s.continuation.EXPORT_CONTINUATION_AF1327_CHILD);
    const offset = s.calls.length,
      rawNames = [
        'supervisor.json',
        'forward-ready-worker-af1327/adoption.json',
        'compensate-published-old-af1327/adoption.json',
      ],
      rawBefore = Object.fromEntries(rawNames.map((name) => [name, fs.readFileSync(join(s.original, name))]));
    const observeFilesystem = ({ root }) => observeAf1327CurrentFilesystem({ root, readVolume: () => UUID });
    const options = (extra) =>
      s.continuationOptions({
        ackCurrentFilesystemAuthority: true,
        ackCurrentRuntimeAuthority: true,
        observeFilesystem,
        ...extra,
      });
    const plan = await s.continuation.prepareAf1327ExportContinuation(options()),
      authority = plan.authority.runtimeAuthority;
    assert.equal(authority.mode, 'new-current-runtime');
    assert.equal(authority.historicalRuntimeContinuity, 'unverified');
    assert.deepEqual(authority.roles, runtimeRoles);
    assert.equal(authority.epochs.length, 4);
    for (const row of authority.epochs) {
      assert.deepEqual(row.current, rawProcess(s.currentRuntime[row.role]));
      assert.deepEqual(row.historical, rawProcess(s.historical[row.role]));
      assert.notDeepEqual(row.current, row.historical);
    }
    assert.deepEqual(
      authority.rawReceipts,
      Object.fromEntries(
        Object.entries(rawBefore).map(([name, bytes], index) => [
          ['originalSupervisorSha256', 'forwardAdoptionSha256', 'failedAdoptionSha256'][index],
          sha(bytes),
        ]),
      ),
    );
    assert.notEqual(
      plan.summary.review,
      read(join(s.oldChild, 'adoption.json')).review,
      'new current runtime cannot reuse old consumed review',
    );
    s.f.acquireSupervisor();
    const phases = [],
      phaseTimes = [];
    let guardInode, apply;
    const checkpoint = (phase) => {
      phases.push(phase);
      const row = { phase, observedAtUtc: new Date().toISOString(), virtualAtMs: s.kernel.elapsedMs };
      phaseTimes.push(row);
      fs.appendFileSync(join(evidence, 'checkpoints.jsonl'), JSON.stringify(row) + '\n', { mode: 0o600 });
      s.preserve();

      if (phase === 'terminal-guard-created') {
        guardInode = fs.lstatSync(join(s.f.stand, COMPENSATION_AF1327_GUARD)).ino;
      }

      if (
        [
          'terminal-guard-created',
          'completion-written',
          'operation-archived',
          'before-guard-archive',
        ].includes(phase)
      ) {
        assert.throws(() => acquireLock(s.root), /locked\/HOLD/);
      }
    };
    apply = await s.continuation.prepareAf1327ExportContinuation(
      options({ apply: true, review: plan.summary.review, ackExpiredExport: true, checkpoint }),
    );
    fs.writeFileSync(
      join(evidence, 'one-small-coordinator-execution.json'),
      JSON.stringify({
        startedAt: new Date().toISOString(),
        sourceSha256,
        sizes: s.manifestSizes(),
        changedRuntimeRoles: runtimeRoles,
        changedBeforeFirstCheck: true,
      }),
      { flag: 'wx', mode: 0o600 },
    );
    fs.writeFileSync(join(evidence, 'checkpoints.jsonl'), '', { flag: 'wx', mode: 0o600 });
    const executionOffset = s.calls.length;
    let result;
    try {
      result = await apply.execute();
      fs.writeFileSync(join(evidence, 'execute-result.json'), JSON.stringify(result, null, 2) + '\n', {
        flag: 'wx',
        mode: 0o600,
      });
    } catch (error) {
      fs.writeFileSync(
        join(evidence, 'execute-failure.json'),
        JSON.stringify(
          {
            atUtc: new Date().toISOString(),
            diagnostic: s.continuation.exportContinuationDiagnostic(error),
            phases,
          },
          null,
          2,
        ) + '\n',
        { flag: 'wx', mode: 0o600 },
      );
      throw error;
    }
    assert.equal(result.outcome, 'old-restored-terminalized');
    assert.equal(result.subtype, 'CVE_EXPIRED_DEGRADED');
    assert.equal(result.cveReady, false);
    assert.equal(result.publication, false);
    assert.equal(result.globalReadOnly, false);
    assert.equal(result.locksArchived, true);
    assert.equal(result.hold, false);
    for (const receipt of [
      result,
      read(join(child, 'compensated.json')),
      read(join(child, 'degraded-availability.json')),
    ]) {
      assert.equal(receipt.runtimeAuthority, 'new-current-runtime');
      assert.equal(receipt.historicalRuntimeContinuity, 'unverified');
      assert.deepEqual(receipt.currentRuntimeEpochs, authority.epochs);
      assert.equal(receipt.filesystemAuthority, 'new-current-filesystem');
      assert.equal(receipt.historicalFilesystemContinuity, 'unverified');
      assert.equal(receipt.currentVolumeUUID, UUID);
    }
    const adopted = read(join(child, 'adoption.json'));
    assert.deepEqual(adopted.runtimeAuthority, authority);
    assert.equal(adopted.review, plan.summary.review);
    assert.equal(
      JSON.stringify(authority).includes('Env'),
      false,
      'no Env value or hash is serialized in runtime authority',
    );
    assert.equal(phases.at(-1), 'guard-archived');
    assert.equal(s.f.locked(), false);
    assert.equal(fs.lstatSync(join(s.original, 'operation.lock')).isDirectory(), true);
    assert.equal(
      fs.lstatSync(
        join(s.f.stand, 'exact-recovery-compensations', 'adapter-export-1116-' + s.audit, 'operation.lock'),
      ).ino,
      guardInode,
      'terminal guard inode is archived last',
    );
    const actions = s.calls.slice(executionOffset),
      protectedIds = runtimeRoles.map((name) => s.currentRuntime[name].Id);
    assert.deepEqual(
      mutations(actions).filter((args) => args.some((value) => protectedIds.includes(value))),
      [],
      'no worker or gateway start/restart/stop/rm action',
    );
    const oldStarts = actions.filter(
      (args) =>
        args[0] === 'container' &&
        args[1] === 'start' &&
        [s.current.api.Id, s.current.web.Id].includes(args[2]),
    );
    assert.deepEqual(
      oldStarts.map((args) => args[2]),
      [s.current.api.Id, s.current.web.Id],
    );
    for (const [before, after] of [
      ['fresh-equality', 'expired-helper-retired'],
      ['expired-helper-retired', 'api-start-submitted'],
      ['after-api-equality', 'web-start-submitted'],
      ['operation-archived', 'guard-archived'],
    ]) {
      assert.notEqual(phases.indexOf(before), -1);
      assert.ok(phases.indexOf(before) < phases.indexOf(after), before + ' precedes ' + after);
    }
    for (const name of runtimeRoles) {
      assert.deepEqual(
        s.f.containers().find((c) => role(c) === name),
        s.currentRuntime[name],
        name + ' newly adopted current full state stays unchanged',
      );
    }
    assert.equal(s.kernel.physicalExecs.length, 3);
    for (const proof of s.kernel.physicalExecs) {
      assert.equal(proof.status, 0);
      assert.equal(
        proof.bytes,
        Object.values(s.manifestSizes()).reduce((sum, n) => sum + n, 0),
      );
      assert.equal(proof.unclosed, 0);
    }
    const helperTimings = ['fenced', 'before-api', 'after-api'].map((phase) => {
      const receipt = read(join(child, 'helper-' + phase + '-complete.json'));
      assert.equal(receipt.exit, 0);
      assert.equal(receipt.removed, true);
      assert.equal(receipt.namespaceVerified, true);
      assert.equal(receipt.budgetMs, 280000);
      assert.ok(receipt.elapsedMs < 250000);

      return { phase, elapsedMs: receipt.elapsedMs, headroomMs: 280000 - receipt.elapsedMs };
    });
    for (const name of rawNames) {
      assert.deepEqual(fs.readFileSync(join(s.original, name)), rawBefore[name]);
    }
    s.preserve();
    s.inspectPreserved();
    s.f.verifyStores();
    const expired = s.runtime.execute(AF1327_READY_PROGRAM);
    assert.equal(expired.status, 1);
    assert.match(expired.stderr, /Vulnerability DB bundle preflight failed/);
    assert.equal(
      sha(fs.readFileSync(routePath)),
      sourceSha256,
      'source freeze unchanged across actual coordinator',
    );
    const receipt = {
      kind: 'genuine-current-runtime-coordinator',
      startedAt,
      finishedAt: new Date().toISOString(),
      sourceSha256,
      sizes: s.manifestSizes(),
      rolesChangedBeforeFirstCheck: runtimeRoles,
      strictRolesUntouched: strictRoles,
      physicalProofs: 3,
      phases,
      phaseTimes,
      helperTimings,
      totalHelperElapsedMs: helperTimings.reduce((sum, row) => sum + row.elapsedMs, 0),
      minimumHelperHeadroomMs: Math.min(...helperTimings.map((row) => row.headroomMs)),
      engineCalls: s.calls.length - offset,
      operatorNewScans: false,
      operatorProviderCalls: false,
      expiredFullReadyExit: expired.status,
      historicalFilesystemContinuity: 'unverified',
      historicalRuntimeContinuity: 'unverified',
      rawReceiptsUnchanged: true,
      noProtectedPeerLifecycle: true,
      finalHeapUsedBytes: process.memoryUsage().heapUsed,
      maxRSSKiB: process.resourceUsage().maxRSS,
    };
    fs.writeFileSync(join(evidence, 'coordinator-receipt.json'), JSON.stringify(receipt, null, 2) + '\n', {
      flag: 'wx',
      mode: 0o600,
    });
    t.diagnostic(JSON.stringify(receipt));
  },
);

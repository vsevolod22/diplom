// Offline only: temporary receipts + fake Docker callbacks + VM-isolated fake module loader.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import {
  EXACT_FORWARD_AF1327 as INCIDENT,
  FORWARD_AF1327_CHILD,
  FORWARD_AF1327_PREFIX,
  qualifyForwardAf1327Journal,
} from './deploy-forward-af1327.mjs';
import {
  AF1327_DIAGNOSTIC_ENDPOINT,
  AF1327_DIAGNOSTIC_PROGRAM,
  AF1327_WORKER_PROJECTION,
  af1327DiagnosticProgram,
  af1327DiagnosticDocker,
  assertAf1327DiagnosticCommand,
  qualifyAf1327DiagnosticChild,
  parseAf1327Diagnose,
  af1327DiagnoseMain,
  diagnoseAf1327,
} from './deploy-af1327-diagnose.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const ts = createRequire(import.meta.url)('typescript');
const sha = (value) => createHash('sha256').update(value).digest('hex');
const stamp = (s) => [s.dev, s.ino, s.uid, s.mode, s.nlink, s.size, s.mtimeMs, s.ctimeMs];
const limits = {
  compressedLayer: 256 * 1024 ** 2,
  compressedTotal: 768 * 1024 ** 2,
  wireBytes: 800 * 1024 ** 2,
  expandedLayer: 512 * 1024 ** 2,
  expandedTotal: 1024 ** 3,
  scratchBytes: 2 * 1024 ** 3,
  deadlineMs: 180000,
};
const complete = () => ({
  version: 1,
  loader: true,
  moduleStage: 'COMPLETE',
  failure: 'NONE',
  zstdFunction: true,
  policy: true,
  checks: true,
  limits: Object.fromEntries(Object.keys(limits).map((key) => [key, true])),
  resourceEnvelope: true,
  sideEffectBlocked: false,
});
const submitted = (code, index) => ({ seq: index + 1, state: 'submitted', code });
const journal = (codes) =>
  codes
    .flatMap((code, index) =>
      index === codes.length - 1
        ? [submitted(code, index)]
        : [submitted(code, index), { seq: index + 1, state: 'settled', exit: 0 }],
    )
    .map((row) => JSON.stringify(row))
    .join('\n') + '\n';
const childCodes = [
  'PEER_INSPECT_FAILED',
  'CONTAINER_INSPECT_FAILED',
  'CONTAINER_CENSUS_FAILED',
  'CONTAINER_NAME_CENSUS_FAILED',
  'IMAGE_INSPECT_FAILED',
  'NETWORK_CENSUS_FAILED',
  'NETWORK_INSPECT_FAILED',
  'VOLUME_INSPECT_FAILED',
  ...Array(5).fill('VOLUME_CONSUMERS_FAILED'),
  'DOCKER_INFO_FAILED',
  'RETAINED_IMAGE_INSPECT_FAILED',
  'IMAGE_REFERENCE_CENSUS_FAILED',
  'PEER_INSPECT_FAILED',
  'READINESS_INSPECT_FAILED',
  'READINESS_EXEC_FAILED',
];
const mutationCodes = [
  'CANDIDATE_BUILD_FAILED',
  'CANDIDATE_BUILD_FAILED',
  'STOP_DISPATCH_FAILED',
  'STOP_DISPATCH_FAILED',
  'STOP_DISPATCH_FAILED',
  'HELPER_CREATE_FAILED',
  'HELPER_START_FAILED',
  'HELPER_STOP_FAILED',
  'HELPER_REMOVE_FAILED',
  'SERVICE_RESUME_FAILED',
];

function fixture(t, settings = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'af1327-diagnostic-offline-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const state = join(root, '.local-public-images'),
    parent = join(state, 'deploy-adapter-v1'),
    original = join(parent, INCIDENT.audit),
    child = join(original, FORWARD_AF1327_CHILD),
    lock = join(state, '.operation.lock');
  for (const path of [state, parent, original, child, lock, join(root, 'scripts')]) {
    fs.mkdirSync(path, { mode: 0o700 });
  }
  const write = (path, value) =>
    fs.writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value), { mode: 0o600 });
  for (const name of FORWARD_AF1327_PREFIX) {
    if (name === 'snapshots') {
      fs.mkdirSync(join(original, name), { mode: 0o700 });
    } else {
      write(join(original, name), {});
    }
  }
  // Opaque fixture contents must never be needed by the diagnostic. These are not databases.
  write(join(original, 'recipe-old.json'), 'OPAQUE_SYNTHETIC_ENV_CANARY');
  write(join(original, 'recipe-candidate.json'), 'OPAQUE_SYNTHETIC_ENV_CANARY');
  write(join(original, 'snapshots', 'opaque.sqlite'), 'OPAQUE_SYNTHETIC_STORE_CANARY');
  write(join(lock, 'deploy-adapter-owner.json'), {
    version: 2,
    nonce: INCIDENT.audit,
    kind: 'preserving-deployment',
  });
  const supervisorFile = join(state, '.deploy-supervisor-v1.lock');
  write(supervisorFile, '');
  const supervisorStat = fs.lstatSync(supervisorFile),
    supervisor = { dev: supervisorStat.dev, ino: supervisorStat.ino };
  const daemon = 'synthetic-daemon-af1327';
  write(join(original, 'intent.json'), {
    version: 2,
    kind: 'preserving-deployment',
    project: 'dip-public-images',
    nonce: INCIDENT.audit,
    mode: 'app',
    services: INCIDENT.services,
    lifecycle: false,
    source: INCIDENT.source,
    adapter: INCIDENT.adapter,
    backendSource: INCIDENT.backend,
    daemon,
  });
  write(join(original, 'recovery.json'), {
    version: 2,
    project: 'dip-public-images',
    nonce: INCIDENT.audit,
    daemon,
    services: INCIDENT.services,
    interruptedServices: INCIDENT.interruptedServices,
    migration: false,
    historyMigration: 'none',
    historyVersion: 5,
    automaticDatabaseRollback: false,
  });
  write(join(original, 'lease.json'), { version: 2, project: 'dip-public-images', nonce: INCIDENT.audit });
  write(join(original, 'failure-switchservices.json'), INCIDENT.failure);
  write(join(original, 'start-worker-complete.json'), { role: 'worker', ...INCIDENT.worker });
  write(join(original, 'start-worker-submission.json'), {
    role: 'worker',
    previous: INCIDENT.worker.id,
    image: INCIDENT.worker.image,
    recreate: false,
  });
  write(join(original, 'supervisor.json'), { version: 1, identity: supervisor, session: '1'.repeat(64) });
  const originalText = journal([
    ...mutationCodes,
    ...Array(969).fill('PEER_INSPECT_FAILED'),
    'READINESS_EXEC_FAILED',
  ]);
  assert.equal(originalText.split('\n').length - 1, 1959);
  write(join(original, 'engine.jsonl'), originalText);
  write(join(child, 'engine.jsonl'), journal(childCodes));
  write(join(child, 'failure.json'), { version: 1, phase: 'qualified', ...INCIDENT.failure });
  const worker = {
    role: 'worker',
    Id: INCIDENT.worker.id,
    Image: INCIDENT.worker.image,
    Created: '2026-11-10T00:00:00Z',
    Name: '/dip-public-images-worker-1',
    Path: 'docker-entrypoint.sh',
    Args: ['node', '--import', 'tsx', 'src/worker/public-image-worker.main.ts'],
    Config: {
      WorkingDir: '/app/server/api',
      User: '65532:65532',
      Labels: {
        'com.docker.compose.project': 'dip-public-images',
        'com.docker.compose.service': 'worker',
        'org.diplom.public-image-stand': 'v1',
      },
    },
    HostConfig: {
      Memory: 4294967296,
      MemorySwap: 4294967296,
      NanoCpus: 1000000000,
      PidsLimit: 128,
      ReadonlyRootfs: true,
    },
    Mounts: [{ Destination: '/data', Type: 'volume' }],
    AppArmorProfile: '',
    ProcessLabel: '',
    MountLabel: '',
    process: [INCIDENT.worker.startedAt, '0001-01-01T00:00:00Z', true, 'running', 1234, 0, 0],
    NetworkSettings: { Networks: {} },
  };
  const codeNames = ['deploy-forward-af1327.mjs', 'deploy-forward-af1327-cli.mjs', 'deploy-adapter.mjs'];
  for (const name of codeNames) {
    fs.copyFileSync(join(ROOT, 'scripts', name), join(root, 'scripts', name));
  }
  const lockStat = fs.lstatSync(lock),
    owner = join(lock, 'deploy-adapter-owner.json');
  const authority = {
    version: 1,
    kind: 'exact-forward-ready-worker-af1327',
    audit: INCIDENT.audit,
    originalSource: INCIDENT.source,
    originalAdapter: INCIDENT.adapter,
    backendSource: INCIDENT.backend,
    source: INCIDENT.source,
    journal: qualifyForwardAf1327Journal(originalText),
    failure: INCIDENT.failure,
    supervisor,
    lock: {
      dev: lockStat.dev,
      ino: lockStat.ino,
      owner: { stamp: stamp(fs.lstatSync(owner)), sha256: sha(fs.readFileSync(owner)) },
    },
    code: codeNames.slice(0, 2).map((name) => sha(fs.readFileSync(join(root, 'scripts', name)))),
    qualifiedAdapter: sha(fs.readFileSync(join(root, 'scripts', codeNames[2]))),
    current: {
      containers: [
        worker,
        ...[
          'api',
          'web',
          'egress',
          'llm-egress',
          'openai-egress',
          'auth-volume-init',
          'scan-volume-init',
        ].map((role) => ({ role })),
      ],
    },
  };
  write(join(child, 'adoption.json'), {
    ...authority,
    review: sha(JSON.stringify(authority)),
    newSupervisorSession: '2'.repeat(64),
  });
  const events = [];
  let inspected = 0;
  const run = async (args, options) => {
    assertAf1327DiagnosticCommand(args);
    events.push([...args]);
    assert.equal(options.root, root);
    assert.equal(options.env.HOME, '/synthetic-diagnostic-home');
    assert.ok(options.timeout > 0 && options.timeout <= 15000);
    assert.deepEqual(
      Object.keys(options.env).sort(),
      args[0] === 'context'
        ? ['COMPOSE_DISABLE_ENV_FILE', 'HOME', 'PATH']
        : ['COMPOSE_DISABLE_ENV_FILE', 'DOCKER_HOST', 'HOME', 'PATH'],
    );

    if (args[0] !== 'context') {
      assert.equal(options.env.DOCKER_HOST, AF1327_DIAGNOSTIC_ENDPOINT);
    }

    let text;

    if (args[0] === 'context') {
      text = JSON.stringify(settings.endpoint ?? AF1327_DIAGNOSTIC_ENDPOINT);
    } else if (args[0] === 'info') {
      text = JSON.stringify({ id: settings.daemon ?? daemon });
    } else if (args[1] === 'inspect') {
      const projected = structuredClone(worker);
      projected.Config.__diagnoseEnd = null;
      projected.processSafe = true;
      inspected++;
      settings.inspect?.(projected, inspected);
      text = JSON.stringify(projected);
    } else {
      assert.deepEqual(args.slice(0, -1), [
        'container',
        'exec',
        INCIDENT.worker.id,
        'node',
        '--import',
        'tsx',
        '--input-type=module',
        '-e',
      ]);
      assert.equal(args.at(-1), AF1327_DIAGNOSTIC_PROGRAM);
      settings.duringExec?.({ root, original, child, lock, write });

      if (settings.failure) {
        return { text: null, stdoutBytes: 0, stderrBytes: 416, failure: settings.failure };
      }

      text = settings.output ?? JSON.stringify(complete()) + '\n';
    }

    return { text, stdoutBytes: Buffer.byteLength(text), stderrBytes: 0, failure: null };
  };
  const inspectSupervisor = () => {
    const s = fs.lstatSync(supervisorFile);

    return { dev: s.dev, ino: s.ino };
  };
  const call = () =>
    diagnoseAf1327({
      root,
      home: '/synthetic-diagnostic-home',
      run,
      inspectSupervisor,
      now: settings.now ?? (() => 0),
    });
  const bytesBefore = [
    join(original, 'engine.jsonl'),
    join(child, 'engine.jsonl'),
    join(child, 'adoption.json'),
    join(child, 'failure.json'),
    owner,
  ].map((path) => [path, fs.readFileSync(path)]);
  const unchanged = () => {
    for (const [path, bytes] of bytesBefore) {
      assert.deepEqual(fs.readFileSync(path), bytes);
    }
  };

  return { root, original, child, lock, write, call, events, worker, unchanged };
}

function extractedRuntime() {
  const path = join(ROOT, 'server/api/src/worker/worker-runtime.ts'),
    text = fs.readFileSync(path, 'utf8');
  const ast = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const fn = ast.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === 'publicResourceEnvelope',
  );
  assert.ok(fn);

  return ts.transpileModule(fn.getText(ast).replace(/^export\s+/, ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
}

const runtimeSource = extractedRuntime();
async function syntheticProgram(settings = {}) {
  const output = [],
    imports = [],
    calls = { forbiddenOriginal: 0, resourceReads: 0, scratchReads: 0, workerCalls: 0 };
  const forbidden = () => {
    calls.forbiddenOriginal++;
    throw Error('SYNTHETIC_ORIGINAL_SIDE_EFFECT');
  };
  const modules = {};
  for (const name of [
    'node:net',
    'node:tls',
    'node:http',
    'node:https',
    'node:http2',
    'node:dgram',
    'node:dns',
    'node:dns/promises',
    'node:child_process',
    'node:worker_threads',
  ]) {
    class Socket {}
    Socket.prototype.connect = forbidden;
    class Resolver {}
    Resolver.prototype.resolveCaa = forbidden;
    modules[name] = {
      default: {
        connect: forbidden,
        request: forbidden,
        lookup: forbidden,
        resolve: forbidden,
        spawn: forbidden,
        createServer: forbidden,
        Socket,
        Resolver,
        Worker: forbidden,
      },
    };
  }
  const kernel = {
    'memory.max': '4294967296',
    'memory.swap.max': '0',
    'cpu.max': '100000 100000',
    'pids.max': '128',
  };
  const filesystem = {
    constants: fs.constants,
    readFileSync: (path) => {
      assert.ok(path.startsWith('/sys/fs/cgroup/'));
      calls.resourceReads++;

      if (settings.readFailure) {
        throw Error('SYNTHETIC_PRIVATE_RESOURCE_ERROR');
      }

      return kernel[path.slice('/sys/fs/cgroup/'.length)];
    },
    lstatSync: (path) => {
      assert.equal(path, '/tmp/trivy');
      calls.scratchReads++;

      return { isDirectory: () => true, isSymbolicLink: () => false };
    },
    statfsSync: (path) => {
      assert.equal(path, '/tmp/trivy');
      calls.scratchReads++;

      return { type: 0x01021994, blocks: (2304 * 1024 ** 2) / 4096, bsize: 4096 };
    },
    openSync: forbidden,
    readFile: forbidden,
    open: forbidden,
    writeFileSync: forbidden,
    createReadStream: forbidden,
  };
  const promises = { open: forbidden, readFile: forbidden, writeFile: forbidden };
  modules['node:fs'] = { default: filesystem };
  modules['node:fs/promises'] = { default: promises };
  modules['node:path'] = { resolve: (path) => posix.resolve('/app/server/api', path) };
  modules['node:url'] = { fileURLToPath };
  modules['node:zlib'] = { createZstdDecompress() {} };
  modules['./src/oci/public-image-policy.ts'] = {
    PUBLIC_IMAGE_RESOURCE_POLICY: 'public-hub-resources-v2',
    PUBLIC_IMAGE_CHECKS_VERSION: 'trivy-0.69.3-public-archive-v2',
    PUBLIC_IMAGE_LIMITS: { ...limits, ...settings.limits },
  };

  if (settings.noZstd) {
    modules['node:zlib'] = {};
  }

  const context = vm.createContext({
    URL,
    PUBLIC_IMAGE_LIMITS: limits,
    console: { log: forbidden, error: forbidden },
    process: {
      stdout: {
        write: (text) => {
          output.push(text);

          return true;
        },
      },
      stderr: { write: forbidden },
      dlopen: forbidden,
      kill: forbidden,
      chdir: forbidden,
    },
  });
  new vm.Script(runtimeSource).runInContext(context, { timeout: 1000 });
  modules['node:module'] = {
    syncBuiltinESMExports() {
      context.readFileSync = filesystem.readFileSync;
      context.lstatSync = filesystem.lstatSync;
      context.statfsSync = filesystem.statfsSync;
    },
  };
  const actualEnvelope = new vm.Script('publicResourceEnvelope').runInContext(context);
  modules['./src/worker/worker-runtime.ts'] = {
    publicResourceEnvelope: () => {
      calls.workerCalls++;

      return settings.envelopeFalse ? false : actualEnvelope();
    },
    runWorker: forbidden,
    chainReady: forbidden,
    ScanLedger: forbidden,
  };
  context.__load = async (specifier) => {
    imports.push(specifier);
    assert.ok(Object.hasOwn(modules, specifier), 'fixed imports only: ' + specifier);

    if (settings.throwImport === specifier) {
      throw Error('SYNTHETIC_PRIVATE_IMPORT_ERROR');
    }

    if (specifier === './src/worker/worker-runtime.ts' && settings.attempt) {
      settings.attempt({ modules, filesystem, promises, context });
    }

    return modules[specifier];
  };
  await new vm.Script('(' + af1327DiagnosticProgram.toString() + ')(__load)').runInContext(context, {
    timeout: 1000,
  });
  assert.equal(output.length, 1);
  assert.equal(calls.forbiddenOriginal, 0, 'guards must reject before original I/O');
  assert.equal(output.join('').includes('PRIVATE'), false);

  return { value: JSON.parse(output[0]), calls, imports };
}

test('default/help/parser are inert; only the explicit readonly marker is accepted; errors never escape raw', async () => {
  assert.deepEqual(parseAf1327Diagnose([]), { help: true });
  assert.deepEqual(parseAf1327Diagnose(['--check-readonly']), { checkReadonly: true });
  for (const argv of [
    ['check'],
    ['continue'],
    ['--apply'],
    ['--check-readonly', '--check-readonly'],
    ['--check-readonly', '--audit', INCIDENT.audit],
    ['--check-readonly', '--command', 'anything'],
  ]) {
    assert.throws(() => parseAf1327Diagnose(argv));
  }
  const logs = [],
    diagnose = () => assert.fail('inert invocation must not access files/runtime');
  assert.equal(await af1327DiagnoseMain([], { diagnose, log: (text) => logs.push(text) }), 0);
  assert.equal(await af1327DiagnoseMain(['--help'], { diagnose, log: (text) => logs.push(text) }), 0);
  assert.equal(await af1327DiagnoseMain(['continue'], { diagnose, log: (text) => logs.push(text) }), 1);
  assert.equal(
    await af1327DiagnoseMain(['--check-readonly'], {
      diagnose: () => {
        throw Error('PRIVATE_CANARY');
      },
      log: (text) => logs.push(text),
    }),
    1,
  );
  assert.equal(logs.join('').includes('PRIVATE_CANARY'), false);
});

test('the exact embedded program parses without executing imports or tsx', () => {
  const result = spawnSync(process.execPath, ['--check', '--input-type=module'], {
    input: AF1327_DIAGNOSTIC_PROGRAM,
    encoding: 'utf8',
    env: { PATH: '/usr/bin:/bin' },
    timeout: 5000,
    maxBuffer: 4096,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});

test('actual serialized program + actual extracted resource predicate: synthetic defaults only, no worker/chain/store/scan calls', async () => {
  const result = await syntheticProgram();
  assert.deepEqual(result.value, complete());
  assert.equal(result.calls.resourceReads, 4);
  assert.equal(result.calls.scratchReads, 2);
  assert.equal(result.calls.workerCalls, 1);
  assert.deepEqual(result.imports.slice(-3), [
    'node:zlib',
    './src/oci/public-image-policy.ts',
    './src/worker/worker-runtime.ts',
  ]);
});

test('module stages, missing zstd, individual limits and resource READ_FAILED remain finite', async (t) => {
  for (const [specifier, stage] of [
    ['node:net', 'GUARD_INSTALL_FAILED'],
    ['node:zlib', 'ZLIB_IMPORT_FAILED'],
    ['./src/oci/public-image-policy.ts', 'POLICY_IMPORT_FAILED'],
    ['./src/worker/worker-runtime.ts', 'WORKER_IMPORT_FAILED'],
  ]) {
    await t.test(stage, async () => {
      const result = await syntheticProgram({ throwImport: specifier });
      assert.equal(result.value.moduleStage, stage);
      assert.equal(result.calls.workerCalls, 0);
    });
  }
  await t.test('missing zstd', async () =>
    assert.equal((await syntheticProgram({ noZstd: true })).value.zstdFunction, false),
  );
  for (const key of Object.keys(limits)) {
    await t.test('limit ' + key, async () =>
      assert.equal((await syntheticProgram({ limits: { [key]: limits[key] - 1 } })).value.limits[key], false),
    );
  }
  await t.test('false envelope', async () =>
    assert.equal((await syntheticProgram({ envelopeFalse: true })).value.resourceEnvelope, false),
  );
  await t.test('read failure', async () =>
    assert.equal((await syntheticProgram({ readFailure: true })).value.resourceEnvelope, 'READ_FAILED'),
  );
});

test('network/provider/subprocess/store/native/write attempts are blocked BEFORE originals, with no real endpoints', async (t) => {
  const attempts = {
    tcp: ({ modules }) => modules['node:net'].default.connect(),
    tls: ({ modules }) => modules['node:tls'].default.connect(),
    http: ({ modules }) => modules['node:http'].default.request(),
    https: ({ modules }) => modules['node:https'].default.request(),
    http2: ({ modules }) => modules['node:http2'].default.connect(),
    dns: ({ modules }) => modules['node:dns'].default.lookup(),
    dnsPromise: ({ modules }) => modules['node:dns/promises'].default.resolve(),
    udp: ({ modules }) => modules['node:dgram'].default.connect(),
    socketPrototype: ({ modules }) => new modules['node:net'].default.Socket().connect(),
    resolverPrototype: ({ modules }) => new modules['node:dns/promises'].default.Resolver().resolveCaa(),
    thread: ({ modules }) => new modules['node:worker_threads'].default.Worker(),
    scannerSubprocess: ({ modules }) => modules['node:child_process'].default.spawn(),
    ledgerOpen: ({ filesystem }) => filesystem.openSync('/data/ledger.sqlite', 'r'),
    secretRead: ({ filesystem }) => filesystem.readFileSync('/run/secrets/key'),
    releaseRead: ({ promises }) => promises.readFile('/opt/release/descriptor.json'),
    fileDescriptorRead: ({ filesystem }) => filesystem.readFileSync(9),
    sourceWrite: ({ filesystem }) => filesystem.openSync('/app/server/api/src/example.ts', 'w'),
    write: ({ promises }) => promises.writeFile('/data/ledger.sqlite', 'x'),
    native: ({ context }) => context.process.dlopen(),
    fetch: ({ context }) => context.fetch(),
    logs: ({ context }) => context.console.log('PRIVATE_CANARY'),
    stdout: ({ context }) => context.process.stdout.write('PRIVATE_CANARY'),
  };
  for (const [name, attempt] of Object.entries(attempts)) {
    await t.test(name, async () => {
      const result = await syntheticProgram({ attempt });
      assert.equal(result.value.moduleStage, 'WORKER_IMPORT_FAILED');
      assert.equal(result.value.sideEffectBlocked, true);
      assert.equal(result.calls.workerCalls, 0);
    });
  }
});

test('child journal accepts only 18 settled reads + pending readonly19, never repaired or mutated', () => {
  assert.equal(qualifyAf1327DiagnosticChild(journal(childCodes)).pending.settlementUnknown, true);
  for (const text of [
    journal(childCodes) + '{}\n',
    journal(childCodes).replace('READINESS_EXEC_FAILED', 'SERVICE_RESUME_FAILED'),
    journal(childCodes).replace('VOLUME_CONSUMERS_FAILED', 'HELPER_START_FAILED'),
    journal(childCodes).replace('"exit":0', '"exit":1'),
    journal(childCodes).replace('"seq":2', '"seq":20'),
    journal(childCodes).slice(0, -1),
  ]) {
    assert.throws(() => qualifyAf1327DiagnosticChild(text));
  }
});

test('callback transport strips raw stderr/errors and allows only exact fixed commands', async () => {
  const args = [
    'container',
    'exec',
    INCIDENT.worker.id,
    'node',
    '--import',
    'tsx',
    '--input-type=module',
    '-e',
    AF1327_DIAGNOSTIC_PROGRAM,
  ];
  const value = await af1327DiagnosticDocker(
    args,
    { root: ROOT, env: { PATH: '/usr/bin:/bin' }, timeout: 1000 },
    (file, argv, options, callback) => {
      assert.equal(file, 'docker');
      assert.deepEqual(argv, args);
      assert.equal(options.maxBuffer, 65536);
      assert.equal(options.timeout, 1000);
      callback(Object.assign(Error('PRIVATE_ERROR'), { code: 1 }), '', 'PRIVATE_STDERR');
    },
  );
  assert.deepEqual(value, { text: null, stdoutBytes: 0, stderrBytes: 14, failure: 'EXIT_NONZERO' });
  assert.equal(JSON.stringify(value).includes('PRIVATE'), false);
  for (const rejected of [
    ['container', 'start', INCIDENT.worker.id],
    ['container', 'exec', 'other', 'node', '-e', 'x'],
    ['container', 'inspect', INCIDENT.worker.id],
    ['context', 'inspect', 'remote'],
    ['image', 'inspect', INCIDENT.worker.image],
    ['logs', INCIDENT.worker.id],
  ]) {
    assert.throws(() => assertAf1327DiagnosticCommand(rejected));
  }
});

test('whole diagnostic: exactly ONE fake exec, context/daemon/control before+after; evidence/lock unchanged, no completion', async (t) => {
  const f = fixture(t);
  const result = await f.call();
  assert.equal(result.observational, true);
  assert.equal(result.hold, true);
  assert.equal(result.retry, false);
  assert.equal(result.lifecycle, false);
  assert.equal(result.originalSettlementUnknown, true);
  assert.equal(result.childSettlementUnknown, true);
  assert.deepEqual(result.diagnostic, complete());
  assert.deepEqual(
    f.events.map((args) => (args[0] === 'container' ? args[1] : args[0])),
    ['context', 'info', 'inspect', 'exec', 'context', 'info', 'inspect'],
  );
  f.unchanged();
  assert.equal(fs.existsSync(join(f.original, 'complete.json')), false);
  assert.deepEqual(fs.readdirSync(f.lock), ['deploy-adapter-owner.json']);
});

test('bootstrap/no-JSON failure is classified without replay; post-checks still run', async (t) => {
  const f = fixture(t, { failure: 'EXIT_NONZERO' });
  const result = await f.call();
  assert.deepEqual(result.diagnostic, {
    version: 1,
    loader: false,
    moduleStage: 'BOOTSTRAP_FAILURE',
    transport: 'EXIT_NONZERO',
  });
  assert.equal(result.stderrBytes, 416);
  assert.equal(f.events.length, 7);
  assert.equal(f.events.filter((args) => args[1] === 'exec').length, 1);
  f.unchanged();
});

test('literal endpoint/context and original daemon refusals prevent exec', async (t) => {
  for (const endpoint of [
    'tcp://127.0.0.1:2375',
    'ssh://remote',
    'unix:///var/run/docker.sock',
    'unix:///Users/other/.docker/run/docker.sock',
  ]) {
    await t.test(endpoint, async (sub) => {
      const f = fixture(sub, { endpoint });
      await assert.rejects(f.call(), /AF1327_LOCAL_ENDPOINT/);
      assert.equal(f.events.length, 1);
      f.unchanged();
    });
  }
  await t.test('daemon', async (sub) => {
    const f = fixture(sub, { daemon: 'foreign-daemon' });
    await assert.rejects(f.call(), /AF1327_DAEMON_DRIFT/);
    assert.equal(f.events.length, 2);
  });
});

test('incident prefix/owner/source/child failure/journal drift refuse before all engine dispatch', async (t) => {
  const changes = {
    extraOriginal: (f) => f.write(join(f.original, 'start-api-submission.json'), {}),
    extraChild: (f) => f.write(join(f.child, 'ready-worker.json'), {}),
    owner: (f) => f.write(join(f.lock, 'deploy-adapter-owner.json'), {}),
    source: (f) => {
      const path = join(f.original, 'intent.json'),
        value = JSON.parse(fs.readFileSync(path));
      value.source = '0'.repeat(64);
      f.write(path, value);
    },
    childFailure: (f) =>
      f.write(join(f.child, 'failure.json'), {
        version: 1,
        phase: 'qualified',
        ...INCIDENT.failure,
        stderrBytes: 415,
      }),
    childMutation: (f) =>
      f.write(
        join(f.child, 'engine.jsonl'),
        journal([...childCodes.slice(0, -1), 'SERVICE_RECREATE_FAILED']),
      ),
    repairedOriginal: (f) =>
      fs.appendFileSync(
        join(f.original, 'engine.jsonl'),
        JSON.stringify({ seq: 980, state: 'settled', exit: 0 }) + '\n',
      ),
  };
  for (const [name, change] of Object.entries(changes)) {
    await t.test(name, async (sub) => {
      const f = fixture(sub);
      change(f);
      await assert.rejects(f.call());
      assert.equal(f.events.length, 0);
    });
  }
});

test('worker identity/image/epoch/control/unsafe state are bound to adoption before exec', async (t) => {
  const changes = {
    id: (value) => (value.Id = '0'.repeat(64)),
    image: (value) => (value.Image = 'sha256:' + '0'.repeat(64)),
    epoch: (value) => (value.process[0] = '2026-01-01T00:00:00Z'),
    control: (value) => (value.HostConfig.Memory = 1),
    owner: (value) => (value.Config.Labels['com.docker.compose.project'] = 'foreign'),
    unsafe: (value) => (value.processSafe = false),
    environment: (value) => (value.Config.Env = ['PRIVATE_CANARY']),
  };
  for (const [name, change] of Object.entries(changes)) {
    await t.test(name, async (sub) => {
      const f = fixture(sub, { inspect: change });
      await assert.rejects(f.call());
      assert.equal(f.events.filter((args) => args[1] === 'exec').length, 0);
      f.unchanged();
    });
  }
});

test('post-exec drift or evidence mutation HOLDS; no retry or sanitized success', async (t) => {
  await t.test('worker changed after exec', async (sub) => {
    const f = fixture(sub, {
      inspect: (value, index) => {
        if (index === 2) {
          value.process[4]++;
        }
      },
    });
    await assert.rejects(f.call(), /AF1327_WORKER_DRIFT/);
    assert.equal(f.events.filter((args) => args[1] === 'exec').length, 1);
    f.unchanged();
  });
  await t.test('child changes during exec', async (sub) => {
    const f = fixture(sub, { duringExec: ({ child, write }) => write(join(child, 'failure.json'), {}) });
    await assert.rejects(f.call(), /AF1327_(EVIDENCE|FILE)_DRIFT/);
    assert.equal(f.events.filter((args) => args[1] === 'exec').length, 1);
  });
});

test('strict program protocol refuses raw/extra/multiline/nonfinite/wrong output', async (t) => {
  for (const output of [
    'PRIVATE_RAW_STDOUT',
    '{}\n',
    JSON.stringify({ ...complete(), raw: 'PRIVATE_CANARY' }) + '\n',
    JSON.stringify(complete()) + '\n{}\n',
    JSON.stringify({ ...complete(), resourceEnvelope: 'PRIVATE_CANARY' }) + '\n',
  ]) {
    await t.test('protocol', async (sub) => {
      const f = fixture(sub, { output });
      await assert.rejects(f.call(), /AF1327_PROGRAM_PROTOCOL/);
      assert.equal(f.events.length, 7);
      f.unchanged();
    });
  }
});

test('projection excludes all Env and raw error/log bodies; fixed program cannot select CVE/provider/entrypoints', () => {
  assert.ok(AF1327_WORKER_PROJECTION.includes('if ne $k "Env"'));
  for (const forbidden of [
    'json .State}}',
    'json .State.Error',
    'Health.Log',
    'json .Config}}',
    'json .}}',
    'json .Config.Env',
  ]) {
    assert.equal(AF1327_WORKER_PROJECTION.includes(forbidden), false);
  }
  for (const forbidden of [
    'runWorker(',
    'chainReady(',
    'new ScanLedger',
    'preflightVulnDbBundle',
    'public-image-worker.main',
    'process.env',
  ]) {
    assert.equal(AF1327_DIAGNOSTIC_PROGRAM.includes(forbidden), false);
  }
});

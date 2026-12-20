// Offline only. Fake Docker callbacks, owned temporary receipts, no actual readiness/tsx/network execution.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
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
import { AF1327_DIAGNOSTIC_ENDPOINT, AF1327_WORKER_PROJECTION } from './deploy-af1327-diagnose.mjs';
import {
  AF1327_READY_PROGRAM,
  AF1327_READY_PROGRAM_SHA256,
  AF1327_RESOURCE_PROGRAM,
  AF1327_RESOURCE_PROGRAM_SHA256,
  snapshotAf1327Resources,
  decodeAf1327ResourceOutput,
  AF1327_OBSERVE_READY_HELP,
  classifyAf1327ReadyStderr,
  decodeAf1327ReadyOutput,
  assertAf1327ObserverCommand,
  af1327ObserverDocker,
  observeAf1327Ready,
  parseAf1327ObserveReady,
  af1327ObserveReadyMain,
} from './deploy-af1327-observe-ready.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))),
  ts = createRequire(import.meta.url)('typescript');
const sha = (value) => createHash('sha256').update(value).digest('hex');
const stamp = (s) => [s.dev, s.ino, s.uid, s.mode, s.nlink, s.size, s.mtimeMs, s.ctimeMs];
const CLIENT_PATH = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin';
const unknown = () => ({ category: 'UNKNOWN', errorCode: 'NONE', module: 'OTHER' });
const ready = {
  ready: true,
  manifest: 'sha256:' + '1'.repeat(64),
  bundle: '2'.repeat(64),
  db: '3'.repeat(64),
};
const notReady = { ready: false, reason: 'CHAIN_NOT_READY' };
const journal = (codes) =>
  codes
    .flatMap((code, index) =>
      index === codes.length - 1
        ? [{ seq: index + 1, state: 'submitted', code }]
        : [
            { seq: index + 1, state: 'submitted', code },
            { seq: index + 1, state: 'settled', exit: 0 },
          ],
    )
    .map((row) => JSON.stringify(row))
    .join('\n') + '\n';
const mutations = [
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
const execArgs = (mode = 'ready') =>
  mode === 'resources'
    ? ['container', 'exec', INCIDENT.worker.id, 'node', '--input-type=module', '-e', AF1327_RESOURCE_PROGRAM]
    : [
        'container',
        'exec',
        INCIDENT.worker.id,
        'node',
        '--import',
        'tsx',
        '--input-type=module',
        '-e',
        AF1327_READY_PROGRAM,
      ];
const kernel = {
  '/sys/fs/cgroup/pids.current': '24\n',
  '/sys/fs/cgroup/pids.max': '128\n',
  '/sys/fs/cgroup/pids.events': 'max 2\n',
  '/sys/fs/cgroup/memory.current': '134217728\n',
  '/sys/fs/cgroup/memory.max': '4294967296\n',
  '/sys/fs/cgroup/memory.events': 'low 0\nhigh 0\nmax 1\noom 0\noom_kill 0\noom_group_kill 0\n',
};
const resourceSnapshot = () => snapshotAf1327Resources((path) => kernel[path]);
const clientOptions = () => ({
  root: ROOT,
  env: {
    PATH: CLIENT_PATH,
    HOME: '/synthetic-observer-home',
    COMPOSE_DISABLE_ENV_FILE: '1',
    DOCKER_HOST: AF1327_DIAGNOSTIC_ENDPOINT,
  },
  timeout: 15000,
});

function fixture(t, settings = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'af1327-ready-observer-offline-')));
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
  // Opaque invalid-JSON/store canaries: admission must NOT open these contents.
  write(join(original, 'recipe-old.json'), 'OPAQUE_ENV_CANARY');
  write(join(original, 'recipe-candidate.json'), 'OPAQUE_ENV_CANARY');
  write(join(original, 'snapshots', 'opaque.sqlite'), 'OPAQUE_STORE_CANARY');
  const owner = join(lock, 'deploy-adapter-owner.json');
  write(owner, { version: 2, nonce: INCIDENT.audit, kind: 'preserving-deployment' });
  const supervisorFile = join(state, '.deploy-supervisor-v1.lock');
  write(supervisorFile, '');
  const identity = () => {
    const s = fs.lstatSync(supervisorFile);

    return { dev: s.dev, ino: s.ino };
  };
  const daemon = 'synthetic-af1327-observer-daemon';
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
  write(join(original, 'supervisor.json'), { version: 1, identity: identity(), session: '1'.repeat(64) });
  const originalText = journal([
    ...mutations,
    ...Array(969).fill('PEER_INSPECT_FAILED'),
    'READINESS_EXEC_FAILED',
  ]);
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
  const code = ['deploy-forward-af1327.mjs', 'deploy-forward-af1327-cli.mjs', 'deploy-adapter.mjs'];
  for (const name of code) {
    fs.copyFileSync(join(ROOT, 'scripts', name), join(root, 'scripts', name));
  }
  const lockStat = fs.lstatSync(lock),
    authority = {
      version: 1,
      kind: 'exact-forward-ready-worker-af1327',
      audit: INCIDENT.audit,
      originalSource: INCIDENT.source,
      originalAdapter: INCIDENT.adapter,
      backendSource: INCIDENT.backend,
      source: INCIDENT.source,
      journal: qualifyForwardAf1327Journal(originalText),
      failure: INCIDENT.failure,
      supervisor: identity(),
      lock: {
        dev: lockStat.dev,
        ino: lockStat.ino,
        owner: { stamp: stamp(fs.lstatSync(owner)), sha256: sha(fs.readFileSync(owner)) },
      },
      code: code.slice(0, 2).map((name) => sha(fs.readFileSync(join(root, 'scripts', name)))),
      qualifiedAdapter: sha(fs.readFileSync(join(root, 'scripts', code[2]))),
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
  let inspections = 0;
  const run = async (args, options) => {
    assertAf1327ObserverCommand(args);
    events.push([...args]);
    assert.equal(options.root, root);
    assert.equal(options.env.HOME, '/synthetic-observer-home');
    assert.equal(options.env.PATH, CLIENT_PATH);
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

    if (args[1] === 'exec') {
      assert.deepEqual(args, execArgs(settings.mode));
      settings.duringExec?.({ root, original, child, lock, write });

      return af1327ObserverDocker(args, options, (file, argv, execution, callback) => {
        assert.equal(file, 'docker');
        assert.deepEqual(argv, execArgs(settings.mode));
        assert.equal(execution.maxBuffer, 65536);
        callback(
          settings.error ?? null,
          settings.stdout ??
            JSON.stringify(settings.mode === 'resources' ? resourceSnapshot() : ready) + '\n',
          settings.stderr ?? '',
        );
      });
    }

    let text;

    if (args[0] === 'context') {
      text = JSON.stringify(settings.endpoint?.(events.length) ?? AF1327_DIAGNOSTIC_ENDPOINT);
    } else if (args[0] === 'info') {
      text = JSON.stringify({ id: settings.daemon?.(events.length) ?? daemon });
    } else {
      const value = structuredClone(worker);
      value.Config.__diagnoseEnd = null;
      value.processSafe = true;
      settings.inspect?.(value, ++inspections);
      text = JSON.stringify(value);
    }

    return {
      text,
      readiness: null,
      resources: null,
      classification: unknown(),
      stdoutBytes: Buffer.byteLength(text),
      stderrBytes: 0,
      failure: null,
      exitCode: 0,
      signal: null,
    };
  };
  const saved = [
    join(original, 'engine.jsonl'),
    join(child, 'engine.jsonl'),
    join(child, 'adoption.json'),
    join(child, 'failure.json'),
    owner,
  ].map((path) => [path, fs.readFileSync(path)]);
  const unchanged = () => {
    for (const [path, bytes] of saved) {
      assert.deepEqual(fs.readFileSync(path), bytes);
    }
    assert.deepEqual(fs.readdirSync(lock), ['deploy-adapter-owner.json']);
    assert.deepEqual(fs.readdirSync(child).sort(), ['adoption.json', 'engine.jsonl', 'failure.json']);
    assert.equal(fs.existsSync(join(original, 'complete.json')), false);
  };

  return {
    root,
    original,
    child,
    lock,
    write,
    events,
    unchanged,
    call: () =>
      observeAf1327Ready({
        root,
        home: '/synthetic-observer-home',
        run,
        mode: settings.mode ?? 'ready',
        inspectSupervisor: identity,
        now: settings.now ?? (() => 0),
      }),
  };
}

function unique(root, predicate) {
  const values = [];
  function walk(node) {
    if (predicate(node)) {
      values.push(node);
    }

    ts.forEachChild(node, walk);
  }

  walk(root);
  assert.equal(values.length, 1);

  return values[0];
}

function source(path) {
  return ts.createSourceFile(
    path,
    fs.readFileSync(join(ROOT, path), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
}

const stderrCases = [
  [
    'resource',
    'Error: RESOURCE_CONTRACT\n    at file:///app/server/api/[eval1]:1:1\n',
    { category: 'RESOURCE_CONTRACT', errorCode: 'NONE', module: 'OTHER' },
  ],
  ['cve', 'Error: CVE_CONFIG\n', { category: 'CVE_CONFIG', errorCode: 'NONE', module: 'OTHER' }],
  [
    'policy missing',
    "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/app/server/api/src/oci/public-image-policy.ts' imported from /app/server/api/[eval1]\n",
    { category: 'LOADER', errorCode: 'ERR_MODULE_NOT_FOUND', module: 'public-image-policy' },
  ],
  [
    'worker missing',
    "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/app/server/api/src/worker/worker-runtime.ts' imported from /app/server/api/[eval1]\n",
    { category: 'LOADER', errorCode: 'ERR_MODULE_NOT_FOUND', module: 'worker-runtime' },
  ],
  [
    'other dependency',
    "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/PRIVATE_CANARY/dependency.js' imported from /app/server/api/src/oci/public-image-policy.ts\n",
    { category: 'LOADER', errorCode: 'ERR_MODULE_NOT_FOUND', module: 'OTHER' },
  ],
  [
    'policy export',
    "SyntaxError: The requested module './src/oci/public-image-policy.ts' does not provide an export named 'PUBLIC_IMAGE_LIMITS'\n",
    { category: 'EXPORT_MISSING', errorCode: 'NONE', module: 'public-image-policy' },
  ],
  [
    'worker export',
    "SyntaxError: The requested module './src/worker/worker-runtime.ts' does not provide an export named 'publicResourceEnvelope'\n",
    { category: 'EXPORT_MISSING', errorCode: 'NONE', module: 'worker-runtime' },
  ],
  [
    'zstd export',
    "SyntaxError: The requested module 'node:zlib' does not provide an export named 'createZstdDecompress'\n",
    { category: 'EXPORT_MISSING', errorCode: 'NONE', module: 'OTHER' },
  ],
  [
    'cjs named export',
    "SyntaxError: Named export 'publicResourceEnvelope' not found. The requested module './src/worker/worker-runtime.ts' is a CommonJS module, which may not support all module.exports as named exports.\n",
    { category: 'EXPORT_MISSING', errorCode: 'NONE', module: 'worker-runtime' },
  ],
  [
    'syntax',
    "SyntaxError: Identifier 'e' has already been declared\n",
    { category: 'SYNTAX', errorCode: 'NONE', module: 'OTHER' },
  ],
  [
    'syntax code',
    'Error [ERR_MODULE_SYNTAX]: PRIVATE_CANARY\n',
    { category: 'SYNTAX', errorCode: 'ERR_MODULE_SYNTAX', module: 'OTHER' },
  ],
  [
    'tsx bootstrap',
    "Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'tsx' imported from /app/server/api/\n",
    { category: 'LOADER', errorCode: 'ERR_MODULE_NOT_FOUND', module: 'OTHER' },
  ],
  [
    'native',
    'Error [ERR_DLOPEN_FAILED]: /PRIVATE_CANARY/native.node failed\n',
    { category: 'LOADER', errorCode: 'ERR_DLOPEN_FAILED', module: 'OTHER' },
  ],
  [
    'worker init',
    'Error [ERR_WORKER_INIT_FAILED]: PRIVATE_CANARY\n',
    { category: 'WORKER_SPAWN_FAILURE', errorCode: 'ERR_WORKER_INIT_FAILED', module: 'OTHER' },
  ],
  [
    'extension',
    'TypeError [ERR_UNKNOWN_FILE_EXTENSION]: PRIVATE_CANARY\n',
    { category: 'LOADER', errorCode: 'ERR_UNKNOWN_FILE_EXTENSION', module: 'OTHER' },
  ],
  [
    'unknown code',
    'Error [ERR_PRIVATE_CANARY]: PRIVATE_CANARY\n',
    { category: 'UNKNOWN', errorCode: 'OTHER', module: 'OTHER' },
  ],
  ['unknown body', 'PRIVATE_CANARY https://not-an-authorized-endpoint.invalid\n', unknown()],
  ['substring is not contract', 'Error: RESOURCE_CONTRACT PRIVATE_CANARY\n', unknown()],
  ['echo only', AF1327_READY_PROGRAM + '\n', unknown()],
  [
    'echo before true exception',
    AF1327_READY_PROGRAM + '\nError: CVE_CONFIG\n',
    { category: 'CVE_CONFIG', errorCode: 'NONE', module: 'OTHER' },
  ],
  ['first exception wins', 'Error: PRIVATE_CANARY\nError: RESOURCE_CONTRACT\n', unknown()],
  ['bounded parser', 'x'.repeat(65537), unknown()],
  [
    'cache identity',
    'Error: cache\n    at file:///PRIVATE_CANARY/[eval1]:10:1\n',
    { category: 'CVE_CACHE_IDENTITY', errorCode: 'NONE', module: 'OTHER' },
  ],
  [
    'cache after source echo',
    AF1327_READY_PROGRAM + '\nError: cache\nPRIVATE_CANARY\n',
    { category: 'CVE_CACHE_IDENTITY', errorCode: 'NONE', module: 'OTHER' },
  ],
  ['cache suffix is not literal', 'Error: cache PRIVATE_CANARY\n', unknown()],
  ['cache prefix is not literal', 'Error: PRIVATE_CANARY cache\n', unknown()],
  ['cache trailing space is not literal', 'Error: cache \n', unknown()],
  ['cache is case sensitive', 'Error: CACHE\n', unknown()],
  ['cache wrong error kind', 'TypeError: cache\n', unknown()],
  [
    'cache syntax stays syntax',
    'SyntaxError: cache\n',
    { category: 'SYNTAX', errorCode: 'NONE', module: 'OTHER' },
  ],
  [
    'cache source echo is not headline',
    "if(a.dev!==b.dev)throw Error('cache');\n    at /PRIVATE_CANARY/cache:10:1\n",
    unknown(),
  ],
  ['cache does not replace first exception', 'Error: PRIVATE_CANARY\nError: cache\n', unknown()],
];

const resourceStderrCases = [
  [
    'OCI',
    'OCI runtime exec failed: exec failed: unable to start container process: PRIVATE_CANARY: unknown\n',
    { category: 'OCI_EXEC_FAILURE', errorCode: 'NONE', module: 'OTHER' },
  ],
  [
    'runc',
    'runc exec failed: unable to start container process: PRIVATE_CANARY\n',
    { category: 'OCI_EXEC_FAILURE', errorCode: 'NONE', module: 'OTHER' },
  ],
  [
    'runc create',
    'runc create failed: unable to start container process: PRIVATE_CANARY\n',
    { category: 'OCI_EXEC_FAILURE', errorCode: 'NONE', module: 'OTHER' },
  ],
  [
    'pthread',
    'pthread_create failed: Resource temporarily unavailable\n',
    { category: 'RESOURCE_EXHAUSTED', errorCode: 'EAGAIN', module: 'OTHER' },
  ],
  [
    'Go pthread',
    'runtime/cgo: pthread_create failed: Resource temporarily unavailable\n',
    { category: 'RESOURCE_EXHAUSTED', errorCode: 'EAGAIN', module: 'OTHER' },
  ],
  [
    'pthread memory',
    'pthread_create failed: Cannot allocate memory\n',
    { category: 'RESOURCE_EXHAUSTED', errorCode: 'ENOMEM', module: 'OTHER' },
  ],
  [
    'Go thread limit',
    'runtime: failed to create new OS thread (have 128 already; errno=11)\n',
    { category: 'RESOURCE_EXHAUSTED', errorCode: 'EAGAIN', module: 'OTHER' },
  ],
  [
    'Go thread memory',
    'runtime: failed to create new OS thread (have 9 already; errno=12)\n',
    { category: 'RESOURCE_EXHAUSTED', errorCode: 'ENOMEM', module: 'OTHER' },
  ],
  [
    'Go newosproc',
    'fatal error: newosproc\n',
    { category: 'RESOURCE_EXHAUSTED', errorCode: 'NONE', module: 'OTHER' },
  ],
  ['EAGAIN', 'EAGAIN\n', { category: 'RESOURCE_EXHAUSTED', errorCode: 'EAGAIN', module: 'OTHER' }],
  ['ENOMEM', 'ENOMEM\n', { category: 'RESOURCE_EXHAUSTED', errorCode: 'ENOMEM', module: 'OTHER' }],
  [
    'resource phrase',
    'Resource temporarily unavailable\n',
    { category: 'RESOURCE_EXHAUSTED', errorCode: 'EAGAIN', module: 'OTHER' },
  ],
  [
    'Node errno',
    'Error [EAGAIN]: spawn PRIVATE_CANARY EAGAIN\n',
    { category: 'RESOURCE_EXHAUSTED', errorCode: 'EAGAIN', module: 'OTHER' },
  ],
  [
    'Node spawn memory',
    'Error: spawn /PRIVATE_CANARY/esbuild ENOMEM\n',
    { category: 'RESOURCE_EXHAUSTED', errorCode: 'ENOMEM', module: 'OTHER' },
  ],
  [
    'esbuild spawn resource',
    'Error: The service was stopped: spawn /PRIVATE_CANARY/esbuild EAGAIN\n',
    { category: 'RESOURCE_EXHAUSTED', errorCode: 'EAGAIN', module: 'OTHER' },
  ],
  [
    'transform',
    'Error: Transform failed with 1 error:\n',
    { category: 'ESBUILD_TRANSFORM_FAILURE', errorCode: 'NONE', module: 'OTHER' },
  ],
  [
    'raw transform',
    'Transform failed with 2 errors:\n',
    { category: 'ESBUILD_TRANSFORM_FAILURE', errorCode: 'NONE', module: 'OTHER' },
  ],
  [
    'service stopped',
    'Error: The service was stopped: PRIVATE_CANARY\n',
    { category: 'ESBUILD_SERVICE_FAILURE', errorCode: 'NONE', module: 'OTHER' },
  ],
  [
    'raw service',
    'The service is no longer running: PRIVATE_CANARY\n',
    { category: 'ESBUILD_SERVICE_FAILURE', errorCode: 'NONE', module: 'OTHER' },
  ],
];

test('exact1955 original a440 program, independently reconstructed; syntax-only child never executes it', () => {
  assert.equal(Buffer.byteLength(AF1327_READY_PROGRAM), 1955);
  assert.equal(sha(AF1327_READY_PROGRAM), AF1327_READY_PROGRAM_SHA256);
  const path = 'test-results/completion20261111-forward-af1327/scripts__deploy-adapter.mjs.before';
  assert.equal(
    sha(fs.readFileSync(join(ROOT, path))),
    'a440e33a0d7ae2bc060ee8cf6f55fab8fe299aa0b7440fdcfbeb796477aa81a6',
  );
  const original = source(path),
    worker = unique(
      original,
      (node) => ts.isVariableDeclaration(node) && node.name.getText(original) === 'worker',
    ).initializer.whenTrue.text;
  const local = source('scripts/refresh-local-cve.mjs'),
    probe = unique(
      local,
      (node) => ts.isVariableDeclaration(node) && node.name.getText(local) === 'READY_PROBE',
    ).initializer.text;
  const publicProbe = probe
    .replace("import {localWorkerReady} from './src/oci/nginx-local-profile.ts';\n", '')
    .replace('||!await localWorkerReady()', '');
  const condition = "if(e.SCAN_VULN_ENABLED!=='true'||!await chainReady())throw Error('not ready');";
  assert.equal(publicProbe.split(condition).length, 2);
  const reconstructed =
    worker +
    publicProbe.replace(
      condition,
      'if(e.SCAN_VULN_ENABLED!==\'true\')throw Error(\'CVE_CONFIG\');if(!await chainReady()){console.log(\'{"ready":false,"reason":"CHAIN_NOT_READY"}\');}else{',
    ) +
    '\n}';
  assert.equal(AF1327_READY_PROGRAM, reconstructed);
  const checked = spawnSync(process.execPath, ['--check', '--input-type=module'], {
    input: AF1327_READY_PROGRAM,
    encoding: 'utf8',
    env: { PATH: '/usr/bin:/bin' },
    timeout: 5000,
    maxBuffer: 4096,
  });
  assert.equal(checked.error, undefined);
  assert.equal(checked.status, 0);
  assert.equal(checked.stdout, '');
  assert.equal(checked.stderr, '');
});

test('inert CLI, exact readonly marker, no incident/module/URL/command or lifecycle override', async () => {
  const logs = [],
    observe = () => assert.fail('inert CLI must not access state or engine');
  assert.deepEqual(parseAf1327ObserveReady([]), { help: true });
  assert.deepEqual(parseAf1327ObserveReady(['--check-readonly']), { checkReadonly: true });
  assert.equal(await af1327ObserveReadyMain([], { observe, log: (text) => logs.push(text) }), 0);
  assert.equal(await af1327ObserveReadyMain(['--help'], { observe, log: (text) => logs.push(text) }), 0);
  for (const argv of [
    ['continue'],
    ['--apply'],
    ['--check-readonly', '--audit', INCIDENT.audit],
    ['--check-readonly', '--url', 'http://127.0.0.1:8080'],
    ['--check-readonly', '--command', 'anything'],
    ['--check-readonly', '--check-readonly'],
  ]) {
    assert.equal(await af1327ObserveReadyMain(argv, { observe, log: (text) => logs.push(text) }), 1);
  }
  assert.equal(
    await af1327ObserveReadyMain(['--check-readonly'], {
      observe: () => {
        throw Error('PRIVATE_CANARY');
      },
      log: (text) => logs.push(text),
    }),
    1,
  );
  assert.equal(logs.join('').includes('PRIVATE_CANARY'), false);
  assert.ok(AF1327_OBSERVE_READY_HELP.includes('not public host 127.0.0.1:8080'));
});

test('finite headline-only stderr classification; source echo/stack paths/canaries never leak', async (t) => {
  for (const [name, stderr, expected] of stderrCases) {
    await t.test(name, () => {
      const value = classifyAf1327ReadyStderr(stderr);
      assert.deepEqual(value, expected);
      for (const secret of [
        'PRIVATE_CANARY',
        '/app/',
        'file://',
        'https://',
        'DIAGNOSTIC_SIDE_EFFECT_BLOCKED',
      ]) {
        assert.equal(JSON.stringify(value).includes(secret), false);
      }
    });
  }
});

test('exact cache headline passes the closed transport enum without raw output or recovery', async (t) => {
  const f = fixture(t, {
    error: Object.assign(Error('PRIVATE_CANARY'), { code: 1 }),
    stdout: '',
    stderr: AF1327_READY_PROGRAM + '\nError: cache\n    at /PRIVATE_CANARY/[eval1]:10:1\n',
  });
  const result = await f.call();
  assert.equal(result.kind, 'EXEC_FAILURE');
  assert.deepEqual(result.classification, {
    category: 'CVE_CACHE_IDENTITY',
    errorCode: 'NONE',
    module: 'OTHER',
  });
  assert.equal(result.exitCode, 1);
  assert.equal(result.hold, true);
  assert.equal(result.retry, false);
  assert.equal(result.lifecycle, false);
  assert.equal(JSON.stringify(result).includes('PRIVATE_CANARY'), false);
  assert.deepEqual(
    f.events.map((args) => (args[0] === 'container' ? args[1] : args[0])),
    ['context', 'info', 'inspect', 'exec', 'context', 'info', 'inspect'],
  );
  f.unchanged();
});

test('strict ready JSON only; duplicates, extra fields, wrong identities, multiline and raw stdout reject', () => {
  assert.deepEqual(decodeAf1327ReadyOutput(JSON.stringify(ready) + '\n'), ready);
  assert.deepEqual(decodeAf1327ReadyOutput(JSON.stringify(notReady) + '\n'), notReady);
  for (const value of [
    'PRIVATE_CANARY',
    '{}\n',
    JSON.stringify({ ...ready, raw: 'PRIVATE_CANARY' }) + '\n',
    JSON.stringify(ready) + '\n{}\n',
    '{"ready":false,"ready":false,"reason":"CHAIN_NOT_READY"}\n',
    JSON.stringify({ ...ready, bundle: 'PRIVATE_CANARY' }) + '\n',
    JSON.stringify({ ready: false, reason: 'PRIVATE_CANARY' }) + '\n',
  ]) {
    assert.equal(decodeAf1327ReadyOutput(value), null);
  }
});

test('callback executes ONLY exact docker argv, sanitizes streams immediately and bounds env/time/buffer', async (t) => {
  for (const [name, stderr, expected] of stderrCases) {
    await t.test(name, async () => {
      const value = await af1327ObserverDocker(
        execArgs(),
        clientOptions(),
        (file, args, options, callback) => {
          assert.equal(file, 'docker');
          assert.deepEqual(args, execArgs());
          assert.equal(options.timeout, 15000);
          assert.equal(options.maxBuffer, 65536);
          callback(
            Object.assign(Error('PRIVATE_CANARY_ERROR'), { code: 1 }),
            'PRIVATE_CANARY_STDOUT',
            stderr,
          );
        },
      );
      assert.equal(value.text, null);
      assert.equal(value.readiness, null);
      assert.equal(value.failure, 'EXIT_NONZERO');
      assert.equal(value.exitCode, 1);
      assert.deepEqual(value.classification, expected);
      assert.equal(JSON.stringify(value).includes('PRIVATE_CANARY'), false);
    });
  }
  for (const args of [
    ['container', 'start', INCIDENT.worker.id],
    ['container', 'exec', 'foreign', 'node', '-e', 'x'],
    ['container', 'exec', INCIDENT.worker.id, 'sh', '-c', 'x'],
    ['container', 'inspect', INCIDENT.worker.id],
    ['logs', INCIDENT.worker.id],
    ['context', 'inspect', 'foreign'],
    ['image', 'inspect', INCIDENT.worker.image],
  ]) {
    assert.throws(() => assertAf1327ObserverCommand(args));
  }
  const bad = clientOptions();
  bad.env.DOCKER_HOST = 'tcp://127.0.0.1:2375';
  await assert.rejects(
    af1327ObserverDocker(execArgs(), bad, () => assert.fail('forbidden client must not execute')),
  );
});

test('whole host graph has exactly ONE original exec and before/after authority checks; no automatic recovery for ready or not-ready', async (t) => {
  for (const value of [ready, notReady]) {
    await t.test(String(value.ready), async (sub) => {
      const f = fixture(sub, { stdout: JSON.stringify(value) + '\n' }),
        result = await f.call();
      assert.equal(result.kind, 'READY_JSON');
      assert.deepEqual(result.readiness, value);
      assert.equal(result.hold, true);
      assert.equal(result.retry, false);
      assert.equal(result.lifecycle, false);
      assert.equal(result.workerUnchanged, true);
      assert.equal(result.evidenceUnchanged, true);
      assert.equal(result.originalSettlementUnknown, true);
      assert.equal(result.childSettlementUnknown, true);
      assert.deepEqual(
        f.events.map((args) => (args[0] === 'container' ? args[1] : args[0])),
        ['context', 'info', 'inspect', 'exec', 'context', 'info', 'inspect'],
      );
      f.unchanged();
    });
  }
});

test('real callback classification survives full host graph and postchecks; raw failure is never public', async (t) => {
  for (const [name, stderr, expected] of stderrCases.slice(0, 16)) {
    await t.test(name, async (sub) => {
      const f = fixture(sub, {
          error: Object.assign(Error('PRIVATE_CANARY'), { code: 1 }),
          stdout: '',
          stderr,
        }),
        result = await f.call();
      assert.equal(result.kind, 'EXEC_FAILURE');
      assert.deepEqual(result.classification, expected);
      assert.equal(result.exitCode, 1);
      assert.equal(result.stderrBytes, Buffer.byteLength(stderr));
      assert.equal(f.events.length, 7);
      assert.equal(JSON.stringify(result).includes('PRIVATE_CANARY'), false);
      f.unchanged();
    });
  }
});

test('raw/invalid stdout, stderr on success and timeout stay finite; no retries and postchecks remain', async (t) => {
  for (const settings of [
    { stdout: 'PRIVATE_CANARY' },
    { stdout: JSON.stringify({ ...ready, raw: 'PRIVATE_CANARY' }) + '\n' },
    { stdout: JSON.stringify(ready) + '\n', stderr: 'PRIVATE_CANARY' },
    {
      error: Object.assign(Error('PRIVATE_CANARY'), { killed: true, signal: 'SIGKILL' }),
      stdout: '',
      stderr: '',
    },
  ]) {
    await t.test('held', async (sub) => {
      const f = fixture(sub, settings),
        result = await f.call();
      assert.equal(result.hold, true);
      assert.equal(result.retry, false);
      assert.notEqual(result.kind, 'READY_JSON');
      assert.equal(JSON.stringify(result).includes('PRIVATE_CANARY'), false);
      assert.equal(f.events.filter((args) => args[1] === 'exec').length, 1);
      assert.equal(f.events.length, 7);
      f.unchanged();
    });
  }
});

test('foreign endpoints/daemon and changed worker authority reject before exec', async (t) => {
  for (const settings of [
    { endpoint: () => 'tcp://127.0.0.1:2375' },
    { endpoint: () => 'unix:///var/run/docker.sock' },
    { daemon: () => 'foreign-daemon' },
    { inspect: (value) => (value.Id = '0'.repeat(64)) },
    { inspect: (value) => (value.Image = 'sha256:' + '0'.repeat(64)) },
    { inspect: (value) => (value.process[0] = '2026-01-01T00:00:00Z') },
    { inspect: (value) => (value.HostConfig.Memory = 1) },
    { inspect: (value) => (value.Config.Labels['com.docker.compose.project'] = 'foreign') },
    { inspect: (value) => (value.Config.Env = ['PRIVATE_CANARY']) },
    { inspect: (value) => (value.processSafe = false) },
  ]) {
    await t.test('admission', async (sub) => {
      const f = fixture(sub, settings);
      await assert.rejects(f.call());
      assert.equal(f.events.filter((args) => args[1] === 'exec').length, 0);
      f.unchanged();
    });
  }
});

test('original/child prefix, failure, journals, owner and code are exact; no engine dispatch on drift', async (t) => {
  const cases = {
    originalPrefix: (f) => f.write(join(f.original, 'start-api-submission.json'), {}),
    childPrefix: (f) => f.write(join(f.child, 'ready-worker.json'), {}),
    owner: (f) => f.write(join(f.lock, 'deploy-adapter-owner.json'), {}),
    failure: (f) =>
      f.write(join(f.child, 'failure.json'), {
        version: 1,
        phase: 'qualified',
        ...INCIDENT.failure,
        stderrBytes: 415,
      }),
    childMutation: (f) =>
      f.write(join(f.child, 'engine.jsonl'), journal([...childCodes.slice(0, -1), 'SERVICE_RESUME_FAILED'])),
    originalSettlement: (f) =>
      fs.appendFileSync(join(f.original, 'engine.jsonl'), '{"seq":980,"state":"settled","exit":0}\n'),
    code: (f) => fs.appendFileSync(join(f.root, 'scripts/deploy-adapter.mjs'), '\n// synthetic drift\n'),
    adoption: (f) => {
      const path = join(f.child, 'adoption.json'),
        value = JSON.parse(fs.readFileSync(path));
      value.review = '0'.repeat(64);
      f.write(path, value);
    },
  };
  for (const [name, mutate] of Object.entries(cases)) {
    await t.test(name, async (sub) => {
      const f = fixture(sub);
      mutate(f);
      await assert.rejects(f.call());
      assert.equal(f.events.length, 0);
    });
  }
});

test('post-exec context/daemon/control/receipt drift HOLDS with ONE exec, no later lifecycle', async (t) => {
  for (const settings of [
    { endpoint: (count) => (count === 5 ? 'unix:///var/run/docker.sock' : undefined) },
    { daemon: (count) => (count === 6 ? 'foreign-daemon' : undefined) },
    {
      inspect: (value, count) => {
        if (count === 2) {
          value.process[4]++;
        }
      },
    },
    { duringExec: ({ child, write }) => write(join(child, 'failure.json'), {}) },
  ]) {
    await t.test('post drift', async (sub) => {
      const f = fixture(sub, settings);
      await assert.rejects(f.call());
      assert.equal(f.events.filter((args) => args[1] === 'exec').length, 1);
    });
  }
});

test('last classifier extension: only anchored producer/resource formats, no echoed source/stack/path leakage', async (t) => {
  for (const [name, stderr, expected] of resourceStderrCases) {
    await t.test(name, async () => {
      assert.deepEqual(classifyAf1327ReadyStderr(stderr), expected);
      assert.deepEqual(classifyAf1327ReadyStderr(AF1327_READY_PROGRAM + '\n' + stderr), expected);
      assert.deepEqual(
        classifyAf1327ReadyStderr('const message = ' + JSON.stringify(stderr) + ';\n'),
        unknown(),
      );
      assert.deepEqual(classifyAf1327ReadyStderr('    at ' + stderr), unknown());
      const result = await af1327ObserverDocker(
        execArgs(),
        clientOptions(),
        (_file, _args, _options, callback) =>
          callback(Object.assign(Error('PRIVATE_CANARY'), { code: 1 }), 'PRIVATE_CANARY', stderr),
      );
      assert.deepEqual(result.classification, expected);
      assert.equal(JSON.stringify(result).includes('PRIVATE_CANARY'), false);
    });
  }
  for (const stderr of [
    'PRIVATE_CANARY EAGAIN\n',
    'Error: PRIVATE_CANARY ENOMEM\n',
    'Error: The service was stopped PRIVATE_CANARY\n',
    'prefix OCI runtime exec failed: PRIVATE_CANARY\n',
    'runc arbitrary PRIVATE_CANARY\n',
    'runtime: failed to create new OS thread (have 8 already; errno=99)\n',
  ]) {
    assert.deepEqual(classifyAf1327ReadyStderr(stderr), unknown());
  }
});

test('cgroup snapshot uses only six fixed v2 metadata files and strict numeric/event projection', () => {
  const touched = [],
    value = snapshotAf1327Resources((path) => {
      touched.push(path);
      assert.ok(Object.hasOwn(kernel, path));

      return kernel[path];
    });
  assert.deepEqual(touched, Object.keys(kernel));
  assert.deepEqual(value, {
    version: 1,
    pids: { status: 'OK', current: 24, max: 128, maxEvents: 2 },
    memory: {
      status: 'OK',
      usageBytes: 134217728,
      maxBytes: 4294967296,
      events: { low: 0, high: 0, max: 1, oom: 0, oom_kill: 0, oom_group_kill: 0 },
    },
  });
  assert.deepEqual(decodeAf1327ResourceOutput(JSON.stringify(value) + '\n'), value);
  const unlimited = snapshotAf1327Resources((path) => (path.endsWith('.max') ? 'max\n' : kernel[path]));
  assert.equal(unlimited.pids.max, 'max');
  assert.equal(unlimited.memory.maxBytes, 'max');
  const optional = snapshotAf1327Resources((path) =>
    path.endsWith('memory.events') ? kernel[path].replace('oom_group_kill 0\n', '') : kernel[path],
  );
  assert.equal(optional.memory.events.oom_group_kill, null);
  for (const [path, text] of [
    ['/sys/fs/cgroup/pids.current', 'PRIVATE_CANARY'],
    ['/sys/fs/cgroup/pids.max', 'Infinity'],
    ['/sys/fs/cgroup/pids.events', 'max 0\nmax 2\n'],
    ['/sys/fs/cgroup/pids.events', 'PRIVATE_CANARY 1\n'],
    ['/sys/fs/cgroup/memory.current', '9007199254740992'],
    ['/sys/fs/cgroup/memory.events', 'oom 1\n'],
  ]) {
    const result = snapshotAf1327Resources((name) => (name === path ? text : kernel[name]));
    assert.equal(path.includes('/pids.') ? result.pids.status : result.memory.status, 'READ_FAILED');
    assert.equal(JSON.stringify(result).includes('PRIVATE_CANARY'), false);
  }
  const failure = snapshotAf1327Resources(() => {
    throw Error('PRIVATE_CANARY');
  });
  assert.deepEqual(decodeAf1327ResourceOutput(JSON.stringify(failure) + '\n'), failure);
  for (const invalid of [
    { ...value, raw: 'PRIVATE_CANARY' },
    { ...value, pids: { ...value.pids, current: -1 } },
    { ...value, memory: { ...value.memory, usageBytes: 'PRIVATE_CANARY' } },
    { ...value, pids: { ...value.pids, status: 'OTHER' } },
  ]) {
    assert.equal(decodeAf1327ResourceOutput(JSON.stringify(invalid) + '\n'), null);
  }
});

test('actual resource program with fake builtin fs: bounded readonly opens, no app/tsx/env/network or real kernel reads', () => {
  assert.equal(sha(AF1327_RESOURCE_PROGRAM), AF1327_RESOURCE_PROGRAM_SHA256);
  const ast = ts.createSourceFile(
    'resources.mjs',
    AF1327_RESOURCE_PROGRAM,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
  const imports = ast.statements.filter(ts.isImportDeclaration);
  assert.equal(imports.length, 1);
  assert.equal(imports[0].moduleSpecifier.text, 'node:fs');
  for (const forbidden of [
    'tsx',
    'process.env',
    'fetch(',
    'connect(',
    'runWorker',
    'chainReady',
    '/data/',
    '/opt/release',
  ]) {
    assert.equal(AF1327_RESOURCE_PROGRAM.includes(forbidden), false);
  }
  const opened = [],
    closed = [],
    fds = new Map(),
    outputs = [];
  let next = 10;
  const body = AF1327_RESOURCE_PROGRAM.slice(imports[0].end);
  new vm.Script(body).runInNewContext(
    {
      Buffer,
      constants: fs.constants,
      openSync(path, flags) {
        assert.ok(Object.hasOwn(kernel, path));
        assert.equal(flags, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
        const fd = next++;
        fds.set(fd, path);
        opened.push(path);

        return fd;
      },
      readSync(fd, buffer, offset, length, position) {
        assert.equal(length, 1025);
        assert.equal(position, null);
        const bytes = Buffer.from(kernel[fds.get(fd)]);

        return bytes.copy(buffer, offset, 0, length);
      },
      closeSync(fd) {
        closed.push(fd);
        fds.delete(fd);
      },
      console: { log: (text) => outputs.push(text) },
    },
    { timeout: 1000 },
  );
  assert.deepEqual(opened, Object.keys(kernel));
  assert.equal(closed.length, 6);
  assert.equal(fds.size, 0);
  assert.equal(outputs.length, 1);
  assert.deepEqual(decodeAf1327ResourceOutput(outputs[0] + '\n'), resourceSnapshot());
  const checked = spawnSync(process.execPath, ['--check', '--input-type=module'], {
    input: AF1327_RESOURCE_PROGRAM,
    encoding: 'utf8',
    env: { PATH: '/usr/bin:/bin' },
    timeout: 5000,
    maxBuffer: 4096,
  });
  assert.equal(checked.status, 0);
  assert.equal(checked.stdout, '');
  assert.equal(checked.stderr, '');
});

test('resource mode is explicit, fixed and mutually exclusive; it never falls back to readiness', async (t) => {
  assert.deepEqual(parseAf1327ObserveReady(['--check-resources-readonly']), {
    checkReadonly: true,
    mode: 'resources',
  });
  for (const argv of [
    ['--check-resources-readonly', '--check-readonly'],
    ['--check-resources-readonly', '--path', '/data/ledger.sqlite'],
    ['--check-resources-readonly', '--check-resources-readonly'],
  ]) {
    assert.throws(() => parseAf1327ObserveReady(argv));
  }
  let received;
  assert.equal(
    await af1327ObserveReadyMain(['--check-resources-readonly'], {
      observe: (options) => {
        received = options;

        return { hold: true };
      },
      log: () => {},
    }),
    0,
  );
  assert.deepEqual(received, { mode: 'resources' });
  const f = fixture(t, { mode: 'resources' }),
    value = await f.call();
  assert.equal(value.kind, 'RESOURCE_JSON');
  assert.deepEqual(value.resources, resourceSnapshot());
  assert.equal(value.programSha256, AF1327_RESOURCE_PROGRAM_SHA256);
  assert.equal(value.hold, true);
  assert.equal(value.retry, false);
  assert.equal(value.lifecycle, false);
  assert.deepEqual(
    f.events.map((args) => (args[0] === 'container' ? args[1] : args[0])),
    ['context', 'info', 'inspect', 'exec', 'context', 'info', 'inspect'],
  );
  assert.deepEqual(f.events[3], execArgs('resources'));
  assert.equal(f.events[3].includes('--import'), false);
  f.unchanged();
  assert.throws(() =>
    assertAf1327ObserverCommand([...execArgs('resources').slice(0, -1), AF1327_RESOURCE_PROGRAM + ' ']),
  );
});

test('last UNKNOWN or unreadable resource evidence stops for operator: ONE exec, no fallback/extra probe', async (t) => {
  for (const mode of ['ready', 'resources']) {
    await t.test(mode, async (sub) => {
      const f = fixture(sub, {
          mode,
          error: Object.assign(Error('PRIVATE_CANARY'), { code: 1 }),
          stdout: '',
          stderr: 'x'.repeat(416),
        }),
        value = await f.call();
      assert.deepEqual(value.classification, unknown());
      assert.equal(value.nextAction, 'STOP_OPERATOR_REQUIRED');
      assert.equal(value.finalDiagnostic, true);
      assert.equal(f.events.filter((args) => args[1] === 'exec').length, 1);
      assert.equal(f.events.length, 7);
      f.unchanged();
    });
  }
  await t.test('read failed', async (sub) => {
    const failed = snapshotAf1327Resources(() => {
      throw Error('PRIVATE_CANARY');
    });
    const f = fixture(sub, { mode: 'resources', stdout: JSON.stringify(failed) + '\n' }),
      value = await f.call();
    assert.equal(value.kind, 'RESOURCE_JSON');
    assert.equal(value.nextAction, 'STOP_OPERATOR_REQUIRED');
    f.unchanged();
  });
  await t.test('post-exec controls', async (sub) => {
    const f = fixture(sub, {
      mode: 'resources',
      inspect: (value, count) => {
        if (count === 2) {
          value.process[4]++;
        }
      },
    });
    await assert.rejects(f.call());
    assert.equal(f.events.filter((args) => args[1] === 'exec').length, 1);
  });
  assert.ok(AF1327_OBSERVE_READY_HELP.includes('UNKNOWN means STOP_OPERATOR_REQUIRED'));
});

test('source network contract: wrapper has no HTTP/URL transport; only existing chainReady two endpoints, no host8080/provider/scanner', () => {
  const text = fs.readFileSync(new URL('./deploy-af1327-observe-ready.mjs', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('observer.mjs', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const imports = ast.statements.filter(ts.isImportDeclaration).map((node) => node.moduleSpecifier.text);
  for (const forbidden of ['node:http', 'node:https', 'node:net', 'node:tls', 'node:dns', 'undici']) {
    assert.equal(imports.includes(forbidden), false);
  }
  const calls = [];
  function walk(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      calls.push(node.expression.text);
    }

    ts.forEachChild(node, walk);
  }

  walk(ast);
  for (const forbidden of ['fetch', 'connect', 'request', 'get', 'spawn']) {
    assert.equal(calls.includes(forbidden), false);
  }
  const chainPath = join(ROOT, 'server/api/src/scans/scan-readiness.ts'),
    chainText = fs.readFileSync(chainPath, 'utf8');
  const chain = ts.createSourceFile(chainPath, chainText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS),
    endpoints = [];
  function scan(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'reachable'
    ) {
      endpoints.push(node.arguments.map((arg) => arg.getText(chain)));
    }

    ts.forEachChild(node, scan);
  }

  scan(chain);
  assert.deepEqual(endpoints, [
    ["'egress'", '8080', '1000'],
    ["'1.1.1.1'", '443', '1000'],
  ]);
  const program = ts.createSourceFile(
    'exact.mjs',
    AF1327_READY_PROGRAM,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
  const programCalls = [];
  function inspect(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      programCalls.push(node.expression.text);
    }

    ts.forEachChild(node, inspect);
  }

  inspect(program);
  for (const forbidden of [
    'runWorker',
    'consumeOne',
    'fetch',
    'connect',
    'scanPinned',
    'scanPublicImageArchive',
  ]) {
    assert.equal(programCalls.includes(forbidden), false);
  }
  assert.equal(AF1327_READY_PROGRAM.includes('127.0.0.1'), false);
  assert.equal(AF1327_READY_PROGRAM.includes('DIAGNOSTIC_SIDE_EFFECT_BLOCKED'), false);
  assert.ok(AF1327_WORKER_PROJECTION.includes('if ne $k "Env"'));
});

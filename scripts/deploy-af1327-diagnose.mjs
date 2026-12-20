#!/usr/bin/env node
// Observational AF1327 diagnostic only. No recovery, journal writes or readiness claim.
import * as fs from 'node:fs';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual as equal } from 'node:util';
import { PROJECT, STATE, runIsolatedDocker, isolatedDockerDiagnostic } from './public-image-stand.mjs';
import { inspectDeploySupervisor } from './deploy-supervisor.mjs';
import {
  EXACT_FORWARD_AF1327 as INCIDENT,
  FORWARD_AF1327_CHILD,
  FORWARD_AF1327_PREFIX,
  qualifyForwardAf1327Journal,
} from './deploy-forward-af1327.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const AF1327_DIAGNOSTIC_ENDPOINT = 'unix:///Users/vsevolod/.docker/run/docker.sock';
export const AF1327_DIAGNOSTIC_HELP =
  'Usage: node scripts/deploy-af1327-diagnose.mjs --check-readonly\n' +
  'One LIVE read-only diagnostic exec for the fixed AF1327 worker, NOT recovery or readiness. ' +
  'Default/help are inert. Requires separate source/offline review before parent use. No retry, lifecycle, secret/env/log reads, stores or provider calls.';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const hex = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const failures = new WeakMap();
function need(ok, code) {
  if (!ok) {
    const error = new Error(code);
    failures.set(error, code);
    throw error;
  }
}

export const af1327DiagnoseDiagnostic = (error) => failures.get(error) ?? 'AF1327_DIAGNOSTIC_REFUSED';
const stamp = (s) => [s.dev, s.ino, s.uid, s.mode, s.nlink, s.size, s.mtimeMs, s.ctimeMs];
const names = (path) => fs.readdirSync(path).sort();
function directory(path) {
  const original = fs.lstatSync(path);
  need(
    fs.realpathSync(path) === path &&
      original.isDirectory() &&
      !original.isSymbolicLink() &&
      original.uid === process.getuid() &&
      (original.mode & 0o7777) === 0o700,
    'AF1327_DIRECTORY',
  );

  return () => {
    const next = fs.lstatSync(path);
    need(
      next.isDirectory() &&
        !next.isSymbolicLink() &&
        fs.realpathSync(path) === path &&
        equal(
          [next.dev, next.ino, next.uid, next.mode],
          [original.dev, original.ino, original.uid, original.mode],
        ),
      'AF1327_DIRECTORY_DRIFT',
    );
  };
}

function capture(path, limit = 262144, source = false) {
  const read = () => {
    const before = fs.lstatSync(path);
    need(
      before.isFile() &&
        !before.isSymbolicLink() &&
        fs.realpathSync(path) === path &&
        before.nlink === 1 &&
        before.uid === process.getuid() &&
        before.size <= limit &&
        (source ? !(before.mode & 0o022) : (before.mode & 0o7777) === 0o600),
      'AF1327_FILE',
    );
    const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      need(equal(stamp(before), stamp(fs.fstatSync(fd))), 'AF1327_FILE_RACE');
      const bytes = fs.readFileSync(fd);
      need(
        equal(stamp(before), stamp(fs.fstatSync(fd))) && equal(stamp(before), stamp(fs.lstatSync(path))),
        'AF1327_FILE_RACE',
      );

      return { bytes, identity: stamp(before) };
    } finally {
      fs.closeSync(fd);
    }
  };
  const first = read();

  return {
    ...first,
    verify() {
      const next = read();
      need(equal(first.identity, next.identity) && first.bytes.equals(next.bytes), 'AF1327_FILE_DRIFT');
    },
  };
}

// Recipes/manifests/snapshots are opaque: bind metadata, never open their contents.
function metadataSeal(base) {
  const entries = [];
  function walk(path, depth) {
    need(depth <= 6 && entries.length < 256, 'AF1327_EVIDENCE_BOUND');
    const s = fs.lstatSync(path);
    need(!s.isSymbolicLink() && s.uid === process.getuid(), 'AF1327_EVIDENCE_OWNER');

    if (s.isDirectory()) {
      need((s.mode & 0o7777) === 0o700, 'AF1327_EVIDENCE_MODE');
      const listing = names(path);
      entries.push({ path, directory: true, identity: [s.dev, s.ino, s.uid, s.mode], listing });
      for (const name of listing) {
        need(/^[a-zA-Z0-9_.-]{1,100}$/.test(name), 'AF1327_EVIDENCE_NAME');
        walk(join(path, name), depth + 1);
      }
    } else {
      need(s.isFile() && s.nlink === 1 && (s.mode & 0o7777) === 0o600, 'AF1327_EVIDENCE_FILE');
      entries.push({ path, directory: false, identity: stamp(s) });
    }
  }

  walk(base, 0);

  return () => {
    for (const entry of entries) {
      const s = fs.lstatSync(entry.path);
      need(
        !s.isSymbolicLink() &&
          (entry.directory
            ? s.isDirectory() &&
              equal(entry.identity, [s.dev, s.ino, s.uid, s.mode]) &&
              equal(entry.listing, names(entry.path))
            : s.isFile() && equal(entry.identity, stamp(s))),
        'AF1327_EVIDENCE_DRIFT',
      );
    }
  };
}

const CHILD_READS = new Set([
  'PEER_INSPECT_FAILED',
  'CONTAINER_INSPECT_FAILED',
  'CONTAINER_CENSUS_FAILED',
  'CONTAINER_NAME_CENSUS_FAILED',
  'IMAGE_INSPECT_FAILED',
  'NETWORK_CENSUS_FAILED',
  'NETWORK_INSPECT_FAILED',
  'VOLUME_INSPECT_FAILED',
  'VOLUME_CONSUMERS_FAILED',
  'DOCKER_INFO_FAILED',
  'RETAINED_IMAGE_INSPECT_FAILED',
  'IMAGE_REFERENCE_CENSUS_FAILED',
  'READINESS_INSPECT_FAILED',
]);
export function qualifyAf1327DiagnosticChild(text) {
  need(
    typeof text === 'string' && Buffer.byteLength(text) <= 32768 && text.endsWith('\n'),
    'AF1327_CHILD_JOURNAL',
  );
  let rows;
  try {
    rows = text
      .slice(0, -1)
      .split('\n')
      .map((line) => JSON.parse(line));
  } catch {
    need(false, 'AF1327_CHILD_JOURNAL');
  }
  need(rows.length === 37, 'AF1327_CHILD_JOURNAL');
  for (let index = 0; index < 19; index++) {
    const row = rows[index * 2];
    need(
      equal(Object.keys(row).sort(), ['code', 'seq', 'state']) &&
        row.seq === index + 1 &&
        row.state === 'submitted' &&
        (index === 18 ? row.code === 'READINESS_EXEC_FAILED' : CHILD_READS.has(row.code)),
      'AF1327_CHILD_JOURNAL',
    );

    if (index < 18) {
      need(equal(rows[index * 2 + 1], { seq: index + 1, state: 'settled', exit: 0 }), 'AF1327_CHILD_JOURNAL');
    }
  }
  need(
    rows[0].code === 'PEER_INSPECT_FAILED' &&
      rows[32].code === 'PEER_INSPECT_FAILED' &&
      rows[34].code === 'READINESS_INSPECT_FAILED',
    'AF1327_CHILD_JOURNAL',
  );

  return { pending: { seq: 19, code: 'READINESS_EXEC_FAILED', readOnly: true, settlementUnknown: true } };
}

// This function is serialized verbatim. The loader argument is ONLY an offline library seam.
// Guard setup precedes application imports; no worker/scan entrypoint is invoked.
// These JS tripwires are not an OS sandbox or proof about the unexecuted tsx bootstrap.
export async function af1327DiagnosticProgram(load = (specifier) => import(specifier)) {
  const emit = process.stdout.write.bind(process.stdout);
  const result = {
    version: 1,
    loader: true,
    moduleStage: 'GUARD_INSTALL_FAILED',
    failure: 'NONE',
    zstdFunction: null,
    policy: null,
    checks: null,
    limits: null,
    resourceEnvelope: null,
    sideEffectBlocked: false,
  };
  function deny() {
    result.sideEffectBlocked = true;
    throw new Error('DIAGNOSTIC_SIDE_EFFECT_BLOCKED');
  }

  const finish = () => emit(JSON.stringify(result) + '\n');
  try {
    // Mutate builtin defaults, then synchronize named ESM exports before target imports.
    for (const specifier of [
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
      const namespace = await load(specifier),
        target = namespace.default;
      for (const key of Object.keys(target)) {
        if (
          typeof Object.getOwnPropertyDescriptor(target, key)?.value === 'function' &&
          (!/^[A-Z]/.test(key) || key === 'Worker')
        ) {
          target[key] = deny;
        }
      }
      for (const name of ['Socket', 'Server', 'TLSSocket', 'Agent', 'ChildProcess', 'Resolver']) {
        const prototype = target[name]?.prototype;

        if (prototype) {
          for (const key of Object.getOwnPropertyNames(prototype)) {
            if (
              /^(connect|listen|bind|send|send6|spawn|createConnection|lookup|reverse|resolve.*)$/.test(
                key,
              ) &&
              typeof Object.getOwnPropertyDescriptor(prototype, key)?.value === 'function'
            ) {
              prototype[key] = deny;
            }
          }
        }
      }
    }
    const filesystem = (await load('node:fs')).default,
      promises = (await load('node:fs/promises')).default;
    const pathModule = await load('node:path'),
      urlModule = await load('node:url');
    const sourcePath = (value) => {
      const text = value instanceof URL ? urlModule.fileURLToPath(value) : value;

      if (typeof text !== 'string') {
        return false;
      }

      const path = pathModule.resolve(text);

      return (
        [
          '/app/server/api/src/',
          '/app/server/runtime/src/',
          '/app/node_modules/',
          '/app/server/api/node_modules/',
        ].some((prefix) => path.startsWith(prefix)) ||
        [
          '/app/package.json',
          '/app/server/api/package.json',
          '/app/server/api/tsconfig.json',
          '/app/server/runtime/package.json',
          '/sys/fs/cgroup/memory.max',
          '/sys/fs/cgroup/memory.swap.max',
          '/sys/fs/cgroup/cpu.max',
          '/sys/fs/cgroup/pids.max',
        ].includes(path)
      );
    };
    for (const target of [filesystem, promises]) {
      for (const key of Object.keys(target)) {
        if (
          typeof target[key] === 'function' &&
          /^(appendFile|chmod|chown|copyFile|cp|fchmod|fchown|fdatasync|fsync|ftruncate|lchmod|lchown|link|lutimes|mkdir|mkdtemp|rename|rm|rmdir|symlink|truncate|unlink|utimes|watch|write|writeFile|writev|createWriteStream)(Sync)?$/.test(
            key,
          )
        ) {
          target[key] = deny;
        }
      }
      for (const key of ['readFile', 'readFileSync', 'open', 'openSync', 'createReadStream']) {
        if (typeof target[key] === 'function') {
          const original = target[key];
          target[key] = function (value, ...args) {
            if (!sourcePath(value)) {
              return deny();
            }

            if (key === 'open' || key === 'openSync') {
              const flags = args[0];

              if (
                !(
                  flags === 'r' ||
                  (typeof flags === 'number' &&
                    (flags &
                      (filesystem.constants.O_WRONLY |
                        filesystem.constants.O_RDWR |
                        filesystem.constants.O_CREAT |
                        filesystem.constants.O_TRUNC |
                        filesystem.constants.O_APPEND)) ===
                      0)
                )
              ) {
                return deny();
              }
            }

            return original.call(this, value, ...args);
          };
        }
      }
    }
    globalThis.fetch = deny;
    globalThis.WebSocket = deny;
    process.dlopen = deny;
    process.kill = deny;
    process.chdir = deny;
    for (const key of Object.keys(console)) {
      if (typeof console[key] === 'function') {
        console[key] = deny;
      }
    }
    process.stdout.write = deny;
    process.stderr.write = deny;
    (await load('node:module')).syncBuiltinESMExports();
  } catch {
    result.failure = 'GUARD_INSTALL_FAILED';
    finish();

    return;
  }
  let z, policyModule, runtime;
  result.moduleStage = 'ZLIB_IMPORT_FAILED';
  try {
    z = await load('node:zlib');
  } catch {
    result.failure = 'MODULE_FAILURE';
    finish();

    return;
  }
  result.zstdFunction = typeof z.createZstdDecompress === 'function';
  result.moduleStage = 'POLICY_IMPORT_FAILED';
  try {
    policyModule = await load('./src/oci/public-image-policy.ts');
  } catch {
    result.failure = 'MODULE_FAILURE';
    finish();

    return;
  }
  result.policy = policyModule.PUBLIC_IMAGE_RESOURCE_POLICY === 'public-hub-resources-v2';
  result.checks = policyModule.PUBLIC_IMAGE_CHECKS_VERSION === 'trivy-0.69.3-public-archive-v2';
  const expected = {
    compressedLayer: 256 * 1024 ** 2,
    compressedTotal: 768 * 1024 ** 2,
    wireBytes: 800 * 1024 ** 2,
    expandedLayer: 512 * 1024 ** 2,
    expandedTotal: 1024 ** 3,
    scratchBytes: 2 * 1024 ** 3,
    deadlineMs: 180000,
  };
  result.limits = Object.fromEntries(
    Object.entries(expected).map(([name, value]) => [
      name,
      policyModule.PUBLIC_IMAGE_LIMITS?.[name] === value,
    ]),
  );
  result.moduleStage = 'WORKER_IMPORT_FAILED';
  try {
    runtime = await load('./src/worker/worker-runtime.ts');
  } catch {
    result.failure = 'MODULE_FAILURE';
    finish();

    return;
  }

  if (typeof runtime.publicResourceEnvelope !== 'function') {
    result.failure = 'EXPORT_MISSING';
    finish();

    return;
  }

  result.moduleStage = 'COMPLETE';
  try {
    const value = runtime.publicResourceEnvelope();
    result.resourceEnvelope = typeof value === 'boolean' ? value : 'READ_FAILED';
  } catch {
    result.resourceEnvelope = 'READ_FAILED';
  }
  finish();
}
export const AF1327_DIAGNOSTIC_PROGRAM = 'await (' + af1327DiagnosticProgram.toString() + ')();';

// Unlike SAFE_INSPECT, this projection exports NO environment entries at all and no State.Error/Health.Log text.
export const AF1327_WORKER_PROJECTION =
  '{"role":"worker","Id":{{json .Id}},"Image":{{json .Image}},"Created":{{json .Created}},' +
  '"Name":{{json .Name}},"Path":{{json .Path}},"Args":{{json .Args}},"Config":{ {{range $k,$v := .Config}}{{if ne $k "Env"}}{{json $k}}:{{json $v}},{{end}}{{end}}"__diagnoseEnd":null},' +
  '"HostConfig":{{json .HostConfig}},"Mounts":{{json .Mounts}},"AppArmorProfile":{{json .AppArmorProfile}},"ProcessLabel":{{json .ProcessLabel}},"MountLabel":{{json .MountLabel}},' +
  '"process":[{{json .State.StartedAt}},{{json .State.FinishedAt}},{{json .State.Running}},{{json .State.Status}},{{json .State.Pid}},{{json .RestartCount}},{{json .State.ExitCode}}],' +
  '"NetworkSettings":{{json .NetworkSettings}},"processSafe":{{and (not .State.OOMKilled) (not .State.Paused) (not .State.Dead) (not .State.Restarting) (eq .State.Error "")}}}';
const CONTEXT_ARGS = ['context', 'inspect', 'desktop-linux', '--format', '{{json .Endpoints.docker.Host}}'];
const INFO_ARGS = ['info', '--format', '{"id":{{json .ID}}}'];
const INSPECT_ARGS = ['container', 'inspect', '--format', AF1327_WORKER_PROJECTION, INCIDENT.worker.id];
const EXEC_ARGS = [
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
export function assertAf1327DiagnosticCommand(args) {
  need(
    [CONTEXT_ARGS, INFO_ARGS, INSPECT_ARGS, EXEC_ARGS].some((allowed) => equal(args, allowed)),
    'AF1327_COMMAND_REFUSED',
  );
}
// Capture callback counters only. Rejections retain no raw output, cause/error or argv.
export async function af1327DiagnosticDocker(args, options, execute = execFile) {
  assertAf1327DiagnosticCommand(args);
  let stdoutBytes = null,
    stderrBytes = null;
  try {
    const text = await runIsolatedDocker(args, options, (file, argv, settings, callback) =>
      execute(file, argv, { ...settings, maxBuffer: 65536 }, (error, out, err) => {
        stdoutBytes = typeof out === 'string' ? Buffer.byteLength(out) : null;
        stderrBytes = typeof err === 'string' ? Buffer.byteLength(err) : null;
        callback(error, out, '');
      }),
    );

    return { text, stdoutBytes, stderrBytes, failure: null };
  } catch (error) {
    const diagnostic = isolatedDockerDiagnostic(error);

    return { text: null, stdoutBytes, stderrBytes, failure: diagnostic?.cause ?? 'DOCKER_FAILURE' };
  }
}
function decodeProgram(text) {
  need(
    typeof text === 'string' &&
      Buffer.byteLength(text) <= 2048 &&
      text.endsWith('\n') &&
      text.split('\n').length === 2,
    'AF1327_PROGRAM_PROTOCOL',
  );
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    need(false, 'AF1327_PROGRAM_PROTOCOL');
  }

  const keys = [
    'version',
    'loader',
    'moduleStage',
    'failure',
    'zstdFunction',
    'policy',
    'checks',
    'limits',
    'resourceEnvelope',
    'sideEffectBlocked',
  ];
  need(
    value &&
      equal(Object.keys(value).sort(), keys.sort()) &&
      value.version === 1 &&
      value.loader === true &&
      [
        'GUARD_INSTALL_FAILED',
        'ZLIB_IMPORT_FAILED',
        'POLICY_IMPORT_FAILED',
        'WORKER_IMPORT_FAILED',
        'COMPLETE',
      ].includes(value.moduleStage) &&
      ['NONE', 'GUARD_INSTALL_FAILED', 'MODULE_FAILURE', 'EXPORT_MISSING'].includes(value.failure) &&
      [value.zstdFunction, value.policy, value.checks].every((v) => v === null || typeof v === 'boolean') &&
      (value.resourceEnvelope === null ||
        typeof value.resourceEnvelope === 'boolean' ||
        value.resourceEnvelope === 'READ_FAILED') &&
      typeof value.sideEffectBlocked === 'boolean',
    'AF1327_PROGRAM_PROTOCOL',
  );
  const limitKeys = [
    'compressedLayer',
    'compressedTotal',
    'wireBytes',
    'expandedLayer',
    'expandedTotal',
    'scratchBytes',
    'deadlineMs',
  ];
  need(
    value.limits === null ||
      (equal(Object.keys(value.limits).sort(), limitKeys.sort()) &&
        Object.values(value.limits).every((v) => typeof v === 'boolean')),
    'AF1327_PROGRAM_PROTOCOL',
  );
  need(
    value.moduleStage !== 'COMPLETE' ||
      (value.failure === 'NONE' && value.limits !== null && value.resourceEnvelope !== null),
    'AF1327_PROGRAM_PROTOCOL',
  );

  return value;
}

export async function diagnoseAf1327({
  root = ROOT,
  home = homedir(),
  run = af1327DiagnosticDocker,
  inspectSupervisor = inspectDeploySupervisor,
  now = () => performance.now(),
} = {}) {
  need(resolve(root) === root && fs.realpathSync(root) === root, 'AF1327_ROOT');
  const end = now() + 60000;
  const remaining = (cap) => {
    const left = Math.floor(Math.min(cap, end - now()));
    need(Number.isFinite(left) && left > 0, 'AF1327_DEADLINE');

    return left;
  };
  const state = join(root, STATE),
    parent = join(state, 'deploy-adapter-v1'),
    original = join(parent, INCIDENT.audit),
    child = join(original, FORWARD_AF1327_CHILD),
    lock = join(state, '.operation.lock');
  const guards = [state, parent, original, child, lock].map(directory);
  need(
    equal(names(original), [...FORWARD_AF1327_PREFIX, FORWARD_AF1327_CHILD].sort()) &&
      equal(names(child), ['adoption.json', 'engine.jsonl', 'failure.json']) &&
      equal(names(lock), ['deploy-adapter-owner.json']),
    'AF1327_EXACT_PREFIX',
  );
  guards.push(metadataSeal(original));
  const proofs = [];
  const read = (path, limit) => {
    const proof = capture(path, limit);
    proofs.push(proof);

    return JSON.parse(proof.bytes);
  };
  const ownerProof = capture(join(lock, 'deploy-adapter-owner.json'));
  proofs.push(ownerProof);
  need(
    equal(JSON.parse(ownerProof.bytes), { version: 2, nonce: INCIDENT.audit, kind: 'preserving-deployment' }),
    'AF1327_OWNER',
  );
  const intent = read(join(original, 'intent.json')),
    recovery = read(join(original, 'recovery.json'));
  need(
    intent.version === 2 &&
      intent.kind === 'preserving-deployment' &&
      intent.project === PROJECT &&
      intent.nonce === INCIDENT.audit &&
      intent.mode === 'app' &&
      equal(intent.services, INCIDENT.services) &&
      intent.lifecycle === false &&
      intent.source === INCIDENT.source &&
      intent.adapter === INCIDENT.adapter &&
      intent.backendSource === INCIDENT.backend &&
      typeof intent.daemon === 'string' &&
      /^[a-zA-Z0-9:-]{8,128}$/.test(intent.daemon),
    'AF1327_INTENT',
  );
  need(
    recovery.version === 2 &&
      recovery.project === PROJECT &&
      recovery.nonce === INCIDENT.audit &&
      recovery.daemon === intent.daemon &&
      equal(recovery.services, INCIDENT.services) &&
      equal(recovery.interruptedServices, INCIDENT.interruptedServices) &&
      recovery.migration === false &&
      recovery.historyMigration === 'none' &&
      recovery.historyVersion === 5 &&
      recovery.automaticDatabaseRollback === false,
    'AF1327_RECOVERY',
  );
  need(
    equal(read(join(original, 'lease.json')), { version: 2, project: PROJECT, nonce: INCIDENT.audit }) &&
      equal(read(join(original, 'failure-switchservices.json')), INCIDENT.failure) &&
      equal(read(join(original, 'start-worker-complete.json')), { role: 'worker', ...INCIDENT.worker }) &&
      equal(read(join(original, 'start-worker-submission.json')), {
        role: 'worker',
        previous: INCIDENT.worker.id,
        image: INCIDENT.worker.image,
        recreate: false,
      }),
    'AF1327_ORIGINAL_RECEIPTS',
  );
  const journal = capture(join(original, 'engine.jsonl'), 4 * 1024 ** 2);
  proofs.push(journal);
  const originalJournal = qualifyForwardAf1327Journal(journal.bytes.toString());
  const childJournal = capture(join(child, 'engine.jsonl'), 32768);
  proofs.push(childJournal);
  qualifyAf1327DiagnosticChild(childJournal.bytes.toString());
  need(
    equal(read(join(child, 'failure.json')), { version: 1, phase: 'qualified', ...INCIDENT.failure }),
    'AF1327_CHILD_FAILURE',
  );
  const adoption = read(join(child, 'adoption.json'));
  const { review, newSupervisorSession, ...authority } = adoption;
  need(
    adoption.version === 1 &&
      adoption.kind === 'exact-forward-ready-worker-af1327' &&
      adoption.audit === INCIDENT.audit &&
      adoption.originalSource === INCIDENT.source &&
      adoption.originalAdapter === INCIDENT.adapter &&
      adoption.backendSource === INCIDENT.backend &&
      adoption.source === INCIDENT.source &&
      equal(adoption.journal, originalJournal) &&
      equal(adoption.failure, INCIDENT.failure) &&
      hex(review) &&
      review === sha(JSON.stringify(authority)) &&
      hex(newSupervisorSession),
    'AF1327_ADOPTION',
  );
  const oldSupervisor = read(join(original, 'supervisor.json')),
    supervisor = inspectSupervisor(root),
    lockStat = fs.lstatSync(lock);
  need(
    oldSupervisor.version === 1 &&
      hex(oldSupervisor.session) &&
      newSupervisorSession !== oldSupervisor.session &&
      equal(oldSupervisor.identity, supervisor) &&
      equal(adoption.supervisor, supervisor) &&
      equal(adoption.lock, {
        dev: lockStat.dev,
        ino: lockStat.ino,
        owner: { stamp: ownerProof.identity, sha256: sha(ownerProof.bytes) },
      }),
    'AF1327_ADOPTION_OWNER',
  );
  const code = ['deploy-forward-af1327.mjs', 'deploy-forward-af1327-cli.mjs', 'deploy-adapter.mjs'].map(
    (name) => capture(join(root, 'scripts', name), 1024 ** 2, true),
  );
  proofs.push(...code);
  need(
    equal(
      adoption.code,
      code.slice(0, 2).map((p) => sha(p.bytes)),
    ) && adoption.qualifiedAdapter === sha(code[2].bytes),
    'AF1327_EXECUTOR_DRIFT',
  );
  need(
    Array.isArray(adoption.current?.containers) && adoption.current.containers.length === 8,
    'AF1327_ADOPTION_CONTROLS',
  );
  const expected = adoption.current.containers.find((c) => c.role === 'worker');
  need(
    expected?.Id === INCIDENT.worker.id &&
      expected.Image === INCIDENT.worker.image &&
      expected.process?.[0] === INCIDENT.worker.startedAt &&
      expected.Config?.WorkingDir === '/app/server/api' &&
      !Object.hasOwn(expected.Config, 'Env'),
    'AF1327_WORKER_AUTHORITY',
  );
  const verify = () => {
    remaining(60000);
    guards.forEach((check) => check());
    proofs.forEach((proof) => proof.verify());
    need(equal(inspectSupervisor(root), supervisor), 'AF1327_SUPERVISOR_DRIFT');
  };
  const env = {
    PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin',
    HOME: home,
    COMPOSE_DISABLE_ENV_FILE: '1',
  };
  const dispatch = async (args, connected = true) => {
    assertAf1327DiagnosticCommand(args);
    verify();
    const value = await run(args, {
      root,
      env: { ...env, ...(connected ? { DOCKER_HOST: AF1327_DIAGNOSTIC_ENDPOINT } : {}) },
      timeout: remaining(equal(args, EXEC_ARGS) ? 15000 : 5000),
    });
    verify();
    need(
      value &&
        equal(Object.keys(value).sort(), ['failure', 'stderrBytes', 'stdoutBytes', 'text']) &&
        [value.stdoutBytes, value.stderrBytes].every(
          (n) => n === null || (Number.isSafeInteger(n) && n >= 0 && n <= 131072),
        ) &&
        ((value.failure === null && typeof value.text === 'string') ||
          (value.text === null &&
            ['OUTPUT_LIMIT', 'TIMEOUT', 'SPAWN', 'EXIT_NONZERO', 'DOCKER_FAILURE'].includes(value.failure))),
      'AF1327_TRANSPORT_PROTOCOL',
    );

    return value;
  };
  const observation = async () => {
    const context = await dispatch(CONTEXT_ARGS, false);
    need(
      !context.failure && JSON.parse(context.text) === AF1327_DIAGNOSTIC_ENDPOINT,
      'AF1327_LOCAL_ENDPOINT',
    );
    const info = await dispatch(INFO_ARGS);
    need(!info.failure && equal(JSON.parse(info.text), { id: intent.daemon }), 'AF1327_DAEMON_DRIFT');
    const row = await dispatch(INSPECT_ARGS);
    need(!row.failure && row.stderrBytes === 0, 'AF1327_WORKER_INSPECT');
    const value = JSON.parse(row.text),
      safe = value.processSafe;
    delete value.processSafe;
    need(
      value.Config?.__diagnoseEnd === null && !Object.hasOwn(value.Config, 'Env'),
      'AF1327_INSPECT_PROJECTION',
    );
    delete value.Config.__diagnoseEnd;
    value.Mounts.sort((a, b) => a.Destination.localeCompare(b.Destination));
    need(
      safe === true &&
        equal(value, expected) &&
        value.Name === '/' + PROJECT + '-worker-1' &&
        value.Config.Labels?.['com.docker.compose.project'] === PROJECT &&
        value.Config.Labels?.['com.docker.compose.service'] === 'worker' &&
        value.Config.Labels?.['org.diplom.public-image-stand'] === 'v1' &&
        value.process[2] === true &&
        value.process[3] === 'running' &&
        Number.isSafeInteger(value.process[4]) &&
        value.process[4] > 0 &&
        value.process[5] === 0 &&
        value.process[6] === 0,
      'AF1327_WORKER_DRIFT',
    );

    return value;
  };
  const before = await observation();
  const execution = await dispatch(EXEC_ARGS);
  const after = await observation();
  need(equal(before, after), 'AF1327_POST_EXEC_DRIFT');
  verify();
  let diagnostic;

  if (execution.failure) {
    diagnostic = {
      version: 1,
      loader: false,
      moduleStage: execution.stdoutBytes === 0 ? 'BOOTSTRAP_FAILURE' : 'EXEC_FAILURE',
      transport: execution.failure,
    };
  } else {
    need(execution.stderrBytes === 0, 'AF1327_PROGRAM_PROTOCOL');
    diagnostic = decodeProgram(execution.text);
  }

  return {
    version: 1,
    audit: INCIDENT.audit,
    observational: true,
    lifecycle: false,
    hold: true,
    retry: false,
    workerUnchanged: true,
    evidenceUnchanged: true,
    originalSettlementUnknown: true,
    childSettlementUnknown: true,
    diagnostic,
    stdoutBytes: execution.stdoutBytes,
    stderrBytes: execution.stderrBytes,
  };
}
export function parseAf1327Diagnose(argv) {
  need(Array.isArray(argv) && argv.every((value) => typeof value === 'string'), 'AF1327_DIAGNOSTIC_USAGE');

  if (argv.length === 0 || (argv.length === 1 && ['--help', '-h'].includes(argv[0]))) {
    return { help: true };
  }

  need(equal(argv, ['--check-readonly']), 'AF1327_DIAGNOSTIC_USAGE');

  return { checkReadonly: true };
}
export async function af1327DiagnoseMain(
  argv = process.argv.slice(2),
  { diagnose = diagnoseAf1327, log = console.log } = {},
) {
  try {
    const options = parseAf1327Diagnose(argv);

    if (options.help) {
      log(AF1327_DIAGNOSTIC_HELP);

      return 0;
    }

    log(JSON.stringify({ ok: true, ...(await diagnose()) }));

    return 0;
  } catch (error) {
    log(
      JSON.stringify({
        ok: false,
        code: af1327DiagnoseDiagnostic(error),
        hold: true,
        retry: false,
        lifecycle: false,
      }),
    );

    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await af1327DiagnoseMain();
}

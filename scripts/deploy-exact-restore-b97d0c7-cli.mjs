#!/usr/bin/env node
// One incident only. No deployment completion, DB access, publication or lock removal.
import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { isDeepStrictEqual as equal } from 'node:util';
import { createDeployAdapter, ADAPTER_READY_PROBE } from './deploy-adapter.mjs';
import { PUBLIC_READY_PROBE } from './refresh-public-cve.mjs';
import { STATE, PROJECT, runIsolatedDocker } from './public-image-stand.mjs';
import {
  DEPLOY_SUPERVISOR_PROGRAM,
  hasDeploySupervisor,
  inspectDeploySupervisor,
  requireDeploySupervisor,
} from './deploy-supervisor.mjs';
import { writeExclusive, syncDirectory } from './setup-local-cve.mjs';
import { SAFE_INSPECT, decodeInspect, restoredControl } from './deploy-reconcile-restored.mjs';
import { ATTEMPT, qualifyRestoreJournal, restoreExactOld } from './deploy-exact-restore-b97d0c7.mjs';

const ENTRY = fileURLToPath(import.meta.url),
  ROOT = dirname(dirname(ENTRY));
const RECOVERY = 'exact-old-restore-b97d0c7-v1';
const WRITERS = ['api', 'worker', 'web'];
const TARGETS = ['api', 'egress', 'llm-egress', 'openai-egress', 'web', 'worker'];
const HEX = /^[a-f0-9]{64}$/;
const need = (ok, code) => {
  if (!ok) {
    throw Error(code);
  }
};
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const safeCode = (error) =>
  /^EXACT_[A-Z0-9_]+$/.test(error?.message ?? '') ? error.message : 'EXACT_VALIDATION_OR_TRANSPORT_REFUSED';
const canonical = (v) =>
  Array.isArray(v)
    ? v.map(canonical)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, canonical(v[k])]),
        )
      : v;
const digest = (v) => hash(JSON.stringify(canonical(v)));
const stamp = (s) => [s.dev, s.ino, s.uid, s.mode, s.nlink, s.size, s.mtimeMs, s.ctimeMs];
const present = (path) => fs.lstatSync(path, { throwIfNoEntry: false }) !== undefined;
// Independent incident pins prevent edited recovery/intent records selecting another container.
const OLD = Object.freeze({
  api: [
    'df6a6e0f770bf66cf713831b18a3e90062ce50536d0f68e448703f71d56732be',
    'sha256:4e6bfd6d7d17397c7b7f221017071bfb89c36eedc981931404bcec1fcc6ec271',
  ],
  worker: [
    '880ab21ac73b4b7cfe6e70fe733bf57c020a95487a19219957999bb3e87d0e26',
    'sha256:69bfb4e368e8f08e7ddfe162b628e94c35a5e6b72fa00749c5eaa213929787c1',
  ],
  web: [
    '26605392fb98ca8c5fc3c4a4b82c4d867a0aa9b51f6eb7a2b14b69e8d3571cb5',
    'sha256:2600bed41d215a0bddb31f141050510e09e20fb3bb8c12a3ba402616780c255d',
  ],
});
const DAEMON = 'e885af45-d5ea-4456-ad7e-9d1dfa757bf2';

// Shared read-only building blocks for the separate, reviewed terminalization phase.
export { OLD, DAEMON, file as exactRestoreFile, directory as exactRestoreDirectory };

function directory(path) {
  need(fs.realpathSync(path) === path, 'EXACT_SYMLINK_PATH');
  const s = fs.lstatSync(path);
  need(
    s.isDirectory() && !s.isSymbolicLink() && s.uid === process.getuid() && (s.mode & 0o7777) === 0o700,
    'EXACT_DIRECTORY',
  );
  const identity = [s.dev, s.ino, s.uid, s.mode];

  return () => {
    const t = fs.lstatSync(path);
    need(
      fs.realpathSync(path) === path && equal([t.dev, t.ino, t.uid, t.mode], identity),
      'EXACT_DIRECTORY_CHANGED',
    );
  };
}

function file(path, { opaque = false, source = false, limit = 4 * 1024 ** 2 } = {}) {
  const read = () => {
    const before = fs.lstatSync(path);
    need(
      before.isFile() &&
        !before.isSymbolicLink() &&
        before.nlink === 1 &&
        before.uid === process.getuid() &&
        (source
          ? !(before.mode & 0o022)
          : opaque
            ? [0o400, 0o600].includes(before.mode & 0o7777)
            : (before.mode & 0o7777) === 0o600) &&
        before.size <= limit,
      'EXACT_FILE',
    );
    need(fs.realpathSync(path) === path, 'EXACT_FILE_PATH');

    if (opaque) {
      need(equal(stamp(before), stamp(fs.lstatSync(path))), 'EXACT_FILE_RACE');

      return { identity: stamp(before), bytes: null };
    }

    const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      need(equal(stamp(before), stamp(fs.fstatSync(fd))), 'EXACT_FILE_RACE');
      const bytes = opaque ? null : fs.readFileSync(fd);
      need(
        equal(stamp(before), stamp(fs.fstatSync(fd))) && equal(stamp(before), stamp(fs.lstatSync(path))),
        'EXACT_FILE_RACE',
      );

      return { identity: stamp(before), ...(opaque ? {} : { sha256: hash(bytes) }), bytes };
    } finally {
      fs.closeSync(fd);
    }
  };
  const initial = read(),
    seal = { identity: initial.identity, ...(opaque ? {} : { sha256: initial.sha256 }) };

  return {
    bytes: initial.bytes,
    seal,
    verify() {
      const current = read();
      need(
        equal(current.identity, seal.identity) && (opaque || current.sha256 === seal.sha256),
        'EXACT_FILE_CHANGED',
      );
    },
  };
}

const epoch = (c) => [
  c.State.StartedAt,
  c.State.FinishedAt,
  c.State.Running,
  c.State.Status,
  c.State.Pid,
  c.RestartCount,
  c.State.ExitCode,
];
const sane = (c) =>
  c.RestartCount === 0 &&
  !c.State.Error &&
  !c.State.OOMKilled &&
  !c.State.Paused &&
  !c.State.Restarting &&
  !c.State.Dead;
const running = (c) =>
  sane(c) &&
  c.State.Running === true &&
  c.State.Status === 'running' &&
  c.State.ExitCode === 0 &&
  Number.isSafeInteger(c.State.Pid) &&
  c.State.Pid > 0;

// Same published-authority worker probe as deploy-adapter.ready; never select
// candidate/new home settings or turn a running PID into a readiness receipt.
export function oldWorkerReadinessProgram(profile, selection) {
  const worker = selection.operations
    ? `import * as z from 'node:zlib';import {PUBLIC_IMAGE_RESOURCE_POLICY as policy,PUBLIC_IMAGE_CHECKS_VERSION as checks,PUBLIC_IMAGE_LIMITS as limits} from './src/oci/public-image-policy.ts';import {publicResourceEnvelope} from './src/worker/worker-runtime.ts';if(typeof z.createZstdDecompress!=='function'||policy!=='public-hub-resources-v2'||checks!=='trivy-0.69.3-public-archive-v2'||limits.compressedLayer!==256*1024**2||limits.compressedTotal!==768*1024**2||limits.wireBytes!==800*1024**2||limits.expandedLayer!==512*1024**2||limits.expandedTotal!==1024**3||limits.scratchBytes!==2*1024**3||limits.deadlineMs!==180000||!publicResourceEnvelope())throw Error('RESOURCE_CONTRACT');`
    : '';

  if (!profile.cve) {
    return worker + ADAPTER_READY_PROBE;
  }

  const condition = "if(e.SCAN_VULN_ENABLED!=='true'||!await chainReady())throw Error('not ready');";
  need(PUBLIC_READY_PROBE.split(condition).length === 2, 'EXACT_CVE_PROBE_CONTRACT');

  return (
    worker +
    PUBLIC_READY_PROBE.replace(
      condition,
      'if(e.SCAN_VULN_ENABLED!==\'true\')throw Error(\'CVE_CONFIG\');if(!await chainReady()){console.log(\'{"ready":false,"reason":"CHAIN_NOT_READY"}\');}else{',
    ) +
    '\n}'
  );
}

export function bindApiJwt(path, api) {
  need(
    api?.Id === OLD.api[0] &&
      api.Image === OLD.api[1] &&
      api.Config?.Labels?.['com.docker.compose.service'] === 'api',
    'EXACT_JWT_API_IDENTITY',
  );
  const before = fs.lstatSync(path);
  need(
    before.isFile() &&
      !before.isSymbolicLink() &&
      before.nlink === 1 &&
      before.uid === process.getuid() &&
      [0o400, 0o600].includes(before.mode & 0o7777) &&
      before.size === 96 &&
      fs.realpathSync(path) === path,
    'EXACT_JWT_FILE',
  );
  const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  const bytes = Buffer.alloc(96);
  try {
    need(equal(stamp(before), stamp(fs.fstatSync(fd))), 'EXACT_JWT_RACE');
    let offset = 0;
    while (offset < 96) {
      const count = fs.readSync(fd, bytes, offset, 96 - offset, offset);
      need(count > 0, 'EXACT_JWT_READ');
      offset += count;
    }
    need(/^[a-f0-9]{96}$/.test(bytes.toString('ascii')) && bytes.every((b) => b < 128), 'EXACT_JWT_FORMAT');
    const env = api.Config.Env;
    need(Array.isArray(env) && env.every((v) => typeof v === 'string'), 'EXACT_JWT_ENV');
    const bindings = env.filter((v) => v.startsWith('SCAN_JWT_SECRET='));
    need(
      bindings.length === 1 && Buffer.from(bindings[0].slice('SCAN_JWT_SECRET='.length)).equals(bytes),
      'EXACT_JWT_MISMATCH',
    );
    need(
      equal(stamp(before), stamp(fs.fstatSync(fd))) && equal(stamp(before), stamp(fs.lstatSync(path))),
      'EXACT_JWT_RACE',
    );
  } finally {
    bytes.fill(0);
    fs.closeSync(fd);
  }
}

export function parseRestoreArgs(argv) {
  need(argv[0] === '--plan' || argv[0] === '--apply', 'EXACT_USAGE');

  if (argv[0] === '--plan') {
    need(argv.length === 1, 'EXACT_USAGE');

    return { apply: false };
  }

  need(
    argv.length === 5 &&
      argv[1] === '--nonce' &&
      argv[2] === ATTEMPT &&
      argv[3] === '--review' &&
      HEX.test(argv[4]),
    'EXACT_USAGE',
  );

  return { apply: true, review: argv[4] };
}

export function httpStatus(path, timeout) {
  return new Promise((resolveStatus, reject) => {
    const req = http.get(
      { host: '127.0.0.1', port: 8081, path, agent: false, headers: { Connection: 'close' } },
      (res) => {
        const code = res.statusCode;
        res.destroy();
        resolveStatus(code);
      },
    );
    const timer = setTimeout(() => req.destroy(Error('EXACT_HTTP_TIMEOUT')), timeout);
    req.on('error', () => reject(Error('EXACT_HTTP_FAILED')));
    req.on('close', () => clearTimeout(timer));
  });
}

export async function prepareExactRestore({
  root = ROOT,
  home = homedir(),
  apply = false,
  review,
  run = runIsolatedDocker,
  adapterFactory = createDeployAdapter,
  inspectSupervisor = inspectDeploySupervisor,
  requireSupervisor = requireDeploySupervisor,
  requestStatus = httpStatus,
  now = () => performance.now(),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
} = {}) {
  need(resolve(root) === root && fs.realpathSync(root) === root, 'EXACT_ROOT');
  const end = now() + 15 * 60 * 1000;
  let readinessDeadline = Infinity;
  const remaining = (cap) => {
    const time = now(),
      ms = Math.floor(Math.min(cap, end - time, readinessDeadline - time));
    need(ms > 0, time >= readinessDeadline ? 'EXACT_READINESS_TIMEOUT' : 'EXACT_DEADLINE');

    return ms;
  };
  // OS lease admission precedes any engine request or recovery-directory creation.
  const lease = apply ? requireSupervisor(root) : null;
  lease?.verify();
  const supervisorIdentity = lease ? lease.identity : inspectSupervisor(root);
  const state = join(root, STATE),
    audit = join(state, 'deploy-adapter-v1', ATTEMPT),
    lock = join(state, '.operation.lock');
  const recoveryPath = join(audit, RECOVERY);
  const guards = [state, dirname(audit), audit, lock].map(directory);
  need(!present(recoveryPath), 'EXACT_ALREADY_ATTEMPTED');
  need(equal(fs.readdirSync(lock).sort(), ['deploy-adapter-owner.json']), 'EXACT_LOCK_CONTENTS');
  const files = new Map(),
    seals = {};
  const capture = (key, path, options) => {
    const f = file(path, options);
    files.set(key, f);
    seals[key] = f.seal;

    return f;
  };
  const json = (name) => JSON.parse(files.get('audit/' + name).bytes);
  const auditNames = fs.readdirSync(audit).sort();
  need(
    auditNames.length <= 100 && auditNames.every((n) => /^[a-z][a-z0-9-]*\.(json|jsonl)$/.test(n)),
    'EXACT_AUDIT_NAMES',
  );
  const forbidden =
    /^(fenced|snapshot|helper|qualification|history-migration|history-v5-prestart|start-|restore-|publication|published|preservation|complete|recovery-v5)/;
  need(!auditNames.some((n) => forbidden.test(n)), 'EXACT_NOT_PREFENCE');
  const allowedAudit = [
    'intent.json',
    'lease.json',
    'supervisor.json',
    'recipe-old.json',
    'recipe-candidate.json',
    'recovery.json',
    'reference-custody.json',
    'built.json',
    'engine.jsonl',
    ...TARGETS.flatMap((role) => [
      `borrow-${role}.json`,
      `build-${role}-submission.json`,
      `built-${role}.json`,
    ]),
    ...WRITERS.flatMap((role) => [
      `stop-${role}-submission.json`,
      `stop-${role}-observation.json`,
      `stop-${role}-complete.json`,
    ]),
  ].sort();
  need(equal(auditNames, allowedAudit), 'EXACT_AUDIT_FILESET');
  for (const name of auditNames) {
    capture('audit/' + name, join(audit, name), {
      limit: name === 'engine.jsonl' ? 4 * 1024 ** 2 : 1024 ** 2,
    });
  }
  const owner = JSON.parse(capture('owner', join(lock, 'deploy-adapter-owner.json')).bytes);
  need(equal(owner, { version: 2, nonce: ATTEMPT, kind: 'preserving-deployment' }), 'EXACT_OWNER');
  const originalSupervisor = json('supervisor.json');
  need(
    originalSupervisor.version === 1 &&
      equal(originalSupervisor.identity, supervisorIdentity) &&
      HEX.test(originalSupervisor.session) &&
      (!lease || lease.session !== originalSupervisor.session),
    'EXACT_SUPERVISOR_IDENTITY',
  );
  need(equal(json('lease.json'), { version: 2, project: PROJECT, nonce: ATTEMPT }), 'EXACT_ORIGINAL_LEASE');
  const recovery = json('recovery.json'),
    intent = json('intent.json'),
    built = json('built.json');
  need(
    recovery.version === 2 &&
      recovery.nonce === ATTEMPT &&
      recovery.project === PROJECT &&
      recovery.daemon === DAEMON &&
      recovery.migration === false &&
      recovery.historyMigration === 'none' &&
      recovery.historyVersion === 5 &&
      recovery.oldRecipe === 'recipe-old.json' &&
      recovery.candidateRecipe === 'recipe-candidate.json',
    'EXACT_RECOVERY_SCOPE',
  );
  need(
    intent.version === 2 &&
      intent.kind === 'preserving-deployment' &&
      intent.nonce === ATTEMPT &&
      intent.project === PROJECT &&
      intent.mode === 'app' &&
      intent.daemon === DAEMON &&
      equal(intent.services, TARGETS) &&
      equal(recovery.services, TARGETS) &&
      equal(recovery.interruptedServices, TARGETS) &&
      intent.lifecycle === false,
    'EXACT_INTENT',
  );
  need(
    built.version === 1 &&
      built.nonce === ATTEMPT &&
      built.lifecycle === false &&
      built.outcome === 'candidate-built-old-site-unchanged' &&
      equal(Object.keys(built.candidates).sort(), TARGETS) &&
      equal(built.referenceCustody, recovery.referenceCustody) &&
      equal(intent.referenceCustody, recovery.referenceCustody) &&
      equal(json('reference-custody.json'), recovery.referenceCustody),
    'EXACT_BUILT',
  );
  need(
    Array.isArray(recovery.old) &&
      recovery.old.length === 8 &&
      new Set(recovery.old.map((c) => c.id)).size === 8 &&
      new Set(recovery.old.map((c) => c.role)).size === 8,
    'EXACT_OLD_NAMESPACE',
  );
  for (const role of TARGETS) {
    const old = recovery.old.find((c) => c.role === role),
      selected = intent.old.find((c) => c.role === role),
      candidate = built.candidates[role];
    need(
      old &&
        equal(selected, { role, id: old.id, image: old.image }) &&
        candidate.oldImage === old.image &&
        /^sha256:[a-f0-9]{64}$/.test(candidate.image) &&
        candidate.tag === `dip-deploy-${role}:candidate-${ATTEMPT}` &&
        equal(json(`built-${role}.json`), { role, ...candidate }),
      'EXACT_CANDIDATE_BINDING',
    );
  }
  for (const role of WRITERS) {
    const old = recovery.old.find((c) => c.role === role),
      stopped = json(`stop-${role}-complete.json`),
      observation = json(`stop-${role}-observation.json`);
    need(
      old.id === OLD[role][0] &&
        old.image === OLD[role][1] &&
        equal(json(`stop-${role}-submission.json`), { role, id: old.id, image: old.image }) &&
        stopped.id === old.id &&
        stopped.startedAt === old.startedAt &&
        Number.isFinite(Date.parse(stopped.finishedAt)) &&
        (role === 'web' ? [0, 143] : [0]).includes(stopped.exit),
      'EXACT_STOP_BINDING',
    );
    need(
      observation.role === role &&
        observation.dispatch === 'exit-zero' &&
        observation.acknowledgement === 'id' &&
        observation.sameControl === true &&
        observation.sameStart === true &&
        observation.exited === true &&
        observation.running === false &&
        observation.zeroPid === true &&
        observation.cleanWriterStop === true &&
        observation.exitCode === stopped.exit,
      'EXACT_STOP_OBSERVATION',
    );
  }
  const journal = files.get('audit/engine.jsonl').bytes;
  qualifyRestoreJournal(journal);
  const submissions = journal
    .toString()
    .trimEnd()
    .split('\n')
    .map((s) => JSON.parse(s))
    .filter((r) => r.state === 'submitted');
  const readCodes = new Set([
    'DOCKER_CONTEXT_FAILED',
    'DOCKER_INFO_FAILED',
    'CONTAINER_INSPECT_FAILED',
    'CONTAINER_CENSUS_FAILED',
    'CONTAINER_NAME_CENSUS_FAILED',
    'IMAGE_INSPECT_FAILED',
    'NETWORK_CENSUS_FAILED',
    'NETWORK_INSPECT_FAILED',
    'VOLUME_INSPECT_FAILED',
    'VOLUME_CONSUMERS_FAILED',
    'RETAINED_IMAGE_VERIFY_FAILED',
    'AUTH_SCHEMA_PROBE_FAILED',
    'HISTORY_SCHEMA_PROBE_FAILED',
    'IMAGE_REFERENCES_FAILED',
    'RETAINED_IMAGE_INSPECT_FAILED',
    'IMAGE_REFERENCE_CENSUS_FAILED',
    'IMAGE_TAG_CHECK_FAILED',
    'OLD_IMAGE_VERIFY_FAILED',
    'CANDIDATE_IMAGE_INSPECT_FAILED',
    'COMPOSE_RENDER_FAILED',
    'PEER_INSPECT_FAILED',
    'DRAIN_PROBE_FAILED',
    'STOP_INSPECT_FAILED',
  ]);
  need(
    submissions.filter((r) => r.code === 'STOP_DISPATCH_FAILED').length === 3 &&
      submissions.filter((r) => r.code === 'CANDIDATE_BUILD_FAILED').length === 6 &&
      submissions.every(
        (r) => readCodes.has(r.code) || ['STOP_DISPATCH_FAILED', 'CANDIDATE_BUILD_FAILED'].includes(r.code),
      ),
    'EXACT_ENGINE_SCOPE',
  );
  const firstStop = submissions.findIndex((r) => r.code === 'STOP_DISPATCH_FAILED');
  need(
    submissions.slice(firstStop).every((r) => readCodes.has(r.code) || r.code === 'STOP_DISPATCH_FAILED'),
    'EXACT_POSTSTOP_MUTATION',
  );
  need(submissions.filter((r) => r.code === 'STOP_INSPECT_FAILED').length === 3, 'EXACT_STOP_INSPECTIONS');
  for (const name of [
    'profile.json',
    'llm-profile.json',
    'compose.images.json',
    'compose.llm-env.json',
    'compose.cve.json',
  ]) {
    if (name === 'compose.cve.json' && !present(join(state, name))) {
      seals['published/' + name] = null;
      continue;
    }

    capture('published/' + name, join(state, name));
  }
  const jwtPath = join(state, 'scan-jwt');
  capture('jwt-identity-only', jwtPath, { opaque: true });
  const publishedProfile = JSON.parse(files.get('published/profile.json').bytes);
  const publishedSelection = JSON.parse(files.get('published/llm-profile.json').bytes);
  const workerProgram = oldWorkerReadinessProgram(publishedProfile, publishedSelection);
  // New configuration is NOT adopted; seal its identity only, never read key/config bytes.
  const settings = join(home, '.local/state/diplom-public-images/llm');
  guards.push(directory(settings));
  const settingsNames = fs.readdirSync(settings).sort();
  need(settingsNames.length <= 64, 'EXACT_SETTINGS_LIMIT');
  for (const name of settingsNames) {
    need(/^[a-zA-Z0-9_.-]{1,100}$/.test(name), 'EXACT_SETTINGS_NAME');
    capture('unpublished-identity/' + name, join(settings, name), { opaque: true });
  }
  // Bind all local script modules (including adapter validators and this CLI) to review.
  const scripts = join(root, 'scripts');
  const sourceNames = fs
    .readdirSync(scripts)
    .filter((n) => n.endsWith('.mjs'))
    .sort();
  for (const name of sourceNames) {
    capture('source/' + name, join(scripts, name), { source: true, limit: 2 * 1024 ** 2 });
  }
  const publishedNames = fs
    .readdirSync(state)
    .filter((n) => /^(profile|llm-profile|compose\..+)\.json$/.test(n))
    .sort();
  let recoveryGuard = null;
  const recoveryRecords = new Map();
  const verifyFiles = () => {
    remaining(1);
    guards.forEach((g) => g());
    lease?.verify();
    need(equal(fs.readdirSync(lock).sort(), ['deploy-adapter-owner.json']), 'EXACT_LOCK_CHANGED');
    need(
      equal(
        fs
          .readdirSync(audit)
          .filter((n) => (recoveryGuard && n === RECOVERY ? false : true))
          .sort(),
        auditNames,
      ),
      'EXACT_AUDIT_CHANGED',
    );

    if (recoveryGuard) {
      recoveryGuard();
      need(
        equal(fs.readdirSync(recoveryPath).sort(), [...recoveryRecords.keys()].sort()),
        'EXACT_RECOVERY_RECORDS_CHANGED',
      );
      recoveryRecords.forEach((f) => f.verify());
    } else {
      need(!present(recoveryPath), 'EXACT_ALREADY_ATTEMPTED');
    }

    need(equal(fs.readdirSync(settings).sort(), settingsNames), 'EXACT_SETTINGS_CHANGED');
    need(
      equal(
        fs
          .readdirSync(scripts)
          .filter((n) => n.endsWith('.mjs'))
          .sort(),
        sourceNames,
      ),
      'EXACT_SOURCE_CHANGED',
    );
    need(
      equal(
        fs
          .readdirSync(state)
          .filter((n) => /^(profile|llm-profile|compose\..+)\.json$/.test(n))
          .sort(),
        publishedNames,
      ),
      'EXACT_PUBLICATION_CHANGED',
    );
    files.forEach((f) => f.verify());
  };
  const env = {
    PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin',
    HOME: home,
    COMPOSE_DISABLE_ENV_FILE: '1',
  };
  // Captured stdout is private in-memory input ONLY. Never log, hash, persist,
  // attach or rethrow a raw transport result/error (including stdout/stderr).
  const privateRun = async (args, options) => {
    try {
      return await run(args, options);
    } catch {
      throw Error('EXACT_ENGINE_FAILED');
    }
  };
  const dispatch = async (args, endpoint, timeout = 30000) => {
    verifyFiles();
    const result = await privateRun(args, {
      root,
      env: { ...env, ...(endpoint ? { DOCKER_HOST: endpoint } : {}) },
      timeout: remaining(timeout),
    });
    verifyFiles();

    return result;
  };
  const endpoint = JSON.parse(
    await dispatch(['context', 'inspect', 'desktop-linux', '--format', '{{json .Endpoints.docker.Host}}']),
  );
  need(typeof endpoint === 'string' && /^unix:\/\/\/[^\s\0]+$/.test(endpoint), 'EXACT_LOCAL_CONTEXT');
  let apiJwtChecked = false;
  const adapter = adapterFactory({
    root,
    home,
    run: async (args, options) => {
      verifyFiles();
      const readOnly =
        args[0] === 'info' ||
        (args[0] === 'context' && args[1] === 'inspect' && args[2] === 'desktop-linux') ||
        (args[0] === 'container' && ['inspect', 'ls'].includes(args[1])) ||
        (args[0] === 'image' && args[1] === 'inspect') ||
        (args[0] === 'network' && ['inspect', 'ls'].includes(args[1])) ||
        (args[0] === 'volume' && args[1] === 'inspect');
      need(readOnly, 'EXACT_STATUS_MUTATION_FORBIDDEN');

      if (!(args[0] === 'context' && args[1] === 'inspect')) {
        need(options.env.DOCKER_HOST === endpoint, 'EXACT_CONTEXT_CHANGED');
      }

      const text = await privateRun(args, { ...options, timeout: remaining(options.timeout) });
      verifyFiles();

      if (args[0] === 'container' && args[1] === 'inspect' && !args.includes('--format')) {
        let raw;
        try {
          raw = JSON.parse(text);
        } catch {
          throw Error('EXACT_RAW_INSPECT_FORMAT');
        }
        need(Array.isArray(raw), 'EXACT_RAW_INSPECT_FORMAT');
        const apis = raw.filter(
          (c) => c.Id === OLD.api[0] || c.Config?.Labels?.['com.docker.compose.service'] === 'api',
        );

        if (apis.length) {
          need(apis.length === 1, 'EXACT_JWT_API_CARDINALITY');
          bindApiJwt(jwtPath, apis[0]);
          apiJwtChecked = true;
        }
      }

      verifyFiles();

      return text; // Unmodified raw data goes only to the trusted adapter validator.
    },
  });
  const accepted = new Map(),
    baselines = new Map(),
    readyRoles = new Set();
  let latest, topologySeal;
  const observe = async (started = []) => {
    verifyFiles();
    apiJwtChecked = false;
    const status = await adapter.status(); // Complete independent config/pins + namespace/image/network/volume validation.
    need(apiJwtChecked, 'EXACT_JWT_BINDING_NOT_OBSERVED');
    need(
      status.project === PROJECT &&
        status.daemon === DAEMON &&
        status.hold === true &&
        status.services.length === recovery.old.length,
      'EXACT_STATUS',
    );
    const refs = recovery.old.map((c) => c.id);
    const rows = decodeInspect(
      await dispatch(['container', 'inspect', '--format', SAFE_INSPECT, ...refs], endpoint),
      refs,
      'Id',
    );
    const networkNames = [
      ...new Set(rows.flatMap((c) => Object.keys(c.NetworkSettings?.Networks ?? {}))),
    ].sort();
    const volumeNames = [
      ...new Set(rows.flatMap((c) => c.Mounts.filter((m) => m.Type === 'volume').map((m) => m.Name))),
    ].sort();
    const inspectTopology = async (kind, names) => {
      if (!names.length) {
        return [];
      }

      const values = JSON.parse(await dispatch([kind, 'inspect', ...names], endpoint));
      need(
        Array.isArray(values) && equal(values.map((v) => v.Name).sort(), names),
        'EXACT_TOPOLOGY_CARDINALITY',
      );

      return values
        .sort((a, b) => a.Name.localeCompare(b.Name))
        .map((value) => {
          if (kind === 'volume') {
            return value;
          }

          const { Containers, ...immutable } = value;

          return immutable; // Endpoints change only for the admitted starts.
        });
    };
    const topology = digest({
      networks: await inspectTopology('network', networkNames),
      volumes: await inspectTopology('volume', volumeNames),
    });

    if (topologySeal) {
      need(topologySeal === topology, 'EXACT_TOPOLOGY_CHANGED');
    } else {
      topologySeal = topology;
    }

    for (const old of recovery.old) {
      const c = rows.find((c) => c.Id === old.id),
        summary = status.services.find((s) => s.name === old.role);
      need(
        c.Image === old.image &&
          c.Config.Labels['com.docker.compose.service'] === old.role &&
          summary?.id === old.id &&
          summary.image === old.image &&
          summary.running === c.State.Running &&
          sane(c),
        'EXACT_RUNTIME_IDENTITY',
      );
      const ctl = restoredControl(c);

      if (baselines.has(old.role)) {
        need(baselines.get(old.role).control === ctl, 'EXACT_CONTROL_DRIFT');
      }

      if (started.includes(old.role)) {
        need(running(c) && Date.parse(c.State.StartedAt) > Date.parse(old.startedAt), 'EXACT_START_EPOCH');

        if (readyRoles.has(old.role)) {
          need(summary.healthy, 'EXACT_READY_SERVICE_DEGRADED');
        }

        if (accepted.has(old.role)) {
          need(equal(epoch(c), accepted.get(old.role)), 'EXACT_RUNNING_EPOCH_DRIFT');
        } else {
          accepted.set(old.role, epoch(c));
        }
      } else {
        need(c.State.StartedAt === old.startedAt, 'EXACT_ORIGINAL_EPOCH');

        if (WRITERS.includes(old.role)) {
          const stopped = json(`stop-${old.role}-complete.json`);
          need(
            !c.State.Running &&
              c.State.Status === 'exited' &&
              c.State.Pid === 0 &&
              c.State.ExitCode === stopped.exit &&
              c.State.FinishedAt === stopped.finishedAt,
            'EXACT_STOPPED_EPOCH',
          );
        } else if (old.role.endsWith('volume-init')) {
          need(
            !c.State.Running && c.State.Status === 'exited' && c.State.Pid === 0 && c.State.ExitCode === 0,
            'EXACT_INITIALIZER',
          );
        } else {
          need(running(c) && summary.healthy, 'EXACT_GATEWAY');
        }

        if (baselines.has(old.role)) {
          need(equal(epoch(c), baselines.get(old.role).epoch), 'EXACT_UNTOUCHED_EPOCH');
        }
      }

      if (!baselines.has(old.role)) {
        baselines.set(old.role, { control: ctl, epoch: epoch(c) });
      }
    }
    latest = status;
    verifyFiles();

    return status;
  };
  await observe();

  if (!apply) {
    need(equal(inspectSupervisor(root), supervisorIdentity), 'EXACT_SUPERVISOR_CHANGED');
  }

  const plan = {
    version: 1,
    attempt: ATTEMPT,
    root,
    home,
    operation: 'restore-exact-old-only',
    endpoint,
    daemon: DAEMON,
    supervisorIdentity,
    seals,
    topology: topologySeal,
    runtime: Object.fromEntries(baselines),
    order: WRITERS,
    lockRetained: true,
    databaseRollback: false,
    snapshots: false,
    publication: false,
    terminalization: false,
  };
  const planHash = digest(plan);

  if (apply) {
    need(HEX.test(review ?? '') && review === planHash, 'EXACT_REVIEW_MISMATCH');
  }

  const summary = {
    outcome: 'eligible-held',
    attempt: ATTEMPT,
    review: planHash,
    order: WRITERS,
    old: Object.fromEntries(WRITERS.map((role) => [role, OLD[role][0]])),
    lockRetained: true,
    snapshots: false,
    databaseRollback: false,
  };
  let executed = false;

  return {
    summary,
    async execute() {
      need(apply && !executed, 'EXACT_APPLY_REQUIRED');
      executed = true;
      await observe();
      verifyFiles();
      fs.mkdirSync(recoveryPath, { mode: 0o700 });
      syncDirectory(audit);
      recoveryGuard = directory(recoveryPath);
      const records = recoveryRecords;
      const record = async (name, value) => {
        verifyFiles();
        records.forEach((f) => f.verify());
        need(/^[a-z][a-z0-9-]{0,79}\.json$/.test(name) && !records.has(name), 'EXACT_RECORD_NAME');
        writeExclusive(join(recoveryPath, name), JSON.stringify(value) + '\n', 0o600);
        syncDirectory(recoveryPath);
        records.set(name, file(join(recoveryPath, name)));
        records.forEach((f) => f.verify());
        verifyFiles();
      };
      await record('reviewed-plan.json', { plan, review: planHash });
      const evidence = {
        attempt: ATTEMPT,
        fenced: false,
        snapshots: false,
        migration: false,
        newStart: false,
        journal,
        candidates: TARGETS.map((role) => ({ role, image: built.candidates[role].image })),
        old: Object.fromEntries(WRITERS.map((role) => [role, { id: OLD[role][0], image: OLD[role][1] }])),
      };
      const started = [];
      try {
        await restoreExactOld({
          root,
          evidence,
          supervisor: () => lease,
          ops: {
            async verify(_evidence, roles) {
              need(equal(roles, started), 'EXACT_START_SEQUENCE');
              records.forEach((f) => f.verify());
              await observe(started);
            },
            record,
            async startExact(id) {
              const role = WRITERS[started.length];
              need(role && id === OLD[role][0], 'EXACT_START_TARGET');
              // The primitive already fsyncs intent and verifies before reaching this only mutation.
              const output = await dispatch(['container', 'start', id], endpoint);
              need(output === id + '\n' || output === id, 'EXACT_START_ACK');
              started.push(role);
              await record(`start-${role}-ack.json`, { id, acknowledgement: 'id' });
            },
            async ready(role, id) {
              need(id === OLD[role][0], 'EXACT_READY_TARGET');
              const previousDeadline = readinessDeadline;
              readinessDeadline = now() + 120000;
              try {
                for (;;) {
                  const s = await observe(started),
                    service = s.services.find((c) => c.name === role);

                  if (service.healthy) {
                    if (role !== 'worker') {
                      break;
                    }

                    const output = await dispatch(
                      [
                        'container',
                        'exec',
                        id,
                        'node',
                        '--import',
                        'tsx',
                        '--input-type=module',
                        '-e',
                        workerProgram,
                      ],
                      endpoint,
                      15000,
                    );
                    need(
                      typeof output === 'string' && Buffer.byteLength(output) <= 4096,
                      'EXACT_WORKER_READINESS_SIZE',
                    );
                    let receipt;
                    try {
                      receipt = JSON.parse(output);
                    } catch {
                      throw Error('EXACT_WORKER_READINESS_FORMAT');
                    }
                    await observe(started); // Reject process/control changes during the probe, before accepting it.

                    if (receipt?.ready === true) {
                      if (publishedProfile.cve) {
                        need(
                          receipt.manifest === publishedProfile.cve.manifestDigest &&
                            receipt.bundle === publishedProfile.cve.artifactSha256,
                          'EXACT_WORKER_CVE_BINDING',
                        );
                      }

                      await record('worker-readiness.json', {
                        id,
                        ready: true,
                        authority: 'published-old-profile',
                      });
                      break;
                    }

                    need(
                      equal(receipt, { ready: false, reason: 'CHAIN_NOT_READY' }),
                      'EXACT_WORKER_READINESS_FATAL',
                    );
                  }

                  await sleep(Math.min(500, remaining(500)));
                }
              } finally {
                readinessDeadline = previousDeadline;
              }
              readyRoles.add(role);

              if (role === 'web') {
                for (const [path, expected] of [
                  ['/', 200],
                  ['/api/v1/auth/me', 401],
                ]) {
                  await observe(started);
                  need((await requestStatus(path, remaining(5000))) === expected, 'EXACT_HTTP_STATUS');
                  await observe(started);
                }
              }
            },
          },
        });
        need(
          latest.services.filter((s) => !s.name.endsWith('volume-init')).every((s) => s.running && s.healthy),
          'EXACT_FINAL_READINESS',
        );
        const result = {
          outcome: 'restored-held',
          attempt: ATTEMPT,
          review: planHash,
          siteServing: true,
          lockRetained: true,
          terminalized: false,
          publishedProfileUnchanged: true,
          databaseRollback: false,
          snapshots: false,
        };
        await record('restored-held.json', result);
        await observe(started);

        return result;
      } catch (error) {
        // Never retry/stop a possibly started writer; do not leak raw Docker/config errors.
        try {
          await record('hold.json', {
            outcome: 'hold',
            attempt: ATTEMPT,
            code: safeCode(error),
            acknowledgedStarts: started,
            lockRetained: true,
            retryAllowed: false,
          });
        } catch {
          /* Evidence/lease drift forbids further writes. */
        }
        throw Error('EXACT_RESTORE_HOLD');
      }
    },
  };
}

export async function superviseExactRestore(root, argv, spawnChild = spawn) {
  // recover opens the EXISTING inode only. The child is THIS CLI, never deploy.mjs.
  const env = { ...process.env };
  delete env.DIP_DEPLOY_SUPERVISOR_FD;
  delete env.DIP_DEPLOY_SUPERVISOR_SESSION;

  return new Promise((resolveExit) => {
    const child = spawnChild(
      '/usr/bin/python3',
      [
        '-I',
        '-c',
        DEPLOY_SUPERVISOR_PROGRAM,
        root,
        join(root, STATE),
        process.execPath,
        ENTRY,
        'recover',
        ...argv,
      ],
      { cwd: root, env, stdio: 'inherit' },
    );
    child.once('error', () => {
      console.log(
        JSON.stringify({
          outcome: 'hold',
          attempt: ATTEMPT,
          lockRetained: true,
          code: 'EXACT_SUPERVISOR_UNAVAILABLE',
        }),
      );
      resolveExit(1);
    });
    child.once('exit', (code, signal) => resolveExit(!signal && Number.isInteger(code) ? code : 1));
  });
}
export async function main(argv = process.argv.slice(2), dependencies = {}) {
  try {
    const options = parseRestoreArgs(argv);
    const root = dependencies.root ?? ROOT;

    if (options.apply && !(dependencies.hasSupervisor ?? hasDeploySupervisor)()) {
      return await (dependencies.supervise ?? superviseExactRestore)(root, argv);
    }

    const prepared = await (dependencies.prepare ?? prepareExactRestore)({
      ...dependencies,
      root,
      ...options,
    });
    const output = options.apply ? await prepared.execute() : prepared.summary;
    (dependencies.print ?? console.log)(JSON.stringify(output));

    return 0;
  } catch (error) {
    (dependencies.print ?? console.log)(
      JSON.stringify({
        outcome: 'hold',
        attempt: ATTEMPT,
        code: safeCode(error),
        lockRetained: true,
        terminalized: false,
        nextAction: 'Preserve all evidence and locks; inspect the exact recovery audit. No automatic retry.',
      }),
    );

    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === ENTRY) {
  process.exitCode = await main();
}

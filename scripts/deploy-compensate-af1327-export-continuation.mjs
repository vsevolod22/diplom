// Exact AF1327 continuation of the expired-helper export at seq1116. Import is inert.
// The consumed f9d317 route, every historical journal and partial remain immutable.
import * as fs from 'node:fs';
import { createHash, createPublicKey, verify as verifySignature } from 'node:crypto';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { isIP } from 'node:net';
import { isDeepStrictEqual as equal } from 'node:util';
import {
  PROJECT,
  STATE,
  LABEL,
  readProfile,
  runIsolatedDocker,
  isolatedDockerDiagnostic,
  assertReconciliationHistory,
} from './public-image-stand.mjs';
import {
  createDeployAdapter,
  evidenceIndex,
  captureBuildHistory,
  legacyReferenceOrigins,
  assertFourStoreTransition,
  qualifyAdapterAuthCopy,
  adapterGatewayProbe,
} from './deploy-adapter.mjs';
import { qualifyAdapterStoreCopies } from './deploy-adapter-stores.mjs';
import {
  exactRestoreFile as file,
  exactRestoreDirectory as directory,
} from './deploy-exact-restore-b97d0c7-cli.mjs';
import {
  EXACT_FORWARD_AF1327 as INCIDENT,
  FORWARD_AF1327_PREFIX,
  FORWARD_AF1327_CHILD,
  qualifyForwardAf1327Journal,
} from './deploy-forward-af1327.mjs';
import {
  AF1327_DIAGNOSTIC_ENDPOINT as ENDPOINT,
  qualifyAf1327DiagnosticChild,
} from './deploy-af1327-diagnose.mjs';

import { requireDeploySupervisor, inspectDeploySupervisor } from './deploy-supervisor.mjs';
import { deploymentAuthority, createEngineJournal } from './deploy-authority.mjs';
import {
  readPublicLlmBinding,
  expectedPublicLlmConfig,
  validatePublicLlmImage,
  validatePublicLlmContainer,
  capturePublicLlmSource,
  capturePublicLlmRetentions,
  validateCurrentAuditHistory,
  reservationPublicLlmHelperArguments,
  validateReservationPublicLlmHelper,
  validatePublicLlmKeyVolume,
} from './public-llm-stand.mjs';
import { validateModuleApiVolume, validateOpenAiVolume } from './public-llm-source-build.mjs';
import { currentBackupDiagnostic } from './public-current-backup-transfer.mjs';
import {
  AF1327_COMPENSATION_WORKER_PROGRAM,
  AF1327_COMPENSATION_READY_FILE,
  COMPENSATION_AF1327_CHILD,
  COMPENSATION_AF1327_GUARD,
  COMPENSATION_AF1327_EXPIRY,
} from './deploy-compensate-af1327.mjs';
import {
  captureDeploymentCatalog,
  DEPLOYMENT_RETAINED_REFERENCE_LIMIT,
} from './public-llm-deployment-catalog.mjs';
import {
  validateReferenceCustody,
  custodyCompletionReferences,
  completionReferences,
  retainedReferenceHistory,
  boundedDeploymentRecord,
  referenceUnion,
  parseImageInventory,
  assertImageCapacity,
} from './deploy-reference-custody.mjs';
import { writeExclusive, syncDirectory } from './setup-local-cve.mjs';
import { CURRENT_DB_POLICY, timestampNs, evaluateDbPolicy } from '../server/api/src/worker/cve-db-policy.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const EXPORT_CONTINUATION_AF1327_CHILD = 'compensate-export-1116-af1327';
export const EXPIRED_EXPORT_PENDING_SEQ = 1116;
export const FAILED_COMPENSATION_ROUTE_SHA256 =
  'f9d3174397311359143b45e347264f4248457bc7468e1d435eb1e03918603e2f';
export const FAILED_COMPENSATION_CLI_SHA256 =
  '41b0c7552dee4dd45c010c8e3f31fda4749ccbb97b09d8102d5da8196a697568';
export const EXPIRED_EXPORT_HELPER = Object.freeze({
  id: '3d8eaf746954f885b55279e31ecbbf031d51d32375cfa7dd115d584fa37168bc',
  name: 'dip-public-images-llm-d9d9bb2afd668399e584cbf451de8a15-fenced',
  image: 'sha256:590de7be889024a44f30de6d59381ac68db5d007045ff02e69de7d44db8b60bd',
  createdAt: '2026-11-11T11:07:25.751858713Z',
  startedAt: '2026-11-11T11:07:30.645468715Z',
  finishedAt: '2026-11-11T11:12:36.271792468Z',
});
export const EXPIRED_EXPORT_CORE_BYTES = Object.freeze({ auth: 118784, ledger: 32505856, manifest: 1525 });
export const EXPIRED_EXPORT_CORE_NAMES = Object.freeze({
  auth: 'auth.sqlite',
  ledger: '.ledger.sqlite.exporting',
  manifest: 'private-manifest.json',
});
export const EXPORT_CONTINUATION_HELPER_BUDGET_MS = 280000;
export const AF1327_PHYSICAL_STORE_BYTES = Object.freeze({
  auth: 118784,
  ledger: 100401152,
  history: 618496,
  quota: 172032,
});
const PHYSICAL_PATHS = Object.freeze({
  auth: 'core/auth.sqlite',
  ledger: 'core/ledger.sqlite',
  history: 'llm/auth.sqlite',
  quota: 'llm/ledger.sqlite',
});
const FAILED_COMPENSATION_PREFIX = [
  'adoption.json',
  'copy-qualification.json',
  'engine.jsonl',
  'failure.json',
  'helper-fenced-created.json',
  'helper-fenced-start-submission.json',
  'helper-fenced-submission.json',
  'snapshots',
].sort();
const ENTRY_FILES = [
  'deploy.mjs',
  'deploy-core.mjs',
  'deploy-adapter-stores.mjs',
  'public-llm-stand.mjs',
  'deploy-supervisor.mjs',
  'deploy-authority.mjs',
  'deploy-reference-custody.mjs',
  'deploy-image-retirements.mjs',
];
const EXECUTOR_FILES = [
  'deploy-compensate-af1327-export-continuation.mjs',
  'deploy-compensate-af1327-export-continuation-cli.mjs',
  'deploy-compensate-af1327.mjs',
  'deploy-compensate-af1327-cli.mjs',
  'deploy-adapter.mjs',
  'deploy-forward-af1327.mjs',
  'deploy-forward-af1327-cli.mjs',
  'deploy-af1327-diagnose.mjs',
  'deploy-af1327-observe-ready.mjs',
  'deploy-exact-restore-b97d0c7-cli.mjs',
  'deploy-exact-restore-b97d0c7.mjs',
  ...ENTRY_FILES,
];
const PATH = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const digest = (value) => sha(JSON.stringify(value));
const hex = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const imageId = (value) => typeof value === 'string' && /^sha256:[a-f0-9]{64}$/.test(value);
const role = (c) => c.Config?.Labels?.['com.docker.compose.service'];
const names = (path) => fs.readdirSync(path).sort();
const exists = (path) => fs.lstatSync(path, { throwIfNoEntry: false }) !== undefined;
const stamp = (s) => [s.dev, s.ino, s.uid, s.mode, s.nlink, s.size, s.mtimeMs, s.ctimeMs];
const errors = new WeakMap(),
  activeBatchJournals = new WeakSet();
function need(ok, code = 'EXPORT_CONTINUATION_REFUSED') {
  if (!ok) {
    const error = Error(code);
    errors.set(error, { code });
    throw error;
  }
}

export function exportContinuationDiagnostic(error) {
  const own = errors.get(error),
    backup = currentBackupDiagnostic(error),
    docker = isolatedDockerDiagnostic(error);

  return {
    ...(own ?? {
      code: backup ? 'EXPORT_CONTINUATION_BACKUP_FAILED' : 'EXPORT_CONTINUATION_REFUSED_OR_HOLD',
    }),
    ...(backup ? { backup } : {}),
    ...(docker ? { transport: docker } : {}),
  };
}
const compensationDiagnostic = exportContinuationDiagnostic;
function finiteFailure(error, code, extra = {}) {
  const value = error && ['object', 'function'].includes(typeof error) ? error : Error(code);
  errors.set(value, { ...exportContinuationDiagnostic(value), code, ...extra });

  return value;
}

const processState = (c) => [
  c.State.StartedAt,
  c.State.FinishedAt,
  c.State.Running,
  c.State.Status,
  c.State.Pid,
  c.RestartCount,
  c.State.ExitCode,
];
const control = (c) => ({
  Id: c.Id,
  Image: c.Image,
  Name: c.Name,
  Created: c.Created,
  Path: c.Path,
  Args: c.Args,
  Config: c.Config,
  HostConfig: c.HostConfig,
  Mounts: [...c.Mounts].sort((a, b) => a.Destination.localeCompare(b.Destination)),
}); // Private Env is compared, never serialized/hashed.
function helperPublicAuthority(c) {
  // Validators check the entire real program first. Persist its public source hash, not repeated large source/Args or any Env hash.
  const value = deploymentAuthority({ containers: [c], networks: [], volumes: [] }).containers[0],
    program = c.Config.Cmd.at(-1);
  value.Config.Cmd = [...value.Config.Cmd.slice(0, -1), 'fixed-program-sha256:' + sha(program)];
  value.Args = [...value.Args.slice(0, -1), 'fixed-program-sha256:' + sha(program)];

  return value;
}

const sane = (c) =>
  c.RestartCount === 0 &&
  !c.State.Error &&
  !c.State.OOMKilled &&
  !c.State.Dead &&
  !c.State.Paused &&
  !c.State.Restarting;
const active = (c) =>
  sane(c) &&
  c.State.Running === true &&
  c.State.Status === 'running' &&
  Number.isSafeInteger(c.State.Pid) &&
  c.State.Pid > 0 &&
  c.State.ExitCode === 0;
const stopped = (c) =>
  sane(c) &&
  c.State.Running === false &&
  c.State.Status === 'exited' &&
  c.State.Pid === 0 &&
  c.State.ExitCode === 0;
const topology = (observed) => ({
  networks: observed.networks.map(({ Containers, ...rest }) => rest),
  volumes: observed.volumes,
});
const coreProgram =
  "import {chainReady} from './src/scans/scan-readiness.ts';if(!await chainReady())throw Error('CHAIN_NOT_READY');console.log('{\"coreReady\":true}');";
export { AF1327_COMPENSATION_WORKER_PROGRAM, AF1327_COMPENSATION_READY_FILE };

const volumeUuid = (value) =>
  typeof value === 'string' && /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/.test(value);
const fsInteger = (value) => Number.isSafeInteger(value) && !Object.is(value, -0);
const losslessFsInteger = (value, bigint) =>
  fsInteger(value) && typeof bigint === 'bigint' && BigInt(value) === bigint;
const VOLUME_UUID_PARSER =
  "import sys,json,plistlib,re\np=plistlib.loads(sys.stdin.buffer.read(131073))\nu=p.get('VolumeUUID');m=p.get('MountPoint')\nif not isinstance(u,str) or not re.fullmatch(r'[0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12}',u) or m!=sys.argv[1]: sys.exit(1)\nsys.stdout.write(json.dumps({'volumeUUID':u.upper(),'mountPoint':m},separators=(',',':')))";
export function parseAf1327DfMount(output) {
  need(typeof output === 'string' && Buffer.byteLength(output) <= 8192, 'EXPORT_CONTINUATION_DF_OUTPUT');
  const lines = output.trimEnd().split(/\r?\n/);
  need(
    lines.length === 2 &&
      /^Filesystem\s+(?:512|1024)-blocks\s+Used\s+Available\s+Capacity\s+Mounted on$/.test(lines[0]),
    'EXPORT_CONTINUATION_DF_FORMAT',
  );
  const row =
    /^(\/dev\/disk[0-9]+(?:s[0-9]+){1,2})\s+[0-9]{1,20}\s+[0-9]{1,20}\s+[0-9]{1,20}\s+[0-9]{1,3}%\s+(\/[^\r\n\0]*)$/.exec(
      lines[1],
    );
  need(
    row && row[2].length <= 4096 && !/[\x00-\x1F\x7F]/.test(row[2]) && resolve(row[2]) === row[2],
    'EXPORT_CONTINUATION_DF_MOUNT',
  );

  return { filesystem: row[1], mountPoint: row[2] };
}
export function readAf1327DarwinVolumeUUID(root, { run = spawnSync, io = fs } = {}) {
  need(
    typeof root === 'string' && resolve(root) === root && io.realpathSync(root) === root,
    'EXPORT_CONTINUATION_VOLUME_ROOT',
  );
  const before = io.lstatSync(root, { bigint: true });
  need(before.isDirectory() && !before.isSymbolicLink(), 'EXPORT_CONTINUATION_VOLUME_ROOT');
  const options = {
    env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LC_ALL: 'C' },
    timeout: 5000,
    maxBuffer: 131072,
  };
  const df = run('/bin/df', ['-P', root], {
    ...options,
    maxBuffer: 8192,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  need(df && !df.error && !df.signal && df.status === 0, 'EXPORT_CONTINUATION_DF_OBSERVATION');
  const { mountPoint } = parseAf1327DfMount(df.stdout);
  need(io.realpathSync(mountPoint) === mountPoint, 'EXPORT_CONTINUATION_VOLUME_MOUNT');
  const mount = io.lstatSync(mountPoint, { bigint: true });
  // /Users may be a firmlink into Data: filesystem identity, never lexical prefix, is the binding.
  need(
    mount.isDirectory() && !mount.isSymbolicLink() && mount.dev === before.dev,
    'EXPORT_CONTINUATION_VOLUME_DEVICE',
  );
  const disk = run('/usr/sbin/diskutil', ['info', '-plist', mountPoint], {
    ...options,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  need(
    disk &&
      !disk.error &&
      !disk.signal &&
      disk.status === 0 &&
      Buffer.isBuffer(disk.stdout) &&
      disk.stdout.length > 0 &&
      disk.stdout.length <= 131072,
    'EXPORT_CONTINUATION_VOLUME_OBSERVATION',
  );
  const parsed = run('/usr/bin/python3', ['-I', '-c', VOLUME_UUID_PARSER, mountPoint], {
    ...options,
    input: disk.stdout,
    encoding: 'utf8',
  });
  need(
    parsed &&
      !parsed.error &&
      !parsed.signal &&
      parsed.status === 0 &&
      typeof parsed.stdout === 'string' &&
      Buffer.byteLength(parsed.stdout) <= 8192,
    'EXPORT_CONTINUATION_VOLUME_PARSE',
  );
  let value;
  try {
    value = JSON.parse(parsed.stdout);
  } catch {
    need(false, 'EXPORT_CONTINUATION_VOLUME_PARSE');
  }
  need(
    value &&
      equal(Object.keys(value).sort(), ['mountPoint', 'volumeUUID']) &&
      value.mountPoint === mountPoint &&
      volumeUuid(value.volumeUUID),
    'EXPORT_CONTINUATION_VOLUME_UUID',
  );
  const stamp = (s) => [s.dev, s.ino, s.uid, s.gid, s.mode],
    after = io.lstatSync(root, { bigint: true }),
    mountAfter = io.lstatSync(mountPoint, { bigint: true });
  need(
    io.realpathSync(root) === root &&
      io.realpathSync(mountPoint) === mountPoint &&
      equal(stamp(before), stamp(after)) &&
      equal(stamp(mount), stamp(mountAfter)),
    'EXPORT_CONTINUATION_VOLUME_METADATA_DRIFT',
  );

  return value.volumeUUID;
}

// Fixed Darwin metadata only. The CLI exposes no path/device/volume/executor overrides.
// Per-job verification is local inode/device fencing; volume identity is reobserved at lifecycle boundaries.
export function observeAf1327CurrentFilesystem({
  root,
  platform = process.platform,
  readVolume = readAf1327DarwinVolumeUUID,
}) {
  need(
    platform === 'darwin' && resolve(root) === root && typeof readVolume === 'function',
    'EXPORT_CONTINUATION_FILESYSTEM_PLATFORM',
  );
  const paths = {
    root,
    state: join(root, STATE),
    supervisor: join(root, STATE, '.deploy-supervisor-v1.lock'),
  };
  const sample = () =>
    Object.fromEntries(
      Object.entries(paths).map(([kind, path]) => {
        need(fs.realpathSync(path) === path, 'EXPORT_CONTINUATION_FILESYSTEM_PATH');
        const n = fs.lstatSync(path),
          s = fs.lstatSync(path, { bigint: true });
        need(
          n.uid === process.getuid() &&
            !n.isSymbolicLink() &&
            losslessFsInteger(n.dev, s.dev) &&
            losslessFsInteger(n.ino, s.ino) &&
            n.ino >= 0 &&
            (kind === 'supervisor'
              ? n.isFile() && n.nlink === 1 && n.size === 0 && (n.mode & 0o7777) === 0o600
              : n.isDirectory() && (kind === 'state' ? (n.mode & 0o7777) === 0o700 : !(n.mode & 0o022))),
          'EXPORT_CONTINUATION_FILESYSTEM_SHAPE',
        );

        return [
          kind,
          {
            dev: n.dev,
            devBigint: s.dev.toString(),
            identity: (kind === 'supervisor'
              ? [s.dev, s.ino, s.uid, s.gid, s.mode, s.nlink, s.size, s.mtimeNs, s.ctimeNs]
              : [s.dev, s.ino, s.uid, s.gid, s.mode]
            ).map(String),
          },
        ];
      }),
    );
  const initial = sample();
  need(
    Object.values(initial).every(
      (s) => Object.is(s.dev, initial.root.dev) && s.devBigint === initial.root.devBigint,
    ),
    'EXPORT_CONTINUATION_FILESYSTEM_SPLIT',
  );
  const uuid = readVolume(root);
  need(volumeUuid(uuid), 'EXPORT_CONTINUATION_VOLUME_UUID');
  need(equal(sample(), initial), 'EXPORT_CONTINUATION_FILESYSTEM_OBSERVATION_DRIFT');
  const authority = {
    version: 1,
    platform: 'darwin',
    volumeUUID: uuid,
    currentDev: { type: 'number', value: initial.root.dev, bigint: initial.root.devBigint },
    paths: initial,
  };
  const verify = () => need(equal(sample(), initial), 'EXPORT_CONTINUATION_CURRENT_FILESYSTEM_DRIFT');

  return {
    authority,
    verify,
    verifyVolume() {
      verify();
      need(readVolume(root) === uuid, 'EXPORT_CONTINUATION_CURRENT_VOLUME_DRIFT');
      verify();
    },
  };
}

// Exact typed receipt comparisons, never a recursive "ignore dev" or historical-object rewrite.
// Every non-dev field/hash is checked BEFORE considering a newly acknowledged device mapping.
export function qualifyAf1327CurrentFilesystemAuthority({
  acknowledged = false,
  slots,
  volume = null,
  rawReceipts,
}) {
  need(
    typeof acknowledged === 'boolean' &&
      Array.isArray(slots) &&
      slots.length > 0 &&
      slots.length <= 128 &&
      new Set(slots.map((s) => s?.slot)).size === slots.length,
    'EXPORT_CONTINUATION_FILESYSTEM_SLOTS',
  );
  need(
    rawReceipts &&
      equal(Object.keys(rawReceipts).sort(), [
        'failedAdoptionSha256',
        'forwardAdoptionSha256',
        'originalSupervisorSha256',
      ]) &&
      Object.values(rawReceipts).every(hex),
    'EXPORT_CONTINUATION_FILESYSTEM_RAW_RECEIPTS',
  );
  const keys = (value, expected) =>
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    equal(Object.keys(value).sort(), [...expected].sort());
  const number = (value) => typeof value === 'number' && Number.isFinite(value),
    pairs = [];
  const dev = (old, current, field) => {
    need(fsInteger(old) && fsInteger(current), 'EXPORT_CONTINUATION_FILESYSTEM_DEVICE_TYPE');
    pairs.push({ field, old, current });
  };
  const stampPair = (old, current, field) => {
    need(
      Array.isArray(old) &&
        Array.isArray(current) &&
        old.length === 8 &&
        current.length === 8 &&
        old.every(number) &&
        current.every(number) &&
        fsInteger(old[1]) &&
        old[1] >= 0 &&
        fsInteger(current[1]) &&
        current[1] >= 0 &&
        equal(old.slice(1), current.slice(1)),
      'EXPORT_CONTINUATION_FILESYSTEM_NONDEV_DRIFT',
    );
    dev(old[0], current[0], field + '[0]');
  };
  for (const s of slots) {
    need(
      keys(s, ['slot', 'kind', 'historical', 'current']) &&
        typeof s.slot === 'string' &&
        /^[A-Za-z0-9_./-]{1,180}$/.test(s.slot),
      'EXPORT_CONTINUATION_FILESYSTEM_SLOT',
    );
    const h = s.historical,
      c = s.current;

    if (s.kind === 'device') {
      need(
        keys(h, ['dev', 'ino']) &&
          keys(c, ['dev', 'ino']) &&
          fsInteger(h.ino) &&
          h.ino >= 0 &&
          fsInteger(c.ino) &&
          Object.is(h.ino, c.ino),
        'EXPORT_CONTINUATION_FILESYSTEM_NONDEV_DRIFT',
      );
      dev(h.dev, c.dev, s.slot + '.dev');
    } else if (['operation-stamp', 'operation-identity'].includes(s.kind)) {
      const key = s.kind === 'operation-stamp' ? 'stamp' : 'identity';
      need(
        keys(h, ['dev', 'ino', 'owner']) &&
          keys(c, ['dev', 'ino', 'owner']) &&
          fsInteger(h.ino) &&
          h.ino >= 0 &&
          fsInteger(c.ino) &&
          Object.is(h.ino, c.ino) &&
          keys(h.owner, [key, 'sha256']) &&
          keys(c.owner, [key, 'sha256']) &&
          hex(h.owner.sha256) &&
          h.owner.sha256 === c.owner.sha256,
        'EXPORT_CONTINUATION_FILESYSTEM_NONDEV_DRIFT',
      );
      stampPair(h.owner[key], c.owner[key], s.slot + '.owner.' + key);
      dev(h.dev, c.dev, s.slot + '.dev');
    } else if (s.kind === 'file-seal') {
      need(
        h &&
          c &&
          keys(h, Object.hasOwn(h, 'sha256') ? ['identity', 'sha256'] : ['identity']) &&
          keys(c, Object.hasOwn(h, 'sha256') ? ['identity', 'sha256'] : ['identity']) &&
          (!Object.hasOwn(h, 'sha256') || (hex(h.sha256) && h.sha256 === c.sha256)),
        'EXPORT_CONTINUATION_FILESYSTEM_NONDEV_DRIFT',
      );
      stampPair(h.identity, c.identity, s.slot + '.identity');
    } else {
      need(false, 'EXPORT_CONTINUATION_FILESYSTEM_SLOT_KIND');
    }
  }
  const changes = pairs.filter((p) => !Object.is(p.old, p.current));
  need(acknowledged || changes.length === 0, 'EXPORT_CONTINUATION_FILESYSTEM_ACK_REQUIRED');
  let mapping = null;

  if (acknowledged) {
    need(
      volume?.version === 1 &&
        volume.platform === 'darwin' &&
        volumeUuid(volume.volumeUUID) &&
        keys(volume.currentDev, ['type', 'value', 'bigint']) &&
        volume.currentDev.type === 'number' &&
        fsInteger(volume.currentDev.value) &&
        typeof volume.currentDev.bigint === 'string' &&
        /^-?(0|[1-9][0-9]*)$/.test(volume.currentDev.bigint) &&
        BigInt(volume.currentDev.bigint).toString() === volume.currentDev.bigint &&
        losslessFsInteger(volume.currentDev.value, BigInt(volume.currentDev.bigint)) &&
        keys(volume.paths, ['root', 'state', 'supervisor']) &&
        Object.entries(volume.paths).every(
          ([kind, s]) =>
            keys(s, ['dev', 'devBigint', 'identity']) &&
            Object.is(s.dev, volume.currentDev.value) &&
            s.devBigint === volume.currentDev.bigint &&
            Array.isArray(s.identity) &&
            s.identity.length === (kind === 'supervisor' ? 9 : 5) &&
            s.identity.every((v) => typeof v === 'string' && /^-?(0|[1-9][0-9]*)$/.test(v)) &&
            s.identity[0] === volume.currentDev.bigint &&
            /^(0|[1-9][0-9]*)$/.test(s.identity[1]) &&
            losslessFsInteger(Number(s.identity[1]), BigInt(s.identity[1])),
        ),
      'EXPORT_CONTINUATION_FILESYSTEM_VOLUME_AUTHORITY',
    );
    // ALL typed slots must use the same pair, including unchanged pairs; a legacy slot left on oldDev is not a completed rebind.
    const first = pairs[0];
    need(
      pairs.every((p) => Object.is(p.old, first.old) && Object.is(p.current, first.current)) &&
        Object.is(first.current, volume.currentDev.value),
      'EXPORT_CONTINUATION_FILESYSTEM_MAPPING_SPLIT',
    );

    if (changes.length) {
      mapping = {
        historical: { type: 'number', value: first.old },
        current: structuredClone(volume.currentDev),
        fields: pairs.map((p) => p.field),
      };
    }
  }

  return {
    version: 1,
    mode: acknowledged ? 'new-current-filesystem' : 'historical-filesystem-strict',
    acknowledgement: acknowledged ? 'ack-current-filesystem-authority' : null,
    historicalFilesystemContinuity: acknowledged ? 'unverified' : 'strict-fields-matched',
    currentVolume: acknowledged ? structuredClone(volume) : null,
    mapping,
    rawReceipts: { ...rawReceipts },
    slots: structuredClone(slots),
  };
}

export const AF1327_CURRENT_RUNTIME_ROLES = Object.freeze([
  'worker',
  'egress',
  'llm-egress',
  'openai-egress',
]);
// Boolean marks the ONLY attachments whose IPv4 address may change in this incident.
export const AF1327_CURRENT_RUNTIME_NETWORK_SCOPE = Object.freeze({
  worker: Object.freeze({ [PROJECT + '_scan_internal']: true }),
  egress: Object.freeze({ [PROJECT + '_scan_internal']: true, [PROJECT + '_registry_uplink']: false }),
  'llm-egress': Object.freeze({ [PROJECT + '_llm_internal']: false, [PROJECT + '_llm_uplink']: false }),
  'openai-egress': Object.freeze({
    [PROJECT + '_openai_internal']: false,
    [PROJECT + '_openai_uplink']: false,
  }),
});
const runtimeRole = (c) => c.role ?? role(c);
const runtimeRunning = (c) => (c.State ? c.State.Running === true : c.process?.[2] === true);
const runtimeMac = (value) =>
  typeof value === 'string' &&
  /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(value) &&
  value.toLowerCase() !== '00:00:00:00:00:00' &&
  (parseInt(value.slice(0, 2), 16) & 1) === 0;
const runtimeIp4 = (value) => {
  need(typeof value === 'string' && isIP(value) === 4, 'EXPORT_CONTINUATION_RUNTIME_ENDPOINT_IP');

  return value.split('.').reduce((n, part) => (n << 8n) + BigInt(part), 0n);
};
function runtimeSubnet(network) {
  need(
    Array.isArray(network.IPAM?.Config) && network.IPAM.Config.length === 1,
    'EXPORT_CONTINUATION_RUNTIME_ENDPOINT_SUBNET',
  );
  const match = /^([^/]+)\/([0-9]{1,2})$/.exec(network.IPAM.Config[0].Subnet ?? '');
  need(match && Number(match[2]) <= 32, 'EXPORT_CONTINUATION_RUNTIME_ENDPOINT_SUBNET');
  const prefix = Number(match[2]),
    base = runtimeIp4(match[1]),
    mask = prefix === 0 ? 0n : (0xffffffffn << BigInt(32 - prefix)) & 0xffffffffn;
  need((base & mask) === base, 'EXPORT_CONTINUATION_RUNTIME_ENDPOINT_SUBNET');

  return { prefix, base, mask, last: base + (0xffffffffn ^ mask) };
}

export function validateAf1327RuntimeNetworkBindings(containers, networks) {
  need(
    Array.isArray(containers) &&
      Array.isArray(networks) &&
      new Set(networks.map((n) => n.Name)).size === networks.length,
    'EXPORT_CONTINUATION_RUNTIME_ENDPOINT_SCOPE',
  );
  const endpointIds = new Set(),
    sandboxIds = new Set();
  for (const c of containers) {
    if (runtimeRunning(c) && AF1327_CURRENT_RUNTIME_ROLES.includes(runtimeRole(c))) {
      const settings = c.NetworkSettings,
        scope = AF1327_CURRENT_RUNTIME_NETWORK_SCOPE[runtimeRole(c)];
      need(
        settings &&
          hex(settings.SandboxID) &&
          settings.SandboxKey === '/var/run/docker/netns/' + settings.SandboxID.slice(0, 12) &&
          !sandboxIds.has(settings.SandboxID) &&
          settings.Networks &&
          equal(Object.keys(settings.Networks).sort(), Object.keys(scope).sort()),
        'EXPORT_CONTINUATION_RUNTIME_SANDBOX',
      );
      sandboxIds.add(settings.SandboxID);
    }
  }
  for (const n of networks) {
    const members = containers.filter(
        (c) => runtimeRunning(c) && Object.hasOwn(c.NetworkSettings?.Networks ?? {}, n.Name),
      ),
      rows = n.Containers ?? {};
    need(
      hex(n.Id) && equal(Object.keys(rows).sort(), members.map((c) => c.Id).sort()),
      'EXPORT_CONTINUATION_RUNTIME_ENDPOINT_MEMBERSHIP',
    );

    if (!members.length) {
      continue;
    }

    const subnet = runtimeSubnet(n),
      ips = new Set(),
      macs = new Set();
    for (const c of members) {
      const a = c.NetworkSettings.Networks[n.Name],
        r = rows[c.Id],
        ip = runtimeIp4(a.IPAddress);
      need(
        a.NetworkID === n.Id &&
          hex(a.EndpointID) &&
          !endpointIds.has(a.EndpointID) &&
          runtimeMac(a.MacAddress) &&
          fsInteger(a.IPPrefixLen) &&
          a.IPPrefixLen === subnet.prefix &&
          (ip & subnet.mask) === subnet.base &&
          (subnet.prefix >= 31 || (ip > subnet.base && ip < subnet.last)) &&
          !ips.has(a.IPAddress) &&
          !macs.has(a.MacAddress.toLowerCase()) &&
          r &&
          r.Name === c.Name.slice(1) &&
          r.EndpointID === a.EndpointID &&
          r.MacAddress === a.MacAddress &&
          r.IPv4Address === a.IPAddress + '/' + a.IPPrefixLen,
        'EXPORT_CONTINUATION_RUNTIME_ENDPOINT_BINDING',
      );
      endpointIds.add(a.EndpointID);
      ips.add(a.IPAddress);
      macs.add(a.MacAddress.toLowerCase());
    }
  }

  return true;
}
function runtimeNetworkControls(settings, name) {
  const scope = AF1327_CURRENT_RUNTIME_NETWORK_SCOPE[name];
  need(
    scope && settings?.Networks && equal(Object.keys(settings.Networks).sort(), Object.keys(scope).sort()),
    'EXPORT_CONTINUATION_RUNTIME_NETWORK_SCOPE',
  );
  const { SandboxID, SandboxKey, Networks, ...rest } = settings;

  return {
    ...rest,
    Networks: Object.fromEntries(
      Object.entries(Networks).map(([network, a]) => {
        const { EndpointID, MacAddress, ...fixed } = a;

        if (scope[network]) {
          const { IPAddress, ...withoutIp } = fixed;

          return [network, withoutIp];
        }

        return [network, fixed];
      }),
    ),
  };
}

function runtimeNetworkRowControls(row, allowIp) {
  const { EndpointID, MacAddress, ...fixed } = row;

  if (allowIp) {
    const { IPv4Address, ...withoutIp } = fixed;

    return withoutIp;
  }

  return fixed;
}

function qualifyAf1327RuntimeEndpoints(historical, current) {
  validateAf1327RuntimeNetworkBindings(historical.containers, historical.networks);
  validateAf1327RuntimeNetworkBindings(current.containers, current.networks);
  need(
    equal(historical.networks.map((n) => n.Name).sort(), current.networks.map((n) => n.Name).sort()),
    'EXPORT_CONTINUATION_RUNTIME_NETWORK_CENSUS',
  );
  const mappings = [];
  for (const h of historical.networks) {
    const c = current.networks.find((n) => n.Name === h.Name),
      { Containers: oldRows = {}, ...oldStatic } = h,
      { Containers: newRows = {}, ...newStatic } = c;
    need(
      equal(oldStatic, newStatic) && equal(Object.keys(oldRows).sort(), Object.keys(newRows).sort()),
      'EXPORT_CONTINUATION_RUNTIME_NETWORK_STATIC_DRIFT',
    );
    for (const [id, row] of Object.entries(oldRows)) {
      const oldContainer = historical.containers.find((v) => v.Id === id),
        newContainer = current.containers.find((v) => v.Id === id),
        name = oldContainer?.role;
      need(
        oldContainer && newContainer && name === newContainer.role,
        'EXPORT_CONTINUATION_RUNTIME_NETWORK_MEMBER_DRIFT',
      );

      if (AF1327_CURRENT_RUNTIME_ROLES.includes(name)) {
        const scope = AF1327_CURRENT_RUNTIME_NETWORK_SCOPE[name];
        need(Object.hasOwn(scope, h.Name), 'EXPORT_CONTINUATION_RUNTIME_NETWORK_SCOPE');
        need(
          equal(
            runtimeNetworkRowControls(row, scope[h.Name]),
            runtimeNetworkRowControls(newRows[id], scope[h.Name]),
          ),
          'EXPORT_CONTINUATION_RUNTIME_NETWORK_ROW_DRIFT',
        );
        mappings.push({
          network: h.Name,
          networkID: h.Id,
          containerId: id,
          role: name,
          historical: structuredClone(row),
          current: structuredClone(newRows[id]),
        });
      } else {
        need(equal(row, newRows[id]), 'EXPORT_CONTINUATION_RUNTIME_NETWORK_UNAUTHORIZED_ROW');
      }
    }
  }

  return {
    scope: 'af1327-four-runtime-endpoints-v1',
    containers: historical.containers
      .filter((c) => AF1327_CURRENT_RUNTIME_ROLES.includes(c.role))
      .map((h) => ({
        role: h.role,
        Id: h.Id,
        historicalNetworkSettings: structuredClone(h.NetworkSettings),
        currentNetworkSettings: structuredClone(
          current.containers.find((c) => c.role === h.role).NetworkSettings,
        ),
      })),
    networks: mappings,
  };
}

function runtimeHistoricalDnsControls(historical, current, transitions) {
  const before = historical.HostConfig,
    after = current.HostConfig;
  need(
    before &&
      after &&
      typeof before === 'object' &&
      typeof after === 'object' &&
      !Array.isArray(before) &&
      !Array.isArray(after),
    'EXPORT_CONTINUATION_RUNTIME_DNS_REPRESENTATION_DRIFT',
  );
  const shape = (value) =>
    value === null ? 'null' : Array.isArray(value) && value.length === 0 ? 'empty-array' : null;
  let projected = historical;
  for (const field of ['Dns', 'DnsOptions', 'DnsSearch']) {
    const oldOwn = Object.hasOwn(before, field),
      newOwn = Object.hasOwn(after, field);

    if (oldOwn === newOwn && equal(before[field], after[field])) {
      continue;
    }

    const oldShape = shape(before[field]),
      newShape = shape(after[field]);
    need(
      oldOwn && newOwn && oldShape !== null && newShape !== null && oldShape !== newShape,
      'EXPORT_CONTINUATION_RUNTIME_DNS_REPRESENTATION_DRIFT',
    );

    if (projected === historical) {
      projected = { ...historical, HostConfig: { ...before } };
    }

    projected.HostConfig[field] = after[field];
    transitions.push({ role: historical.role, field: 'HostConfig.' + field, oldShape, newShape });
  }

  return projected;
}

// Called only AFTER the complete image/container/Env/topology/consumer validators.
// Version 2 projects four roles' epochs/endpoints and, with the same ack, only historical null/[] DNS representation pairs.
export function qualifyAf1327CurrentRuntimeAuthority(options) {
  need(
    options &&
      Object.keys(options).every((k) =>
        [
          'acknowledged',
          'historical',
          'current',
          'containers',
          'recoveryOld',
          'rawReceipts',
          'atMs',
        ].includes(k),
      ),
    'EXPORT_CONTINUATION_RUNTIME_ARGUMENTS',
  );
  const {
    acknowledged = false,
    historical,
    current,
    containers,
    recoveryOld,
    rawReceipts,
    atMs = Date.now(),
  } = options;
  need(
    typeof acknowledged === 'boolean' &&
      fsInteger(atMs) &&
      atMs >= 0 &&
      Array.isArray(recoveryOld) &&
      recoveryOld.length === 8 &&
      Array.isArray(containers) &&
      containers.length === 8,
    'EXPORT_CONTINUATION_RUNTIME_SCOPE',
  );
  const shape = (value) =>
    value &&
    equal(Object.keys(value).sort(), ['containers', 'networks', 'volumes']) &&
    Array.isArray(value.containers) &&
    value.containers.length === 8;
  need(
    shape(historical) &&
      shape(current) &&
      new Set(recoveryOld.map((c) => c.role)).size === 8 &&
      equal(historical.containers.map((c) => c.role).sort(), recoveryOld.map((c) => c.role).sort()) &&
      equal(current.containers.map((c) => c.role).sort(), recoveryOld.map((c) => c.role).sort()) &&
      new Set(containers.map(role)).size === 8 &&
      equal(containers.map(role).sort(), recoveryOld.map((c) => c.role).sort()) &&
      AF1327_CURRENT_RUNTIME_ROLES.every((name) => recoveryOld.some((c) => c.role === name)),
    'EXPORT_CONTINUATION_RUNTIME_ROLES',
  );
  need(
    rawReceipts &&
      equal(Object.keys(rawReceipts).sort(), [
        'failedAdoptionSha256',
        'forwardAdoptionSha256',
        'originalSupervisorSha256',
      ]) &&
      Object.values(rawReceipts).every(hex),
    'EXPORT_CONTINUATION_RUNTIME_RAW_RECEIPTS',
  );
  need(
    equal(
      current,
      deploymentAuthority({ containers, networks: current.networks, volumes: current.volumes }),
    ) && equal(historical.volumes, current.volumes),
    'EXPORT_CONTINUATION_RUNTIME_NAMESPACE_DRIFT',
  );
  const endpointMappings = acknowledged ? qualifyAf1327RuntimeEndpoints(historical, current) : null;

  if (!acknowledged) {
    need(equal(historical.networks, current.networks), 'EXPORT_CONTINUATION_RUNTIME_NAMESPACE_DRIFT');
  }

  const ns = (value) => {
    try {
      return timestampNs(
        /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/.test(value)
          ? value.slice(0, -1) + '.000000000Z'
          : value,
      );
    } catch {
      need(false, 'EXPORT_CONTINUATION_RUNTIME_TIMESTAMP');
    }
  };
  const process = (value) => {
    need(
      Array.isArray(value) &&
        value.length === 7 &&
        typeof value[0] === 'string' &&
        typeof value[1] === 'string' &&
        value[2] === true &&
        value[3] === 'running' &&
        fsInteger(value[4]) &&
        value[4] > 0 &&
        value[5] === 0 &&
        value[6] === 0,
      'EXPORT_CONTINUATION_RUNTIME_PROCESS',
    );
    const started = ns(value[0]);
    need(
      value[1] === '0001-01-01T00:00:00Z' || ns(value[1]) <= started,
      'EXPORT_CONTINUATION_RUNTIME_FINISHED_AT',
    );

    return started;
  };
  const epochs = [],
    neutralRepresentationTransitions = [];
  for (const h of historical.containers) {
    const c = current.containers.find((row) => row.role === h.role),
      old = recoveryOld.find((row) => row.role === h.role),
      raw = containers.find((row) => role(row) === h.role);
    need(c && old && raw && h.Id === old.id && h.Image === old.image, 'EXPORT_CONTINUATION_RUNTIME_ID_IMAGE');
    const compared = acknowledged ? runtimeHistoricalDnsControls(h, c, neutralRepresentationTransitions) : h;

    if (!AF1327_CURRENT_RUNTIME_ROLES.includes(h.role)) {
      need(equal(compared, c), 'EXPORT_CONTINUATION_RUNTIME_UNAUTHORIZED_ROLE_DRIFT');
      continue;
    }

    const { process: oldProcess, NetworkSettings: oldNetworks, ...oldControls } = compared,
      { process: currentProcess, NetworkSettings: currentNetworks, ...currentControls } = c;
    need(
      equal(oldControls, currentControls) &&
        equal(
          acknowledged ? runtimeNetworkControls(oldNetworks, h.role) : oldNetworks,
          acknowledged ? runtimeNetworkControls(currentNetworks, h.role) : currentNetworks,
        ) &&
        active(raw) &&
        equal(processState(raw), currentProcess),
      'EXPORT_CONTINUATION_RUNTIME_CONTROL_DRIFT',
    );
    const oldStart = process(oldProcess),
      newStart = process(currentProcess),
      created = ns(c.Created),
      floor = h.role === 'worker' ? INCIDENT.worker.startedAt : old.startedAt;
    need(
      oldProcess[0] === floor &&
        oldStart >= created &&
        newStart >= created &&
        newStart <= BigInt(atMs) * 1000000n,
      'EXPORT_CONTINUATION_RUNTIME_TIME_BOUND',
    );

    if (h.role === 'worker') {
      need(
        c.Id === INCIDENT.worker.id && c.Image === INCIDENT.worker.image,
        'EXPORT_CONTINUATION_RUNTIME_WORKER_ID',
      );
    }

    if (acknowledged) {
      need(
        newStart > oldStart && (!raw.State.Health || raw.State.Health.Status === 'healthy'),
        'EXPORT_CONTINUATION_RUNTIME_NEW_EPOCH_REQUIRED',
      );
    } else {
      need(equal(oldProcess, currentProcess), 'EXPORT_CONTINUATION_RUNTIME_ACK_REQUIRED');
    }

    epochs.push({
      role: h.role,
      Id: c.Id,
      Image: c.Image,
      Created: c.Created,
      historical: [...oldProcess],
      current: [...currentProcess],
    });
  }
  need(epochs.length === 4, 'EXPORT_CONTINUATION_RUNTIME_ROLES');

  if (!acknowledged) {
    need(equal(historical, current), 'EXPORT_CONTINUATION_RUNTIME_HISTORICAL_DRIFT');
  }

  return {
    version: 2,
    mode: acknowledged ? 'new-current-runtime' : 'historical-runtime-strict',
    acknowledgement: acknowledged ? 'ack-current-runtime-authority' : null,
    historicalRuntimeContinuity: acknowledged ? 'unverified' : 'strict-epochs-matched',
    roles: [...AF1327_CURRENT_RUNTIME_ROLES],
    epochs,
    endpointMappings,
    neutralRepresentationTransitions,
    envContract: 'existing-full-validator-and-unchanged-id-created-image',
    rawReceipts: { ...rawReceipts },
    restartWorker: false,
    restartGateways: false,
  };
}

// Serialized verbatim into the fixed helper exec. No SQLite constructors, source DB opens,
// path arguments, environment reads, network, writes or masked/normalized database bytes.
export function readAf1327PhysicalStores(io, crypto, root, checkDeadline = () => {}) {
  const check = (ok) => {
    if (!ok) {
      throw Error('AF1327_PHYSICAL_READ_REFUSED');
    }
  };
  const paths = {
    auth: 'core/auth.sqlite',
    ledger: 'core/ledger.sqlite',
    history: 'llm/auth.sqlite',
    quota: 'llm/ledger.sqlite',
  };
  const caps = {
    auth: 256 * 1024 ** 2,
    ledger: 256 * 1024 ** 2,
    history: 8 * 1024 ** 2,
    quota: 64 * 1024 ** 2,
  };
  const identity = (s) =>
    [s.dev, s.ino, s.uid, s.gid, s.mode, s.nlink, s.size, s.mtimeNs, s.ctimeNs].map(String).join(':');
  const same = (path, before) => check(identity(io.lstatSync(path, { bigint: true })) === identity(before));
  check(typeof root === 'string' && root.startsWith('/') && io.realpathSync(root) === root);
  const directories = [root, root + '/core', root + '/llm'].map((path) => {
    const before = io.lstatSync(path, { bigint: true });
    check(before.isDirectory() && !before.isSymbolicLink() && before.uid === BigInt(process.getuid()));

    return { path, before };
  });
  const files = {},
    observedFiles = [],
    sidecars = {},
    sidecarFences = [];
  let total = 0;
  const flags = io.constants.O_RDONLY | io.constants.O_NOFOLLOW | io.constants.O_NONBLOCK,
    one = Buffer.alloc(1);
  const verifySidecars = () => {
    for (const { path, before, fd } of sidecarFences) {
      checkDeadline();

      if (!before) {
        check(io.lstatSync(path, { throwIfNoEntry: false }) === undefined);
        continue;
      }

      same(path, before);
      check(
        identity(io.fstatSync(fd, { bigint: true })) === identity(before) &&
          io.readSync(fd, one, 0, 1, Number(before.size)) === 0,
      );
      same(path, before);
      check(identity(io.fstatSync(fd, { bigint: true })) === identity(before));
    }
  };
  try {
    // The real native producer can retain an empty WAL and a 32KiB advisory SHM.
    // No committed frames exist in a zero-byte WAL; SHM never supplies main-file bytes.
    // Census ALL sidecars before hashing any main file; retain their fds until the entire proof ends.
    for (const [kind, relative] of Object.entries(paths)) {
      sidecars[kind] = { walBytes: null, shmBytes: null };
      for (const suffix of ['-wal', '-shm', '-journal']) {
        checkDeadline();
        const path = root + '/' + relative + suffix,
          before = io.lstatSync(path, { bigint: true, throwIfNoEntry: false });

        if (!before) {
          sidecarFences.push({ path, before: null, fd: null });
          continue;
        }

        check(
          suffix !== '-journal' &&
            before.isFile() &&
            !before.isSymbolicLink() &&
            before.nlink === 1n &&
            before.uid === BigInt(process.getuid()) &&
            (before.mode & 0o7777n) === 0o600n &&
            (suffix === '-wal'
              ? before.size === 0n
              : before.size === 32768n && sidecars[kind].walBytes === 0),
        );
        const fd = io.openSync(path, flags);
        sidecarFences.push({ path, before, fd });
        check(identity(io.fstatSync(fd, { bigint: true })) === identity(before));
        same(path, before);
        sidecars[kind][suffix === '-wal' ? 'walBytes' : 'shmBytes'] = Number(before.size);
      }
    }
    verifySidecars();
    for (const [kind, relative] of Object.entries(paths)) {
      checkDeadline();
      const path = root + '/' + relative,
        before = io.lstatSync(path, { bigint: true }),
        bytes = Number(before.size);
      check(
        before.isFile() &&
          !before.isSymbolicLink() &&
          before.nlink === 1n &&
          before.uid === BigInt(process.getuid()) &&
          (before.mode & 0o7777n) === 0o600n &&
          Number.isSafeInteger(bytes) &&
          bytes >= 4096 &&
          bytes <= caps[kind],
      );
      total += bytes;
      check(total <= 512 * 1024 ** 2);
      observedFiles.push({ path, before });
      const fd = io.openSync(path, flags);
      try {
        check(identity(io.fstatSync(fd, { bigint: true })) === identity(before));
        const hash = crypto.createHash('sha256'),
          buffer = Buffer.alloc(65536);
        let offset = 0;
        while (offset < bytes) {
          checkDeadline();
          const n = io.readSync(fd, buffer, 0, Math.min(buffer.length, bytes - offset), offset);
          check(n > 0);
          hash.update(buffer.subarray(0, n));
          offset += n;
        }
        checkDeadline();
        check(
          io.readSync(fd, buffer, 0, 1, bytes) === 0 &&
            identity(io.fstatSync(fd, { bigint: true })) === identity(before),
        );
        same(path, before);
        files[kind] = { bytes, sha256: hash.digest('hex') };
      } finally {
        io.closeSync(fd);
      }
    }
    for (const { path, before } of observedFiles) {
      same(path, before);
    }
    verifySidecars();
    directories.forEach(({ path, before }) => same(path, before));
    checkDeadline();

    return { version: 1, files, sidecars };
  } finally {
    for (const { fd } of sidecarFences) {
      if (fd !== null) {
        io.closeSync(fd);
      }
    }
  }
}
export const AF1327_PHYSICAL_PROOF_PROGRAM =
  "const io=require('node:fs'),crypto=require('node:crypto');const read=" +
  readAf1327PhysicalStores.toString() +
  ";const deadline=Date.now()+15000;try{const result=read(io,crypto,'/backup',()=>{if(Date.now()>=deadline)throw Error();});process.stdout.write(JSON.stringify(result));}catch{process.exitCode=72;}";

// Physical hashes never leave this closure through authority, receipts or diagnostics.
export function captureAf1327PhysicalBaseline({ directory: root, guard, checkDeadline = () => {} }) {
  need(
    typeof guard === 'function' && typeof checkDeadline === 'function',
    'EXPORT_CONTINUATION_PHYSICAL_ARGUMENTS',
  );
  const rootFence = directory(root),
    dirs = ['core', 'llm'].map((name) => directory(join(root, name)));
  const check = () => {
    guard();
    rootFence();
    dirs.forEach((verify) => verify());
  };
  check();
  const read = () => {
      check();
      const value = readAf1327PhysicalStores(fs, { createHash }, root, checkDeadline);
      check();

      return value;
    },
    original = read();
  need(
    equal(
      Object.fromEntries(Object.entries(original.files).map(([kind, row]) => [kind, row.bytes])),
      AF1327_PHYSICAL_STORE_BYTES,
    ),
    'EXPORT_CONTINUATION_PHYSICAL_BASELINE_SIZE',
  );
  const identities = () =>
    Object.fromEntries(
      Object.entries(PHYSICAL_PATHS).map(([kind, path]) => {
        const s = fs.lstatSync(join(root, path), { bigint: true });

        return [
          kind,
          {
            bytes: Number(s.size),
            identity: [s.dev, s.ino, s.uid, s.gid, s.mode, s.nlink, s.size, s.mtimeNs, s.ctimeNs].map(String),
          },
        ];
      }),
    );
  const captured = identities(),
    metadata = Object.freeze(
      Object.fromEntries(
        Object.entries(captured).map(([kind, value]) => [
          kind,
          Object.freeze({ ...value, identity: Object.freeze([...value.identity]) }),
        ]),
      ),
    );
  const verify = () => {
    check();
    need(
      equal(identities(), captured) && equal(read(), original) && equal(identities(), captured),
      'EXPORT_CONTINUATION_PHYSICAL_BASELINE_DRIFT',
    );
    check();
  };
  verify();

  return Object.freeze({
    metadata,
    verify,
    accept(response) {
      need(
        response &&
          equal(Object.keys(response).sort(), ['files', 'sidecars', 'version']) &&
          response.version === 1 &&
          response.files &&
          response.sidecars &&
          equal(Object.keys(response.files).sort(), Object.keys(PHYSICAL_PATHS).sort()) &&
          Object.values(response.files).every(
            (row) =>
              row &&
              equal(Object.keys(row).sort(), ['bytes', 'sha256']) &&
              Number.isSafeInteger(row.bytes) &&
              hex(row.sha256),
          ) &&
          equal(Object.keys(response.sidecars).sort(), Object.keys(PHYSICAL_PATHS).sort()) &&
          Object.values(response.sidecars).every(
            (row) =>
              row &&
              equal(Object.keys(row).sort(), ['shmBytes', 'walBytes']) &&
              (row.walBytes === null || row.walBytes === 0) &&
              (row.shmBytes === null || (row.shmBytes === 32768 && row.walBytes === 0)),
          ),
        'EXPORT_CONTINUATION_PHYSICAL_RESPONSE',
      );
      need(equal(response.files, original.files), 'EXPORT_CONTINUATION_PHYSICAL_MISMATCH');

      return true;
    },
  });
}

// Pure exact-stage parser, also usable by independent offline fixtures. No trust is granted by caller booleans.
export function qualifyAf1327CompensationEvidence({
  intent,
  recovery,
  built,
  qualification,
  baseline,
  originalJournal,
  childJournal,
  childFailure,
  adoption,
  custody,
}) {
  need(
    intent?.version === 2 &&
      intent.kind === 'preserving-deployment' &&
      intent.project === PROJECT &&
      intent.nonce === INCIDENT.audit &&
      intent.mode === 'app' &&
      equal(intent.services, INCIDENT.services) &&
      intent.lifecycle === false &&
      intent.source === INCIDENT.source &&
      intent.adapter === INCIDENT.adapter &&
      intent.backendSource === INCIDENT.backend,
    'COMPENSATION_ORIGINAL_INTENT',
  );
  need(
    recovery?.version === 2 &&
      recovery.project === PROJECT &&
      recovery.nonce === INCIDENT.audit &&
      recovery.daemon === intent.daemon &&
      equal(recovery.services, INCIDENT.services) &&
      equal(recovery.interruptedServices, INCIDENT.interruptedServices) &&
      recovery.migration === false &&
      recovery.historyMigration === 'none' &&
      recovery.historyVersion === 5 &&
      recovery.automaticDatabaseRollback === false &&
      recovery.oldRecipe === 'recipe-old.json' &&
      recovery.candidateRecipe === 'recipe-candidate.json',
    'COMPENSATION_ORIGINAL_SCOPE',
  );
  need(
    built?.version === 1 &&
      built.nonce === INCIDENT.audit &&
      built.outcome === 'candidate-built-old-site-unchanged' &&
      built.lifecycle === false &&
      equal(Object.keys(built.candidates ?? {}).sort(), INCIDENT.services),
    'COMPENSATION_BUILT',
  );
  need(
    qualification?.auth?.migration === 'none' &&
      qualification.auth.constructorPasses === 2 &&
      qualification.auth.before === qualification.auth.expected &&
      qualification.constructorPasses === 2 &&
      qualification.ledgerUnchanged === true &&
      qualification.historyUnchanged === true &&
      qualification.quotaUnchanged === true &&
      qualification.historyProof === null &&
      qualification.liveMigration === false &&
      baseline?.historyVersion === 5 &&
      baseline.core?.auth?.logicalSha256 === qualification.auth.before,
    'COMPENSATION_QUALIFICATION',
  );
  assertFourStoreTransition(baseline, baseline, null, null);
  const journal = qualifyForwardAf1327Journal(originalJournal),
    failedChild = qualifyAf1327DiagnosticChild(childJournal);
  need(
    equal(childFailure, { version: 1, phase: 'qualified', ...INCIDENT.failure }),
    'COMPENSATION_CHILD_FAILURE',
  );
  const { review, newSupervisorSession, ...authority } = adoption ?? {};
  need(
    adoption?.version === 1 &&
      adoption.kind === 'exact-forward-ready-worker-af1327' &&
      adoption.audit === INCIDENT.audit &&
      adoption.originalSource === INCIDENT.source &&
      adoption.originalAdapter === INCIDENT.adapter &&
      adoption.backendSource === INCIDENT.backend &&
      adoption.source === INCIDENT.source &&
      equal(adoption.journal, journal) &&
      equal(adoption.failure, INCIDENT.failure) &&
      hex(review) &&
      review === digest(authority) &&
      hex(newSupervisorSession),
    'COMPENSATION_FAILED_CHILD_AUTHORITY',
  );
  need(
    equal(custody, intent.referenceCustody) &&
      equal(custody, recovery.referenceCustody) &&
      equal(custody, built.referenceCustody) &&
      equal(custody, adoption.referenceCustody) &&
      equal(baseline, adoption.baseline),
    'COMPENSATION_CUSTODY_BASELINE',
  );
  need(
    Array.isArray(recovery.old) &&
      recovery.old.length === 8 &&
      new Set(recovery.old.map((c) => c.id)).size === 8 &&
      new Set(recovery.old.map((c) => c.role)).size === 8 &&
      recovery.old.every((c) => hex(c.id) && imageId(c.image) && Number.isFinite(Date.parse(c.startedAt))),
    'COMPENSATION_OLD_IDENTITIES',
  );

  return { journal, failedChild };
}

// Exact additional failed attempt only. It grants no settlement, restart or partial-reuse authority.
export function qualifyAf1327ExpiredExportAttempt({
  adoption,
  copyQualification,
  submission,
  created,
  startSubmission,
  failure,
  journal,
  originalStage,
  baseline,
  custody,
  root,
  home,
}) {
  need(
    equal(failure, { version: 1, code: 'COMPENSATION_REFUSED_OR_HOLD', hold: true, retry: false }),
    'EXPORT_CONTINUATION_FAILURE',
  );
  const { review, newSupervisorSession, ...authority } = adoption ?? {};
  need(
    adoption?.version === 1 &&
      adoption.kind === 'exact-af1327-published-old-degraded-compensation' &&
      adoption.audit === INCIDENT.audit &&
      adoption.root === root &&
      adoption.home === home &&
      adoption.endpoint === ENDPOINT &&
      adoption.originalSource === INCIDENT.source &&
      adoption.originalAdapter === INCIDENT.adapter &&
      adoption.backendSource === INCIDENT.backend &&
      hex(review) &&
      review === digest(authority) &&
      hex(newSupervisorSession) &&
      equal(adoption.journals, originalStage) &&
      equal(adoption.referenceCustody, custody) &&
      adoption.restartWorker === false &&
      adoption.replaceGateway === false &&
      adoption.migration === false &&
      adoption.databaseRollback === false &&
      adoption.publication === false &&
      adoption.globalReadOnly === false,
    'EXPORT_CONTINUATION_FAILED_ADOPTION',
  );
  need(
    adoption.seals?.['executor/deploy-compensate-af1327.mjs']?.sha256 === FAILED_COMPENSATION_ROUTE_SHA256 &&
      adoption.seals?.['executor/deploy-compensate-af1327-cli.mjs']?.sha256 ===
        FAILED_COMPENSATION_CLI_SHA256,
    'EXPORT_CONTINUATION_FAILED_SOURCE',
  );
  need(
    copyQualification?.historyVersion === 5 &&
      copyQualification.migration === false &&
      copyQualification.auth?.migration === 'none' &&
      copyQualification.auth.constructorPasses === 2 &&
      copyQualification.auth.before === baseline.core.auth.logicalSha256 &&
      copyQualification.auth.expected === copyQualification.auth.before &&
      copyQualification.copies?.constructorPasses === 2 &&
      copyQualification.copies.ledgerUnchanged === true &&
      copyQualification.copies.historyUnchanged === true &&
      copyQualification.copies.quotaUnchanged === true &&
      copyQualification.copies.historyProof === null,
    'EXPORT_CONTINUATION_COPY_QUALIFICATION',
  );
  need(
    equal(submission, {
      name: EXPIRED_EXPORT_HELPER.name,
      image: EXPIRED_EXPORT_HELPER.image,
      purpose: 'backup',
    }) &&
      equal(created, { id: EXPIRED_EXPORT_HELPER.id }) &&
      equal(startSubmission, { id: EXPIRED_EXPORT_HELPER.id }),
    'EXPORT_CONTINUATION_HELPER_RECEIPTS',
  );
  need(
    typeof journal === 'string' && Buffer.byteLength(journal) <= 4 * 1024 ** 2 && journal.endsWith('\n'),
    'EXPORT_CONTINUATION_JOURNAL',
  );
  let rows;
  try {
    rows = journal
      .slice(0, -1)
      .split('\n')
      .map((line) => JSON.parse(line));
  } catch {
    need(false, 'EXPORT_CONTINUATION_JOURNAL');
  }
  need(rows.length === EXPIRED_EXPORT_PENDING_SEQ * 2 - 1, 'EXPORT_CONTINUATION_PENDING_SEQUENCE');
  const reads = new Set([
    'COMPENSATION_CONTEXT',
    'COMPENSATION_DAEMON',
    'COMPENSATION_PEERS',
    'COMPENSATION_CENSUS',
    'COMPENSATION_IMAGES',
    'COMPENSATION_NETWORK_CENSUS',
    'COMPENSATION_NETWORKS',
    'COMPENSATION_VOLUMES',
    'COMPENSATION_VOLUME_CONSUMERS',
    'COMPENSATION_HELPER_INSPECT',
    'COMPENSATION_HELPER_READY',
    'COMPENSATION_EXPORT',
  ]);
  const codes = [];
  for (let i = 0; i < rows.length; i += 2) {
    const row = rows[i];
    need(
      row &&
        equal(Object.keys(row).sort(), ['code', 'seq', 'state']) &&
        row.seq === i / 2 + 1 &&
        row.state === 'submitted' &&
        (reads.has(row.code) ||
          ['COMPENSATION_HELPER_CREATE', 'COMPENSATION_HELPER_START'].includes(row.code)),
      'EXPORT_CONTINUATION_JOURNAL_ROW',
    );
    codes.push(row.code);

    if (i + 1 < rows.length) {
      need(
        equal(rows[i + 1], { seq: row.seq, state: 'settled', exit: 0 }),
        'EXPORT_CONTINUATION_JOURNAL_SETTLEMENT',
      );
    }
  }
  need(
    codes.at(-1) === 'COMPENSATION_EXPORT' &&
      equal(
        codes.filter((code) => !reads.has(code)),
        ['COMPENSATION_HELPER_CREATE', 'COMPENSATION_HELPER_START'],
      ) &&
      codes.indexOf('COMPENSATION_HELPER_READY') > codes.indexOf('COMPENSATION_HELPER_START') &&
      codes.indexOf('COMPENSATION_EXPORT') > codes.indexOf('COMPENSATION_HELPER_READY'),
    'EXPORT_CONTINUATION_EXACT_PHASE',
  );

  return {
    sha256: sha(journal),
    settled: EXPIRED_EXPORT_PENDING_SEQ - 1,
    pending: {
      seq: EXPIRED_EXPORT_PENDING_SEQ,
      code: 'COMPENSATION_EXPORT',
      readOnly: true,
      settlementUnknown: true,
    },
  };
}

function assertReadonlyJob(job) {
  need(
    job &&
      equal(Object.keys(job).sort(), ['args', 'key']) &&
      typeof job.key === 'string' &&
      Array.isArray(job.args) &&
      job.args.every((s) => typeof s === 'string' && s.length <= 2048),
    'EXPORT_CONTINUATION_BATCH_JOB',
  );
  const a = job.args,
    tail = a.slice(2),
    volume = (value) => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(value);
  const exact = (key, args) => job.key === key && equal(a, args);
  need(
    exact('context', [
      'context',
      'inspect',
      'desktop-linux',
      '--format',
      '{{json .Endpoints.docker.Host}}',
    ]) ||
      exact('info', ['info', '--format', '{"id":{{json .ID}}}']) ||
      exact('labelCensus', [
        'container',
        'ls',
        '--all',
        '--filter',
        `label=com.docker.compose.project=${PROJECT}`,
        '--format',
        '{{.ID}}',
        '--no-trunc',
      ]) ||
      exact('nameCensus', [
        'container',
        'ls',
        '--all',
        '--filter',
        `name=${PROJECT}`,
        '--format',
        '{{.ID}}',
        '--no-trunc',
      ]) ||
      exact('networkCensus', [
        'network',
        'ls',
        '--filter',
        `label=com.docker.compose.project=${PROJECT}`,
        '--format',
        '{{.Name}}',
      ]) ||
      (job.key === 'peers' &&
        a[0] === 'container' &&
        a[1] === 'inspect' &&
        tail.length === 8 &&
        tail.every(hex)) ||
      (['expiredHelper', 'activeHelper'].includes(job.key) &&
        a[0] === 'container' &&
        a[1] === 'inspect' &&
        tail.length === 1 &&
        tail.every(hex)) ||
      (job.key === 'images' &&
        a[0] === 'image' &&
        a[1] === 'inspect' &&
        tail.length > 0 &&
        tail.length <= 8 &&
        tail.every(imageId)) ||
      (job.key === 'networks' &&
        a[0] === 'network' &&
        a[1] === 'inspect' &&
        tail.length > 0 &&
        tail.length <= 16 &&
        tail.every((n) => n.startsWith(PROJECT + '_') && volume(n))) ||
      (job.key === 'volumes' &&
        a[0] === 'volume' &&
        a[1] === 'inspect' &&
        tail.length === 5 &&
        tail.every(volume)) ||
      (/^consumer[0-4]$/.test(job.key) &&
        a.length === 8 &&
        a[0] === 'container' &&
        a[1] === 'ls' &&
        a[2] === '--all' &&
        a[3] === '--filter' &&
        a[4].startsWith('volume=') &&
        volume(a[4].slice(7)) &&
        equal(a.slice(5), ['--format', '{{.ID}}', '--no-trunc'])),
    'EXPORT_CONTINUATION_BATCH_COMMAND',
  );
}

// One truthful journal envelope owns both dependent waves. Individual jobs NEVER touch the journal.
// Every started job is drained, including its post-guard, before validation/failure can escape.
export async function runAf1327ReadBatch(
  jobs,
  {
    run = runIsolatedDocker,
    guard,
    options,
    journal = null,
    nextWave,
    validate = (first, second) => ({ first, second }),
    remaining = (cap) => cap,
    now = () => performance.now(),
    onBatch = () => {},
  } = {},
) {
  need(
    typeof guard === 'function' &&
      options?.env?.DOCKER_HOST === ENDPOINT &&
      options.env.PATH === PATH &&
      options.env.COMPOSE_DISABLE_ENV_FILE === '1',
    'EXPORT_CONTINUATION_BATCH_ARGUMENTS',
  );
  const start = now();
  let active = 0,
    maxInFlight = 0,
    total = 0;
  const checkJobs = (values) => {
    need(
      Array.isArray(values) &&
        values.length > 0 &&
        values.length <= 8 &&
        new Set(values.map((v) => v?.key)).size === values.length,
      'EXPORT_CONTINUATION_BATCH_BOUND',
    );
    values.forEach(assertReadonlyJob);
  };
  checkJobs(jobs);
  need(
    journal === null ||
      (journal && typeof journal.submit === 'function' && typeof journal.settle === 'function'),
    'EXPORT_CONTINUATION_BATCH_JOURNAL',
  );
  need(journal === null || !activeBatchJournals.has(journal), 'EXPORT_CONTINUATION_BATCH_IN_FLIGHT');

  if (journal) {
    activeBatchJournals.add(journal);
  }

  const wave = async (values) => {
    checkJobs(values);
    const outcomes = await Promise.allSettled(
      values.map(async (job) => {
        let text, caught;
        try {
          guard();
          const timeout = Math.floor(Math.min(5000, remaining(5000)));
          need(timeout > 0, 'EXPORT_CONTINUATION_BATCH_DEADLINE');
          const env = { ...options.env };

          if (job.key === 'context') {
            delete env.DOCKER_HOST;
          }

          active++;
          maxInFlight = Math.max(maxInFlight, active);
          total++;
          try {
            text = await run(job.args, { ...options, env, timeout });
          } finally {
            active--;
          }
        } catch (error) {
          caught = error;
        }
        try {
          guard();
        } catch (error) {
          caught ??= error;
        }

        if (caught) {
          throw finiteFailure(caught, 'EXPORT_CONTINUATION_READ_JOB', { job: job.key });
        }

        need(
          typeof text === 'string' && Buffer.byteLength(text) <= 4 * 1024 ** 2,
          'EXPORT_CONTINUATION_BATCH_OUTPUT',
        );

        return text;
      }),
    );
    need(active === 0, 'EXPORT_CONTINUATION_BATCH_NOT_DRAINED');
    const failed = outcomes.findIndex((value) => value.status === 'rejected');

    if (failed >= 0) {
      throw finiteFailure(
        outcomes[failed].reason,
        exportContinuationDiagnostic(outcomes[failed].reason).code,
        { job: values[failed].key },
      );
    }

    return Object.fromEntries(values.map((job, i) => [job.key, outcomes[i].value]));
  };
  try {
    guard();
    journal?.submit('EXPORT_CONTINUATION_READONLY_BATCH');
    const first = await wave(jobs),
      second = nextWave ? await wave(nextWave(first)) : {};
    const result = await validate(first, second);
    guard();
    journal?.settle();
    guard();
    onBatch({ jobs: total, maxInFlight, elapsedMs: Math.max(0, Math.floor(now() - start)), ok: true });

    return result;
  } catch (error) {
    need(active === 0, 'EXPORT_CONTINUATION_BATCH_NOT_DRAINED');
    onBatch({ jobs: total, maxInFlight, elapsedMs: Math.max(0, Math.floor(now() - start)), ok: false });
    throw error;
  } finally {
    if (journal) {
      activeBatchJournals.delete(journal);
    }
  }
}

function statusRequest(path, timeout) {
  need(['/', '/api/v1/auth/me'].includes(path), 'COMPENSATION_HTTP_SCOPE');

  return new Promise((done, reject) => {
    const request = http.get(
      { host: '127.0.0.1', port: 8081, path, agent: false, headers: { Connection: 'close' } },
      (response) => {
        const status = response.statusCode;
        response.destroy();
        done(status);
      },
    );
    const timer = setTimeout(() => request.destroy(Error('COMPENSATION_HTTP_TIMEOUT')), timeout);
    request.on('error', () => reject(Error('COMPENSATION_HTTP_FAILED')));
    request.on('close', () => clearTimeout(timer));
  });
}

// Library-only injected transports/clocks/readers support owned offline fixtures; the CLI exposes none.
export async function prepareAf1327ExportContinuation({
  root = ROOT,
  home = homedir(),
  apply = false,
  review,
  ackExpiredExport,
  ackCurrentFilesystemAuthority,
  ackCurrentRuntimeAuthority,
  run = runIsolatedDocker,
  Database,
  inspectSupervisor = inspectDeploySupervisor,
  requireSupervisor = requireDeploySupervisor,
  observeFilesystem = observeAf1327CurrentFilesystem,
  requestStatus = statusRequest,
  now = () => performance.now(),
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  checkpoint = async () => {},
  adapterFactory = createDeployAdapter,
  catalogReader = captureDeploymentCatalog,
  retentionsReader = capturePublicLlmRetentions,
  historyReader = captureBuildHistory,
  otherHistoryCheck = (value) => {
    validateCurrentAuditHistory(value);
    assertReconciliationHistory(value);
  },
} = {}) {
  need(
    typeof apply === 'boolean' &&
      (ackCurrentFilesystemAuthority === undefined || typeof ackCurrentFilesystemAuthority === 'boolean') &&
      (ackCurrentRuntimeAuthority === undefined || typeof ackCurrentRuntimeAuthority === 'boolean') &&
      (ackCurrentRuntimeAuthority !== true || ackCurrentFilesystemAuthority === true) &&
      (apply
        ? hex(review) && ackExpiredExport === true
        : review === undefined && ackExpiredExport === undefined),
    'EXPORT_CONTINUATION_ARGUMENTS',
  );
  need(
    resolve(root) === root &&
      fs.realpathSync(root) === root &&
      typeof home === 'string' &&
      home.startsWith('/'),
    'COMPENSATION_ROOT',
  );
  const deadline = now() + 1200000;
  let helperDeadline = null,
    failureRecording = false;
  const remaining = (cap) => {
    const n = Math.floor(
      Math.min(
        cap,
        deadline - now(),
        failureRecording || helperDeadline === null ? Infinity : helperDeadline - now(),
      ),
    );
    need(
      Number.isFinite(n) && n > 0,
      helperDeadline !== null && now() >= helperDeadline
        ? 'EXPORT_CONTINUATION_HELPER_DEADLINE'
        : 'EXPORT_CONTINUATION_DEADLINE',
    );

    return n;
  };
  const lease = apply ? requireSupervisor(root) : null;
  lease?.verify();
  const supervisor = lease?.identity ?? inspectSupervisor(root);
  const state = join(root, STATE),
    parent = join(state, 'deploy-adapter-v1'),
    original = join(parent, INCIDENT.audit);
  const failedChild = join(original, FORWARD_AF1327_CHILD),
    failedCompensation = join(original, COMPENSATION_AF1327_CHILD),
    child = join(original, EXPORT_CONTINUATION_AF1327_CHILD);
  const lock = join(state, '.operation.lock'),
    archivedLock = join(original, 'operation.lock'),
    guardPath = join(state, COMPENSATION_AF1327_GUARD);
  const archiveParent = join(state, 'exact-recovery-compensations'),
    archive = join(archiveParent, 'adapter-export-1116-' + INCIDENT.audit);
  const otherGuards = [
    '.reconcile-build-only.lock',
    '.reconcile-network-only.lock',
    '.reconcile-running-build-only.lock',
  ].map((name) => join(state, name));
  need(
    !exists(child) &&
      !exists(archivedLock) &&
      !exists(guardPath) &&
      !exists(archive) &&
      otherGuards.every((path) => !exists(path)),
    'COMPENSATION_ALREADY_ATTEMPTED_OR_FOREIGN_GUARD',
  );
  const guards = [state, parent, original, failedChild, failedCompensation].map(directory);
  let lockGuard = directory(lock),
    created = false,
    moved = false,
    claimed = false,
    guardArchived = false,
    sealed = false;
  need(
    equal(
      names(original),
      [...FORWARD_AF1327_PREFIX, FORWARD_AF1327_CHILD, COMPENSATION_AF1327_CHILD].sort(),
    ) &&
      equal(names(failedChild), ['adoption.json', 'engine.jsonl', 'failure.json']) &&
      equal(names(failedCompensation), FAILED_COMPENSATION_PREFIX) &&
      equal(names(lock), ['deploy-adapter-owner.json']),
    'EXPORT_CONTINUATION_EXACT_PREFIX',
  );
  const proofs = [],
    seals = {};
  const capture = (key, path, options) => {
    const p = file(path, options);
    proofs.push(p);
    seals[key] = p.seal;

    return p;
  };
  const read = (name, options) =>
    JSON.parse(capture('original/' + name, join(original, name), options).bytes);
  let owner = capture('owner', join(lock, 'deploy-adapter-owner.json'));
  need(
    equal(JSON.parse(owner.bytes), { version: 2, nonce: INCIDENT.audit, kind: 'preserving-deployment' }),
    'COMPENSATION_OWNER',
  );
  const intent = read('intent.json'),
    recovery = read('recovery.json'),
    built = read('built.json'),
    qualification = read('qualification.json'),
    baseline = read('snapshot-fenced.json');
  const custody = read('reference-custody.json'),
    adoption = read(FORWARD_AF1327_CHILD + '/adoption.json');
  const originalJournal = capture('original/engine.jsonl', join(original, 'engine.jsonl')).bytes.toString();
  const childJournal = capture(
    'original/failed-engine.jsonl',
    join(failedChild, 'engine.jsonl'),
  ).bytes.toString();
  const stage = qualifyAf1327CompensationEvidence({
    intent,
    recovery,
    built,
    qualification,
    baseline,
    originalJournal,
    childJournal,
    childFailure: read(FORWARD_AF1327_CHILD + '/failure.json'),
    adoption,
    custody,
  });
  const failedAdoption = read(COMPENSATION_AF1327_CHILD + '/adoption.json'),
    failedCopyQualification = read(COMPENSATION_AF1327_CHILD + '/copy-qualification.json');
  const failedSubmission = read(COMPENSATION_AF1327_CHILD + '/helper-fenced-submission.json'),
    failedCreated = read(COMPENSATION_AF1327_CHILD + '/helper-fenced-created.json'),
    failedStartSubmission = read(COMPENSATION_AF1327_CHILD + '/helper-fenced-start-submission.json'),
    failedFailure = read(COMPENSATION_AF1327_CHILD + '/failure.json');
  const failedJournal = capture(
    'failed-compensation/engine',
    join(failedCompensation, 'engine.jsonl'),
  ).bytes.toString();
  const expiredStage = qualifyAf1327ExpiredExportAttempt({
    adoption: failedAdoption,
    copyQualification: failedCopyQualification,
    submission: failedSubmission,
    created: failedCreated,
    startSubmission: failedStartSubmission,
    failure: failedFailure,
    journal: failedJournal,
    originalStage: stage,
    baseline,
    custody,
    root,
    home,
  });
  need(
    equal(read('failure-switchservices.json'), INCIDENT.failure) &&
      equal(read('lease.json'), { version: 2, project: PROJECT, nonce: INCIDENT.audit }),
    'COMPENSATION_ORIGINAL_FAILURE_LEASE',
  );
  const oldSupervisor = read('supervisor.json'),
    lockStat = fs.lstatSync(lock);
  need(
    oldSupervisor.version === 1 &&
      hex(oldSupervisor.session) &&
      adoption.newSupervisorSession !== oldSupervisor.session &&
      (!apply ||
        (lease.session !== oldSupervisor.session &&
          lease.session !== adoption.newSupervisorSession &&
          lease.session !== failedAdoption.newSupervisorSession)),
    'EXPORT_CONTINUATION_SUPERVISOR_SESSION',
  );
  // Historical filesystem slots are qualified together with ALL sealed source/publication bytes before the first engine read.
  let filesystemObservation = null,
    filesystemAuthority = null;
  need(
    equal(read('start-worker-complete.json'), { role: 'worker', ...INCIDENT.worker }) &&
      equal(read('start-worker-submission.json'), {
        role: 'worker',
        previous: INCIDENT.worker.id,
        image: INCIDENT.worker.image,
        recreate: false,
      }),
    'COMPENSATION_WORKER_RECEIPTS',
  );
  const workerOrigin = recovery.old.find((c) => c.role === 'worker');
  need(
    workerOrigin?.id === INCIDENT.worker.id &&
      workerOrigin.image === INCIDENT.worker.image &&
      workerOrigin.startedAt !== INCIDENT.worker.startedAt,
    'COMPENSATION_WORKER_ORIGIN',
  );
  const helper = read('helper-fenced-complete.json');
  need(
    helper.exit === 0 && helper.removed === true && helper.namespaceVerified === true,
    'COMPENSATION_ORIGINAL_HELPER',
  );
  need(
    equal(names(join(original, 'snapshots')), ['fenced']) &&
      equal(names(join(original, 'snapshots/fenced')), ['core', 'llm']),
    'COMPENSATION_ORIGINAL_SNAPSHOTS',
  );
  const publication = [
    'profile.json',
    'llm-profile.json',
    'compose.images.json',
    'compose.llm-env.json',
    'compose.cve.json',
  ];
  for (const name of publication) {
    capture('published/' + name, join(state, name));
  }
  need(
    !names(state).some((name) => name.startsWith('.adapter-pending-') || name.startsWith('.llm-pending-')),
    'COMPENSATION_PUBLICATION_PENDING',
  );
  const profile = readProfile(root),
    selection = readPublicLlmBinding(root),
    pins = JSON.parse(file(join(state, 'compose.images.json')).bytes);
  need(
    profile?.cve &&
      selection?.version === 7 &&
      equal(adoption.published, selection) &&
      equal(adoption.desired, selection),
    'COMPENSATION_PUBLISHED_SCOPE',
  );
  const model = expectedPublicLlmConfig(root, profile.cve, selection),
    roles = Object.keys(model.services).sort(),
    apiProgram = adapterGatewayProbe(selection) + coreProgram;
  need(
    roles.length === 8 &&
      equal(roles, recovery.old.map((c) => c.role).sort()) &&
      equal(Object.keys(pins), ['services']) &&
      equal(Object.keys(pins.services).sort(), roles) &&
      roles.every((name) =>
        equal(pins.services[name], { image: recovery.old.find((c) => c.role === name).image }),
      ),
    'COMPENSATION_PUBLISHED_PINS',
  );
  const source = capturePublicLlmSource(root, { moduleapi: true });
  guards.push(source.verify);
  need(
    digest(source.manifest.files.map((f) => ({ path: f.path, digest: f.digest }))) === INCIDENT.source,
    'COMPENSATION_SOURCE',
  );
  const entries = ENTRY_FILES.map((name) =>
    capture('entry/' + name, join(root, 'scripts', name), { source: true, limit: 1024 ** 2 }),
  );
  need(
    equal(
      entries.map((p) => sha(p.bytes)),
      intent.entrySources,
    ) && equal(adoption.entrySources, intent.entrySources),
    'COMPENSATION_ENTRY_SOURCE',
  );
  for (const name of EXECUTOR_FILES.filter((name) => !ENTRY_FILES.includes(name))) {
    capture('executor/' + name, join(root, 'scripts', name), { source: true, limit: 1024 ** 2 });
  }
  need(
    seals['executor/deploy-compensate-af1327.mjs'].sha256 === FAILED_COMPENSATION_ROUTE_SHA256 &&
      seals['executor/deploy-compensate-af1327-cli.mjs'].sha256 === FAILED_COMPENSATION_CLI_SHA256,
    'EXPORT_CONTINUATION_OLD_EXECUTOR_CHANGED',
  );
  need(
    adoption.qualifiedAdapter === seals['executor/deploy-adapter.mjs'].sha256 &&
      equal(
        adoption.code,
        ['deploy-forward-af1327.mjs', 'deploy-forward-af1327-cli.mjs'].map(
          (name) => seals['executor/' + name].sha256,
        ),
      ),
    'COMPENSATION_FAILED_EXECUTOR',
  );
  const authPaths = ['src/auth/auth.store.ts', 'src/auth/auth.controller.ts'],
    authHash = createHash('sha256');
  for (const name of authPaths) {
    authHash
      .update(name)
      .update('\0')
      .update(
        capture('backend/' + name, join(root, 'server/api', name), { source: true, limit: 1024 ** 2 }).bytes,
      )
      .update('\0');
  }
  need(authHash.digest('hex') === INCIDENT.backend, 'COMPENSATION_BACKEND_SOURCE');
  const catalog = catalogReader(root),
    retentions = retentionsReader(root),
    legacy = legacyReferenceOrigins(catalog, retentions);
  const history = historyReader(root, INCIDENT.audit, legacy, () => remaining(1));
  otherHistoryCheck(root);
  validateReferenceCustody(custody, INCIDENT.audit, history.references);
  const references = custodyCompletionReferences(custody, INCIDENT.audit, built.candidates);
  const completionBase = {
    version: custody.version === 2 ? 4 : 3,
    project: PROJECT,
    nonce: INCIDENT.audit,
    outcome: 'old-restored',
    ...references,
    referenceCustody: custody,
  };
  completionReferences(completionBase, INCIDENT.audit);
  // Validate the direct borrowed origins, not a new borrower-as-owner chain; use the reader's retired-filtered union below.
  retainedReferenceHistory({
    legacy,
    completions: [
      ...history.completions,
      { nonce: INCIDENT.audit, sha256: digest(completionBase), record: completionBase },
    ],
  });
  const retained = referenceUnion([
    ...history.references,
    ...references.references,
    ...references.borrowedReferences,
  ]);
  need(retained.length <= DEPLOYMENT_RETAINED_REFERENCE_LIMIT, 'COMPENSATION_RETAINED_CAPACITY');
  const originalEvidence = evidenceIndex(original, () => remaining(1));
  const beforeCompensation = originalEvidence.filter(
    (e) => e.path !== COMPENSATION_AF1327_CHILD && !e.path.startsWith(COMPENSATION_AF1327_CHILD + '/'),
  );
  need(
    equal(beforeCompensation, failedAdoption.originalEvidence) &&
      adoption.evidence ===
        digest(
          beforeCompensation.filter(
            (e) => e.path !== FORWARD_AF1327_CHILD && !e.path.startsWith(FORWARD_AF1327_CHILD + '/'),
          ),
        ),
    'EXPORT_CONTINUATION_HISTORICAL_EVIDENCE',
  );
  need(equal(names(join(failedCompensation, 'snapshots')), ['fenced']), 'EXPORT_CONTINUATION_PARTIAL_LAYOUT');
  for (const entry of originalEvidence.filter((e) =>
    e.path.startsWith(COMPENSATION_AF1327_CHILD + '/snapshots/fenced/'),
  )) {
    const relative = entry.path.slice((COMPENSATION_AF1327_CHILD + '/snapshots/fenced/').length);
    need(
      entry.directory
        ? ['core', 'llm'].includes(relative)
        : /^(core|llm)\/(private-manifest\.json|auth\.sqlite|ledger\.sqlite|\.(auth|ledger)\.sqlite\.exporting)$/.test(
            relative,
          ),
      'EXPORT_CONTINUATION_PARTIAL_LAYOUT',
    );
  }
  for (const [kind, expected] of Object.entries(EXPIRED_EXPORT_CORE_BYTES)) {
    const name = EXPIRED_EXPORT_CORE_NAMES[kind],
      entry = originalEvidence.find(
        (e) => e.path === COMPENSATION_AF1327_CHILD + '/snapshots/fenced/core/' + name,
      );
    need(entry && !entry.directory && entry.bytes === expected, 'EXPORT_CONTINUATION_RETAINED_PARTIAL');
  }
  need(originalEvidence.length + 140 < 256, 'COMPENSATION_EVIDENCE_CAPACITY');
  const retainedBytes = originalEvidence.reduce((n, e) => n + (e.bytes ?? 0), 0),
    snapshotBytes = originalEvidence
      .filter((e) => e.path.startsWith('snapshots/fenced/'))
      .reduce((n, e) => n + (e.bytes ?? 0), 0);
  need(
    retainedBytes + 3 * snapshotBytes + 32 * 1024 ** 2 <= 4 * 1024 ** 3,
    'COMPENSATION_EVIDENCE_BYTE_CAPACITY',
  );
  const stamps = originalEvidence.map((e) => ({
    path: join(original, e.path),
    identity: stamp(fs.lstatSync(join(original, e.path))),
  }));
  const jwt = capture('jwt-identity', join(state, 'scan-jwt'), { opaque: true, limit: 96 });
  let privateJwt = file(join(state, 'scan-jwt'), { limit: 96 });
  need(/^[a-f0-9]{96}$/.test(privateJwt.bytes.toString()), 'COMPENSATION_JWT_FORMAT');
  // The public authority contains metadata-only JWT identity, never its bytes or digest.
  const secret = privateJwt.bytes.toString();
  guards.push(privateJwt.verify);
  privateJwt = null;
  let guardFence = null,
    guardIntent = null,
    archiveFence = null,
    journal = null,
    readBatchActive = false,
    expiredRetired = false,
    activeHelper = null,
    expiredControl = null;
  let lastFiniteFailure = null;
  const ownProofs = [],
    childNames = new Set(),
    batchMetrics = { batches: 0, jobs: 0, maxInFlight: 0, elapsedMs: 0 };
  const stable = () => {
    remaining(1);
    lease?.verify();
    filesystemObservation?.verify();
    guards.forEach((check) => check());
    lockGuard();
    owner.verify();
    proofs.forEach((p) => p.verify());
    ownProofs.forEach((p) => p.verify());
    need(
      equal(
        names(original),
        [
          ...FORWARD_AF1327_PREFIX,
          FORWARD_AF1327_CHILD,
          COMPENSATION_AF1327_CHILD,
          ...(created ? [EXPORT_CONTINUATION_AF1327_CHILD] : []),
          ...(sealed ? ['complete.json'] : []),
          ...(moved ? ['operation.lock'] : []),
        ].sort(),
      ),
      'EXPORT_CONTINUATION_ORIGINAL_PREFIX_DRIFT',
    );
    for (const p of stamps) {
      need(equal(stamp(fs.lstatSync(p.path)), p.identity), 'COMPENSATION_ORIGINAL_EVIDENCE_DRIFT');
    }
    need(
      otherGuards.every((path) => !exists(path)),
      'COMPENSATION_FOREIGN_GUARD',
    );
    need(
      !names(state).some(
        (name) => name.startsWith('.adapter-pending-') || name.startsWith('.llm-pending-'),
      ) &&
        ['.profile.pending', '.compose.cve.pending', '.compose.images.pending'].every(
          (name) => !exists(join(state, name)),
        ),
      'COMPENSATION_PUBLICATION_DRIFT',
    );

    if (created) {
      need(equal(names(child), [...childNames].sort()), 'COMPENSATION_CHILD_FILESET_DRIFT');
    }

    need(
      equal(names(moved ? archivedLock : lock), ['deploy-adapter-owner.json']),
      'COMPENSATION_OWNER_FILESET',
    );

    if (claimed && !guardArchived) {
      guardFence();
    } else if (!claimed) {
      need(!exists(guardPath), 'COMPENSATION_GUARD_COLLISION');
    }

    catalog.verify();
    retentions.verify();
    history.verify();

    if (!apply) {
      need(equal(inspectSupervisor(root), supervisor), 'COMPENSATION_SUPERVISOR_DRIFT');
    }

    remaining(1);
  };
  const env = { PATH, HOME: home, COMPOSE_DISABLE_ENV_FILE: '1', DOCKER_HOST: ENDPOINT };
  const queries = new Set([
    'container/inspect',
    'container/ls',
    'image/inspect',
    'image/ls',
    'network/ls',
    'network/inspect',
    'volume/inspect',
  ]);
  const request = async (args, code = 'COMPENSATION_ENGINE', cap = 30000) => {
    need(!readBatchActive && !failureRecording, 'EXPORT_CONTINUATION_BATCH_IN_FLIGHT');
    stable();
    need(Array.isArray(args) && args.every((v) => typeof v === 'string'), 'COMPENSATION_ENGINE_ARGUMENTS');

    if (sealed) {
      need(
        queries.has(args.slice(0, 2).join('/')) ||
          args[0] === 'info' ||
          args[0] === 'context' ||
          equal(args, [
            'container',
            'exec',
            INCIDENT.worker.id,
            'node',
            '--import',
            'tsx',
            '--input-type=module',
            '-e',
            AF1327_COMPENSATION_WORKER_PROGRAM,
          ]) ||
          equal(args, [
            'container',
            'exec',
            recovery.old.find((c) => c.role === 'api').id,
            'node',
            '--import',
            'tsx',
            '--input-type=module',
            '-e',
            apiProgram,
          ]),
        'COMPENSATION_SEALED_MUTATION',
      );
    }

    if (journal && !sealed) {
      journal.submit(code);
    }

    let text;
    try {
      text = await run(args, {
        root,
        env: args[0] === 'context' ? { PATH, HOME: home, COMPOSE_DISABLE_ENV_FILE: '1' } : env,
        timeout: remaining(cap),
      });
    } catch (error) {
      const bridged = finiteFailure(error, code);
      lastFiniteFailure ??= exportContinuationDiagnostic(bridged);
      throw bridged;
    }
    need(typeof text === 'string' && Buffer.byteLength(text) <= 4 * 1024 ** 2, 'COMPENSATION_OUTPUT_LIMIT');

    if (journal && !sealed) {
      journal.settle();
    }

    stable();

    return text;
  };
  let peers = null,
    images = null,
    firstTopology = null,
    starting = null,
    apiReady = false,
    runtimeAuthority = null,
    runtimeEndpointPins = null;
  const describe = async () => {
    need(!readBatchActive, 'EXPORT_CONTINUATION_BATCH_IN_FLIGHT');
    const netNames = Object.values(model.networks)
        .map((n) => n.name)
        .sort(),
      volumeNames = [...new Set(Object.values(model.volumes).map((v) => v.name))].sort();
    need(volumeNames.length === 5, 'EXPORT_CONTINUATION_FIVE_VOLUMES');
    readBatchActive = true;
    const job = (key, args) => ({ key, args }),
      lines = (text) => text.trim().split('\n').filter(Boolean).sort();
    let cs, helperRows;
    const firstJobs = [
      job('context', ['context', 'inspect', 'desktop-linux', '--format', '{{json .Endpoints.docker.Host}}']),
      job('info', ['info', '--format', '{"id":{{json .ID}}}']),
      job('peers', [
        'container',
        'inspect',
        ...roles.map((name) => recovery.old.find((c) => c.role === name).id),
      ]),
      job('labelCensus', [
        'container',
        'ls',
        '--all',
        '--filter',
        `label=com.docker.compose.project=${PROJECT}`,
        '--format',
        '{{.ID}}',
        '--no-trunc',
      ]),
      job('nameCensus', [
        'container',
        'ls',
        '--all',
        '--filter',
        `name=${PROJECT}`,
        '--format',
        '{{.ID}}',
        '--no-trunc',
      ]),
      job('networkCensus', [
        'network',
        'ls',
        '--filter',
        `label=com.docker.compose.project=${PROJECT}`,
        '--format',
        '{{.Name}}',
      ]),
      ...(!expiredRetired ? [job('expiredHelper', ['container', 'inspect', EXPIRED_EXPORT_HELPER.id])] : []),
      ...(activeHelper ? [job('activeHelper', ['container', 'inspect', activeHelper.id])] : []),
    ];
    try {
      const observed = await runAf1327ReadBatch(firstJobs, {
        run,
        guard: stable,
        options: { root, env },
        journal: sealed ? null : journal,
        remaining,
        now,
        onBatch: (value) => {
          batchMetrics.batches++;
          batchMetrics.jobs += value.jobs;
          batchMetrics.maxInFlight = Math.max(batchMetrics.maxInFlight, value.maxInFlight);
          batchMetrics.elapsedMs += value.elapsedMs;
        },
        nextWave: (first) => {
          need(
            JSON.parse(first.context) === ENDPOINT && equal(JSON.parse(first.info), { id: intent.daemon }),
            'EXPORT_CONTINUATION_CONTEXT_DAEMON',
          );
          cs = JSON.parse(first.peers);
          need(
            Array.isArray(cs) &&
              cs.length === 8 &&
              new Set(cs.map((c) => c.Id)).size === 8 &&
              equal(cs.map(role).sort(), roles),
            'COMPENSATION_NAMESPACE',
          );
          for (const c of cs) {
            const old = recovery.old.find((value) => value.role === role(c));
            need(c.Id === old.id && c.Image === old.image, 'COMPENSATION_OLD_ID_IMAGE');
          }
          helperRows = [];
          for (const [key, id] of [
            ...(!expiredRetired ? [['expiredHelper', EXPIRED_EXPORT_HELPER.id]] : []),
            ...(activeHelper ? [['activeHelper', activeHelper.id]] : []),
          ]) {
            const rows = JSON.parse(first[key]);
            need(
              Array.isArray(rows) && rows.length === 1 && rows[0].Id === id,
              'EXPORT_CONTINUATION_HELPER_CARDINALITY',
            );
            helperRows.push(rows[0]);
          }
          const ids = [...cs, ...helperRows].map((c) => c.Id).sort();
          need(
            equal(lines(first.labelCensus), ids) && equal(lines(first.nameCensus), ids),
            'COMPENSATION_FOREIGN_CONTAINER',
          );
          need(equal(lines(first.networkCensus), netNames), 'COMPENSATION_FOREIGN_NETWORK');

          return [
            job('images', ['image', 'inspect', ...new Set(cs.map((c) => c.Image))]),
            job('networks', ['network', 'inspect', ...netNames]),
            job('volumes', ['volume', 'inspect', ...volumeNames]),
            ...volumeNames.map((name, i) =>
              job('consumer' + i, [
                'container',
                'ls',
                '--all',
                '--filter',
                `volume=${name}`,
                '--format',
                '{{.ID}}',
                '--no-trunc',
              ]),
            ),
          ];
        },
        validate: (_first, second) => {
          const im = JSON.parse(second.images);
          need(
            Array.isArray(im) &&
              im.length === new Set(cs.map((c) => c.Image)).size &&
              new Set(im.map((i) => i.Id)).size === im.length,
            'COMPENSATION_IMAGE_CENSUS',
          );
          const byRole = Object.fromEntries(cs.map((c) => [role(c), im.find((i) => i.Id === c.Image)]));
          for (const c of cs) {
            const name = role(c),
              old = recovery.old.find((row) => row.role === name);
            need(
              c.Id === old.id && c.Image === old.image && c.Name === `/${PROJECT}-${name}-1`,
              'COMPENSATION_OLD_ID_IMAGE',
            );
            validatePublicLlmImage(byRole[name], name, selection);
            validatePublicLlmContainer(
              c,
              name,
              model.services[name],
              byRole[name],
              model,
              { images: byRole, secret },
              selection,
            );
            const cmd = [...(c.Config.Entrypoint ?? []), ...c.Config.Cmd];
            need(c.Path === cmd[0] && equal(c.Args, cmd.slice(1)), 'COMPENSATION_COMMAND');

            if (peers) {
              need(equal(control(c), control(peers.get(name))), 'COMPENSATION_CONTROL_DRIFT');

              if (ackCurrentRuntimeAuthority === true && AF1327_CURRENT_RUNTIME_ROLES.includes(name)) {
                need(
                  equal(c.NetworkSettings, peers.get(name).NetworkSettings),
                  'EXPORT_CONTINUATION_RUNTIME_NETWORK_PIN_DRIFT',
                );
              }

              if (name !== starting) {
                need(equal(processState(c), processState(peers.get(name))), 'COMPENSATION_EPOCH_DRIFT');
              }
            } else if (['api', 'web'].includes(name)) {
              const stop = read('stop-' + name + '-complete.json'),
                obs = read('stop-' + name + '-observation.json');
              need(
                stopped(c) &&
                  c.State.StartedAt === old.startedAt &&
                  stop.id === c.Id &&
                  stop.exit === 0 &&
                  stop.startedAt === c.State.StartedAt &&
                  stop.finishedAt === c.State.FinishedAt &&
                  obs.sameControl === true &&
                  obs.sameStart === true &&
                  obs.cleanWriterStop === true &&
                  obs.dispatch === 'exit-zero' &&
                  obs.acknowledgement === 'id' &&
                  obs.exited === true &&
                  obs.running === false &&
                  obs.zeroPid === true &&
                  obs.exitCode === 0,
                'COMPENSATION_STOP_PROOF',
              );
            } else if (AF1327_CURRENT_RUNTIME_ROLES.includes(name)) {
              need(active(c), 'COMPENSATION_PEER_PROCESS');
            } else if (name.endsWith('volume-init')) {
              need(stopped(c) && c.State.StartedAt === old.startedAt, 'COMPENSATION_INITIALIZER');
            } else {
              need(false, 'EXPORT_CONTINUATION_RUNTIME_ROLE');
            }

            if (name === 'worker') {
              need(
                active(c) && c.Id === INCIDENT.worker.id && c.Image === INCIDENT.worker.image,
                'COMPENSATION_WORKER_DRIFT',
              );
            }

            if (ackCurrentRuntimeAuthority === true && AF1327_CURRENT_RUNTIME_ROLES.includes(name)) {
              need(
                active(c) && (!c.State.Health || c.State.Health.Status === 'healthy'),
                'EXPORT_CONTINUATION_RUNTIME_HEALTH_DRIFT',
              );
            }

            if (apiReady && name === 'api') {
              need(active(c) && c.State.Health?.Status === 'healthy', 'COMPENSATION_API_HEALTH_LOST');
            }
          }
          const expired = helperRows.find((c) => c.Id === EXPIRED_EXPORT_HELPER.id),
            current = activeHelper ? helperRows.find((c) => c.Id === activeHelper.id) : null;

          if (!expiredRetired) {
            need(
              expired && byRole.api.Id === EXPIRED_EXPORT_HELPER.image,
              'EXPORT_CONTINUATION_EXPIRED_HELPER_IMAGE',
            );
            validateReservationPublicLlmHelper(
              expired,
              EXPIRED_EXPORT_HELPER.name,
              byRole.api,
              'backup',
              'exited',
            );
            need(
              expired.Created === EXPIRED_EXPORT_HELPER.createdAt &&
                expired.State.StartedAt === EXPIRED_EXPORT_HELPER.startedAt &&
                expired.State.FinishedAt === EXPIRED_EXPORT_HELPER.finishedAt &&
                expired.State.ExitCode === 73 &&
                expired.State.Pid === 0 &&
                expired.RestartCount === 0 &&
                !expired.State.Error &&
                !expired.State.Paused,
              'EXPORT_CONTINUATION_EXPIRED_HELPER_EPOCH',
            );

            if (expiredControl) {
              need(equal(control(expired), expiredControl), 'EXPORT_CONTINUATION_EXPIRED_HELPER_CONTROL');
            }
          }

          let activeControl = null;

          if (activeHelper) {
            need(
              current && current.Id !== EXPIRED_EXPORT_HELPER.id && !current.State.Error,
              'EXPORT_CONTINUATION_ACTIVE_HELPER',
            );
            validateReservationPublicLlmHelper(
              current,
              activeHelper.name,
              byRole.api,
              'backup',
              activeHelper.state,
            );
            need([null, false].includes(current.HostConfig.OomKillDisable), 'COMPENSATION_HELPER_OOM');
            activeControl = control(current);
            activeControl.HostConfig = { ...activeControl.HostConfig, OomKillDisable: false };

            if (activeHelper.control) {
              need(equal(activeControl, activeHelper.control), 'COMPENSATION_HELPER_CONTROL');
            }

            if (activeHelper.state === 'running' && activeHelper.epoch) {
              need(equal(processState(current), activeHelper.epoch), 'COMPENSATION_HELPER_EPOCH');
            }

            if (activeHelper.state === 'exited') {
              need(
                current.State.ExitCode === 0 && current.State.StartedAt === activeHelper.epoch[0],
                'COMPENSATION_HELPER_EXIT',
              );
            }
          }

          const networks = JSON.parse(second.networks),
            volumes = JSON.parse(second.volumes);
          need(
            Array.isArray(networks) &&
              equal(networks.map((n) => n.Name).sort(), netNames) &&
              Array.isArray(volumes) &&
              equal(volumes.map((v) => v.Name).sort(), volumeNames),
            'COMPENSATION_TOPOLOGY_CENSUS',
          );
          for (const n of networks) {
            const spec = Object.values(model.networks).find((s) => s.name === n.Name),
              members = cs.filter(
                (c) => c.State.Running && Object.hasOwn(c.NetworkSettings.Networks, n.Name),
              );
            need(
              n.Driver === 'bridge' &&
                n.Labels?.[LABEL] === 'v1' &&
                n.Labels?.['com.docker.compose.project'] === PROJECT &&
                Boolean(n.Internal) === Boolean(spec.internal) &&
                !n.Attachable &&
                !n.Ingress &&
                !n.EnableIPv6 &&
                equal(n.Options ?? {}, {}) &&
                (!n.IPAM || (n.IPAM.Driver === 'default' && equal(n.IPAM.Options ?? {}, {}))) &&
                equal(Object.keys(n.Containers ?? {}).sort(), members.map((c) => c.Id).sort()),
              'COMPENSATION_NETWORK_POLICY',
            );
            for (const c of members) {
              need(
                c.NetworkSettings.Networks[n.Name].NetworkID === n.Id &&
                  n.Containers[c.Id].Name === c.Name.slice(1),
                'COMPENSATION_NETWORK_ENDPOINT',
              );
            }
          }

          if (ackCurrentRuntimeAuthority === true) {
            validateAf1327RuntimeNetworkBindings(cs, networks);
          }

          if (runtimeEndpointPins) {
            for (const p of runtimeEndpointPins) {
              const n = networks.find((row) => row.Name === p.network);
              need(
                n && n.Id === p.networkID && equal(n.Containers?.[p.containerId], p.current),
                'EXPORT_CONTINUATION_RUNTIME_ENDPOINT_PIN_DRIFT',
              );
            }
          }

          for (const v of volumes) {
            need(
              v.Driver === 'local' && v.Scope === 'local' && equal(v.Options ?? {}, {}),
              'COMPENSATION_VOLUME_POLICY',
            );
            const spec = Object.values(model.volumes).find((s) => s.name === v.Name);

            if (v.Name === selection.credentialVolume) {
              validateModuleApiVolume(v, selection);
            } else if (v.Name === selection.openai?.credentialVolume) {
              validateOpenAiVolume(v, selection.openai);
            } else {
              const keySelection = selection.openrouter ?? selection.openai?.openrouter;

              if (v.Name === keySelection?.keyVolume) {
                validatePublicLlmKeyVolume(v, keySelection);
              } else {
                need(
                  !spec.external &&
                    v.Labels?.[LABEL] === 'v1' &&
                    v.Labels?.['com.docker.compose.project'] === PROJECT,
                  'EXPORT_CONTINUATION_VOLUME_OWNERSHIP',
                );
              }
            }

            const expected = [...cs, ...helperRows].filter((c) =>
                c.Mounts.some((m) => m.Type === 'volume' && m.Name === v.Name),
              ),
              actual = lines(second['consumer' + volumeNames.indexOf(v.Name)]);
            need(equal(actual, expected.map((c) => c.Id).sort()), 'COMPENSATION_FOREIGN_VOLUME_CONSUMER');
            for (const c of expected) {
              need(
                c.Mounts.filter((m) => m.Name === v.Name).every(
                  (m) => m.Source === v.Mountpoint && m.Driver === 'local',
                ),
                'COMPENSATION_VOLUME_MOUNT',
              );
            }
          }
          const value = {
            containers: cs,
            images: byRole,
            networks,
            volumes,
            expiredHelper: expired,
            activeHelper: current,
            activeControl,
          };

          if (firstTopology) {
            need(equal(topology(value), firstTopology), 'COMPENSATION_TOPOLOGY_DRIFT');
          }

          if (!peers) {
            need(
              equal(adoption.current, failedAdoption.current),
              'EXPORT_CONTINUATION_RUNTIME_HISTORICAL_BINDING',
            );
            value.runtimeAuthority = qualifyAf1327CurrentRuntimeAuthority({
              acknowledged: ackCurrentRuntimeAuthority === true,
              historical: adoption.current,
              current: deploymentAuthority(value),
              containers: cs,
              recoveryOld: recovery.old,
              rawReceipts: filesystemAuthority.rawReceipts,
            });
          }

          return value;
        },
      });

      // Commit observed authority only after the complete batch and its post-guards/journal have succeeded.
      if (!firstTopology) {
        firstTopology = topology(observed);
      }

      if (!peers) {
        peers = new Map(observed.containers.map((c) => [role(c), structuredClone(c)]));
        images = observed.images;
        runtimeAuthority = observed.runtimeAuthority;
        runtimeEndpointPins = runtimeAuthority.endpointMappings
          ? structuredClone(runtimeAuthority.endpointMappings.networks)
          : null;
      }

      if (!expiredRetired && !expiredControl) {
        expiredControl = control(observed.expiredHelper);
      }

      if (activeHelper) {
        activeHelper.control = observed.activeControl;

        if (activeHelper.state === 'running' && !activeHelper.epoch) {
          activeHelper.epoch = processState(observed.activeHelper);
        }

        activeHelper.latest = observed.activeHelper;
      }

      return observed;
    } catch (error) {
      lastFiniteFailure ??= exportContinuationDiagnostic(error);
      throw error;
    } finally {
      readBatchActive = false;
    }
  };

  // Public descriptor authentication is age-independent; no payload hashing, historical clock or policy exception.
  const cve = profile.cve;
  const publicProof = (key, path, limit) => capture(key, path, { source: true, limit });
  // readProfile validates the frozen 0555 layout; retain ancestor identity too, without applying a private-0700 fence to it.
  guards.push(directory(dirname(cve.publicKeyPath)), directory(dirname(cve.releaseHostDir)));
  for (const path of [cve.releaseHostDir, join(cve.releaseHostDir, 'db')]) {
    const before = fs.lstatSync(path);
    need(
      fs.realpathSync(path) === path &&
        before.isDirectory() &&
        !before.isSymbolicLink() &&
        before.uid === process.getuid() &&
        (before.mode & 0o7777) === 0o555,
      'COMPENSATION_PUBLIC_DIRECTORY',
    );
    guards.push(() => {
      const next = fs.lstatSync(path);
      need(
        fs.realpathSync(path) === path &&
          next.isDirectory() &&
          equal([next.dev, next.ino, next.uid, next.mode], [before.dev, before.ino, before.uid, before.mode]),
        'COMPENSATION_PUBLIC_DIRECTORY_DRIFT',
      );
    });
  }
  const publicKey = publicProof('public/trust', cve.publicKeyPath, 8192),
    descriptorBytes = publicProof('public/descriptor', join(cve.releaseHostDir, 'descriptor.json'), 4096),
    signature = publicProof('public/signature', join(cve.releaseHostDir, 'descriptor.sig'), 64),
    metadataBytes = publicProof('public/metadata', join(cve.releaseHostDir, 'db/metadata.json'), 4096);
  need(
    /^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+\r?\n-----END PUBLIC KEY-----\s*$/.test(
      publicKey.bytes.toString(),
    ),
    'COMPENSATION_PUBLIC_KEY',
  );
  const key = createPublicKey(publicKey.bytes);
  need(
    key.asymmetricKeyType === 'ed25519' &&
      sha(key.export({ type: 'spki', format: 'der' })) === cve.publicKeySha256 &&
      signature.bytes.length === 64 &&
      verifySignature(null, descriptorBytes.bytes, key, signature.bytes),
    'COMPENSATION_PUBLIC_SIGNATURE',
  );
  const descriptor = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(descriptorBytes.bytes)),
    metadata = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(metadataBytes.bytes));
  need(
    equal(Object.keys(descriptor), [
      'envelopeVersion',
      'signer',
      'source',
      'schemaVersion',
      'artifactSha256',
      'metadataSha256',
      'dbSha256',
      'manifestDigest',
      'updatedAt',
      'downloadedAt',
      'nextUpdate',
    ]) &&
      JSON.stringify(descriptor) === descriptorBytes.bytes.toString() &&
      descriptor.envelopeVersion === 1 &&
      descriptor.signer === 'local-db-operator-v1' &&
      descriptor.source === 'ghcr.io/aquasecurity/trivy-db@' + cve.manifestDigest &&
      descriptor.schemaVersion === 2 &&
      descriptor.manifestDigest === cve.manifestDigest &&
      descriptor.artifactSha256 === cve.artifactSha256 &&
      hex(descriptor.dbSha256) &&
      sha(metadataBytes.bytes) === descriptor.metadataSha256 &&
      metadata.Version === 2 &&
      metadata.UpdatedAt === descriptor.updatedAt &&
      metadata.DownloadedAt === descriptor.downloadedAt &&
      metadata.NextUpdate === descriptor.nextUpdate &&
      Object.entries(COMPENSATION_AF1327_EXPIRY).every(([name, value]) => descriptor[name] === value),
    'COMPENSATION_PUBLIC_DESCRIPTOR',
  );
  const checkExpired = () => {
    const at = Date.now(),
      time = BigInt(at) * 1000000n,
      updated = timestampNs(descriptor.updatedAt),
      downloaded = timestampNs(descriptor.downloadedAt),
      next = timestampNs(descriptor.nextUpdate);
    need(
      time - updated > 14n * 86400n * 1000000000n &&
        downloaded >= updated &&
        downloaded <= time &&
        next > updated &&
        next - updated <= 7n * 86400n * 1000000000n,
      'COMPENSATION_EXPIRY_ONLY',
    );
    let refused = false;
    try {
      evaluateDbPolicy(descriptor, CURRENT_DB_POLICY, at);
    } catch {
      refused = true;
    }
    need(refused, 'COMPENSATION_CVE_NOT_EXPIRED');
  };
  checkExpired();
  const expiry = {
    version: 1,
    policy: CURRENT_DB_POLICY,
    ...COMPENSATION_AF1327_EXPIRY,
    signatureVerified: true,
    metadataCoherent: true,
    pinsMatched: true,
    payloadIntegrityComplete: false,
    cveReady: false,
    degradedReason: 'DB_EXPIRED',
  };
  const oldRecipe = JSON.parse(capture('recipe-old', join(original, 'recipe-old.json')).bytes);
  // Existing fixed recipe is private: check effective immutable service images without emitting/hashing Env.
  const expectedRecipe = structuredClone(model);
  for (const name of roles) {
    expectedRecipe.services[name].image = pins.services[name].image;
  }
  expectedRecipe.services.api.environment.SCAN_JWT_SECRET = '${SCAN_JWT_SECRET:?required}';
  need(equal(oldRecipe, expectedRecipe), 'COMPENSATION_OLD_RECIPE');
  need(
    equal(failedAdoption.operation?.owner, failedAdoption.seals?.owner),
    'EXPORT_CONTINUATION_FAILED_OWNER_SEAL',
  );
  // Capture these historical seals before the census; describe() still validates their full runtime stop proof.
  for (const name of [
    'stop-api-complete.json',
    'stop-api-observation.json',
    'stop-web-complete.json',
    'stop-web-observation.json',
  ]) {
    read(name);
  }
  const filesystemSlots = [
    { slot: 'supervisor/original', kind: 'device', historical: oldSupervisor.identity, current: supervisor },
    { slot: 'supervisor/forward', kind: 'device', historical: adoption.supervisor, current: supervisor },
    { slot: 'supervisor/failed', kind: 'device', historical: failedAdoption.supervisor, current: supervisor },
    {
      slot: 'operation/forward',
      kind: 'operation-stamp',
      historical: adoption.lock,
      current: {
        dev: lockStat.dev,
        ino: lockStat.ino,
        owner: { stamp: owner.seal.identity, sha256: owner.seal.sha256 },
      },
    },
    {
      slot: 'operation/failed',
      kind: 'operation-identity',
      historical: failedAdoption.operation,
      current: { dev: lockStat.dev, ino: lockStat.ino, owner: owner.seal },
    },
  ];
  for (const [key, value] of Object.entries(failedAdoption.seals)) {
    need(Object.hasOwn(seals, key), 'EXPORT_CONTINUATION_FAILED_SEAL_DRIFT');
    filesystemSlots.push({ slot: 'seals/' + key, kind: 'file-seal', historical: value, current: seals[key] });
  }

  if (ackCurrentFilesystemAuthority === true) {
    filesystemObservation = observeFilesystem({ root });
    need(
      filesystemObservation &&
        typeof filesystemObservation.verify === 'function' &&
        typeof filesystemObservation.verifyVolume === 'function',
      'EXPORT_CONTINUATION_FILESYSTEM_OBSERVER',
    );
    filesystemObservation.verify();
    const v = filesystemObservation.authority;
    need(
      Object.is(v?.currentDev?.value, supervisor.dev) &&
        Array.isArray(v?.paths?.supervisor?.identity) &&
        typeof v.paths.supervisor.identity[1] === 'string' &&
        /^(0|[1-9][0-9]*)$/.test(v.paths.supervisor.identity[1]) &&
        losslessFsInteger(supervisor.ino, BigInt(v.paths.supervisor.identity[1])),
      'EXPORT_CONTINUATION_CURRENT_SUPERVISOR_INODE',
    );
  }

  filesystemAuthority = qualifyAf1327CurrentFilesystemAuthority({
    acknowledged: ackCurrentFilesystemAuthority === true,
    slots: filesystemSlots,
    volume: filesystemObservation?.authority ?? null,
    rawReceipts: {
      originalSupervisorSha256: seals['original/supervisor.json'].sha256,
      forwardAdoptionSha256: seals['original/' + FORWARD_AF1327_CHILD + '/adoption.json'].sha256,
      failedAdoptionSha256: seals['original/' + COMPENSATION_AF1327_CHILD + '/adoption.json'].sha256,
    },
  });
  const filesystemDisclosure = {
    filesystemAuthority: filesystemAuthority.mode,
    historicalFilesystemContinuity: filesystemAuthority.historicalFilesystemContinuity,
    currentVolumeUUID: filesystemAuthority.currentVolume?.volumeUUID ?? null,
    currentFilesystemMapping: filesystemAuthority.mapping
      ? { historical: filesystemAuthority.mapping.historical, current: filesystemAuthority.mapping.current }
      : null,
  };
  stable();
  const observed = await describe();
  need(
    equal(
      intent.old,
      INCIDENT.services.map((name) => {
        const old = recovery.old.find((c) => c.role === name);

        return { role: name, id: old.id, image: old.image };
      }),
    ),
    'COMPENSATION_INTENT_OLD',
  );
  const currentAuthority = deploymentAuthority(observed);
  need(
    runtimeAuthority &&
      runtimeAuthority.mode ===
        (ackCurrentRuntimeAuthority === true ? 'new-current-runtime' : 'historical-runtime-strict'),
    'EXPORT_CONTINUATION_ADOPTED_CONTROLS',
  );
  const runtimeDisclosure = {
    runtimeAuthority: runtimeAuthority.mode,
    runtimeAuthorityVersion: runtimeAuthority.version,
    historicalRuntimeContinuity: runtimeAuthority.historicalRuntimeContinuity,
    currentRuntimeEpochs: runtimeAuthority.epochs,
    currentRuntimeEndpoints: runtimeAuthority.endpointMappings,
    neutralRepresentationTransitions: runtimeAuthority.neutralRepresentationTransitions,
  };
  const expiredAuthority = helperPublicAuthority(observed.expiredHelper);
  // Normative production namespace validator additionally qualifies credential volume metadata and full shared topology.
  const statusAdapter = adapterFactory({
    root,
    home,
    run: (args, options) => {
      need(
        queries.has(args.slice(0, 2).join('/')) || args[0] === 'context' || args[0] === 'info',
        'COMPENSATION_STATUS_MUTATION',
      );

      return request(args, 'COMPENSATION_STATUS');
    },
    now,
  });
  const checkStatus = async () => {
    // Generic status correctly refuses the retained extra helper. Until retirement use the exact full nine/ten-member validator above, never filter it out.
    if (!expiredRetired) {
      await describe();

      return;
    }

    const status = await statusAdapter.status();
    need(
      status.project === PROJECT &&
        status.daemon === intent.daemon &&
        status.services.length === 8 &&
        status.hold === !moved,
      'COMPENSATION_STATUS_SCOPE',
    );
  };
  await checkStatus();
  const retainedCheck = async () => {
    for (const r of retained) {
      const row = JSON.parse(await request(['image', 'inspect', r.tag], 'COMPENSATION_RETAINED_IMAGE'));
      need(
        row.length === 1 && row[0].Id === r.image && row[0].RepoTags?.includes(r.tag),
        'COMPENSATION_RETAINED_DRIFT',
      );

      if (
        INCIDENT.services.includes(r.name) &&
        [built.candidates[r.name].tag, built.candidates[r.name].oldTag].includes(r.tag)
      ) {
        validatePublicLlmImage(row[0], r.name, selection);
      }
    }
    const inventory = parseImageInventory(
      await request(
        [
          'image',
          'ls',
          '--no-trunc',
          '--filter',
          `label=org.diplom.public-image-project=${PROJECT}`,
          '--format',
          '{{.Repository}}:{{.Tag}}\t{{.ID}}',
        ],
        'COMPENSATION_IMAGE_INVENTORY',
      ),
    );
    assertImageCapacity(inventory, retained, []);
  };
  await retainedCheck();
  const coreReady = async () => {
    await describe();
    checkExpired();
    const value = JSON.parse(
      await request(
        [
          'container',
          'exec',
          INCIDENT.worker.id,
          'node',
          '--import',
          'tsx',
          '--input-type=module',
          '-e',
          AF1327_COMPENSATION_WORKER_PROGRAM,
        ],
        'COMPENSATION_WORKER_OPERATIONAL',
        15000,
      ),
    );
    need(equal(value, { coreReady: true }), 'COMPENSATION_WORKER_NOT_OPERATIONAL');

    if (apiReady) {
      const api = peers.get('api'),
        result = JSON.parse(
          await request(
            ['container', 'exec', api.Id, 'node', '--import', 'tsx', '--input-type=module', '-e', apiProgram],
            'COMPENSATION_API_CORE',
            15000,
          ),
        );
      need(equal(result, { coreReady: true }), 'COMPENSATION_API_CORE_NOT_READY');
    }

    await describe();
  };
  await coreReady();
  stable();
  const physicalBaseline = captureAf1327PhysicalBaseline({
    directory: join(original, 'snapshots/fenced'),
    guard: stable,
    checkDeadline: () => remaining(1),
  });
  const authority = {
    version: 1,
    kind: 'exact-af1327-expired-export-1116-continuation',
    audit: INCIDENT.audit,
    root,
    home,
    endpoint: ENDPOINT,
    daemon: intent.daemon,
    originalSource: INCIDENT.source,
    originalAdapter: INCIDENT.adapter,
    backendSource: INCIDENT.backend,
    seals,
    supervisor,
    operation: { dev: lockStat.dev, ino: lockStat.ino, owner: owner.seal },
    filesystemAuthority,
    runtimeAuthority,
    originalEvidence,
    journals: { ...stage, failedCompensation: expiredStage },
    failedCompensationReview: failedAdoption.review,
    expiredHelper: expiredAuthority,
    helperBudgetMs: EXPORT_CONTINUATION_HELPER_BUDGET_MS,
    keeperMs: 300000,
    batchConcurrency: 8,
    physicalProof: {
      method: 'full-physical-sha256-v1',
      sidecarPolicy: 'empty-wal-stable-shm32k-v1',
      programSha256: sha(AF1327_PHYSICAL_PROOF_PROGRAM),
      zeroChunks: true,
      sizes: AF1327_PHYSICAL_STORE_BYTES,
      baselineMetadata: physicalBaseline.metadata,
    },
    published: selection,
    current: currentAuthority,
    expiry,
    referenceCustody: custody,
    priorHistory: history.completions.map((c) => ({ nonce: c.nonce, sha256: c.sha256 })),
    catalog: { active: catalog.active, archived: catalog.archived, records: catalog.records },
    references: completionBase,
    actions: [
      'new-fresh-stores',
      'retire-exact-exited73-helper',
      'start-exact-old-api',
      'after-api-stores',
      'start-exact-old-web',
      'degraded-compensation',
      'archive-owned-locks',
    ],
    restartWorker: false,
    replaceGateway: false,
    migration: false,
    databaseRollback: false,
    publication: false,
    globalReadOnly: false,
  };
  boundedDeploymentRecord('adoption.json', {
    ...authority,
    review: 'f'.repeat(64),
    newSupervisorSession: 'f'.repeat(64),
  });
  const token = digest(authority);

  if (apply) {
    need(review === token, 'COMPENSATION_REVIEW_MISMATCH');
  }

  const summary = {
    eligible: true,
    audit: INCIDENT.audit,
    review: token,
    lifecycle: false,
    hold: true,
    phase: 'expired-export-1116-continuation-eligible',
    cveReady: false,
    degradedReason: 'DB_EXPIRED',
    payloadIntegrityComplete: false,
    globalReadOnly: false,
    restartWorker: false,
    replaceGateway: false,
    ...filesystemDisclosure,
    ...runtimeDisclosure,
  };
  let executed = false;

  return {
    summary,
    authority,
    async execute() {
      need(apply && lease && !executed, 'COMPENSATION_APPLY_REQUIRED');
      executed = true;
      stable();
      lease.verify();
      filesystemObservation?.verifyVolume();
      await describe();
      await coreReady();
      await retainedCheck();
      fs.mkdirSync(child, { mode: 0o700 });
      created = true;
      syncDirectory(original);
      const childGuard = directory(child);
      guards.push(childGuard);
      const record = (name, value) => {
        stable();
        need(
          !sealed &&
            (!failureRecording || name === 'failure.json') &&
            /^[a-z][a-z0-9-]{0,79}\.json$/.test(name) &&
            !exists(join(child, name)),
          'COMPENSATION_RECORD_COLLISION',
        );
        writeExclusive(join(child, name), boundedDeploymentRecord(name, value), 0o600);
        childNames.add(name);
        syncDirectory(child);
        ownProofs.push(file(join(child, name)));
        stable();
      };
      record('adoption.json', { ...authority, review: token, newSupervisorSession: lease.session });
      childNames.add('engine.jsonl');
      journal = createEngineJournal(join(child, 'engine.jsonl'), stable);
      const database = () =>
        Database ?? createRequire(join(root, 'server/api/package.json'))('better-sqlite3');
      try {
        await checkpoint('adopted');
        const environment = Object.fromEntries(
          [
            'AUTH_ORIGIN',
            'AUTH_ALLOW_INSECURE_LOCAL_HTTP',
            'SCAN_BROWSER_ALLOWED_USER_IDS',
            'SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS',
          ].map((name) => [name, model.services.api.environment[name]]),
        );
        const auth = qualifyAdapterAuthCopy(root, {
          DB: database(),
          snapshotPath: join(original, 'snapshots/fenced/core/auth.sqlite'),
          environment,
          migrate: false,
        });
        need(
          auth.migration === 'none' &&
            auth.before === baseline.core.auth.logicalSha256 &&
            auth.expected === auth.before,
          'COMPENSATION_AUTH_COMPATIBILITY',
        );
        const copies = qualifyAdapterStoreCopies({
          root,
          DB: database(),
          directory: join(original, 'snapshots/fenced'),
          environment: selection.environment,
          baseline,
          verify: stable,
          migrateHistory: false,
        });
        need(
          copies.constructorPasses === 2 &&
            copies.ledgerUnchanged &&
            copies.historyUnchanged &&
            copies.quotaUnchanged &&
            copies.historyProof === null,
          'COMPENSATION_COPY_COMPATIBILITY',
        );
        record('copy-qualification.json', { auth, copies, historyVersion: 5, migration: false });
        const backup = async (phase, work) => {
          need(activeHelper === null && helperDeadline === null, 'EXPORT_CONTINUATION_HELPER_OVERLAP');
          await describe();
          const helperNonce = sha(INCIDENT.audit + '/' + EXPORT_CONTINUATION_AF1327_CHILD).slice(0, 32),
            name = `${PROJECT}-llm-${helperNonce}-${phase}`;
          const metricsBefore = { ...batchMetrics };
          record('helper-' + phase + '-submission.json', {
            name,
            image: images.api.Id,
            purpose: 'backup',
            keeperMs: 300000,
            budgetMs: EXPORT_CONTINUATION_HELPER_BUDGET_MS,
          });
          const id = (
            await request(
              reservationPublicLlmHelperArguments(name, images.api.Id, 'backup'),
              'EXPORT_CONTINUATION_HELPER_CREATE',
            )
          ).trim();
          need(
            hex(id) && id !== EXPIRED_EXPORT_HELPER.id && ![...peers.values()].some((c) => c.Id === id),
            'EXPORT_CONTINUATION_HELPER_ID',
          );
          record('helper-' + phase + '-created.json', { id });
          activeHelper = { id, name, state: 'created', control: null, epoch: null, latest: null };
          await describe();
          const createdStart = activeHelper.latest.State.StartedAt;
          record('helper-' + phase + '-start-submission.json', { id });
          await checkpoint('helper-' + phase + '-start-submitted');
          const startedMono = now();
          helperDeadline = startedMono + EXPORT_CONTINUATION_HELPER_BUDGET_MS;
          activeHelper.state = 'running';
          need(
            (await request(['container', 'start', id], 'EXPORT_CONTINUATION_HELPER_START')).trim() === id,
            'EXPORT_CONTINUATION_HELPER_START_ACK',
          );
          await describe();
          const started = activeHelper.latest;
          need(
            active(started) &&
              activeHelper.epoch &&
              started.State.StartedAt !== createdStart &&
              Date.parse(started.State.StartedAt) >= Date.parse(started.Created),
            'EXPORT_CONTINUATION_HELPER_START_PROOF',
          );
          record('helper-' + phase + '-started.json', {
            version: 1,
            id,
            authority: helperPublicAuthority(started),
            startedAt: started.State.StartedAt,
            dispatch: 'exit-zero',
            acknowledgement: 'id',
            keeperMs: 300000,
            budgetMs: EXPORT_CONTINUATION_HELPER_BUDGET_MS,
            budgetBasis: 'host-pre-start-monotonic',
          });
          await checkpoint('helper-' + phase + '-started');
          const readyEnd = Math.min(helperDeadline, now() + 120000);
          let ready;
          do {
            await describe();
            ready = JSON.parse(
              await request(
                ['container', 'exec', id, 'node', '-e', AF1327_COMPENSATION_READY_FILE],
                'EXPORT_CONTINUATION_HELPER_READY',
                5000,
              ),
            );
            await describe();

            if (equal(ready, { ready: true, llmPresent: true })) {
              break;
            }

            need(equal(ready, {}) && now() < readyEnd, 'EXPORT_CONTINUATION_HELPER_READY_TIMEOUT');
            await sleep(500);
          } while (true);
          record('helper-' + phase + '-ready.json', {
            version: 1,
            id,
            name,
            image: images.api.Id,
            startedAt: activeHelper.epoch[0],
            ready: true,
            llmPresent: true,
            backupProgramSha256: sha(activeHelper.latest.Config.Cmd.at(-1)),
            readinessProgramSha256: sha(AF1327_COMPENSATION_READY_FILE),
            observedAtUtc: new Date(Date.now()).toISOString(),
            elapsedMs: Math.floor(now() - startedMono),
            keeperMs: 300000,
            budgetMs: EXPORT_CONTINUATION_HELPER_BUDGET_MS,
          });
          await checkpoint('helper-' + phase + '-ready');
          const check = async () => {
            need(
              activeHelper?.id === id && activeHelper.state === 'running',
              'EXPORT_CONTINUATION_EXPORT_HELPER',
            );
            await describe();
          };
          const result = await work(
            id,
            async (args) => {
              need(
                equal(args, ['container', 'exec', id, 'node', '-e', AF1327_PHYSICAL_PROOF_PROGRAM]),
                'EXPORT_CONTINUATION_PHYSICAL_EXEC_SCOPE',
              );
              // One fixed readonly proof replaces transfer entirely; preserve full namespace checks on both sides.
              let text, caught;
              try {
                text = await request(args, 'EXPORT_CONTINUATION_PHYSICAL_IDENTITY', 15000);
              } catch (error) {
                caught = error;
              }
              try {
                await check();
              } catch (error) {
                caught ??= error;
              }

              if (caught) {
                lastFiniteFailure ??= exportContinuationDiagnostic(caught);
                throw caught;
              }

              return text;
            },
            check,
            ready,
          );
          await check();
          record('helper-' + phase + '-stop-submission.json', { id });
          activeHelper.state = 'exited';
          need(
            (
              await request(
                ['container', 'stop', '--timeout', '10', id],
                'EXPORT_CONTINUATION_HELPER_STOP',
                20000,
              )
            ).trim() === id,
            'EXPORT_CONTINUATION_HELPER_STOP_ACK',
          );
          await describe();
          record('helper-' + phase + '-stopped.json', {
            version: 1,
            id,
            startedAt: activeHelper.epoch[0],
            finishedAt: activeHelper.latest.State.FinishedAt,
            exit: 0,
          });
          record('helper-' + phase + '-remove-submission.json', { id });
          need(
            (await request(['container', 'rm', id], 'EXPORT_CONTINUATION_HELPER_REMOVE')).trim() === id,
            'EXPORT_CONTINUATION_HELPER_REMOVE_ACK',
          );
          activeHelper = null;
          await describe();
          record('helper-' + phase + '-complete.json', {
            version: 1,
            id,
            exit: 0,
            removed: true,
            namespaceVerified: true,
            elapsedMs: Math.floor(now() - startedMono),
            batches: batchMetrics.batches - metricsBefore.batches,
            readJobs: batchMetrics.jobs - metricsBefore.jobs,
            maxInFlight: batchMetrics.maxInFlight,
            batchElapsedMs: batchMetrics.elapsedMs - metricsBefore.elapsedMs,
            budgetMs: EXPORT_CONTINUATION_HELPER_BUDGET_MS,
          });
          remaining(1);
          helperDeadline = null;
          await checkpoint('helper-' + phase + '-complete');

          return result;
        };

        let nextPhysicalPhase = 0;
        const physicalPhases = ['fenced', 'before-api', 'after-api'];
        const captures = {
          verify: () => physicalBaseline.verify(),
          async capture(phase) {
            need(phase === physicalPhases[nextPhysicalPhase], 'EXPORT_CONTINUATION_PHYSICAL_PHASE');
            physicalBaseline.verify();
            const result = await backup(phase, async (id, dispatch, check) => {
              physicalBaseline.verify();
              await check();
              let response;
              try {
                const text = await dispatch([
                  'container',
                  'exec',
                  id,
                  'node',
                  '-e',
                  AF1327_PHYSICAL_PROOF_PROGRAM,
                ]);
                need(Buffer.byteLength(text) <= 2048, 'EXPORT_CONTINUATION_PHYSICAL_OUTPUT');
                response = JSON.parse(text);
              } catch (error) {
                throw finiteFailure(error, 'EXPORT_CONTINUATION_PHYSICAL_EXEC');
              }
              physicalBaseline.verify();
              physicalBaseline.accept(response);
              record('physical-' + phase + '.json', {
                version: 1,
                method: 'full-physical-sha256-v1',
                byteEqual: true,
                sizes: AF1327_PHYSICAL_STORE_BYTES,
                baselineMetadata: physicalBaseline.metadata,
                sidecarPolicy: 'empty-wal-stable-shm32k-v1',
                sidecars: response.sidecars,
                helper: { id, startedAt: activeHelper.epoch[0] },
                chunks: 0,
                normalizedBytes: false,
              });

              return structuredClone(baseline);
            });
            physicalBaseline.verify();
            record('snapshot-' + phase + '.json', result);
            nextPhysicalPhase++;

            return result;
          },
        };
        const fresh = await captures.capture('fenced');
        assertFourStoreTransition(baseline, fresh, null, null);
        record('fresh-original-equality.json', { version: 1, stores: fresh, equalOriginal: true });
        await checkpoint('fresh-equality');
        // Retirement is authorized by the NEW accepted four-store proof, never by exit73 alone.
        await describe();
        need(
          !expiredRetired && activeHelper === null && helperDeadline === null,
          'EXPORT_CONTINUATION_RETIRE_PHASE',
        );
        record('retire-expired-helper-submission.json', {
          version: 1,
          id: EXPIRED_EXPORT_HELPER.id,
          image: EXPIRED_EXPORT_HELPER.image,
          startedAt: EXPIRED_EXPORT_HELPER.startedAt,
          finishedAt: EXPIRED_EXPORT_HELPER.finishedAt,
          exit: 73,
          freshOriginalEquality: true,
          force: false,
        });
        await checkpoint('expired-helper-retire-submitted');
        need(
          (
            await request(
              ['container', 'rm', EXPIRED_EXPORT_HELPER.id],
              'EXPORT_CONTINUATION_RETIRE_EXPIRED_HELPER',
            )
          ).trim() === EXPIRED_EXPORT_HELPER.id,
          'EXPORT_CONTINUATION_RETIRE_ACK',
        );
        expiredRetired = true;
        await describe();
        record('retire-expired-helper-complete.json', {
          version: 1,
          id: EXPIRED_EXPORT_HELPER.id,
          exit: 73,
          removed: true,
          namespaceVerified: true,
          freshOriginalEquality: true,
        });
        await checkpoint('expired-helper-retired');
        const beforeApi = await captures.capture('before-api');
        assertFourStoreTransition(baseline, beforeApi, null, null);
        await checkpoint('before-api-equality');
        const startOld = async (name) => {
          need(['api', 'web'].includes(name) && starting === null, 'COMPENSATION_START_SCOPE');
          await describe();
          await coreReady();
          const previous = peers.get(name);
          need(stopped(previous), 'COMPENSATION_START_REQUIRES_STOPPED');
          record('start-' + name + '-submission.json', {
            role: name,
            id: previous.Id,
            image: previous.Image,
            recreate: false,
          });
          await checkpoint(name + '-start-submitted');
          starting = name;
          need(
            (
              await request(
                ['container', 'start', previous.Id],
                'COMPENSATION_OLD_' + name.toUpperCase() + '_START',
              )
            ).trim() === previous.Id,
            'COMPENSATION_START_ACK',
          );
          const live = await describe(),
            c = live.containers.find((c) => role(c) === name);
          need(
            active(c) &&
              c.State.StartedAt !== previous.State.StartedAt &&
              Date.parse(c.State.StartedAt) >= Date.parse(previous.State.FinishedAt),
            'COMPENSATION_OLD_START_NOT_PROVEN',
          );
          peers.set(name, c);
          starting = null;

          if (name === 'api') {
            const end = now() + 60000;
            let current = c;
            while (current.State.Health?.Status !== 'healthy') {
              need(
                current.State.Health?.Status === 'starting' && now() < end,
                'COMPENSATION_API_NOT_HEALTHY',
              );
              await sleep(500);
              current = (await describe()).containers.find((c) => role(c) === 'api');
            }
            apiReady = true;
            const value = JSON.parse(
              await request(
                [
                  'container',
                  'exec',
                  c.Id,
                  'node',
                  '--import',
                  'tsx',
                  '--input-type=module',
                  '-e',
                  apiProgram,
                ],
                'COMPENSATION_API_CORE',
                15000,
              ),
            );
            need(equal(value, { coreReady: true }), 'COMPENSATION_API_CORE_NOT_READY');
          }

          await describe();
          record('start-' + name + '-complete.json', {
            role: name,
            id: c.Id,
            image: c.Image,
            startedAt: c.State.StartedAt,
            recreate: false,
          });
          await checkpoint(name + '-started');
        };
        await startOld('api');
        const afterApi = await captures.capture('after-api');
        assertFourStoreTransition(baseline, afterApi, null, null);
        record('preservation.json', {
          version: 1,
          baseline,
          fresh,
          beforeApi,
          afterApi,
          allFourStores: true,
          historyVersion: 5,
          migration: false,
          databaseRollback: false,
        });
        await checkpoint('after-api-equality');
        await startOld('web');
        const qualify = async () => {
          filesystemObservation?.verifyVolume();
          await describe();
          await checkStatus();
          await coreReady();
          await retainedCheck();
          captures.verify();
          assertFourStoreTransition(baseline, afterApi, null, null);
          for (const [path, status] of [
            ['/', 200],
            ['/api/v1/auth/me', 401],
          ]) {
            need((await requestStatus(path, remaining(5000))) === status, 'COMPENSATION_HTTP_HEALTH');
            stable();
          }
          await describe();
        };
        await qualify();
        record('degraded-availability.json', {
          version: 1,
          outcome: 'published-old-serving-cve-expired-degraded',
          siteServing: true,
          workerOperational: true,
          coreReady: true,
          cveReady: false,
          degradedReason: 'DB_EXPIRED',
          payloadIntegrityComplete: false,
          globalReadOnly: false,
          operatorNewScans: false,
          operatorProviderCalls: false,
          publication: false,
          migration: false,
          databaseRollback: false,
          expiry,
          ...filesystemDisclosure,
          ...runtimeDisclosure,
        });
        await checkpoint('degraded-qualified');
        fs.mkdirSync(guardPath, { mode: 0o700 });
        claimed = true;
        writeExclusive(
          join(guardPath, 'intent.json'),
          boundedDeploymentRecord('compensation-guard.json', {
            version: 1,
            audit: INCIDENT.audit,
            review: token,
            kind: 'exact-af1327-old-compensation',
          }),
          0o600,
        );
        syncDirectory(guardPath);
        syncDirectory(state);
        const guardIdentity = directory(guardPath);
        guardIntent = file(join(guardPath, 'intent.json'));
        guardFence = () => {
          guardIdentity();
          guardIntent.verify();
          need(equal(names(guardPath), ['intent.json']), 'COMPENSATION_GUARD_DRIFT');
        };
        await checkpoint('terminal-guard-created');
        need(
          expiredRetired && activeHelper === null && !readBatchActive,
          'EXPORT_CONTINUATION_TERMINAL_HELPERS',
        );
        record('compensated.json', {
          version: 1,
          review: token,
          outcome: 'old-restored',
          subtype: 'CVE_EXPIRED_DEGRADED',
          publication: false,
          cveReady: false,
          journalsUnmodified: true,
          pendingReadOnlyPreserved: true,
          migration: false,
          databaseRollback: false,
          ...filesystemDisclosure,
          ...runtimeDisclosure,
        });
        await qualify();
        journal.checkpoint();

        if (exists(archiveParent)) {
          archiveFence = directory(archiveParent);
        } else {
          fs.mkdirSync(archiveParent, { mode: 0o700 });
          syncDirectory(state);
          archiveFence = directory(archiveParent);
        }

        need(
          !exists(archive) && fs.lstatSync(archiveParent).dev === fs.lstatSync(lock).dev,
          'COMPENSATION_ARCHIVE_DESTINATION',
        );
        fs.mkdirSync(archive, { mode: 0o700 });
        syncDirectory(archiveParent);
        const destinationFence = directory(archive);
        const complete = { ...completionBase, evidence: evidenceIndex(original, () => remaining(1)) };
        completionReferences(complete, INCIDENT.audit);
        writeExclusive(
          join(original, 'complete.json'),
          boundedDeploymentRecord('complete.json', complete),
          0o600,
        );
        sealed = true;
        syncDirectory(original);
        ownProofs.push(file(join(original, 'complete.json')));
        await checkpoint('completion-written');
        stable();
        await qualify();
        guardFence();
        destinationFence();
        archiveFence();
        need(!exists(archivedLock), 'COMPENSATION_LOCK_ARCHIVE_COLLISION');
        fs.renameSync(lock, archivedLock);
        moved = true;
        syncDirectory(original);
        syncDirectory(state);
        lockGuard = directory(archivedLock);
        // Update the owner path fence without ever replacing/deleting its inode or bytes.
        const oldOwner = owner,
          ownerIndex = proofs.indexOf(oldOwner);
        owner = file(join(archivedLock, 'deploy-adapter-owner.json'));
        need(equal(owner.seal, oldOwner.seal), 'COMPENSATION_ARCHIVED_OWNER');
        proofs[ownerIndex] = owner;
        await checkpoint('operation-archived');
        stable();
        const completed = historyReader(root, null, legacy, () => remaining(1));
        completed.verify();
        need(
          completed.completions.some((c) => c.nonce === INCIDENT.audit && equal(c.record, complete)),
          'COMPENSATION_HISTORY_NOT_VISIBLE',
        );
        otherHistoryCheck(root);
        await qualify();
        need(
          equal(
            evidenceIndex(original, () => remaining(1)),
            complete.evidence,
          ),
          'COMPENSATION_FINAL_EVIDENCE',
        );
        await checkpoint('before-guard-archive');
        stable();
        guardFence();
        destinationFence();
        archiveFence();
        completed.verify();
        need(equal(names(archive), []), 'COMPENSATION_GUARD_ARCHIVE_COLLISION');
        const guardStat = fs.lstatSync(guardPath),
          guardSeal = guardIntent.seal,
          archivedGuard = join(archive, 'operation.lock');
        try {
          fs.renameSync(guardPath, archivedGuard);
          guardArchived = true;
          syncDirectory(archive);
          syncDirectory(state);
          const current = fs.lstatSync(archivedGuard);
          need(
            current.dev === guardStat.dev &&
              current.ino === guardStat.ino &&
              equal(names(archivedGuard), ['intent.json']) &&
              equal(file(join(archivedGuard, 'intent.json')).seal, guardSeal),
            'COMPENSATION_ARCHIVED_GUARD',
          );
          await checkpoint('guard-archived');
          completed.verify();
        } catch (error) {
          // Re-fence a known just-archived guard on late failure; never retry lifecycle, delete an owner or roll back data.
          if (guardArchived && !exists(guardPath) && exists(archivedGuard)) {
            const current = fs.lstatSync(archivedGuard);

            if (current.dev === guardStat.dev && current.ino === guardStat.ino) {
              fs.renameSync(archivedGuard, guardPath);
              guardArchived = false;
              syncDirectory(state);
              syncDirectory(archive);
            }
          }

          throw error;
        }

        return {
          outcome: 'old-restored-terminalized',
          subtype: 'CVE_EXPIRED_DEGRADED',
          audit: INCIDENT.audit,
          review: token,
          siteServing: true,
          cveReady: false,
          degradedReason: 'DB_EXPIRED',
          payloadIntegrityComplete: false,
          globalReadOnly: false,
          locksArchived: true,
          hold: false,
          restartWorker: false,
          replaceGateway: false,
          migration: false,
          databaseRollback: false,
          publication: false,
          lifecycle: true,
          retry: false,
          ...filesystemDisclosure,
          ...runtimeDisclosure,
        };
      } catch (error) {
        const failure = finiteFailure(error, exportContinuationDiagnostic(error).code, {
          ...(lastFiniteFailure ? { firstFailure: lastFiniteFailure } : {}),
          batchMetrics: { ...batchMetrics },
          helperBudgetMs: EXPORT_CONTINUATION_HELPER_BUDGET_MS,
        });

        // Past the helper deadline only a local, fenced finite failure record is permitted; no RPC/lifecycle can use this path.
        if (!sealed) {
          try {
            failureRecording = true;
            record('failure.json', {
              version: 1,
              ...exportContinuationDiagnostic(failure),
              hold: true,
              retry: false,
            });
          } catch {
            /* Preserve ambiguous evidence and all guards. */
          } finally {
            failureRecording = false;
          }
        }

        throw failure;
      }
    },
  };
}

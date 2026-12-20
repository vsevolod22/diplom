#!/usr/bin/env node
// Exact incident, NEW current authority. Never reconstructs a missing historical checkpoint.
// Import is inert. `check-restore-v5` has no Docker lifecycle authority.
import * as fs from 'node:fs';
import * as crypto from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire, isBuiltin } from 'node:module';
import { isDeepStrictEqual as equal } from 'node:util';
import ts from 'typescript';
import {
  PROJECT,
  STATE,
  CONFIG_SECRET,
  runIsolatedDocker,
  copyStableSqlite,
  recoverySqlite,
  validateExportManifest,
  helperAuthorityProjection,
  assertReconciliationHistory,
  isolatedDockerDiagnostic,
} from './public-image-stand.mjs';
import { dockerEnvironment } from './local-stand.mjs';
import { directory, readBounded, writeExclusive, syncDirectory } from './setup-local-cve.mjs';
import { privateFile, byteFile, directoryIdentity } from './public-llm-build-continuation.mjs';
import {
  capturePublicLlmSource,
  captureOpenAiPreflightState,
  loadPublicLlmSettings,
  publicLlmEnvironmentOverlay,
  expectedPublicLlmConfig,
  publicLlmComposeArguments,
  validatePublicLlmConfig,
  validatePublicLlmImage,
  validatePublicLlmContainer,
  inspectCurrentPublicLlmNamespace,
  currentPublicLlmHelperArguments,
  validateCurrentPublicLlmHelper,
  currentLlmFingerprint,
  currentHistorySchema,
  PUBLIC_LLM_EXPORT_PROGRAM,
  PUBLIC_LLM_GATEWAY_PROBE,
  validateCurrentAuditHistory,
} from './public-llm-stand.mjs';
import { validateOpenAiVolume, assertNoOpenAiDockerSecret } from './public-llm-source-build.mjs';
import { captureDeploymentCatalog } from './public-llm-deployment-catalog.mjs';
import {
  readCurrentBackupExport,
  transferCurrentBackupSnapshot,
  currentBackupDiagnostic,
} from './public-current-backup-transfer.mjs';
import { PUBLIC_READY_PROBE } from './refresh-public-cve.mjs';

export const OPENAI_PREBUILD_RESTORE = Object.freeze({
  audit: 'deploy-1c3b79655c0b1720d93f7d69acfeb65a',
  reportedOriginalSource: '441a3115920a375c16804ba3b380954c9233e83b7b13b526ed25d130d970b2d7',
  authority: 'new-current-v5-control-and-fenced-stores-v1',
  attempt: 'restore-v5-first',
});
export const OPENAI_FAILED_FENCED = Object.freeze({
  review: '22bd9a64ba7da5110f93cfa9fbf9315aa90c1a7a4d96967f0173447c44d7b3b5',
  source: 'cfed7643ee2897fef688c99976b0912b0fbb6756b1dffa1d40029d63488bf6b2',
  helper: '5fd24089ebf4a56a8e653ea3afd0720d9c12488a9ab29a94692fffdb56bead86',
  startedAt: '2026-11-01T20:32:10.297961963Z',
  finishedAt: '2026-11-01T20:37:15.143816465Z',
  partialBytes: 57671680,
  ledgerBytes: 60272640,
  attempt: 'restore-v5-fenced-continuation',
});
export const OPENAI_FAILED_READY_WORKER = Object.freeze({
  source: '64981cf5c5c1f7e68765b6839aa050671f879f25a7a9f91a65832678b7c01096',
  worker: 'b3b64f19ff495e125ba67a42428b1d727c4803955c2136114f396f443ac79665',
  startedAt: '2026-11-01T21:47:16.39942559Z',
  attempt: 'restore-v5-ready-worker-continuation',
});
// Three bounded backup/export lifetimes plus readiness, host verification and
// terminal archival. This does not extend any individual helper/RPC deadline.
export const OPENAI_RESTORE_ROUTE_TIMEOUT_MS = 30 * 60 * 1000;
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SELF = 'scripts/public-openai-prebuild-restore.mjs';
const requireApi = createRequire(new URL('../server/api/package.json', import.meta.url));
const roles = ['api', 'auth-volume-init', 'egress', 'llm-egress', 'scan-volume-init', 'web', 'worker'];
const phases = ['fenced', 'before-api', 'after-api'];
const role = (c) => c.Config?.Labels?.['com.docker.compose.service'];
const exists = (p) => fs.lstatSync(p, { throwIfNoEntry: false }) !== undefined;
const names = (p) => fs.readdirSync(p).sort();
const stamp = (s) => ({
  dev: String(s.dev),
  ino: String(s.ino),
  mode: s.mode,
  uid: s.uid,
  nlink: s.nlink,
  size: s.size,
  mtime: s.mtimeMs,
  ctime: s.ctimeMs,
});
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
const hash = (v) =>
  crypto
    .createHash('sha256')
    .update(typeof v === 'string' ? v : JSON.stringify(canonical(v)))
    .digest('hex');
const need = (value) => {
  if (!value) {
    throw Error('OPENAI_PREBUILD_RESTORE_REFUSED_OR_HOLD');
  }
};
const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    throw Error('OPENAI_PREBUILD_RESTORE_REFUSED_OR_HOLD');
  }
};
const hex = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const id = (v) => typeof v === 'string' && /^sha256:[a-f0-9]{64}$/.test(v);
const epoch = (c) => [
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
function validateExecutionCommand(c) {
  need(
    c.Config &&
      (c.Config.Entrypoint == null || Array.isArray(c.Config.Entrypoint)) &&
      Array.isArray(c.Config.Cmd),
  );
  const command = [...(c.Config.Entrypoint ?? []), ...c.Config.Cmd];
  need(
    command.length > 0 &&
      typeof command[0] === 'string' &&
      command[0].length > 0 &&
      command.every((v) => typeof v === 'string'),
  );
  need(c.Path === command[0] && equal(c.Args, command.slice(1)));
}

function control(c) {
  validateExecutionCommand(c);
  assertNoOpenAiDockerSecret(c.Config);
  const config = structuredClone(c.Config);
  config.Env = config.Env.filter((v) => !v.startsWith('SCAN_JWT_SECRET='));

  return hash({
    Name: c.Name,
    Image: c.Image,
    Path: c.Path,
    Args: c.Args,
    Config: config,
    HostConfig: c.HostConfig,
    Mounts: [...c.Mounts].sort((a, b) => a.Destination.localeCompare(b.Destination)),
  });
}

function state(c, running) {
  need(
    c.RestartCount === 0 &&
      !c.State.OOMKilled &&
      !c.State.Paused &&
      !c.State.Restarting &&
      !c.State.Dead &&
      !c.State.Error,
  );
  need(c.State.Running === running && c.State.Status === (running ? 'running' : 'exited'));
  need(
    running
      ? Number.isSafeInteger(c.State.Pid) && c.State.Pid > 0
      : c.State.Pid === 0 && c.State.ExitCode === 0,
  );
  need(c.State.StartedAt !== '0001-01-01T00:00:00Z' && Number.isFinite(Date.parse(c.State.StartedAt)));

  if (!running) {
    need(
      Number.isFinite(Date.parse(c.State.FinishedAt)) &&
        Date.parse(c.State.FinishedAt) >= Date.parse(c.State.StartedAt),
    );
  }
}

const sameStores = (a, b) =>
  a?.historyVersion === 4 &&
  b?.historyVersion === 4 &&
  a.llm !== null &&
  b.llm !== null &&
  equal(a.core, b.core) &&
  equal(a.llm, b.llm);

// Offline seam: failure at any gate prevents all subsequent starts/archival.
export async function executeOpenAiRestoreV5(ops, baseline, { resumeReadyWorker = false } = {}) {
  need(typeof resumeReadyWorker === 'boolean');
  for (const key of ['verify', 'intent', 'snapshot', 'start', 'ready', 'archive']) {
    need(typeof ops[key] === 'function');
  }
  need(baseline?.historyVersion === 4 && baseline.llm !== null);
  await ops.verify();
  await ops.intent();

  if (!resumeReadyWorker) {
    need(sameStores(baseline, await ops.snapshot('fenced')));
    await ops.start('worker');
  }

  await ops.ready('worker');
  need(sameStores(baseline, await ops.snapshot('before-api')));
  await ops.start('api');
  await ops.ready('api');
  need(sameStores(baseline, await ops.snapshot('after-api')));
  await ops.start('web');
  await ops.ready('web');
  await ops.verify();
  await ops.archive();

  return { outcome: 'compensated-to-v5', generationVerified: false, openaiActivated: false };
}

export function captureOpenAiRestoreSource(root) {
  const source = capturePublicLlmSource(root, { openai: true });
  const self = byteFile(join(root, SELF), false, { maxBytes: 1024 ** 2, captureText: true });
  const ast = ts.createSourceFile(SELF, self.text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS),
    edges = [];
  need(ast.parseDiagnostics.length === 0);
  const visit = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      need(ts.isStringLiteralLike(node.moduleSpecifier));
      const spec = node.moduleSpecifier.text;

      if (spec.startsWith('.')) {
        need(/^\.\/[a-z-]+\.mjs$/.test(spec));
        const target = 'scripts/' + spec.slice(2);
        need(source.manifest.executionClosure.modules.includes(target));
        edges.push(SELF + ' -> ' + target);
      } else {
        need(isBuiltin(spec) || spec === 'typescript');
      }
    }

    if (ts.isCallExpression(node)) {
      need(node.expression.kind !== ts.SyntaxKind.ImportKeyword);

      if (ts.isIdentifier(node.expression) && ['require', 'requireApi'].includes(node.expression.text)) {
        need(
          node.expression.text === 'requireApi' &&
            node.arguments.length === 1 &&
            ts.isStringLiteralLike(node.arguments[0]) &&
            node.arguments[0].text === 'better-sqlite3',
        );
      }
    }

    ts.forEachChild(node, visit);
  };
  visit(ast);
  const verify = () => {
    source.verify();
    self.verify();
  };
  verify();

  return {
    verify,
    digest: hash({ source: source.manifest, entry: { path: SELF, sha256: self.sha256 }, edges }),
    files: source.manifest.files.length + 1,
    modules: source.manifest.executionClosure.modules.length + 1,
  };
}

// Open only disposable host copies. Original captured files (including sidecars)
// are byte-fenced and never passed to SQLite. No live volume is mounted here.
export async function readOpenAiRestoreBaseline(path, Database) {
  const guards = [directoryIdentity(path)],
    files = [],
    listing = names(path);
  need(equal(listing, ['core', 'llm']));
  const scratch = fs.mkdtempSync(join(tmpdir(), 'openai-v5-restore-')),
    copies = [];
  const value = { core: {}, llm: {}, historyVersion: 4 };
  try {
    for (const group of ['core', 'llm']) {
      const dir = join(path, group),
        listing = names(dir);
      guards.push(directoryIdentity(dir), () => need(equal(names(dir), listing)));
      need(
        ['auth.sqlite', 'ledger.sqlite', 'private-manifest.json'].every((n) => listing.includes(n)) &&
          listing.every(
            (n) => /^(?:auth|ledger)\.sqlite(?:-wal|-shm)?$/.test(n) || n === 'private-manifest.json',
          ),
      );
      const p = privateFile(join(dir, 'private-manifest.json'), 65536),
        manifest = parse(p.bytes);
      files.push(p);
      validateExportManifest(manifest);
      for (const n of listing.filter((n) => n !== 'private-manifest.json')) {
        files.push(byteFile(join(dir, n)));
      }
      const paths = {};
      for (const r of ['auth', 'ledger']) {
        const f = files.find((f) => f.path === join(dir, r + '.sqlite'));
        need(f.sha256 === manifest.receipt[r].sha256 && f.identity.size === manifest.receipt[r].bytes);
        const copy = copyStableSqlite(fs, crypto, f.path, join(scratch, group + '-' + r));
        copies.push(copy);
        paths[r] = copy.path;
      }

      if (group === 'core') {
        const restored = await recoverySqlite(Database, fs, crypto, paths, null);
        for (const r of ['auth', 'ledger']) {
          need(restored[r].logicalSha256 === manifest.receipt[r].logicalSha256);
          value.core[r] = { logicalSha256: currentLlmFingerprint(Database, fs, crypto, paths[r], r) };
        }
      } else {
        for (const [r, kind] of [
          ['auth', 'history'],
          ['ledger', 'quota'],
        ]) {
          value.llm[kind] = currentLlmFingerprint(Database, fs, crypto, paths[r], kind);
          need(value.llm[kind] === manifest.receipt[r].logicalSha256);
        }
        const db = new Database(paths.auth, { readonly: true, fileMustExist: true });
        try {
          need(currentHistorySchema(db) === 4);
        } finally {
          db.close();
        }
      }
    }
    for (const c of copies) {
      c.verify();
    }
  } finally {
    for (const c of copies) {
      c.cleanup();
    }
    fs.rmSync(scratch, { recursive: true, force: true });
  }
  const verify = () => {
    need(equal(names(path), listing));
    guards.forEach((f) => f());
    // Full byte hashes are proved at capture and every lifecycle boundary. Between
    // chunk transfers enforce inode/mode/link/size/mtime/ctime without rereading GBs.
    files.forEach((f) => need(equal(stamp(fs.lstatSync(f.path)), f.identity)));
  };
  const verifyBytes = () => {
    verify();
    files.forEach((f) => f.verify());
    verify();
  };
  verifyBytes();

  return {
    value,
    verify,
    verifyBytes,
    evidence: files.map((f) => ({
      path: f.path.slice(path.length + 1),
      identity: f.identity,
      digest: f.sha256 ?? hash(f.bytes),
    })),
  };
}

// Seal only incident evidence, never credential files. Ancestor moves preserve
// file identities/bytes and directory membership; no synthetic complete marker.
export function captureOpenAiRestoreEvidence(path) {
  const entries = [];
  let total = 0;
  const walk = (relative = '') => {
    need(entries.length < 128);
    const current = join(path, relative),
      s = fs.lstatSync(current);
    need(!s.isSymbolicLink() && s.uid === process.getuid());

    if (s.isDirectory()) {
      directory(current, 0o700);
      const listing = names(current);
      entries.push({
        path: relative,
        directory: true,
        identity: [s.dev, s.ino, s.uid, s.mode],
        names: listing,
      });
      for (const n of listing) {
        walk(relative ? relative + '/' + n : n);
      }
    } else {
      total += s.size;
      need(total <= 1024 ** 3);
      const p = byteFile(current);
      entries.push({ path: relative, directory: false, identity: p.identity, digest: p.sha256 });
    }
  };
  walk();
  const verifyIdentityAt = (target) => {
    for (const entry of entries) {
      const p = join(target, entry.path),
        s = fs.lstatSync(p);
      need(!s.isSymbolicLink());

      if (entry.directory) {
        directory(p, 0o700);
        need(equal([s.dev, s.ino, s.uid, s.mode], entry.identity) && equal(names(p), entry.names));
      } else {
        need(equal(stamp(s), entry.identity));
      }
    }
  };
  const verifyAt = (target) => {
    for (const entry of entries) {
      const p = join(target, entry.path),
        s = fs.lstatSync(p);

      if (entry.directory) {
        directory(p, 0o700);
        need(equal([s.dev, s.ino, s.uid, s.mode], entry.identity) && equal(names(p), entry.names));
      } else {
        const current = byteFile(p);
        need(equal(current.identity, entry.identity) && current.sha256 === entry.digest);
      }
    }
  };
  verifyAt(path);

  return { verifyAt, verifyIdentityAt, digest: hash(entries) };
}

// Only identities, counters and owned finite diagnostics leave this boundary.
export function openAiRestoreDiagnostic(error, phase) {
  const reasons = [
    'HELPER_STATE',
    'HELPER_EXECUTABLE_ARGS',
    'HELPER_ENTRYPOINT_PROGRAM',
    'HELPER_IMMUTABLE_IMAGE',
    'READINESS_TIMEOUT',
    'READINESS_RECEIPT',
  ];
  let reason;
  try {
    reason = Object.getOwnPropertyDescriptor(error, 'reason')?.value;
  } catch {}

  return {
    version: 1,
    phase: [
      'intent',
      'fenced',
      'before-api',
      'after-api',
      'start-worker',
      'start-api',
      'start-web',
      'ready-worker',
      'ready-api',
      'ready-web',
      'archive',
    ].includes(phase)
      ? phase
      : 'unknown',
    reason: reasons.includes(reason) ? reason : 'RESTORE_REFUSED',
    backup: currentBackupDiagnostic(error),
    docker: isolatedDockerDiagnostic(error),
  };
}

export function decodeOpenAiRestoreBatch(kind, refs, text) {
  need(
    ['container', 'image', 'network', 'volume'].includes(kind) &&
      Array.isArray(refs) &&
      refs.length > 0 &&
      refs.length <= 16 &&
      new Set(refs).size === refs.length,
  );
  const rows = parse(text),
    key = ['container', 'image'].includes(kind) ? 'Id' : 'Name';
  need(Array.isArray(rows) && rows.length === refs.length);
  const map = new Map();
  for (const row of rows) {
    need(row && refs.includes(row[key]) && !map.has(row[key]));
    map.set(row[key], row);
  }
  need(map.size === refs.length);

  return map;
}

// Fixed fan-out; settle ALL reads before returning/failing. Never used for writes.
export async function collectOpenAiRestoreMetadata(jobs) {
  need(
    Array.isArray(jobs) &&
      jobs.length > 0 &&
      jobs.length <= 20 &&
      jobs.every((job) => typeof job === 'function'),
  );
  const results = await Promise.allSettled(jobs.map((job) => Promise.resolve().then(job)));
  const failed = results.find((r) => r.status === 'rejected');

  if (failed) {
    throw failed.reason;
  }

  return results.map((r) => r.value);
}

export function readOpenAiFailedFencedEvidence(audit) {
  const path = join(audit, OPENAI_PREBUILD_RESTORE.attempt);
  directory(audit, 0o700);
  directory(path, 0o700);
  directory(join(path, 'fenced'), 0o700);
  directory(join(path, 'fenced/core'), 0o700);
  need(
    equal(names(path), ['authority.json', 'fenced', 'helper-fenced-submission.json', 'helper-fenced.json']),
  );
  need(equal(names(join(path, 'fenced')), ['core']));
  const core = join(path, 'fenced/core');
  need(equal(names(core), ['.ledger.sqlite.exporting', 'auth.sqlite', 'private-manifest.json']));
  const proof = privateFile(join(path, 'authority.json'), 65536),
    saved = parse(proof.bytes);
  need(
    hash(saved) === OPENAI_FAILED_FENCED.review &&
      saved.source === OPENAI_FAILED_FENCED.source &&
      saved.kind === OPENAI_PREBUILD_RESTORE.authority &&
      saved.audit === OPENAI_PREBUILD_RESTORE.audit &&
      saved.historicalPeerAuthority === false,
  );
  const submission = parse(privateFile(join(path, 'helper-fenced-submission.json')).bytes);
  const receipt = parse(privateFile(join(path, 'helper-fenced.json')).bytes);
  need(
    equal(submission, {
      version: 1,
      name: `${PROJECT}-llm-${OPENAI_FAILED_FENCED.review.slice(0, 32)}-fenced`,
      image: saved.pins.services.api.image,
      purpose: 'backup',
    }),
  );
  need(equal(receipt, { id: OPENAI_FAILED_FENCED.helper, image: submission.image }));
  const manifest = parse(privateFile(join(core, 'private-manifest.json')).bytes);
  const original = parse(privateFile(join(audit, 'fenced/core/private-manifest.json')).bytes);
  validateExportManifest(manifest);
  validateExportManifest(original);
  need(
    equal(manifest.receipt, original.receipt) &&
      manifest.receipt.ledger.bytes === OPENAI_FAILED_FENCED.ledgerBytes,
  );
  const auth = byteFile(join(core, 'auth.sqlite')),
    partial = byteFile(join(core, '.ledger.sqlite.exporting'));
  need(
    auth.identity.size === manifest.receipt.auth.bytes &&
      auth.sha256 === manifest.receipt.auth.sha256 &&
      partial.identity.size === OPENAI_FAILED_FENCED.partialBytes,
  );
  const originalLedger = byteFile(join(audit, 'fenced/core/ledger.sqlite'));
  need(
    originalLedger.identity.size === manifest.receipt.ledger.bytes &&
      originalLedger.sha256 === manifest.receipt.ledger.sha256,
  );
  const fd = fs.openSync(originalLedger.path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW),
    h = crypto.createHash('sha256'),
    buffer = Buffer.alloc(1024 ** 2);
  try {
    for (let at = 0; at < partial.identity.size; at += buffer.length) {
      const length = Math.min(buffer.length, partial.identity.size - at);
      need(fs.readSync(fd, buffer, 0, length, at) === length);
      h.update(buffer.subarray(0, length));
    }
  } finally {
    fs.closeSync(fd);
  }
  need(h.digest('hex') === partial.sha256);
  originalLedger.verify();
  const seal = captureOpenAiRestoreEvidence(path);

  return {
    saved,
    submission,
    receipt,
    digest: seal.digest,
    verify: () => seal.verifyIdentityAt(path),
    verifyBytes: () => seal.verifyAt(path),
  };
}

// This is the only admitted boundary after the first continuation. Its worker
// start is persisted history; missing/uncertain receipts never become authority.
export function readOpenAiFailedReadyWorkerEvidence(audit, failedEvidence) {
  need(failedEvidence && failedEvidence.saved);
  failedEvidence.verifyBytes();
  const path = join(audit, OPENAI_FAILED_FENCED.attempt);
  directory(path, 0o700);
  need(
    equal(names(path), [
      'authority.json',
      'failure.json',
      'fenced',
      'helper-fenced-submission.json',
      'helper-fenced.json',
      'start-worker-submission.json',
      'started-worker.json',
      'verified-fenced.json',
    ]),
  );
  const seal = captureOpenAiRestoreEvidence(path);
  const read = (name) => parse(privateFile(join(path, name), 65536).bytes);
  const saved = read('authority.json');
  need(
    equal(Object.keys(saved).sort(), [
      'authority',
      'expiredHelper',
      'failedEvidence',
      'kind',
      'qualifiedSource',
      'savedReview',
      'savedSource',
      'version',
    ]),
  );
  need(
    saved.version === 1 &&
      saved.kind === 'saved-authority-fenced-continuation-v1' &&
      saved.savedReview === OPENAI_FAILED_FENCED.review &&
      saved.savedSource === OPENAI_FAILED_FENCED.source &&
      saved.qualifiedSource === OPENAI_FAILED_READY_WORKER.source &&
      saved.failedEvidence === failedEvidence.digest,
  );
  const normalize = (a) => ({
    ...a,
    peers: [...a.peers].sort((a, b) => a.name.localeCompare(b.name)),
    networks: [...a.networks].sort((a, b) => a.Name.localeCompare(b.Name)),
    volumes: [...a.volumes].sort((a, b) => a.Name.localeCompare(b.Name)),
  });
  need(
    equal(
      normalize(saved.authority),
      normalize({ ...failedEvidence.saved, source: OPENAI_FAILED_READY_WORKER.source }),
    ),
  );
  need(
    equal(read('failure.json'), {
      version: 1,
      phase: 'ready-worker',
      reason: 'RESTORE_REFUSED',
      backup: null,
      docker: { cause: 'EXIT_NONZERO', exitCode: 1, signal: null, stdoutBytes: 0, stderrBytes: 252 },
    }),
  );
  need(equal(read('verified-fenced.json'), { version: 1, equalOriginal: true }));
  const worker = saved.authority.peers.find((p) => p.name === 'worker');
  need(worker?.id === OPENAI_FAILED_READY_WORKER.worker && worker.epoch[5] === false);
  need(
    equal(read('start-worker-submission.json'), {
      version: 1,
      id: worker.id,
      image: worker.image,
      operation: 'start-retained-id',
    }),
  );
  const started = read('started-worker.json'),
    e = started.epoch;
  need(
    Array.isArray(e) &&
      e.length === 9 &&
      e[0] === worker.id &&
      e[1] === OPENAI_FAILED_READY_WORKER.startedAt &&
      e[1] !== worker.epoch[1] &&
      typeof e[2] === 'string' &&
      Number.isFinite(Date.parse(e[2])) &&
      Number.isSafeInteger(e[3]) &&
      e[3] > 0 &&
      e[4] === 0 &&
      e[5] === true &&
      e[6] === 'running' &&
      e[7] === 0 &&
      e[8] === '',
  );
  need(equal(started, { version: 1, id: worker.id, epoch: e }));
  const nonce = hash({
    review: OPENAI_FAILED_FENCED.review,
    source: OPENAI_FAILED_READY_WORKER.source,
    continuation: OPENAI_FAILED_FENCED.attempt,
  }).slice(0, 32);
  need(
    equal(read('helper-fenced-submission.json'), {
      version: 1,
      name: `${PROJECT}-llm-${nonce}-fenced`,
      image: saved.authority.pins.services.api.image,
      purpose: 'backup',
    }),
  );
  const helper = read('helper-fenced.json');
  need(
    hex(helper.id) &&
      helper.id !== OPENAI_FAILED_FENCED.helper &&
      !saved.authority.peers.some((p) => p.id === helper.id) &&
      equal(helper, { id: helper.id, image: saved.authority.pins.services.api.image }),
  );
  seal.verifyAt(path);
  failedEvidence.verifyBytes();

  return {
    saved,
    started,
    digest: seal.digest,
    verify: () => seal.verifyIdentityAt(path),
    verifyBytes: () => seal.verifyAt(path),
  };
}

// Change only the known transient branch in the reviewed probe. All signature,
// source/schema/policy/cache checks remain verbatim; no stderr pattern matching.
export function openAiRestoreReadyProgram(name) {
  need(name === 'worker' || name === 'api');
  const branch = "if(e.SCAN_VULN_ENABLED!=='true'||!await chainReady())throw Error('not ready');";
  need(PUBLIC_READY_PROBE.split(branch).length === 2);
  const replacement =
    "if(e.SCAN_VULN_ENABLED!=='true')throw Error('restore-config');" +
    'if(!await chainReady()){process.stdout.write(\'{"version":1,"status":"CHAIN_NOT_READY"}\');process.exit(0);}';

  return (name === 'api' ? PUBLIC_LLM_GATEWAY_PROBE : '') + PUBLIC_READY_PROBE.replace(branch, replacement);
}

// Only an exact, successful-exec CHAIN_NOT_READY receipt is transient. Docker
// rejection, malformed/unknown receipts and identity failures escape immediately.
function readinessFailure(reason) {
  return Object.assign(Error('OPENAI_PREBUILD_RESTORE_REFUSED_OR_HOLD'), { reason });
}

export function classifyOpenAiRestoreReadiness(text, cve) {
  let receipt;
  try {
    need(typeof text === 'string' && Buffer.byteLength(text) <= 1024);
    receipt = parse(text);

    if (equal(receipt, { version: 1, status: 'CHAIN_NOT_READY' })) {
      return 'CHAIN_NOT_READY';
    }

    need(
      receipt?.ready === true &&
        receipt.manifest === cve.manifestDigest &&
        receipt.bundle === cve.artifactSha256 &&
        (equal(Object.keys(receipt).sort(), ['bundle', 'manifest', 'ready']) ||
          (equal(Object.keys(receipt).sort(), ['bundle', 'db', 'manifest', 'ready']) && hex(receipt.db))),
    );
  } catch {
    throw readinessFailure('READINESS_RECEIPT');
  }

  return 'READY';
}

export async function prepareOpenAiRestoreV5({
  root = ROOT,
  home = homedir(),
  run = runIsolatedDocker,
  ambient = process.env,
  Database,
  now = () => performance.now(),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  request = fetch,
  continueFailedFenced = false,
  continueReadyWorker = false,
} = {}) {
  need(
    typeof continueFailedFenced === 'boolean' &&
      typeof continueReadyWorker === 'boolean' &&
      !(continueFailedFenced && continueReadyWorker),
  );
  need(resolve(root) === root && fs.realpathSync(root) === root);
  const statePath = join(root, STATE),
    lock = join(statePath, '.operation.lock');
  const audit = join(statePath, 'llm-deployments', OPENAI_PREBUILD_RESTORE.audit),
    stage = join(lock, 'llm-candidate');
  const attemptName = continueReadyWorker
    ? OPENAI_FAILED_READY_WORKER.attempt
    : continueFailedFenced
      ? OPENAI_FAILED_FENCED.attempt
      : OPENAI_PREBUILD_RESTORE.attempt;
  const attempt = join(audit, attemptName);
  const failedEvidence =
    continueFailedFenced || continueReadyWorker ? readOpenAiFailedFencedEvidence(audit) : null;
  const readyEvidence = continueReadyWorker
    ? readOpenAiFailedReadyWorkerEvidence(audit, failedEvidence)
    : null;
  need(!exists(attempt));
  const archiveParent = join(statePath, 'exact-recovery-compensations');
  const archiveTarget = join(archiveParent, 'openai-prebuild-' + OPENAI_PREBUILD_RESTORE.audit.slice(7));
  need(!exists(archiveTarget));
  const archiveParentVerify = exists(archiveParent)
    ? directoryIdentity(archiveParent)
    : () => need(!exists(archiveParent));
  const disk = fs.statfsSync(statePath);
  need(disk.bavail * disk.bsize >= 4 * 1024 ** 3);
  const source = captureOpenAiRestoreSource(root),
    captured = captureOpenAiPreflightState(root);
  const settings = loadPublicLlmSettings(home, { openai: true });
  const selection = captured.priorSelection,
    profile = captured.profile;
  need(
    selection.version === 5 &&
      selection.keyVolume !== null &&
      equal(settings.selection.openrouter, selection) &&
      settings.selection.credentialVolume === 'openai-secrets',
  );
  need(profile.version === 2 && profile.cve);
  // readProfile has validated this signed v2 release. Fence its exact host binds
  // throughout recovery, without refreshing CVE data or repeatedly reading DBs.
  const cveFiles = [
    profile.cve.releaseHostDir,
    join(profile.cve.releaseHostDir, 'db'),
    profile.cve.publicKeyPath,
    ...['descriptor.json', 'descriptor.sig', 'bundle.bin', 'db/metadata.json', 'db/trivy.db'].map((n) =>
      join(profile.cve.releaseHostDir, n),
    ),
  ].map((path) => {
    need(path.startsWith(statePath + '/') && fs.realpathSync(path) === path);
    const s = fs.lstatSync(path);
    need((s.isFile() || s.isDirectory()) && !s.isSymbolicLink());

    return { path, identity: stamp(s) };
  });
  const verifyCve = () => {
    for (const p of cveFiles) {
      need(fs.realpathSync(p.path) === p.path && equal(stamp(fs.lstatSync(p.path)), p.identity));
    }
  };
  const dirs = [statePath, join(statePath, 'llm-deployments'), audit, lock, stage].map(directoryIdentity);
  const proofs = ['mutation.json', 'helper-fenced-submission.json', 'helper-fenced.json'].map((n) =>
    privateFile(join(lock, n)),
  );
  const marker = parse(proofs[0].bytes),
    submission = parse(proofs[1].bytes),
    helperReceipt = parse(proofs[2].bytes);
  const stageFiles = ['compose.cve.json', 'compose.llm-env.json'].map((n) => privateFile(join(stage, n)));
  const schema = privateFile(join(audit, 'history-schema-preflight.json'));
  const pins = parse(readBounded(join(statePath, 'compose.images.json'), 16384, 0o600));
  need(equal(Object.keys(pins), ['services']) && equal(Object.keys(pins.services).sort(), roles));
  for (const p of Object.values(pins.services)) {
    need(id(p.image) && equal(Object.keys(p), ['image']));
  }
  need(
    equal(marker, {
      version: 1,
      project: PROJECT,
      command: 'public-openai-up',
      phase: 'fence-web',
      endpoint: marker.endpoint,
    }) && /^unix:\/\/\/[^\s\0]+$/.test(marker.endpoint),
  );
  need(
    equal(submission, {
      version: 1,
      name: `${PROJECT}-llm-${OPENAI_PREBUILD_RESTORE.audit.slice(7)}-fenced`,
      image: pins.services.api.image,
      purpose: 'backup',
    }),
  );
  need(
    hex(helperReceipt.id) &&
      equal(helperReceipt, { id: helperReceipt.id, image: submission.image, purpose: 'backup' }),
  );
  need(equal(parse(schema.bytes), { version: 1, historyVersion: 4, migrateSummary: false }));
  need(stageFiles[0].bytes === readBounded(join(statePath, 'compose.cve.json'), 16384, 0o600));
  need(equal(parse(stageFiles[1].bytes), publicLlmEnvironmentOverlay(settings.selection)));
  const catalog = captureDeploymentCatalog(root);
  const completed = catalog.entries
    .filter((e) => e.name !== OPENAI_PREBUILD_RESTORE.audit)
    .map((e) => privateFile(join(e.path, 'complete.json'), 4096));
  for (const p of completed) {
    need(equal(parse(p.bytes), { version: 1, project: PROJECT, preserved: true }));
  }
  need(catalog.active.includes(OPENAI_PREBUILD_RESTORE.audit));
  assertReconciliationHistory(root);
  let claimed = false,
    archiveStarted = false,
    done = false;
  const records = [],
    snapshotProofs = [...(failedEvidence ? [failedEvidence] : []), ...(readyEvidence ? [readyEvidence] : [])],
    snapshotDirectories = [],
    auditNames = [
      'fenced',
      'history-schema-preflight.json',
      ...(failedEvidence ? [OPENAI_PREBUILD_RESTORE.attempt] : []),
      ...(readyEvidence ? [OPENAI_FAILED_FENCED.attempt] : []),
    ];
  let attemptIdentity;
  const prefix = () => {
    need(!names(statePath).some((n) => n.endsWith('.lock') && n !== '.operation.lock'));

    if (claimed) {
      attemptIdentity();
      need(
        equal(
          names(attempt),
          [...records.map((p) => p.path.split('/').at(-1)), ...snapshotDirectories].sort(),
        ),
      );
    }

    need(
      equal(names(lock), [
        'helper-fenced-submission.json',
        'helper-fenced.json',
        'llm-candidate',
        'mutation.json',
      ]),
    );
    need(equal(names(stage), ['compose.cve.json', 'compose.llm-env.json']));
    need(equal(names(audit), [...auditNames, ...(claimed ? [attemptName] : [])].sort()));
  };
  const fence = () => {
    need(!archiveStarted && !done && !exists(archiveTarget));
    archiveParentVerify();
    source.verify();
    captured.verify();
    settings.verify();
    verifyCve();
    dirs.forEach((f) => f());
    prefix();
    for (const p of [...proofs, ...stageFiles, schema, ...completed, ...records]) {
      p.verify();
    }
    catalog.verify();
    snapshotProofs.forEach((p) => p.verify());
  };
  fence();
  const DB = Database ?? requireApi('better-sqlite3');
  const baseline = await readOpenAiRestoreBaseline(join(audit, 'fenced'), DB);
  snapshotProofs.push(baseline);
  fence();

  if (readyEvidence) {
    const completedFenced = await readOpenAiRestoreBaseline(
      join(audit, OPENAI_FAILED_FENCED.attempt, 'fenced'),
      DB,
    );
    need(sameStores(baseline.value, completedFenced.value));
    snapshotProofs.push(completedFenced);
    fence();
  }

  const baseEnv = dockerEnvironment(ambient);
  const endpoint =
    baseEnv.DOCKER_HOST && !baseEnv.DOCKER_CONTEXT
      ? baseEnv.DOCKER_HOST
      : parse(
          await run(
            [
              'context',
              'inspect',
              ...(baseEnv.DOCKER_CONTEXT ? [baseEnv.DOCKER_CONTEXT] : []),
              '--format',
              '{{json .Endpoints.docker.Host}}',
            ],
            { root, env: baseEnv, timeout: 15000 },
          ),
        );
  need(endpoint === marker.endpoint);
  const env = { ...baseEnv, DOCKER_HOST: endpoint, COMPOSE_DISABLE_ENV_FILE: '1' };
  for (const k of ['DOCKER_CONTEXT', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH']) {
    delete env[k];
  }
  const options = { root, env },
    end = now() + OPENAI_RESTORE_ROUTE_TIMEOUT_MS;
  const dispatch = async (args, extra = {}) => {
    fence();
    need(now() < end);
    const result = await run(args, {
      ...options,
      ...extra,
      timeout: Math.max(1, Math.floor(Math.min(extra.timeout ?? 30000, end - now()))),
    });
    fence();

    return result;
  };
  // Namespace readers use project-name AND ownership-label censuses. No unscoped
  // container observation (in particular the separate 8080 project) is forwarded.
  const metadata = async (args) => {
    const [kind, op, ...refs] = args;
    need(['container', 'network', 'volume', 'image'].includes(kind) && ['inspect', 'ls'].includes(op));

    if (op === 'inspect') {
      need(refs.length > 0 && refs.length <= 16 && new Set(refs).size === refs.length);
      for (const ref of refs) {
        need(
          kind === 'container'
            ? hex(ref) || roles.some((n) => ref === `${PROJECT}-${n}-1`)
            : kind === 'image'
              ? id(ref) || ref.startsWith(`${PROJECT}-`)
              : kind === 'volume'
                ? [
                    selection.keyVolume,
                    'openai-secrets',
                    `${PROJECT}_auth_accounts`,
                    `${PROJECT}_scan_ledger`,
                  ].includes(ref)
                : [
                    'auth_internal',
                    'scan_internal',
                    'registry_uplink',
                    'web_edge',
                    'llm_internal',
                    'llm_uplink',
                  ].some((n) => ref === `${PROJECT}_${n}`),
        );
      }

      return dispatch(args);
    }

    if (kind === 'image') {
      return dispatch([...args, '--filter', `reference=${PROJECT}-*`]);
    }

    if (args.includes('--filter')) {
      const filters = args.filter((_, i) => args[i - 1] === '--filter');
      need(
        filters.every((f) =>
          [selection.keyVolume, 'openai-secrets', `${PROJECT}_auth_accounts`, `${PROJECT}_scan_ledger`].some(
            (v) => f === `volume=${v}`,
          ),
        ),
      );

      return dispatch(args);
    }

    const a = await dispatch([
      ...args,
      '--filter',
      `name=${kind === 'container' ? '^/' : '^'}${PROJECT}${kind === 'container' ? '-' : '_'}`,
    ]);
    const b = await dispatch([...args, '--filter', `label=com.docker.compose.project=${PROJECT}`]);

    return [...new Set((a + '\n' + b).split('\n').filter(Boolean))].join('\n');
  };
  const one = async (kind, ref) => {
    const v = parse(await metadata([kind, 'inspect', ref]));
    need(v.length === 1);

    return v[0];
  };
  const daemon = parse(await dispatch(['info', '--format', '{{json .ID}}']));
  need(typeof daemon === 'string' && daemon.length > 0 && daemon.length < 200);
  const images = {};
  for (const n of roles) {
    const im = await one('image', pins.services[n].image);
    need(im.Id === pins.services[n].image);
    validatePublicLlmImage(im, n);
    images[n] = im;
  }
  let expiredHelper = failedEvidence ? await one('container', failedEvidence.receipt.id) : null;
  const validateExpiredHelper = (c) => {
    need(
      failedEvidence &&
        c.Id === OPENAI_FAILED_FENCED.helper &&
        c.State.ExitCode === 73 &&
        c.State.Pid === 0 &&
        !c.State.Error &&
        c.State.StartedAt === OPENAI_FAILED_FENCED.startedAt &&
        c.State.FinishedAt === OPENAI_FAILED_FENCED.finishedAt,
    );
    validateCurrentPublicLlmHelper(c, failedEvidence.submission.name, images.api, 'backup', 'exited');
    for (const m of c.Mounts.filter((m) => m.Type === 'volume')) {
      need(
        failedEvidence.saved.volumes.some(
          (v) => v.Name === m.Name && m.Source === v.Mountpoint && m.Driver === 'local',
        ),
      );
    }

    if (expiredHelper) {
      need(
        c.Created === expiredHelper.Created &&
          equal(epoch(c), epoch(expiredHelper)) &&
          hash(helperAuthorityProjection(c)) === hash(helperAuthorityProjection(expiredHelper)),
      );
    }
  };

  if (expiredHelper) {
    validateExpiredHelper(expiredHelper);
  }

  // Partition ONLY the independently validated, receipt-bound exited helper for
  // legacy admission. Full unprojected census/consumers below still account for it.
  const admissionMetadata = async (args) => {
    const text = await metadata(args);

    if (!expiredHelper || args[0] !== 'container' || args[1] !== 'ls') {
      return text;
    }

    return text
      .split('\n')
      .filter((line) => {
        if (![expiredHelper.Id, expiredHelper.Name.slice(1)].includes(line.split('\t')[0])) {
          return true;
        }

        need(args.includes('--all'));

        return false;
      })
      .join('\n');
  };
  const inventory = await inspectCurrentPublicLlmNamespace(
    admissionMetadata,
    options,
    root,
    profile.cve,
    selection,
    { secret: captured.jwt, images },
  );
  need(
    inventory.containers.length === 7 && inventory.networks.length === 6 && inventory.volumes.length === 3,
  );
  const model = expectedPublicLlmConfig(root, profile.cve, selection),
    peers = new Map(inventory.containers.map((c) => [role(c), c]));
  need(equal([...peers.keys()].sort(), roles));
  for (const [n, c] of peers) {
    need(c.Image === pins.services[n].image);
    validateExecutionCommand(c);
    state(c, ['egress', 'llm-egress'].includes(n) || (!!readyEvidence && n === 'worker'));

    if (readyEvidence && n === 'worker') {
      need(c.Id === readyEvidence.started.id && equal(epoch(c), readyEvidence.started.epoch));
    }
  }
  const secretVolume = await one('volume', 'openai-secrets');
  validateOpenAiVolume(secretVolume, settings.selection);
  const config = parse(
    await dispatch(publicLlmComposeArguments(root, ['config', '--format', 'json'], { cve: true }), {
      env: { ...env, SCAN_JWT_SECRET: CONFIG_SECRET },
    }),
  );
  validatePublicLlmConfig(config, root, profile.cve, selection, images);
  let activeHelper = null;
  const batch = async (kind, refs) => {
    const unique = [...new Set(refs)];

    return decodeOpenAiRestoreBatch(kind, unique, await metadata([kind, 'inspect', ...unique]));
  };
  const verify = async () => {
    fence();
    const volumeNames = [...inventory.volumes.map((v) => v.Name), 'openai-secrets'];
    const namespaceRequests = [
      ['network', inventory.networks],
      ['volume', inventory.volumes.filter((v) => v.Name.startsWith(PROJECT + '_'))],
    ];
    const userRequests = volumeNames.flatMap((volume) => [true, false].map((all) => ({ volume, all })));
    const [observedDaemon, containers, observedImages, observedVolumes, observedNetworks, ...listings] =
      await collectOpenAiRestoreMetadata([
        () => dispatch(['info', '--format', '{{json .ID}}']),
        () =>
          batch(
            'container',
            [...peers.values()]
              .map((c) => c.Id)
              .concat(expiredHelper ? [expiredHelper.Id] : [], activeHelper ? [activeHelper.id] : []),
          ),
        () =>
          batch(
            'image',
            roles.map((n) => images[n].Id),
          ),
        () => batch('volume', volumeNames),
        () =>
          batch(
            'network',
            inventory.networks.map((n) => n.Name),
          ),
        ...namespaceRequests.map(
          ([kind]) =>
            () =>
              metadata([kind, 'ls', '--format', '{{.Name}}\t{{.Label "com.docker.compose.project"}}']),
        ),
        () =>
          metadata([
            'container',
            'ls',
            '--all',
            '--no-trunc',
            '--format',
            '{{.ID}}\t{{.Names}}\t{{.Label "com.docker.compose.project"}}',
          ]),
        ...userRequests.map(
          ({ volume, all }) =>
            () =>
              metadata([
                'container',
                'ls',
                ...(all ? ['--all'] : []),
                '--no-trunc',
                '--filter',
                `volume=${volume}`,
                '--format',
                '{{.ID}}',
              ]),
        ),
      ]);
    fence();
    need(parse(observedDaemon) === daemon);

    if (expiredHelper) {
      validateExpiredHelper(containers.get(expiredHelper.Id));
    }

    if (activeHelper) {
      const c = containers.get(activeHelper.id);
      validateCurrentPublicLlmHelper(c, activeHelper.name, images.api, 'backup', activeHelper.mode);

      if (activeHelper.control) {
        need(hash(helperAuthorityProjection(c)) === activeHelper.control);
      }

      if (activeHelper.mode === 'running' && activeHelper.execution) {
        need(equal([c.Created, c.State.StartedAt, c.State.Pid, c.RestartCount], activeHelper.execution));
      }

      if (activeHelper.mode === 'exited') {
        need(c.State.ExitCode === 0 && c.State.StartedAt === activeHelper.execution[1]);
      }
    }

    for (const [n, previous] of peers) {
      const c = containers.get(previous.Id);
      need(c.Id === previous.Id && control(c) === control(previous) && equal(epoch(c), epoch(previous)));
      validatePublicLlmContainer(
        c,
        n,
        model.services[n],
        images[n],
        model,
        { secret: captured.jwt, images },
        selection,
      );
      state(c, previous.State.Running);

      if (n === 'api' && previous.State.Running && previous.State.Health?.Status === 'healthy') {
        need(c.State.Health?.Status === 'healthy');
      }
    }
    for (const n of roles) {
      const im = observedImages.get(images[n].Id);
      need(im.Id === images[n].Id && im.Os === images[n].Os && equal(im.Config, images[n].Config));
      validatePublicLlmImage(im, n);
    }
    for (const v of [...inventory.volumes, secretVolume]) {
      need(equal(observedVolumes.get(v.Name), v));
    }
    for (const [index, [, items]] of namespaceRequests.entries()) {
      const actual = listings[index].trim().split('\n').filter(Boolean).sort();
      need(equal(actual, items.map((v) => [v.Name, PROJECT].join('\t')).sort()));
    }
    for (const n of inventory.networks) {
      const current = observedNetworks.get(n.Name);
      need(equal({ ...current, Containers: {} }, { ...n, Containers: {} }));
      need(
        equal(
          Object.keys(current.Containers ?? {}).sort(),
          [...peers.values()]
            .filter((c) => c.State.Running && Object.hasOwn(c.NetworkSettings.Networks, n.Name))
            .map((c) => c.Id)
            .sort(),
        ),
      );
    }
    const census = listings[2].trim().split('\n').filter(Boolean).sort();
    need(
      equal(
        census,
        [...peers.values()]
          .map((c) => [c.Id, c.Name.slice(1), PROJECT].join('\t'))
          .concat(
            expiredHelper ? [[expiredHelper.Id, expiredHelper.Name.slice(1), PROJECT].join('\t')] : [],
            activeHelper ? [[activeHelper.id, activeHelper.name, PROJECT].join('\t')] : [],
          )
          .sort(),
      ),
    );
    for (const [index, { volume, all }] of userRequests.entries()) {
      const actual = listings[index + 3].trim().split('\n').filter(Boolean).sort();
      const wanted = [...peers.values()]
        .filter(
          (c) => (all || c.State.Running) && c.Mounts.some((m) => m.Type === 'volume' && m.Name === volume),
        )
        .map((c) => c.Id);

      if (
        activeHelper &&
        (all || activeHelper.running) &&
        [`${PROJECT}_auth_accounts`, `${PROJECT}_scan_ledger`].includes(volume)
      ) {
        wanted.push(activeHelper.id);
      }

      if (
        expiredHelper &&
        all &&
        expiredHelper.Mounts.some((m) => m.Type === 'volume' && m.Name === volume)
      ) {
        wanted.push(expiredHelper.Id);
      }

      need(equal(actual, wanted.sort()));
    }
    fence();
  };
  await verify();
  const authority = {
    version: 1,
    kind: OPENAI_PREBUILD_RESTORE.authority,
    audit: OPENAI_PREBUILD_RESTORE.audit,
    historicalPeerAuthority: false,
    reportedOriginalSource: OPENAI_PREBUILD_RESTORE.reportedOriginalSource,
    source: source.digest,
    endpoint,
    daemon,
    selection,
    profile,
    pins,
    cveFiles,
    peers: [...peers].map(([name, c]) => ({
      name,
      id: c.Id,
      image: c.Image,
      control: control(c),
      epoch: epoch(c),
    })),
    networks: inventory.networks,
    volumes: [...inventory.volumes, secretVolume],
    baseline: baseline.value,
    baselineEvidence: baseline.evidence,
    records: [...proofs, ...stageFiles, schema].map((p) => ({
      name: p.path.slice(statePath.length + 1),
      identity: p.identity,
      digest: hash(p.bytes),
    })),
    // No JWT bytes or fingerprint, not even inside the review-token input.
    jwtIdentity: privateFile(join(statePath, 'scan-jwt'), 96).identity,
  };

  if (failedEvidence) {
    const normalize = (a) => ({
      ...a,
      peers: [...a.peers].sort((a, b) => a.name.localeCompare(b.name)),
      networks: [...a.networks].sort((a, b) => a.Name.localeCompare(b.Name)),
      volumes: [...a.volumes].sort((a, b) => a.Name.localeCompare(b.Name)),
    });
    // Every old authority field, including baseline/evidence/JWT identity, must
    // still match. Only the independently qualified executable source may change.
    const comparable = { ...authority, source: failedEvidence.saved.source };

    if (readyEvidence) {
      // Only the explicitly receipted worker start may differ from the saved
      // pre-start authority. Never accept a current epoch as replacement history.
      comparable.peers = authority.peers.map((p) => {
        if (p.name !== 'worker') {
          return p;
        }

        const saved = failedEvidence.saved.peers.find((p) => p.name === 'worker');
        need(
          p.id === saved.id &&
            p.image === saved.image &&
            p.control === saved.control &&
            equal(p.epoch, readyEvidence.started.epoch),
        );

        return { ...p, epoch: saved.epoch };
      });
      comparable.networks = authority.networks.map((n) => {
        const containers = { ...n.Containers };
        delete containers[readyEvidence.started.id];

        return { ...n, Containers: containers };
      });
    }

    need(equal(normalize(comparable), normalize(failedEvidence.saved)));

    if (readyEvidence) {
      need(
        equal(readyEvidence.saved.expiredHelper, {
          id: expiredHelper.Id,
          image: expiredHelper.Image,
          control: hash(helperAuthorityProjection(expiredHelper)),
          epoch: epoch(expiredHelper),
        }),
      );
    }

    for (const m of expiredHelper.Mounts.filter((m) => m.Type === 'volume')) {
      need(
        inventory.volumes.some((v) => v.Name === m.Name && m.Source === v.Mountpoint && m.Driver === 'local'),
      );
    }
  }

  const review = failedEvidence ? OPENAI_FAILED_FENCED.review : hash(authority);
  const summary = Object.freeze({
    audit: OPENAI_PREBUILD_RESTORE.audit,
    authority: OPENAI_PREBUILD_RESTORE.authority,
    review,
    source: source.digest,
    files: source.files,
    modules: source.modules,
    services: 7,
    networks: 6,
    publishedVersion: 5,
    historicalPeerAuthority: false,
    lifecycle: false,
    ...(failedEvidence
      ? {
          continuation: attemptName,
          failedEvidence: failedEvidence.digest,
          savedSource: OPENAI_FAILED_FENCED.source,
        }
      : {}),
    ...(readyEvidence
      ? {
          readyWorkerEvidence: readyEvidence.digest,
          failedContinuationSource: OPENAI_FAILED_READY_WORKER.source,
          workerEpochBound: true,
          repeatFenced: false,
          restartWorker: false,
        }
      : {}),
  });
  const record = (name, value) => {
    fence();
    const path = join(attempt, name);
    writeExclusive(path, JSON.stringify(value), 0o600);
    syncDirectory(attempt);
    records.push(privateFile(path, 4 * 1024 ** 2));
  };
  const helperNonce = (
    failedEvidence ? hash({ review, source: source.digest, continuation: attemptName }) : review
  ).slice(0, 32);
  need(!failedEvidence || helperNonce !== review.slice(0, 32));
  let nextSnapshot = readyEvidence ? 1 : 0,
    operationPhase = 'intent';
  const snapshot = async (phase) => {
    operationPhase = phase;
    need(phase === phases[nextSnapshot]);
    await verify();
    snapshotProofs.forEach((p) => p.verifyBytes());
    const output = join(attempt, phase);
    fs.mkdirSync(output, { mode: 0o700 });
    snapshotDirectories.push(phase);
    syncDirectory(attempt);
    const name = `${PROJECT}-llm-${helperNonce}-${phase}`,
      image = images.api;
    record(`helper-${phase}-submission.json`, { version: 1, name, image: image.Id, purpose: 'backup' });
    const helperId = (await dispatch(currentPublicLlmHelperArguments(name, image.Id, 'backup'))).trim();
    need(hex(helperId));
    activeHelper = { id: helperId, name, running: false, mode: 'created' };
    record(`helper-${phase}.json`, { id: helperId, image: image.Id });
    let helperControl, execution;
    const check = async (mode) => {
      const c = await one('container', helperId);
      need(c.Id === helperId);
      validateCurrentPublicLlmHelper(c, name, image, 'backup', mode);
      const identity = hash(helperAuthorityProjection(c));

      if (helperControl) {
        need(identity === helperControl);
      } else {
        helperControl = identity;
      }

      if (mode === 'running') {
        const e = [c.Created, c.State.StartedAt, c.State.Pid, c.RestartCount];

        if (execution) {
          need(equal(e, execution));
        } else {
          execution = e;
        }
      }

      if (mode === 'exited') {
        need(c.State.ExitCode === 0 && c.State.StartedAt === execution[1]);
      }

      for (const m of c.Mounts.filter((m) => m.Type === 'volume')) {
        need(
          inventory.volumes.some(
            (v) => v.Name === m.Name && m.Source === v.Mountpoint && m.Driver === 'local',
          ),
        );
      }
      activeHelper.control = helperControl;
      activeHelper.execution = execution;
      await verify();
    };
    await check('created');
    await dispatch(['container', 'start', helperId]);
    activeHelper.running = true;
    activeHelper.mode = 'running';
    await check('running');
    const deadline = now() + 120000;
    for (;;) {
      await check('running');
      const r = parse(
        await dispatch([
          'container',
          'exec',
          helperId,
          'node',
          '-e',
          "const fs=require('node:fs');try{process.stdout.write(fs.readFileSync('/backup/ready.json','utf8'));}catch{process.stdout.write('{}');}",
        ]),
      );

      if (r.ready === true) {
        need(r.llmPresent === true);
        break;
      }

      need(now() < deadline);
      await sleep(1000);
    }
    for (const group of ['core', 'llm']) {
      const dir = join(output, group);
      fs.mkdirSync(dir, { mode: 0o700 });
      syncDirectory(output);
      const read = (request) =>
        readCurrentBackupExport({
          request,
          check: () => check('running'),
          dispatch: (request) =>
            dispatch([
              'container',
              'exec',
              helperId,
              'node',
              '-e',
              PUBLIC_LLM_EXPORT_PROGRAM,
              JSON.stringify({ group, request }),
            ]),
          phase,
          group,
        });
      const manifest = await read({ action: 'manifest' });
      validateExportManifest(manifest);
      writeExclusive(join(dir, 'private-manifest.json'), JSON.stringify(manifest), 0o600);
      syncDirectory(dir);
      for (const role of ['auth', 'ledger']) {
        await transferCurrentBackupSnapshot({
          dir,
          role,
          manifest,
          readChunk: read,
          verify: () => check('running'),
          phase,
          group,
        });
      }
      need(equal(manifest, await read({ action: 'manifest' })));
      syncDirectory(dir);
    }
    await check('running');
    await dispatch(['container', 'stop', '--time', '10', helperId], { timeout: 20000 });
    activeHelper.running = false;
    activeHelper.mode = 'exited';
    await check('exited');
    await dispatch(['container', 'rm', helperId]);
    activeHelper = null;
    await verify();
    const proof = await readOpenAiRestoreBaseline(output, DB);
    snapshotProofs.push(proof);
    nextSnapshot++;
    record(`verified-${phase}.json`, { version: 1, equalOriginal: sameStores(baseline.value, proof.value) });

    return proof.value;
  };
  const start = async (name) => {
    operationPhase = 'start-' + name;
    need(['worker', 'api', 'web'].includes(name) && !(readyEvidence && name === 'worker'));
    await verify();
    snapshotProofs.forEach((p) => p.verifyBytes());
    const previous = peers.get(name);
    state(previous, false);
    record(`start-${name}-submission.json`, {
      version: 1,
      id: previous.Id,
      image: previous.Image,
      operation: 'start-retained-id',
    });
    await dispatch(['container', 'start', previous.Id]);
    const c = await one('container', previous.Id);
    need(c.Id === previous.Id && control(c) === control(previous));
    state(c, true);
    need(c.State.StartedAt !== previous.State.StartedAt);
    validatePublicLlmContainer(
      c,
      name,
      model.services[name],
      images[name],
      model,
      { secret: captured.jwt, images },
      selection,
    );
    peers.set(name, c);
    record(`started-${name}.json`, { version: 1, id: c.Id, epoch: epoch(c) });
    await verify();
  };
  const ready = async (name) => {
    operationPhase = 'ready-' + name;
    const deadline = now() + 120000;
    const remaining = () => {
      const left = deadline - now();

      if (!(left > 0)) {
        throw readinessFailure('READINESS_TIMEOUT');
      }

      return Math.max(1, Math.floor(left));
    };
    for (;;) {
      remaining();
      await verify();
      remaining();

      if (name === 'web') {
        for (const [path, status] of [
          ['/', 200],
          ['/api/v1/auth/me', 401],
          ['/api/v1/browser/scans/00000000-0000-0000-0000-000000000000/llm/readiness', 401],
        ]) {
          const r = await request('http://127.0.0.1:8081' + path, {
            redirect: 'error',
            signal: AbortSignal.timeout(5000),
          });
          await r.body?.cancel();
          need(r.status === status);
        }
        record('ready-web.json', { version: 1, web: 200, auth: 401 });

        return;
      }

      const previous = peers.get(name),
        c = await one('container', previous.Id);
      need(c.Id === previous.Id && control(c) === control(previous) && equal(epoch(c), epoch(previous)));
      state(c, true);

      if (name === 'worker' || c.State.Health?.Status === 'healthy') {
        const code = openAiRestoreReadyProgram(name);
        const text = await dispatch(
          ['container', 'exec', c.Id, 'node', '--import', 'tsx', '--input-type=module', '-e', code],
          { timeout: remaining() },
        );
        remaining();
        const result = classifyOpenAiRestoreReadiness(text, profile.cve);
        // Readiness never authorizes a changed/restarted container. This check is
        // required after BOTH a transient and a successful receipt.
        await verify();
        remaining();

        if (result === 'READY') {
          if (name === 'api') {
            const after = await one('container', c.Id);
            need(
              after.Id === c.Id &&
                control(after) === control(c) &&
                equal(epoch(after), epoch(c)) &&
                after.State.Health?.Status === 'healthy',
            );
            state(after, true);
            peers.set(name, after);
            await verify();
            remaining();
          }

          record(`ready-${name}.json`, { version: 1, ready: true });

          return;
        }
      }

      await sleep(Math.min(1000, remaining()));
    }
  };
  const archive = async () => {
    operationPhase = 'archive';
    await verify();
    need(nextSnapshot === 3 && !activeHelper);
    const final = await inspectCurrentPublicLlmNamespace(
      admissionMetadata,
      options,
      root,
      profile.cve,
      selection,
      { secret: captured.jwt, images },
    );
    need(equal(final.containers.map((c) => c.Id).sort(), inventory.containers.map((c) => c.Id).sort()));
    for (const c of final.containers) {
      const previous = peers.get(role(c));
      need(control(c) === control(previous) && equal(epoch(c), epoch(previous)));
      state(c, !role(c).endsWith('volume-init'));
    }
    snapshotProofs.forEach((p) => p.verifyBytes());
    need(final.containers.find((c) => role(c) === 'api').State.Health?.Status === 'healthy');

    if (expiredHelper) {
      await verify();
      failedEvidence.verifyBytes();
      const c = await one('container', expiredHelper.Id);
      validateExpiredHelper(c);
      record('retire-expired-helper-submission.json', {
        version: 1,
        id: c.Id,
        image: c.Image,
        exitCode: 73,
        control: hash(helperAuthorityProjection(c)),
        epoch: epoch(c),
        operation: 'remove-validated-exited-helper',
      });
      await dispatch(['container', 'rm', c.Id]);
      expiredHelper = null;
      record('retired-expired-helper.json', { version: 1, id: c.Id });
      await verify();
    }

    record('terminal-prepared.json', {
      version: 1,
      outcome: 'compensated-to-v5',
      review,
      preserved: true,
      generationVerified: false,
      openaiActivated: false,
    });
    // The lock remains until the original audit and new evidence are outside the
    // active deployment catalog and unchanged readers accept the remaining history.
    // A partial archive is HOLD; this entry has no archive-resume branch.
    const sealedAudit = captureOpenAiRestoreEvidence(audit),
      sealedLock = captureOpenAiRestoreEvidence(lock);
    fence();
    source.verify();
    captured.verify();
    settings.verify();
    // A guard already recognized by ordinary lifecycle remains through all
    // archive verification. Its new command cannot authorize a frozen recovery.
    const terminalGuard = join(statePath, '.recover-build-and-redeploy.lock');
    need(!exists(terminalGuard));
    fs.mkdirSync(terminalGuard, { mode: 0o700 });
    writeExclusive(
      join(terminalGuard, 'intent.json'),
      JSON.stringify({
        version: 1,
        project: PROJECT,
        command: 'openai-prebuild-restore-v5-terminal',
        audit: OPENAI_PREBUILD_RESTORE.audit,
        review,
      }),
      0o600,
    );
    syncDirectory(terminalGuard);
    syncDirectory(statePath);
    const sealedGuard = captureOpenAiRestoreEvidence(terminalGuard);
    archiveStarted = true;

    if (!exists(archiveParent)) {
      fs.mkdirSync(archiveParent, { mode: 0o700 });
      syncDirectory(statePath);
    }

    directory(archiveParent, 0o700);
    need(fs.lstatSync(archiveParent).dev === fs.lstatSync(audit).dev);
    need(!exists(archiveTarget));
    fs.mkdirSync(archiveTarget, { mode: 0o700 });
    syncDirectory(archiveParent);
    fs.renameSync(audit, join(archiveTarget, 'incident'));
    syncDirectory(join(statePath, 'llm-deployments'));
    syncDirectory(archiveTarget);
    sealedAudit.verifyAt(join(archiveTarget, 'incident'));
    sealedLock.verifyAt(lock);
    validateCurrentAuditHistory(root);
    assertReconciliationHistory(root);
    source.verify();
    captured.verify();
    settings.verify();
    verifyCve();
    writeExclusive(
      join(archiveTarget, 'restored-v5.json'),
      JSON.stringify({
        version: 1,
        project: PROJECT,
        audit: OPENAI_PREBUILD_RESTORE.audit,
        outcome: 'compensated-to-v5',
        review,
        preserved: true,
        evidence: { incident: sealedAudit.digest, lock: sealedLock.digest },
        historicalPeerAuthority: false,
        generationVerified: false,
        openaiActivated: false,
      }),
      0o600,
    );
    syncDirectory(archiveTarget);
    sealedAudit.verifyAt(join(archiveTarget, 'incident'));
    sealedLock.verifyAt(lock);
    source.verify();
    captured.verify();
    settings.verify();
    verifyCve();
    sealedGuard.verifyAt(terminalGuard);
    fs.renameSync(lock, join(archiveTarget, 'operation.lock'));
    syncDirectory(archiveTarget);
    syncDirectory(statePath);
    sealedLock.verifyAt(join(archiveTarget, 'operation.lock'));
    sealedAudit.verifyAt(join(archiveTarget, 'incident'));
    validateCurrentAuditHistory(root);
    assertReconciliationHistory(root);
    source.verify();
    captured.verify();
    settings.verify();
    verifyCve();
    sealedGuard.verifyAt(terminalGuard);
    // Last namespace mutation is the commit point; no engine call follows it.
    fs.renameSync(terminalGuard, join(archiveTarget, 'terminal-operation.lock'));
    syncDirectory(archiveTarget);
    syncDirectory(statePath);
    done = true;
  };

  return {
    summary,
    async restore(token, approvedSource) {
      need(
        token === review &&
          (!failedEvidence || approvedSource === source.digest) &&
          !claimed &&
          !archiveStarted &&
          !done,
      );
      try {
        return await executeOpenAiRestoreV5(
          {
            verify,
            snapshot,
            start,
            ready,
            archive,
            async intent() {
              await verify();
              fence();
              need(!exists(attempt));
              fs.mkdirSync(attempt, { mode: 0o700 });
              attemptIdentity = directoryIdentity(attempt);
              claimed = true;
              syncDirectory(audit);
              record(
                'authority.json',
                failedEvidence
                  ? {
                      version: 1,
                      kind: readyEvidence
                        ? 'saved-authority-ready-worker-continuation-v1'
                        : 'saved-authority-fenced-continuation-v1',
                      savedReview: review,
                      savedSource: OPENAI_FAILED_FENCED.source,
                      qualifiedSource: source.digest,
                      failedEvidence: failedEvidence.digest,
                      ...(readyEvidence
                        ? {
                            readyWorkerEvidence: readyEvidence.digest,
                            failedContinuationSource: OPENAI_FAILED_READY_WORKER.source,
                            startedWorker: readyEvidence.started,
                            repeatFenced: false,
                            restartWorker: false,
                          }
                        : {}),
                      expiredHelper: {
                        id: expiredHelper.Id,
                        image: expiredHelper.Image,
                        control: hash(helperAuthorityProjection(expiredHelper)),
                        epoch: epoch(expiredHelper),
                      },
                      authority,
                    }
                  : authority,
              );
            },
          },
          baseline.value,
          { resumeReadyWorker: !!readyEvidence },
        );
      } catch (error) {
        const diagnostic = openAiRestoreDiagnostic(error, operationPhase);
        // Never repair a failed fence to log a diagnostic; if safe append fails,
        // only the finite diagnostic is returned to the caller/CLI.
        try {
          if (claimed && !archiveStarted && !done) {
            record('failure.json', diagnostic);
          }
        } catch {}
        const refused = Error('OPENAI_PREBUILD_RESTORE_REFUSED_OR_HOLD');
        restoreFailures.set(refused, diagnostic);
        throw refused;
      }
    },
  };
}

const restoreFailures = new WeakMap();
export function openAiRestoreFailure(error) {
  return restoreFailures.get(error) ?? null;
}

export async function openAiPrebuildRestore(argv, options = {}) {
  const [command, ...flags] = argv;
  need(
    [
      'check-restore-v5',
      'restore-v5-first',
      'check-restore-v5-fenced',
      'continue-restore-v5-fenced',
      'check-restore-v5-ready-worker',
      'continue-restore-v5-ready-worker',
    ].includes(command),
  );
  need(flags[0] === '--audit' && flags[1] === OPENAI_PREBUILD_RESTORE.audit);
  const readyWorker = command.endsWith('-ready-worker'),
    continuation = readyWorker || command.endsWith('-fenced'),
    check = command.startsWith('check-');
  need(
    check
      ? flags.length === 2
      : continuation
        ? flags.length === 8 &&
          flags[2] === '--review' &&
          flags[3] === OPENAI_FAILED_FENCED.review &&
          flags[4] === '--source' &&
          hex(flags[5]) &&
          flags[6] === '--ack-saved-authority' &&
          flags[7] === '--ack-restore-v5-only'
        : flags.length === 6 &&
          flags[2] === '--review' &&
          hex(flags[3]) &&
          flags[4] === '--ack-new-current-authority' &&
          flags[5] === '--ack-restore-v5-only',
  );
  const context = await prepareOpenAiRestoreV5({
    ...options,
    continueFailedFenced: continuation && !readyWorker,
    continueReadyWorker: readyWorker,
  });

  return check ? context.summary : context.restore(flags[3], continuation ? flags[5] : undefined);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  openAiPrebuildRestore(process.argv.slice(2))
    .then((value) => console.log(JSON.stringify(value)))
    .catch((error) => {
      console.error(
        'OPENAI_PREBUILD_RESTORE_REFUSED_OR_HOLD; evidence retained; no retry/unlock/automatic rollback.',
      );
      const diagnostic = openAiRestoreFailure(error);

      if (diagnostic) {
        console.error(JSON.stringify(diagnostic));
      }

      process.exitCode = 1;
    });
}

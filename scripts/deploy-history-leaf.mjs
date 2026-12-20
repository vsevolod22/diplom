// Shared READ-ONLY completed deployment history. No engine/lifecycle authority,
// import-time filesystem access, receipt rewrite, recovery or cleanup operations.
import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { isDeepStrictEqual as equal } from 'node:util';
import { PROJECT, STATE } from './public-image-stand.mjs';
import { DEPLOYMENT_RETAINED_REFERENCE_LIMIT } from './public-llm-deployment-catalog.mjs';
import {
  BOOTSTRAP_COMPLETION_VERSION,
  completionReferences,
  retainedReferenceHistory,
  assertAdapterHistoryCapacity,
} from './deploy-reference-custody.mjs';
import { captureImageRetirements } from './deploy-image-retirements.mjs';
const RECORDS = 'deploy-adapter-v1';
export const SNAPSHOT_OFFLOADS = 'snapshot-offloads-v1';
const KEEP_HOT_SNAPSHOTS = 2;
const offloadPhases = ['after-api', 'before-api', 'fenced'];
const offloadGroups = ['core', 'llm'];
const offloadFiles = ['auth.sqlite', 'ledger.sqlite', 'private-manifest.json'];
const shaPattern = /^[a-f0-9]{64}$/;
const diagnostics = new WeakMap();
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const exists = (path) => fs.lstatSync(path, { throwIfNoEntry: false }) !== undefined;
const safeCode = (code) => typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,79}$/.test(code);
function refuse(code) {
  if (!safeCode(code)) {
    code = 'ADAPTER_REFUSED';
  }

  const error = new Error(code);
  diagnostics.set(error, Object.freeze({ code }));
  throw error;
}

function need(ok, code) {
  if (!ok) {
    refuse(code);
  }
}

export function deploymentHistoryDiagnostic(error) {
  return diagnostics.get(error) ?? null;
}

function protectedDirectory(path) {
  const s = fs.lstatSync(path);
  need(
    s.isDirectory() && !s.isSymbolicLink() && s.uid === process.getuid() && (s.mode & 0o7777) === 0o700,
    'STATE_DIRECTORY_UNSAFE',
  );

  return () => {
    const next = fs.lstatSync(path);
    need(
      next.isDirectory() &&
        !next.isSymbolicLink() &&
        next.dev === s.dev &&
        next.ino === s.ino &&
        next.uid === s.uid &&
        next.mode === s.mode,
      'DIRECTORY_CHANGED',
    );
  };
}

function captureFile(path, { privateMode = true, limit = 16384 } = {}) {
  const stamp = (s) => [s.dev, s.ino, s.mode, s.uid, s.nlink, s.size, s.mtimeMs, s.ctimeMs];
  const before = fs.lstatSync(path);
  need(
    before.isFile() &&
      !before.isSymbolicLink() &&
      before.nlink === 1 &&
      before.uid === process.getuid() &&
      before.size <= limit &&
      (!privateMode || (before.mode & 0o7777) === 0o600),
    'FILE_UNSAFE',
  );
  const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  let bytes;
  try {
    need(equal(stamp(before), stamp(fs.fstatSync(fd))), 'FILE_CHANGED');
    bytes = fs.readFileSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  const verify = () => {
    const s = fs.lstatSync(path);
    need(equal(stamp(s), stamp(before)), 'FILE_CHANGED');
    const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      need(
        equal(stamp(fs.fstatSync(fd)), stamp(before)) && fs.readFileSync(fd).equals(bytes),
        'FILE_CHANGED',
      );
    } finally {
      fs.closeSync(fd);
    }
  };
  verify();

  return { bytes, verify };
}

export function evidenceIndex(directory, checkDeadline = () => {}) {
  const entries = [];
  let total = 0;
  const walk = (dir, prefix = '', depth = 0) => {
    checkDeadline();
    need(depth <= 5, 'EVIDENCE_DEPTH');
    protectedDirectory(dir);
    for (const name of fs.readdirSync(dir).sort()) {
      checkDeadline();
      need(/^[a-zA-Z0-9_.-]{1,100}$/.test(name), 'EVIDENCE_NAME');

      if (!prefix && ['complete.json', 'operation.lock'].includes(name)) {
        continue;
      }

      const path = join(dir, name),
        relative = prefix + name,
        s = fs.lstatSync(path);
      need(!s.isSymbolicLink() && s.uid === process.getuid(), 'EVIDENCE_OWNER');

      if (s.isDirectory()) {
        entries.push({ path: relative, directory: true });
        walk(path, relative + '/', depth + 1);
        continue;
      }

      need(
        s.isFile() && s.nlink === 1 && (s.mode & 0o7777) === 0o600 && s.size <= 256 * 1024 ** 2,
        'EVIDENCE_FILE',
      );
      total += s.size;
      need(total <= 4 * 1024 ** 3 && entries.length < 256, 'EVIDENCE_CAPACITY');
      const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW),
        h = createHash('sha256'),
        b = Buffer.alloc(65536);
      try {
        for (;;) {
          checkDeadline();
          const n = fs.readSync(fd, b, 0, b.length, null);
          checkDeadline();

          if (!n) {
            break;
          }

          h.update(b.subarray(0, n));
        }
      } finally {
        fs.closeSync(fd);
      }
      const after = fs.lstatSync(path);
      need(
        equal(
          [s.dev, s.ino, s.size, s.mtimeMs, s.ctimeMs],
          [after.dev, after.ino, after.size, after.mtimeMs, after.ctimeMs],
        ),
        'EVIDENCE_CHANGED',
      );
      entries.push({ path: relative, bytes: s.size, sha256: h.digest('hex') });
    }
  };
  walk(directory);
  checkDeadline();

  return entries;
}
const isSnapshotEntry = ({ path }) => path === 'snapshots' || path.startsWith('snapshots/');

function ordinarySnapshotLayout() {
  const layout = [['snapshots', true]];
  for (const phase of offloadPhases) {
    const dir = `snapshots/${phase}`;
    layout.push([dir, true]);
    for (const group of offloadGroups) {
      layout.push([`${dir}/${group}`, true]);
      for (const file of offloadFiles) {
        layout.push([`${dir}/${group}/${file}`, false]);
      }
    }
  }

  return layout;
}

function offloadCandidate(record, published, names) {
  if (
    record.outcome !== 'published' ||
    published?.version !== 2 ||
    published.nonce !== record.nonce ||
    published.project !== record.project ||
    published.mode !== 'app' ||
    published.healthy !== true ||
    published.migration !== false ||
    published.historyMigration !== 'none' ||
    published.authMigration !== undefined ||
    typeof published.completedAt !== 'string' ||
    !Number.isFinite(Date.parse(published.completedAt)) ||
    // recovery.json is part of every ordinary deployment; other recovery records aren't.
    names.some(
      (name) =>
        name !== 'recovery.json' &&
        /^(?:recovery|compensat|forward|adoption|current-b1|restore-)|migration/i.test(name),
    )
  ) {
    return null;
  }

  const entries = record.evidence.filter(isSnapshotEntry);

  if (
    !equal(
      entries.map((row) => [row.path, row.directory === true]),
      ordinarySnapshotLayout(),
    )
  ) {
    return null;
  }

  if (
    entries.some(
      (row) =>
        row.directory !== true &&
        (!shaPattern.test(row.sha256) || !Number.isSafeInteger(row.bytes) || row.bytes <= 0),
    )
  ) {
    return null;
  }

  return {
    completedAt: published.completedAt,
    entries,
    bytes: entries.reduce((sum, row) => sum + (row.bytes ?? 0), 0),
  };
}

export function offloadReceipt(completion, archiveSha256) {
  need(
    completion.offload && typeof archiveSha256 === 'string' && shaPattern.test(archiveSha256),
    'SNAPSHOT_OFFLOAD_INVALID',
  );

  return {
    version: 1,
    kind: 'verified-snapshot-offload',
    nonce: completion.nonce,
    completionSha256: completion.sha256,
    archiveSha256,
  };
}

function validOffloadReceipt(value, completion) {
  return (
    completion.offload &&
    typeof value?.archiveSha256 === 'string' &&
    shaPattern.test(value.archiveSha256) &&
    equal(value, offloadReceipt(completion, value.archiveSha256))
  );
}

export function snapshotPlan(completions) {
  const ordinary = completions
    .filter((entry) => entry.offload)
    .sort(
      (a, b) =>
        Date.parse(b.offload.completedAt) - Date.parse(a.offload.completedAt) ||
        a.nonce.localeCompare(b.nonce),
    );

  return {
    keep: ordinary.slice(0, KEEP_HOT_SNAPSHOTS),
    candidates: ordinary.slice(KEEP_HOT_SNAPSHOTS).filter((entry) => !entry.snapshotsOffloaded),
  };
}

function inspectOffloadDirectory(path) {
  if (!exists(path)) {
    return [];
  }

  protectedDirectory(path);
  const names = fs.readdirSync(path).sort();
  need(
    names.every((name) => /^[a-f0-9]{32}\.json$/.test(name)),
    'SNAPSHOT_OFFLOAD_DIRECTORY',
  );

  return names;
}

export function captureBuildHistory(root, own = null, legacy = [], checkDeadline = () => {}) {
  checkDeadline();
  const parent = join(root, STATE, RECORDS),
    present = exists(parent),
    allNames = present ? fs.readdirSync(parent).sort() : [];
  checkDeadline();
  assertAdapterHistoryCapacity(allNames.length);
  need(
    allNames.every((n) => /^[a-f0-9]{32}$/.test(n)),
    'ADAPTER_HISTORY_CAPACITY_OR_NAMES',
  );
  const names = allNames.filter((n) => n !== own);
  const guards = [],
    completions = [];

  if (present) {
    guards.push(protectedDirectory(parent));
  }

  const offloadDir = join(root, STATE, SNAPSHOT_OFFLOADS),
    offloadNames = inspectOffloadDirectory(offloadDir);
  const offloadSet = new Set(offloadNames);
  need(
    offloadNames.every((name) => names.includes(name.slice(0, -5))),
    'SNAPSHOT_OFFLOAD_ORPHAN',
  );

  if (exists(offloadDir)) {
    guards.push(protectedDirectory(offloadDir));
  }

  guards.push(() =>
    need(equal(inspectOffloadDirectory(offloadDir), offloadNames), 'SNAPSHOT_OFFLOAD_CHANGED'),
  );
  for (const nonce of names) {
    checkDeadline();
    const dir = join(parent, nonce);
    guards.push(protectedDirectory(dir));
    const proof = captureFile(join(dir, 'complete.json'), { limit: 262144 }),
      r = JSON.parse(proof.bytes);
    guards.push(proof.verify);
    need(
      [2, 3, 4, BOOTSTRAP_COMPLETION_VERSION].includes(r.version) &&
        r.nonce === nonce &&
        r.project === PROJECT &&
        ['published', 'old-restored', 'pre-mutation-aborted'].includes(r.outcome) &&
        Array.isArray(r.references) &&
        Array.isArray(r.evidence),
      'ADAPTER_HISTORY_INCOMPLETE',
    );
    const rootEntries = fs.readdirSync(dir).sort();
    const publishedFile =
      r.outcome === 'published' && r.evidence.some((e) => e.path === 'published.json')
        ? captureFile(join(dir, 'published.json'), { limit: 262144 })
        : null;

    if (publishedFile) {
      guards.push(publishedFile.verify);
    }

    const completion = {
      nonce,
      sha256: digest(proof.bytes),
      record: r,
      dir,
      offload: offloadCandidate(r, publishedFile && JSON.parse(publishedFile.bytes), rootEntries),
      snapshotsOffloaded: false,
      offloadArchiveSha256: null,
    };

    if (offloadSet.has(nonce + '.json')) {
      const marker = captureFile(join(offloadDir, nonce + '.json'));
      const receipt = JSON.parse(marker.bytes);
      need(validOffloadReceipt(receipt, completion), 'SNAPSHOT_OFFLOAD_MISMATCH');
      guards.push(marker.verify);
      completion.offloadArchiveSha256 = receipt.archiveSha256;
      completion.snapshotsOffloaded = !rootEntries.includes('snapshots');
    }

    const expectedEvidence = completion.snapshotsOffloaded
      ? r.evidence.filter((e) => !isSnapshotEntry(e))
      : r.evidence;
    need(equal(evidenceIndex(dir, checkDeadline), expectedEvidence), 'ADAPTER_HISTORY_EVIDENCE_CHANGED');
    const owner = captureFile(join(dir, 'operation.lock/deploy-adapter-owner.json'));
    need(
      equal(JSON.parse(owner.bytes), { version: 2, nonce, kind: 'preserving-deployment' }),
      'ADAPTER_HISTORY_OWNER_MISMATCH',
    );
    guards.push(owner.verify);
    need(
      equal(fs.readdirSync(join(dir, 'operation.lock')), ['deploy-adapter-owner.json']),
      'ADAPTER_HISTORY_LOCK_ARCHIVE_INVALID',
    );
    completionReferences(r, nonce);

    if (r.version >= 3 && r.referenceCustody !== null) {
      const custody = captureFile(join(dir, 'reference-custody.json'), { limit: 262144 });
      guards.push(custody.verify);
      need(equal(JSON.parse(custody.bytes), r.referenceCustody), 'ADAPTER_HISTORY_CUSTODY_CHANGED');
    }

    completions.push(completion);
    // Seal the still-local entries for the duration of this operation.
    guards.push(() => need(equal(fs.readdirSync(dir).sort(), rootEntries), 'ADAPTER_HISTORY_CHANGED'));
    const stamps = expectedEvidence.map((e) => {
      checkDeadline();
      const path = join(dir, e.path),
        s = fs.lstatSync(path);

      return { path, stamp: [s.dev, s.ino, s.mode, s.nlink, s.size, s.mtimeMs, s.ctimeMs] };
    });
    guards.push(() => {
      for (const { path, stamp } of stamps) {
        checkDeadline();
        const s = fs.lstatSync(path);
        need(
          equal(stamp, [s.dev, s.ino, s.mode, s.nlink, s.size, s.mtimeMs, s.ctimeMs]),
          'ADAPTER_HISTORY_CHANGED',
        );
      }
    });
  }
  need(
    snapshotPlan(completions).keep.every((entry) => !entry.snapshotsOffloaded),
    'SNAPSHOT_HOT_COPY_MISSING',
  );
  const allReferences = retainedReferenceHistory({ legacy, completions });
  const retirements = captureImageRetirements(root, allReferences);
  guards.push(retirements.verify);
  const references = retirements.references;
  need(references.length <= DEPLOYMENT_RETAINED_REFERENCE_LIMIT, 'IMAGE_REFERENCE_CAPACITY');
  const verify = () => {
    checkDeadline();
    guards.forEach((g) => {
      checkDeadline();
      g();
      checkDeadline();
    });
    const currentNames = exists(parent) ? fs.readdirSync(parent).sort() : [];
    checkDeadline();
    assertAdapterHistoryCapacity(currentNames.length);
    need(equal(currentNames, allNames), 'ADAPTER_HISTORY_CHANGED');
  };
  verify();

  return {
    references,
    allReferences,
    retiredTags: retirements.retiredTags,
    verify,
    completions,
    count: names.length,
  };
}
export function legacyReferenceOrigins(catalog, retentions) {
  return retentions.receipts.flatMap((receipt) => {
    const entry = catalog.entries.find((e) => e.name === receipt.audit);
    need(entry, 'RETENTION_ORIGIN_MISSING');
    const proof = captureFile(join(entry.path, 'image-retention.json'), { limit: 262144 });
    retentions.verify();
    const sha256 = digest(proof.bytes);
    proof.verify();

    return Object.entries(receipt.images).map(([name, row]) => ({
      name,
      tag: row.tag,
      image: row.image.Id,
      config: row.image.Config,
      origin: { kind: 'llm-retention', audit: receipt.audit, sha256 },
    }));
  });
}

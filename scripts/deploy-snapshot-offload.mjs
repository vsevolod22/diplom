#!/usr/bin/env node
import * as fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { acquireLock, STATE } from './public-image-stand.mjs';
import { capturePublicLlmRetentions } from './public-llm-stand.mjs';
import { captureDeploymentCatalog } from './public-llm-deployment-catalog.mjs';
import {
  captureBuildHistory,
  legacyReferenceOrigins,
  SNAPSHOT_OFFLOADS,
  offloadReceipt,
  snapshotPlan,
} from './deploy-history-leaf.mjs';
import { syncDirectory, writeExclusive } from './setup-local-cve.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const usage = 'node scripts/deploy-snapshot-offload.mjs [--apply --archive /absolute/path/to/verified.zip]';
const maxArchiveBytes = 64 * 1024 ** 3;
const exists = (path) => fs.lstatSync(path, { throwIfNoEntry: false }) !== undefined;

function need(value, code) {
  if (!value) {
    throw new Error(code);
  }
}

function openHistory(root) {
  const catalog = captureDeploymentCatalog(root);
  const retentions = capturePublicLlmRetentions(root);
  const result = captureBuildHistory(root, null, legacyReferenceOrigins(catalog, retentions));

  return {
    ...result,
    verify() {
      catalog.verify();
      retentions.verify();
      result.verify();
    },
  };
}

// Only digest/size checks on exact sealed snapshot members; ZIP contents are never extracted.
const verifyProgram = `
import hashlib, json, os, stat, sys, zipfile
proofs = json.load(sys.stdin)
fd = os.open(sys.argv[1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
with os.fdopen(fd, 'rb') as f:
    def stamp(value):
        return (value.st_dev, value.st_ino, value.st_size, value.st_mtime_ns, value.st_ctime_ns)
    before = os.fstat(f.fileno())
    if not stat.S_ISREG(before.st_mode) or before.st_uid != os.getuid() or before.st_nlink != 1 or before.st_size > int(sys.argv[2]):
        sys.exit(2)
    archive_hash = hashlib.file_digest(f, 'sha256').hexdigest()
    f.seek(0)
    verified = []
    with zipfile.ZipFile(f) as archive:
        if len(archive.infolist()) > 50000:
            sys.exit(2)
        index = {}
        prefixes = {proof['prefix'] for proof in proofs}
        for entry in archive.infolist():
            prefix = '/'.join(entry.filename.rstrip('/').split('/')[:4]) + '/'
            if prefix not in prefixes:
                continue
            if entry.orig_filename != entry.filename or entry.filename in index:
                sys.exit(2)
            index[entry.filename] = entry
        for proof in proofs:
            prefix = proof['prefix']
            expected = {prefix + path.removeprefix('snapshots/'): row for path, row in proof['files'].items()}
            directories = {prefix[:-1] + path.removeprefix('snapshots') + '/' for path in proof['directories']}
            included = {name: entry for name, entry in index.items() if name == prefix[:-1] or name.startswith(prefix)}
            if not included:
                continue
            for name, entry in list(included.items()):
                if entry.is_dir():
                    kind = stat.S_IFMT(entry.external_attr >> 16)
                    if name not in directories or kind not in (0, stat.S_IFDIR) or entry.file_size != 0:
                        sys.exit(2)
                    del included[name]
            if set(included) != set(expected):
                sys.exit(2)
            for name, entry in included.items():
                row = expected[name]
                kind = stat.S_IFMT(entry.external_attr >> 16)
                if kind not in (0, stat.S_IFREG) or entry.file_size != row['bytes'] or entry.flag_bits & 1:
                    sys.exit(2)
                with archive.open(entry) as member:
                    if hashlib.file_digest(member, 'sha256').hexdigest() != row['sha256']:
                        sys.exit(2)
            verified.append(proof['nonce'])
    if stamp(before) != stamp(os.fstat(f.fileno())) or stamp(before) != stamp(os.lstat(sys.argv[1])):
        sys.exit(2)
    print(json.dumps({'archiveSha256': archive_hash, 'verified': verified}))
`;

function archiveStamp(path) {
  const s = fs.lstatSync(path, { bigint: true });
  need(
    s.isFile() && s.uid === BigInt(process.getuid()) && s.nlink === 1n && s.size <= BigInt(maxArchiveBytes),
    'SNAPSHOT_ARCHIVE_INVALID',
  );

  return [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join(':');
}

export function verifySnapshotZip(path, entries) {
  need(
    typeof path === 'string' && resolve(path) === path && fs.realpathSync(path) === path,
    'SNAPSHOT_ARCHIVE_PATH',
  );
  const stamp = archiveStamp(path);
  const proofs = entries.map((completion) => ({
    nonce: completion.nonce,
    prefix: `${STATE}/deploy-adapter-v1/${completion.nonce}/snapshots/`,
    files: Object.fromEntries(
      completion.offload.entries.filter((row) => !row.directory).map((row) => [row.path, row]),
    ),
    directories: completion.offload.entries.filter((row) => row.directory).map((row) => row.path),
  }));
  const run = spawnSync('python3', ['-I', '-c', verifyProgram, path, String(maxArchiveBytes)], {
    input: JSON.stringify(proofs),
    encoding: 'utf8',
    timeout: 300_000,
    maxBuffer: 8192,
  });
  need(run.status === 0 && run.signal === null && !run.error, 'SNAPSHOT_ARCHIVE_VERIFICATION_FAILED');
  const result = JSON.parse(run.stdout);
  const recheck = () => need(archiveStamp(path) === stamp, 'SNAPSHOT_ARCHIVE_CHANGED');
  recheck();

  return { ...result, recheck };
}

function existingRecoveryReferences(root, candidates) {
  // Exact recovery programs may name an otherwise completed deployment. Do not relocate such payloads.
  const scripts = join(root, 'scripts');

  if (!fs.existsSync(scripts)) {
    return new Set();
  }

  const known = new Set(candidates.map(({ nonce }) => nonce));
  const protectedIds = new Set();
  for (const file of fs.readdirSync(scripts)) {
    if (!/\.(?:mjs|py)$/.test(file) || /test|fixture/.test(file)) {
      continue;
    }

    const path = join(scripts, file);
    const s = fs.lstatSync(path);
    need(s.isFile() && s.size <= 2 * 1024 ** 2, 'SNAPSHOT_RECOVERY_SOURCE_UNSAFE');
    for (const nonce of fs.readFileSync(path, 'utf8').match(/[a-f0-9]{32}/g) ?? []) {
      if (known.has(nonce)) {
        protectedIds.add(nonce);
      }
    }
  }

  return protectedIds;
}

function describe(entries) {
  return entries.map(({ nonce, offload }) => ({
    nonce,
    completedAt: offload.completedAt,
    bytes: offload.bytes,
  }));
}

export function runSnapshotOffload({ root = ROOT, archive } = {}) {
  need(resolve(root) === root && fs.realpathSync(root) === root, 'SNAPSHOT_ROOT_UNSAFE');
  const state = join(root, STATE);
  const lock = archive === undefined ? null : acquireLock(root);
  try {
    const history = openHistory(root);
    const { keep, candidates } = snapshotPlan(history.completions);
    const protectedIds = existingRecoveryReferences(root, candidates);
    const eligible = candidates.filter(({ nonce }) => !protectedIds.has(nonce));
    const staged = join(state, 'snapshot-offload-staging-v1');
    const stagingPresent = exists(staged);
    const plan = {
      mode: lock ? 'apply' : 'plan',
      keep: describe(keep),
      candidates: describe(eligible),
      protectedByRecovery: [...protectedIds],
      stagingPresent,
      offloaded: [],
    };

    if (!lock) {
      return plan;
    }

    need(!stagingPresent, 'SNAPSHOT_OFFLOAD_STAGING_PRESENT');

    if (!eligible.length) {
      return plan;
    }

    const offloads = join(state, SNAPSHOT_OFFLOADS);
    const proof = verifySnapshotZip(archive, eligible);
    const selected = eligible.filter(({ nonce }) => proof.verified.includes(nonce));

    if (!selected.length) {
      return plan;
    }

    // Check the entire batch before moving the first tree. Receipt first, one atomic tree rename second.
    // A crash before rename leaves the fully verified hot bytes; after rename they are in staging or in the verified archive.
    lock.verify();
    history.verify();
    proof.recheck();
    for (const entry of selected) {
      need(
        !entry.offloadArchiveSha256 || entry.offloadArchiveSha256 === proof.archiveSha256,
        'SNAPSHOT_OFFLOAD_ARCHIVE_MISMATCH',
      );
    }

    if (!exists(offloads)) {
      fs.mkdirSync(offloads, { mode: 0o700 });
      syncDirectory(state);
    }

    fs.mkdirSync(staged, { mode: 0o700 });
    syncDirectory(state);
    for (const entry of selected) {
      lock.verify();
      proof.recheck();

      if (!entry.offloadArchiveSha256) {
        writeExclusive(
          join(offloads, entry.nonce + '.json'),
          JSON.stringify(offloadReceipt(entry, proof.archiveSha256)),
          0o600,
        );
        syncDirectory(offloads);
      }

      const destination = join(staged, entry.nonce);
      fs.renameSync(join(entry.dir, 'snapshots'), destination);
      syncDirectory(entry.dir);
      syncDirectory(staged);
      lock.verify();
      proof.recheck();
      fs.rmSync(destination, { recursive: true });
      syncDirectory(staged);
      plan.offloaded.push(...describe([entry]));
    }
    fs.rmdirSync(staged);
    syncDirectory(state);
    openHistory(root).verify();

    return plan;
  } finally {
    lock?.release();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  try {
    if (args.length === 1 && args[0] === '--help') {
      console.log(usage);
    } else {
      need(
        args.length === 0 ||
          (args.length === 3 && args[0] === '--apply' && args[1] === '--archive' && args[2].startsWith('/')),
        'SNAPSHOT_OFFLOAD_USAGE',
      );
      console.log(JSON.stringify(runSnapshotOffload({ archive: args[2] }), null, 2));
    }
  } catch (error) {
    const code = /^SNAPSHOT_[A-Z_]+$/.test(error?.message) ? error.message : 'SNAPSHOT_OFFLOAD_REFUSED';
    console.error(
      `${code}. No deployment performed; inspect the plan and any staging directory before retrying.`,
    );
    process.exitCode = 1;
  }
}

// Generic four-store evidence transfer. No live constructors or recovery authority.
import * as fs from 'node:fs';
import * as crypto from 'node:crypto';
import { dirname, join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { recoverySqlite, validateExportManifest } from './public-image-stand.mjs';
import {
  sealedSnapshotDatabase,
  reservationLlmFingerprint,
  reservationHistorySchema,
  verifyHistoryReservationMigration,
  PUBLIC_LLM_EXPORT_PROGRAM,
} from './public-llm-stand.mjs';
import { readCurrentBackupExport, transferCurrentBackupSnapshot } from './public-current-backup-transfer.mjs';
import { writeExclusive, syncDirectory } from './setup-local-cve.mjs';
import { PUBLIC_DRAIN_COUNTS_SQL } from './refresh-public-cve.mjs';

const need = (ok) => {
  if (!ok) {
    throw Error('ADAPTER_SNAPSHOT_INVALID');
  }
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// The current candidate's real constructors run twice on disposable copies only.
// The input environment is the validated public policy, never process.env or JWT.
export function qualifyAdapterStoreCopies({
  root,
  DB,
  directory,
  environment,
  baseline,
  verify,
  migrateHistory = false,
}) {
  const bootstrap = baseline.historyVersion === null;
  need(
    typeof migrateHistory === 'boolean' &&
      (migrateHistory ? baseline.historyVersion === 4 : [null, 4, 5].includes(baseline.historyVersion)),
  );

  if (bootstrap) {
    need(baseline.llm === null);
  }

  verify();
  const temp = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'deploy-adapter-stores-')));
  fs.chmodSync(temp, 0o700);
  const copies = [['ledger', 'core/ledger.sqlite', 'ledger.sqlite', baseline.core.ledger.logicalSha256]];

  if (!bootstrap) {
    copies.push(
      ['history', 'llm/auth.sqlite', 'llm-history.sqlite', baseline.llm.history],
      ['quota', 'llm/ledger.sqlite', 'llm-usage.sqlite', baseline.llm.quota],
    );
  }

  try {
    for (const [, source, name] of copies) {
      fs.copyFileSync(join(directory, source), join(temp, name), fs.constants.COPYFILE_EXCL);
      fs.chmodSync(join(temp, name), 0o600);
    }
    let historyProof = null;

    if (migrateHistory) {
      const expectedPath = join(temp, 'expected.sqlite');
      fs.copyFileSync(join(directory, 'llm/auth.sqlite'), expectedPath, fs.constants.COPYFILE_EXCL);
      fs.chmodSync(expectedPath, 0o600);
      const db = new DB(expectedPath, { fileMustExist: true, timeout: 2000 });
      try {
        need(reservationHistorySchema(db) === 4);
        db.pragma('synchronous=FULL');
        db.transaction(() => {
          need(reservationHistorySchema(db) === 4);
          db.pragma('user_version=5');
        }).immediate();
      } finally {
        db.close();
      }
      historyProof = verifyHistoryReservationMigration({
        DB,
        beforePath: join(directory, 'llm/auth.sqlite'),
        afterPath: expectedPath,
      });
      need(historyProof.before === baseline.llm.history);
      copies.find(([kind]) => kind === 'history')[3] = historyProof.after;
    }

    if (bootstrap) {
      const SnapshotDB = sealedSnapshotDatabase(DB);
      const db = new SnapshotDB(join(directory, 'core/ledger.sqlite'), {
        readonly: true,
        fileMustExist: true,
      });
      try {
        need(Object.values(db.prepare(PUBLIC_DRAIN_COUNTS_SQL).get()).every((count) => count === 0));
      } finally {
        db.close();
      }
    }

    const code = `import fs from 'node:fs';import {ScanLedger} from './src/ledger/ledger.ts';import {HistoryStore} from './src/llm/history-store.ts';import {QuotaLedger} from './src/llm/quota-ledger.ts';import {quotaPolicyFromEnvironment} from './src/llm/quota-policy.ts';try{const {directory,environment,migrateHistory,bootstrap}=JSON.parse(fs.readFileSync(0,'utf8'));if(migrateHistory)HistoryStore.migrateSummaryReservations({path:directory+'/llm-history.sqlite'});const policy=quotaPolicyFromEnvironment(environment);if(!policy)throw Error();const l=new ScanLedger(directory+'/ledger.sqlite');l.close();if(!bootstrap){const h=new HistoryStore(directory+'/llm-history.sqlite',false);h.close();const q=new QuotaLedger(directory+'/llm-usage.sqlite',policy,Date.now,false);q.close();}}catch{process.exitCode=70;}`;
    for (let pass = 0; pass < 2; pass++) {
      verify();
      const r = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
        cwd: join(root, 'server/api'),
        env: { PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin' },
        input: JSON.stringify({ directory: temp, environment, migrateHistory, bootstrap }),
        encoding: 'utf8',
        timeout: 30000,
        maxBuffer: 65536,
      });
      need(r.status === 0 && r.signal === null && !r.error && r.stdout === '');
      for (const [kind, , name, expected] of copies) {
        need(reservationLlmFingerprint(DB, fs, crypto, join(temp, name), kind) === expected);
      }
      verify();
    }

    if (migrateHistory) {
      need(
        same(
          historyProof,
          verifyHistoryReservationMigration({
            DB,
            beforePath: join(directory, 'llm/auth.sqlite'),
            afterPath: join(temp, 'llm-history.sqlite'),
          }),
        ),
      );
    }

    return bootstrap
      ? { constructorPasses: 2, ledgerUnchanged: true, idle: true }
      : {
          constructorPasses: 2,
          ledgerUnchanged: true,
          historyUnchanged: !migrateHistory,
          quotaUnchanged: true,
          historyProof,
        };
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
    verify();
  }
}
const snapshotStat = (path) => fs.lstatSync(path, { bigint: true });
const present = (path) => fs.lstatSync(path, { throwIfNoEntry: false }) !== undefined;
const sameInode = (a, b) => a.dev === b.dev && a.ino === b.ino;
const sameStamp = (a, b) =>
  sameInode(a, b) && ['mode', 'uid', 'nlink', 'size', 'mtimeNs', 'ctimeNs'].every((k) => a[k] === b[k]);
const noSidecars = (path) => ['-wal', '-shm', '-journal'].every((suffix) => !present(path + suffix));

function sealSnapshot(path, { bytes, sha256 }, durable = false) {
  const stat = snapshotStat(path);
  need(
    stat.isFile() &&
      stat.nlink === 1n &&
      stat.uid === BigInt(process.getuid()) &&
      (stat.mode & 0o7777n) === 0o600n &&
      stat.size === BigInt(bytes) &&
      bytes > 0 &&
      bytes <= 256 * 1024 ** 2,
  );
  const identity = () => need(sameStamp(stat, snapshotStat(path)) && noSidecars(path));
  const verify = (sync = false) => {
    identity();
    const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      need(sameStamp(stat, fs.fstatSync(fd, { bigint: true })));
      const h = crypto.createHash('sha256'),
        b = Buffer.alloc(65536);
      let n,
        total = 0;
      while ((n = fs.readSync(fd, b, 0, b.length, null))) {
        total += n;
        need(total <= bytes);
        h.update(b.subarray(0, n));
      }
      need(total === bytes && h.digest('hex') === sha256);

      if (sync) {
        fs.fsyncSync(fd);
      }

      need(sameStamp(stat, fs.fstatSync(fd, { bigint: true })));
      identity();
    } finally {
      fs.closeSync(fd);
    }
  };
  verify(durable);

  return { path, stat, bytes, sha256, identity, verify };
}

function privateSnapshotDirectory(path) {
  const stat = snapshotStat(path);
  need(stat.isDirectory() && stat.uid === BigInt(process.getuid()) && (stat.mode & 0o7777n) === 0o700n);

  return stat;
}

function isApfs(path) {
  // Darwin's numeric statfs type is a runtime VFS ID, not an APFS magic number.
  const result = spawnSync('/bin/df', ['--libxo', 'json', '-P', '-Y', resolve(path)], {
    env: { PATH: '/usr/bin:/bin', LC_ALL: 'C' },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 2000,
    maxBuffer: 16384,
  });

  if (result.error || result.status !== 0 || result.signal !== null || result.stderr !== '') {
    return false;
  }

  try {
    const filesystems = JSON.parse(result.stdout)['storage-system-information']?.filesystem;

    return Array.isArray(filesystems) && filesystems.length === 1 && filesystems[0]?.type === 'apfs';
  } catch {
    return false;
  }
}

function copySnapshotWithDarwinCp(source, destination) {
  // Darwin cp -c can fall back to a full local copy. Its exit status is not a byte or CoW proof.
  const result = spawnSync('/bin/cp', ['-c', '-p', '-n', '-P', resolve(source), resolve(destination)], {
    env: { PATH: '/usr/bin:/bin', LC_ALL: 'C' },
    stdio: 'ignore',
    shell: false,
    timeout: 10000,
    killSignal: 'SIGKILL',
  });

  return !result.error && result.status === 0 && result.signal === null;
}

async function reuseSnapshot(source, dir, role, receipt, guard, check) {
  if (process.platform !== 'darwin') {
    return null;
  }

  const parent = privateSnapshotDirectory(dir);

  if (parent.dev !== source.stat.dev || !isApfs(dir)) {
    return null;
  }

  const path = join(dir, role + '.sqlite');
  const checkDestination = () =>
    need(
      sameInode(parent, privateSnapshotDirectory(dir)) &&
        !present(path) &&
        !present(join(dir, '.' + role + '.sqlite.exporting')) &&
        noSidecars(path),
    );
  await check();
  guard();
  source.verify();
  checkDestination();

  // A failed copy can leave an output. Stage it in a private directory so
  // fallback never cleans up a pre-existing file or publishes partial bytes.
  const staging = fs.mkdtempSync(join(dir, '.snapshot-clone-')),
    partial = join(staging, role + '.sqlite');
  const stage = privateSnapshotDirectory(staging);
  const checkStaging = () =>
    need(sameInode(stage, privateSnapshotDirectory(staging)) && stage.dev === parent.dev);
  const discardPartial = () => {
    checkStaging();

    if (present(partial)) {
      const stat = snapshotStat(partial);
      need(stat.isFile() && stat.uid === stage.uid && stat.nlink === 1n && stat.dev === stage.dev);
      fs.unlinkSync(partial);
    }

    need(fs.readdirSync(staging).length === 0);
  };
  checkStaging();
  need(!present(partial));
  let unsupported;
  try {
    fs.copyFileSync(source.path, partial, fs.constants.COPYFILE_FICLONE_FORCE | fs.constants.COPYFILE_EXCL);
  } catch (error) {
    if (!['ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV'].includes(error.code)) {
      throw error;
    }

    unsupported = error.code;
  }
  let copied = !unsupported;

  if (unsupported === 'ENOSYS') {
    await check();
    guard();
    source.verify();
    checkDestination();
    discardPartial();
    copied = copySnapshotWithDarwinCp(source.path, partial);
  }

  checkStaging();
  const staged = copied ? sealSnapshot(partial, receipt, true) : null;
  await check();
  guard();
  source.verify();
  checkDestination();
  checkStaging();

  if (!staged) {
    discardPartial();
    fs.rmdirSync(staging);
    syncDirectory(dir);
    checkDestination();

    return null;
  }

  need(
    staged.stat.dev === parent.dev &&
      !sameInode(source.stat, staged.stat) &&
      fs.readdirSync(staging).length === 1,
  );
  staged.identity();
  checkDestination();
  fs.renameSync(partial, path);
  const sealed = sealSnapshot(path, receipt);
  need(sameInode(staged.stat, sealed.stat));
  fs.rmdirSync(staging);
  syncDirectory(dir);
  need(sameInode(parent, privateSnapshotDirectory(dir)));
  sealed.identity();

  return sealed;
}

// In first publication, the fenced snapshot must prove both LLM stores absent.
// The next snapshots still require the complete four-store export at schema 5.
// Recovery callers retain the full transfer protocol unless explicitly opted in.
export function createAdapterSnapshots({
  DB,
  directory,
  helper,
  guard,
  record,
  historyVersion = 4,
  migrateHistory = false,
  cloneUnchangedSnapshots = false,
}) {
  need(
    [null, 4, 5].includes(historyVersion) &&
      typeof migrateHistory === 'boolean' &&
      (!migrateHistory || historyVersion === 4) &&
      typeof cloneUnchangedSnapshots === 'boolean',
  );
  const phases = ['fenced', ...(migrateHistory ? ['post-migration'] : []), 'before-api', 'after-api'];
  const seals = [],
    completed = new Map();
  let next = 0;
  const verify = () => {
    guard();
    seals.forEach((sealed) => sealed.verify());
  };
  const verifyEvidence = (entries) => {
    guard();
    for (const sealed of seals) {
      sealed.identity();
      const path = relative(dirname(directory), sealed.path);
      need(
        entries.some(
          (entry) => entry.path === path && entry.bytes === sealed.bytes && entry.sha256 === sealed.sha256,
        ),
      );
    }
  };

  return Object.freeze({
    verify,
    verifyEvidence,
    async capture(phase) {
      need(phase === phases[next]);
      verify();
      const llmPresent = historyVersion !== null || phase !== 'fenced';
      const dir = join(directory, phase),
        captured = [];
      fs.mkdirSync(dir, { mode: 0o700 });
      syncDirectory(directory);
      await helper(phase, async (id, dispatch, check, receipt) => {
        need(receipt.ready === true && receipt.llmPresent === llmPresent);
        for (const group of llmPresent ? ['core', 'llm'] : ['core']) {
          const destination = join(dir, group);
          fs.mkdirSync(destination, { mode: 0o700 });
          syncDirectory(dir);
          const read = (request) =>
            readCurrentBackupExport({
              request,
              check,
              phase,
              group,
              dispatch: (r) =>
                dispatch([
                  'container',
                  'exec',
                  id,
                  'node',
                  '-e',
                  PUBLIC_LLM_EXPORT_PROGRAM,
                  JSON.stringify({ group, request: r }),
                ]),
            });
          const manifest = await read({ action: 'manifest' });
          validateExportManifest(manifest);
          writeExclusive(join(destination, 'private-manifest.json'), JSON.stringify(manifest), 0o600);
          syncDirectory(destination);
          for (const role of ['auth', 'ledger']) {
            const expected = manifest.receipt[role],
              key = `${group}/${role}/${expected.bytes}/${expected.sha256}`;
            const source = cloneUnchangedSnapshots ? completed.get(key) : null;
            let sealed = source
              ? await reuseSnapshot(source, destination, role, expected, guard, check)
              : null;

            if (!sealed) {
              await transferCurrentBackupSnapshot({
                dir: destination,
                role,
                manifest,
                readChunk: read,
                verify: check,
                phase,
                group,
              });
              sealed = sealSnapshot(join(destination, role + '.sqlite'), expected);
            }

            seals.push(sealed);
            captured.push([key, sealed]);
          }
          need(same(manifest, await read({ action: 'manifest' })));
        }
      });
      verify();
      const SnapshotDB = sealedSnapshotDatabase(DB),
        paths = { auth: join(dir, 'core/auth.sqlite'), ledger: join(dir, 'core/ledger.sqlite') };
      await recoverySqlite(SnapshotDB, fs, crypto, paths, null);
      // The exported fingerprint reader wraps DB itself; keep snapshot wrapping single-layer.
      const core = Object.fromEntries(
        Object.entries(paths).map(([name, path]) => [
          name,
          { logicalSha256: reservationLlmFingerprint(DB, fs, crypto, path, name) },
        ]),
      );
      let llm = null;
      let observedVersion = null;

      if (llmPresent) {
        const history = join(dir, 'llm/auth.sqlite'),
          quota = join(dir, 'llm/ledger.sqlite');
        llm = {
          history: reservationLlmFingerprint(DB, fs, crypto, history, 'history'),
          quota: reservationLlmFingerprint(DB, fs, crypto, quota, 'quota'),
        };
        const db = new SnapshotDB(history, { readonly: true, fileMustExist: true });
        try {
          observedVersion = reservationHistorySchema(db);
        } finally {
          db.close();
        }
        const expectedVersion = migrateHistory && phase !== 'fenced' ? 5 : (historyVersion ?? 5);
        need(observedVersion === expectedVersion);
      }

      verify();
      const result = Object.freeze({ core, llm, historyVersion: observedVersion });
      record('snapshot-' + phase + '.json', result);

      // Only fully checked and recorded phases of this capture instance may supply bytes.
      if (cloneUnchangedSnapshots) {
        for (const [key, sealed] of captured) {
          if (!completed.has(key)) {
            completed.set(key, sealed);
          }
        }
      }

      next++;

      return result;
    },
  });
}

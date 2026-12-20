import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as crypto from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import {
  backupExportOperation,
  BACKUP_EXPORT_PROGRAM,
  transferBackupSnapshot,
  runIsolatedDocker,
  isolatedDockerDiagnostic,
} from './public-image-stand.mjs';
import {
  readCurrentBackupExport,
  transferCurrentBackupSnapshot,
  currentBackupDiagnostic,
  currentBackupStep,
  carryCurrentBackupDiagnostic,
} from './public-current-backup-transfer.mjs';
const DB = createRequire(new URL('../server/api/package.json', import.meta.url))('better-sqlite3');
const M = 1024 ** 2,
  CANARY = 'PRIVATE_CANARY_/secret/token/provider';
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
function temporary(t) {
  const p = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'current-transfer-')));
  t.after(() => fs.rmSync(p, { recursive: true, force: true }));

  return p;
}

function fixture(t) {
  const root = temporary(t),
    backup = join(root, 'backup'),
    dir = join(root, 'destination');
  for (const p of [backup, dir]) {
    fs.mkdirSync(p, { mode: 0o700 });
  }
  const paths = { backup, auth: join(root, 'auth.sqlite'), ledger: join(root, 'ledger.sqlite') },
    receipt = {};
  for (const role of ['auth', 'ledger']) {
    const db = new DB(paths[role]);
    db.exec('CREATE TABLE payload(id INTEGER PRIMARY KEY, bytes BLOB NOT NULL)');
    // A real SQLite file around 20 MiB with a non-1MiB tail, not an opaque byte fixture.
    db.prepare('INSERT INTO payload(bytes) VALUES(?)').run(
      Buffer.alloc(role === 'auth' ? 20 * M + 123 : 8193, 73),
    );
    db.close();
    fs.chmodSync(paths[role], 0o600);
    const bytes = fs.readFileSync(paths[role]);
    fs.writeFileSync(join(backup, role + '.sqlite'), bytes, { mode: 0o600 });
    receipt[role] = { bytes: bytes.length, sha256: hash(bytes), logicalSha256: hash(bytes), integrity: 'ok' };
  }
  fs.writeFileSync(join(backup, 'ready.json'), JSON.stringify(receipt), { mode: 0o600 });
  const original = backupExportOperation(fs, crypto, { action: 'manifest' }, paths),
    manifest = structuredClone(original);
  // Only the fixture's host/container UID translation differs from the frozen wire protocol.
  for (const role of ['auth', 'ledger']) {
    manifest.files[role].uid = '65532';
    for (const part of manifest.sources[role]) {
      part.stamp.uid = '65532';
    }
  }
  const requests = [];
  const dispatch = (request) => {
    requests.push(request.offset);

    return JSON.stringify(
      backupExportOperation(fs, crypto, { ...request, stamp: original.files[request.role] }, paths),
    );
  };
  const options = { dir, role: 'auth', manifest, phase: 'fenced', group: 'core', verify: async () => {} };

  return {
    root,
    dir,
    paths,
    manifest,
    requests,
    dispatch,
    options,
    partial: join(dir, '.auth.sqlite.exporting'),
    final: join(dir, 'auth.sqlite'),
  };
}

async function failure(work) {
  let error;
  try {
    await work();
  } catch (e) {
    error = e;
  }
  assert(error, 'expected refusal');
  assert(!String(error).includes(CANARY));

  return { error, d: currentBackupDiagnostic(error) };
}

const read =
  (x, dispatch = x.dispatch, check = async () => {}) =>
  (request) =>
    readCurrentBackupExport({ request, phase: 'fenced', group: 'core', check, dispatch });
test('CURRENT TRANSFER real 20MiB SQLite frozen exporter JSON reader transfers full SHA and integrity including short tail', async (t) => {
  const x = fixture(t),
    bytes = fs.readFileSync(x.paths.auth);
  assert(bytes.length > 20 * M);
  assert.notEqual(bytes.length % M, 0);
  await transferCurrentBackupSnapshot({ ...x.options, readChunk: read(x) });
  assert.equal(hash(fs.readFileSync(x.final)), hash(bytes));
  assert.equal(fs.statSync(x.final).size, bytes.length);
  assert(!fs.existsSync(x.partial));
  assert.deepEqual(
    x.requests,
    Array.from({ length: Math.ceil(bytes.length / M) }, (_, i) => i * M),
  );
  const db = new DB(x.final, { readonly: true });
  try {
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
    assert.equal(db.prepare('SELECT length(bytes) n FROM payload').get().n, 20 * M + 123);
  } finally {
    db.close();
  }
  assert(BACKUP_EXPORT_PROGRAM.includes(backupExportOperation.toString()));
  assert.notEqual(transferCurrentBackupSnapshot, transferBackupSnapshot);
});
for (const fault of [
  'guard',
  'read-guard',
  'dispatch-guard',
  'dispatch',
  'post-dispatch-guard',
  'json',
  'protocol',
  'encoding',
]) {
  test(`CURRENT TRANSFER offset3145728 ${fault} stops with exact 3MiB partial and no next request`, async (t) => {
    const x = fixture(t);
    let guards = 0;
    const dispatch = (request) => {
      if (request.offset === 3 * M && fault === 'dispatch-guard') {
        return currentBackupStep(fault, () => {
          throw Error(CANARY);
        });
      }

      const text = x.dispatch(request);

      if (request.offset !== 3 * M) {
        return text;
      }

      if (fault === 'post-dispatch-guard') {
        return currentBackupStep(
          fault,
          () => {
            throw Error(CANARY);
          },
          text,
        );
      }

      if (fault === 'dispatch') {
        throw Error(CANARY);
      }

      if (fault === 'json') {
        return CANARY;
      }

      const v = JSON.parse(text);

      if (fault === 'protocol') {
        v.offset++;
      }

      // 1MiB ends with ==: change only unused padding bits, preserving decoded length.
      if (fault === 'encoding') {
        v.data = v.data.slice(0, -3) + 'R==';
      }

      return JSON.stringify(v);
    };
    const { d } = await failure(() =>
      transferCurrentBackupSnapshot({
        ...x.options,
        verify: async () => {
          if (++guards === 4 && fault === 'guard') {
            throw Error(CANARY);
          }
        },
        readChunk: read(x, dispatch, async () => {
          if (guards === 4 && fault === 'read-guard') {
            throw Error(CANARY);
          }
        }),
      }),
    );
    assert.equal(d.stage, fault === 'encoding' ? 'decode' : fault);
    assert.equal(d.requestedOffset, 3 * M);
    assert.equal(d.validatedBytes, 3 * M);
    assert.equal(d.writtenBytes, 3 * M);
    assert.equal(fs.statSync(x.partial).size, 3 * M);
    assert(!fs.existsSync(x.final));
    assert.deepEqual(
      x.requests,
      ['guard', 'read-guard', 'dispatch-guard'].includes(fault) ? [0, M, 2 * M] : [0, M, 2 * M, 3 * M],
    );
    assert.deepEqual(fs.readFileSync(x.partial), fs.readFileSync(x.paths.auth).subarray(0, 3 * M));
    assert(!JSON.stringify(d).includes(CANARY));
  });
}
test('CURRENT TRANSFER short write records validated4MiB vs written3MiB plus exact prefix', async (t) => {
  const x = fixture(t);
  let total = 0;
  const io = {
    ...fs,
    writeSync(fd, b, offset, length, position) {
      if (total >= 3 * M + 137) {
        return 0;
      }

      const n = fs.writeSync(fd, b, offset, Math.min(length, 3 * M + 137 - total), position);
      total += n;

      return n;
    },
  };
  const { d } = await failure(() => transferCurrentBackupSnapshot({ ...x.options, io, readChunk: read(x) }));
  assert.equal(d.stage, 'write');
  assert.equal(d.cause, 'HOST_WRITE');
  assert.equal(d.validatedBytes, 4 * M);
  assert.equal(d.writtenBytes, 3 * M + 137);
  assert.deepEqual(fs.readFileSync(x.partial), fs.readFileSync(x.paths.auth).subarray(0, 3 * M + 137));
  assert(!fs.existsSync(x.final));
  assert.equal(x.requests.at(-1), 3 * M);
});
for (const fault of [
  'hash',
  'fsync',
  'link',
  'unlink',
  'directory-fsync',
  'close',
  'fsync-and-close',
  'directory-fsync-and-close',
]) {
  test(`CURRENT TRANSFER ${fault} publication flags and original failure survive`, async (t) => {
    const x = fixture(t);
    let fileFd, directoryFd;
    const boom = () => {
      throw Object.assign(Error(CANARY), { code: 'EIO' });
    };
    const io = {
      ...fs,
      openSync(path, ...args) {
        const fd = fs.openSync(path, ...args);

        if (path === x.dir) {
          directoryFd = fd;
        } else {
          fileFd = fd;
        }

        return fd;
      },
      fsyncSync(fd) {
        if (
          (fd === fileFd && fault.startsWith('fsync')) ||
          (fd === directoryFd && fault.startsWith('directory-fsync'))
        ) {
          boom();
        }

        return fs.fsyncSync(fd);
      },
      linkSync(...args) {
        if (fault === 'link') {
          boom();
        }

        return fs.linkSync(...args);
      },
      unlinkSync(...args) {
        if (fault === 'unlink') {
          boom();
        }

        return fs.unlinkSync(...args);
      },
      closeSync(fd) {
        fs.closeSync(fd);

        if (
          (fd === fileFd && (fault === 'close' || fault === 'fsync-and-close')) ||
          (fd === directoryFd && fault === 'directory-fsync-and-close')
        ) {
          boom();
        }
      },
    };
    const manifest = structuredClone(x.manifest);

    if (fault === 'hash') {
      manifest.receipt.auth.sha256 = '0'.repeat(64);
    }

    const { d } = await failure(() =>
      transferCurrentBackupSnapshot({ ...x.options, manifest, io, readChunk: read(x) }),
    );
    const expected = {
      hash: 'hash',
      fsync: 'fsync',
      link: 'publish',
      unlink: 'unlink-partial',
      'directory-fsync': 'directory-fsync',
      close: 'close',
      'fsync-and-close': 'fsync',
      'directory-fsync-and-close': 'directory-fsync',
    }[fault];
    assert.equal(d.stage, expected);
    assert.equal(d.cause, fault === 'hash' ? 'HASH' : 'FILESYSTEM_IO');
    assert.equal(d.validatedBytes, x.manifest.receipt.auth.bytes);
    assert.equal(d.writtenBytes, d.validatedBytes);
    assert.equal(d.fileFsyncCompleted, !['hash', 'fsync', 'fsync-and-close'].includes(fault));
    assert.equal(
      d.published,
      ['unlink', 'directory-fsync', 'close', 'directory-fsync-and-close'].includes(fault),
    );
    assert.equal(d.partialRemoved, ['directory-fsync', 'close', 'directory-fsync-and-close'].includes(fault));
    assert.equal(d.directoryFsyncCompleted, fault === 'close');
    assert.equal(d.closeFailed, fault.includes('close'));
    assert.equal(fs.existsSync(x.final), d.published);
    assert.equal(fs.existsSync(x.partial), !d.partialRemoved);
  });
}
for (const [code, killed, cause] of [
  ['ERR_CHILD_PROCESS_STDIO_MAXBUFFER', true, 'OUTPUT_LIMIT'],
  [null, true, 'TIMEOUT'],
  ['ENOENT', false, 'SPAWN'],
  [72, false, 'EXIT_NONZERO'],
]) {
  test(`CURRENT TRANSFER isolated Docker ${cause} owned bounded diagnostic redacts canaries and spoofing`, async () => {
    const { error, d } = await failure(() =>
      readCurrentBackupExport({
        request: { role: 'auth', offset: 3 * M, bytes: M },
        phase: 'fenced',
        group: 'llm',
        check: async () => {},
        dispatch: () =>
          runIsolatedDocker(
            ['exec', CANARY],
            { root: '/synthetic', env: {}, timeout: 1 },
            (_cmd, _args, _opts, cb) =>
              cb(
                Object.assign(Error(CANARY), {
                  code,
                  killed,
                  signal: 'SIGKILL',
                  stdout: CANARY,
                  cause: CANARY,
                  stage: CANARY,
                }),
                CANARY,
                CANARY,
              ),
          ),
      }),
    );
    assert.equal(d.cause, cause);
    assert.equal(d.stdoutBytes, Buffer.byteLength(CANARY));
    assert.equal(d.stderrBytes, Buffer.byteLength(CANARY));
    assert.equal(d.requestedOffset, 3 * M);
    assert(!JSON.stringify(d).includes(CANARY));
    assert.equal(isolatedDockerDiagnostic({ cause: 'OUTPUT_LIMIT' }), null);
    const replacement = carryCurrentBackupDiagnostic(error, Error('redacted'));
    assert.deepEqual(currentBackupDiagnostic(replacement), d);
    assert.equal(currentBackupDiagnostic({ diagnostic: d }), null);
  });
}

test('CURRENT TRANSFER historical frozen exporter and transfer retain exact source identities', () => {
  // Verified against the pre-patch HEAD, not regenerated to accept current changes.
  assert.equal(
    hash(backupExportOperation.toString()),
    '1d4658881e7ffbeb06cd5b6dd541514b273b7996f9b2271750abfa5251a500b7',
  );
  assert.equal(
    hash(transferBackupSnapshot.toString()),
    'c58c4d7ff5a6b0da90c58ed08b7c1c8e6764356eb570165d5520d49f2634e35a',
  );
  assert.equal(
    hash(BACKUP_EXPORT_PROGRAM),
    '6f850aa39cc33e378169aafe07b2391744add62ab65d0472537e3547ec4ed16d',
  );
});
test('CURRENT TRANSFER foreign diagnostic properties/getters cannot forge owned failure cause', async () => {
  let getters = 0;
  const foreign = Object.assign(Error(CANARY), {
    cause: 'OUTPUT_LIMIT',
    diagnostic: { cause: 'TIMEOUT' },
    preservation: { group: 'llm' },
  });
  Object.defineProperty(foreign, 'code', {
    get() {
      getters++;
      throw Error(CANARY);
    },
  });
  const { d } = await failure(() =>
    readCurrentBackupExport({
      request: { role: 'auth', offset: 3 * M, bytes: M },
      phase: 'before-api',
      group: 'core',
      check: async () => {},
      dispatch: () => {
        throw foreign;
      },
    }),
  );
  assert.equal(d.cause, 'UNKNOWN');
  assert.equal(d.stage, 'dispatch');
  assert.equal(getters, 0);
  assert(!JSON.stringify(d).includes(CANARY));
  assert.equal(currentBackupDiagnostic(carryCurrentBackupDiagnostic(foreign, Error('safe'))), null);
});

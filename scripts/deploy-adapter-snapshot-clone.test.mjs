import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import * as crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative } from 'node:path';
import test from 'node:test';
import { createAdapterSnapshots } from './deploy-adapter-stores.mjs';
import { reservationLlmFingerprint, PUBLIC_LLM_EXPORT_PROGRAM } from './public-llm-stand.mjs';

const DB = createRequire(new URL('../server/api/package.json', import.meta.url))('better-sqlite3');
const copyFile = fs.copyFileSync;
const flags = fs.constants.COPYFILE_FICLONE_FORCE | fs.constants.COPYFILE_EXCL;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const roles = ['core/auth', 'core/ledger', 'llm/auth', 'llm/ledger'];
const phases = ['fenced', 'before-api', 'after-api'];
const kinds = ['auth', 'ledger', 'history', 'quota'];
const ddl = [
  `CREATE TABLE users(id TEXT); INSERT INTO users VALUES('synthetic'); CREATE TABLE sessions(id TEXT);
   CREATE TABLE trusted_sessions(id TEXT); CREATE TABLE browser_access(id TEXT); CREATE TABLE auth_attempts(id TEXT);`,
  'PRAGMA user_version=15; CREATE TABLE scans(state TEXT); CREATE TABLE outbox(delivered_at TEXT);',
  `PRAGMA application_id=1145655602; PRAGMA user_version=4; CREATE TABLE history_head(content TEXT);
   CREATE TABLE llm_summary(
  scope TEXT PRIMARY KEY CHECK(length(scope)=64),
  content TEXT NOT NULL CHECK(length(CAST(content AS BLOB))<=69632),
  content_hash TEXT NOT NULL CHECK(length(content_hash)=64)) STRICT;`,
  'PRAGMA application_id=1145655601; PRAGMA user_version=1; CREATE TABLE quota_attempt(id TEXT);',
];
function edit(path, sql) {
  const db = new DB(path);
  try {
    db.exec(sql);
  } finally {
    db.close();
  }
  fs.chmodSync(path, 0o600);
}

const fileError = (code) => Object.assign(new Error(code), { code });
const cpSuccess = { status: 0, signal: null };
function verifyCpCall(args, options) {
  assert.equal(args.length, 6);
  assert.deepEqual(args.slice(0, -2), ['-c', '-p', '-n', '-P']);
  assert.deepEqual(options, {
    env: { PATH: '/usr/bin:/bin', LC_ALL: 'C' },
    stdio: 'ignore',
    shell: false,
    timeout: 10000,
    killSignal: 'SIGKILL',
  });
  const [src, dst] = args.slice(-2);
  assert(isAbsolute(src) && isAbsolute(dst));
  assert.match(basename(dirname(dst)), /^\.snapshot-clone-/);
  assert.equal(fs.lstatSync(dirname(dst)).mode & 0o7777, 0o700);
  assert.deepEqual(fs.readdirSync(dirname(dst)), []);
  assert.equal(basename(src), basename(dst));

  return [src, dst];
}

function mockHost(
  t,
  {
    platform = 'darwin',
    type = 'apfs',
    copy = (src, dst) => copyFile(src, dst, fs.constants.COPYFILE_EXCL),
    cp = () => assert.fail('native cp must only run after ENOSYS from Node'),
  } = {},
) {
  const actualPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { ...actualPlatform, value: platform });
  const probes = [],
    copies = [],
    nativeCopies = [];
  const spawn = t.mock.method(childProcess, 'spawnSync', (exe, args, options) => {
    if (exe === '/bin/cp') {
      const [src, dst] = verifyCpCall(args, options);
      assert.deepEqual(copies.at(-1), { src, dst });
      nativeCopies.push({ src, dst });

      return cp(src, dst);
    }

    assert.equal(exe, '/bin/df');
    assert.deepEqual(args.slice(0, -1), ['--libxo', 'json', '-P', '-Y']);
    assert(options.timeout > 0 && options.maxBuffer > 0);
    probes.push(args.at(-1));

    return {
      status: 0,
      signal: null,
      stderr: '',
      stdout: JSON.stringify({ 'storage-system-information': { filesystem: [{ type }] } }),
    };
  });
  const clone = t.mock.method(fs, 'copyFileSync', (src, dst, mask) => {
    assert.equal(mask, flags);
    assert.match(basename(dirname(dst)), /^\.snapshot-clone-/);
    assert.equal(basename(src), basename(dst));
    copies.push({ src, dst });
    copy(src, dst);
  });
  syncBuiltinESMExports();
  t.after(() => {
    spawn.mock.restore();
    clone.mock.restore();
    syncBuiltinESMExports();
    Object.defineProperty(process, 'platform', actualPlatform);
  });

  return { copies, nativeCopies, probes };
}

function fixture(t, { enabled, migration = false, changeAuth = false, onCheck, onGuard, onManifest } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'deploy-snapshot-clone-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const directory = join(root, 'snapshots');
  fs.mkdirSync(directory, { mode: 0o700 });
  const clean = kinds.map((kind, i) => {
    const path = join(root, kind + '.sqlite');
    edit(path, ddl[i]);

    return path;
  });
  const changed = join(root, 'changed-auth.sqlite'),
    migrated = join(root, 'migrated-history.sqlite');

  if (changeAuth) {
    copyFile(clean[0], changed);
    edit(changed, 'PRAGMA journal_mode=WAL'); // Same logical rows and schema; physically different.
    assert.equal(fs.statSync(changed).size, fs.statSync(clean[0]).size);
    assert.notEqual(sha(fs.readFileSync(changed)), sha(fs.readFileSync(clean[0])));
  }

  if (migration) {
    copyFile(clean[2], migrated);
    edit(migrated, 'PRAGMA user_version=5');
  }

  const capturePhases = migration ? ['fenced', 'post-migration', 'before-api', 'after-api'] : phases;
  const paths = (phase) => [
    changeAuth && phase === 'before-api' ? changed : clean[0],
    clean[1],
    migration && phase !== 'fenced' ? migrated : clean[2],
    clean[3],
  ];
  const expected = (phase) => {
    const [auth, ledger, history, quota] = paths(phase).map((path, i) =>
      reservationLlmFingerprint(DB, fs, crypto, path, kinds[i]),
    );

    return {
      core: { auth: { logicalSha256: auth }, ledger: { logicalSha256: ledger } },
      llm: { history, quota },
      historyVersion: migration && phase !== 'fenced' ? 5 : 4,
    };
  };
  const helpers = [],
    chunks = [],
    manifests = [],
    events = [],
    records = [];
  const guard = () => {
    events.push('guard');
    onGuard?.(helpers.at(-1));
  };
  const snapshots = createAdapterSnapshots({
    directory,
    DB: function Database(path, options) {
      events.push('logical:' + helpers.at(-1));

      return new DB(path, options);
    },
    guard,
    migrateHistory: migration,
    ...(enabled === undefined ? {} : { cloneUnchangedSnapshots: enabled }),
    record(name, result) {
      events.push(name);
      records.push({ name, result });
    },
    async helper(phase, work) {
      events.push('helper:' + phase);
      helpers.push(phase);
      const id = 'synthetic-helper-' + phase,
        buffers = paths(phase).map((p) => fs.readFileSync(p));
      await work(
        id,
        async (args) => {
          assert.deepEqual(args.slice(0, -1), [
            'container',
            'exec',
            id,
            'node',
            '-e',
            PUBLIC_LLM_EXPORT_PROGRAM,
          ]);
          assert.equal(events.at(-1), 'check:' + phase);
          const { group, request } = JSON.parse(args.at(-1));
          assert(['core', 'llm'].includes(group));
          const rows = Object.fromEntries(
            ['auth', 'ledger'].map((role) => [role, buffers[roles.indexOf(group + '/' + role)]]),
          );
          const stamp = (role) => ({
            dev: '1',
            ino: String(10 * helpers.length + (role === 'auth' ? 1 : 2)),
            uid: '65532',
            mode: String(0o100600),
            nlink: '1',
            size: String(rows[role].length),
            mtimeNs: '7',
            ctimeNs: '8',
          });

          if (request.action === 'manifest') {
            const read = manifests.filter((m) => m.phase === phase && m.group === group).length + 1;
            manifests.push({ phase, group, read });
            events.push(`manifest:${phase}:${group}:${read}`);
            const manifest = { version: 1, receipt: {}, files: {}, sources: {} };
            for (const role of ['auth', 'ledger']) {
              manifest.receipt[role] = {
                bytes: rows[role].length,
                sha256: sha(rows[role]),
                integrity: 'ok',
                logicalSha256: 'a'.repeat(64),
              };
              manifest.files[role] = stamp(role);
              manifest.sources[role] = [{ part: 'main', stamp: stamp(role), sha256: sha(rows[role]) }];
            }
            onManifest?.(phase, group, read, manifest);

            return JSON.stringify(manifest);
          }

          const { role, offset, bytes, stamp: requestedStamp } = request;
          assert.equal(request.action, 'chunk');
          assert.deepEqual(requestedStamp, stamp(role));
          chunks.push([phase, group + '/' + role]);
          events.push(`chunk:${phase}:${group}:${role}`);

          return JSON.stringify({
            version: 1,
            role,
            offset,
            data: rows[role].subarray(offset, offset + bytes).toString('base64'),
          });
        },
        async () => {
          events.push('check:' + phase);
          onCheck?.(phase);
        },
        { ready: true, llmPresent: true },
      );
      events.push('settled:' + phase);
    },
  });
  const path = (phase, role) => join(directory, phase, role + '.sqlite');
  async function capture(phase) {
    const result = await snapshots.capture(phase);
    assert.deepEqual(result, expected(phase));
    const requests = manifests.filter((m) => m.phase === phase).map(({ group, read }) => `${group}:${read}`);
    assert.deepEqual(requests, ['core:1', 'core:2', 'llm:1', 'llm:2']);
    const settled = events.indexOf('settled:' + phase),
      recordAt = events.indexOf('snapshot-' + phase + '.json');
    const checks = events
      .map((event, index) => (event === 'logical:' + phase ? index : -1))
      .filter((i) => i !== -1);
    assert.equal(checks.length, 7);
    assert(checks.every((i) => i > settled && i < recordAt));
    for (const [i, role] of roles.entries()) {
      const output = path(phase, role),
        stat = fs.lstatSync(output);
      assert.equal(stat.nlink, 1);
      assert.equal(stat.mode & 0o7777, 0o600);
      assert.deepEqual(fs.readFileSync(output), fs.readFileSync(paths(phase)[i]));
      assert(!fs.readdirSync(dirname(output)).some((name) => name.startsWith('.')));
    }

    return result;
  }

  return { directory, capture, capturePhases, snapshots, chunks, records, helpers, events, path };
}

const transferred = (f, phase) => f.chunks.filter(([p]) => p === phase).map(([, role]) => role);

test('opt-in clones matches, not a physical mismatch with the same logical fingerprint', async (t) => {
  const host = mockHost(t),
    f = fixture(t, { enabled: true, changeAuth: true });
  const results = [];
  for (const phase of phases) {
    results.push(await f.capture(phase));
  }
  assert.deepEqual(results, [results[0], results[0], results[0]]);
  assert.deepEqual(f.helpers, phases);
  assert.deepEqual(
    phases.map((phase) => transferred(f, phase)),
    [roles, ['core/auth'], []],
  );
  assert.equal(host.copies.length, 7);
  assert.deepEqual(
    host.copies.map(({ src }) => relative(join(f.directory, 'fenced'), src)),
    [...roles.slice(1), ...roles].map((role) => role + '.sqlite'),
  );
  for (const role of roles) {
    const stats = phases.map((phase) => fs.lstatSync(f.path(phase, role)));
    assert.equal(new Set(stats.map((s) => s.ino)).size, phases.length);
  }
  const otherDeployment = fixture(t, { enabled: true });
  await otherDeployment.capture('fenced');
  assert.deepEqual(transferred(otherDeployment, 'fenced'), roles);
  assert.equal(host.copies.length, 7);
});

test('history migration exports the changed history and independently qualifies all four phases', async (t) => {
  const host = mockHost(t),
    f = fixture(t, { enabled: true, migration: true });
  for (const phase of f.capturePhases) {
    await f.capture(phase);
  }
  assert.deepEqual(
    f.capturePhases.map((phase) => transferred(f, phase)),
    [roles, ['llm/auth'], [], []],
  );
  assert.deepEqual(
    f.records.map(({ result }) => result.historyVersion),
    [4, 5, 5, 5],
  );
  const historySources = host.copies
    .filter(({ src }) => src.endsWith('/llm/auth.sqlite'))
    .map(({ src }) => src);
  assert.deepEqual(historySources, Array(2).fill(f.path('post-migration', 'llm/auth')));
});

for (const [name, enabled, platform, type, probes] of [
  ['disabled by default', undefined, 'darwin', 'apfs', 0],
  ['non-APFS', true, 'darwin', 'smbfs', 4],
  ['non-Darwin', true, 'linux', 'apfs', 0],
]) {
  test(`${name}: use only the full chunk path`, async (t) => {
    const host = mockHost(t, { platform, type }),
      f = fixture(t, { enabled });
    await f.capture('fenced');
    await f.capture('before-api');
    assert.deepEqual(transferred(f, 'before-api'), roles);
    assert.equal(host.copies.length, 0);
    assert.equal(host.probes.length, probes);
  });
}

test('unsupported forced clone discards its own partial before the unchanged chunk fallback', async (t) => {
  const host = mockHost(t, {
    copy(src, dst) {
      if (basename(src) === 'auth.sqlite') {
        fs.writeFileSync(dst, 'partial', { mode: 0o600 });
      }

      throw fileError(basename(src) === 'auth.sqlite' ? 'ENOTSUP' : 'EXDEV');
    },
  });
  const f = fixture(t, { enabled: true });
  await f.capture('fenced');
  await f.capture('before-api');
  assert.equal(host.copies.length, 4);
  assert.deepEqual(transferred(f, 'before-api'), roles);
  assert(host.copies.every(({ dst }) => !fs.existsSync(dirname(dst))));
});

test('ENOSYS cleans the Node partial, then a verified native copy avoids Docker chunks', async (t) => {
  const host = mockHost(t, {
    copy(src, dst) {
      if (basename(src) === 'auth.sqlite') {
        fs.writeFileSync(dst, 'Node partial', { mode: 0o600 });
      }

      throw fileError('ENOSYS');
    },
    cp(src, dst) {
      copyFile(src, dst, fs.constants.COPYFILE_EXCL); // Model a plain copy, not a CoW guarantee.

      return cpSuccess;
    },
  });
  const f = fixture(t, { enabled: true });
  await f.capture('fenced');
  await f.capture('before-api');
  assert.equal(host.nativeCopies.length, 4);
  assert.deepEqual(transferred(f, 'before-api'), []);
});

test('native cp failure or timeout cleans its partial and preserves Docker fallback', async (t) => {
  const host = mockHost(t, {
    copy() {
      throw fileError('ENOSYS');
    },
    cp(src, dst) {
      if (basename(src) === 'auth.sqlite') {
        fs.writeFileSync(dst, 'cp partial', { mode: 0o600 });

        return { status: 1, signal: null };
      }

      return { status: null, signal: 'SIGKILL', error: fileError('ETIMEDOUT') };
    },
  });
  const f = fixture(t, { enabled: true });
  await f.capture('fenced');
  await f.capture('before-api');
  assert.equal(host.nativeCopies.length, 4);
  assert.deepEqual(transferred(f, 'before-api'), roles);
  assert(host.nativeCopies.every(({ dst }) => !fs.existsSync(dirname(dst))));
});

for (const [name, cp] of [
  [
    'claims success with corrupt bytes',
    (src, dst) => {
      const bytes = fs.readFileSync(src);
      bytes[bytes.length - 1] ^= 1;
      fs.writeFileSync(dst, bytes, { mode: 0o600 });

      return cpSuccess;
    },
  ],
  [
    'fails with an unsafe partial',
    (_src, dst) => {
      fs.symlinkSync('dangling', dst);

      return { status: 1, signal: null };
    },
  ],
]) {
  test(`native cp ${name}: fail closed`, async (t) => {
    const host = mockHost(t, {
      copy() {
        throw fileError('ENOSYS');
      },
      cp,
    });
    const f = fixture(t, { enabled: true });
    await f.capture('fenced');
    await assert.rejects(f.snapshots.capture('before-api'), { message: 'ADAPTER_SNAPSHOT_INVALID' });
    assert.equal(host.nativeCopies.length, 1);
    assert.deepEqual(transferred(f, 'before-api'), []);
    assert.equal(fs.existsSync(f.path('before-api', 'core/auth')), false);
    assert.equal(f.records.length, 1);
  });
}

for (const [name, copy, error] of [
  [
    'corrupt success',
    (src, dst) => {
      const b = fs.readFileSync(src);
      b[b.length - 1] ^= 1;
      fs.writeFileSync(dst, b, { mode: 0o600 });
    },
    'ADAPTER_SNAPSHOT_INVALID',
  ],
  ['hardlink', (src, dst) => fs.linkSync(src, dst), 'ADAPTER_SNAPSHOT_INVALID'],
  [
    'unexpected I/O failure',
    (_src, dst) => {
      fs.writeFileSync(dst, 'partial', { mode: 0o600 });
      throw fileError('EIO');
    },
    'EIO',
  ],
  [
    'collision',
    () => {
      throw fileError('EEXIST');
    },
    'EEXIST',
  ],
  [
    'unsupported with an unsafe partial',
    (_src, dst) => {
      fs.symlinkSync('dangling', dst);
      throw fileError('ENOTSUP');
    },
    'ADAPTER_SNAPSHOT_INVALID',
  ],
]) {
  test(`${name}: fail closed, no fallback or committed phase`, async (t) => {
    const host = mockHost(t, { copy }),
      f = fixture(t, { enabled: true });
    await f.capture('fenced');
    await assert.rejects(f.snapshots.capture('before-api'), { message: error });
    assert.deepEqual(transferred(f, 'before-api'), []);
    assert.equal(host.copies.length, 1);
    assert.equal(fs.existsSync(f.path('before-api', 'core/auth')), false);
    assert.equal(f.records.length, 1);
  });
}

for (const boundary of ['helper', 'guard', 'source', 'manifest']) {
  test(`${boundary} drift prevents a cloned phase from completing`, async (t) => {
    const host = mockHost(t),
      f = fixture(t, {
        enabled: true,
        onCheck(phase) {
          if (phase !== 'before-api' || host.copies.length !== 1) {
            return;
          }

          if (boundary === 'helper') {
            throw Error('HELPER_FENCE');
          }

          if (boundary === 'source') {
            fs.chmodSync(f.path('fenced', 'core/auth'), 0o644);
          }
        },
        onGuard(phase) {
          if (boundary === 'guard' && phase === 'before-api' && host.copies.length === 1) {
            throw Error('HOST_GUARD');
          }
        },
        onManifest(phase, group, read, manifest) {
          if (boundary === 'manifest' && phase === 'before-api' && group === 'core' && read === 2) {
            manifest.files.auth.ino = '999';
          }
        },
      });
    await f.capture('fenced');
    await assert.rejects(f.snapshots.capture('before-api'), {
      message: {
        helper: 'HELPER_FENCE',
        guard: 'HOST_GUARD',
        source: 'ADAPTER_SNAPSHOT_INVALID',
        manifest: 'ADAPTER_SNAPSHOT_INVALID',
      }[boundary],
    });
    assert.deepEqual(transferred(f, 'before-api'), []);
    assert.equal(f.records.length, 1);
    assert(!f.events.includes('logical:before-api'));
  });
}

test('an unvalidated current manifest cannot supply a clone candidate', async (t) => {
  const host = mockHost(t),
    f = fixture(t, {
      enabled: true,
      onManifest(phase, group, read, manifest) {
        if (phase === 'before-api' && group === 'core' && read === 1) {
          manifest.files.auth.size = '1';
        }
      },
    });
  await f.capture('fenced');
  await assert.rejects(f.snapshots.capture('before-api'));
  assert.deepEqual(transferred(f, 'before-api'), []);
  assert.equal(host.copies.length, 0);
  assert.equal(f.records.length, 1);
  await assert.rejects(f.snapshots.capture('after-api'), { message: 'ADAPTER_SNAPSHOT_INVALID' });
  assert.deepEqual(f.helpers, phases.slice(0, 2));
});

test(
  'native APFS reuses verified bytes via Node or cp, with Docker fallback on refusal',
  { skip: process.platform !== 'darwin' },
  async (t) => {
    const f = fixture(t, { enabled: true });
    const df = childProcess.spawnSync('/bin/df', ['--libxo', 'json', '-P', '-Y', f.directory], {
      encoding: 'utf8',
      timeout: 2000,
    });

    if (
      df.status !== 0 ||
      JSON.parse(df.stdout)['storage-system-information']?.filesystem[0]?.type !== 'apfs'
    ) {
      t.skip('temporary filesystem is not APFS');

      return;
    }

    const outcomes = [],
      nativeCp = new Map(),
      spawnSync = childProcess.spawnSync;
    const spawn = t.mock.method(childProcess, 'spawnSync', (exe, args, options) => {
      const result = spawnSync(exe, args, options);

      if (exe === '/bin/cp') {
        const [src] = args.slice(-2);
        const role = relative(join(f.directory, 'fenced'), src).slice(0, -'.sqlite'.length);
        nativeCp.set(role, !result.error && result.status === 0 && result.signal === null);
      }

      return result;
    });
    const clone = t.mock.method(fs, 'copyFileSync', (src, dst, mask) => {
      assert.equal(mask, flags);
      try {
        copyFile(src, dst, mask);
        outcomes.push('cloned');
      } catch (error) {
        outcomes.push(error.code);
        throw error;
      }
    });
    syncBuiltinESMExports();
    t.after(() => {
      spawn.mock.restore();
      clone.mock.restore();
      syncBuiltinESMExports();
    });
    await f.capture('fenced');
    await f.capture('before-api');
    assert.equal(outcomes.length, 4);
    assert.deepEqual(
      [...nativeCp.keys()],
      roles.filter((_, i) => outcomes[i] === 'ENOSYS'),
    );
    assert.deepEqual(
      transferred(f, 'before-api'),
      roles.filter((role, i) => outcomes[i] !== 'cloned' && !nativeCp.get(role)),
    );
    for (const role of roles) {
      assert.notEqual(fs.lstatSync(f.path('fenced', role)).ino, fs.lstatSync(f.path('before-api', role)).ino);
    }
    t.diagnostic(
      `Node outcomes: ${outcomes.join(', ')}; native cp successes: ${[...nativeCp.values()].filter(Boolean).length}/${nativeCp.size}`,
    );
  },
);

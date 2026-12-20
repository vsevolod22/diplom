// Independent current-filesystem admission regressions. The frozen58/43 files stay untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import fsDefault from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import {
  ROOT,
  MIB,
  expiredExportContinuationFixture,
  read,
  treeHashes,
} from './deploy-compensate-af1327-keeper-fixture.mjs';
import { exactRestoreFile, exactRestoreDirectory } from './deploy-exact-restore-b97d0c7-cli.mjs';
import { STATE } from './public-image-stand.mjs';
import {
  observeAf1327CurrentFilesystem,
  qualifyAf1327CurrentFilesystemAuthority,
  parseAf1327DfMount,
  readAf1327DarwinVolumeUUID,
  AF1327_PHYSICAL_PROOF_PROGRAM,
} from './deploy-compensate-af1327-export-continuation.mjs';
import {
  parseExportContinuationAf1327,
  exportContinuationAf1327Main,
} from './deploy-compensate-af1327-export-continuation-cli.mjs';
import { EXACT_FORWARD_AF1327 as INCIDENT } from './deploy-forward-af1327.mjs';
import { requireDeploySupervisor } from './deploy-supervisor.mjs';
import { AF1327_READY_PROGRAM } from './deploy-af1327-observe-ready.mjs';
import { acquireLock } from './public-image-stand.mjs';
import { COMPENSATION_AF1327_GUARD } from './deploy-compensate-af1327.mjs';

const evidence = join(ROOT, 'test-results/completion20261111-compensation-af1327-filesystem-tests');
const executionEvidence = join(
  ROOT,
  'test-results/completion20261111-compensation-af1327-filesystem-retry-tests',
);
const routePath = join(ROOT, 'scripts/deploy-compensate-af1327-export-continuation.mjs');
const hash = (value) => createHash('sha256').update(value).digest('hex');
const baseline = fs.readFileSync(join(evidence, 'continuation-25dec-before.mjs'), 'utf8');
assert.equal(hash(baseline), '25dec2351f8053c1420a9bae5faf4f4949491623f99185da0a4b023785e8bac1');

function sourceNode(source, name, kind) {
  const tree = ts.createSourceFile(
      'continuation.mjs',
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.JS,
    ),
    found = [];
  const visit = (node) => {
    if (kind === 'function' && ts.isFunctionDeclaration(node) && node.name?.text === name) {
      found.push(node.getText(tree));
    }

    if (
      kind === 'variable' &&
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === name &&
      (name !== 'backup' || ts.isArrowFunction(node.initializer))
    ) {
      found.push(node.initializer.getText(tree));
    }

    ts.forEachChild(node, visit);
  };
  visit(tree);
  assert.equal(found.length, 1, name + ' has one actual production declaration');

  return found[0];
}

test('physical reuse receipt proves actual production verifier, batch and helper lifecycle declarations byte-identical to frozen58 GREEN', (t) => {
  const current = fs.readFileSync(routePath, 'utf8'),
    declarations = [];
  for (const [kind, names] of [
    ['function', ['readAf1327PhysicalStores', 'captureAf1327PhysicalBaseline', 'runAf1327ReadBatch']],
    ['variable', ['AF1327_PHYSICAL_PROOF_PROGRAM', 'AF1327_PHYSICAL_STORE_BYTES', 'backup', 'captures']],
  ]) {
    for (const name of names) {
      const original = sourceNode(baseline, name, kind),
        observed = sourceNode(current, name, kind);
      assert.equal(observed, original, name + ' changed: historical58 GREEN is not reusable');
      declarations.push({ name, sha256: hash(observed) });
    }
  }
  assert.equal(
    hash(AF1327_PHYSICAL_PROOF_PROGRAM),
    '02a92e94213c3f1301eceb73460aaae0ae5598c96d832250089ad4d94add2edc',
  );
  t.diagnostic(
    JSON.stringify({
      kind: 'physical58-reuse-equivalence',
      physicalProgramSha256: hash(AF1327_PHYSICAL_PROOF_PROGRAM),
      baselineSha256: hash(baseline),
      currentSourceSha256: hash(current),
      declarations,
      previousEvidence:
        'test-results/completion20261111-compensation-af1327-zero-wal-tests/zero-wal-final-integrity.json',
      scope:
        'Only listed physical/read-batch/helper declarations; not admission acceptance or live applicability',
    }),
  );
});

function typedSealFixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'af1327-current-fs-typed-seals-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.chmodSync(root, 0o700);
  const path = join(root, 'generated-public-fixture.json');
  fs.writeFileSync(path, '{"fixture":"public-typed-seal-v1"}\n', { mode: 0o600 });

  return { root, path };
}

test('guard serializers retain actual Darwin temp-file numeric dev inode mode and fractional timestamps without coercion', (t) => {
  const { root, path } = typedSealFixture(t),
    captured = exactRestoreFile(path),
    stat = fs.lstatSync(path);
  assert.deepEqual(captured.seal, {
    identity: [stat.dev, stat.ino, stat.uid, stat.mode, stat.nlink, stat.size, stat.mtimeMs, stat.ctimeMs],
    sha256: hash(captured.bytes),
  });
  assert.equal(captured.seal.identity.length, 8);
  assert.equal(
    captured.seal.identity.every((value) => typeof value === 'number' && Number.isFinite(value)),
    true,
  );
  assert.equal(
    JSON.stringify(captured.seal).includes('"dev"'),
    false,
    'file dev is a typed tuple slot, not an arbitrary key rewrite',
  );
  captured.verify();
  exactRestoreDirectory(root)();
  t.diagnostic(
    JSON.stringify({
      kind: 'actual-temp-guard-serializer-shape',
      platform: process.platform,
      privateOrLive: false,
      identityTypes: captured.seal.identity.map((value) => typeof value),
      fileStampLength: captured.seal.identity.length,
      rootStampKinds: ['dev', 'ino', 'uid', 'mode'],
      fixtureOnly: true,
    }),
  );
});

test('guard serializers reject content inode timestamp mode nlink and directory-identity drift in real disposable files', async (t) => {
  for (const variant of [
    'content-same-length-restored-mtime',
    'inode',
    'mtime',
    'mode',
    'nlink',
    'directory-inode',
  ]) {
    await t.test(variant, (st) => {
      const { root, path } = typedSealFixture(st),
        captured = exactRestoreFile(path),
        directory = exactRestoreDirectory(root),
        before = fs.statSync(path);

      if (variant === 'content-same-length-restored-mtime') {
        const bytes = fs.readFileSync(path);
        bytes[0] ^= 1;
        fs.writeFileSync(path, bytes);
        fs.utimesSync(path, before.atime, before.mtime);
      }

      if (variant === 'inode') {
        fs.renameSync(path, path + '.saved');
        fs.copyFileSync(path + '.saved', path);
        fs.chmodSync(path, 0o600);
      }

      if (variant === 'mtime') {
        fs.utimesSync(path, before.atime, new Date(before.mtimeMs + 1000));
      }

      if (variant === 'mode') {
        fs.chmodSync(path, 0o644);
      }

      if (variant === 'nlink') {
        fs.linkSync(path, path + '.alias');
      }

      if (variant === 'directory-inode') {
        fs.renameSync(root, root + '.saved');
        st.after(() => fs.rmSync(root + '.saved', { recursive: true, force: true }));
        fs.mkdirSync(root, { mode: 0o700 });
        assert.throws(directory, { message: 'EXACT_DIRECTORY_CHANGED' });
      } else {
        assert.throws(
          () => captured.verify(),
          (error) => ['EXACT_FILE_CHANGED', 'EXACT_FILE'].includes(error.message),
        );
      }
    });
  }
});

const FIXTURE_UUID = '00000001-0002-4003-8004-000000000005';
const OTHER_FIXTURE_UUID = '00000001-0002-4003-8004-000000000006';
function filesystemFixture(t) {
  const tree = typedSealFixture(t),
    state = join(tree.root, STATE),
    supervisor = join(state, '.deploy-supervisor-v1.lock');
  fs.mkdirSync(state, { mode: 0o700 });
  fs.writeFileSync(supervisor, '', { mode: 0o600 });

  return { ...tree, state, supervisor };
}

function authorityFixture(t, { changed = true } = {}) {
  const tree = filesystemFixture(t),
    volume = observeAf1327CurrentFilesystem({ root: tree.root, readVolume: () => FIXTURE_UUID }).authority;
  const currentDev = volume.currentDev.value,
    oldDev = changed ? (currentDev === 17 ? 18 : 17) : currentDev,
    seal = exactRestoreFile(tree.path).seal;
  const historicalSeal = structuredClone(seal);
  historicalSeal.identity[0] = oldDev;
  const historicalDevice = { dev: oldDev, ino: 1001 },
    currentDevice = { dev: currentDev, ino: 1001 };
  const slots = [
    ...['original-supervisor', 'forward-supervisor', 'failed-supervisor'].map((slot) => ({
      slot,
      kind: 'device',
      historical: { ...historicalDevice },
      current: { ...currentDevice },
    })),
    {
      slot: 'forward-lock',
      kind: 'operation-stamp',
      historical: {
        dev: oldDev,
        ino: 1002,
        owner: { stamp: [...historicalSeal.identity], sha256: seal.sha256 },
      },
      current: { dev: currentDev, ino: 1002, owner: { stamp: [...seal.identity], sha256: seal.sha256 } },
    },
    {
      slot: 'failed-operation',
      kind: 'operation-identity',
      historical: { dev: oldDev, ino: 1002, owner: structuredClone(historicalSeal) },
      current: { dev: currentDev, ino: 1002, owner: structuredClone(seal) },
    },
    {
      slot: 'failed-seal/executor/deploy-adapter.mjs',
      kind: 'file-seal',
      historical: structuredClone(historicalSeal),
      current: structuredClone(seal),
    },
    {
      slot: 'failed-seal/jwt-identity-only',
      kind: 'file-seal',
      historical: { identity: [...historicalSeal.identity] },
      current: { identity: [...seal.identity] },
    },
  ];
  const rawReceipts = {
    originalSupervisorSha256: hash('synthetic original supervisor raw bytes'),
    forwardAdoptionSha256: hash('synthetic forward adoption raw bytes'),
    failedAdoptionSha256: hash('synthetic failed adoption raw bytes'),
  };

  return { tree, oldDev, currentDev, options: { slots, volume, rawReceipts } };
}

test('filesystem authority strict default accepts only exact same typed devices and never changes historical inputs', (t) => {
  const { options } = authorityFixture(t, { changed: false }),
    before = structuredClone(options),
    result = qualifyAf1327CurrentFilesystemAuthority(options);
  assert.equal(result.mode, 'historical-filesystem-strict');
  assert.equal(result.mapping, null);
  assert.equal(result.historicalFilesystemContinuity, 'strict-fields-matched');
  assert.equal(result.currentVolume, null);
  assert.deepEqual(result.rawReceipts, options.rawReceipts);
  assert.deepEqual(result.slots, options.slots);
  assert.deepEqual(options, before);
});

test('filesystem authority changed devices require explicit ack and preserve exact original raw receipt digests', (t) => {
  const { options, oldDev, currentDev } = authorityFixture(t),
    before = structuredClone(options);
  assert.throws(() => qualifyAf1327CurrentFilesystemAuthority(options), {
    message: 'EXPORT_CONTINUATION_FILESYSTEM_ACK_REQUIRED',
  });
  const result = qualifyAf1327CurrentFilesystemAuthority({ ...options, acknowledged: true });
  assert.equal(result.mode, 'new-current-filesystem');
  assert.equal(result.acknowledgement, 'ack-current-filesystem-authority');
  assert.equal(result.historicalFilesystemContinuity, 'unverified');
  assert.deepEqual(result.mapping.historical, { type: 'number', value: oldDev });
  assert.deepEqual(result.mapping.current, { type: 'number', value: currentDev, bigint: String(currentDev) });
  assert.equal(
    result.mapping.fields.length,
    9,
    'every typed supervisor, operation and file-seal dev field is accounted for',
  );
  assert.deepEqual(result.rawReceipts, options.rawReceipts);
  assert.deepEqual(result.slots, options.slots);
  assert.deepEqual(options, before, 'no historical receipt or typed seal normalization');
  result.slots[0].historical.dev = 0;
  assert.deepEqual(options, before, 'returned authority does not alias historical inputs');
});

test('filesystem authority rejects every nondev field hash shape mixed-device and malformed-volume drift', async (t) => {
  const base = authorityFixture(t).options;
  const mutations = [
    [
      'supervisor inode',
      (value) => {
        value.slots[0].current.ino++;
      },
    ],
    [
      'operation inode',
      (value) => {
        value.slots[3].current.ino++;
      },
    ],
    [
      'owner hash',
      (value) => {
        value.slots[3].current.owner.sha256 = '0'.repeat(64);
      },
    ],
    [
      'file hash',
      (value) => {
        value.slots[5].current.sha256 = '0'.repeat(64);
      },
    ],
    ...[1, 2, 3, 4, 5, 6, 7].map((index) => [
      'stamp index' + index,
      (value) => {
        value.slots[5].current.identity[index]++;
      },
    ]),
    [
      'tuple shape',
      (value) => {
        value.slots[5].current.identity.pop();
      },
    ],
    [
      'string dev',
      (value) => {
        value.slots[0].current.dev = String(value.slots[0].current.dev);
      },
    ],
    [
      'fractional dev',
      (value) => {
        value.slots[0].current.dev = 1.5;
      },
    ],
    [
      'nonfinite dev',
      (value) => {
        value.slots[0].current.dev = Infinity;
      },
    ],
    [
      'unsafe historical dev',
      (value) => {
        value.slots[0].historical.dev = Number.MAX_SAFE_INTEGER + 1;
      },
    ],
    [
      'unsafe current dev',
      (value) => {
        value.slots[0].current.dev = Number.MAX_SAFE_INTEGER + 1;
      },
    ],
    [
      'negative-zero dev',
      (value) => {
        value.slots[0].current.dev = -0;
      },
    ],
    [
      'unsafe matching inode',
      (value) => {
        value.slots[0].historical.ino = value.slots[0].current.ino = Number.MAX_SAFE_INTEGER + 1;
      },
    ],
    [
      'negative-zero matching inode',
      (value) => {
        value.slots[0].historical.ino = value.slots[0].current.ino = -0;
      },
    ],
    [
      'unsafe matching file inode',
      (value) => {
        value.slots[5].historical.identity[1] = value.slots[5].current.identity[1] =
          Number.MAX_SAFE_INTEGER + 1;
      },
    ],
    [
      'negative-zero volume dev',
      (value) => {
        value.volume.currentDev.value = -0;
        value.volume.currentDev.bigint = '0';
      },
    ],
    [
      'negative-zero bigint string',
      (value) => {
        value.volume.currentDev.bigint = '-0';
      },
    ],
    [
      'unsafe bigint volume inode',
      (value) => {
        value.volume.paths.root.identity[1] = '9007199254740993';
      },
    ],
    [
      'mixed historical devices',
      (value) => {
        value.slots[0].historical.dev++;
      },
    ],
    [
      'mixed current devices',
      (value) => {
        value.slots[0].current.dev++;
      },
    ],
    [
      'partially unmapped legacy device',
      (value) => {
        value.slots[0].current.dev = value.slots[0].historical.dev;
      },
    ],
    [
      'unknown slot field',
      (value) => {
        value.slots[0].ignoreDevice = true;
      },
    ],
    [
      'unknown kind',
      (value) => {
        value.slots[0].kind = 'generic-ignore-dev';
      },
    ],
    [
      'duplicate slots',
      (value) => {
        value.slots[1].slot = value.slots[0].slot;
      },
    ],
    [
      'invalid raw receipt digest',
      (value) => {
        value.rawReceipts.failedAdoptionSha256 = 'bad';
      },
    ],
    [
      'missing raw receipt',
      (value) => {
        delete value.rawReceipts.forwardAdoptionSha256;
      },
    ],
    [
      'invalid UUID',
      (value) => {
        value.volume.volumeUUID = 'not-a-uuid';
      },
    ],
    [
      'non-Darwin volume',
      (value) => {
        value.volume.platform = 'linux';
      },
    ],
    [
      'different volume device',
      (value) => {
        value.volume.currentDev.value++;
        value.volume.currentDev.bigint = String(value.volume.currentDev.value);
      },
    ],
    [
      'bigint-number mismatch',
      (value) => {
        value.volume.currentDev.bigint = '0';
      },
    ],
    [
      'noncanonical bigint',
      (value) => {
        value.volume.currentDev.bigint = '0' + value.volume.currentDev.bigint;
      },
    ],
    [
      'nonboolean ack',
      (value) => {
        value.acknowledged = 'true';
      },
    ],
  ];
  for (const [name, mutate] of mutations) {
    await t.test(name, () => {
      const value = { ...structuredClone(base), acknowledged: true };
      mutate(value);
      assert.throws(
        () => qualifyAf1327CurrentFilesystemAuthority(value),
        (error) => /^EXPORT_CONTINUATION_FILESYSTEM_/.test(error.message),
      );
    });
  }
});

test('filesystem observer uses actual Darwin numeric and bigint metadata and fences UUID inode mode and path drift without diskutil', async (t) => {
  await t.test('current authority and UUID drift', (st) => {
    const tree = filesystemFixture(st);
    let uuid = FIXTURE_UUID,
      reads = 0;
    const observed = observeAf1327CurrentFilesystem({
      root: tree.root,
      readVolume: (path) => {
        assert.equal(path, tree.root);
        reads++;

        return uuid;
      },
    });
    const stat = fs.lstatSync(tree.root, { bigint: true });
    assert.deepEqual(observed.authority.currentDev, {
      type: 'number',
      value: Number(stat.dev),
      bigint: String(stat.dev),
    });
    assert.equal(observed.authority.paths.supervisor.identity.length, 9);
    observed.verify();
    assert.equal(reads, 1);
    observed.verifyVolume();
    assert.equal(reads, 2);
    uuid = OTHER_FIXTURE_UUID;
    assert.throws(() => observed.verifyVolume(), { message: 'EXPORT_CONTINUATION_CURRENT_VOLUME_DRIFT' });
  });
  await t.test('supervisor inode drift', (st) => {
    const tree = filesystemFixture(st),
      observed = observeAf1327CurrentFilesystem({ root: tree.root, readVolume: () => FIXTURE_UUID });
    fs.renameSync(tree.supervisor, tree.supervisor + '.saved');
    fs.writeFileSync(tree.supervisor, '', { mode: 0o600 });
    assert.throws(() => observed.verify(), { message: 'EXPORT_CONTINUATION_CURRENT_FILESYSTEM_DRIFT' });
  });
  await t.test('observation race', (st) => {
    const tree = filesystemFixture(st);
    assert.throws(
      () =>
        observeAf1327CurrentFilesystem({
          root: tree.root,
          readVolume: () => {
            fs.chmodSync(tree.state, 0o750);

            return FIXTURE_UUID;
          },
        }),
      { message: 'EXPORT_CONTINUATION_FILESYSTEM_SHAPE' },
    );
  });
  await t.test('canonical root and platform before volume read', (st) => {
    const tree = filesystemFixture(st);
    let calls = 0;
    const readVolume = () => {
      calls++;

      return FIXTURE_UUID;
    };
    assert.throws(() => observeAf1327CurrentFilesystem({ root: tree.root + '/.', readVolume }), {
      message: 'EXPORT_CONTINUATION_FILESYSTEM_PLATFORM',
    });
    assert.throws(() => observeAf1327CurrentFilesystem({ root: tree.root, platform: 'linux', readVolume }), {
      message: 'EXPORT_CONTINUATION_FILESYSTEM_PLATFORM',
    });
    assert.equal(calls, 0);
  });
});

test('CLI current-filesystem ack is explicit for both check and continue; no device UUID root or executor override exists', async (t) => {
  const audit = ['--audit', INCIDENT.audit],
    ack = '--ack-current-filesystem-authority',
    review = 'a'.repeat(64);
  assert.deepEqual(parseExportContinuationAf1327(['check', ...audit, ack]), {
    apply: false,
    audit: INCIDENT.audit,
    ackCurrentFilesystemAuthority: true,
  });
  assert.deepEqual(
    parseExportContinuationAf1327(['continue', ...audit, ack, '--review', review, '--ack-expired-export']),
    {
      apply: true,
      audit: INCIDENT.audit,
      ackCurrentFilesystemAuthority: true,
      review,
      ackExpiredExport: true,
    },
  );
  for (const args of [
    ['check', ...audit],
    ['continue', ...audit, '--review', review, '--ack-expired-export'],
    ['check', ...audit, ack, ack],
    ['check', ...audit, ack, '--review', review],
    ['continue', ...audit, ack, '--review', review],
    ...['--root', '--home', '--dev', '--old-dev', '--new-dev', '--volume-uuid', '--executor', '--run'].map(
      (flag) => ['check', ...audit, ack, flag, 'synthetic-forbidden'],
    ),
  ]) {
    await t.test(args.join(' '), async () => {
      let prepared = 0,
        supervised = 0;
      assert.throws(() => parseExportContinuationAf1327(args), { message: 'EXPORT_CONTINUATION_USAGE' });
      const code = await exportContinuationAf1327Main(args, {
        prepare: () => {
          prepared++;
          assert.fail('rejected syntax must not prepare filesystem/engine');
        },
        supervise: () => {
          supervised++;
          assert.fail('rejected syntax must not acquire supervisor');
        },
        log: () => {},
      });
      assert.equal(code, 1);
      assert.equal(prepared, 0);
      assert.equal(supervised, 0);
    });
  }
  let prepared = 0,
    executed = 0;
  const code = await exportContinuationAf1327Main(
    ['continue', ...audit, ack, '--review', review, '--ack-expired-export'],
    {
      root: '/synthetic-no-filesystem-open',
      hasSupervisor: () => true,
      prepare: (options) => {
        prepared++;
        assert.deepEqual(options, {
          root: '/synthetic-no-filesystem-open',
          apply: true,
          ackCurrentFilesystemAuthority: true,
          review,
          ackExpiredExport: true,
        });

        return {
          execute: () => {
            executed++;

            return { outcome: 'synthetic-cli-wiring-only' };
          },
        };
      },
      log: () => {},
    },
  );
  assert.equal(code, 0);
  assert.equal(prepared, 1);
  assert.equal(executed, 1);
});

function xmlPlist(uuid, mount) {
  const escape = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

  return Buffer.from(
    '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>VolumeUUID</key><string>' +
      escape(uuid) +
      '</string><key>MountPoint</key><string>' +
      escape(mount) +
      '</string></dict></plist>',
  );
}

function darwinVolumeTransport({ root, mount, uuid = FIXTURE_UUID, variant = null }) {
  const calls = [],
    disk =
      variant === 'plist-error'
        ? Buffer.from(
            '<?xml version="1.0"?><plist version="1.0"><dict><key>Error</key><string>not found</string></dict></plist>',
          )
        : variant === 'plist-malformed'
          ? Buffer.from('not XML')
          : xmlPlist(uuid, variant === 'plist-foreign-mount' ? mount + '/foreign' : mount);
  const run = (command, args, options) => {
    calls.push({ command, args: [...args] });
    assert.equal(options.timeout, 5000);
    assert.deepEqual(options.env, { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LC_ALL: 'C' });

    if (command === '/bin/df') {
      assert.deepEqual(args, ['-P', root]);
      assert.equal(options.maxBuffer, 8192);
      assert.equal(options.encoding, 'utf8');

      return {
        status: variant === 'df-exit' ? 1 : 0,
        signal: null,
        stdout:
          variant === 'df-extra-row'
            ? 'Filesystem 512-blocks Used Available Capacity Mounted on\n/dev/disk9s1 10000 2000 8000 20% ' +
              mount +
              '\n/dev/disk9s2 10000 2000 8000 20% /foreign\n'
            : 'Filesystem 512-blocks Used Available Capacity Mounted on\n/dev/disk9s1 10000 2000 8000 20% ' +
              mount +
              '\n',
        stderr: '',
      };
    }

    if (command === '/usr/sbin/diskutil') {
      assert.deepEqual(
        args,
        ['info', '-plist', mount],
        'diskutil must query df actual mount, never the project subdirectory',
      );
      assert.equal(options.maxBuffer, 131072);

      return { status: variant === 'disk-exit' ? 1 : 0, signal: null, stdout: disk, stderr: '' };
    }

    assert.equal(command, '/usr/bin/python3', 'only the real fixed offline XML parser may spawn');
    assert.deepEqual(args.slice(0, 2), ['-I', '-c']);
    assert.equal(args.length, 4);
    assert.equal(args[3], mount);
    assert.deepEqual(options.input, disk);
    assert.equal(options.maxBuffer, 131072);

    return spawnSync(command, args, options);
  };

  return { run, calls };
}

test('Darwin mount observer resolves df actual mount before diskutil and executes fixed XML parser without live commands', async (t) => {
  const tree = filesystemFixture(t),
    root = '/Users/offline-fixture/project',
    mount = '/System/Volumes/Data';
  const rootStat = fs.lstatSync(tree.root, { bigint: true }),
    mountStat = fs.lstatSync(tree.state, { bigint: true });
  const io = {
    realpathSync: (path) => {
      assert.ok([root, mount].includes(path));

      return path;
    },
    lstatSync: (path, options) => {
      assert.deepEqual(options, { bigint: true });
      assert.ok([root, mount].includes(path));

      return path === root ? rootStat : mountStat;
    },
  };
  const transport = darwinVolumeTransport({ root, mount, uuid: FIXTURE_UUID.toLowerCase() });
  assert.equal(readAf1327DarwinVolumeUUID(root, { run: transport.run, io }), FIXTURE_UUID);
  assert.deepEqual(
    transport.calls.map((row) => row.command),
    ['/bin/df', '/usr/sbin/diskutil', '/usr/bin/python3'],
  );
  assert.equal(
    root.startsWith(mount),
    false,
    'fixture deliberately models a firmlink, not lexical prefix containment',
  );
  for (const [variant, expected] of [
    ['df-exit', 'EXPORT_CONTINUATION_DF_OBSERVATION'],
    ['df-extra-row', 'EXPORT_CONTINUATION_DF_FORMAT'],
    ['disk-exit', 'EXPORT_CONTINUATION_VOLUME_OBSERVATION'],
    ['plist-error', 'EXPORT_CONTINUATION_VOLUME_PARSE'],
    ['plist-malformed', 'EXPORT_CONTINUATION_VOLUME_PARSE'],
    ['plist-foreign-mount', 'EXPORT_CONTINUATION_VOLUME_PARSE'],
  ]) {
    await t.test(variant, () => {
      const value = darwinVolumeTransport({ root, mount, variant });
      assert.throws(() => readAf1327DarwinVolumeUUID(root, { run: value.run, io }), { message: expected });
    });
  }
  await t.test('mount on a different device', () => {
    const value = darwinVolumeTransport({ root, mount }),
      different = Object.assign(Object.create(Object.getPrototypeOf(mountStat)), mountStat, {
        dev: mountStat.dev + 1n,
      });
    assert.throws(
      () =>
        readAf1327DarwinVolumeUUID(root, {
          run: value.run,
          io: {
            ...io,
            lstatSync: (path, options) => (path === mount ? different : io.lstatSync(path, options)),
          },
        }),
      { message: 'EXPORT_CONTINUATION_VOLUME_DEVICE' },
    );
    assert.equal(value.calls.length, 1);
  });
  await t.test('root inode drifts after XML parse', () => {
    let reads = 0;
    const value = darwinVolumeTransport({ root, mount }),
      changed = Object.assign(Object.create(Object.getPrototypeOf(rootStat)), rootStat, {
        ino: rootStat.ino + 1n,
      });
    assert.throws(
      () =>
        readAf1327DarwinVolumeUUID(root, {
          run: value.run,
          io: {
            ...io,
            lstatSync: (path, options) =>
              path === root && ++reads > 1 ? changed : io.lstatSync(path, options),
          },
        }),
      { message: 'EXPORT_CONTINUATION_VOLUME_METADATA_DRIFT' },
    );
  });
});

test('Darwin df parser bounds exact two-line POSIX output and refuses ambiguous noncanonical mount paths', async (t) => {
  const header = 'Filesystem 1024-blocks Used Available Capacity Mounted on\n';
  assert.deepEqual(parseAf1327DfMount(header + '/dev/disk3s5 10000 2000 8000 20% /Volumes/Offline Data\n'), {
    filesystem: '/dev/disk3s5',
    mountPoint: '/Volumes/Offline Data',
  });
  for (const [name, value] of [
    ['oversized', 'x'.repeat(8193)],
    ['wrong header', 'unexpected\n/dev/disk3s5 1 1 1 1% /\n'],
    ['not a local block device', header + 'remote 1 1 1 1% /\n'],
    ['noncanonical', header + '/dev/disk3s5 1 1 1 1% /Volumes/../Data\n'],
    ['control byte', header + '/dev/disk3s5 1 1 1 1% /Volumes/Da\tta\n'],
  ]) {
    await t.test(name, () =>
      assert.throws(
        () => parseAf1327DfMount(value),
        (error) => /^EXPORT_CONTINUATION_DF_/.test(error.message),
      ),
    );
  }
});

function syntheticDeviceEpoch(t, root) {
  const original = fs.lstatSync(root).dev,
    originalBig = fs.lstatSync(root, { bigint: true }).dev,
    current = original === 17 ? 18 : 17;
  assert.equal(Number.isSafeInteger(original), true);
  const methods = ['statSync', 'lstatSync', 'fstatSync'],
    originals = new Map();
  let observations = 0;
  // Guard-heavy coordination must not retain every stat argument/result through t.mock call history.
  for (const method of methods) {
    const native = fsDefault[method];
    originals.set(method, native);
    fsDefault[method] = (...args) => {
      const stat = native(...args);

      if (!stat || (stat.dev !== original && stat.dev !== originalBig)) {
        return stat;
      }

      const copy = Object.create(Object.getPrototypeOf(stat), Object.getOwnPropertyDescriptors(stat));
      Object.defineProperty(copy, 'dev', {
        value: typeof stat.dev === 'bigint' ? BigInt(current) : current,
        writable: true,
        enumerable: true,
        configurable: true,
      });
      observations++;

      return copy;
    };
  }
  syncBuiltinESMExports();
  let restored = false;
  const restore = () => {
    if (restored) {
      return;
    }

    restored = true;
    for (const [method, native] of originals) {
      fsDefault[method] = native;
    }
    syncBuiltinESMExports();
  };
  t.after(restore);

  return {
    historical: original,
    current,
    get observations() {
      return observations;
    },
    restore,
  };
}

test('filesystem synthetic changed-device epoch preserves every nondev field and real bytes and restores builtin metadata', (t) => {
  const tree = typedSealFixture(t),
    before = exactRestoreFile(tree.path),
    normal = fs.lstatSync(tree.path),
    big = fs.lstatSync(tree.path, { bigint: true }),
    epoch = syntheticDeviceEpoch(t, tree.root),
    current = exactRestoreFile(tree.path);
  for (const method of ['statSync', 'lstatSync', 'fstatSync']) {
    assert.equal(fsDefault[method].mock, undefined, 'metadata epoch keeps no per-call mock history');
  }
  for (let n = 0; n < 20000; n++) {
    assert.equal(fs.lstatSync(tree.path).dev, epoch.current);
  }
  assert.ok(epoch.observations >= 20000);
  t.diagnostic(
    JSON.stringify({
      kind: 'bounded-stat-epoch-stress',
      metadataCalls: 20000,
      retainedPerCallHistory: false,
      heapUsedBytes: process.memoryUsage().heapUsed,
    }),
  );
  assert.notEqual(epoch.current, epoch.historical);
  assert.equal(current.seal.identity[0], epoch.current);
  assert.deepEqual(current.seal.identity.slice(1), before.seal.identity.slice(1));
  assert.equal(current.seal.sha256, before.seal.sha256);
  assert.deepEqual(current.bytes, before.bytes);
  assert.equal(fs.lstatSync(tree.path, { bigint: true }).dev, BigInt(epoch.current));
  assert.equal(fs.lstatSync(tree.path).ino, normal.ino);
  assert.equal(fs.lstatSync(tree.path, { bigint: true }).ino, big.ino);
  current.verify();
  epoch.restore();
  before.verify();
});

function failedAdmissionData(s) {
  const get = (name) => read(join(s.original, name));
  const originalStage = s.compensation.qualifyAf1327CompensationEvidence({
    intent: get('intent.json'),
    recovery: get('recovery.json'),
    built: get('built.json'),
    qualification: get('qualification.json'),
    baseline: get('snapshot-fenced.json'),
    custody: get('reference-custody.json'),
    adoption: get('forward-ready-worker-af1327/adoption.json'),
    originalJournal: fs.readFileSync(join(s.original, 'engine.jsonl'), 'utf8'),
    childJournal: fs.readFileSync(join(s.forward, 'engine.jsonl'), 'utf8'),
    childFailure: read(join(s.forward, 'failure.json')),
  });

  return {
    adoption: read(join(s.oldChild, 'adoption.json')),
    copyQualification: read(join(s.oldChild, 'copy-qualification.json')),
    submission: read(join(s.oldChild, 'helper-fenced-submission.json')),
    created: read(join(s.oldChild, 'helper-fenced-created.json')),
    startSubmission: read(join(s.oldChild, 'helper-fenced-start-submission.json')),
    failure: read(join(s.oldChild, 'failure.json')),
    journal: fs.readFileSync(join(s.oldChild, 'engine.jsonl'), 'utf8'),
    originalStage,
    baseline: get('snapshot-fenced.json'),
    custody: get('reference-custody.json'),
    root: s.root,
    home: s.home,
  };
}

async function smallCurrentFilesystemFixture(t) {
  const s = await expiredExportContinuationFixture(t, { ledgerPayloadBytes: 2 * MIB, expireExportAtAge: 0 }),
    path = join(s.root, 'scripts/deploy-compensate-af1327-export-continuation.mjs'),
    before = fs.readFileSync(path, 'utf8');
  const tree = ts.createSourceFile(path, before, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS),
    found = [];
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(tree) === 'AF1327_PHYSICAL_STORE_BYTES') {
      found.push(node.initializer);
    }

    ts.forEachChild(node, visit);
  };
  visit(tree);
  assert.equal(found.length, 1);
  const node = found[0],
    start = node.getStart(tree),
    end = node.end,
    replacement = 'Object.freeze(' + JSON.stringify(s.manifestSizes()) + ')',
    after = before.slice(0, start) + replacement + before.slice(end);
  assert.equal(after.slice(0, start), before.slice(0, start));
  assert.equal(
    after.slice(start + replacement.length),
    before.slice(end),
    'only the small disposable DATA size constant changes, never predicates',
  );
  fs.writeFileSync(path, after);
  const continuation = await import(pathToFileURL(path).href + '?independent-current-filesystem-small');
  s.kernel.physicalProgram = continuation.AF1327_PHYSICAL_PROOF_PROGRAM;

  return { ...s, continuation };
}

test(
  'coordinator small genuine incident binds new current-filesystem review and UUID, keeps pre-engine fences and completes OLD guard-last once',
  { timeout: 330000 },
  async (t) => {
    const startedAt = new Date().toISOString(),
      s = await smallCurrentFilesystemFixture(t),
      child = join(s.original, s.continuation.EXPORT_CONTINUATION_AF1327_CHILD),
      offset = s.calls.length,
      rawNames = [
        'supervisor.json',
        'forward-ready-worker-af1327/adoption.json',
        'compensate-published-old-af1327/adoption.json',
      ];
    const rawBefore = Object.fromEntries(
        rawNames.map((name) => [name, fs.readFileSync(join(s.original, name))]),
      ),
      base = failedAdmissionData(s);
    const epoch = syntheticDeviceEpoch(t, s.root);
    assert.notEqual(epoch.current, epoch.historical);
    const historicalReview = base.adoption.review;
    t.diagnostic(
      JSON.stringify({
        kind: 'genuine-changed-device-metadata-active',
        historicalDev: epoch.historical,
        currentDev: epoch.current,
        beforeFirstStrictAdmission: true,
        historicalReceiptsRewritten: false,
      }),
    );
    const assertNoEngine = async (operation, expected) => {
      const at = s.calls.length;
      await assert.rejects(operation, expected);
      assert.equal(s.calls.length, at, 'admission refusal precedes every fake-engine dispatch');
      assert.equal(fs.existsSync(child), false);
    };
    for (const [name, mutate] of [
      [
        'raw device edit without digest rewrite',
        (data) => {
          data.adoption.supervisor.dev++;
        },
      ],
      [
        'old source hash',
        (data) => {
          data.adoption.seals['executor/deploy-compensate-af1327.mjs'].sha256 = '0'.repeat(64);
        },
      ],
      [
        'historical session',
        (data) => {
          data.adoption.newSupervisorSession = 'not-a-session';
        },
      ],
      [
        'scope',
        (data) => {
          data.adoption.publication = true;
        },
      ],
    ]) {
      await t.test('raw admission ' + name, () => {
        const at = s.calls.length,
          data = structuredClone(base);
        mutate(data);
        assert.throws(() => s.continuation.qualifyAf1327ExpiredExportAttempt(data), {
          message: 'EXPORT_CONTINUATION_FAILED_ADOPTION',
        });
        assert.equal(s.calls.length, at);
        s.preserve();
      });
    }
    const historicalStopSeals = Object.keys(base.adoption.seals)
      .filter((key) => /^original\/stop-(api|web)-(complete|observation)\.json$/.test(key))
      .sort();
    assert.deepEqual(historicalStopSeals, [
      'original/stop-api-complete.json',
      'original/stop-api-observation.json',
      'original/stop-web-complete.json',
      'original/stop-web-observation.json',
    ]);
    t.diagnostic(
      JSON.stringify({
        kind: 'genuine-failed-adoption-stop-seal-census',
        historicalStopSeals,
        oldRawBytesUnchanged: true,
        preEngine: true,
      }),
    );
    await assertNoEngine(() => s.continuation.prepareAf1327ExportContinuation(s.continuationOptions()), {
      message: 'EXPORT_CONTINUATION_FILESYSTEM_ACK_REQUIRED',
    });
    await assertNoEngine(
      () =>
        s.continuation.prepareAf1327ExportContinuation(
          s.continuationOptions({ ackCurrentFilesystemAuthority: 'true' }),
        ),
      { message: 'EXPORT_CONTINUATION_ARGUMENTS' },
    );
    const mount = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'af1327-current-fs-fixture-mount-')));
    t.after(() => fs.rmSync(mount, { recursive: true, force: true }));
    const volumeCalls = [],
      observedWithUuid = (root, uuid) =>
        observeAf1327CurrentFilesystem({
          root,
          readVolume: (path) => {
            const transport = darwinVolumeTransport({ root: path, mount, uuid });
            const value = readAf1327DarwinVolumeUUID(path, { run: transport.run });
            volumeCalls.push(...transport.calls);

            return value;
          },
        });
    const observeFilesystem = ({ root }) => observedWithUuid(root, FIXTURE_UUID);
    await assertNoEngine(
      () =>
        s.continuation.prepareAf1327ExportContinuation(
          s.continuationOptions({
            ackCurrentFilesystemAuthority: true,
            observeFilesystem: ({ root }) =>
              observeAf1327CurrentFilesystem({ root, readVolume: () => 'invalid-uuid' }),
          }),
        ),
      { message: 'EXPORT_CONTINUATION_VOLUME_UUID' },
    );
    await assertNoEngine(
      () =>
        s.continuation.prepareAf1327ExportContinuation(
          s.continuationOptions({
            ackCurrentFilesystemAuthority: true,
            observeFilesystem: (args) => {
              const value = observeFilesystem(args),
                authority = structuredClone(value.authority);
              authority.paths.supervisor.identity[1] = String(
                BigInt(authority.paths.supervisor.identity[1]) + 1n,
              );

              return { ...value, authority };
            },
          }),
        ),
      { message: 'EXPORT_CONTINUATION_CURRENT_SUPERVISOR_INODE' },
    );
    const check = await s.continuation.prepareAf1327ExportContinuation(
      s.continuationOptions({ ackCurrentFilesystemAuthority: true, observeFilesystem }),
    );
    assert.equal(check.authority.filesystemAuthority.mode, 'new-current-filesystem');
    assert.equal(check.authority.filesystemAuthority.historicalFilesystemContinuity, 'unverified');
    assert.notEqual(
      check.summary.review,
      historicalReview,
      'current authority requires a new token, never the consumed compensation token',
    );
    const mapping = check.authority.filesystemAuthority.mapping;
    assert.notEqual(
      mapping,
      null,
      'positive MUST traverse actual changed-dev admission, not the same-dev default',
    );
    assert.deepEqual(mapping.historical, { type: 'number', value: epoch.historical });
    assert.deepEqual(mapping.current, {
      type: 'number',
      value: epoch.current,
      bigint: String(epoch.current),
    });
    assert.ok(mapping.fields.length > 9);
    assert.ok(epoch.observations > 0);
    for (const slot of check.authority.filesystemAuthority.slots) {
      const pick = (value) =>
        slot.kind === 'device'
          ? [value.dev]
          : slot.kind === 'file-seal'
            ? [value.identity[0]]
            : [value.dev, value.owner[slot.kind === 'operation-stamp' ? 'stamp' : 'identity'][0]];
      assert.equal(
        pick(slot.historical).every((dev) => dev === epoch.historical),
        true,
      );
      assert.equal(
        pick(slot.current).every((dev) => dev === epoch.current),
        true,
      );
    }
    const other = await s.continuation.prepareAf1327ExportContinuation(
      s.continuationOptions({
        ackCurrentFilesystemAuthority: true,
        observeFilesystem: ({ root }) => observedWithUuid(root, OTHER_FIXTURE_UUID),
      }),
    );
    assert.notEqual(
      other.summary.review,
      check.summary.review,
      'actual production review token binds the freshly observed volume UUID',
    );
    assert.deepEqual(check.authority.filesystemAuthority.rawReceipts, {
      originalSupervisorSha256: hash(rawBefore[rawNames[0]]),
      forwardAdoptionSha256: hash(rawBefore[rawNames[1]]),
      failedAdoptionSha256: hash(rawBefore[rawNames[2]]),
    });
    s.f.acquireSupervisor();
    const lease = requireDeploySupervisor(s.root);
    for (const session of [
      read(join(s.original, 'supervisor.json')).session,
      read(join(s.forward, 'adoption.json')).newSupervisorSession,
      base.adoption.newSupervisorSession,
    ]) {
      await assertNoEngine(
        () =>
          s.continuation.prepareAf1327ExportContinuation(
            s.continuationOptions({
              apply: true,
              review: check.summary.review,
              ackExpiredExport: true,
              ackCurrentFilesystemAuthority: true,
              observeFilesystem,
              requireSupervisor: () => ({ ...lease, session }),
            }),
          ),
        { message: 'EXPORT_CONTINUATION_SUPERVISOR_SESSION' },
      );
    }
    for (const review of [historicalReview, other.summary.review]) {
      const at = s.calls.length;
      await assert.rejects(
        s.continuation.prepareAf1327ExportContinuation(
          s.continuationOptions({
            apply: true,
            review,
            ackExpiredExport: true,
            ackCurrentFilesystemAuthority: true,
            observeFilesystem,
          }),
        ),
        { message: 'COMPENSATION_REVIEW_MISMATCH' },
      );
      assert.equal(
        s.calls
          .slice(at)
          .some((args) => args[0] === 'container' && ['create', 'start', 'stop', 'rm'].includes(args[1])),
        false,
        'review mismatch may inspect readonly runtime but never dispatches lifecycle',
      );
      assert.equal(fs.existsSync(child), false);
    }
    const phases = [],
      phaseTimes = [],
      executionOffset = s.calls.length;
    let guardInode;
    const apply = await s.continuation.prepareAf1327ExportContinuation(
      s.continuationOptions({
        apply: true,
        review: check.summary.review,
        ackExpiredExport: true,
        ackCurrentFilesystemAuthority: true,
        observeFilesystem,
        checkpoint: (phase) => {
          phases.push(phase);
          const observed = {
            phase,
            observedAtUtc: new Date().toISOString(),
            virtualAtMs: s.kernel.elapsedMs,
          };
          phaseTimes.push(observed);
          fs.appendFileSync(join(executionEvidence, 'checkpoints.jsonl'), JSON.stringify(observed) + '\n', {
            mode: 0o600,
          });
          s.preserve();

          if (phase === 'terminal-guard-created') {
            guardInode = fs.lstatSync(join(s.f.stand, COMPENSATION_AF1327_GUARD)).ino;
          }

          if (
            [
              'terminal-guard-created',
              'completion-written',
              'operation-archived',
              'before-guard-archive',
            ].includes(phase)
          ) {
            assert.throws(() => acquireLock(s.root), /locked\/HOLD/);
          }
        },
      }),
    );
    fs.writeFileSync(
      join(executionEvidence, 'one-small-coordinator-execution.json'),
      JSON.stringify({
        startedAt: new Date().toISOString(),
        sourceSha256: hash(fs.readFileSync(routePath)),
        sizes: s.manifestSizes(),
        priorActualSizeReceipt:
          'test-results/completion20261111-compensation-af1327-zero-wal-tests/zero-wal-final-integrity.json',
      }),
      { flag: 'wx', mode: 0o600 },
    );
    fs.writeFileSync(join(executionEvidence, 'checkpoints.jsonl'), '', { flag: 'wx', mode: 0o600 });
    const result = await apply.execute();
    fs.writeFileSync(join(executionEvidence, 'execute-result.json'), JSON.stringify(result, null, 2) + '\n', {
      flag: 'wx',
      mode: 0o600,
    });
    assert.equal(result.outcome, 'old-restored-terminalized');
    assert.equal(result.cveReady, false);
    assert.equal(result.publication, false);
    assert.equal(result.globalReadOnly, false);
    const outcomeReceipts = [
      result,
      read(join(child, 'compensated.json')),
      read(join(child, 'degraded-availability.json')),
    ];
    for (const receipt of outcomeReceipts) {
      assert.equal(receipt.filesystemAuthority, 'new-current-filesystem');
      assert.equal(receipt.historicalFilesystemContinuity, 'unverified');
      assert.equal(receipt.currentVolumeUUID, FIXTURE_UUID);
      assert.deepEqual(receipt.currentFilesystemMapping, {
        historical: mapping.historical,
        current: mapping.current,
      });
    }
    assert.equal(phases.at(-1), 'guard-archived');
    assert.equal(s.f.locked(), false);
    assert.equal(fs.lstatSync(join(s.original, 'operation.lock')).isDirectory(), true);
    assert.equal(
      fs.lstatSync(
        join(s.f.stand, 'exact-recovery-compensations', 'adapter-export-1116-' + s.audit, 'operation.lock'),
      ).ino,
      guardInode,
      'same terminal guard inode is archived last, never removed/replaced',
    );
    const actions = s.calls.slice(executionOffset),
      starts = actions.filter(
        (args) =>
          args[0] === 'container' &&
          args[1] === 'start' &&
          [s.current.api.Id, s.current.web.Id].includes(args[2]),
      );
    assert.deepEqual(
      starts.map((args) => args[2]),
      [s.current.api.Id, s.current.web.Id],
    );
    assert.ok(phases.indexOf('fresh-equality') < phases.indexOf('expired-helper-retired'));
    assert.ok(phases.indexOf('after-api-equality') < phases.indexOf('web-start-submitted'));
    assert.equal(s.kernel.physicalExecs.length, 3);
    for (const proof of s.kernel.physicalExecs) {
      assert.equal(proof.status, 0);
      assert.equal(
        proof.bytes,
        Object.values(s.manifestSizes()).reduce((sum, n) => sum + n, 0),
      );
      assert.equal(proof.unclosed, 0);
    }
    const adopted = read(join(child, 'adoption.json'));
    assert.deepEqual(adopted.filesystemAuthority, check.authority.filesystemAuthority);
    assert.equal(adopted.review, check.summary.review);
    const helperTimings = ['fenced', 'before-api', 'after-api'].map((phase) => {
      const receipt = read(join(child, 'helper-' + phase + '-complete.json'));
      assert.equal(receipt.exit, 0);
      assert.equal(receipt.removed, true);
      assert.equal(receipt.namespaceVerified, true);
      assert.equal(receipt.budgetMs, 280000);
      assert.ok(receipt.elapsedMs <= 250000);

      return { phase, elapsedMs: receipt.elapsedMs, headroomMs: receipt.budgetMs - receipt.elapsedMs };
    });
    for (const name of rawNames) {
      assert.deepEqual(
        fs.readFileSync(join(s.original, name)),
        rawBefore[name],
        'historical raw receipt bytes stay unchanged',
      );
    }
    s.preserve();
    s.inspectPreserved();
    s.f.verifyStores();
    const expired = s.runtime.execute(AF1327_READY_PROGRAM);
    assert.equal(expired.status, 1);
    assert.match(expired.stderr, /Vulnerability DB bundle preflight failed/);
    t.diagnostic(
      JSON.stringify({
        kind: 'small-current-filesystem-coordinator',
        startedAt,
        finishedAt: new Date().toISOString(),
        sizes: s.manifestSizes(),
        phases,
        phaseTimes,
        helperTimings,
        totalHelperElapsedMs: helperTimings.reduce((sum, row) => sum + row.elapsedMs, 0),
        minimumHelperHeadroomMs: Math.min(...helperTimings.map((row) => row.headroomMs)),
        engineCalls: s.calls.length - offset,
        physicalProofs: 3,
        rawReceiptsUnchanged: true,
        historicalFilesystemContinuity: 'unverified',
        changedDevCoverage:
          'genuine unchanged historical raw receipts; dev-only synthetic current metadata epoch through actual production serializers/admission and real temp SQLite/OS lease; no claim of a real remount',
        deviceMapping: {
          historical: epoch.historical,
          current: epoch.current,
          fields: mapping.fields.length,
        },
        volumeTransportCalls: volumeCalls.map((row) => ({
          command: row.command,
          args:
            row.command === '/usr/bin/python3'
              ? ['-I', '-c', 'fixed-production-plist-parser', row.args.at(-1)]
              : row.args,
        })),
        disclosureReceipts: 3,
        finalResult: result,
        physicalExecutions: s.kernel.physicalExecs.map(
          ({ status, bytes, unclosed, stdoutBytes, programSha256 }) => ({
            status,
            bytes,
            unclosed,
            stdoutBytes,
            programSha256,
          }),
        ),
        finalHeapUsedBytes: process.memoryUsage().heapUsed,
        maxRSSKiB: process.resourceUsage().maxRSS,
        reviewTokenBindsUuid: true,
        reviewMismatchBoundary: 'after readonly runtime inspection, before lifecycle',
        originalActualSize58ReusedBySeparatePhysicalEquivalence: true,
      }),
    );
  },
);

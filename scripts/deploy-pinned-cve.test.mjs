import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { inspect } from 'node:util';
import test from 'node:test';
import {
  CURRENT_DB_POLICY,
  evaluateDbPolicy,
  operatorUsableUntil,
} from '../server/api/src/worker/cve-db-policy.mjs';
import { verifyPinnedDeploymentCve } from './deploy-pinned-cve.mjs';
import { publicImageCveConfig } from './public-image-stand-profile.mjs';

const UNVERIFIED = 'PREFENCE_CVE_UNVERIFIED';
const RECEIPT_INVALID = 'PREFENCE_CVE_RECEIPT_INVALID';
const BINDING_CHANGED = 'PREFENCE_CVE_BINDING_CHANGED';
const PUBLIC_MARKER = 'PUBLIC_FIXTURE_RAW_DETAILS';
const DB_SHA = 'd'.repeat(64);
const DAY = 86_400_000;
const RESERVE = 120_000;
const NOW = Date.parse('2026-03-16T00:00:00.000Z');

function fixture(t, { version = 2, usableUntil = NOW + 13.5 * DAY } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'PUBLIC-pinned-cve-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cve = publicImageCveConfig(
    root,
    {
      version: 1,
      release: 'db-releases/public-fixture',
      manifestDigest: `sha256:${'a'.repeat(64)}`,
      artifactSha256: 'b'.repeat(64),
      publicKeySha256: 'c'.repeat(64),
    },
    version,
  );
  const updatedAt = usableUntil - 14 * DAY;
  const db = {
    envelopeVersion: 1,
    signer: 'local-db-operator-v1',
    source: `ghcr.io/aquasecurity/trivy-db@${cve.manifestDigest}`,
    schemaVersion: 2,
    artifactSha256: cve.artifactSha256,
    metadataSha256: 'e'.repeat(64),
    dbSha256: DB_SHA,
    manifestDigest: cve.manifestDigest,
    updatedAt: new Date(updatedAt).toISOString(),
    downloadedAt: new Date(updatedAt + 1_000).toISOString(),
    nextUpdate: new Date(updatedAt + DAY).toISOString(),
  };
  const receipt = {
    kind: 'authenticated-release-usability-only',
    db,
    dbPolicy: evaluateDbPolicy(db, CURRENT_DB_POLICY, NOW),
    usableUntil: operatorUsableUntil(db),
    scannerChecked: false,
    admissionChecked: false,
  };
  fs.mkdirSync(cve.releaseHostDir, { recursive: true });
  const path = join(cve.releaseHostDir, 'descriptor.json');
  const writeDescriptor = (bytes = JSON.stringify(db)) =>
    fs.writeFileSync(path, bytes, { mode: 0o444, flag: 'wx' });
  writeDescriptor();

  // No key files, database, runtime or network: only the fake runner supplies a receipt.
  return { root, profile: { version, cve }, path, receipt, writeDescriptor };
}

function refuses(promise, code) {
  return assert.rejects(promise, (error) => {
    assert(error instanceof Error);
    assert.equal(error.code, code);
    assert.equal(error.message, code);
    assert.deepEqual(Object.keys(error), ['code']);
    assert.equal(error.cause, undefined);
    assert(!inspect(error).includes(PUBLIC_MARKER));

    return true;
  });
}

test('only an explicit null CVE binding skips without I/O or runner', async () => {
  let calls = 0;
  const run = () => {
    calls++;
  };
  assert.equal(await verifyPinnedDeploymentCve(undefined, { cve: null }, { run }), undefined);
  await refuses(verifyPinnedDeploymentCve(undefined, {}, { run }), UNVERIFIED);
  assert.equal(calls, 0);
});

test('passes exact profile paths and pins, with a clean environment and bounded timeout', async (t) => {
  t.mock.method(Date, 'now', () => NOW);
  for (const [version, timeout, expectedTimeout] of [
    [1, undefined, 120_000],
    [2, 500, 500],
    [2, 200_000, 120_000],
  ]) {
    const { root, profile, receipt } = fixture(t, { version });
    const { cve } = profile;
    const calls = [];
    const run = async (...args) => {
      calls.push(args);

      return JSON.stringify(receipt) + '\n';
    };
    assert.equal(await verifyPinnedDeploymentCve(root, profile, { timeout, run }), undefined);
    assert.deepEqual(calls, [
      [
        process.execPath,
        [
          '--import',
          join(root, 'server/api/node_modules/tsx/dist/loader.mjs'),
          join(root, 'scripts/verify-local-cve.mjs'),
          '--release-dir',
          cve.releaseHostDir,
          '--public-key',
          cve.publicKeyPath,
          '--public-key-sha256',
          cve.publicKeySha256,
          '--manifest',
          cve.manifestDigest,
          '--bundle',
          cve.artifactSha256,
          '--db',
          DB_SHA,
        ],
        {
          cwd: root,
          env: {
            PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin',
            LANG: 'C',
            TZ: 'UTC',
          },
          timeout: expectedTimeout,
        },
      ],
    ]);
  }
});

test('rejects invalid timeouts or pins without calling the runner', async (t) => {
  const { root, profile } = fixture(t);
  let calls = 0;
  const run = () => {
    calls++;
  };
  for (const timeout of [0, -1, 1.5, Infinity, NaN, '500']) {
    await refuses(verifyPinnedDeploymentCve(root, profile, { timeout, run }), UNVERIFIED);
  }
  await refuses(verifyPinnedDeploymentCve(root, profile, null), UNVERIFIED);
  for (const key of ['publicKeySha256', 'manifestDigest', 'artifactSha256']) {
    const altered = { ...profile, cve: { ...profile.cve, [key]: profile.cve[key] + '\n' } };
    await refuses(verifyPinnedDeploymentCve(root, altered, { run }), UNVERIFIED);
  }
  assert.equal(calls, 0);
});

test('verifier rejection (pins, signature, policy, timeout) is opaque and fails closed', async (t) => {
  const { root, profile } = fixture(t);
  const raw = Object.assign(new Error(PUBLIC_MARKER), {
    code: BINDING_CHANGED,
    stdout: PUBLIC_MARKER,
    stderr: PUBLIC_MARKER,
  });
  const hostile = {
    get code() {
      assert.fail('must not inspect child error');
    },
  };
  for (const run of [
    () => {
      throw raw;
    },
    async () => {
      throw PUBLIC_MARKER;
    },
    async () => {
      throw hostile;
    },
  ]) {
    await refuses(verifyPinnedDeploymentCve(root, profile, { run }), UNVERIFIED);
  }
});

test('receipt must be bounded and match digests, verifier result and current policy', async (t) => {
  const { root, profile, receipt } = fixture(t);
  const json = JSON.stringify(receipt);
  const outputs = [
    Buffer.from(json),
    '',
    `${PUBLIC_MARKER}\n${json}`,
    json.padEnd(65_537, ' '),
    ...['manifestDigest', 'artifactSha256', 'dbSha256'].map((key) =>
      JSON.stringify({ ...receipt, db: { ...receipt.db, [key]: PUBLIC_MARKER } }),
    ),
    ...[
      { kind: PUBLIC_MARKER },
      { scannerChecked: true },
      { admissionChecked: true },
      { dbPolicy: undefined },
      { dbPolicy: { ...receipt.dbPolicy, policy: PUBLIC_MARKER } },
      { dbPolicy: { ...receipt.dbPolicy, status: 'stale-but-usable' } },
      { usableUntil: undefined },
      { usableUntil: PUBLIC_MARKER },
      { usableUntil: new Date(NOW + 14 * DAY).toISOString() },
    ].map((fields) => JSON.stringify({ ...receipt, ...fields })),
  ];
  for (const output of outputs) {
    await refuses(verifyPinnedDeploymentCve(root, profile, { run: async () => output }), RECEIPT_INVALID);
  }
  t.mock.method(Date, 'now', () => NOW);
  assert.equal(
    await verifyPinnedDeploymentCve(root, profile, { run: async () => json.padEnd(65_536, ' ') }),
    undefined,
  );
});

test('requires a full two-minute reserve at return, not at launch', async (t) => {
  let now = NOW;
  t.mock.method(Date, 'now', () => now);
  const { root, profile, receipt } = fixture(t, { usableUntil: NOW + RESERVE + 5_000 });
  assert.equal(receipt.dbPolicy.status, 'stale-but-usable');
  for (const [elapsed, allowed] of [
    [5_000, true],
    [5_001, false],
    [RESERVE + 5_001, false],
  ]) {
    now = NOW;
    const result = verifyPinnedDeploymentCve(root, profile, {
      run: async () => {
        now += elapsed;

        return JSON.stringify(receipt);
      },
    });

    if (allowed) {
      assert.equal(await result, undefined);
    } else {
      await refuses(result, UNVERIFIED);
    }
  }
});

test('rejects a release that cannot remain usable for the requested lease window', async (t) => {
  t.mock.method(Date, 'now', () => NOW);
  const minimumUsableMs = 3_600_000;
  const { root, profile, receipt } = fixture(t, { usableUntil: NOW + minimumUsableMs - 1 });
  assert.equal(receipt.dbPolicy.status, 'stale-but-usable');
  const run = async () => JSON.stringify(receipt);
  await verifyPinnedDeploymentCve(root, profile, { run });
  await refuses(verifyPinnedDeploymentCve(root, profile, { run, minimumUsableMs }), UNVERIFIED);
  await verifyPinnedDeploymentCve(root, profile, { run, minimumUsableMs: minimumUsableMs - 1 });
});

test('unsafe descriptors fail before the verifier can run', async (t) => {
  const variants = {
    missing: () => {},
    empty: ({ writeDescriptor }) => writeDescriptor(''),
    oversize: ({ writeDescriptor }) => writeDescriptor(Buffer.alloc(4097)),
    malformed: ({ writeDescriptor }) => writeDescriptor(PUBLIC_MARKER),
    'missing dbSha256': ({ writeDescriptor }) => writeDescriptor('{}'),
    'invalid dbSha256': ({ writeDescriptor }) => writeDescriptor(JSON.stringify({ dbSha256: DB_SHA + '\n' })),
    writable: ({ path, writeDescriptor }) => {
      writeDescriptor();
      fs.chmodSync(path, 0o644);
    },
    directory: ({ path }) => fs.mkdirSync(path),
    symlink: ({ path, receipt }) => {
      const target = `${path}.PUBLIC`;
      fs.writeFileSync(target, JSON.stringify(receipt.db), { mode: 0o444 });
      fs.symlinkSync(target, path);
    },
    hardlink: ({ path, writeDescriptor }) => {
      writeDescriptor();
      fs.linkSync(path, `${path}.PUBLIC`);
    },
    'symlinked ancestor': ({ profile, writeDescriptor }) => {
      writeDescriptor();
      const parent = dirname(profile.cve.releaseHostDir);
      fs.renameSync(parent, `${parent}.PUBLIC`);
      fs.symlinkSync(`${parent}.PUBLIC`, parent);
    },
  };
  for (const [name, change] of Object.entries(variants)) {
    await t.test(name, async (t) => {
      const input = fixture(t);
      fs.unlinkSync(input.path);
      change(input);
      let calls = 0;
      await refuses(
        verifyPinnedDeploymentCve(input.root, input.profile, {
          run: async () => {
            calls++;
          },
        }),
        UNVERIFIED,
      );
      assert.equal(calls, 0);
    });
  }
});

test('descriptor or release replacement across the verifier call fails the binding fence', async (t) => {
  const variants = {
    'equal bytes, new inode': ({ path, writeDescriptor }) => {
      fs.renameSync(path, `${path}.PUBLIC`);
      writeDescriptor();
    },
    'in-place change': ({ path, receipt }) => {
      fs.chmodSync(path, 0o644);
      fs.writeFileSync(path, JSON.stringify({ ...receipt.db, dbSha256: 'f'.repeat(64) }));
      fs.chmodSync(path, 0o444);
    },
    'release path redirected': ({ profile }) => {
      const { releaseHostDir } = profile.cve;
      fs.renameSync(releaseHostDir, `${releaseHostDir}.PUBLIC`);
      fs.symlinkSync(`${releaseHostDir}.PUBLIC`, releaseHostDir);
    },
  };
  for (const [name, change] of Object.entries(variants)) {
    await t.test(name, async (t) => {
      const input = fixture(t);
      await refuses(
        verifyPinnedDeploymentCve(input.root, input.profile, {
          run: async () => {
            change(input);

            return JSON.stringify(input.receipt);
          },
        }),
        BINDING_CHANGED,
      );
    });
  }
});

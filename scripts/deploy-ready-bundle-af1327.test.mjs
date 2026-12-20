// Execute the unchanged1955-byte readiness program and real signed-bundle verifier.
// Only external kernel/mount/network evidence is virtualized; no app module or policy is replaced.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { AF1327_READY_PROGRAM, AF1327_READY_PROGRAM_SHA256 } from './deploy-af1327-observe-ready.mjs';
import { PUBLIC_READY_PROBE } from './refresh-public-cve.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DAY = 86400000;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const errorLine = /Error: Vulnerability DB bundle preflight failed/;
const stamp = (ns) =>
  new Date(Number(ns / 1000000000n) * 1000)
    .toISOString()
    .replace('.000Z', '.' + (ns % 1000000000n).toString().padStart(9, '0') + 'Z');

// A controlled external world, not a replacement preflight/chainReady/resource function.
const PRELOAD = String.raw`
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import net from 'node:net';
import cp from 'node:child_process';
import { EventEmitter } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import { basename } from 'node:path';
const native = { read: fs.readFileSync, write: fs.writeFileSync, open: fs.openSync,
  lstat: fs.lstatSync, statfs: fs.statfsSync, asyncOpen: fsp.open, asyncLstat: fsp.lstat };
const c = JSON.parse(native.read(process.env.AF1327_SIGNED_TEMP_CONFIG, 'utf8'));
const trace = { opens: [], network: [], subprocess: [], bundleClockReads: 0, virtualKernel: true };
const release = c.root + '/opt/release';
function mapped(value) {
  if (typeof value !== 'string') return value;
  if (value === '/opt' || value.startsWith('/opt/release') || value.startsWith('/opt/local-db-trust/')) return c.root + value;
  if (value === '/tmp/trivy/db' || value.startsWith('/tmp/trivy/db/')) return (c.badCache ? c.root + '/cache-copy/db' : release + '/db') + value.slice('/tmp/trivy/db'.length);
  if (value === '/tmp/trivy' || value.startsWith('/sys/fs/cgroup/') || value === '/data/worker.ready') return c.root + value;
  if (value.startsWith('/data/') || value.startsWith('/opt/') || value.startsWith('/tmp/trivy/')) throw Error('UNEXPECTED_RUNTIME_FILE');
  if (/(?:^|\/)\.local[^/]*(?:\/|$)|(?:^|\/)\.env(?:\.|$)/.test(value)) throw Error('PRIVATE_FILE_FORBIDDEN');
  return value;
}
function note(path) { if (typeof path === 'string' && path.startsWith('/opt/release/')) trace.opens.push(path); }
fs.readFileSync = (path, ...args) => native.read(mapped(path), ...args);
fs.openSync = (path, ...args) => { note(path); return native.open(mapped(path), ...args); };
fs.lstatSync = (path, ...args) => native.lstat(mapped(path), ...args);
fs.statfsSync = (path, ...args) => path === '/tmp/trivy'
  ? { ...native.statfs(mapped(path), ...args), type: 0x01021994, blocks: 2304 * 1024 ** 2 / 4096, bsize: 4096 }
  : native.statfs(mapped(path), ...args);
fsp.open = (path, ...args) => { note(path); return native.asyncOpen(mapped(path), ...args); };
fsp.lstat = (path, ...args) => native.asyncLstat(mapped(path), ...args);
const realNow = Date.now;
Date.now = () => {
  if (new Error().stack.includes('vuln-db-bundle.ts')) {
    const index = trace.bundleClockReads++;
    return c.clockTicks ? c.clockTicks[Math.min(index, c.clockTicks.length - 1)] : realNow();
  }
  return c.clockTicks ? c.clockTicks[0] : realNow();
};
native.write(c.root + '/data/worker.ready', String(c.clockTicks ? c.clockTicks[0] : realNow()));
function connect(options) {
  if (!options || ![['egress', 8080], ['1.1.1.1', 443]].some(([host, port]) => options.host === host && options.port === port)) throw Error('UNEXPECTED_NETWORK');
  trace.network.push({ host: options.host, port: options.port });
  const socket = new EventEmitter(); socket.destroy = () => socket;
  process.nextTick(() => socket.emit(options.host === 'egress' && c.chainReady ? 'connect' : 'error', Error('offline endpoint')));
  return socket;
}
net.connect = net.createConnection = connect;
net.Socket.prototype.connect = () => { throw Error('REAL_NETWORK_FORBIDDEN'); };
globalThis.fetch = () => { throw Error('REAL_FETCH_FORBIDDEN'); };
for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync']) {
  const original = cp[name];
  cp[name] = (file, ...args) => {
    if (basename(String(file)) !== 'esbuild') throw Error('UNEXPECTED_SUBPROCESS');
    trace.subprocess.push('esbuild'); return original(file, ...args);
  };
}
cp.exec = cp.execSync = () => { throw Error('SHELL_FORBIDDEN'); };
syncBuiltinESMExports();
process.on('exit', () => native.write(c.transcript, JSON.stringify(trace)));
`;

function fixture(t, { ageNs = 3600000000000n, downloadedAge = 1000, overdue = false } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'af1327-ready-signed-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const directory of [
    'opt/release/db',
    'opt/local-db-trust',
    'tmp/trivy',
    'sys/fs/cgroup',
    'data',
    'cache-copy/db',
  ]) {
    fs.mkdirSync(join(root, directory), { recursive: true, mode: 0o700 });
  }
  const write = (name, data) => fs.writeFileSync(join(root, name), data, { mode: 0o600 });
  const now = Date.now(),
    updatedNs = BigInt(now) * 1000000n - ageNs;
  const metadata = {
    Version: 2,
    NextUpdate: stamp(updatedNs + BigInt(overdue ? DAY : 2 * DAY) * 1000000n),
    UpdatedAt: stamp(updatedNs),
    DownloadedAt: stamp(BigInt(now - downloadedAge) * 1000000n),
  };
  const artifact = Buffer.from('SIGNED TEMP ENVELOPE ONLY; NOT A REAL CVE DATABASE');
  const db = Buffer.from('SIGNED TEMP DB BYTES; NO SQLITE OR TRIVY DATABASE IS OPENED');
  const metadataBytes = Buffer.from(JSON.stringify(metadata));
  const manifest = 'sha256:' + sha('synthetic-af1327-manifest');
  const descriptor = {
    envelopeVersion: 1,
    signer: 'local-db-operator-v1',
    source: 'ghcr.io/aquasecurity/trivy-db@' + manifest,
    schemaVersion: 2,
    artifactSha256: sha(artifact),
    metadataSha256: sha(metadataBytes),
    dbSha256: sha(db),
    manifestDigest: manifest,
    updatedAt: metadata.UpdatedAt,
    downloadedAt: metadata.DownloadedAt,
    nextUpdate: metadata.NextUpdate,
  };
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const descriptorBytes = Buffer.from(JSON.stringify(descriptor));
  write('opt/release/descriptor.json', descriptorBytes);
  write('opt/release/descriptor.sig', sign(null, descriptorBytes, privateKey));
  write('opt/release/bundle.bin', artifact);
  write('opt/release/db/trivy.db', db);
  write('opt/release/db/metadata.json', metadataBytes);
  write('opt/local-db-trust/public.pem', publicKey.export({ type: 'spki', format: 'pem' }));
  for (const [name, value] of Object.entries({
    'memory.max': '4294967296',
    'memory.swap.max': '0',
    'cpu.max': '100000 100000',
    'pids.max': '128',
  })) {
    write('sys/fs/cgroup/' + name, value);
  }
  for (const name of ['trivy.db', 'metadata.json']) {
    fs.copyFileSync(join(root, 'opt/release/db', name), join(root, 'cache-copy/db', name));
  }
  const preloader = join(root, 'preload.mjs');
  write('preload.mjs', PRELOAD);
  const trust = sha(publicKey.export({ type: 'spki', format: 'der' }));
  let executions = 0;
  const hashes = () =>
    ['descriptor.json', 'descriptor.sig', 'bundle.bin', 'db/trivy.db', 'db/metadata.json'].map((name) => ({
      name,
      digest: sha(fs.readFileSync(join(root, 'opt/release', name))),
    }));

  return {
    root,
    now,
    descriptor,
    metadata,
    hashes,
    execute({ clockTicks = null, chainReady = true, badCache = false } = {}) {
      const id = ++executions,
        config = join(root, 'config-' + id + '.json'),
        transcript = join(root, 'trace-' + id + '.json');
      const before = hashes();
      fs.writeFileSync(config, JSON.stringify({ root, clockTicks, chainReady, badCache, transcript }), {
        mode: 0o600,
      });
      const result = spawnSync(
        process.execPath,
        ['--import', preloader, '--import', 'tsx', '--input-type=module', '-e', AF1327_READY_PROGRAM],
        {
          cwd: join(ROOT, 'server/api'),
          env: {
            PATH: '/usr/bin:/bin',
            AF1327_SIGNED_TEMP_CONFIG: config,
            TSX_TSCONFIG_PATH: join(ROOT, 'server/api/tsconfig.json'),
            SCAN_VULN_ENABLED: 'true',
            SCAN_WORKER_READY_PATH: '/data/worker.ready',
            SCAN_LEDGER_PATH: '/data/ledger.sqlite',
            TRIVY_CACHE_DIR: '/tmp/trivy',
            SCAN_VULN_MANIFEST_DIGEST: manifest,
            SCAN_VULN_ARTIFACT_SHA256: descriptor.artifactSha256,
            LOCAL_CVE_TRUST_SHA256: trust,
          },
          encoding: 'utf8',
          timeout: 15000,
          maxBuffer: 65536,
        },
      );
      assert.equal(result.error, undefined, result.error?.message);
      assert.equal(result.signal, null);
      assert.deepEqual(hashes(), before, 'actual readiness never modifies signed fixture bytes');
      assert.ok(fs.existsSync(transcript), 'actual child preload ran and recorded its boundary');

      return { ...result, trace: JSON.parse(fs.readFileSync(transcript, 'utf8')) };
    },
  };
}

function assertReady(value, f) {
  assert.equal(value.status, 0, value.stderr);
  assert.equal(value.stderr, '');
  assert.deepEqual(JSON.parse(value.stdout), {
    ready: true,
    manifest: f.descriptor.manifestDigest,
    bundle: f.descriptor.artifactSha256,
    db: f.descriptor.dbSha256,
  });
  assert.equal(
    value.trace.bundleClockReads,
    2,
    'production preflight clocks before verification and after hashing',
  );
  assert.ok(
    value.trace.opens.includes('/opt/release/db/trivy.db'),
    'actual verifier hashes the signed temp DB bytes',
  );
}

function assertBundleFailure(value) {
  assert.equal(value.status, 1, value.stderr);
  assert.equal(value.stdout, '');
  assert.match(value.stderr, errorLine);
  assert.equal(value.stderr.includes('RESOURCE_CONTRACT'), false);
  assert.equal(value.stderr.includes('ERR_MODULE_NOT_FOUND'), false);
  assert.ok(
    value.trace.opens.includes('/opt/release/descriptor.sig'),
    'failure is after real trust/bundle entry, not a fake engine result',
  );
}

test('failed1955-byte program matches current production operations+CVE assembly, without a copied verifier', () => {
  const code = fs.readFileSync(join(ROOT, 'scripts/deploy-adapter.mjs'), 'utf8');
  const source = ts.createSourceFile(
    'deploy-adapter.mjs',
    code,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
  const find = (predicate) => {
    const hits = [];
    const visit = (node) => {
      if (predicate(node)) {
        hits.push(node);
      }

      ts.forEachChild(node, visit);
    };
    visit(source);
    assert.equal(hits.length, 1);

    return hits[0];
  };
  const worker = find((node) => ts.isVariableDeclaration(node) && node.name.getText(source) === 'worker')
    .initializer.whenTrue.text;
  const condition = find(
    (node) => ts.isVariableDeclaration(node) && node.name.getText(source) === 'CVE_READY_CONDITION',
  ).initializer.text;
  const assemble = find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === 'cveReadyProbe',
  ).getText(source);
  const cve = runInNewContext(
    '(' + assemble + ')()',
    { PUBLIC_READY_PROBE, CVE_READY_CONDITION: condition, need: (ok, code) => assert.ok(ok, code) },
    { timeout: 1000 },
  );
  assert.equal(worker + cve, AF1327_READY_PROGRAM);
  assert.equal(Buffer.byteLength(AF1327_READY_PROGRAM), 1955);
  assert.equal(sha(AF1327_READY_PROGRAM), AF1327_READY_PROGRAM_SHA256);
  assert.equal(
    AF1327_READY_PROGRAM.includes('now:'),
    false,
    'production assembly has no injected historical evaluation clock',
  );
});

test('actual assembly executes real imports/tsx and accepts a coherent signed fresh bundle at the real current clock', (t) => {
  const f = fixture(t);
  assertReady(f.execute(), f);
});

test('actual assembly accepts stale-but-usable data with overdue NextUpdate inside14days', (t) => {
  const f = fixture(t, { ageNs: BigInt(2 * DAY) * 1000000n, overdue: true });
  assertReady(f.execute(), f);
});

test('same signed bytes pass at exactly14days but fail one millisecond later; no metadata/signature rewrite', (t) => {
  const f = fixture(t, { ageNs: BigInt(14 * DAY) * 1000000n });
  const before = f.hashes();
  assertReady(f.execute({ clockTicks: [f.now] }), f);
  const failed = f.execute({ clockTicks: [f.now + 1] });
  assertBundleFailure(failed);
  assert.equal(failed.trace.bundleClockReads, 1, 'expiry rejects at the initial policy gate');
  assert.deepEqual(f.hashes(), before);
});

test('signed coherent14days+1ns metadata is rejected, not rounded down into acceptable data', (t) => {
  const f = fixture(t, { ageNs: BigInt(14 * DAY) * 1000000n + 1n });
  assertBundleFailure(f.execute({ clockTicks: [f.now] }));
});

test('a recently downloaded but15day-old signed release fails at the real current clock; download does not rejuvenate data', (t) => {
  const f = fixture(t, { ageNs: BigInt(15 * DAY) * 1000000n, downloadedAge: 0 });
  assertBundleFailure(f.execute());
});

test('actual assembly rechecks freshness after hashing and refuses a14day boundary crossed during verification', (t) => {
  const f = fixture(t, { ageNs: BigInt(14 * DAY) * 1000000n });
  const failed = f.execute({ clockTicks: [f.now, f.now + 1] });
  assertBundleFailure(failed);
  assert.equal(failed.trace.bundleClockReads, 2);
  assert.ok(failed.trace.opens.includes('/opt/release/bundle.bin'));
  assert.ok(
    failed.trace.opens.includes('/opt/release/db/trivy.db'),
    'the second gate rejects after actual signed-byte hashes',
  );
});

test('fresh metadata with an invalid signature yields the same generic bundle failure; actual message alone does not prove expiry', (t) => {
  const f = fixture(t);
  fs.writeFileSync(join(f.root, 'opt/release/descriptor.sig'), Buffer.alloc(64));
  const failed = f.execute();
  assertBundleFailure(failed);
  assert.equal(failed.trace.bundleClockReads, 1);
  assert.equal(failed.trace.opens.includes('/opt/release/db/trivy.db'), false);
});

test('fresh signed descriptor cannot bless mismatching artifact bytes', (t) => {
  const f = fixture(t);
  fs.appendFileSync(join(f.root, 'opt/release/bundle.bin'), 'tampered synthetic artifact');
  assertBundleFailure(f.execute());
});

test('fresh verified bundle still refuses a different cache inode rather than accepting matching content', (t) => {
  const f = fixture(t);
  const failed = f.execute({ badCache: true });
  assert.equal(failed.status, 1, failed.stderr);
  assert.equal(failed.stdout, '');
  assert.match(failed.stderr, /Error: cache/);
  assert.equal(failed.trace.bundleClockReads, 2);
});

test('chain-not-ready remains explicitly retryable and does not claim an expired bundle is ready or inspect it', (t) => {
  const f = fixture(t, { ageNs: BigInt(15 * DAY) * 1000000n });
  const value = f.execute({ chainReady: false });
  assert.equal(value.status, 0, value.stderr);
  assert.equal(value.stderr, '');
  assert.deepEqual(JSON.parse(value.stdout), { ready: false, reason: 'CHAIN_NOT_READY' });
  assert.deepEqual(value.trace.opens, []);
  assert.equal(value.trace.bundleClockReads, 0);
});

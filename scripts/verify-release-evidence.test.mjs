import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./verify-release-evidence.mjs', import.meta.url));
const MAX_BYTES = 16 * 1024;
const canary = 'private-input-canary';
const dbManifestDigest = `sha256:${'d'.repeat(64)}`;
const canonical = `${JSON.stringify({
  schemaVersion: 1,
  scope: 'saved',
  policyVersion: 'oci-release-v1',
  outcome: 'PASS',
  snapshots: {
    A: { digest: `sha256:${'a'.repeat(64)}`, platform: 'linux/amd64', dbManifestDigest },
    B: { digest: `sha256:${'b'.repeat(64)}`, platform: 'linux/amd64', dbManifestDigest },
  },
  rules: {
    cve: { ruleId: 'new-high-critical', outcome: 'PASS', facts: { addedHighCritical: 0 } },
    user: {
      ruleId: 'user-root-regression',
      outcome: 'PASS',
      facts: { before: 'NONZERO_UID', after: 'NONZERO_UID' },
    },
    coverage: {
      ruleId: 'required-coverage',
      outcome: 'PASS',
      facts: { cveComparable: true, sbomComparable: true, userComparable: true },
    },
  },
})}\n`;

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'verify-release-evidence-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, `${canary} evidence.json`);

  return {
    dir,
    path,
    write(bytes) {
      writeFileSync(path, bytes);

      return path;
    },
  };
}

function expectCli(args, code, body) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 5000 });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  assert.equal(result.status, code);
  // Node 23 emits this warning on the first native TypeScript import.
  const runtimeWarning =
    /^\(node:\d+\) ExperimentalWarning: Type Stripping is an experimental feature and might change at any time\r?\n\(Use `node --trace-warnings \.\.\.` to show where the warning was created\)\r?\n/;
  assert.equal(result.stderr.replace(runtimeWarning, ''), '');
  assert.equal(result.stdout, `${JSON.stringify(body)}\n`);
}

function expectError(args, code, error) {
  expectCli(args, code, { status: 'error', error });
}

test('canonical evidence reports its exact digest and distinguishes an absent from a matching reference', (t) => {
  const path = fixture(t).write(canonical);
  const hash = sha256(canonical);
  expectCli([path], 0, { status: 'canonical', sha256: hash, reference: 'reference not supplied' });
  expectCli([path, '--sha256', hash], 0, { status: 'canonical', sha256: hash, reference: 'matched' });
});

test('rejects a changed copy against the original reference without rewriting either file', (t) => {
  const original = fixture(t).write(canonical);
  const bytes = Buffer.from(canonical);
  bytes[bytes.indexOf('sha256:') + 'sha256:'.length] = 0x63;
  const copy = fixture(t).write(bytes);
  const reference = sha256(canonical);
  expectCli([original, '--sha256', reference], 0, {
    status: 'canonical',
    sha256: reference,
    reference: 'matched',
  });
  expectError([copy, '--sha256', reference], 1, 'sha256-mismatch');
  expectCli([copy], 0, { status: 'canonical', sha256: sha256(bytes), reference: 'reference not supplied' });
  assert.equal(readFileSync(original, 'utf8'), canonical);
  assert.deepEqual(readFileSync(copy), bytes);
});

test('a matching hash does not validate a PASS contradicted by required coverage', (t) => {
  const bytes = canonical.replace('"sbomComparable":true', '"sbomComparable":false');
  assert.notEqual(bytes, canonical);
  expectError([fixture(t).write(bytes), '--sha256', sha256(bytes)], 1, 'invalid-evidence');
});

test('a matching hash cannot rescue duplicate keys, reordered keys, or noncanonical whitespace', (t) => {
  const f = fixture(t);
  for (const bytes of [
    canonical.replace('"schemaVersion":1,', '"schemaVersion":1,"schemaVersion":1,'),
    canonical.replace('"schemaVersion":1,"scope":"saved"', '"scope":"saved","schemaVersion":1'),
    canonical.replace('"platform":"linux/amd64"', '"platform":"linux/amd64","platform":"linux/amd64"'),
    canonical.replace('"scope":"saved"', '"scope": "saved"'),
    canonical.replace(/\n$/, '\r\n'),
    canonical.slice(0, -1),
  ]) {
    assert.notEqual(bytes, canonical);
    expectError([f.write(bytes), '--sha256', sha256(bytes)], 1, 'non-canonical');
  }
});

test('rejects untrusted fields and values without exposing schema errors or input', (t) => {
  const f = fixture(t);
  for (const bytes of [
    `{"${canary}":"${canary}",${canonical.slice(1)}`,
    canonical.replace('"addedHighCritical":0', `"addedHighCritical":0,"url":"${canary}"`),
    canonical.replace('"scope":"saved"', `"scope":"${canary}"`),
    'null\n',
  ]) {
    expectError([f.write(bytes)], 1, 'invalid-evidence');
  }
});

test('rejects invalid arguments without reading the path or echoing arguments', (t) => {
  const { path } = fixture(t);
  const hash = 'a'.repeat(64);
  for (const args of [
    [],
    [''],
    ['--sha256', hash, path],
    [path, '--sha256'],
    [path, '--sha256', 'a'.repeat(63)],
    [path, '--sha256', hash.toUpperCase()],
    [path, '--sha256', `${hash}\n`],
    [path, '--sha256', `${hash.slice(1)}\n`],
    [path, '--sha256', `${hash.slice(1)}g`],
    [path, '--sha256', hash, '--sha256', hash],
    [path, `--sha256=${hash}`],
    [path, `--${canary}`, hash],
    [path, canary],
  ]) {
    expectError(args, 2, 'invalid-arguments');
  }
});

test('rejects missing paths and non-regular input without echoing paths', (t) => {
  const f = fixture(t);
  expectError([f.path], 2, 'file-unavailable');
  expectError([join(f.path, canary)], 2, 'file-unavailable');
  expectError([f.dir], 2, 'not-regular-file');
});

test('does not follow a symlink or block on a FIFO', { skip: process.platform === 'win32' }, (t) => {
  const f = fixture(t);
  const symlink = join(f.dir, 'link');
  symlinkSync(f.write('{}\n'), symlink);
  expectError([symlink], 2, 'not-regular-file');

  const fifo = join(f.dir, 'fifo');
  const created = spawnSync('mkfifo', [fifo], { timeout: 5000 });
  assert.ifError(created.error);
  assert.equal(created.status, 0);
  expectError([fifo], 2, 'not-regular-file');
});

test('allows 16 KiB through to parsing but rejects any extra byte', (t) => {
  const f = fixture(t);
  const bytes = Buffer.alloc(MAX_BYTES + 1, 0x20);
  expectError([f.write(bytes.subarray(0, MAX_BYTES))], 1, 'invalid-json');
  expectError([f.write(bytes)], 2, 'file-too-large');
});

test('rejects malformed JSON, BOM, and malformed UTF-8 without leaking parser input', (t) => {
  const f = fixture(t);
  for (const bytes of [
    '',
    `{"value":"${canary}",}\n`,
    '\uFEFF{}\n',
    Buffer.concat([Buffer.from(`{"${canary}":"`), Buffer.from([0xc3, 0x28]), Buffer.from('"}\n')]),
  ]) {
    expectError([f.write(bytes)], 1, 'invalid-json');
  }
});

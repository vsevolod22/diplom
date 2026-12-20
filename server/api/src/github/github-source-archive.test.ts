import assert from 'node:assert/strict';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { GitHubSourceArchiveError, readGitHubSourceArchive } from './github-source-archive.js';

const BLOCK = 512;
const MiB = 1024 ** 2;

function member(
  name: string,
  content: string | Buffer = '',
  { type = '0', prefix = '', link = '' } = {},
): Buffer {
  const bytes = Buffer.from(content);
  const header = Buffer.alloc(BLOCK);
  header.write(name, 0, 100);
  header.write('0000644\0', 100);
  header.write('0000000\0', 108);
  header.write('0000000\0', 116);
  header.write(`${bytes.length.toString(8).padStart(11, '0')}\0`, 124);
  header.write('00000000000\0', 136);
  header.fill(32, 148, 156);
  header.write(type, 156, 1);
  header.write(link, 157, 100);
  header.write('ustar\0', 257);
  header.write('00', 263);
  header.write(prefix, 345, 155);
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148);
  const padding = (BLOCK - (bytes.length % BLOCK)) % BLOCK;

  return Buffer.concat([header, bytes, Buffer.alloc(padding)]);
}

const root = member('project/', '', { type: '5' });

function tar(...entries: Buffer[]): Buffer {
  return Buffer.concat([...entries, Buffer.alloc(2 * BLOCK)]);
}

function paxRecord(key: string, value: string): string {
  const body = ` ${key}=${value}\n`;
  let length = Buffer.byteLength(body) + 1;
  while (length !== Buffer.byteLength(`${length}${body}`)) {
    length = Buffer.byteLength(`${length}${body}`);
  }

  return `${length}${body}`;
}

function assertRejected(compressed: Buffer, label?: string, expectedCommitSha?: string): void {
  assert.throws(
    () => readGitHubSourceArchive(compressed, expectedCommitSha),
    (error: unknown) =>
      error instanceof GitHubSourceArchiveError &&
      error.code === 'GITHUB_SOURCE_ARCHIVE_REJECTED' &&
      error.message === 'GitHub source archive rejected' &&
      error.cause === undefined,
    label,
  );
}

test('decodes an offline git archive with global commit metadata and local PAX paths', () => {
  // Produced by git archive --format=tar.gz --prefix=fixture-repo-1234567/ HEAD
  // from a synthetic commit containing three text files and two symlinks.
  const fixture = Buffer.from(
    'H4sIAAAAAAAAA+2YS27bMBCGte4pCGRth2+aKLwI0HTXTS8QUHzYRmVJkBhUV+o5erHS1k6S7TqgHSTit6EgCRgKP2fmH9Wq' +
      'e9kUVa6Kl61VxjZZfGCAc35cA8M1PKQZFBgTQSk+3keUIZxtbrCXEa+tV00I2VSVP/fepefDj/sgMAx0td/b0q+FYcwIwxV' +
      'nwnIJrXJMiJV2LFwj4pB12inivrz3nhPxcLvOvzZ20di6WiBMKOPiMXKMQz4IwU7n/+F6kP+EwoxF3sckM8//Sf1/Pj99' +
      '+/G83Js4Mfr6T0/rH2r9QH/GUVjjhD/PzPV/AN/7E5Cq+iwhhoSMxyaXRiq9QphCnQcLAHPtpCNcYhaKApbLWnVvNYiX/B' +
      '+GQ/+HIWE06+J/7piZ5z8iGBS78let/HbdNvqxvCtL3/lUed6Ryf5fVOVmcTgVcWL0/k9c4f8wh8Ev4tZacOsCNfP8n9S/' +
      '3VaNj3cArtcfCY5FhiP70EmS/hP6hz4QMUav/1XzH0NB/zT/3Z6T+mvl/v5Z+jZCjN7/nZn/yGj+48d6ESH2RWauv+3qUO' +
      'uBrsrWA1W2v20D1oDir8mVzQKqjXAQ5QatqJS5pdRBiRCxhhGlBRcOWYiIu+n8h9lo/mMIpfnvDiAqwXH2O9kI0kD4mfn' +
      'v/DfKqzfGuNj/ER/5/3D+Uv+/A4dRH7hdYUu1T/+AE4lEIpFIJD4//wACS4+nACgAAA==',
    'base64',
  );
  const expectedCommitSha = '7d55d7d6a657e690eaf5778cf590e13f1efcfa3f';
  assert.deepEqual(readGitHubSourceArchive(fixture, expectedCommitSha), {
    files: [
      { path: 'README.md', bytes: Buffer.from('# Fixture\n') },
      { path: 'src/café.ts', bytes: Buffer.from('export const answer = 42;\n') },
      { path: `src/${'n'.repeat(110)}.txt`, bytes: Buffer.from('long filename\n') },
    ],
    trackedFiles: 5,
    omittedFiles: 2,
    omissions: {
      nonRegular: 2,
      excludedDirectory: 0,
      unsupportedText: 0,
      perFileLimit: 0,
      totalTextLimit: 0,
    },
    missedChecks: { dependencies: false, secrets: false, configuration: false },
    missedCounts: { dependencies: 0, secrets: 0, configuration: 0 },
  });
});

test('requires a single matching global comment when the commit SHA is supplied', () => {
  const sha = '0123456789abcdef0123456789abcdef01234567';
  const comment = paxRecord('comment', sha);
  const global = (records: string) => member('pax_global_header', records, { type: 'g' });
  const file = member('project/file.txt', 'text');
  const matching = global(comment);
  const pinned = gzipSync(tar(matching, root, file));
  const unpinned = gzipSync(tar(root, file));

  assert.deepEqual(readGitHubSourceArchive(pinned, sha), readGitHubSourceArchive(unpinned));
  assertRejected(pinned, 'mismatched commit', 'a'.repeat(40));
  assertRejected(unpinned, 'missing global header', sha);
  assertRejected(gzipSync(tar(global(paxRecord('mtime', '0')), root, file)), 'missing comment', sha);
  assertRejected(gzipSync(tar(global(comment + comment), root, file)), 'duplicate comment', sha);
  assertRejected(gzipSync(tar(matching, matching, root, file)), 'duplicate global header', sha);
  assertRejected(gzipSync(tar(root, matching, file)), 'global comment after the root', sha);
  for (const invalidSha of ['', sha.slice(0, -1), sha.toUpperCase(), `${sha}\n`]) {
    assertRejected(pinned, 'invalid expected commit SHA', invalidSha);
  }
});

test('keeps only text bytes and counts omitted non-directory members', () => {
  const input = tar(
    root,
    member('project/src/', '', { type: '5' }),
    member('index.ts', '\uFEFF// Café\r\n', { prefix: 'project/src' }),
    member('project/src/build', 'an ordinary file\n'),
    member('project/src/binary.txt', Buffer.from([0, 65])),
    member('project/src/invalid.ts', Buffer.from([0xff])),
    member('project/node_modules/package/index.js', 'dependency'),
    member('project/assets/BUILD/bundle.js', 'output'),
    member('project/vendor/library/package.json', '{}'),
    member('project/link', '', { type: '2', link: 'src/index.ts' }),
    member('project/hardlink', '', { type: '1', link: 'project/src/index.ts' }),
    member('project/pipe', '', { type: '6' }),
  );
  assert.deepEqual(readGitHubSourceArchive(gzipSync(input)), {
    files: [
      { path: 'src/index.ts', bytes: Buffer.from('\uFEFF// Café\r\n') },
      { path: 'src/build', bytes: Buffer.from('an ordinary file\n') },
    ],
    trackedFiles: 10,
    omittedFiles: 8,
    omissions: {
      nonRegular: 3,
      excludedDirectory: 3,
      unsupportedText: 2,
      perFileLimit: 0,
      totalTextLimit: 0,
    },
    missedChecks: { dependencies: false, secrets: true, configuration: false },
    missedCounts: { dependencies: 0, secrets: 2, configuration: 0 },
  });
});

test('tracks both text limits and fits more complete files within the same total byte budget', () => {
  const textLimit = 256 * 1024;
  const chunk = Buffer.alloc(textLimit, 'a');
  const input = tar(
    root,
    member('project/oversized.txt', Buffer.alloc(textLimit + 1, 'a')),
    ...Array.from({ length: 63 }, (_, index) => member(`project/${index}.txt`, chunk)),
    member('project/almost.txt', chunk.subarray(2)),
    member('project/small.txt', 'abc'),
    member('project/smaller.txt', 'ab'),
    member('project/empty.txt'),
    member('project/smallest.txt', 'a'),
  );
  const result = readGitHubSourceArchive(gzipSync(input));
  assert.equal(result.trackedFiles, 69);
  assert.equal(result.omittedFiles, 2);
  assert.deepEqual(result.omissions, {
    nonRegular: 0,
    excludedDirectory: 0,
    unsupportedText: 0,
    perFileLimit: 1,
    totalTextLimit: 1,
  });
  assert.deepEqual(result.missedChecks, { dependencies: false, secrets: true, configuration: false });
  assert.equal(
    result.files.reduce((sum, file) => sum + file.bytes.length, 0),
    63 * textLimit + 4,
  );
  assert.deepEqual(
    result.files.slice(-4).map((file) => file.path),
    ['small.txt', 'smaller.txt', 'empty.txt', 'smallest.txt'],
  );
});

test('prioritizes scanner lockfiles, configs, and credential files over earlier ordinary text', () => {
  const text = Buffer.alloc(256 * 1024, 'a');
  const pnpmLock = Buffer.alloc(488 * 1024, ' ');
  pnpmLock.write("lockfileVersion: '9.0'\n");
  const npmLock = Buffer.alloc(2 * MiB, ' ');
  npmLock.write('{"lockfileVersion":3}\n');
  const locks = [
    { path: 'apps/web/pnpm-lock.yaml', bytes: pnpmLock },
    { path: 'package-lock.json', bytes: npmLock },
    { path: 'apps/site/yarn.lock', bytes: Buffer.alloc(257 * 1024, ' ') },
    { path: 'apps/cli/bun.lock', bytes: Buffer.alloc(257 * 1024, ' ') },
  ];
  const priorityFiles = [
    ...locks,
    { path: 'service/Dockerfile', bytes: Buffer.from('FROM scratch\nUSER root\n') },
    { path: 'service/.env', bytes: Buffer.from('PORT=8000\n') },
  ];
  const input = tar(
    root,
    ...Array.from({ length: 64 }, (_, index) => member(`project/${index}.txt`, text)),
    ...priorityFiles.map(({ path, bytes }) => member(`project/${path}`, bytes)),
    member('project/large/package-lock.json', Buffer.alloc(2 * MiB + 1, ' ')),
    member('project/node_modules/pkg/pnpm-lock.yaml', pnpmLock),
    member('project/binary.dat', Buffer.alloc(256 * 1024)),
  );
  const result = readGitHubSourceArchive(gzipSync(input));
  const priorityBytes = priorityFiles.reduce((sum, file) => sum + file.bytes.length, 0);
  const retainedOrdinary = Math.floor((16 * MiB - priorityBytes) / text.length);

  assert.deepEqual(result.files.slice(-priorityFiles.length), priorityFiles);
  assert.equal(result.files.length, retainedOrdinary + priorityFiles.length);
  assert.equal(result.trackedFiles, 64 + priorityFiles.length + 3);
  assert.equal(result.omittedFiles, 64 - retainedOrdinary + 3);
  assert.deepEqual(result.omissions, {
    nonRegular: 0,
    excludedDirectory: 1,
    unsupportedText: 1,
    perFileLimit: 1,
    totalTextLimit: 64 - retainedOrdinary,
  });
  assert.deepEqual(result.missedChecks, { dependencies: true, secrets: true, configuration: false });
  assert.equal(result.files[0]?.path, '0.txt');
});

test('prioritizes inspectable text ahead of config files too large for either static check', () => {
  const content = Buffer.alloc(256 * 1024, ' ');
  const input = tar(
    root,
    ...Array.from({ length: 64 }, (_, index) => member(`project/${index}/Dockerfile`, content)),
    member('project/.env', 'PORT=3000\n'),
  );
  const result = readGitHubSourceArchive(gzipSync(input));
  assert.ok(result.files.some((file) => file.path === '.env'));
  assert.equal(result.omissions.totalTextLimit, 1);
  assert.deepEqual(result.missedChecks, { dependencies: false, secrets: true, configuration: true });
});

test('rejects invalid effective paths, duplicate entries and conflicting parents', () => {
  for (const name of [
    'other/file.txt',
    '/project/file.txt',
    'project/../file.txt',
    'project/./file.txt',
    'project//file.txt',
    'project/dir\\file.txt',
    'project/C:/file.txt',
    'project/control\tname.txt',
    'project/bidi\u202ename.txt',
    'project/file.txt/',
  ]) {
    assertRejected(gzipSync(tar(root, member(name, 'text'))), JSON.stringify(name));
  }

  const nested = member('project/dir/file.txt', 'text');
  const duplicate = member('pax_local_header', paxRecord('path', 'project/dir/file.txt'), { type: 'x' });
  assertRejected(gzipSync(tar(nested)), 'missing directory root');
  assertRejected(gzipSync(tar(root, member('other/', '', { type: '5' }))), 'second directory root');
  assertRejected(gzipSync(tar(root, nested, nested)), 'duplicate member');
  assertRejected(gzipSync(tar(root, nested, duplicate, member('placeholder.data'))), 'duplicate PAX path');
  assertRejected(gzipSync(tar(root, nested, member('project/dir', 'text'))), 'non-directory parent');
  assertRejected(
    gzipSync(tar(root, member('project/dir/', '', { type: '5' }), member('project/dir', 'text'))),
    'directory/file collision',
  );
});

test('rejects malformed or unsupported extensions and unsafe PAX overrides', () => {
  const target = member('project/text.txt', 'text');
  for (const record of [
    paxRecord('path', 'project/../file.txt'),
    paxRecord('path', 'other/file.txt'),
    paxRecord('path', `project/${'a'.repeat(505)}`),
    paxRecord('path', `project/${'a/'.repeat(64)}file.txt`),
    paxRecord('path', 'project/a') + paxRecord('path', 'project/b'),
    paxRecord('size', '4'),
    paxRecord('linkpath', 'project/other.txt'),
    '999 path=project/truncated.txt\n',
  ]) {
    const extension = member('pax_local_header', record, { type: 'x' });
    assertRejected(gzipSync(tar(root, extension, target)));
  }
  const global = member('pax_global_header', paxRecord('path', 'project/a'), { type: 'g' });
  const local = member('pax_local_header', paxRecord('path', 'project/a'), { type: 'x' });
  assertRejected(gzipSync(tar(global, root, target)), 'global path override');
  assertRejected(gzipSync(tar(root, local)), 'unconsumed local extension');
  assertRejected(gzipSync(tar(root, member('project/unsupported', '', { type: 'S' }))), 'unsupported type');
});

test('requires a valid single gzip member and complete tar framing', () => {
  const file = member('project/file.txt', 'a');
  const archive = tar(root, file);
  const gzip = gzipSync(archive);
  const badCrc = Buffer.from(gzip);
  badCrc[badCrc.length - 8] ^= 1;
  const badSize = Buffer.from(gzip);
  badSize.writeUInt32LE(3 * BLOCK, badSize.length - 4);
  const badChecksum = Buffer.from(archive);
  badChecksum[0] ^= 1;
  const badPadding = Buffer.from(archive);
  badPadding[2 * BLOCK + 1] = 1;

  const header = Buffer.from(gzip.subarray(0, 10));
  header[3] = 8;
  const withName = (name: string) => Buffer.concat([header, Buffer.from(`${name}\0`), gzip.subarray(10)]);
  assert.deepEqual(readGitHubSourceArchive(withName('source.tar')), readGitHubSourceArchive(gzip));

  for (const bytes of [
    badCrc,
    badSize,
    gzip.subarray(0, -1),
    Buffer.concat([gzip, Buffer.from([0])]),
    Buffer.concat([gzip, gzip]),
    withName('a'.repeat(513)),
    gzipSync(badChecksum),
    gzipSync(badPadding),
    gzipSync(archive.subarray(0, -BLOCK)),
    gzipSync(Buffer.concat([archive, file])),
  ]) {
    assertRejected(bytes);
  }
});

test('enforces compressed, expanded and member limits independently of retained text', () => {
  const expandedOverLimit = Buffer.alloc(96 * MiB + BLOCK);
  root.copy(expandedOverLimit);
  assertRejected(gzipSync(expandedOverLimit.subarray(0, 32 * MiB), { level: 0 }), 'compressed limit');
  assert.equal(
    readGitHubSourceArchive(gzipSync(expandedOverLimit.subarray(0, 32 * MiB + BLOCK))).trackedFiles,
    0,
  );
  assertRejected(gzipSync(expandedOverLimit), 'expanded limit');

  const entries = Array.from({ length: 10_000 }, (_, index) =>
    member(`project/${index}/`, '', { type: '5' }),
  );
  assertRejected(gzipSync(tar(root, ...entries)), 'member limit');
});

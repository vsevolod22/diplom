import assert from 'node:assert/strict';
import { mkdtemp, rm, symlink, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { MAX_ARCHIVE_BYTES } from './contract.js';
import { readArchive } from './reader.js';
import { checksum, hex, tar, type RecordSpec } from './test-tar.js';

const dir = await mkdtemp(join(tmpdir(), 'image-reader-'));
after(() => rm(dir, { recursive: true, force: true }));
let serial = 0;
const id = (bytes: Buffer) => `sha256:${hex(bytes)}`;
const blob = (bytes: Buffer) => `blobs/sha256/${hex(bytes)}`;
const json = (value: unknown) => Buffer.from(JSON.stringify(value));

function config(layers: Buffer[]) {
  return json({
    os: 'linux',
    architecture: 'amd64',
    config: { User: '1000:1000', Healthcheck: { Test: ['CMD-SHELL', 'true'] } },
    rootfs: { type: 'layers', diff_ids: layers.map(id) },
  });
}

function legacy(layers: Buffer[], conf = config(layers), encoded = layers) {
  const Config = `${hex(conf)}.json`;
  const Layers = encoded.map((_, i) => `${i}/layer.tar`);

  return tar(
    ['manifest.json', json([{ Config, Layers }])],
    [Config, conf],
    ...encoded.map((body, i): RecordSpec => [Layers[i], body]),
  );
}

function desktop(mode: 'both' | 'oci' | 'docker' = 'both') {
  const layer = tar(
    ['etc/os-release', 'ID=alpine\nVERSION_ID="3.20.10"'],
    ['lib/apk/db/installed', 'P:busybox\nV:1.37.0-r0\n\nP:ssl\nV:3.2.1\n'],
  );
  const conf = config([layer]);
  const compressed = gzipSync(layer);
  function desc(body: Buffer, suffix: string) {
    return { digest: id(body), size: body.length, mediaType: `application/vnd.oci.image.${suffix}` };
  }

  const manifest = json({
    schemaVersion: 2,
    config: desc(conf, 'config.v1+json'),
    layers: [desc(compressed, 'layer.v1.tar+gzip')],
  });
  const attestation = json({ schemaVersion: 2, layers: [{ mediaType: 'application/vnd.in-toto+json' }] });
  const index = json({
    schemaVersion: 2,
    manifests: [
      desc(Buffer.from('absent platform'), 'manifest.v1+json'),
      { ...desc(manifest, 'manifest.v1+json'), platform: { os: 'linux', architecture: 'amd64' } },
      {
        ...desc(attestation, 'manifest.v1+json'),
        annotations: { 'vnd.docker.reference.type': 'attestation-manifest' },
      },
    ],
  });
  const records: RecordSpec[] = [
    [blob(conf), conf],
    [blob(compressed), compressed],
  ];

  if (mode !== 'docker') {
    records.push(
      ['oci-layout', json({ imageLayoutVersion: '1.0.0' })],
      ['index.json', json({ schemaVersion: 2, manifests: [desc(index, 'index.v1+json')] })],
      [blob(index), index],
      [blob(manifest), manifest],
      [blob(attestation), attestation],
    );
  }

  if (mode !== 'oci') {
    records.push(['manifest.json', json([{ Config: blob(conf), Layers: [blob(compressed)] }])]);
  }

  return { records, conf, compressed, layer };
}

async function load(data: Buffer) {
  const path = join(dir, String(++serial));
  await writeFile(path, data);

  return readArchive(path, new AbortController().signal);
}

async function rejected(...archives: Buffer[]) {
  for (const archive of archives) {
    await assert.rejects(load(archive), { message: 'Invalid or unsupported image archive' });
  }
}

test('Docker Desktop, sparse OCI index with attestations and plain Docker blobs agree', async () => {
  for (const mode of ['both', 'oci', 'docker'] as const) {
    const { records, conf, layer } = desktop(mode);
    const image = await load(tar(...records));
    assert.equal(image.imageId, id(conf));
    assert.equal(image.platform, 'linux/amd64');
    assert.equal(image.user, '1000:1000');
    assert.equal(image.healthcheck, true);
    assert.deepEqual(image.layers, [{ size: layer.length, files: 2, wastedBytes: 0 }]);
    assert.deepEqual(image.os, { id: 'alpine', version: '3.20.10' });
    assert.deepEqual(image.packages, [
      { type: 'apk', name: 'busybox', version: '1.37.0-r0' },
      { type: 'apk', name: 'ssl', version: '3.2.1' },
    ]);
  }
});

test('legacy raw + gzip: whiteouts operate on lower layers, paths and metadata reflect final state', async () => {
  const base = tar(
    ['.', '', '5'],
    ['d/', '', '5'],
    ['d/old', 'old'],
    ['d/sub/a', 'lower'],
    ['remove/child', 'gone'],
    ['file', 'before'],
    ['keep', 'untouched'],
    ['lib/apk/db/installed', 'P:obsolete\nV:1'],
    ['usr/lib/os-release', "ID='debian'\nVERSION_ID=13\n"],
    ['etc/os-release', '', '2', '../usr/lib/os-release'],
  );
  const top = tar(
    ['d/new', '-----BEGIN OPENSSH PRIVATE KEY-----\nSENSITIVE', '0', '', 0o4755],
    ['d/.wh..wh..opq'],
    ['.wh.remove'],
    ['./file', 'after'],
    ['lib/apk/db/.wh.installed'],
    [
      'var/lib/dpkg/status',
      'Package: old\nStatus: deinstall ok config-files\nVersion: 1\n\nPackage: app\nStatus: install ok installed\nVersion: 1:2.0-1',
    ],
  );
  const image = await load(legacy([base, top], undefined, [base, gzipSync(top)]));
  const entries = new Map(image.entries.map((entry) => [entry.path, entry]));
  assert.deepEqual([...entries.keys()].sort(), [
    'd',
    'd/new',
    'etc/os-release',
    'file',
    'keep',
    'usr/lib/os-release',
    'var/lib/dpkg/status',
  ]);
  assert.equal(entries.get('d/new')?.privateKey, true);
  assert.equal(entries.get('d/new')?.mode, 0o4755);
  assert.equal(entries.get('file')?.layer, 1);
  assert.equal(entries.get('keep')?.layer, 0);
  assert.equal(entries.get('etc/os-release')?.type, 'link');
  assert.equal(JSON.stringify(image).includes('SENSITIVE'), false);
  assert.deepEqual(image.os, { id: 'debian', version: '13' });
  assert.deepEqual(image.packages, [{ type: 'deb', name: 'app', version: '1:2.0-1' }]);
  assert.equal(image.layers[0].wastedBytes, 3 + 5 + 4 + 6 + 'P:obsolete\nV:1'.length);
  assert.equal(image.layers[1].wastedBytes, 0);
});

test('hard links share mode, private key status and original bytes until the last unlink', async () => {
  const secret = '-----BEGIN RSA PRIVATE KEY-----';
  const base = tar(['a', secret, '0', '', 0o600], ['b', '', '1', 'a']);
  const remove = tar(['.wh.a']);
  const image = await load(legacy([base, remove]));
  assert.deepEqual(image.entries, [
    { path: 'b', mode: 0o600, layer: 0, size: secret.length, type: 'file', privateKey: true },
  ]);
  assert.equal(image.layers[0].wastedBytes, 0);
  const last = await load(legacy([base, remove, tar(['b', 'new'])]));
  assert.equal(last.layers[0].wastedBytes, secret.length);
  await rejected(
    legacy([
      tar(
        ['lib/apk/db/installed', Buffer.alloc(65537, 10)],
        ['etc/os-release', '', '1', 'lib/apk/db/installed'],
      ),
    ]),
  );
});

function pax(value: string) {
  let length = value.length + 3;
  while (`${length} ${value}\n`.length !== length) {
    length++;
  }

  return `${length} ${value}\n`;
}

test('PAX and GNU names survive chunk boundaries; conflicting overrides fail', async () => {
  const path = `dir/${'x'.repeat(160)}`;
  const image = await load(
    legacy([
      tar(
        ['large', Buffer.alloc(131072)],
        ['PaxHeaders/f', pax(`path=${path}`), 'x'],
        ['f', 'hello'],
        ['././@LongLink', `${path}2\0`, 'L'],
        ['g', 'world'],
      ),
    ]),
  );
  assert.deepEqual(
    image.entries.map((entry) => entry.path),
    ['large', path, `${path}2`],
  );
  await rejected(
    ...[
      tar(['x', pax('path=../bad'), 'x'], ['a']),
      tar(['x', pax('path=a') + pax('path=b'), 'x'], ['a']),
      tar(['x', pax('size=99'), 'x'], ['a']),
      tar(['x', 'abc\0', 'L'], ['y', pax('path=a'), 'x'], ['a']),
      tar(['x', pax('path=a'), 'x']),
    ].map((layer) => legacy([layer])),
  );
});

test('rejects invalid paths, symlink pivots, special files, duplicates and ambiguous directories', async () => {
  const invalid = [
    ...['/etc/file', 'a/../b', 'a//b', './C:/a', 'a\\b', 'a\nb', 'a/./b'].map((path) => tar([path])),
    tar(['a'], ['./a']),
    tar(['a/', '', '5'], ['a']),
    tar(['a', '', '3']),
    tar(['a', 'data', '5']),
    tar(['.wh.a', 'data']),
    tar(['a', '', '1', '../b']),
    tar(['a', '', '1', 'b']),
    tar(['a', '', '2', '/etc'], ['a/b']),
    tar(['a/b'], ['a']),
    tar(['a/b/', '', '5'], ['a']),
  ];
  await rejected(
    ...invalid.map((layer) => legacy([layer])),
    tar(['../bad'], ['manifest.json', '[]']),
    tar(['manifest.json', '', '2', '/etc/passwd']),
    legacy([tar(['etc', '', '2', '/root']), tar(['etc/file', 'unexpected'])]),
  );
});

test('rejects corrupt checksums, nonzero padding, omitted terminators, hidden data and gzip corruption', async () => {
  const layer = tar(['file', 'contents']);
  const badHeader = Buffer.from(layer);
  badHeader[0] ^= 1;
  const badPadding = Buffer.from(layer);
  badPadding[600] = 1;
  const corrupt = gzipSync(layer);
  corrupt[corrupt.length - 8] ^= 1;
  const archive = legacy([layer]);
  await rejected(
    legacy([badHeader]),
    legacy([badPadding]),
    legacy([layer.subarray(0, -512)]),
    legacy([Buffer.concat([layer, layer])]),
    legacy([layer], undefined, [corrupt]),
    legacy([layer], undefined, [Buffer.concat([gzipSync(layer), Buffer.from([0, 1])])]),
    legacy([badHeader], undefined, [gzipSync(badHeader)]),
    archive.subarray(0, -512),
    Buffer.concat([archive, archive]),
  );
});

test('verifies config identity, diff IDs, blob digests and agreement of image selectors', async () => {
  const { records, conf, layer, compressed } = desktop();
  const docker = records.at(-1)!;
  const item = { Config: blob(conf), Layers: [blob(compressed)] };
  const mismatch = gzipSync(layer, { level: 1 });
  const configText = conf.toString();
  await rejected(
    legacy([layer], config([])),
    legacy([layer], config([tar(['other'])])),
    legacy([layer], Buffer.from(configText.replace('"User"', '"User":"root","\\u0055ser"'))),
    legacy([layer], Buffer.from(configText.replace('"User"', '"user":"root","User"'))),
    legacy([layer], Buffer.from(configText.replace('"User":"1000:1000"', '"User":7'))),
    tar(...records, docker),
    tar(...records.slice(0, -1), ['manifest.json', json([item, item])]),
    tar([blob(conf), Buffer.concat([conf, Buffer.from(' ')])], ...records.slice(1)),
    tar(records[0], [blob(compressed), mismatch], docker),
    tar(
      ...records.slice(0, -1),
      ['manifest.json', json([{ ...item, Layers: [blob(mismatch)] }])],
      [blob(mismatch), mismatch],
    ),
    tar(...records.slice(0, -1), ['manifest.json', json([{ ...item, Config: '../config.json' }])]),
    tar(records[0], records[1], [
      'manifest.json',
      json([{ ...item, Layers: Array(129).fill(blob(compressed)) }]),
    ]),
  );
});

test('bounds archive size, header count, inflated padding and declared sizes; refuses symlinks and aborts', async () => {
  const path = join(dir, 'sparse.tar');
  await writeFile(path, legacy([tar(['a'])]));
  await symlink(path, `${path}.link`);
  await assert.rejects(readArchive(`${path}.link`, new AbortController().signal));
  await assert.rejects(readArchive(path, AbortSignal.abort()), { name: 'AbortError' });
  await truncate(path, MAX_ARCHIVE_BYTES + 512);
  await assert.rejects(readArchive(path, new AbortController().signal));
  const huge = tar(['file']);
  huge.write('77777777777', 124);
  checksum(huge);
  const zeros = Buffer.alloc(2 * 1024 ** 2);
  const many = Array.from({ length: 4097 }, (_, i): RecordSpec => [`dir-${i}`, '', '5']);
  const { records } = desktop();
  await rejected(legacy([huge]), legacy([zeros], undefined, [gzipSync(zeros)]), tar(...many, ...records));
});

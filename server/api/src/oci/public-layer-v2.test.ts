import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { constants, gzipSync, zstdCompressSync, zstdDecompressSync } from 'node:zlib';
import { decodePublicLayer } from './public-layer-decoder.js';
import { inflateLayer, prepareBoundedImageArchive } from './bounded-image-archive.js';
import { PUBLIC_IMAGE_PROFILE, PUBLIC_IMAGE_LIMITS as L } from './public-image-policy.js';
import { imageFailureDetail } from './image-failure.js';
import { fixture, sha, tar } from './public-image.test-fixtures.js';

// Independently encoded RFC 8878 ordinary frame: no content size/dictionary/checksum,
// one raw block. Window descriptor 136 is exactly 2**27 bytes (128 MiB).
function rawFrame(bytes: Buffer, window = 136) {
  const block = Buffer.alloc(3);
  block.writeUIntLE(bytes.length * 8 + 1, 0, 3);

  return Buffer.concat([Buffer.from([0x28, 0xb5, 0x2f, 0xfd, 0, window]), block, bytes]);
}

async function temporary(run: (root: string) => Promise<void>) {
  const root = await mkdtemp(`${tmpdir()}/dip-codec-v2-`);
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('native zstd decodes full compressed/checksummed and independent raw frames at window 128 MiB', async () => {
  await temporary(async (root) => {
    const bytes = tar('usr/share/repeated', Buffer.from('independent fixture '.repeat(2000)));
    const inputs = [
      rawFrame(bytes),
      zstdCompressSync(bytes),
      zstdCompressSync(bytes, {
        params: { [constants.ZSTD_c_checksumFlag]: 1 },
      }),
    ];
    for (const [i, input] of inputs.entries()) {
      assert.deepEqual(zstdDecompressSync(input), bytes, 'independent native decoder accepts fixture');
      await writeFile(`${root}/${i}.zst`, input);
      const result = await decodePublicLayer(
        `${root}/${i}.zst`,
        `${root}/${i}.tar`,
        { bytes: 0, entries: 0, paxRecords: 0 },
        'zstd',
      );
      assert.deepEqual(result, { diffId: sha(bytes), bytes: bytes.length });
      assert.deepEqual(await readFile(`${root}/${i}.tar`), bytes);
      assert.equal((await stat(`${root}/${i}.tar`)).mode & 0o777, 0o600);
    }
  });
});

test('zstd refuses dictionary IDs, oversized windows, skippable/concat/trailing frames and all truncation points', async () => {
  await temporary(async (root) => {
    const bytes = tar(),
      frame = rawFrame(bytes);
    const dictionary = Buffer.from(frame);
    dictionary[4] = 1;
    const tooWide = rawFrame(bytes, 137); // 144 MiB, immediately above allowed window.
    const reserved = Buffer.from(frame);
    reserved[4] = 8;
    const skippable = Buffer.from([0x50, 0x2a, 0x4d, 0x18, 0, 0, 0, 0]);
    const checksummed = zstdCompressSync(bytes, { params: { [constants.ZSTD_c_checksumFlag]: 1 } });
    const badChecksum = Buffer.from(checksummed);
    badChecksum[badChecksum.length - 1] ^= 1;
    const inputs = [
      dictionary,
      tooWide,
      reserved,
      skippable,
      Buffer.concat([skippable, frame]),
      Buffer.concat([frame, skippable]),
      Buffer.concat([frame, frame]),
      Buffer.concat([frame, Buffer.from([0])]),
      badChecksum,
      ...[0, 1, 4, 5, 6, 7, 8, frame.length - 1].map((length) => frame.subarray(0, length)),
      ...[1, 2, 3, 4].map((missing) => checksummed.subarray(0, -missing)),
    ];
    for (const [i, input] of inputs.entries()) {
      await writeFile(`${root}/${i}`, input);
      await assert.rejects(
        decodePublicLayer(
          `${root}/${i}`,
          `${root}/${i}.tar`,
          { bytes: 0, entries: 0, paxRecords: 0 },
          'zstd',
        ),
        (error) => error instanceof Error && error.message === 'Image archive rejected',
      );
    }
  });
});

test('zstd native content-size integrity and compressed bombs cannot bypass declared or aggregate expanded caps', async () => {
  await temporary(async (root) => {
    const bytes = tar();
    // Single segment + 4-byte content size, deliberately contradicts the raw block.
    const header = Buffer.alloc(9);
    header.set([0x28, 0xb5, 0x2f, 0xfd, 0xa0]);
    header.writeUInt32LE(bytes.length + 1, 5);
    const mismatch = Buffer.concat([header, rawFrame(bytes).subarray(6)]);
    const oversized = Buffer.from(header);
    oversized.writeUInt32LE(L.expandedLayer + 1, 5);
    for (const [i, input] of [mismatch, oversized].entries()) {
      await writeFile(`${root}/bad${i}`, input);
      await assert.rejects(
        decodePublicLayer(
          `${root}/bad${i}`,
          `${root}/out${i}`,
          { bytes: 0, entries: 0, paxRecords: 0 },
          'zstd',
        ),
      );
    }
    // A real RLE block expands 1 byte to 128 KiB without a content-size field.
    const block = Buffer.alloc(3);
    block.writeUIntLE(128 * 1024 * 8 + 3, 0, 3);
    const bomb = Buffer.concat([Buffer.from([0x28, 0xb5, 0x2f, 0xfd, 0, 136]), block, Buffer.from([0])]);
    assert.equal(zstdDecompressSync(bomb).length, 128 * 1024);
    await writeFile(`${root}/bomb`, bomb);
    await assert.rejects(
      decodePublicLayer(
        `${root}/bomb`,
        `${root}/bomb.tar`,
        { bytes: L.expandedTotal - 1, entries: 0, paxRecords: 0 },
        'zstd',
      ),
      (error) => {
        assert.deepEqual(imageFailureDetail(error), {
          reason: 'RESOURCE_LIMIT',
          stage: 'decode',
          resource: 'expanded_bytes',
        });

        return true;
      },
    );
    assert.equal((await stat(`${root}/bomb.tar`)).size, 0, 'budget checked before decoded bytes are written');
  });
});

test('raw tar and gzip share actual tar safety, diffID, integrity and aggregate accounting', async () => {
  await temporary(async (root) => {
    const good = tar(),
      badChecksum = Buffer.from(good);
    badChecksum[0] ^= 1;
    const inputs = [
      good,
      tar('../escape'),
      tar('/escape'),
      tar('device', Buffer.alloc(0), '3'),
      tar('hardlink', Buffer.alloc(0), '1', '../escape'),
      badChecksum,
      good.subarray(0, -512),
      Buffer.concat([good, Buffer.from('canary')]),
    ];
    for (const encoding of ['raw', 'gzip'] as const) {
      for (const [i, bytes] of inputs.entries()) {
        const input = `${root}/${encoding}-${i}`,
          output = `${input}.tar`;
        await writeFile(input, encoding === 'raw' ? bytes : gzipSync(bytes));
        const run =
          encoding === 'raw'
            ? decodePublicLayer(input, output, { bytes: 0, entries: 0, paxRecords: 0 }, 'raw')
            : inflateLayer(
                input,
                output,
                { bytes: 0, entries: 0, paxRecords: 0 },
                undefined,
                PUBLIC_IMAGE_PROFILE,
              );

        if (!i) {
          assert.deepEqual(await run, { diffId: sha(good), bytes: good.length });
        } else {
          await assert.rejects(run);
        }
      }
    }
  });
});

test('real acquisition binds raw/zstd/gzip media, wire hashes and ordered diffID; failed attempts clean own files', async () => {
  await temporary(async (root) => {
    for (const mediaType of [
      'application/vnd.oci.image.layer.v1.tar+zstd',
      'application/vnd.oci.image.layer.v1.tar',
      'application/vnd.docker.image.rootfs.diff.tar',
      'application/vnd.oci.image.layer.v1.tar+gzip',
    ]) {
      const bytes = tar();
      const compressed = mediaType.endsWith('+zstd')
        ? zstdCompressSync(bytes)
        : mediaType.endsWith('+gzip')
          ? gzipSync(bytes)
          : bytes;
      for (const wrongDiff of [false, true]) {
        const source = fixture({
          bytes,
          compressed,
          layers: [{ digest: sha(compressed), size: compressed.length, mediaType }],
          ...(wrongDiff
            ? { config: { rootfs: { type: 'layers', diff_ids: [sha(Buffer.from('wrong diffID'))] } } }
            : {}),
        });
        const run = prepareBoundedImageArchive(
          undefined,
          source.target,
          PUBLIC_IMAGE_PROFILE,
          source.request,
          root,
        );

        if (wrongDiff) {
          await assert.rejects(run, (error) => {
            assert.deepEqual(imageFailureDetail(error), { reason: 'INTEGRITY_FAILED', stage: 'decode' });

            return true;
          });
        } else {
          const result = await run;
          assert.deepEqual(result.receipt.diffIds, [sha(bytes)]);
          assert.deepEqual(result.receipt.layerDigests, [sha(compressed)]);
          assert.equal(result.receipt.resourcePolicyVersion, 'public-hub-resources-v2');
          assert.equal(result.metrics.compressedBytes, compressed.length);
          assert.equal(result.metrics.expandedBytes, bytes.length);
          await result.cleanup();
        }

        assert.deepEqual(await readdir(root), []);
      }
    }
  });
});

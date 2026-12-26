import { constants } from 'node:fs';
import { open, type FileHandle } from 'node:fs/promises';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createInflateRaw } from 'node:zlib';
import { closeAfterInputFailure, openArchiveOutput } from './archive-scratch.js';
import {
  archiveLimits,
  ArchiveRejected,
  LayerTarValidator,
  type ArchiveResourceProfile,
  type TarBudget,
} from './layer-tar-validator.js';
import { PUBLIC_IMAGE_PROFILE } from './public-image-policy.js';

const crcTable = Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }

  return value >>> 0;
});

function supportedHeader(header: Buffer, profile: ArchiveResourceProfile) {
  return (
    header[0] === 31 &&
    header[1] === 139 &&
    header[2] === 8 &&
    (header[3] === 0 || (profile === PUBLIC_IMAGE_PROFILE && header[3] === 8))
  );
}

// FNAME is bounded metadata, never a path to open or extract.
function deflateStartAfterName(name: Buffer, fieldBytes: number, size: number) {
  const end = name.indexOf(0);

  if (end < 0 || end > fieldBytes) {
    throw new ArchiveRejected('GZIP_NAME');
  }

  const start = 10 + end + 1;

  if (start >= size - 8) {
    throw new ArchiveRejected('GZIP_HEADER');
  }

  return start;
}

export async function inflateLayer(
  path: string,
  output: string,
  budget: TarBudget,
  signal?: AbortSignal,
  profile: ArchiveResourceProfile = 'legacy',
) {
  const limits = archiveLimits(profile);
  signal?.throwIfAborted();
  const source = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  let destination: FileHandle | undefined;
  try {
    destination = await openArchiveOutput(output);
    const sourceInfo = await source.stat();
    const size = sourceInfo.size;

    if (!sourceInfo.isFile() || size > limits.compressedLayer) {
      throw new ArchiveRejected();
    }

    const header = Buffer.alloc(10);
    const trailer = Buffer.alloc(8);

    if (
      size < 18 ||
      (await source.read(header, 0, 10, 0)).bytesRead !== 10 ||
      (await source.read(trailer, 0, 8, size - 8)).bytesRead !== 8 ||
      !supportedHeader(header, profile)
    ) {
      throw new ArchiveRejected('GZIP_HEADER');
    }

    let deflateStart = 10;

    if (header[3] === 8) {
      const name = Buffer.alloc(Math.min(limits.fieldBytes + 1, size - 18));
      const { bytesRead } = await source.read(name, 0, name.length, 10);
      deflateStart = deflateStartAfterName(name.subarray(0, bytesRead), limits.fieldBytes, size);
    }

    // Exactly one member: the raw deflate stream must consume all remaining bytes.
    const inflate = createInflateRaw();
    const validator = new LayerTarValidator(budget, profile);
    let crc = 0xffffffff,
      bytes = 0;
    await pipeline(
      source.createReadStream({ start: deflateStart, end: size - 9, autoClose: false }),
      inflate,
      new Writable({
        write(chunk: Buffer, _encoding, callback) {
          try {
            validator.push(chunk);
            bytes += chunk.length;
            for (const byte of chunk) {
              crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
            }
            void destination!.writeFile(chunk).then(
              () => callback(),
              () => callback(new ArchiveRejected()),
            );
          } catch (error) {
            callback(error instanceof ArchiveRejected ? error : new ArchiveRejected());
          }
        },
      }),
      { signal },
    );

    if (
      inflate.bytesWritten !== size - deflateStart - 8 ||
      (crc ^ 0xffffffff) >>> 0 !== trailer.readUInt32LE(0) ||
      bytes !== trailer.readUInt32LE(4)
    ) {
      throw new ArchiveRejected('GZIP_INTEGRITY');
    }

    return validator.finish();
  } finally {
    try {
      await source.close();
    } catch (error) {
      await closeAfterInputFailure(destination, error);
    }

    await destination?.close();
  }
}

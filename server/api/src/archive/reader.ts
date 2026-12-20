import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open, type FileHandle } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { MAX_ARCHIVE_BYTES, type ArchiveImage } from './contract.js';
import { ImageFiles } from './reader-files.js';
import { readManifest } from './reader-manifest.js';
import { check, scanTar, type Member, type TarBudget } from './reader-tar.js';

const MiB = 1024 ** 2;

async function readAt(handle: FileHandle, offset: number, size: number, signal: AbortSignal) {
  const data = Buffer.allocUnsafe(size);
  for (let at = 0; at < size; ) {
    signal.throwIfAborted();
    const { bytesRead } = await handle.read(data, at, size - at, offset + at);
    check(bytesRead > 0);
    at += bytesRead;
  }

  return data;
}

async function* range(handle: FileHandle, offset: number, size: number, signal: AbortSignal) {
  for (let at = 0; at < size; at += 128 * 1024) {
    yield await readAt(handle, offset + at, Math.min(128 * 1024, size - at), signal);
  }
}

async function indexArchive(handle: FileHandle, size: number, signal: AbortSignal) {
  const members = new Map<string, Member>();
  await scanTar(
    range(handle, 0, size, signal),
    { headers: 4096, names: MiB, attributes: 4096 },
    () => 0,
    (member) => {
      check(member.type === 'file' || member.type === 'directory');
      check(!members.has(member.path));
      members.set(member.path, member);
    },
  );
  const files = new Map<string, Member>();
  for (const [path, member] of members) {
    for (let i = path.indexOf('/'); i >= 0; i = path.indexOf('/', i + 1)) {
      check(members.get(path.slice(0, i))?.type !== 'file');
    }

    if (member.type === 'file') {
      files.set(path, member);
    }
  }

  return readManifest(files, ({ offset, size }) => readAt(handle, offset, size, signal));
}

async function inspect(handle: FileHandle, signal: AbortSignal): Promise<ArchiveImage> {
  const before = await handle.stat();
  check(before.isFile() && before.size <= MAX_ARCHIVE_BYTES && before.size % 512 === 0);
  const { layers, ...config } = await indexArchive(handle, before.size, signal);
  const image = new ImageFiles();
  const budget: TarBudget = { headers: 150_000, names: 16 * MiB, attributes: 200_000 };
  let expanded = 0;
  let stored = 0;
  for (const { file, gzip, hash, diffId } of layers) {
    const { offset, size } = file;
    stored += size;
    check(stored <= MAX_ARCHIVE_BYTES);
    const compressed = (await readAt(handle, offset, 2, signal)).readUInt16BE() === 0x1f8b;
    check(gzip === undefined || gzip === compressed);
    const encoded = createHash('sha256');
    const decoded = createHash('sha256');
    let bytes = 0;
    async function* input() {
      for await (const chunk of range(handle, offset, size, signal)) {
        encoded.update(chunk);
        yield chunk;
      }
    }

    async function* charge(source: AsyncIterable<Buffer>) {
      for await (const chunk of source) {
        signal.throwIfAborted();
        bytes += chunk.length;
        expanded += chunk.length;
        check(bytes <= 512 * MiB && expanded <= 1024 * MiB);
        decoded.update(chunk);
        yield chunk;
      }
    }

    const consume = (source: AsyncIterable<Buffer>) =>
      scanTar(
        charge(source),
        budget,
        (member) => image.capture(member),
        (member, data) => image.collect(member, data),
      );

    if (compressed) {
      const gunzip = createGunzip({ chunkSize: 64 * 1024 });
      await pipeline(input(), gunzip, consume, { signal });
      // zlib verifies the gzip checksum, but can stop at an embedded NUL or
      // accept multiple members. Require full consumption and matching ISIZE.
      check(gunzip.bytesWritten === size);
      check((await readAt(handle, offset + size - 4, 4, signal)).readUInt32LE() === bytes);
    } else {
      await consume(input());
    }

    check(!hash || encoded.digest('hex') === hash);
    check(`sha256:${decoded.digest('hex')}` === diffId);
    image.finishLayer(bytes);
  }
  const after = await handle.stat();
  check(before.size === after.size && before.ctimeMs === after.ctimeMs);
  signal.throwIfAborted();

  return { ...config, ...image.result() };
}

export async function readArchive(archivePath: string, signal: AbortSignal): Promise<ArchiveImage> {
  signal.throwIfAborted();
  try {
    const handle = await open(archivePath, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      return await inspect(handle, signal);
    } finally {
      await handle.close();
    }
  } catch {
    signal.throwIfAborted();
    // Filesystem, JSON and decompressor diagnostics must not leak user data.
    throw new Error('Invalid or unsupported image archive');
  }
}

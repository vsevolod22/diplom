import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open, rm, type FileHandle } from 'node:fs/promises';
import type { ArchiveMetadata } from './archive-metadata.js';
import { openArchiveOutput, type ArchiveScratch } from './archive-scratch.js';
import { ArchiveRejected } from './layer-tar-validator.js';

export type ExpandedLayer = { path: string; size: number; name: string };

function tarHeader(name: string, size: number): Buffer {
  if (!/^[a-zA-Z0-9/._-]+$/.test(name) || name.length > 100 || !Number.isSafeInteger(size) || size < 0) {
    throw new ArchiveRejected();
  }

  const header = Buffer.alloc(512);
  header.write(name);
  header.write('0000600\0', 100);
  header.write('0000000\0', 108);
  header.write('0000000\0', 116);
  header.write(size.toString(8).padStart(11, '0') + '\0', 124);
  header.write('00000000000\0', 136);
  header.fill(32, 148, 156);
  header[156] = 48;
  header.write('ustar\0', 257);
  header.write('00', 263);
  const sum = header.reduce((total, byte) => total + byte, 0);
  header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);

  return header;
}

function tarPadding(size: number): Buffer {
  return Buffer.alloc((512 - (size % 512)) % 512);
}

function createArchiveWriter(
  archive: FileHandle,
  scratch: ArchiveScratch,
  limit: number,
  signal: AbortSignal,
) {
  let bytes = 0;
  const archiveHash = createHash('sha256');
  const write = async (chunk: Buffer) => {
    if (signal.aborted) {
      throw new ArchiveRejected();
    }

    scratch.budget.remaining();
    bytes += chunk.length;

    if (bytes > limit) {
      throw new ArchiveRejected();
    }

    await scratch.reserve(chunk.length);
    archiveHash.update(chunk);
    await archive.writeFile(chunk);
  };
  const member = async (name: string, content: Buffer) => {
    await write(tarHeader(name, content.length));
    await write(content);
    await write(tarPadding(content.length));
  };

  return {
    write,
    member,
    digest: () => `sha256:${archiveHash.digest('hex')}`,
    get bytes() {
      return bytes;
    },
  };
}

// Recheck the retained file against its diffID as it enters the archive.
async function copyLayer(layer: ExpandedLayer, diffId: string, write: (chunk: Buffer) => Promise<void>) {
  const input = await open(layer.path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await input.stat();

    if (!info.isFile() || info.size !== layer.size) {
      throw new ArchiveRejected();
    }

    const copiedHash = createHash('sha256');
    let copied = 0;
    for await (const chunk of input.createReadStream({ autoClose: false })) {
      copied += chunk.length;

      if (copied > layer.size) {
        throw new ArchiveRejected();
      }

      copiedHash.update(chunk);
      await write(chunk);
    }

    if (copied !== layer.size || `sha256:${copiedHash.digest('hex')}` !== diffId) {
      throw new ArchiveRejected();
    }
  } finally {
    await input.close();
  }
}

export async function writeImageArchive(
  scratch: ArchiveScratch,
  metadata: ArchiveMetadata,
  layers: ExpandedLayer[],
  limit: number,
  signal: AbortSignal,
) {
  const archivePath = `${scratch.directory}/image.tar`;
  const archive = await openArchiveOutput(archivePath);
  const writer = createArchiveWriter(archive, scratch, limit, signal);
  try {
    const configName = `${metadata.candidate.configDigest.slice(7)}.json`;
    await writer.member(configName, metadata.config);
    await writer.member(
      'manifest.json',
      Buffer.from(
        JSON.stringify([{ Config: configName, RepoTags: [], Layers: layers.map((layer) => layer.name) }]),
      ),
    );
    for (const [index, layer] of layers.entries()) {
      await writer.write(tarHeader(layer.name, layer.size));
      await copyLayer(layer, metadata.diffIds[index], writer.write);
      await writer.write(tarPadding(layer.size));
      // Consume/delete per layer so retained layers + archive never require 2x total space.
      await rm(layer.path);
      scratch.budget.release(layer.size);
    }
    await writer.write(Buffer.alloc(1024));
    await archive.chmod(0o400);
  } finally {
    await archive.close();
  }

  return { archivePath, digest: writer.digest, bytes: writer.bytes };
}

import { createHash } from 'node:crypto';
import type { FileHandle } from 'node:fs/promises';
import type { ArchiveScratch } from './archive-scratch.js';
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

export function createArchiveWriter(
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
    writeConfig: member,
    writeManifest(configName: string, layers: ExpandedLayer[]) {
      const manifest = [{ Config: configName, RepoTags: [], Layers: layers.map((layer) => layer.name) }];

      return member('manifest.json', Buffer.from(JSON.stringify(manifest)));
    },
    writeLayerHeader: (layer: ExpandedLayer) => write(tarHeader(layer.name, layer.size)),
    writeLayerPadding: (layer: ExpandedLayer) => write(tarPadding(layer.size)),
    digest: () => `sha256:${archiveHash.digest('hex')}`,
    get bytes() {
      return bytes;
    },
  };
}

// Recheck the retained file against its diffID as it enters the archive.
export function verifyLayerCopy(layer: ExpandedLayer, info: { size: number; isFile(): boolean }) {
  if (!info.isFile() || info.size !== layer.size) {
    throw new ArchiveRejected();
  }

  const copiedHash = createHash('sha256');
  let copied = 0;

  return {
    update(chunk: Buffer) {
      copied += chunk.length;

      if (copied > layer.size) {
        throw new ArchiveRejected();
      }

      copiedHash.update(chunk);
    },
    finish(diffId: string) {
      if (copied !== layer.size || `sha256:${copiedHash.digest('hex')}` !== diffId) {
        throw new ArchiveRejected();
      }
    },
  };
}

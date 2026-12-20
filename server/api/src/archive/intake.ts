import busboy from 'busboy';
import { createWriteStream } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { MAX_ARCHIVE_BYTES, MAX_DOCKERFILE_BYTES, MAX_SIGNATURE_BYTES } from './contract.js';
import { archiveReference } from './public-contract.js';

const parts = {
  archive: ['image.tar', MAX_ARCHIVE_BYTES],
  dockerfile: ['Dockerfile', MAX_DOCKERFILE_BYTES],
  signature: ['image.sig', MAX_SIGNATURE_BYTES],
} as const;
export class IntakeError extends Error {
  constructor(readonly status: 400 | 413 | 422 = 400) {
    super('Invalid archive upload');
  }
}

// The worker owns a fresh private directory. Neither multipart filenames nor image
// references are ever used for paths, forwarded headers or command arguments.
export async function receiveFiles(request: IncomingMessage, directory: string, signal: AbortSignal) {
  const form = busboy({
    headers: request.headers,
    limits: { fields: 1, files: 3, parts: 5, fieldSize: 513, fileSize: MAX_ARCHIVE_BYTES + 1 },
  });
  let error: IntakeError | undefined;
  let imageReference: string | undefined;
  let archiveBytes = 0;
  const files: Partial<Record<keyof typeof parts, string>> = {};
  const writes: Promise<void>[] = [];
  function reject(status: 400 | 413 | 422 = 400) {
    error ??= new IntakeError(status);
  }

  form.on('fieldsLimit', reject).on('filesLimit', reject).on('partsLimit', reject);
  form.on('field', (key, value, meta) => {
    if (key !== 'imageReference' || meta.valueTruncated || !archiveReference.safeParse(value).success) {
      reject(422);
    } else {
      imageReference = value;
    }
  });
  form.on('file', (field, stream) => {
    const key = field as keyof typeof parts;

    if (error || !Object.hasOwn(parts, key) || files[key]) {
      reject();
      stream.on('error', () => reject()).resume();

      return;
    }

    const [name, limit] = parts[key];
    const path = join(directory, name);
    files[key] = path;
    const output = createWriteStream(path, { mode: 0o600, flags: 'wx' });
    let bytes = 0;
    async function* bounded(source: AsyncIterable<Buffer>) {
      // Drain rejected parts without writing excess bytes. Destroying the
      // request here would lose the 413 response on the Unix socket.
      for await (const chunk of source) {
        bytes += chunk.length;

        if (bytes > limit) {
          reject(413);
        }

        if (!error) {
          yield chunk;
        }
      }

      if (!bytes || stream.truncated) {
        reject();
      }

      if (key === 'archive') {
        archiveBytes = bytes;
      }
    }

    writes.push(
      pipeline(stream, bounded, output, { signal }).catch(() => {
        reject();
        form.destroy(error);
      }),
    );
  });
  try {
    await pipeline(request, form, { signal });
  } catch {
    reject();
  } finally {
    await Promise.all(writes);
  }

  if (error) {
    throw error;
  }

  if (!files.archive || !archiveBytes || !imageReference) {
    throw new IntakeError();
  }

  return {
    imageReference,
    archivePath: files.archive,
    archiveBytes,
    dockerfilePath: files.dockerfile,
    signaturePath: files.signature,
  };
}

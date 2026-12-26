import { ARCHIVE_LIMITS, checkCompressedSize, reject, throwIfAborted } from './guards';

// Copy just the supplied view, which may cover only part of its backing buffer.
function copyBytes(bytes: Uint8Array) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);

  return copy;
}

export async function sha256Hex(bytes: Uint8Array) {
  if (!globalThis.crypto?.subtle) {
    reject('Браузер не поддерживает SHA-256. Используйте локальный скрипт.');
  }

  const copy = copyBytes(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', copy);

  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function gzipStream(buffer: ArrayBuffer) {
  try {
    const decompressor = new DecompressionStream('gzip');

    return new Blob([buffer]).stream().pipeThrough(decompressor);
  } catch {
    return reject('Не удалось распаковать gzip');
  }
}

function joinChunks(chunks: Uint8Array[], total: number) {
  const tar = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    tar.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return tar;
}

export async function inflateArchive(compressed: Uint8Array, signal?: AbortSignal) {
  checkCompressedSize(compressed.length);

  if (typeof DecompressionStream === 'undefined') {
    reject('Браузер не умеет распаковывать gzip. Используйте локальный скрипт.');
  }

  throwIfAborted(signal);
  const reader = gzipStream(copyBytes(compressed).buffer).getReader();
  const cancelReader = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal?.addEventListener('abort', cancelReader, { once: true });
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      throwIfAborted(signal);
      let result: ReadableStreamReadResult<Uint8Array>;
      try {
        result = await reader.read();
      } catch {
        throwIfAborted(signal);
        reject('Не удалось распаковать gzip');
      }
      throwIfAborted(signal);

      if (result.done) {
        break;
      }

      total += result.value.byteLength;

      if (total > ARCHIVE_LIMITS.expandedBytes) {
        cancelReader();
        reject('Распакованный архив больше 96 МБ.');
      }

      chunks.push(result.value);
    }
  } finally {
    signal?.removeEventListener('abort', cancelReader);
    try {
      reader.releaseLock();
    } catch {
      // The stream may already be closed after a limit or abort.
    }
  }

  return joinChunks(chunks, total);
}

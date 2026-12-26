export const ARCHIVE_LIMITS = {
  compressedBytes: 32 * 1024 ** 2,
  expandedBytes: 96 * 1024 ** 2,
  entries: 10_000,
  pathBytes: 512,
  pathDepth: 64,
  paxBytes: 4 * 1024,
  paxFieldBytes: 1_024,
  textFileBytes: 256 * 1024,
  textTotalBytes: 16 * 1024 ** 2,
} as const;

export class ArchiveInspectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArchiveInspectionError';
  }
}

export function reject(message: string): never {
  throw new ArchiveInspectionError(message);
}

export function compressedSizeIssue(size: number) {
  return size < 20 || size > ARCHIVE_LIMITS.compressedBytes
    ? 'Архив вне лимита: допустимы файлы до 32 МБ.'
    : null;
}

export function checkCompressedSize(size: number) {
  const issue = compressedSizeIssue(size);

  if (issue) {
    reject(issue);
  }
}

export function isArchiveInspectionAbort(error: unknown): boolean {
  return (
    (typeof DOMException !== 'undefined' && error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

export function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
}

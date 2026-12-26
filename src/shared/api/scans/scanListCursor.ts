// Image and GitHub lists share the bound:last cursor. Unified history uses an opaque cursor.
export class ScanListIdentityError extends Error {
  constructor() {
    super('История изменилась или сервер вернул несогласованную страницу. Загрузите список сначала.');
  }
}

export function parseScanListCursor(cursor: string): { bound: number; last: number } {
  if (!/^[1-9]\d{0,14}:[1-9]\d{0,14}$/.test(cursor)) {
    throw new ScanListIdentityError();
  }

  const [bound, last] = cursor.split(':').map(Number);

  if (!Number.isSafeInteger(bound) || !Number.isSafeInteger(last) || last > bound + 1) {
    throw new ScanListIdentityError();
  }

  return { bound, last };
}

export function assertScanListContinuation(
  previous: ReturnType<typeof parseScanListCursor> | null | undefined,
  nextCursor: string | null,
): void {
  if (nextCursor === null) {
    return;
  }

  const next = parseScanListCursor(nextCursor);

  if (previous && (next.bound !== previous.bound || next.last >= previous.last)) {
    throw new ScanListIdentityError();
  }
}

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { parseScanRequest } from './scan-request.js';

function isRequestObject(body: unknown): body is Record<string, unknown> {
  return !!body && typeof body === 'object' && !Array.isArray(body);
}

export function parseEligibilityRequest(body: unknown, allowedRegistries: ReadonlySet<string>) {
  if (
    !isRequestObject(body) ||
    Object.keys(body).some((key) => !['imageReference', 'checks'].includes(key))
  ) {
    throw new BadRequestException({ errorCode: 'INVALID_SCAN_REQUEST' });
  }

  try {
    const request = parseScanRequest(
      { ...body, scope: 'image', idempotencyKey: 'eligibility-only' },
      allowedRegistries,
    );

    return { input: body, request };
  } catch {
    throw new BadRequestException({ errorCode: 'INVALID_SCAN_REQUEST' });
  }
}

export function assertScanId(scanId: string): void {
  if (!/^[a-f0-9-]{36}$/.test(scanId)) {
    throw new NotFoundException();
  }
}

export function validateCancelRequest(scanId: string, body: unknown): void {
  if (!isRequestObject(body) || Object.keys(body).length !== 0) {
    throw new BadRequestException({ errorCode: 'INVALID_CANCEL_REQUEST' });
  }

  assertScanId(scanId);
}

export function validateListPagination(cursor: string | undefined, limit: string | undefined): void {
  if (
    (cursor !== undefined && !/^[1-9]\d{0,14}:[1-9]\d{0,14}$/.test(cursor)) ||
    (limit !== undefined && !/^(?:[1-9]|[1-9]\d|100)$/.test(limit))
  ) {
    throw new BadRequestException({ errorCode: 'INVALID_PAGINATION' });
  }

  if (cursor !== undefined) {
    const [bound, last] = cursor.split(':').map(Number);

    if (!Number.isSafeInteger(bound) || !Number.isSafeInteger(last) || last > bound + 1) {
      throw new BadRequestException({ errorCode: 'INVALID_PAGINATION' });
    }
  }
}

export function parseEventCursor(lastId: string | string[] | undefined): number {
  if (lastId === undefined) {
    return 0;
  }

  const cursor = typeof lastId === 'string' && /^(0|[1-9]\d{0,15})$/.test(lastId) ? Number(lastId) : NaN;

  if (!Number.isSafeInteger(cursor)) {
    throw new BadRequestException({ errorCode: 'INVALID_EVENT_ID' });
  }

  return cursor;
}

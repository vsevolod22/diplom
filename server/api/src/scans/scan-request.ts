import { parseImageReference, requestFingerprint, type ImageReference } from './image-reference.js';
import { IMAGE_CHECKS, inCheckOrder, type ScanCheck } from './scan-checks.js';

export type { ScanCheck };
export type ScanRequest = {
  reference: ImageReference;
  checks: readonly ScanCheck[];
  scope: 'image';
  idempotencyKey: string;
  fingerprint: string;
};
export function parseScanRequest(body: unknown, allowedRegistries: ReadonlySet<string>): ScanRequest {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new TypeError('Invalid scan request');
  }

  const data = body as Record<string, unknown>;
  const checks = data.checks;

  if (
    Object.keys(data).some((key) => !['imageReference', 'checks', 'scope', 'idempotencyKey'].includes(key)) ||
    !Array.isArray(checks) ||
    checks.length < 1 ||
    checks.length > IMAGE_CHECKS.length ||
    !inCheckOrder(checks, IMAGE_CHECKS) ||
    data.scope !== 'image' ||
    typeof data.idempotencyKey !== 'string' ||
    !/^[A-Za-z0-9_-]{8,128}$/.test(data.idempotencyKey)
  ) {
    throw new TypeError('Invalid scan request');
  }

  const reference = parseImageReference(data.imageReference, allowedRegistries);

  return {
    reference,
    checks,
    scope: 'image',
    idempotencyKey: data.idempotencyKey,
    fingerprint: requestFingerprint(reference, checks, 'image'),
  };
}

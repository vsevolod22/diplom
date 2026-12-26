import { createHash } from 'node:crypto';
import {
  contextLimit,
  invalidReport,
  MAX_REPORT_BYTES,
  record,
  type ReportStatus,
} from './report-validation.js';
import { object } from './response.js';

// Hash the authoritative local projections, including metadata omitted from
// the provider context. Bound the traversal before JSON serialization.
function canonicalHash(input: unknown): string {
  let bytes = 0;
  const canonical = (x: unknown, depth = 0): unknown => {
    if (depth > 24 || (bytes += 8) > MAX_REPORT_BYTES) {
      return contextLimit();
    }

    if (typeof x === 'string') {
      bytes += Buffer.byteLength(x);

      if (bytes > MAX_REPORT_BYTES) {
        return contextLimit();
      }

      return x;
    }

    if (x === null || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x))) {
      return x;
    }

    if (Array.isArray(x)) {
      return x.map((item) => canonical(item, depth + 1));
    }

    if (!object(x)) {
      return invalidReport();
    }

    return Object.fromEntries(
      Object.keys(x)
        .sort()
        .map((key) => {
          bytes += Buffer.byteLength(key);

          return [key, canonical(x[key], depth + 1)];
        }),
    );
  };

  return createHash('sha256')
    .update(JSON.stringify(canonical(input)))
    .digest('hex');
}

export function startReportVersion(
  binding: Record<string, unknown>,
  { status, digest, platform }: ReportStatus,
) {
  // Only top-level queue time is listing metadata. Preserve all other fields
  // and page order so previously stored report versions stay valid.
  const statusForVersion = { ...status };
  delete statusForVersion.createdAt;
  const raw = [binding, statusForVersion];

  return {
    addPage(value: unknown) {
      const page = record(value);
      raw.push(page);

      return page;
    },
    hash(subject: string, scanId: string) {
      return canonicalHash({ subject, scanId, digest, platform, raw });
    },
  };
}

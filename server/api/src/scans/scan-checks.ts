// Config is evaluated against the pinned image separately from the archive scanners.
export const ARCHIVE_CHECKS = Object.freeze(['secret', 'sbom', 'vuln'] as const);
export const IMAGE_CHECKS = Object.freeze([...ARCHIVE_CHECKS, 'config'] as const);
export type ArchiveCheck = (typeof ARCHIVE_CHECKS)[number];
export type ScanCheck = (typeof IMAGE_CHECKS)[number];

// Keep validation read-only: sorting or deduplicating would accept a different request.
export function inCheckOrder<T extends ScanCheck>(checks: unknown[], order: readonly T[]): checks is T[] {
  const allowed: readonly unknown[] = order;

  return !checks.some(
    (check, index) =>
      !allowed.includes(check) || (index > 0 && allowed.indexOf(checks[index - 1]) >= allowed.indexOf(check)),
  );
}

// The ledger and its consumer must agree on the exact JSON stored with a job.
export function canonicalChecks(value: string): ScanCheck[] | null {
  try {
    const parsed: unknown = JSON.parse(value);

    if (
      !Array.isArray(parsed) ||
      parsed.length < 1 ||
      parsed.length > IMAGE_CHECKS.length ||
      !inCheckOrder(parsed, IMAGE_CHECKS) ||
      JSON.stringify(parsed) !== value
    ) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

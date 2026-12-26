import { ConflictException } from '@nestjs/common';
import { PUBLIC_IMAGE_PROFILE } from '../oci/public-image-policy.js';
import { IMAGE_CHECKS, type ScanCheck } from '../scans/scan-checks.js';
import { object } from './response.js';

// Projection order is independent of the order stored in the scan's request.
export const reportChecks = IMAGE_CHECKS;
export type Check = ScanCheck;
export type PageCheck = Exclude<Check, 'config'>;
export const MAX_CHECK_ROWS = 1000;
export const MAX_REPORT_BYTES = 4_000_000;

export function invalidReport(): never {
  throw new ConflictException({ errorCode: 'LLM_REPORT_UNAVAILABLE' });
}

export function contextLimit(): never {
  throw new ConflictException({ errorCode: 'LLM_CONTEXT_LIMIT' });
}

export const record = (v: unknown): Record<string, unknown> => (object(v) ? v : invalidReport());

export function match(v: unknown, pattern: RegExp): string {
  if (typeof v !== 'string' || !pattern.test(v)) {
    return invalidReport();
  }

  return v;
}

export function nullableEnum(v: unknown, values: readonly string[]): string | null {
  if (v === undefined || v === null) {
    return null;
  }

  if (typeof v !== 'string' || !values.includes(v)) {
    return invalidReport();
  }

  return v;
}

export function validateReportStatus(value: unknown, scanId: string, publicReports: boolean) {
  const status = record(value);

  // Reject unknown source profiles before projection can erase them into legacy.
  if (publicReports && status.profile !== undefined && status.profile !== PUBLIC_IMAGE_PROFILE) {
    throw new ConflictException({ errorCode: 'LLM_SUMMARY_UNSUPPORTED_REPORT' });
  }

  const digest = match(status.digest, /^sha256:[a-f0-9]{64}$/);
  const platform = match(status.platform, /^linux\/amd64$/);

  if (!['completed', 'partial', 'failed', 'cancelled'].includes(String(status.state))) {
    return invalidReport();
  }

  if (
    !Array.isArray(status.checks) ||
    !status.checks.length ||
    status.checks.some((c) => !reportChecks.includes(c)) ||
    new Set(status.checks).size !== status.checks.length ||
    status.scanId !== scanId
  ) {
    return invalidReport();
  }

  const requestedChecks = status.checks as Check[];
  const publicProfile = publicReports && status.profile === PUBLIC_IMAGE_PROFILE;
  const perCheck = record(status.perCheck);

  if (Object.keys(perCheck).sort().join(',') !== [...requestedChecks].sort().join(',')) {
    return invalidReport();
  }

  return { status, digest, platform, requestedChecks, publicProfile, perCheck };
}

export type ReportStatus = ReturnType<typeof validateReportStatus>;

export function validateReportBinding(value: unknown, report: ReportStatus) {
  const binding = record(value);

  if (
    binding.digest !== report.digest ||
    binding.platform !== report.platform ||
    binding.state !== report.status.state ||
    binding.scope !== 'image' ||
    binding.checks !== JSON.stringify(report.requestedChecks) ||
    !binding.terminalAt ||
    !Number.isSafeInteger(binding.attempt) ||
    (binding.attempt as number) < 0
  ) {
    return invalidReport();
  }

  // Retain every column, including deliveredAt, for the authoritative version.
  return binding as Record<string, unknown> & { attempt: number };
}

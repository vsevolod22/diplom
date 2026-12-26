import { PUBLIC_IMAGE_PROFILE } from '../oci/public-image-policy.js';
import { CEILINGS } from './policy.js';
import type { ReportBinding, ReportContext } from './report-contract.js';
import type { ReportEvidence } from './report-evidence.js';
import type { PublicFindingCounts } from './report-findings.js';
import { contextLimit, MAX_REPORT_BYTES } from './report-validation.js';

export type { ReportContext };

export function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) {
      freeze(child);
    }
    Object.freeze(value);
  }

  return value;
}

type ImageReportHeader = ReportBinding &
  Pick<ReportContext, 'state' | 'requestedChecks'> & { attempt: number };

// Only the checked header, safe findings and verified counts enter the projection.
export function buildImageReport(
  header: ImageReportHeader,
  { coverage, findings }: ReportEvidence,
  counts?: PublicFindingCounts,
): ReportContext {
  const report: ReportContext = {
    scanId: header.scanId,
    digest: header.digest,
    platform: header.platform,
    reportVersion: header.reportVersion,
    state: header.state,
    ...(counts ? { profile: PUBLIC_IMAGE_PROFILE, ...counts } : {}),
    attempt: header.attempt,
    requestedChecks: [...header.requestedChecks],
    coverage,
    findings,
    findingCount: findings.length,
    checkedIsNotSafe: true,
    omittedEvidence: counts
      ? 'All free text, URLs, credentials, env and raw output excluded; package identities and versions are sanitized scanner facts'
      : 'All free text, URLs, credentials, env, package strings and raw output excluded',
  };

  // Public selection bounds the actual wire later; a complete local dataset is
  // required first to compute whole counts and preserve late mandatory evidence.
  if (Buffer.byteLength(JSON.stringify(report)) > (counts ? MAX_REPORT_BYTES : CEILINGS.requestBytes)) {
    return contextLimit();
  }

  return freeze(report);
}

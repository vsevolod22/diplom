import type { GITHUB_SCAN_SCOPE } from '../github/github-report.js';
import { PUBLIC_IMAGE_PROFILE } from '../oci/public-image-policy.js';
import type { PublicIdentifierCounts } from '../scans/public-vulnerability-identifiers.js';
import { CEILINGS } from './policy.js';
import type { ReportEvidence } from './report-evidence.js';
import type { PublicFindingCounts, SafeFinding } from './report-findings.js';
import { contextLimit, MAX_REPORT_BYTES, type Check } from './report-validation.js';

export type ReportContext = {
  scanId: string;
  digest: string;
  platform: string;
  reportVersion: string;
  state: string;
  requestedChecks: Check[];
  coverage: Record<Check, unknown>;
  findings: SafeFinding[];
  findingCount: number;
  findingCounts?: { byCheck: Record<string, number | null>; bySeverity: Record<string, number> };
  profile?: typeof PUBLIC_IMAGE_PROFILE;
  identifierCounts?: PublicIdentifierCounts;
  sourceSelection?: 'all';
  contextSelection?: {
    totalFindings: number;
    selectedFindings: number;
    omittedFindings: number;
    strategy: string;
    selectedFindingIds: string[];
  };
  checkedIsNotSafe: true;
  omittedEvidence:
    | 'All free text, URLs, credentials, env, package strings and raw output excluded'
    | 'All free text, URLs, credentials, env and raw output excluded; package identities and versions are sanitized scanner facts'
    | 'All free text, URLs, repository paths, credentials, env and raw output excluded; package names and versions are sanitized scanner facts'
    | 'All free text, URLs, repository paths, credentials, env and raw output excluded; package identities, versions and scanner-provided advisory summaries are sanitized scanner facts';
} & (
  | { scope?: undefined; attempt: number }
  | { scope: typeof GITHUB_SCAN_SCOPE; sourceSelection?: 'all'; omittedFiles?: number; attempt?: never }
);

export function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) {
      freeze(child);
    }
    Object.freeze(value);
  }

  return value;
}

type ImageReportHeader = Pick<
  ReportContext,
  'scanId' | 'digest' | 'platform' | 'reportVersion' | 'state' | 'requestedChecks'
> & { attempt: number };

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

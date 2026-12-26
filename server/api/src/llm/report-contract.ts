import type { GITHUB_SCAN_SCOPE } from '../github/github-report.js';
import type { PUBLIC_IMAGE_PROFILE } from '../oci/public-image-policy.js';
import type { PublicIdentifierCounts } from '../scans/public-vulnerability-identifiers.js';
import type { ScanCheck } from '../scans/scan-checks.js';

// History, cached summaries and translations identify the same version of a report.
export type ReportBinding = {
  scanId: string;
  digest: string;
  platform: string;
  reportVersion: string;
};

export type RemediationFields = {
  packageName: string;
  installedVersion: string;
  fixedVersion: string | null;
};

export type SafeFinding = {
  findingId: string;
  check: ScanCheck;
  severity: string;
  [key: string]: unknown;
} & Partial<RemediationFields>;

export type ReportContext = ReportBinding & {
  state: string;
  requestedChecks: ScanCheck[];
  coverage: Record<ScanCheck, unknown>;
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

import { parseGitHubCommitUrl } from './github-commit-reference.js';

export const GITHUB_SCAN_SCOPE = 'github-commit';
export const GITHUB_REPORT_BYTES = 1_000_000;
export const GITHUB_PACKAGE_LIMIT = 4096;
export const GITHUB_ADVISORY_LIMIT = 500;
export const GITHUB_FIXED_VERSIONS_LIMIT = 12;
export const GITHUB_ADVISORY_SUMMARY_MAX = 400;
// eslint-disable-next-line no-control-regex -- Intentionally reject control characters.
const advisorySummaryForbidden = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ud800-\udfff<>]/u;
const advisorySummaryUrl = /\b(?:https?:\/\/|www\.)\S+/iu;
export const GITHUB_SCAN_STAGES = ['download', 'inspection', 'analysis', 'saving'] as const;
const outcomes = ['checked', 'partial', 'unsupported', 'failed'] as const;
const severities = ['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
const failures = [
  'GITHUB_NOT_FOUND',
  'GITHUB_UNAVAILABLE',
  'GITHUB_RATE_LIMITED',
  'GITHUB_ARCHIVE_UNSUPPORTED',
  'SOURCE_SCAN_FAILED',
] as const;

export type GitHubCheckOutcome = (typeof outcomes)[number];
export type GitHubScanFailureCode = (typeof failures)[number];
export type GitHubScanState = 'queued' | 'running' | 'completed' | 'partial' | 'failed' | 'cancelled';
export type GitHubScanStage = (typeof GITHUB_SCAN_STAGES)[number];
export type GitHubScanSummary = {
  scanId: string;
  commitUrl: string;
  state: GitHubScanState;
  createdAt: string;
};
export type GitHubScan = GitHubScanSummary & {
  stage?: GitHubScanStage;
  stageUpdatedAt?: string;
  report?: GitHubSourceReport;
  failureCode?: GitHubScanFailureCode;
};
export type GitHubPackage = { manifest: string; name: string; version: string };
export type GitHubAdvisory = {
  manifest: string;
  id: string;
  packageName: string;
  installedVersion: string;
  fixedVersion: string | null;
  fixedVersions?: string[];
  severity: (typeof severities)[number];
  // Scanner-provided Title/Description excerpt. Optional for old persisted reports.
  summary?: string;
};
export type GitHubStaticFinding = { ruleId: string; path: string | null; line: number | null };
export type GitHubStaticCoverage = {
  inScope: number;
  outOfScope: number;
  invalidName: number;
  tooLarge: number;
  fileLimit: number;
  totalBytesLimit: number;
  unsupportedFormat: number;
  archiveOmitted: number;
};
export type GitHubStaticResult = {
  outcome: GitHubCheckOutcome;
  inspectedFiles: number;
  findings: GitHubStaticFinding[];
  /** True when `findings` holds every match from `inspectedFiles` (including zero). */
  findingsComplete?: boolean;
  /** Bounded diagnostics for files retained by the archive and files omitted from it. */
  coverage?: GitHubStaticCoverage;
};
export type GitHubDependencyResult = {
  outcome: GitHubCheckOutcome;
  lockfiles: string[];
  packages: GitHubPackage[];
};
export type GitHubVulnerabilityResult = {
  outcome: GitHubCheckOutcome;
  dbUpdatedAt: string | null;
  findings: GitHubAdvisory[];
};
const omissionKinds = [
  'nonRegular',
  'excludedDirectory',
  'unsupportedText',
  'perFileLimit',
  'totalTextLimit',
] as const;
export type GitHubSourceReport = {
  version: 1;
  commitUrl: string;
  archiveSha256: string;
  checkedAt: string;
  trackedFiles: number;
  inspectedFiles: number;
  omittedFiles: number;
  omissions?: Readonly<Record<(typeof omissionKinds)[number], number>>;
  dependencies: GitHubDependencyResult;
  vulnerabilities: GitHubVulnerabilityResult;
  secrets: GitHubStaticResult;
  configuration: GitHubStaticResult;
};
export type GitHubScanOutcome = { report: GitHubSourceReport } | { failureCode: GitHubScanFailureCode };

function fields(value: unknown, names: readonly string[]): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === names.length &&
    names.every((name) => Object.hasOwn(value, name))
  );
}

function count(value: unknown, cap: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= cap;
}

function timestamp(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

export function githubReportPath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 512 &&
    value.split('/').every((part) => part.length > 0 && part !== '.' && part !== '..') &&
    !/[\\:\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value)
  );
}

export function githubPackageName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 214 &&
    /^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*$/i.test(value)
  );
}

export function githubPackageVersion(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9][a-z0-9._+-]{0,127}$/i.test(value);
}

export function githubRuleId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(value);
}

export function githubLine(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 5_000_000;
}

export function githubAdvisorySummary(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    [...value].length > GITHUB_ADVISORY_SUMMARY_MAX ||
    Buffer.byteLength(value) > GITHUB_ADVISORY_SUMMARY_MAX * 4 ||
    advisorySummaryForbidden.test(value) ||
    advisorySummaryUrl.test(value)
  ) {
    return false;
  }

  return true;
}

// Scanner text is untrusted. Strip controls, markup brackets and links, collapse
// whitespace, then enforce the same bounded shape used by report validation.
export function sanitizeGitHubAdvisorySummary(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const text = value
    .replace(new RegExp(advisorySummaryForbidden.source, 'gu'), ' ')
    .replace(new RegExp(advisorySummaryUrl.source, 'giu'), ' ')
    .replace(/[<>]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  const clipped = [...text].slice(0, GITHUB_ADVISORY_SUMMARY_MAX).join('');

  return githubAdvisorySummary(clipped) ? clipped : undefined;
}

function checkOutcome(value: unknown): value is GitHubCheckOutcome {
  return outcomes.includes(value as GitHubCheckOutcome);
}

function hasResults(outcome: GitHubCheckOutcome): boolean {
  return outcome === 'checked' || outcome === 'partial';
}

const staticCoverageFields = [
  'inScope',
  'outOfScope',
  'invalidName',
  'tooLarge',
  'fileLimit',
  'totalBytesLimit',
  'unsupportedFormat',
  'archiveOmitted',
] as const;

function validStaticCoverage(
  value: unknown,
  totalFiles: number,
  inspectedFiles: number,
  omittedFiles: number,
): boolean {
  if (!fields(value, staticCoverageFields)) {
    return false;
  }

  const counts = value as Record<(typeof staticCoverageFields)[number], unknown>;

  if (!staticCoverageFields.every((key) => count(counts[key], 50_000))) {
    return false;
  }

  const coverage = value as Record<(typeof staticCoverageFields)[number], number>;
  const available = coverage.inScope + coverage.outOfScope + coverage.invalidName;
  const inScope =
    coverage.tooLarge +
    coverage.fileLimit +
    coverage.totalBytesLimit +
    coverage.unsupportedFormat +
    inspectedFiles;

  return available === totalFiles && coverage.inScope === inScope && coverage.archiveOmitted <= omittedFiles;
}

function validStatic(value: unknown, totalFiles: number, omittedFiles: number): boolean {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const item = value as Record<string, unknown>;
  const allowed = new Set(['outcome', 'inspectedFiles', 'findings', 'findingsComplete', 'coverage']);

  if (
    !['outcome', 'inspectedFiles', 'findings'].every((key) => Object.hasOwn(item, key)) ||
    Object.keys(item).some((key) => !allowed.has(key))
  ) {
    return false;
  }

  const { outcome, inspectedFiles, findings, findingsComplete, coverage } = item;

  return (
    checkOutcome(outcome) &&
    count(inspectedFiles, totalFiles) &&
    Array.isArray(findings) &&
    findings.length <= 256 &&
    (findingsComplete === undefined || typeof findingsComplete === 'boolean') &&
    (coverage === undefined || validStaticCoverage(coverage, totalFiles, inspectedFiles, omittedFiles)) &&
    (hasResults(outcome) || findings.length === 0) &&
    findings.every(
      (finding) =>
        fields(finding, ['ruleId', 'path', 'line']) &&
        githubRuleId(finding.ruleId) &&
        (finding.path === null || githubReportPath(finding.path)) &&
        (finding.line === null || githubLine(finding.line)),
    )
  );
}

function validDependencies(value: unknown): value is GitHubDependencyResult {
  if (
    !fields(value, ['outcome', 'lockfiles', 'packages']) ||
    !checkOutcome(value.outcome) ||
    !Array.isArray(value.lockfiles) ||
    value.lockfiles.length > 32 ||
    !value.lockfiles.every(githubReportPath) ||
    new Set(value.lockfiles).size !== value.lockfiles.length ||
    !Array.isArray(value.packages) ||
    value.packages.length > GITHUB_PACKAGE_LIMIT ||
    (!hasResults(value.outcome) && value.packages.length !== 0)
  ) {
    return false;
  }

  const manifests = new Set(value.lockfiles);

  return value.packages.every(
    (pkg) =>
      fields(pkg, ['manifest', 'name', 'version']) &&
      typeof pkg.manifest === 'string' &&
      manifests.has(pkg.manifest) &&
      githubPackageName(pkg.name) &&
      githubPackageVersion(pkg.version),
  );
}

const advisoryFields = ['manifest', 'id', 'packageName', 'installedVersion', 'fixedVersion', 'severity'];

function validAdvisory(finding: unknown, manifests: ReadonlySet<string>): boolean {
  if (finding === null || typeof finding !== 'object' || Array.isArray(finding)) {
    return false;
  }

  const item = finding as Record<string, unknown>;
  const allowed = new Set([...advisoryFields, 'fixedVersions', 'summary']);

  if (
    !advisoryFields.every((field) => Object.hasOwn(item, field)) ||
    Object.keys(item).some((field) => !allowed.has(field))
  ) {
    return false;
  }

  const { fixedVersion, fixedVersions } = item;

  return (
    typeof item.manifest === 'string' &&
    manifests.has(item.manifest) &&
    typeof item.id === 'string' &&
    /^(?:CVE-\d{4}-\d{4,12}|GHSA-[a-z0-9]{4}(?:-[a-z0-9]{4}){2})$/i.test(item.id) &&
    githubPackageName(item.packageName) &&
    githubPackageVersion(item.installedVersion) &&
    (fixedVersion === null || githubPackageVersion(fixedVersion)) &&
    (!Object.hasOwn(item, 'fixedVersions') ||
      (fixedVersion === null &&
        Array.isArray(fixedVersions) &&
        fixedVersions.length >= 2 &&
        fixedVersions.length <= GITHUB_FIXED_VERSIONS_LIMIT &&
        fixedVersions.every(githubPackageVersion) &&
        new Set(fixedVersions).size === fixedVersions.length)) &&
    (!Object.hasOwn(item, 'summary') || githubAdvisorySummary(item.summary)) &&
    severities.includes(item.severity as GitHubAdvisory['severity'])
  );
}

function validVulnerabilities(value: unknown, lockfiles: readonly string[]): boolean {
  if (
    !fields(value, ['outcome', 'dbUpdatedAt', 'findings']) ||
    !checkOutcome(value.outcome) ||
    !Array.isArray(value.findings) ||
    value.findings.length > GITHUB_ADVISORY_LIMIT
  ) {
    return false;
  }

  if (!hasResults(value.outcome)) {
    return value.dbUpdatedAt === null && value.findings.length === 0;
  }

  const manifests = new Set(lockfiles);

  return timestamp(value.dbUpdatedAt) && value.findings.every((finding) => validAdvisory(finding, manifests));
}

function validReport(value: unknown, expectedCommitUrl: string): value is GitHubSourceReport {
  const hasOmissions = value !== null && typeof value === 'object' && Object.hasOwn(value, 'omissions');

  return (
    fields(value, [
      'version',
      'commitUrl',
      'archiveSha256',
      'checkedAt',
      'trackedFiles',
      'inspectedFiles',
      'omittedFiles',
      ...(hasOmissions ? ['omissions'] : []),
      'dependencies',
      'vulnerabilities',
      'secrets',
      'configuration',
    ]) &&
    value.version === 1 &&
    value.commitUrl === expectedCommitUrl &&
    typeof value.archiveSha256 === 'string' &&
    /^[a-f0-9]{64}$/.test(value.archiveSha256) &&
    timestamp(value.checkedAt) &&
    count(value.trackedFiles, 50_000) &&
    count(value.inspectedFiles, value.trackedFiles) &&
    value.omittedFiles === value.trackedFiles - value.inspectedFiles &&
    (!hasOmissions || validOmissions(value.omissions, value.omittedFiles)) &&
    validDependencies(value.dependencies) &&
    validVulnerabilities(value.vulnerabilities, value.dependencies.lockfiles) &&
    validStatic(value.secrets, value.inspectedFiles, value.omittedFiles) &&
    validStatic(value.configuration, value.inspectedFiles, value.omittedFiles)
  );
}

function validOmissions(value: unknown, total: number) {
  if (!fields(value, omissionKinds)) {
    return false;
  }

  let sum = 0;
  for (const kind of omissionKinds) {
    const files = value[kind];

    if (!count(files, total)) {
      return false;
    }

    sum += files;
  }

  return sum === total;
}

// Persist only the closed owner-report contract, never source, scanner output or upstream errors.
export function parseGitHubScanOutcome(value: unknown, expectedCommitUrl: string): GitHubScanOutcome {
  if (parseGitHubCommitUrl(expectedCommitUrl)?.url !== expectedCommitUrl) {
    throw new TypeError('Invalid GitHub scan target');
  }

  if (fields(value, ['failureCode']) && failures.includes(value.failureCode as GitHubScanFailureCode)) {
    return { failureCode: value.failureCode as GitHubScanFailureCode };
  }

  if (
    !fields(value, ['report']) ||
    !validReport(value.report, expectedCommitUrl) ||
    Buffer.byteLength(JSON.stringify(value)) > GITHUB_REPORT_BYTES
  ) {
    throw new TypeError('Invalid GitHub scan result');
  }

  return { report: value.report };
}

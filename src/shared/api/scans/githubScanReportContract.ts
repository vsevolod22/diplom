import { z } from 'zod';
import { commitUrl, timestamp } from './githubScanIdentity';

// Persisted report timestamps require seconds and allow up to nine fractional digits.
const reportTimestamp = timestamp.regex(/T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/);
const outcome = z.enum(['checked', 'partial', 'unsupported', 'failed']);
const path = z
  .string()
  .min(1)
  .max(512)
  .refine(
    (value) =>
      Array.from(value).every((character) => character >= ' ') &&
      !/[\u007f\\:\u202a-\u202e\u2066-\u2069]/u.test(value),
  )
  .refine((value) => value.split('/').every((part) => part && part !== '.' && part !== '..'));
const packageName = z
  .string()
  .max(214)
  .regex(/^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*$/i);
const version = z.string().regex(/^[0-9][a-z0-9._+-]{0,127}$/i);
const advisorySummary = z
  .string()
  .min(1)
  .max(400)
  .refine(
    (value) =>
      // eslint-disable-next-line no-control-regex -- Intentionally reject control characters.
      !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value) &&
      !/\b(?:https?:\/\/|www\.)\S+/i.test(value) &&
      !/[<>]/.test(value),
  );
const MAX_FILES = 50_000;
const fileCount = z.int().min(0).max(MAX_FILES);

function hasResults(value: z.infer<typeof outcome>) {
  return value === 'checked' || value === 'partial';
}

const staticCoverage = z.strictObject({
  inScope: fileCount,
  outOfScope: fileCount,
  invalidName: fileCount,
  tooLarge: fileCount,
  fileLimit: fileCount,
  totalBytesLimit: fileCount,
  unsupportedFormat: fileCount,
  archiveOmitted: fileCount,
});

function coverageFileCount(coverage: z.infer<typeof staticCoverage>) {
  return coverage.inScope + coverage.outOfScope + coverage.invalidName;
}

const staticResult = z
  .strictObject({
    outcome,
    inspectedFiles: fileCount,
    findings: z
      .array(
        z.strictObject({
          ruleId: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/i),
          path: path.nullable(),
          line: z.int().min(1).max(5_000_000).nullable(),
        }),
      )
      .max(256),
    findingsComplete: z.boolean().optional(),
    coverage: staticCoverage.optional(),
  })
  .refine((value) => hasResults(value.outcome) || value.findings.length === 0)
  .refine(({ coverage, inspectedFiles }) => {
    if (!coverage) {
      return true;
    }

    const { inScope, tooLarge, fileLimit, totalBytesLimit, unsupportedFormat } = coverage;

    return (
      coverageFileCount(coverage) <= MAX_FILES &&
      inScope === tooLarge + fileLimit + totalBytesLimit + unsupportedFormat + inspectedFiles
    );
  });

const dependencies = z.strictObject({
  outcome,
  lockfiles: z.array(path).max(32),
  packages: z.array(z.strictObject({ manifest: path, name: packageName, version })).max(4096),
});

const vulnerabilityFinding = z
  .strictObject({
    manifest: path,
    id: z.string().regex(/^(?:CVE-\d{4}-\d{4,12}|GHSA-[a-z0-9]{4}(?:-[a-z0-9]{4}){2})$/i),
    packageName,
    installedVersion: version,
    fixedVersion: version.nullable(),
    fixedVersions: z.array(version).min(2).max(12).optional(),
    severity: z.enum(['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
    summary: advisorySummary.optional(),
  })
  .refine(
    ({ fixedVersion, fixedVersions }) =>
      fixedVersions === undefined ||
      (fixedVersion === null && new Set(fixedVersions).size === fixedVersions.length),
  );

const vulnerabilities = z.strictObject({
  outcome,
  dbUpdatedAt: reportTimestamp.nullable(),
  findings: z.array(vulnerabilityFinding).max(500),
});

// Browser-only mirror of github-report.ts. Strict objects keep source and raw scanner fields out.
const reportFields = z.strictObject({
  version: z.literal(1),
  commitUrl,
  archiveSha256: z
    .string()
    .length(64)
    .regex(/^[a-f0-9]{64}$/),
  checkedAt: reportTimestamp,
  trackedFiles: fileCount,
  inspectedFiles: fileCount,
  omittedFiles: fileCount,
  omissions: z
    .strictObject({
      nonRegular: fileCount,
      excludedDirectory: fileCount,
      unsupportedText: fileCount,
      perFileLimit: fileCount,
      totalTextLimit: fileCount,
    })
    .optional(),
  dependencies,
  vulnerabilities,
  secrets: staticResult,
  configuration: staticResult,
});

type ReportFields = z.infer<typeof reportFields>;

function matchesFileCounts(value: ReportFields) {
  return (
    value.omittedFiles === value.trackedFiles - value.inspectedFiles &&
    (!value.omissions ||
      Object.values(value.omissions).reduce((sum, files) => sum + files, 0) === value.omittedFiles) &&
    value.secrets.inspectedFiles <= value.inspectedFiles &&
    value.configuration.inspectedFiles <= value.inspectedFiles &&
    [value.secrets, value.configuration].every(
      ({ coverage }) =>
        !coverage ||
        (coverageFileCount(coverage) === value.inspectedFiles &&
          coverage.archiveOmitted <= value.omittedFiles),
    )
  );
}

function matchesManifests({ dependencies, vulnerabilities }: ReportFields, lockfiles: ReadonlySet<string>) {
  const hasManifest = (item: { manifest: string }) => lockfiles.has(item.manifest);

  return (
    lockfiles.size === dependencies.lockfiles.length &&
    (hasResults(dependencies.outcome) || dependencies.packages.length === 0) &&
    dependencies.packages.every(hasManifest) &&
    (hasResults(vulnerabilities.outcome)
      ? vulnerabilities.dbUpdatedAt !== null && vulnerabilities.findings.every(hasManifest)
      : vulnerabilities.dbUpdatedAt === null && vulnerabilities.findings.length === 0)
  );
}

// Keep a single report-level issue even if both consistency checks fail.
export const report = reportFields.refine((value) => {
  const lockfiles = new Set(value.dependencies.lockfiles);

  return matchesFileCounts(value) && matchesManifests(value, lockfiles);
});

export type GitHubSourceReport = z.infer<typeof report>;

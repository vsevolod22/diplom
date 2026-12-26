import { z } from 'zod';
import { analystReviewKeysSchema } from './analystReview';
import { parseReportView, type BrowserCursor, type ReportPages, type VulnReportQuery } from './reportView';
import {
  archiveEvidence,
  archiveReason,
  consistentFailureReason,
  reportFailureFields,
  savedCveEvidence,
  validFailureOutcome,
} from './scanCheckContract';
import {
  pinnedPublicImage,
  publicProfile,
  validReportImage,
  reportEcosystem,
  reportSeveritySource,
} from './publicImageProfile';
import { CveReportContractError, hasCveMetadata, validateCveMetadata } from './cveDbMetadata';
import {
  advisoryV1,
  advisorySource,
  advisorySeverity,
  provenanceRef,
  assertPlainWire,
  serializedBytes,
  validAdvisoryReferences,
} from './vulnAdvisory';
import {
  identifierCounts,
  countVulnerabilityIdentifiers,
  vulnerabilityIdentifierKind,
  validVulnerabilityId,
  validateIdentifierCounts,
} from './publicVulnerabilityIdentifiers';

const wireVulnFinding = z
  .strictObject({
    findingId: z.string().min(1).max(69),
    cveId: z.string().min(1).max(21),
    ecosystem: reportEcosystem,
    packageName: z.string().min(1).max(128),
    installedVersion: z.string().min(1).max(80),
    severity: advisorySeverity,
    fixedVersion: z.string().max(80).nullable(),
    severitySources: z
      .array(reportSeveritySource)
      .min(1)
      .max(32)
      .refine((items) => items.every((source, index) => index === 0 || items[index - 1] < source))
      .optional(),
    provenanceRef: provenanceRef.optional(),
    advisory: advisoryV1.nullable().optional(),
  })
  .refine(
    (item) =>
      item.advisory == null ||
      (serializedBytes(item) <= 16384 &&
        vulnerabilityIdentifierKind(item.cveId) !== undefined &&
        validAdvisoryReferences(item.advisory, item.cveId)),
  );

const checkedImage = {
  analystReviewKeys: analystReviewKeysSchema.optional(),
  identifierCounts: identifierCounts.optional(),
  profile: publicProfile.optional(),
  outcome: z.literal('checked'),
  coverage: z.literal('image'),
  image: pinnedPublicImage,
};
const checkedFindings = {
  platform: z.literal('linux/amd64'),
  findingCount: z.number().int().nonnegative(),
  scannerVersion: z.string().min(1),
  checkedAt: z.string().min(1),
  findings: z.array(wireVulnFinding).max(100),
  nextCursor: z.number().int().nonnegative().nullable(),
};

const wireLegacyVuln = z.discriminatedUnion('outcome', [
  z.strictObject({
    ...checkedImage,
    ...archiveEvidence,
    ...checkedFindings,
  }),
  z
    .strictObject({
      ...reportFailureFields,
      findings: z.tuple([]),
      nextCursor: z.null(),
    })
    .refine(validFailureOutcome)
    .refine(consistentFailureReason, 'Несогласованная причина отказа CVE'),
  z.strictObject({
    profile: publicProfile.optional(),
    outcome: z.literal('unsupported'),
    coverage: z.literal('image'),
    reason: archiveReason,
    ...archiveEvidence,
    findings: z.tuple([]),
    nextCursor: z.null(),
  }),
]);

const wireV2Vuln = z
  .union([
    z.strictObject({
      ...checkedImage,
      ...checkedFindings,
      checkedAt: z.string(),
      ...savedCveEvidence,
    }),
    z.strictObject({
      profile: publicProfile.optional(),
      outcome: z.literal('unsupported'),
      coverage: z.literal('image'),
      reason: archiveReason,
      checkedAt: z.string(),
      findings: z.tuple([]),
      nextCursor: z.null(),
      ...savedCveEvidence,
    }),
  ])
  .refine(validateCveMetadata, 'Invalid saved CVE metadata');

const wireVuln = z
  .unknown()
  .transform<z.infer<typeof wireLegacyVuln> | z.infer<typeof wireV2Vuln>>((value, context) => {
    const parsed = (hasCveMetadata(value) ? wireV2Vuln : wireLegacyVuln).safeParse(value);

    if (!parsed.success) {
      context.addIssue({ code: 'custom', message: 'Invalid CVE report' });

      return z.NEVER;
    }

    return parsed.data;
  });

export type ScanVuln = BrowserCursor<z.infer<typeof wireVuln>> & { page?: ReportPages['vuln'] };
export type VulnFinding = z.infer<typeof wireVulnFinding>;
type CheckedPage = Extract<z.infer<typeof wireVuln>, { outcome: 'checked' }>;

function validateReviewKeys(page: CheckedPage) {
  if (!page.analystReviewKeys) {
    return;
  }

  const ids = new Set(
    page.findings
      .filter((row) => vulnerabilityIdentifierKind(row.cveId) === 'cve')
      .map((row) => row.findingId),
  );

  if (Object.keys(page.analystReviewKeys).some((id) => !ids.has(id))) {
    throw new CveReportContractError();
  }
}

function validatePageIdentifiers(page: CheckedPage) {
  // Preserve historical unmarked rows; Debian advisory namespaces remain public-only.
  if (
    page.findings.some((row) =>
      page.profile
        ? !validVulnerabilityId(row.cveId, row.ecosystem, page.profile)
        : row.cveId.startsWith('TEMP-') || row.cveId.startsWith('DLA-'),
    )
  ) {
    throw new CveReportContractError();
  }

  const expected = page.identifierCounts;

  if (!expected) {
    return;
  }

  const observed = countVulnerabilityIdentifiers(page.findings);
  const complete = page.findings.length === page.findingCount;

  for (const kind of ['debianTemp', 'cve', 'debianDla'] as const) {
    const count = observed[kind] ?? 0;
    const total = expected[kind] ?? 0;

    if (count > total || (complete && count !== total)) {
      throw new CveReportContractError();
    }
  }
}

function validatePageBounds(page: CheckedPage) {
  const length = page.findings.length;

  if (
    length > page.findingCount ||
    (page.nextCursor !== null && (length === 0 || page.nextCursor > page.findingCount))
  ) {
    throw new CveReportContractError();
  }

  // Include the array delimiters and commas in the existing one-MiB limit.
  const bytes = page.findings.reduce(
    (size, item) => size + (item.advisory == null ? 0 : serializedBytes(item.advisory)),
    2 + Math.max(0, length - 1),
  );

  if (bytes > 1_048_576) {
    throw new CveReportContractError();
  }
}

export function parseCurrentVuln(value: unknown, query?: VulnReportQuery, cursor?: string): ScanVuln {
  if (query) {
    return parseReportView(value, 'vuln', query, cursor, parseCurrentVuln);
  }

  try {
    assertPlainWire(value);
    const page = wireVuln.parse(value);

    if (page.outcome !== 'checked') {
      return page;
    }

    validateIdentifierCounts(page.profile, page.identifierCounts, page.findingCount, true);

    validateReviewKeys(page);
    validatePageIdentifiers(page);

    if (
      !validReportImage(page.image, page.profile) ||
      (!page.profile &&
        page.findings.some(
          (row) =>
            (row.ecosystem !== 'apk' && row.ecosystem !== 'npm') ||
            row.severitySources?.some((source) => !advisorySource.safeParse(source).success),
        ))
    ) {
      throw new CveReportContractError();
    }

    validatePageBounds(page);

    return { ...page, nextCursor: page.nextCursor === null ? null : String(page.nextCursor) };
  } catch {
    // Only the synchronous decoder is classified here, never the preceding HTTP request.
    throw new CveReportContractError();
  }
}

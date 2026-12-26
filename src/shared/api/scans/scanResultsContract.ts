import { z } from 'zod';
import {
  parseReportView,
  type ReportPages,
  type SecretReportQuery,
  type SbomReportQuery,
  type BrowserCursor,
} from './reportView';
import { assertPlainWire } from './vulnAdvisory';
import {
  pinnedPublicImage,
  publicProfile,
  validReportImage,
  reportEcosystem,
  reportOs,
} from './publicImageProfile';
import {
  consistentFailureReason,
  reportFailureFields,
  failureDetailFields,
  validFailureOutcome,
  sbomUnknown,
  wireCoverage,
} from './scanCheckContract';

const coverage = z
  .object({
    check: z.string(),
    status: z.enum(['checked', 'unsupported', 'not_authorized', 'failed', 'skipped']),
    ...failureDetailFields,
    reason: z.string().optional(),
    scannerVersion: z.string().optional(),
    dbVersion: z.string().optional(),
    findingCount: z.number().int().nonnegative().nullable().optional(),
    checksVersion: z.string().optional(),
    resourcePolicyVersion: z.string().optional(),
  })
  .refine(validFailureOutcome, 'Failure detail requires a failed outcome');
const finding = z.object({
  findingId: z.string(),
  category: z.string(),
  ruleId: z.string(),
  severity: z.string(),
  location: z.string().optional(),
  evidenceRef: z.string().optional(),
});

const results = z.object({
  findings: z.array(finding),
  nextCursor: z.string().nullable(),
  coverage: z.array(coverage),
});

export type ScanResults = Omit<z.infer<typeof results>, 'findings' | 'coverage'> & {
  findings: ScanFinding[];
  coverage: ScanCoverage[];
  page?: ReportPages['secret'];
};
export type ScanFinding = z.infer<typeof finding> & { line?: number | null };
export type ScanCoverage = z.infer<typeof coverage> & { checkedAt?: string };

export const parseScanResults = (value: unknown): ScanResults => {
  assertPlainWire(value);

  return results.parse(value);
};

const wireResults = z.object({
  findings: z.array(
    z.object({
      findingId: z.string(),
      ruleId: z.string(),
      line: z.number().nullable(),
      evidenceRef: z.string(),
    }),
  ),
  nextCursor: z.number().int().nonnegative().nullable(),
  coverage: wireCoverage.nullable(),
});

export function parseCurrentResults(value: unknown, query?: SecretReportQuery, cursor?: string): ScanResults {
  if (query) {
    const page = parseReportView(value, 'secret', query, cursor, parseCurrentResults);
    // Preserve only the meaningful nullable line, never the redacted evidence payload.
    const rows = (value as { findings: { line: number | null }[] }).findings;
    // The bridge already validated wireCoverage; only opt-in preserves a supplied stamp.
    const checkedAt = (value as { coverage: { checkedAt?: string } | null }).coverage?.checkedAt;

    return {
      ...page,
      coverage: page.coverage.map((item) =>
        item.check === 'Secrets' && checkedAt !== undefined ? { ...item, checkedAt } : item,
      ),
      findings: page.findings.map((item, index) => ({ ...item, line: rows[index].line })),
    };
  }

  assertPlainWire(value);
  const current = wireResults.parse(value);
  const secret = current.coverage;

  // An empty legacy page without coverage is absence, not a completed zero or a skipped check.
  if (secret === null) {
    if (current.findings.length || current.nextCursor !== null) {
      throw new Error('Находки без подтверждённого покрытия');
    }

    return { findings: [], nextCursor: null, coverage: [] };
  }

  return {
    findings: current.findings.map(({ findingId, ruleId }) => ({
      findingId,
      ruleId,
      category: 'secret',
      severity: 'unknown',
    })),
    nextCursor: current.nextCursor === null ? null : String(current.nextCursor),
    coverage: [
      {
        check: 'Secrets',
        status: secret.outcome,
        ...(secret.failureDetail ? { failureDetail: secret.failureDetail } : {}),
        reason: secret.reason ?? secret.errorCode ?? undefined,
        scannerVersion: secret.scannerVersion ?? undefined,
        ...(secret.outcome === 'checked' && secret.findingCount != null
          ? { findingCount: secret.findingCount }
          : {}),
      },
      { check: 'CVE', status: 'unsupported', reason: 'В текущем API проверка недоступна' },
      { check: 'SBOM', status: 'unsupported', reason: 'В текущем API проверка недоступна' },
    ],
  };
}

const sbomComponent = z.strictObject({
  ecosystem: reportEcosystem,
  name: z.string().min(1).max(128),
  version: z.string().min(1).max(80),
});
const wireSbom = z.discriminatedUnion('outcome', [
  z.strictObject({
    profile: publicProfile.optional(),
    outcome: z.literal('unsupported'),
    coverage: z.literal('image'),
    reason: sbomUnknown,
    components: z.tuple([]),
    nextCursor: z.null(),
  }),
  z.strictObject({
    profile: publicProfile.optional(),
    outcome: z.literal('checked'),
    coverage: z.literal('image'),
    image: pinnedPublicImage,
    platform: z.literal('linux/amd64'),
    os: z.union([
      reportOs,
      z.strictObject({ name: z.literal('alpine'), version: z.string().min(1).max(80) }),
    ]),
    componentCount: z.number().int().positive(),
    scannerVersion: z.string().min(1),
    checkedAt: z.string().min(1),
    components: z.array(sbomComponent).max(100),
    nextCursor: z.number().int().nonnegative().nullable(),
  }),
  z
    .strictObject({
      ...reportFailureFields,
      components: z.tuple([]),
      nextCursor: z.null(),
    })
    .refine(validFailureOutcome)
    .refine(consistentFailureReason, 'Несогласованная причина отказа SBOM'),
]);

export type ScanSbom = BrowserCursor<z.infer<typeof wireSbom>> & { page?: ReportPages['sbom'] };

export function parseCurrentSbom(value: unknown, query?: SbomReportQuery, cursor?: string): ScanSbom {
  if (query) {
    return parseReportView(value, 'sbom', query, cursor, parseCurrentSbom);
  }

  assertPlainWire(value);
  const page = wireSbom.parse(value);

  if (page.outcome !== 'checked') {
    return page;
  }

  if (
    !validReportImage(page.image, page.profile) ||
    (page.profile && !reportOs.safeParse(page.os).success) ||
    (!page.profile &&
      (page.os.name !== 'alpine' ||
        page.components.some((row) => row.ecosystem !== 'apk' && row.ecosystem !== 'npm')))
  ) {
    throw new Error('Недопустимый профиль SBOM');
  }

  if (
    page.components.length > page.componentCount ||
    (page.nextCursor !== null && (page.components.length === 0 || page.nextCursor > page.componentCount))
  ) {
    throw new Error('Недопустимая страница SBOM');
  }

  return { ...page, nextCursor: page.nextCursor === null ? null : String(page.nextCursor) };
}

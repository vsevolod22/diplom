import { z } from 'zod';
import { scanChecks } from './types';
import { cveMetadataFields, hasCveMetadata, validateCveMetadata } from './cveDbMetadata';
import { wireConfigCoverage } from './imageConfigReport';
import { imageFailureDetailSchema, type ImageFailureDetail } from './imageFailure';

// Optional evidence belongs only to failed checks, including after wire-to-UI normalization.
export function validFailureOutcome(item: {
  outcome?: string;
  status?: string;
  failureDetail?: ImageFailureDetail;
}): boolean {
  return (
    !Object.hasOwn(item, 'failureDetail') ||
    ((item.outcome ?? item.status) === 'failed' && item.failureDetail !== undefined)
  );
}

export const failureDetailFields = { failureDetail: imageFailureDetailSchema.optional() };

export const checkName = z.enum(scanChecks);
export const wireOutcome = z.enum(['checked', 'failed', 'unsupported', 'skipped', 'not_authorized']);

export const failureCode = z.enum(['SCAN_FAILED', 'SCAN_TIMEOUT', 'SCAN_UNAVAILABLE']);
const archiveFailureReason = z.enum(['SCAN_FAILED', 'SCAN_TIMEOUT', 'DB_UNAVAILABLE']);
export const reportFailureFields = {
  outcome: z.literal('failed'),
  coverage: z.literal('image'),
  ...failureDetailFields,
  errorCode: failureCode,
  reason: archiveFailureReason.optional(),
};

export function consistentFailureReason(page: {
  reason?: z.infer<typeof archiveFailureReason>;
  errorCode: z.infer<typeof failureCode>;
}) {
  return (
    page.reason === undefined ||
    page.errorCode === (page.reason === 'SCAN_TIMEOUT' ? 'SCAN_TIMEOUT' : 'SCAN_FAILED')
  );
}

export const archiveReason = z.enum([
  'SCAN_FAILED',
  'SCAN_TIMEOUT',
  'DB_UNAVAILABLE',
  'OS_EOL',
  'OS_UNKNOWN',
  'NODE_INVENTORY_ABSENT',
  'NODE_INVENTORY_UNKNOWN',
]);
const subCoverage = z.discriminatedUnion('outcome', [
  z.strictObject({ outcome: z.literal('checked') }),
  z.strictObject({ outcome: z.literal('unsupported'), reason: archiveReason }),
]);
const dbTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{1,9}Z$/);
const dbIdentity = z
  .strictObject({
    envelopeVersion: z.literal(1),
    signer: z.literal('local-db-operator-v1'),
    source: z.string().regex(/^ghcr\.io\/aquasecurity\/trivy-db@sha256:[a-f0-9]{64}$/),
    schemaVersion: z.literal(2),
    manifestDigest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
    artifactSha256: z.string().regex(/^[a-f0-9]{64}$/),
    metadataSha256: z.string().regex(/^[a-f0-9]{64}$/),
    dbSha256: z.string().regex(/^[a-f0-9]{64}$/),
    updatedAt: dbTime,
    downloadedAt: dbTime,
    nextUpdate: dbTime,
  })
  .refine((db) => db.source === `ghcr.io/aquasecurity/trivy-db@${db.manifestDigest}`);
export const archiveEvidence = {
  os: subCoverage.optional(),
  node: subCoverage.optional(),
  db: dbIdentity.optional(),
};
export const savedCveEvidence = {
  db: dbIdentity,
  os: subCoverage.optional(),
  node: subCoverage.optional(),
  ...cveMetadataFields,
};

export const sbomUnknown = z.literal('SBOM_INVENTORY_UNKNOWN');
export const checkReason = z.union([archiveReason, sbomUnknown]);

// Browser scan endpoints currently expose this limited wire shape; new fields require review before display.
// Legacy nonchecked zero is tolerated, but never becomes a confirmed count.
export const wireCoverage = z
  .strictObject({
    findingCount: z.number().int().nonnegative().nullable().optional(),
    check: z.literal('secret'),
    coverage: z.literal('image'),
    outcome: wireOutcome,
    ...failureDetailFields,
    errorCode: z.string().nullable(),
    scannerVersion: z.string().nullable(),
    reason: archiveReason.optional(),
    checkedAt: z.string().datetime().optional(),
  })
  .refine(validFailureOutcome, 'Failure detail requires a failed outcome')
  .refine((item) =>
    item.outcome === 'checked'
      ? item.findingCount != null
      : item.findingCount == null || item.findingCount === 0,
  );

const wireSbomResult = z.discriminatedUnion('outcome', [
  z.strictObject({
    check: z.literal('sbom'),
    coverage: z.literal('image'),
    outcome: z.literal('checked'),
    componentCount: z.number().int().positive(),
    scannerVersion: z.string(),
    checkedAt: z.string(),
  }),
  z
    .strictObject({
      check: z.literal('sbom'),
      coverage: z.literal('image'),
      outcome: z.literal('failed'),
      ...failureDetailFields,
      errorCode: failureCode,
    })
    .refine(validFailureOutcome),
]);

const wireVulnResult = z.discriminatedUnion('outcome', [
  z.strictObject({
    check: z.literal('vuln'),
    coverage: z.literal('image'),
    outcome: z.literal('checked'),
    findingCount: z.number().int().nonnegative(),
    scannerVersion: z.string().min(1),
    checkedAt: z.string().min(1),
  }),
  z
    .strictObject({
      check: z.literal('vuln'),
      coverage: z.literal('image'),
      outcome: z.literal('failed'),
      ...failureDetailFields,
      errorCode: failureCode,
    })
    .refine(validFailureOutcome),
]);

const wireArchiveCheck = z
  .strictObject({
    check: checkName,
    coverage: z.literal('image'),
    outcome: wireOutcome,
    ...failureDetailFields,
    reason: checkReason.optional(),
    errorCode: failureCode.nullable(),
    scannerVersion: z.literal('0.69.3'),
    checksVersion: z.string().min(1).max(80),
    checkedAt: z.string().datetime(),
    findingCount: z.number().int().nonnegative().nullable().optional(),
    componentCount: z.number().int().nonnegative().optional(),
    ...archiveEvidence,
  })
  .refine(validFailureOutcome, 'Failure detail requires a failed outcome')
  .refine(
    (item) =>
      item.check !== 'secret' ||
      (item.outcome === 'checked' ? item.findingCount != null : item.findingCount == null),
  )
  .refine(
    (item) =>
      item.reason !== sbomUnknown.value ||
      (item.check === 'sbom' &&
        item.outcome === 'unsupported' &&
        item.errorCode === null &&
        item.componentCount === undefined &&
        item.findingCount == null),
  );

export const wireV2Check = z
  .union([
    z.strictObject({
      check: z.literal('vuln'),
      coverage: z.literal('image'),
      outcome: z.literal('checked'),
      findingCount: z.number().int().nonnegative(),
      scannerVersion: z.string().min(1),
      checkedAt: z.string(),
      ...savedCveEvidence,
    }),
    z
      .strictObject({
        check: z.literal('vuln'),
        coverage: z.literal('image'),
        outcome: z.enum(['checked', 'unsupported']),
        reason: archiveReason.optional(),
        errorCode: z.null(),
        scannerVersion: z.literal('0.69.3'),
        checksVersion: z.string().min(1).max(80),
        checkedAt: z.string(),
        findingCount: z.number().int().nonnegative().optional(),
        ...savedCveEvidence,
      })
      .refine((item) =>
        item.outcome === 'checked'
          ? item.findingCount != null && item.reason === undefined
          : item.findingCount === undefined && item.reason !== undefined,
      ),
  ])
  .refine(validateCveMetadata, 'Invalid saved CVE metadata');

const legacyCheck = z.union([wireCoverage, wireSbomResult, wireVulnResult]);

function checkSchema(value: unknown) {
  // A version marker commits the check to its stricter contract. Never retry as legacy.
  if (hasCveMetadata(value)) {
    return wireV2Check;
  }

  if (value && typeof value === 'object') {
    if ('check' in value && value.check === 'config') {
      return wireConfigCoverage;
    }

    if ('checksVersion' in value) {
      return wireArchiveCheck;
    }
  }

  return legacyCheck;
}

export const wirePerCheck = z.unknown().transform((value, context) => {
  const parsed = checkSchema(value).safeParse(value);

  if (!parsed.success) {
    context.addIssue({ code: 'custom', message: 'Invalid check coverage' });

    return z.NEVER;
  }

  return parsed.data;
});

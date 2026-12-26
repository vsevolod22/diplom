import { z } from 'zod';
import { scanChecks, type ScanCheck, type ScanProgress } from './types';
import { cveMetadataFields, hasCveMetadata } from './cveDbMetadata';
import { assertPlainWire } from './vulnAdvisory';
import { imageConfigReport, wireConfigCoverage } from './imageConfigReport';
import { pinnedPublicImage, publicProfile, validReportImage } from './publicImageProfile';
import { identifierCounts, validateIdentifierCounts } from './publicVulnerabilityIdentifiers';
import {
  archiveEvidence,
  archiveReason,
  checkName,
  checkReason,
  failureDetailFields,
  sbomUnknown,
  validFailureOutcome,
  wireOutcome,
  wirePerCheck,
  wireV2Check,
} from './scanCheckContract';

const state = z.enum(['queued', 'running', 'cancelling', 'completed', 'partial', 'failed', 'cancelled']);

const wireChecks = z
  .array(checkName)
  .min(1)
  .max(4)
  .refine(
    (checks) =>
      checks.every(
        (check, index) => index === 0 || scanChecks.indexOf(checks[index - 1]) < scanChecks.indexOf(check),
      ),
    'Проверки должны быть отсортированы без повторов',
  );
const progressSchema = z
  .strictObject({
    basis: z.literal('durable-outcomes-v1'),
    requestedChecks: wireChecks,
    outcomes: z.partialRecord(checkName, wireOutcome.nullable()),
    resolvedChecks: z.number().int().min(0).max(4),
    checkedChecks: z.number().int().min(0).max(4),
  })
  .refine(
    (progress) =>
      Object.keys(progress.outcomes).every((check) =>
        progress.requestedChecks.includes(check as ScanCheck),
      ) &&
      progress.resolvedChecks ===
        Object.values(progress.outcomes).filter((outcome) => outcome != null).length &&
      progress.checkedChecks ===
        Object.values(progress.outcomes).filter((outcome) => outcome === 'checked').length,
    'Несогласованный durable progress',
  );

function validateStatusProgress(
  progress: ScanProgress | undefined,
  checks: ScanCheck[] | undefined,
  perCheck: Partial<Record<ScanCheck, { outcome: string } | null>> | undefined,
  state: string,
): void {
  if (!progress) {
    return;
  }

  if (JSON.stringify(progress.requestedChecks) !== JSON.stringify(checks)) {
    throw new Error('Несогласованный набор progress');
  }

  const active = ['queued', 'running', 'cancelling'].includes(state);

  if (
    (state === 'queued' && progress.resolvedChecks !== 0) ||
    (active && Object.values(perCheck ?? {}).some((item) => item != null))
  ) {
    throw new Error('Промежуточный progress не является отчётом');
  }

  if (
    !active &&
    checks?.some((check) => (progress.outcomes[check] ?? null) !== (perCheck?.[check]?.outcome ?? null))
  ) {
    throw new Error('Progress не совпадает с опубликованным отчётом');
  }
}

const status = z.object({
  analystReviewAvailable: z.literal(true).optional(),
  progress: progressSchema.optional(),
  identifierCounts: identifierCounts.optional(),
  profile: publicProfile.optional(),
  config: imageConfigReport.optional(),
  scanId: z.string(),
  state,
  stage: z.string().optional(),
  percent: z.number().min(0).max(100).nullable().optional(),
  imageReference: z.string().optional(),
  digest: z.string().optional(),
  platform: z.string().optional(),
  createdAt: z.iso.datetime().optional(),
  updatedAt: z.string().optional(),
  check: checkName.optional(),
  checks: z.array(checkName).optional(),
  perCheck: z
    .partialRecord(
      checkName,
      z
        .object({
          check: checkName,
          coverage: z.literal('image'),
          outcome: z.enum(['checked', 'failed', 'unsupported', 'skipped', 'not_authorized']),
          ...failureDetailFields,
          errorCode: z.string().nullable().optional(),
          scannerVersion: z.string().nullable().optional(),
          findingCount: z.number().int().nonnegative().nullable().optional(),
          componentCount: z.number().int().nonnegative().optional(),
          reason: z
            .union([
              checkReason,
              z.enum([
                'CHECK_DISABLED',
                'USER_NOT_RESOLVABLE',
                'OCI_IDENTITY_REJECTED',
                'CONFIG_LIMIT_EXCEEDED',
                'INVALID_CONFIG',
              ]),
            ])
            .optional(),
          ...archiveEvidence,
          resultContractVersion: cveMetadataFields.resultContractVersion.optional(),
          dbPolicy: cveMetadataFields.dbPolicy.optional(),
          usableUntil: cveMetadataFields.usableUntil.optional(),
          workerCheckedAt: cveMetadataFields.workerCheckedAt.optional(),
          checksVersion: z.string().max(80).optional(),
          resourcePolicyVersion: z.string().max(80).optional(),
          supportedRuleIds: z.array(z.string()).optional(),
          completedRuleIds: z.array(z.string()).optional(),
          checkedAt: z.string().max(40).optional(),
        })
        .refine(validFailureOutcome, 'Failure detail requires a failed outcome')
        .nullable(),
    )
    .optional(),
});

export type ScanStatus = z.infer<typeof status>;

export const parseScanStatus = (value: unknown): ScanStatus => {
  assertPlainWire(value);
  const parsed = status.parse(value);
  for (const [key, item] of Object.entries((value as ScanStatus).perCheck ?? {})) {
    if (hasCveMetadata(item)) {
      if (key !== 'vuln') {
        throw new Error('Invalid CVE metadata category');
      }

      wireV2Check.parse(item);
    }
  }
  for (const [key, item] of Object.entries(parsed.perCheck ?? {})) {
    if (!item) {
      continue;
    }

    if (key === 'config') {
      wireConfigCoverage.parse(item);
    } else if (
      item.reason !== undefined &&
      !(
        key === 'sbom' &&
        item.check === 'sbom' &&
        item.outcome === 'unsupported' &&
        item.componentCount === undefined &&
        item.errorCode == null &&
        item.reason === sbomUnknown.value
      )
    ) {
      archiveReason.parse(item.reason);
    }
  }
  validateStatusProgress(parsed.progress, parsed.checks, parsed.perCheck, parsed.state);

  if (
    parsed.progress &&
    (parsed.percent != null ||
      (['queued', 'running', 'cancelling'].includes(parsed.state) && parsed.config !== undefined))
  ) {
    throw new Error('Durable progress не является процентом или промежуточным config');
  }

  validateIdentifierCounts(
    parsed.profile,
    parsed.identifierCounts,
    parsed.perCheck?.vuln?.findingCount,
    parsed.perCheck?.vuln?.outcome === 'checked',
  );

  return parsed;
};

export const wireStatus = z.object({
  analystReviewAvailable: z.literal(true).optional(),
  progress: progressSchema.optional(),
  identifierCounts: identifierCounts.optional(),
  profile: publicProfile.optional(),
  config: imageConfigReport.optional(),
  imageReference: pinnedPublicImage.optional(),
  scanId: z.string(),
  state: z.enum(['queued', 'running', 'completed', 'partial', 'failed', 'cancelled']),
  createdAt: z.iso.datetime().optional(),
  digest: z
    .string()
    .regex(/^sha256:[a-f0-9]{64}$/)
    .optional(),
  platform: z.literal('linux/amd64').optional(),
  check: checkName.nullable().optional(),
  checks: wireChecks.optional(),
  perCheck: z.partialRecord(checkName, wirePerCheck.nullable()).optional(),
  result: wirePerCheck.nullable(),
});

type WireStatus = z.infer<typeof wireStatus>;

function validateStatusTarget(current: WireStatus): void {
  if (current.profile && (!current.imageReference || !current.digest || current.platform !== 'linux/amd64')) {
    throw new Error('Нет закреплённой public-цели');
  }

  if (
    current.imageReference &&
    (!validReportImage(current.imageReference, current.profile) ||
      (current.digest && !current.imageReference.endsWith(`@${current.digest}`)) ||
      (current.profile && (!current.digest || current.platform !== 'linux/amd64')))
  ) {
    throw new Error('Несогласованная закреплённая цель');
  }
}

function resolveStatusChecks(current: WireStatus) {
  const checks =
    current.checks ??
    (current.check || current.result ? [current.check ?? current.result!.check] : undefined);
  const perCheck =
    current.perCheck ?? (checks?.length === 1 ? { [checks[0]]: current.result ?? null } : undefined);
  validateStatusProgress(current.progress, current.checks, perCheck, current.state);

  if (current.progress && ['queued', 'running'].includes(current.state) && current.result !== null) {
    throw new Error('Промежуточный progress не является результатом');
  }

  if (
    checks &&
    perCheck &&
    (Object.keys(perCheck).some(
      (key) =>
        !checks.includes(key as ScanCheck) ||
        (perCheck[key as ScanCheck] != null && perCheck[key as ScanCheck]?.check !== key),
    ) ||
      checks.some((key) => !(key in perCheck)))
  ) {
    throw new Error('Недопустимый статус проверок');
  }

  if (current.result && (hasCveMetadata(current.result) || hasCveMetadata(perCheck?.vuln))) {
    const actual = wireV2Check.parse(current.result);
    const expected = wireV2Check.parse(perCheck?.vuln);

    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error('Inconsistent CVE result and perCheck');
    }
  }

  const vulnCheck = perCheck?.vuln;
  validateIdentifierCounts(
    current.profile,
    current.identifierCounts,
    vulnCheck && 'findingCount' in vulnCheck ? vulnCheck.findingCount : undefined,
    vulnCheck?.outcome === 'checked',
  );

  return { checks, perCheck };
}

function validateStatusConfig(
  current: WireStatus,
  checks: WireStatus['checks'],
  perCheck: WireStatus['perCheck'],
): void {
  if (current.config) {
    if (
      (current.config.config.outcome === 'skipped') === (checks?.includes('config') === true) ||
      current.config.findings.some(
        (finding) => finding.manifestDigest !== current.digest || current.platform !== 'linux/amd64',
      )
    ) {
      throw new Error('Недопустимая цель config');
    }

    if (checks?.includes('config')) {
      const expected = {
        check: 'config',
        coverage: 'image',
        ...current.config.config,
        checksVersion: current.config.checksVersion,
        resourcePolicyVersion: current.config.resourcePolicyVersion,
        supportedRuleIds: current.config.supportedRuleIds,
        completedRuleIds: current.config.completedRuleIds,
        findingCount: current.config.findings.length,
      };
      const actual = perCheck?.config;

      if (
        !actual ||
        Object.keys(expected).some(
          (key) =>
            JSON.stringify(actual[key as keyof typeof actual]) !==
            JSON.stringify(expected[key as keyof typeof expected]),
        )
      ) {
        throw new Error('Несогласованный config outcome');
      }
    }
  } else if (perCheck?.config != null) {
    throw new Error('Нет config evidence');
  }
}

export function parseCurrentStatus(value: unknown): ScanStatus {
  assertPlainWire(value);
  const current = wireStatus.parse(value);
  validateStatusTarget(current);
  const { checks, perCheck } = resolveStatusChecks(current);
  validateStatusConfig(current, checks, perCheck);

  return {
    scanId: current.scanId,
    state: current.state,
    percent: null,
    ...(current.createdAt ? { createdAt: current.createdAt } : {}),
    ...(current.state === 'completed' && current.analystReviewAvailable
      ? { analystReviewAvailable: true as const }
      : {}),
    ...(current.progress ? { progress: current.progress } : {}),
    ...(current.profile ? { profile: current.profile } : {}),
    ...(current.identifierCounts ? { identifierCounts: current.identifierCounts } : {}),
    ...(current.config ? { config: current.config } : {}),
    ...(checks ? { checks, perCheck, ...(checks.length === 1 ? { check: checks[0] } : {}) } : {}),
    ...(current.digest && current.platform ? { digest: current.digest, platform: current.platform } : {}),
    ...(current.imageReference ? { imageReference: current.imageReference } : {}),
  };
}

const eventHint = z.object({ scanId: z.string().uuid(), state: state, percent: z.null() });
export function parseScanEventHint(value: unknown, scanId: string): boolean {
  const parsed = eventHint.safeParse(value);

  return parsed.success && parsed.data.scanId === scanId;
}

export function reconcileSnapshot(current: ScanStatus, incoming: ScanStatus): ScanStatus {
  if (incoming.scanId !== current.scanId) {
    return current;
  }

  const terminal = ['completed', 'partial', 'failed', 'cancelled'];

  if (terminal.includes(current.state) && !terminal.includes(incoming.state)) {
    return current;
  }

  // No comparable server revision: only the subsequent GET snapshot can be authoritative.
  return incoming;
}

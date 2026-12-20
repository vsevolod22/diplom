import { z } from 'zod';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import { publicImageReference } from '@/shared/api/scans/publicImageProfile';
import {
  imageFailureDetailSchema,
  presentImageFailure,
  type ImageFailureDetail,
} from '@/shared/api/scans/imageFailure';
import { repositoryFromReference } from './model/imageSelection';

export const pinnedExample = {
  label: 'nginx · закреплённый пример с большим числом находок',
  reference:
    'registry-1.docker.io/library/nginx@sha256:0dcc88822d45581e65ae329f8be769762bf628d3b2bb7d2a077d4aa5c98b30e3',
  scannable: false,
};
export const imageReferenceError = 'Укажите публичный образ Docker Hub с тегом или SHA-256.';
export const availabilityTimeoutMessage = 'Истекло время ожидания ответа о доступности.';

const eligibilityProfile = z.enum([
  'alpine-only',
  'isolated-exact-profile',
  'qualified-exact-profile',
  'public-hub-profile',
  'unsupported',
]);

export type ImageSuggestion = {
  label: string;
  reference: string;
  scannable: boolean;
  reason?: string;
  kind?: 'tag' | 'repository';
  tagConfirmed?: boolean;
  eligibility?: z.infer<typeof eligibilityProfile>;
  allowedCheckSets?: readonly (readonly string[])[];
  qualificationId?: string;
};

const checkSetSchema = z
  .array(z.enum(scanChecks))
  .min(1)
  .max(4)
  .refine(
    (set) => JSON.stringify(set) === JSON.stringify(scanChecks.filter((check) => set.includes(check))),
    'Invalid canonical check set',
  );

const allowedCheckSets = z.array(checkSetSchema).max(15);
const qualificationId = z.string().max(64).optional();

export const eligibilitySchema = z
  .object({
    imageReference: publicImageReference,
    eligible: z.boolean(),
    eligibility: eligibilityProfile,
    allowedCheckSets,
    qualificationId,
    reason: z.enum(['READY', 'UNSUPPORTED_SCAN', 'SCANNER_UNAVAILABLE', 'DB_UNAVAILABLE']),
    failureDetail: imageFailureDetailSchema.optional(),
  })
  .strict()
  .superRefine((result, context) => {
    const sets = result.allowedCheckSets;
    const inconsistentReason = result.eligible !== (result.reason === 'READY');
    const unexpectedFailure =
      result.failureDetail !== undefined && (result.eligible || result.reason !== 'SCANNER_UNAVAILABLE');
    const duplicateSets = new Set(sets.map((set) => set.join(','))).size !== sets.length;
    const unsupportedWithAccess =
      result.eligibility === 'unsupported' &&
      (result.eligible || sets.length > 0 || !!result.qualificationId);
    const invalidQualification =
      result.eligibility === 'qualified-exact-profile' &&
      (!result.qualificationId || !sets.length || sets.some((set) => set.includes('config')));

    if (
      inconsistentReason ||
      unexpectedFailure ||
      duplicateSets ||
      unsupportedWithAccess ||
      invalidQualification
    ) {
      context.addIssue({ code: 'custom', message: 'Invalid current eligibility' });
    }
  });

const discoveryItem = z.object({
  label: z
    .string()
    .min(1)
    .max(255 + ' · '.length + 128),
  reference: z
    .string()
    .regex(
      /^registry-1\.docker\.io\/[a-z0-9._/-]+(?::[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}|@sha256:[a-f0-9]{64})$/,
    ),
  scannable: z.boolean(),
  eligibility: eligibilityProfile,
  allowedCheckSets: allowedCheckSets.optional(),
  qualificationId,
  reason: z.string().min(1).max(256),
  kind: z.enum(['tag', 'repository']),
  tagConfirmed: z.boolean(),
  checks: z.object({
    secret: z.boolean(),
    sbom: z.boolean(),
    vuln: z.enum(['conditional', 'unsupported']),
  }),
});

function matchesProfile({ eligibility, reference, scannable }: z.infer<typeof discoveryItem>) {
  switch (eligibility) {
    case 'public-hub-profile':
      return !scannable && publicImageReference.safeParse(reference).success;
    case 'unsupported':
      return !scannable;
    case 'alpine-only':
      return scannable && reference.startsWith('registry-1.docker.io/library/alpine:');
    case 'isolated-exact-profile':
    case 'qualified-exact-profile':
      return scannable && /^registry-1\.docker\.io\/library\/nginx@sha256:[a-f0-9]{64}$/.test(reference);
  }
}

function validDiscoveryItem(item: z.infer<typeof discoveryItem>) {
  const { checks } = item;
  const hasRequiredChecks = checks.secret && checks.sbom && checks.vuln === 'conditional';
  const consistentTag = item.tagConfirmed === (item.kind === 'tag');

  return matchesProfile(item) && (!item.scannable || hasRequiredChecks) && consistentTag;
}

export const searchPageSchema = z
  .object({
    items: z.array(discoveryItem).max(12),
    nextCursor: z
      .string()
      .regex(/^[a-f0-9]{48}$/)
      .nullable(),
    state: z.enum(['more-available', 'terminal', 'quota-exhausted']),
    loaded: z.number().int().min(0).max(60),
    pages: z.number().int().min(1).max(5),
    policy: z.object({
      pageSize: z.literal(12),
      maxPages: z.literal(5),
      maxCandidates: z.literal(60),
      maxActivePerProcess: z.literal(8),
      maxActivePerSubject: z.literal(2),
      maxRequestsPerSubject: z.literal(30),
      rateWindowMs: z.literal(60_000),
      maxSessions: z.literal(1024),
      maxRateEntries: z.literal(1024),
      scope: z.literal('process-local'),
    }),
  })
  .superRefine((page, context) => {
    const hasMore = page.state === 'more-available';
    const cursorMismatch = hasMore !== (page.nextCursor !== null);

    if (cursorMismatch || page.loaded < page.items.length || !page.items.every(validDiscoveryItem)) {
      context.addIssue({ code: 'custom', message: 'Invalid discovery eligibility' });
    }
  });

export const formSchema = z.object({
  imageReference: publicImageReference,
  checks: z.array(z.enum(scanChecks)).min(1, 'Выберите хотя бы одну проверку'),
});

export type FormValues = z.infer<typeof formSchema>;
export type ImageEligibility = z.infer<typeof eligibilitySchema>;

export function failureDetailMessage(value: ImageFailureDetail, phase: 'preflight' | 'create'): string {
  const detail = presentImageFailure(value);

  if (value.reason === 'IMAGE_NOT_ACCESSIBLE') {
    return 'Образ недоступен. Проверьте адрес и публичность репозитория.';
  }

  if (value.reason === 'RESOURCE_LIMIT' && value.resource) {
    return `${detail.description} Выберите меньшую сборку.`;
  }

  if (value.reason === 'REGISTRY_RATE_LIMITED') {
    return `${detail.title}. Время восстановления неизвестно.`;
  }

  if (phase === 'preflight' && value.reason === 'DEADLINE_EXCEEDED') {
    return availabilityTimeoutMessage;
  }

  if (phase === 'preflight' && ['REGISTRY_UNAVAILABLE', 'SCANNER_FAILED'].includes(value.reason)) {
    return `${detail.title}. ${detail.description}`;
  }

  return `${detail.title}.`;
}

export function discoveryRepositories(suggestions: readonly ImageSuggestion[]): string[] {
  return [
    ...new Set(
      suggestions.flatMap((target) => {
        const name = repositoryFromReference(target.reference);

        return name ? [name] : [];
      }),
    ),
  ];
}

export function deriveScanCreateSelection({
  localEligibility,
  imageReference,
}: {
  localEligibility: ImageEligibility | null;
  imageReference: string;
}) {
  const localSelected =
    localEligibility?.imageReference === imageReference &&
    localEligibility.eligibility === 'qualified-exact-profile';
  const localCheckSets = localSelected ? localEligibility.allowedCheckSets : [];

  return { localSelected, localCheckSets };
}

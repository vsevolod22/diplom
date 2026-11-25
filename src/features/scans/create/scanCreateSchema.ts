import { z } from 'zod';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import { publicImageReference } from '@/shared/api/scans/publicImageProfile';
import { imageFailureDetailSchema, presentImageFailure, type ImageFailureDetail } from '@/shared/api/scans/imageFailure';
import { repositoryFromReference } from '@/pages/scans/imageSelection';

export const pinnedExample = { label: 'nginx · закреплённый пример с большим числом находок', reference: 'registry-1.docker.io/library/nginx@sha256:0dcc88822d45581e65ae329f8be769762bf628d3b2bb7d2a077d4aa5c98b30e3', scannable: false };
export type ImageSuggestion = { label: string; reference: string; scannable: boolean; reason?: string; kind?: 'tag' | 'repository'; tagConfirmed?: boolean;
  eligibility?: 'alpine-only' | 'isolated-exact-profile' | 'qualified-exact-profile' | 'public-hub-profile' | 'unsupported'; allowedCheckSets?: readonly (readonly string[])[]; qualificationId?: string };
const checkSetSchema = z.array(z.enum(scanChecks)).min(1).max(4).refine(set =>
  JSON.stringify(set) === JSON.stringify(scanChecks.filter(check => set.includes(check))), 'Invalid canonical check set');
export const eligibilitySchema = z.object({ imageReference: publicImageReference, eligible: z.boolean(),
  eligibility: z.enum(['alpine-only', 'isolated-exact-profile', 'qualified-exact-profile', 'public-hub-profile', 'unsupported']),
  allowedCheckSets: z.array(checkSetSchema).max(15), qualificationId: z.string().max(64).optional(),
  reason: z.enum(['READY', 'UNSUPPORTED_SCAN', 'SCANNER_UNAVAILABLE', 'DB_UNAVAILABLE']),
  failureDetail: imageFailureDetailSchema.optional() }).strict().superRefine((result, context) => {
    if (result.eligible !== (result.reason === 'READY') ||
      result.failureDetail !== undefined && (result.eligible || result.reason !== 'SCANNER_UNAVAILABLE') ||
      new Set(result.allowedCheckSets.map(set => set.join(','))).size !== result.allowedCheckSets.length ||
      result.eligibility === 'unsupported' && (result.eligible || result.allowedCheckSets.length || result.qualificationId) ||
      result.eligibility === 'qualified-exact-profile' && (!result.qualificationId || !result.allowedCheckSets.length || result.allowedCheckSets.some(set => set.includes('config')))) {
      context.addIssue({ code: 'custom', message: 'Invalid current eligibility' });
    }
  });
export const searchPageSchema = z.object({
  items: z.array(z.object({ label: z.string().min(1).max(255 + ' · '.length + 128), reference: z.string().regex(/^registry-1\.docker\.io\/[a-z0-9._/-]+(?::[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}|@sha256:[a-f0-9]{64})$/), scannable: z.boolean(), eligibility: z.enum(['alpine-only', 'isolated-exact-profile', 'qualified-exact-profile', 'public-hub-profile', 'unsupported']), allowedCheckSets: z.array(checkSetSchema).max(15).optional(), qualificationId: z.string().max(64).optional(), reason: z.string().min(1).max(256), kind: z.enum(['tag', 'repository']), tagConfirmed: z.boolean(), checks: z.object({ secret: z.boolean(), sbom: z.boolean(), vuln: z.enum(['conditional', 'unsupported']) }) })).max(12),
  nextCursor: z.string().regex(/^[a-f0-9]{48}$/).nullable(), state: z.enum(['more-available', 'terminal', 'quota-exhausted']), loaded: z.number().int().min(0).max(60), pages: z.number().int().min(1).max(5),
  policy: z.object({ pageSize: z.literal(12), maxPages: z.literal(5), maxCandidates: z.literal(60), maxActivePerProcess: z.literal(8), maxActivePerSubject: z.literal(2), maxRequestsPerSubject: z.literal(30), rateWindowMs: z.literal(60_000), maxSessions: z.literal(1024), maxRateEntries: z.literal(1024), scope: z.literal('process-local') }),
}).superRefine((page, context) => {
  if ((page.state === 'more-available') !== (page.nextCursor !== null) || page.loaded < page.items.length || page.items.some(item => (item.eligibility === 'public-hub-profile' ? item.scannable || !publicImageReference.safeParse(item.reference).success : item.scannable !== (item.eligibility !== 'unsupported')) || (item.eligibility === 'alpine-only' && !item.reference.startsWith('registry-1.docker.io/library/alpine:')) || (['isolated-exact-profile', 'qualified-exact-profile'].includes(item.eligibility) && !/^registry-1\.docker\.io\/library\/nginx@sha256:[a-f0-9]{64}$/.test(item.reference)) || (item.scannable && (!item.checks.secret || !item.checks.sbom || item.checks.vuln !== 'conditional')) || item.tagConfirmed !== (item.kind === 'tag'))) context.addIssue({ code: 'custom', message: 'Invalid discovery eligibility' });
});
export const formSchema = z.object({
  imageReference: publicImageReference,
  checks: z.array(z.enum(scanChecks)).min(1, 'Выберите хотя бы одну проверку'),
});

export type FormValues = z.infer<typeof formSchema>;
export type ImageEligibility = z.infer<typeof eligibilitySchema>;

export function failureDetailMessage(value: ImageFailureDetail): string {
  const detail = presentImageFailure(value);
  return `${detail.title}. ${detail.description} ${detail.nextStep}`;
}

export function discoveryRepositories(suggestions: readonly ImageSuggestion[]): string[] {
  return [...new Set(suggestions.flatMap(target => {
    const name = repositoryFromReference(target.reference);
    return name ? [name] : [];
  }))];
}

export function deriveScanCreateSelection({
  localEligibility, imageReference, eligibilityBusy, checkIdentity, restoredAttempt, recoveryApproval, epoch,
}: {
  localEligibility: ImageEligibility | null;
  imageReference: string;
  eligibilityBusy: boolean;
  checkIdentity: string;
  restoredAttempt: boolean;
  recoveryApproval: string;
  epoch: number;
}) {
  const localSelected = localEligibility?.imageReference === imageReference && localEligibility.eligibility === 'qualified-exact-profile';
  const localCheckSets = localSelected ? localEligibility.allowedCheckSets : [];
  const selectionEligible = !eligibilityBusy && localEligibility?.imageReference === imageReference && localEligibility.eligible &&
    localEligibility.allowedCheckSets.some(set => set.join(',') === checkIdentity);

  const recoveryEligible = !restoredAttempt || recoveryApproval === JSON.stringify([epoch, imageReference, checkIdentity]) &&
    !eligibilityBusy && localEligibility?.imageReference === imageReference && localEligibility.eligible &&
    localEligibility.allowedCheckSets.some(set => set.join(',') === checkIdentity);

  return { localSelected, localCheckSets, selectionEligible, recoveryEligible };
}

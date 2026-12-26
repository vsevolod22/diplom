import { scanSession } from '@/shared/api/auth/scanSession';
import type { EligibilityClient } from '@/shared/api/scans/eligibilityClient';
import { eligibilitySchema, type ImageEligibility } from '../scanCreateSchema';

export const ELIGIBILITY_DEBOUNCE_MS = 2_000;
const PREVIEW_FRESHNESS_MS = 30_000;

export type EligibilityPreview = {
  client: EligibilityClient;
  reference: string;
  checkIdentity: string;
  readyAt: number | null;
};

// Explicit authorization checks the returned check set in submitScanCreate,
// where a mismatch has its own refusal message. A preview must reject it here.
export function parseEligibility(value: unknown, reference: string, previewChecks?: string) {
  const result = eligibilitySchema.parse(value);

  if (
    result.imageReference !== reference ||
    (previewChecks !== undefined &&
      result.eligible &&
      !result.allowedCheckSets.some((set) => set.join(',') === previewChecks))
  ) {
    throw new Error('Eligibility identity mismatch');
  }

  return result;
}

export function isFreshPreview(
  preview: EligibilityPreview | null,
  activeClient: EligibilityClient | null,
  reference: string,
  checkIdentity: string,
) {
  if (
    !preview ||
    preview.readyAt === null ||
    preview.client !== activeClient ||
    preview.reference !== reference ||
    preview.checkIdentity !== checkIdentity
  ) {
    return false;
  }

  const age = Date.now() - preview.readyAt;

  return age >= 0 && age < PREVIEW_FRESHNESS_MS;
}

type PreviewHandlers = {
  onStart: () => void;
  onResult: (result: ImageEligibility) => void;
  onError: (reason: unknown) => void;
  onFinish: () => void;
};

// A selection owns its timer and its interest in a response. The session's
// EligibilityClient owns the shared network read and serializes the next one.
export function scheduleEligibilityPreview(
  { client, reference, checkIdentity }: EligibilityPreview,
  subject: string | null,
  epoch: number,
  handlers: PreviewHandlers,
) {
  let mounted = true;
  const current = () => mounted && scanSession().subject === subject && scanSession().generation === epoch;
  const timer = window.setTimeout(async () => {
    try {
      const selectedChecks = checkIdentity.split(',');
      handlers.onStart();
      const response = await client.request(reference, selectedChecks, false, current);
      const result = parseEligibility(response, reference, checkIdentity);

      if (current()) {
        handlers.onResult(result);
      }
    } catch (reason) {
      if (current()) {
        handlers.onError(reason);
      }
    } finally {
      if (current()) {
        handlers.onFinish();
      }
    }
  }, ELIGIBILITY_DEBOUNCE_MS);

  return () => {
    mounted = false;
    window.clearTimeout(timer);
  };
}

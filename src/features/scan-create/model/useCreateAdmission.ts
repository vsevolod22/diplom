import type { CreateRefusal } from '@/shared/api/scans/pendingCreateIntent';
import { failureDetailMessage } from '../scanCreateSchema';
import type { ScanFormSelection } from './scanFormSelection';
import type { useCreateEligibility } from './useCreateEligibility';
import { useCreateWait } from './useCreateWait';

export function isRegistryRateLimited(refusal: CreateRefusal | null | undefined) {
  return refusal?.reason === 'unavailable' && refusal.detail?.reason === 'REGISTRY_RATE_LIMITED';
}

// Only an active admission cooldown follows the user to a different selection.
export function activeAdmissionRefusal(refusal: CreateRefusal | null | undefined) {
  return refusal && 'retryAt' in refusal && refusal.retryAt > Date.now() ? refusal : null;
}

function creationError(refusal: CreateRefusal | null, label: string) {
  if (refusal?.reason === 'denied') {
    return 'Запуск отклонён. Нет доступа к сканированию.';
  }

  if (refusal?.reason === 'unavailable') {
    const detail = refusal.detail ? failureDetailMessage(refusal.detail, 'create') : 'Сканер недоступен.';

    return `${label} ${detail}`;
  }

  return '';
}

// A visible result describes the exact selection. Only submitScanCreate can
// consume the corresponding preview or request a fresh authorization.
export function useCreateAdmission(
  eligibility: ReturnType<typeof useCreateEligibility>,
  { imageReference, eligibilityReference, checkIdentity }: ScanFormSelection,
  refusal: CreateRefusal | null,
  initialRefusal: CreateRefusal | undefined,
) {
  const { localEligibility, eligibilityBusy, eligibilityPending, eligibilityAccessError, eligibilityError } =
    eligibility;
  const { refusalLabel, ...countdown } = useCreateWait(refusal, eligibility.eligibilityWait);
  const requiresRetry =
    isRegistryRateLimited(refusal) || refusal?.reason === 'denied' || countdown.eligibilityWaiting;
  const preflightStatus =
    eligibilityReference && checkIdentity
      ? (eligibility.preflightStatus ?? (requiresRetry ? 'failed' : null))
      : null;
  const preflightReady =
    !!localEligibility?.eligible &&
    localEligibility.imageReference === imageReference &&
    !!checkIdentity &&
    localEligibility.allowedCheckSets.some((set) => set.join(',') === checkIdentity) &&
    (preflightStatus === 'ready' || preflightStatus === 'recovered') &&
    !eligibilityBusy &&
    !eligibilityPending;

  return {
    ...countdown,
    localEligibility,
    eligibilityBusy,
    eligibilityPending,
    eligibilityAccessError,
    eligibilityError,
    creationError: refusal === initialRefusal ? '' : creationError(refusal, refusalLabel),
    preflightStatus,
    preflightReady,
  };
}

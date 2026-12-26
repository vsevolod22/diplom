import { useState } from 'react';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { cancellationErrorMessage, statusErrorMessage } from './scanDetailPresentation';
import { detailSnapshot, type StatusRead } from './scanDetailReadiness';
import { useDetailFocus } from './useDetailFocus';
import type { useScanCancellation } from './useScanCancellation';

export function useDetailStatus(
  read: StatusRead,
  cancellation: ReturnType<typeof useScanCancellation>,
  reportSessionExpired: boolean,
) {
  const { scan } = read;
  const showStatusError = scan.isError || reportSessionExpired;
  const [retriedError, setRetriedError] = useState<number>();
  const status = detailSnapshot(read);
  const focus = useDetailFocus(read, status);
  const { staleSnapshot, statusRequestPending, waitingForCancelledResults, showStatusRetry } = status;

  // Keep the toast identity across background polls. Only an explicit retry starts new feedback.
  const backgroundRetry = staleSnapshot && retriedError !== scan.errorUpdateCount;
  useErrorToast(
    showStatusError && (!statusRequestPending || backgroundRetry)
      ? statusErrorMessage({
          reportSessionExpired,
          waitingForCancelledResults,
          staleSnapshot,
          showStatusRetry,
        })
      : null,
  );
  const cancelError = cancellation.error;
  const showCancelError =
    status.showSnapshot &&
    cancellation.isError &&
    scan.data?.state !== 'cancelling' &&
    scan.data?.state !== 'cancelled';
  useErrorToast(showCancelError ? cancellationErrorMessage(cancelError) : null);

  function retryStatus() {
    setRetriedError(scan.errorUpdateCount);
    void scan.refetch({ cancelRefetch: false });
  }

  return { ...status, focus, retryStatus };
}

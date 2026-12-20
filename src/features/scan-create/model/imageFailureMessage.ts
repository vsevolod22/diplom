import { ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import { parseImageFailureDetail } from '@/shared/api/scans/imageFailure';
import { availabilityTimeoutMessage, failureDetailMessage } from '../scanCreateSchema';

export function imageFailureMessage(error: unknown, phase: 'preflight' | 'create'): string | null {
  if (
    phase === 'preflight' &&
    ((error instanceof DOMException && error.name === 'TimeoutError') ||
      (error instanceof ScanHttpError && error.status === 504))
  ) {
    return availabilityTimeoutMessage;
  }

  if (!(error instanceof ScanHttpError) || !('failureDetail' in error) || error.failureDetail === undefined) {
    return null;
  }

  try {
    return failureDetailMessage(parseImageFailureDetail(error.failureDetail), phase);
  } catch {
    // Malformed optional detail is not evidence. Keep the generic error and all existing retry gates.
    return null;
  }
}

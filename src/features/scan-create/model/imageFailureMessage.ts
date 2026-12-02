import { ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import { parseImageFailureDetail } from '@/shared/api/scans/imageFailure';
import { failureDetailMessage } from '../scanCreateSchema';

export function imageFailureMessage(error: unknown): string | null {
  if (!(error instanceof ScanHttpError) || !('failureDetail' in error) || error.failureDetail === undefined) return null;
  try {
    return failureDetailMessage(parseImageFailureDetail(error.failureDetail));
  } catch {
    // Malformed optional detail is not evidence. Keep the generic error and all existing retry gates.
    return null;
  }
}

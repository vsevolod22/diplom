import type { UseQueryResult } from '@tanstack/react-query';
import { recoverableStatusError, type getStatusSnapshotGuard } from '@/features/scan-status';
import { isActiveScanState } from '@/features/scan-status/state';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { reportPresentation } from './scanDetailPresentation';

export type StatusRead = {
  scan: UseQueryResult<ScanStatus>;
  scanId: string;
  enabled: boolean;
  snapshotGuard: ReturnType<typeof getStatusSnapshotGuard>;
};

export function detailSnapshot({ scan, scanId, enabled, snapshotGuard }: StatusRead) {
  const loadingReport = scan.isPending && enabled;
  const statusRequestPending = scan.fetchStatus !== 'idle';
  // With no data, a retry clears isError until it settles, but the query remembers the last failure.
  const showStatusRetry =
    enabled &&
    !snapshotGuard.accessFailure &&
    !(scan.error instanceof ScanAccessError) &&
    (scan.isError || (scan.isPending && statusRequestPending && scan.errorUpdateCount > 0));
  const staleSnapshot =
    scan.isRefetchError &&
    snapshotGuard.retainable &&
    !snapshotGuard.accessFailure &&
    recoverableStatusError(scan.error);
  const canShowSnapshot =
    enabled &&
    !snapshotGuard.accessFailure &&
    scan.data?.scanId === scanId &&
    (scan.isSuccess || staleSnapshot);
  // The cancellation receipt can update the heading before GET confirms the saved results.
  const waitingForCancelledResults =
    canShowSnapshot &&
    snapshotGuard.cancellationConfirmed &&
    !!scan.data &&
    isActiveScanState(scan.data.state);
  const showSnapshot = canShowSnapshot && !waitingForCancelledResults;

  return {
    loadingReport,
    statusRequestPending,
    showStatusRetry,
    staleSnapshot,
    waitingForCancelledResults,
    showSnapshot,
    headerSnapshot: canShowSnapshot ? scan.data : undefined,
    reportStatus: showSnapshot ? scan.data : undefined,
  };
}

export function reportReadiness(
  scan: UseQueryResult<ScanStatus>,
  { showSnapshot, reportStatus, staleSnapshot }: ReturnType<typeof detailSnapshot>,
  demo: boolean,
  live: boolean,
) {
  const active = showSnapshot && !!scan.data && isActiveScanState(scan.data.state);
  const lastUpdated =
    !demo && showSnapshot && scan.dataUpdatedAt ? new Date(scan.dataUpdatedAt).toISOString() : null;
  const reportReady =
    lastUpdated && !staleSnapshot && (scan.data?.state === 'completed' || scan.data?.state === 'partial');

  return {
    active,
    observedAt: active ? scan.dataUpdatedAt : undefined,
    lastUpdated,
    reportReady,
    ...reportPresentation({ status: reportStatus, demo, live, active, stale: staleSnapshot }),
  };
}

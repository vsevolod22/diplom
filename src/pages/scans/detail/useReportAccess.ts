import { useCallback } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import { scanStatusQueryKey, type getStatusSnapshotGuard } from '@/features/scan-status';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { scanSession } from '@/shared/api/auth/scanSession';
import type { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';

type ReportSnapshot = {
  demo: boolean;
  queryClient: QueryClient;
  scanId: string;
  snapshot: ScanStatus | undefined;
  snapshotGuard: Pick<ReturnType<typeof getStatusSnapshotGuard>, 'accessFailure' | 'retainable'>;
};

export type SourceAccess = ReportSnapshot & {
  live: Pick<LiveContext, 'scope'> | null;
  showSnapshot: boolean;
  staleSnapshot: boolean;
};

// A click or navigation commit can precede delivery of a changed query state to the page.
export function useSourceNavigationGuard({
  demo,
  live,
  queryClient,
  scanId,
  snapshot,
  snapshotGuard,
  showSnapshot,
  staleSnapshot,
}: SourceAccess) {
  return useCallback(() => {
    if (
      demo ||
      !live ||
      !showSnapshot ||
      staleSnapshot ||
      snapshotGuard.accessFailure ||
      !snapshotGuard.retainable
    ) {
      return false;
    }

    const session = scanSession();
    const current = queryClient.getQueryState<ScanStatus>(scanStatusQueryKey(false, live.scope, scanId));

    return (
      session.subject === live.scope[2] &&
      session.generation === live.scope[1] &&
      current?.status === 'success' &&
      current.error === null &&
      !current.isInvalidated &&
      current.fetchStatus === 'idle' &&
      current.dataUpdatedAt > 0 &&
      current.data === snapshot
    );
  }, [demo, live, queryClient, snapshot, scanId, showSnapshot, snapshotGuard, staleSnapshot]);
}

// An access denial can still invalidate a pending read, but only for its original guard and snapshot.
export function useReportSessionExpiry(
  { demo, live, queryClient, scanId, snapshot, snapshotGuard }: ReportSnapshot & { live: LiveContext | null },
  setExpired: (expired: boolean) => void,
) {
  return useCallback(
    (error: ScanAccessError) => {
      if (demo || live?.transport.kind !== 'live' || !snapshot || snapshotGuard.accessFailure) {
        return;
      }

      const { generation, subject } = scanSession();

      if (generation !== live.scope[1] || subject !== live.scope[2]) {
        return;
      }

      const key = scanStatusQueryKey(false, live.scope, scanId);
      const query = queryClient.getQueryCache().find({ queryKey: key, exact: true });

      if (!query || query.meta?.statusSnapshotGuard !== snapshotGuard || query.state.data !== snapshot) {
        return;
      }

      snapshotGuard.accessFailure = error;
      snapshotGuard.retainable = false;
      void queryClient.cancelQueries({ queryKey: key, exact: true });
      // Revoke the status proof synchronously, including for a pending full SBOM read.
      void queryClient.invalidateQueries({ queryKey: key, exact: true, refetchType: 'none' });
      setExpired(true);
    },
    [demo, live, queryClient, scanId, snapshot, snapshotGuard, setExpired],
  );
}

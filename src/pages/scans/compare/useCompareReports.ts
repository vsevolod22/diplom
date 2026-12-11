import { hashKey, notifyManager, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { Pair } from '@/features/scans/comparison/navigation';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { loadScanComparison, ScanPairUnavailable } from '@/features/scans/comparison/reports';

export function useCompareReports({
  scope,
  transport,
  committed,
  valid,
  denied,
}: {
  scope: readonly unknown[];
  transport: ScanTransport;
  committed: Pair;
  valid: boolean;
  denied: boolean;
}) {
  const client = useQueryClient();
  const queryKey = useMemo(() => [...scope, 'compare', committed.a, committed.b], [scope, committed.a, committed.b]);
  const result = useQuery({
    queryKey,
    queryFn: ({ signal }) => loadScanComparison(transport, committed.a, committed.b, signal),
    enabled: valid && transport.capabilities.list && !denied,
    gcTime: 0,
    retry: (failureCount, error) => failureCount < 1 && !(error instanceof ScanPairUnavailable),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    networkMode: 'always',
  });
  const pending = valid && result.isFetching && !denied;
  const snapshots = !denied && result.isSuccess && !pending ? result.data : null;

  const readProof = useCallback(() => client.getQueryState(queryKey), [client, queryKey]);
  const subscribe = useCallback((notify: () => void) => {
    const queryHash = hashKey(queryKey);
    return client.getQueryCache().subscribe(notifyManager.batchCalls(({ query }) => {
      if (query.queryHash === queryHash) notify();
    }));
  }, [client, queryKey]);
  // Invalidation without a refetch must also dismiss any open copy preview.
  const proof = useSyncExternalStore(subscribe, readProof, readProof);
  const copyReady =
    snapshots !== null &&
    proof?.data === snapshots &&
    proof.status === 'success' &&
    proof.fetchStatus === 'idle' &&
    !proof.isInvalidated;

  return {
    pending,
    snapshots,
    copyReady,
    isSnapshotCurrent: () => copyReady && readProof() === proof,
    error: result.error,
    refetch: result.refetch,
  };
}

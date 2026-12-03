import { useQuery } from '@tanstack/react-query';
import type { Pair } from '@/features/scans/comparison/navigation';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { loadScanComparison } from '@/features/scans/comparison/reports';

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
  const result = useQuery({
    queryKey: [...scope, 'compare', committed.a, committed.b],
    queryFn: ({ signal }) => loadScanComparison(transport, committed.a, committed.b, signal),
    enabled: valid && transport.capabilities.list && !denied,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    networkMode: 'always',
  });
  const pending = valid && result.isFetching && !denied;
  const snapshots = !denied && result.isSuccess && !pending ? result.data : null;

  return { pending, snapshots, isError: result.isError, error: result.error, refetch: result.refetch };
}

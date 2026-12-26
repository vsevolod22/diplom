import { useQuery, type QueryKey } from '@tanstack/react-query';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import { prepareDependencyGraph } from './model/scanDependencyPathGraph';

export type ScanDependencyPathSource = {
  queryKey: QueryKey;
  status: ScanStatus;
  read: NonNullable<ScanTransport['dependencies']>;
  isCurrent: () => boolean;
};

export type DependencyView = 'closed' | 'open' | 'cached';

// The explorer and package rows observe the same prepared graph. A closed observer
// releases its pending read; a cached one keeps the completed graph without fetching.
export function useDependencyGraph(source: ScanDependencyPathSource, view: DependencyView) {
  function assertCurrent() {
    if (!source.isCurrent()) {
      throw new Error('Unconfirmed scan status');
    }
  }

  return useQuery({
    queryKey: source.queryKey,
    enabled: view === 'open',
    subscribed: view !== 'closed',
    queryFn: async ({ signal }) => {
      assertCurrent();
      const data = await source.read(source.status.scanId, signal);
      signal.throwIfAborted();
      assertCurrent();

      return prepareDependencyGraph(data, source.status);
    },
    gcTime: 0,
    staleTime: 'static',
    retry: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: false,
    networkMode: 'always',
  });
}

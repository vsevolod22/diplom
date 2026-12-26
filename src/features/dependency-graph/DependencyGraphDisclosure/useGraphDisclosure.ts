import { useState, type MouseEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { prepareDependencyGraph } from '@/features/scans/report/model/scanDependencyPathGraph';
import type { ScanDependencyPathSource } from '@/features/scans/report/ui/ScanDependencyPath/ScanDependencyPath';

export function useGraphDisclosure(source: ScanDependencyPathSource) {
  const [view, setView] = useState<'closed' | 'open' | 'cached'>('closed');
  const client = useQueryClient();
  const open = view === 'open';
  const subscribed = view !== 'closed';

  function assertCurrent() {
    if (!source.isCurrent()) {
      throw new Error('Unconfirmed scan status');
    }
  }

  // Observe the exact same prepared payload as the row disclosures. Closing one
  // observer must not cancel a request that another disclosure still needs.
  const query = useQuery({
    queryKey: source.queryKey,
    enabled: open,
    subscribed,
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

  function canRead(button: HTMLButtonElement) {
    return source.isCurrent() && !button.closest('[hidden], [inert]');
  }

  function toggle(event: MouseEvent<HTMLButtonElement>) {
    if (open) {
      setView(client.getQueryState(source.queryKey)?.status === 'success' ? 'cached' : 'closed');
    } else if (canRead(event.currentTarget)) {
      setView('open');
    }
  }

  function retry(event: MouseEvent<HTMLButtonElement>) {
    if (canRead(event.currentTarget)) {
      void query.refetch({ cancelRefetch: false });
    }
  }

  return { open, subscribed, query, toggle, retry };
}

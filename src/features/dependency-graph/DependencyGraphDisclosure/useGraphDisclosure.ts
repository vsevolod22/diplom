import { useState, type MouseEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useDependencyGraph,
  type DependencyView,
  type ScanDependencyPathSource,
} from '@/features/scans/report/dependencyQuery';

export function useGraphDisclosure(source: ScanDependencyPathSource) {
  const [view, setView] = useState<DependencyView>('closed');
  const client = useQueryClient();
  const open = view === 'open';
  const subscribed = view !== 'closed';

  const query = useDependencyGraph(source, view);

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

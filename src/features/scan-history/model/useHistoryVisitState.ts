import { useLayoutEffect, useState } from 'react';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { scanSession } from '@/shared/api/auth/scanSession';

export function useHistoryVisitKey(): string {
  const { key, state } = useLocation();

  return typeof state?.historyVisitKey === 'string' ? state.historyVisitKey : key;
}

// Keep drafts and completed reads in memory for Back/Forward, never in browser storage.
// Callers remount for a different visit or session, and mount only after reading authorized history.
export function useHistoryVisitState<T>(scope: readonly unknown[], name: string, initial: T) {
  const client = useQueryClient();
  const key = useHistoryVisitKey();
  const [root, generation, owner] = scope;
  const cacheKey = [root, generation, owner, 'history-visit', key, name];
  // Start the cache retention period when the user leaves, even after a long edit.
  useQuery({ queryKey: cacheKey, queryFn: skipToken });
  const [value, setValue] = useState(() => client.getQueryData<T>(cacheKey) ?? initial);

  useLayoutEffect(() => {
    const current = scanSession();

    if (root === 'live-scans' && generation === current.generation && owner === current.subject) {
      client.setQueryData([root, generation, owner, 'history-visit', key, name], value);
    }
  }, [client, root, generation, owner, key, name, value]);

  return [value, setValue] as const;
}

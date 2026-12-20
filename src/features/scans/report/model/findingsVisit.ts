import { createContext, useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { scanSession } from '@/shared/api/auth/scanSession';
import type { VulnReportQuery } from '@/shared/api/scans/reportView';

type Selection = {
  category?: string;
  query?: VulnReportQuery;
  finding?: { id: string; updatedAt?: string };
};

// Only UI choices belong to a visit. Data and permission to read it must be confirmed again.
export function useFindingsVisit(scope: readonly (string | number)[], scanId: string, demo: boolean) {
  const client = useQueryClient();
  const { key, state } = useLocation();
  const [root, generation, owner] = scope;
  const [initial] = useState(() => {
    if (demo || root !== 'live-scans') {
      return undefined;
    }

    const entry = (source: string) =>
      client.getQueryData<Selection>([root, generation, owner, 'findings-visit', scanId, source]);

    return entry(key) ?? (typeof state?.findingsVisit === 'string' ? entry(state.findingsVisit) : undefined);
  });
  const remember = useCallback(
    (change: Selection) => {
      const current = scanSession();

      if (demo || root !== 'live-scans' || generation !== current.generation || owner !== current.subject) {
        return;
      }

      client.setQueryData<Selection>(
        [root, generation, owner, 'findings-visit', scanId, key],
        (previous) => ({ ...previous, ...change }),
      );
    },
    [client, root, generation, owner, scanId, key, demo],
  );

  return { initial, remember, key };
}

export const FindingsVisit = createContext<ReturnType<typeof useFindingsVisit> | null>(null);

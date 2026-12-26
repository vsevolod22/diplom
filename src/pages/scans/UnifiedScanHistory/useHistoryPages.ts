import { useInfiniteQuery, type QueryClient, type InfiniteData } from '@tanstack/react-query';
import { useLayoutEffect } from 'react';
import { activeHistoryInterval, refreshHistoryOnReturn, validateHistoryPage } from '@/features/scan-history';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import {
  readScanHistory,
  type ScanHistoryFilters,
  type ScanHistoryPage,
} from '@/shared/api/scans/scanHistoryTransport';
import { ScanListIdentityError } from '@/shared/api/scans/scanTransport';

export function useHistoryPages(
  client: QueryClient,
  scope: LiveContext['scope'],
  filters: ScanHistoryFilters,
  filterKey: string,
) {
  const [, generation, subject] = scope;
  const queryKey = [...scope, 'scan-history', filters];
  // A manual refresh starts over at page one. Keep the last accepted pages in
  // the same session cache so switching filters during an outage is reversible.
  const fallbackKey = [...scope, 'history-before-refresh', filterKey];
  const beforeRefresh = client.getQueryData<{
    data: InfiniteData<ScanHistoryPage>;
    updatedAt: number;
  }>(fallbackKey);
  const history = useInfiniteQuery({
    queryKey,
    gcTime: 5 * 60_000,
    retry: false,
    refetchOnMount: true,
    refetchOnReconnect: false,
    refetchIntervalInBackground: false,
    networkMode: 'always',
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const page = await readScanHistory({ generation, subject }, filters, pageParam, signal);
      const previous = client.getQueryData<InfiniteData<ScanHistoryPage, string | null>>(queryKey);

      return validateHistoryPage(page, pageParam, signal, previous);
    },
    refetchOnWindowFocus: (query) => refreshHistoryOnReturn(query),
    refetchInterval: (query) => activeHistoryInterval(query, beforeRefresh?.data),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const accessError = history.error instanceof ScanAccessError ? history.error : null;
  const denied = accessError !== null;
  const previous = beforeRefresh?.data;
  useLayoutEffect(() => {
    if (previous && (denied || history.data)) {
      client.removeQueries({ queryKey: [...scope, 'history-before-refresh', filterKey], exact: true });
    }
  }, [client, scope, filterKey, previous, denied, history.data]);
  const showingPrevious = !denied && !history.data && previous !== undefined;
  const updatedAt = history.dataUpdatedAt || (showingPrevious ? beforeRefresh?.updatedAt : undefined);
  const lastUpdated = !denied && updatedAt ? new Date(updatedAt).toISOString() : null;
  const scans = denied ? undefined : (history.data ?? previous)?.pages.flatMap((page) => page.scans);
  const loadingRows = history.isPending || history.isFetchingNextPage;
  const showEmpty = scans?.length === 0 && !showingPrevious && !history.error;
  const identityError = history.error instanceof ScanListIdentityError;
  const canLoadMore = !denied && history.hasNextPage && !identityError;
  const hasNextPage = history.data && !identityError ? history.hasNextPage : undefined;
  // While the last verified snapshot is shown during a refresh, it still tells whether all of its pages were loaded.
  const previousHasNext = previous ? previous.pages.at(-1)?.nextCursor != null : undefined;
  const hasMoreRows = history.data ? history.hasNextPage : previousHasNext;

  function refreshHistory() {
    if (history.data) {
      client.setQueryData(fallbackKey, { data: history.data, updatedAt: history.dataUpdatedAt });
    }

    // Start at page one, keeping previously verified rows until the replacement succeeds.
    void client.resetQueries({ queryKey, exact: true });
  }

  function loadMore() {
    void history.fetchNextPage({ cancelRefetch: false });
  }

  function retry() {
    if (history.isFetchNextPageError && canLoadMore) {
      loadMore();
    } else {
      refreshHistory();
    }
  }

  return {
    results: {
      accessError,
      scans,
      loadingRows,
      showingPrevious,
      showEmpty,
      hasNextPage,
      hasMoreRows,
      lastUpdated,
      pending: history.isPending,
    },
    isError: history.isError,
    isFetching: history.isFetching,
    canLoadMore,
    refreshHistory,
    loadMore,
    retry,
  };
}

export type HistoryResultsState = ReturnType<typeof useHistoryPages>['results'];

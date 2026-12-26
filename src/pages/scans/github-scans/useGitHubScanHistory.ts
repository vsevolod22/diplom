import { useEffect, useLayoutEffect, useRef } from 'react';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { activeHistoryInterval, refreshHistoryOnReturn, validateHistoryPage } from '@/features/scan-history';
import { canRetryGitHubRead } from '@/shared/api/scans/githubScanTransport';
import { ScanListIdentityError } from '@/shared/api/scans/scanTransport';
import {
  historyKey,
  isAccessDenied,
  requestMessage,
  scanReadOptions,
  type GitHubScanSession,
} from './scanQueries';

function canRetryHistory(error: unknown) {
  return !(error instanceof ScanListIdentityError) && canRetryGitHubRead(error);
}

export function useGitHubScanHistory({ scope, transport }: GitHubScanSession) {
  const client = useQueryClient();
  const { hash, key } = useLocation();
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = useRef<HTMLUListElement>(null);
  const nextFocus = useRef<{ button: HTMLButtonElement; index: number } | null>(null);
  const queryKey = historyKey(scope);
  const history = useInfiniteQuery({
    ...scanReadOptions(transport, canRetryHistory),
    queryKey,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const page = await transport.list(pageParam, signal);
      const previous = client.getQueryData<InfiniteData<typeof page, string | null>>(queryKey);

      return validateHistoryPage(page, pageParam, signal, previous);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: activeHistoryInterval,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: refreshHistoryOnReturn,
  });
  const denied = isAccessDenied(history.error);
  const scans = denied ? undefined : history.data?.pages.flatMap((page) => page.scans);
  const { error, errorUpdateCount } = history;
  useEffect(() => {
    if (!error) {
      return;
    }

    const id = toast.error(requestMessage(error, 'Не удалось загрузить историю.'), { closeButton: true });

    return () => {
      toast.dismiss(id);
    };
  }, [error, errorUpdateCount]);

  useEffect(() => {
    if (hash !== '#github-history' || history.isPending) {
      return;
    }

    const active = document.activeElement;

    if (active && active !== document.body && active.id !== 'site-content' && active !== heading.current) {
      return;
    }

    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'start' });
  }, [hash, key, history.isPending]);

  useLayoutEffect(() => {
    const pending = nextFocus.current;

    if (!pending || history.isFetching) {
      return;
    }

    nextFocus.current = null;

    if (history.isError || !transport.isCurrent() || !document.hasFocus()) {
      return;
    }

    const active = document.activeElement;

    if (active !== pending.button && (pending.button.isConnected || active !== document.body)) {
      return;
    }

    rows.current?.children[pending.index]?.querySelector('a')?.focus();
  }, [history.isFetching, history.isError, scans?.length, transport]);

  function loadMore(button: HTMLButtonElement) {
    if (scans && document.activeElement === button) {
      nextFocus.current = { button, index: scans.length };
    }

    void history.fetchNextPage({ cancelRefetch: false });
  }

  function clearPendingFocus() {
    nextFocus.current = null;
  }

  return {
    heading,
    rows,
    scans,
    denied,
    history,
    canLoadMore: scans && history.hasNextPage && !(error instanceof ScanListIdentityError),
    loadMore,
    clearPendingFocus,
  };
}

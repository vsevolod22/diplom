import { useMemo, useCallback, useLayoutEffect } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { canRetryGitHubRead, GitHubScanHttpError } from '@/shared/api/scans/githubScanTransport';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { requestMessage } from './comparisonErrors';
import { initialReportSelection, type ReportSummary } from './reportSelection';
import { historyOptions } from './reportOptions';
import type { useComparisonVisit } from './useComparisonVisit';

function useHistoryFocus(restore: boolean) {
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const moreRef = useCallback(
    (button: HTMLButtonElement | null) =>
      trackRemoval(button, () => {
        if (!button) {
          return null;
        }

        const doc = button.ownerDocument;

        return (
          doc.querySelector<HTMLButtonElement>('.github-compare__form [role="combobox"]:not(:disabled)') ??
          doc.getElementById('github-compare-selection')
        );
      }),
    [trackRemoval],
  );
  useLayoutEffect(() => {
    restoreFocus(restore);
  });

  return moreRef;
}

function waitingMessage(active: boolean, hasScans: boolean, showMore: boolean) {
  if (active) {
    return showMore
      ? 'Проверки уже созданы. Ожидаем результаты проверок.'
      : 'Проверки уже созданы. Ожидаем результаты: отчёты появятся после завершения проверок.';
  }

  if (hasScans) {
    return showMore ? 'На загруженных страницах нет готовых отчётов.' : 'В истории пока нет готовых отчётов.';
  }

  return null;
}

export function useComparisonHistory(
  scope: LiveContext['scope'],
  {
    transport,
    searchSelection,
    fromReport,
    hasLinkedSelection,
    previousVisit,
  }: ReturnType<typeof useComparisonVisit>,
) {
  const queryKey = [...scope, 'github', 'list'];
  const history = useInfiniteQuery({
    queryKey,
    gcTime: 0,
    retry: (count, error) => count === 0 && transport.isCurrent() && canRetryGitHubRead(error),
    retryDelay: 500,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    networkMode: 'always',
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => transport.list(pageParam, signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const denied =
    history.error instanceof GitHubScanHttpError &&
    (history.error.status === 401 || history.error.status === 403);
  const pages = denied ? undefined : history.data?.pages;
  const summaries = useMemo(() => {
    const index = new Map<string, ReportSummary>();
    for (const page of pages ?? []) {
      for (const scan of page.scans) {
        const previous = index.get(scan.scanId);

        if (previous && previous.commitUrl !== scan.commitUrl) {
          return null;
        }

        index.set(scan.scanId, scan);
      }
    }

    return index;
  }, [pages]);
  const initialSelection = initialReportSelection(
    searchSelection,
    fromReport,
    summaries,
    history.isSuccess && !history.hasNextPage,
  );
  const reportOptions = useMemo(() => historyOptions(summaries, fromReport), [fromReport, summaries]);
  const showMore = pages !== undefined && summaries !== null && history.hasNextPage;
  const singleReadyReport = !showMore && summaries !== null && reportOptions.length === 1;
  const waitingForReports =
    summaries !== null &&
    reportOptions.length === 0 &&
    !hasLinkedSelection &&
    !(showMore && previousVisit?.selectedReports.length);
  const historyError = history.error
    ? requestMessage(history.error, 'Не удалось загрузить историю.')
    : summaries === null
      ? 'В истории разные коммиты для одной проверки.'
      : null;
  useErrorToast(pages && summaries && !history.isFetching ? historyError : null);
  const moreRef = useHistoryFocus((history.isSuccess || history.isFetching) && !showMore);
  const unavailable = denied || !summaries || pages === undefined;
  const controls = {
    moreRef,
    pending: history.isPending,
    fetching: history.isFetching,
    error:
      historyError && (!pages || !summaries)
        ? denied || !summaries
          ? historyError
          : 'История недоступна'
        : null,
    retry: !denied && !showMore ? () => void history.refetch({ cancelRefetch: false }) : undefined,
    empty: history.isSuccess && summaries?.size === 0 && !showMore,
    loadMore: showMore ? () => void history.fetchNextPage({ cancelRefetch: false }) : undefined,
  };
  const selection =
    unavailable || waitingForReports
      ? null
      : { summaries, initialSelection, reportOptions, singleReadyReport };
  const message =
    !unavailable && waitingForReports
      ? waitingMessage(
          [...summaries.values()].some((scan) => scan.state === 'queued' || scan.state === 'running'),
          summaries.size > 0,
          showMore,
        )
      : null;

  return { controls, selection, message, denied, unavailable };
}

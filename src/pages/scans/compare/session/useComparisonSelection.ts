import { useEffect, useId, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { isSavedScan } from '@/features/saved-report/target';
import { useHistoryContinuation, useScanListPages } from '@/features/scan-history';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { useComparePair } from '../useComparePair';
import { useCommittedComparison } from './useCommittedComparison';

export function useComparisonSelection(transport: ScanTransport, scope: readonly unknown[], demo: boolean) {
  const location = useLocation();
  const list = useScanListPages(transport, scope, demo, false);
  const [canRetryHistory, setCanRetryHistory] = useState(true);
  const hasNext = Boolean(list.snapshot?.nextCursor);
  const { showContinuation, requestNextPage } = useHistoryContinuation(hasNext, list.next);
  const denied = list.error instanceof ScanAccessError;
  const canList = !denied && transport.capabilities.list;
  const scans = denied ? [] : (list.snapshot?.scans.filter(isSavedScan) ?? []);
  const historyReady = canList && Boolean(list.snapshot) && !list.pending && !list.error;
  const defaultA = !demo && !hasNext && scans.length === 1 ? scans[0].scanId : '';
  const pair = useComparePair(demo, defaultA, scope);
  const applied = useCommittedComparison(scope, location, pair);
  const formId = useId();
  const hasLinkedSelection = pair.valid || pair.invalidLink || pair.awaitingFollowup;
  const shouldRetryHistory = list.firstPageFailed && !denied && canRetryHistory;
  const reloadFailedPage = list.firstPageFailed ? () => list.reload() : undefined;

  useEffect(() => {
    if (!shouldRetryHistory) {
      return;
    }

    setCanRetryHistory(false);
    list.reload();
  }, [shouldRetryHistory, list]);
  useErrorToast(
    list.error && !denied && !shouldRetryHistory && !list.pending ? 'Не удалось загрузить историю.' : null,
    reloadFailedPage ?? requestNextPage,
  );
  useErrorToast(pair.invalidLink && canList ? 'В ссылке нет полной пары. Выберите проверки A и B.' : null);

  return {
    applied,
    history: {
      canList,
      denied,
      scans,
      hasNext,
      pending: list.pending,
      loadingFirstPage: list.pending && !list.snapshot,
      showMissing: historyReady && !hasNext && !pair.valid && scans.length < 2,
      showContinuation: showContinuation && !list.firstPageFailed,
      requestNextPage,
      reloadFailedPage,
      showRetry: canList && list.firstPageFailed && !shouldRetryHistory,
    },
    form: {
      visible: canList && (hasNext || scans.length > 0 || hasLinkedSelection),
      formId,
      selection: pair.selection,
      invalidA: pair.invalidA,
      invalidB: pair.invalidB,
      followup: pair.awaitingFollowup && pair.selection.a === pair.committed.a,
      sameSelection: pair.sameSelection,
      select: pair.select,
      submitSelection: pair.submitSelection,
    },
  };
}

export type ComparisonSelection = ReturnType<typeof useComparisonSelection>;

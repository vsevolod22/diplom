import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useRememberHistory } from '@/features/scan-history';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { ScanFavoritesList } from '@/features/scan-favorites';
import { requestBrowserSessionCheck } from '@/shared/api/auth/readBrowserSession';
import type { ScanHistoryFilters } from '@/shared/api/scans/scanHistoryTransport';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { filtersToParams, readFilters } from './historyFilters';
import { HistoryFiltersForm } from './HistoryFiltersForm/HistoryFiltersForm';
import { HistoryResults } from './HistoryResults/HistoryResults';
import { useHistoryPages } from './useHistoryPages';
import './unified-scan-history.css';
import '../list/ScanListRows/scan-records.css';

export function UnifiedScanHistory({ scope }: { scope: LiveContext['scope'] }) {
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const filterKey = filtersToParams(filters).toString();
  const client = useQueryClient();
  const reload = useRef<HTMLButtonElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const { results, isError, isFetching, canLoadMore, refreshHistory, loadMore, retry } = useHistoryPages(
    client,
    scope,
    filters,
    filterKey,
  );
  const { scans, accessError } = results;
  const denied = accessError !== null;
  const unauthorized = accessError?.status === 401;
  const filtered = filterKey !== '';
  const canRetry = isError && !denied && !isFetching;
  const rememberRow = useRememberHistory(scope, filterKey, !denied && scans !== undefined);

  useEffect(() => {
    if (unauthorized) {
      void requestBrowserSessionCheck(client);
    }
  }, [client, unauthorized]);
  const moreRef = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, () => reload.current),
    [trackRemoval],
  );

  useLayoutEffect(() => {
    restoreFocus(!denied);
  });

  function applyFilters(next: ScanHistoryFilters) {
    const nextParams = filtersToParams(next);

    if (nextParams.toString() !== params.toString()) {
      setParams(nextParams);
    } else if (canRetry) {
      refreshHistory();
    }
  }

  useErrorToast(
    canRetry ? (filtered || scans ? 'Не удалось обновить историю' : 'Не удалось загрузить историю') : null,
    retry,
  );

  return (
    <div className="workbench-v2 workbench-v2--list scan-journey-list scan-history">
      <HistoryFiltersForm filters={filters} filterKey={filterKey} onApply={applyFilters} />
      <ScanFavoritesList demo={false} scans={scans} metadataAllowed={!denied} />

      <HistoryResults
        results={results}
        filtered={filtered}
        mixed={filters.source === 'all'}
        rememberRow={rememberRow}
      />
      {!denied ? (
        <div className="workbench-v2__pagination-actions">
          {canLoadMore ? (
            <GuardedButton ref={moreRef} aria-disabled={isFetching || undefined} onClick={loadMore}>
              Показать ещё
            </GuardedButton>
          ) : null}
          <GuardedButton
            ref={reload}
            variant="ghost"
            aria-disabled={isFetching || undefined}
            onClick={refreshHistory}
          >
            {isError && !scans ? 'Повторить' : 'Обновить список'}
          </GuardedButton>
        </div>
      ) : null}
    </div>
  );
}

import { useMemo } from 'react';
import { isSavedScan } from '@/features/saved-report/target';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { groupTimeline, timelineEntries } from '@/features/scan-history/timeline';
import { useHistoryVisitState, type useScanListPages } from '@/features/scan-history';
import { canLoadHistoryPage, historyPageState } from '../list/historyPageState';
import { useHistoryFocus } from '../list/useHistoryFocus';

function selectedOrFirst(options: ReadonlyMap<string, unknown> | undefined, selected: string) {
  return options?.has(selected) ? selected : (options?.keys().next().value ?? '');
}

function timelineErrorMessage(error: unknown) {
  if (error instanceof ScanAccessError && error.status === 403) {
    return 'Нет доступа к истории';
  }

  return error ? 'Не удалось загрузить историю' : null;
}

function emptyMessage(hasOlder: boolean, hasChecks: boolean) {
  if (hasOlder) {
    return 'На загруженных страницах нет завершившихся проверок образов с подтверждённой сборкой.';
  }

  return hasChecks
    ? 'Пока нет завершившихся проверок образов с подтверждённой сборкой.'
    : 'Пока нет проверок образов.';
}

function statusMessage(loading: boolean, canPage: boolean, count: number) {
  if (loading) {
    return 'Загружаем историю…';
  }

  return canPage ? `Показано проверок образов: ${count}. Доступна следующая страница.` : '';
}

export function useTimeline(
  list: ReturnType<typeof useScanListPages>,
  transport: ScanTransport,
  scope: readonly unknown[],
  demo: boolean,
) {
  const [selection, setSelection] = useHistoryVisitState(scope, 'timeline-selection', {
    repository: '',
    platform: '',
  });

  const { canRead, snapshot, hasNextPage } = historyPageState(list, transport.capabilities.list);
  const scans = snapshot?.scans;
  const hasOlder = hasNextPage ?? false;
  const canPage = canLoadHistoryPage(list, hasOlder);
  const loading = canRead && (list.pending || (!snapshot && !list.error));

  const { reload, paginationActionRef } = useHistoryFocus(canRead);
  const { repositories, unverified } = useMemo(() => groupTimeline(scans ?? [], demo), [scans, demo]);
  const repository = selectedOrFirst(repositories, selection.repository);
  const platforms = repositories.get(repository);
  const platform = selectedOrFirst(platforms, selection.platform);

  // Pin the initial default as soon as it is known, so a newer check does not change it.
  if (repository && platform && (repository !== selection.repository || platform !== selection.platform)) {
    setSelection({ repository, platform });
  }

  const checks = platforms?.get(platform);
  const { entries, builds } = useMemo(() => timelineEntries(checks ?? [], demo), [checks, demo]);
  const activeCount = scans?.filter((scan) => !isSavedScan(scan)).length ?? 0;

  const showEmpty = snapshot && !entries.length && !loading && (hasOlder || !list.error);
  const showActions = canRead && (!demo || list.error || hasOlder);

  return {
    pagination: showActions ? { canPage, loading, reload, paginationActionRef } : null,
    hasOlder,
    activeCount,
    unverified,
    track: { entries, builds, repository },
    filters: {
      repository,
      platform,
      repositoryNames: Array.from(repositories.keys()),
      platformNames: Array.from(platforms?.keys() ?? []),
      onSelect: setSelection,
    },
    errorMessage: timelineErrorMessage(list.error),
    status: canRead ? statusMessage(loading, canPage, scans?.length ?? 0) : null,
    empty: showEmpty ? emptyMessage(hasOlder, Boolean(unverified || activeCount)) : null,
    showCreate: !demo && !scans?.length,
  };
}

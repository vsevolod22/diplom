import { useLayoutEffect, type MouseEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigationType } from 'react-router-dom';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { readScanHistoryTab, scanWorkspacePaths } from '@/features/scans/navigation';
import { historyFocusKey, trackHistoryPosition, type HistoryScope } from './historyPosition';

function historyReturnKey(scope: HistoryScope) {
  return [...scope, 'history-return'];
}

export function useHistoryReturnPath(demo: boolean) {
  const live = useLiveScanSession();
  const client = useQueryClient();
  const { pathname, search } = useLocation();

  if (!demo && live && readScanHistoryTab(pathname, search) === 'history') {
    return `/scans${search}`;
  }

  return !demo && live
    ? (client.getQueryData<string>(historyReturnKey(live.scope)) ?? scanWorkspacePaths(false).list)
    : scanWorkspacePaths(demo).list;
}

export function useRememberHistory(scope: HistoryScope, filterKey: string, ready: boolean) {
  const client = useQueryClient();
  const { key } = useLocation();
  const navigationType = useNavigationType();

  function rememberRow(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    client.setQueryData(historyFocusKey(scope, key), event.currentTarget.id);
  }

  useLayoutEffect(() => {
    const queryKey = historyReturnKey(scope);

    if (filterKey) {
      client.setQueryData(queryKey, `/scans?${filterKey}`);
    } else {
      client.removeQueries({ queryKey, exact: true });
    }
  }, [client, filterKey, scope]);

  useLayoutEffect(() => {
    if (!ready) {
      return;
    }

    return trackHistoryPosition(client, scope, key, navigationType === 'POP');
  }, [client, key, navigationType, ready, scope]);

  return rememberRow;
}

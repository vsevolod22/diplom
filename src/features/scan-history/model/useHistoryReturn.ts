import { useLayoutEffect, type MouseEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigationType } from 'react-router-dom';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { readScanHistoryTab, scanWorkspacePaths } from '@/features/scans/navigation';
import { scanSession } from '@/shared/api/auth/scanSession';

export function useHistoryReturnPath(demo: boolean) {
  const live = useLiveScanSession();
  const client = useQueryClient();
  const { pathname, search } = useLocation();

  if (!demo && live && readScanHistoryTab(pathname, search) === 'history') {
    return `/scans${search}`;
  }

  return !demo && live
    ? (client.getQueryData<string>([...live.scope, 'history-return']) ?? scanWorkspacePaths(false).list)
    : scanWorkspacePaths(demo).list;
}

export function useRememberHistory(
  scope: readonly [string, number, string],
  filterKey: string,
  ready: boolean,
) {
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

    client.setQueryData([...scope, 'history-focus', key], event.currentTarget.id);
  }

  useLayoutEffect(() => {
    const queryKey = [...scope, 'history-return'];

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

    const queryKey = [...scope, 'history-scroll', key];
    const focusKey = [...scope, 'history-focus', key];
    let position: number | undefined;
    function rememberPosition() {
      position = window.scrollY;
    }

    const saved = navigationType === 'POP' ? client.getQueryData<number>(queryKey) : undefined;
    const frame = requestAnimationFrame(() => {
      if (saved !== undefined && saved !== window.scrollY) {
        window.scrollTo({ top: saved, behavior: 'instant' });
      }

      const rowId = navigationType === 'POP' && client.getQueryData<string>(focusKey);

      if (rowId) {
        client.removeQueries({ queryKey: focusKey, exact: true });
        const active = document.activeElement;

        if (active === document.body || active?.id === 'site-content') {
          document.getElementById(rowId)?.focus({ preventScroll: true });
        }
      }

      rememberPosition();
    });
    window.addEventListener('scroll', rememberPosition, { passive: true });

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', rememberPosition);
      const current = scanSession();

      if (position !== undefined && current.generation === scope[1] && current.subject === scope[2]) {
        client.setQueryData(queryKey, position);
      }
    };
  }, [client, key, navigationType, ready, scope]);

  return rememberRow;
}

import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { scanSession } from '@/shared/api/auth/scanSession';

export type HistoryScope = readonly [string, number, string];

export function historyFocusKey(scope: HistoryScope, key: string) {
  return [...scope, 'history-focus', key];
}

function restoreRow(client: QueryClient, queryKey: QueryKey) {
  const rowId = client.getQueryData<string>(queryKey);

  if (!rowId) {
    return;
  }

  client.removeQueries({ queryKey, exact: true });
  const active = document.activeElement;

  if (active === document.body || active?.id === 'site-content') {
    document.getElementById(rowId)?.focus({ preventScroll: true });
  }
}

export function trackHistoryPosition(
  client: QueryClient,
  scope: HistoryScope,
  key: string,
  restore: boolean,
) {
  const queryKey = [...scope, 'history-scroll', key];
  const focusKey = historyFocusKey(scope, key);
  let position: number | undefined;
  function rememberPosition() {
    position = window.scrollY;
  }

  const saved = restore ? client.getQueryData<number>(queryKey) : undefined;
  const frame = requestAnimationFrame(() => {
    if (saved !== undefined && saved !== window.scrollY) {
      window.scrollTo({ top: saved, behavior: 'instant' });
    }

    if (restore) {
      restoreRow(client, focusKey);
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
}

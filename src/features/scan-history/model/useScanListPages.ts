import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { ScanListIdentityError, type ScanTransport } from '@/shared/api/scans/scanTransport';
import { readActiveBatch, readListPage } from './historyReads';
import {
  activeBatch,
  isActive,
  snapshotWithPage,
  snapshotWithUpdates,
  type Snapshot,
} from './scanListSnapshot';

const ACTIVE_REFRESH_MS = 2000;
const ACTIVE_REFRESH_BACKOFF_MS = 10_000;
type ListFailure = { error: Error; source: 'first-page' | 'next-page' | 'refresh' };

function stopsRefresh(error: Error | null) {
  return error instanceof ScanAccessError || error instanceof ScanListIdentityError;
}

// Each successful publication or failure schedules a new tick through the effect.
function scheduleRefresh(controller: AbortController, failures: number, run: () => Promise<void>) {
  let refreshing = false;
  function refresh() {
    if (document.visibilityState === 'hidden' || refreshing || controller.signal.aborted) {
      return;
    }

    refreshing = true;
    void run();
  }

  const timer = window.setTimeout(refresh, failures ? ACTIVE_REFRESH_BACKOFF_MS : ACTIVE_REFRESH_MS);
  function refreshOnReturn() {
    window.clearTimeout(timer);
    refresh();
  }

  document.addEventListener('visibilitychange', refreshOnReturn);

  return () => {
    document.removeEventListener('visibilitychange', refreshOnReturn);
    window.clearTimeout(timer);
    controller.abort();
  };
}

/** Mounted inside an owner/session-keyed list; no observer can refetch a whole cursor chain. */
export function useScanListPages(
  transport: ScanTransport,
  scope: readonly unknown[],
  demo: boolean,
  refreshActive = !demo,
) {
  const client = useQueryClient();
  const instance = useId();
  const baseKey = useRef([...scope, 'list-pages', instance]).current;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const confirmed = useRef<Snapshot | null>(null);
  const [pending, setPending] = useState(false);
  const [listFailure, setListFailure] = useState<ListFailure | null>(null);
  const error = listFailure?.error ?? null;
  const [refreshFailures, setRefreshFailures] = useState(0);
  const pageRequest = useRef<AbortController | null>(null);
  const refreshRequest = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const activeOffset = useRef(0);

  const publish = useCallback((next: Snapshot) => {
    confirmed.current = next;
    setSnapshot(next);
    setRefreshFailures(0);
  }, []);

  const load = useCallback(
    async (cursor?: string) => {
      if (!transport.capabilities.list || pageRequest.current) {
        return;
      }

      const controller = new AbortController();
      pageRequest.current = controller;
      refreshRequest.current?.abort();
      setPending(true);
      setListFailure(null);

      if (cursor === undefined) {
        generation.current++;
      }

      try {
        const page = await readListPage(
          client,
          transport,
          [...baseKey, generation.current],
          controller,
          cursor,
        );
        controller.signal.throwIfAborted();
        const previous = cursor === undefined ? null : confirmed.current;
        publish(snapshotWithPage(previous, cursor, page));
      } catch (failure) {
        if (!controller.signal.aborted) {
          setListFailure({
            error: failure instanceof Error ? failure : new Error('Не удалось загрузить список'),
            source: cursor === undefined ? 'first-page' : 'next-page',
          });
        }
      } finally {
        if (pageRequest.current === controller) {
          pageRequest.current = null;
          setPending(false);
        }
      }
    },
    [baseKey, client, publish, transport],
  );

  useEffect(() => {
    void load();

    return () => {
      pageRequest.current?.abort();
      pageRequest.current = null;
      refreshRequest.current?.abort();
    };
  }, [load]);

  useEffect(() => {
    if (
      !refreshActive ||
      !snapshot ||
      pending ||
      stopsRefresh(error) ||
      !transport.capabilities.list ||
      !snapshot.scans.some(isActive)
    ) {
      return;
    }

    const controller = new AbortController();
    refreshRequest.current = controller;
    const stop = scheduleRefresh(controller, refreshFailures, async () => {
      const { batch, nextOffset } = activeBatch(snapshot, activeOffset.current);
      activeOffset.current = nextOffset;
      try {
        const updates = await readActiveBatch(
          client,
          transport,
          [...baseKey, generation.current],
          controller,
          batch,
        );
        controller.signal.throwIfAborted();

        if (confirmed.current === snapshot) {
          publish(snapshotWithUpdates(snapshot, updates));
        }
      } catch (failure) {
        if (!controller.signal.aborted) {
          controller.abort();
          const problem = failure instanceof Error ? failure : new Error('Не удалось обновить проверки');

          if (stopsRefresh(problem)) {
            setListFailure({ error: problem, source: 'refresh' });
          } else {
            setRefreshFailures((count) => count + 1);
          }
        }
      }
    });

    return () => {
      stop();

      if (refreshRequest.current === controller) {
        refreshRequest.current = null;
      }
    };
  }, [baseKey, client, refreshActive, error, pending, publish, refreshFailures, snapshot, transport]);

  return {
    snapshot,
    pending,
    error,
    refreshFailed: refreshFailures > 0,
    firstPageFailed: listFailure?.source === 'first-page',
    reload: () => void load(),
    next: () => {
      if (confirmed.current?.nextCursor) {
        void load(confirmed.current.nextCursor);
      }
    },
  };
}

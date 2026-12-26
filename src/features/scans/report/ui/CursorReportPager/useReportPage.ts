import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isCancelledError, QueryClientContext, type QueryKey } from '@tanstack/react-query';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { buildReportPageSnapshot, type Attempt, type Snapshot } from '../../model/reportPageSnapshot';
import { ReportPageSessionExpiryContext } from '../../pageSession';
import type { PageDescription } from '../../paginationContract';
import { pageFailure } from './pageFailure';
import { createPageRequest, type PageLoader } from './pageRequest';
import { firstPage } from './pageTargets';

export type ReportPageSource<T> = {
  reportKey: string;
  queryKey?: QueryKey;
  enabled: boolean;
  load: PageLoader<T>;
  describe: (data: T) => PageDescription;
  numberedPageSize?: number;
};

export function useReportPage<T>({
  reportKey,
  queryKey,
  enabled,
  load,
  describe,
  numberedPageSize,
}: ReportPageSource<T>) {
  const queryClient = useContext(QueryClientContext);
  const onSessionExpired = useContext(ReportPageSessionExpiryContext);
  // The keyed session remounts whenever this query identity changes.
  const baseQueryKey = useRef(queryKey ?? [reportKey]).current;
  const request = useRef<ReturnType<typeof createPageRequest> | null>(null);
  const confirmed = useRef<Snapshot<T> | null>(null);
  const displayed = useRef<Snapshot<T> | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null);
  const [historyInvalid, setHistoryInvalid] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  const [attempt, setAttempt] = useState<Attempt>(firstPage);

  const rejectPage = useCallback(
    (failure: unknown) => {
      if (failure instanceof ScanAccessError && failure.status === 401) {
        onSessionExpired?.(failure);
      }

      const { kind, message } = pageFailure(failure);

      if (kind !== 'retry') {
        // A replay can leave a visible page, but it can never seed a new cursor chain.
        const replay = kind === 'replay';
        const retained = replay && displayed.current ? { ...displayed.current, entries: [] } : null;
        confirmed.current = null;
        displayed.current = retained;
        setSnapshot(retained);
        setHistoryInvalid(replay);
        setAttempt(firstPage());

        if (!replay) {
          setDenied(kind === 'denied');
        }
      }

      setError(message);
    },
    [onSessionExpired],
  );

  const fetchPage = useCallback(
    async (target: Attempt) => {
      if (request.current || !enabled) {
        return;
      }

      const active = createPageRequest(queryClient, baseQueryKey, target.cursor);
      request.current = active;
      setPending(true);
      setAttempt(target);
      try {
        const data = await active.read(load);

        if (active.signal.aborted) {
          return;
        }

        const description = describe(data);
        const next = buildReportPageSnapshot(data, description, target, confirmed.current, numberedPageSize);
        confirmed.current = next;
        displayed.current = next;
        setSnapshot(next);
        setHistoryInvalid(false);
        setDenied(false);
        setError(null);
      } catch (failure) {
        if (!active.signal.aborted && !isCancelledError(failure)) {
          rejectPage(failure);
        }
      } finally {
        active.detach();

        if (request.current === active) {
          // A retired read must not evict a replacement with the same query key.
          active.remove();
          request.current = null;
          setPending(false);
        }
      }
    },
    [enabled, load, describe, queryClient, baseQueryKey, numberedPageSize, rejectPage],
  );

  // Retire the request during commit so an old visit cannot reject the replacement report.
  useLayoutEffect(
    () => () => {
      const active = request.current;
      request.current = null;
      active?.cancel();
    },
    [fetchPage],
  );
  useEffect(() => {
    void fetchPage(firstPage());
  }, [fetchPage]);

  const page = snapshot?.description.checked ? snapshot : null;

  return { snapshot, page, historyInvalid, pending, error, denied, attempt, fetchPage };
}

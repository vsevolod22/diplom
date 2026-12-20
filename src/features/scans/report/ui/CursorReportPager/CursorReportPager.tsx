import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { hashKey, isCancelledError, QueryClientContext } from '@tanstack/react-query';
import type { QueryKey } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import {
  ReportCursorResetError,
  ReportQueryError,
  ReportViewContractError,
} from '@/shared/api/scans/reportView';
import { CveReportContractError } from '@/shared/api/scans/cveDbMetadata';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { ReportPageSessionExpiryContext } from '../../pageSession';
import { ReportIdentityError, type PageDescription } from '../../paginationContract';
import { ReportPageNavigation } from '../ReportPageNavigation/ReportPageNavigation';

class ReportReplayError extends ReportIdentityError {}

type Entry = {
  cursor: string | undefined;
  start: number;
  rowIds: string[];
  rowFingerprint: string;
  nextCursor: string | null;
};
type Snapshot<T> = { data: T; description: PageDescription; index: number; start: number; entries: Entry[] };
type Attempt = { cursor: string | undefined; index: number; start: number };
type Props<T> = {
  reportKey: string;
  queryKey?: QueryKey;
  label: string;
  enabled: boolean;
  waiting: string;
  load: (cursor: string | undefined, signal: AbortSignal) => Promise<T>;
  describe: (data: T) => PageDescription;
  controls?: (pending: boolean) => ReactNode;
  numberedPageSize?: number;
  pageStart?: React.RefObject<HTMLElement | null>;
  children: (data: T) => ReactNode;
};

export function CursorReportPager<T>(props: Props<T>) {
  // A new scope/status identity destroys confirmed data, cursor history and pending work.
  return (
    <PagerSession
      key={JSON.stringify([props.reportKey, hashKey(props.queryKey ?? [props.reportKey])])}
      {...props}
    />
  );
}

function PagerSession<T>({
  reportKey,
  queryKey,
  label,
  enabled,
  waiting,
  load,
  describe,
  controls,
  children,
  numberedPageSize,
  pageStart,
}: Props<T>) {
  // Standalone renderers may omit the provider; application reports use its existing client.
  const queryClient = useContext(QueryClientContext);
  const onSessionExpired = useContext(ReportPageSessionExpiryContext);
  // The keyed session remounts whenever this query identity changes.
  const baseQueryKey = useRef(queryKey ?? [reportKey]).current;
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null);
  const confirmed = useRef<Snapshot<T> | null>(null);
  const displayed = useRef<Snapshot<T> | null>(null);
  const [historyInvalid, setHistoryInvalid] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  const [attempt, setAttempt] = useState<Attempt>({ cursor: undefined, index: 0, start: 0 });
  const request = useRef<{ controller: AbortController; queryKey: QueryKey } | null>(null);
  const pageStatus = useRef<HTMLDivElement>(null);
  const bottomTrigger = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (pending || !bottomTrigger.current) {
      return;
    }

    if (!error && snapshot && bottomTrigger.current === document.activeElement) {
      pageStart?.current?.focus();
    }

    bottomTrigger.current = null;
  }, [pending, error, snapshot, pageStart]);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const retryRef = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, () => pageStatus.current),
    [trackRemoval],
  );
  // Keep the retry mounted while a new attempt is pending, but dismiss the previous error toast.
  const visibleError = pending ? null : error;
  useLayoutEffect(() => {
    restoreFocus(enabled && !pending && !denied && snapshot !== null && error === null);
  });

  const fetchPage = useCallback(
    async (target: Attempt) => {
      if (request.current || !enabled) {
        return;
      }

      const controller = new AbortController();
      const pageQueryKey = [...baseQueryKey, target.cursor ?? null];
      const active = { controller, queryKey: pageQueryKey };
      request.current = active;
      let querySignal: AbortSignal | undefined;
      const abort = () => controller.abort();
      setPending(true);
      setAttempt(target);
      try {
        const data = queryClient
          ? await queryClient.fetchQuery({
              queryKey: pageQueryKey,
              queryFn: async ({ signal }) => {
                querySignal = signal;
                signal.addEventListener('abort', abort, { once: true });

                if (signal.aborted) {
                  abort();
                }

                const page = await load(target.cursor, controller.signal);
                controller.signal.throwIfAborted();

                return page;
              },
              // Revisits must reach the backend to detect changed content under the same identity.
              staleTime: 0,
              gcTime: 0,
              retry: false,
              networkMode: 'always',
              structuralSharing: false,
            })
          : await load(target.cursor, controller.signal);

        if (controller.signal.aborted) {
          return;
        }

        const description = describe(data);
        const previous = confirmed.current;

        if (description.offset !== undefined && description.offset !== target.start) {
          throw new ReportViewContractError();
        }

        if (
          previous &&
          (description.identity !== previous.description.identity ||
            description.total !== previous.description.total ||
            !description.checked)
        ) {
          throw new ReportIdentityError();
        }

        const visited = previous?.entries[target.index];

        if (
          visited &&
          (visited.cursor !== target.cursor ||
            visited.start !== target.start ||
            visited.nextCursor !== description.nextCursor ||
            JSON.stringify(visited.rowIds) !== JSON.stringify(description.rowIds))
        ) {
          throw new ReportIdentityError();
        }

        if (visited && visited.rowFingerprint !== description.rowFingerprint) {
          throw new ReportReplayError();
        }

        // Back changes the displayed index, not the fingerprints of visited forward pages.
        const entries = previous?.entries.slice() ?? [];
        const earlierEntries = entries.slice(0, target.index);
        const ids = new Set(description.rowIds);
        const checkedEntries = numberedPageSize
          ? entries.filter((_, index) => index !== target.index)
          : earlierEntries;
        const earlierIds = new Set(checkedEntries.flatMap((entry) => entry.rowIds));
        const end = target.start + description.rowIds.length;
        const inconsistentTotal =
          description.checked &&
          description.total !== null &&
          (description.nextCursor === null ? end !== description.total : end >= description.total);

        if (
          ids.size !== description.rowIds.length ||
          description.rowIds.some((id) => earlierIds.has(id)) ||
          (description.nextCursor !== null &&
            (description.rowIds.length === 0 ||
              description.nextCursor === target.cursor ||
              earlierEntries.some((entry) => entry.cursor === description.nextCursor))) ||
          inconsistentTotal
        ) {
          if (description.offset !== undefined) {
            throw new ReportViewContractError();
          }

          throw new Error('Invalid pagination');
        }

        entries[target.index] = {
          cursor: target.cursor,
          start: target.start,
          rowIds: description.rowIds,
          rowFingerprint: description.rowFingerprint,
          nextCursor: description.nextCursor,
        };
        const next = { data, description, index: target.index, start: target.start, entries };
        confirmed.current = next;
        displayed.current = next;
        setSnapshot(next);
        setHistoryInvalid(false);
        setDenied(false);
        setError(null);
      } catch (failure) {
        if (controller.signal.aborted || isCancelledError(failure)) {
          return;
        }

        if (failure instanceof ScanAccessError && failure.status === 401) {
          onSessionExpired?.(failure);
        }

        const accessLost =
          failure instanceof ScanAccessError ||
          (failure instanceof Error &&
            (failure.message === 'Скан недоступен' || failure.message.startsWith('Сессия изменилась:')));

        if (!accessLost && failure instanceof ReportReplayError) {
          // Same scope/metadata: keep only the last confirmed view, not the rejected payload/history.
          const retained = displayed.current ? { ...displayed.current, entries: [] } : null;
          confirmed.current = null;
          displayed.current = retained;
          setSnapshot(retained);
          setHistoryInvalid(true);
          setAttempt({ cursor: undefined, index: 0, start: 0 });
          setError('Содержимое отчёта изменилось. Начните с первой страницы.');
        } else if (
          accessLost ||
          failure instanceof ReportIdentityError ||
          failure instanceof CveReportContractError ||
          failure instanceof ReportViewContractError ||
          failure instanceof ReportCursorResetError
        ) {
          confirmed.current = null;
          displayed.current = null;
          setHistoryInvalid(false);
          setSnapshot(null);
          setAttempt({ cursor: undefined, index: 0, start: 0 });
          setDenied(accessLost);
          const message = accessLost
            ? 'Доступ к отчёту утрачен.'
            : failure instanceof ReportQueryError
              ? 'Измените фильтры отчёта.'
              : failure instanceof ReportCursorResetError
                ? 'Переход устарел. Начните с первой страницы.'
                : 'Не удалось подтвердить страницу отчёта.';
          setError(message);
        } else {
          setError('Не удалось загрузить страницу.');
        }
      } finally {
        querySignal?.removeEventListener('abort', abort);

        if (request.current === active) {
          // Only the imperative, validated snapshot survives; no private rows persist in QueryCache.
          queryClient?.removeQueries({ queryKey: pageQueryKey, exact: true });
          request.current = null;
          setPending(false);
        }
      }
    },
    [enabled, load, describe, queryClient, baseQueryKey, numberedPageSize, onSessionExpired],
  );

  // Retire the request during commit so an old visit cannot reject the replacement report.
  useLayoutEffect(
    () => () => {
      const active = request.current;
      request.current = null;

      if (active) {
        active.controller.abort();
        void queryClient?.cancelQueries({ queryKey: active.queryKey, exact: true });
        queryClient?.removeQueries({ queryKey: active.queryKey, exact: true });
      }
    },
    [fetchPage, queryClient],
  );
  useEffect(() => {
    void fetchPage({ cursor: undefined, index: 0, start: 0 });
  }, [fetchPage]);

  const page = snapshot?.description.checked ? snapshot : null;
  const failedBack = visibleError && page && !historyInvalid && attempt.index < page.index;
  function retryBack() {
    // Sonner synchronously restores its previous target on blur. Let that finish
    // before focusing the status; never move focus on request completion.
    const trigger = document.activeElement;

    if (trigger instanceof HTMLElement && trigger.matches('[data-sonner-toast] [data-action]')) {
      trigger.blur();
      pageStatus.current?.focus();
    }

    void fetchPage(attempt);
  }

  useErrorToast(
    failedBack
      ? `Не удалось открыть страницу ${attempt.index + 1}`
      : visibleError
        ? `${label}: ${visibleError}`
        : null,
    failedBack ? retryBack : undefined,
  );
  const previous = page && !historyInvalid && page.index > 0 ? page.entries[page.index - 1] : null;
  const nextCursor = page?.description.nextCursor ?? null;
  const navigable = !!page && page.description.rowIds.length > 0 && (page.index > 0 || nextCursor !== null);
  const pageCount =
    page && numberedPageSize && page.description.total !== null
      ? Math.ceil(page.description.total / numberedPageSize)
      : 0;
  function goToPage(index: number) {
    if (
      !page ||
      !numberedPageSize ||
      pending ||
      historyInvalid ||
      denied ||
      index < 0 ||
      index >= pageCount ||
      index === page.index
    ) {
      return;
    }

    const visited = page.entries[index];

    if (visited) {
      void fetchPage({ ...visited, index });

      return;
    }

    if (index === 0) {
      void fetchPage({ cursor: undefined, index: 0, start: 0 });

      return;
    }

    // Cursor offsets are coordinates, never authority. Keep the server-issued
    // query/snapshot hashes intact; the backend rechecks ownership and both hashes.
    const basis = page.entries[page.index]?.cursor ?? page.description.nextCursor;

    if (!basis || page.description.offset === undefined) {
      return;
    }

    try {
      const token = JSON.parse(atob(basis.replace(/-/g, '+').replace(/_/g, '/')));

      if (token.v !== 1 || !/^[a-f0-9]{64}$/.test(token.q) || !/^[a-f0-9]{64}$/.test(token.r)) {
        return;
      }

      const start = index * numberedPageSize;
      const cursor = btoa(JSON.stringify({ v: 1, q: token.q, r: token.r, o: start }))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
      void fetchPage({ cursor, index, start });
    } catch {
      /* A non-report-v1 cursor does not authorize arbitrary page jumps. */
    }
  }

  const navigation = (position: 'top' | 'bottom') => {
    const blocked = historyInvalid || denied;

    if (numberedPageSize && page && page.description.offset !== undefined) {
      return pageCount < 2 ? null : (
        <ReportPageNavigation
          mode="numbered"
          label={label}
          position={position}
          pending={pending}
          blocked={blocked}
          pageIndex={page.index}
          pageCount={pageCount}
          onGoToPage={goToPage}
        />
      );
    }

    return navigable ? (
      <ReportPageNavigation
        mode="cursor"
        label={label}
        position={position}
        pending={pending}
        blocked={blocked}
        canGoBack={!!previous}
        canGoForward={nextCursor !== null}
        onPrevious={(trigger) => {
          if (position === 'bottom' && pageStart) {
            bottomTrigger.current = trigger;
          }

          if (previous) {
            void fetchPage({ ...previous, index: (page?.index ?? 0) - 1 });
          }
        }}
        onNext={(trigger) => {
          if (position === 'bottom' && pageStart) {
            bottomTrigger.current = trigger;
          }

          if (page && nextCursor !== null) {
            void fetchPage({
              cursor: nextCursor,
              index: page.index + 1,
              start: page.start + page.description.rowIds.length,
            });
          }
        }}
      />
    ) : null;
  };

  return (
    <div className="scan-report-pages" aria-busy={pending}>
      {controls?.(pending)}
      {!enabled ? (
        <p>{waiting}</p>
      ) : (
        <>
          <div
            ref={pageStatus}
            tabIndex={-1}
            className="scan-report-pages__status"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {page ? (
              <>
                {page.index > 0 || page.description.rowIds.length > 0 ? (
                  <strong>Страница {page.index + 1}</strong>
                ) : null}
                {page.description.rowIds.length ? (
                  <span>
                    Строки {page.start + 1}–{page.start + page.description.rowIds.length}
                  </span>
                ) : null}
                <span>
                  {page.description.total !== null
                    ? `${page.description.wholeTotal !== undefined ? 'Совпадений во всём отчёте' : 'Подтверждённый итог'} ${label}: ${page.description.total}`
                    : `Итог ${label} неизвестен`}
                </span>
                {page.description.wholeTotal !== undefined &&
                page.description.wholeTotal !== page.description.total ? (
                  <span>
                    {page.description.wholeTotal === null
                      ? `Полный итог ${label} неизвестен`
                      : `Полный итог ${label}: ${page.description.wholeTotal}`}
                  </span>
                ) : null}
              </>
            ) : !pending && (snapshot || error) ? (
              <span>{snapshot?.description.uncheckedStatus ?? 'Итог неизвестен'}</span>
            ) : null}
            {page && (historyInvalid || (visibleError && !failedBack)) ? (
              <span>Показана предыдущая страница</span>
            ) : null}
            {pending ? <span>Загружаем страницу…</span> : null}
          </div>
          {error && !denied && (!page || historyInvalid) ? (
            <div className="scan-report-pages__recovery">
              <GuardedButton
                ref={retryRef}
                aria-disabled={pending || undefined}
                onClick={() => void fetchPage(attempt)}
                aria-label={`Повторить загрузку ${label}`}
              >
                Повторить загрузку
              </GuardedButton>
            </div>
          ) : null}
          {navigation('top')}
          {snapshot && !denied ? children(snapshot.data) : null}
          {navigation('bottom')}
        </>
      )}
    </div>
  );
}

import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { Box, ChevronDown, ChevronRight, GitCommitHorizontal, SlidersHorizontal, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  activeHistoryInterval,
  refreshHistoryOnReturn,
  useRememberHistory,
  validateHistoryPage,
} from '@/features/scan-history';
import type { LiveContext } from '@/features/scans/liveScanContext';
import {
  formatScanTime,
  scanCommitTarget,
  scanImageTagReference,
  scanImageTarget,
  shortScanId,
} from '@/features/scans/scanDisplay';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { useSubmittedImageTag } from '@/features/scans/submittedImageTag';
import { ScanFavoriteButton, ScanFavoritesList, scanFavoriteKind } from '@/features/scan-favorites';
import { requestBrowserSessionCheck } from '@/shared/api/auth/readBrowserSession';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import {
  isValidScanHistorySearch,
  MAX_SCAN_HISTORY_SEARCH_BYTES,
  readScanHistory,
  scanHistorySources,
  scanHistoryStates,
  type ScanHistoryFilters,
  type ScanHistoryPage,
  type ScanHistoryRow,
} from '@/shared/api/scans/scanHistoryTransport';
import { ScanListIdentityError } from '@/shared/api/scans/scanTransport';
import { utf8Bytes } from '@/shared/api/scans/vulnAdvisory';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { Button } from '@/shared/ui/actions/Button';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { Alert } from '@/shared/ui/feedback/Alert';
import { Badge } from '@/shared/ui/feedback/Badge';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { ScanUpdatedStatus } from '../detail/ScanUpdatedStatus/ScanUpdatedStatus';
import { ScanListAnnouncement, ScanListLoading } from '../list/ScanListNotices/ScanListNotices';
import './unified-scan-history.css';
import '../list/ScanListRows/scan-records.css';

const DEFAULT_FILTERS: ScanHistoryFilters = { source: 'all', state: '', q: '' };
const SOURCE_LABELS = { all: 'Все типы', image: 'Образ', github: 'Коммит GitHub' };
const FILTER_NAMES = { source: 'Тип', state: 'Статус', q: 'Поиск' };
const SOURCE_OPTIONS = scanHistorySources.map((value) => ({ value, label: SOURCE_LABELS[value] }));
const STATE_OPTIONS = [
  { value: '', label: 'Все статусы' },
  ...scanHistoryStates.map((value) => ({ value, label: stateLabels[value] })),
];
const STATE_TONES = {
  queued: 'neutral',
  running: 'info',
  completed: 'neutral',
  partial: 'warning',
  failed: 'danger',
  cancelled: 'neutral',
} as const;

function filterSource(value: string) {
  return scanHistorySources.find((source) => source === value) ?? 'all';
}

function filterState(value: string) {
  return scanHistoryStates.find((state) => state === value) ?? '';
}

function readFilterParam(params: URLSearchParams, name: keyof ScanHistoryFilters) {
  const values = params.getAll(name);

  return values.length === 1 ? values[0] : '';
}

function readFilters(params: URLSearchParams): ScanHistoryFilters {
  const search = readFilterParam(params, 'q');

  return {
    source: filterSource(readFilterParam(params, 'source')),
    state: filterState(readFilterParam(params, 'state')),
    q: isValidScanHistorySearch(search) ? search.trim() : '',
  };
}

function filtersToParams({ source, state, q }: ScanHistoryFilters) {
  const params = new URLSearchParams();

  if (source !== 'all') {
    params.set('source', source);
  }

  if (state) {
    params.set('state', state);
  }

  if (q) {
    params.set('q', q);
  }

  return params;
}

function searchError(value: string) {
  const query = value.trim();

  if (isValidScanHistorySearch(query)) {
    return null;
  }

  let excess = utf8Bytes(query) - MAX_SCAN_HISTORY_SEARCH_BYTES;

  if (excess <= 0) {
    return 'Уберите табуляцию и другие управляющие символы.';
  }

  const segments = new Intl.Segmenter('ru').segment(query);
  let count = 0;
  for (let end = query.length; excess > 0; ) {
    const last = segments.containing(end - 1)!;
    end = last.index;
    excess -= utf8Bytes(last.segment);
    count++;
  }
  const form = new Intl.PluralRules('ru').select(count);
  const unit = form === 'one' ? 'символ' : form === 'few' ? 'символа' : 'символов';

  return `Уберите ${count} ${unit} с конца.`;
}

export function UnifiedScanHistory({ scope }: { scope: LiveContext['scope'] }) {
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const filterKey = filtersToParams(filters).toString();
  const client = useQueryClient();
  const reload = useRef<HTMLButtonElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const [, generation, subject] = scope;
  const queryKey = [...scope, 'scan-history', filters];
  // A manual refresh starts over at page one. Keep the last accepted pages in
  // the same session cache so switching filters during an outage is reversible.
  const fallbackKey = [...scope, 'history-before-refresh', filterKey];
  const beforeRefresh = client.getQueryData<{
    data: InfiniteData<ScanHistoryPage>;
    updatedAt: number;
  }>(fallbackKey);
  const history = useInfiniteQuery({
    queryKey,
    gcTime: 5 * 60_000,
    retry: false,
    refetchOnMount: true,
    refetchOnReconnect: false,
    refetchIntervalInBackground: false,
    networkMode: 'always',
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const page = await readScanHistory({ generation, subject }, filters, pageParam, signal);
      const previous = client.getQueryData<InfiniteData<ScanHistoryPage, string | null>>(queryKey);

      return validateHistoryPage(page, pageParam, signal, previous);
    },
    refetchOnWindowFocus: (query) => refreshHistoryOnReturn(query),
    refetchInterval: (query) => activeHistoryInterval(query, beforeRefresh?.data),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const denied = history.error instanceof ScanAccessError;
  const previous = beforeRefresh?.data;
  useLayoutEffect(() => {
    if (previous && (denied || history.data)) {
      client.removeQueries({ queryKey: [...scope, 'history-before-refresh', filterKey], exact: true });
    }
  }, [client, scope, filterKey, previous, denied, history.data]);
  const showingPrevious = !denied && !history.data && previous !== undefined;
  const updatedAt = history.dataUpdatedAt || (showingPrevious ? beforeRefresh?.updatedAt : undefined);
  const lastUpdated = !denied && updatedAt ? new Date(updatedAt).toISOString() : null;
  const scans = denied ? undefined : (history.data ?? previous)?.pages.flatMap((page) => page.scans);
  const loadingRows = history.isPending || history.isFetchingNextPage;
  const showEmpty = scans?.length === 0 && !showingPrevious && !history.error;
  const filtered = filters.source !== 'all' || filters.state !== '' || filters.q !== '';
  const canLoadMore = !denied && history.hasNextPage && !(history.error instanceof ScanListIdentityError);
  const hasNextPage =
    history.data && !(history.error instanceof ScanListIdentityError) ? history.hasNextPage : undefined;
  // While the last verified snapshot is shown during a refresh, it still tells whether all of its pages were loaded.
  const previousHasNext = previous ? previous.pages.at(-1)?.nextCursor != null : undefined;
  const hasMoreRows = history.data ? history.hasNextPage : previousHasNext;
  const commitRuns = new Map<string, number>();
  let githubCount = 0;
  for (const scan of scans ?? []) {
    if (scan.source === 'github') {
      githubCount++;
      const key = scan.target.toLowerCase();
      commitRuns.set(key, (commitRuns.get(key) ?? 0) + 1);
    }
  }
  const unauthorized = history.error instanceof ScanAccessError && history.error.status === 401;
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
    } else if (history.isError && !history.isFetching && !denied) {
      refreshHistory();
    }
  }

  function refreshHistory() {
    if (history.data) {
      client.setQueryData(fallbackKey, { data: history.data, updatedAt: history.dataUpdatedAt });
    }

    // Start at page one, keeping previously verified rows until the replacement succeeds.
    void client.resetQueries({ queryKey, exact: true });
  }

  useErrorToast(
    history.isError && !denied && !history.isFetching
      ? filtered || scans
        ? 'Не удалось обновить историю'
        : 'Не удалось загрузить историю'
      : null,
    () => {
      if (history.isFetchNextPageError && canLoadMore) {
        void history.fetchNextPage({ cancelRefetch: false });
      } else {
        refreshHistory();
      }
    },
  );

  return (
    <div className="workbench-v2 workbench-v2--list scan-journey-list scan-history">
      <HistoryFiltersForm filters={filters} filterKey={filterKey} onApply={applyFilters} />
      <ScanFavoritesList demo={false} scans={scans} metadataAllowed={!denied} />

      <ScanListAnnouncement
        canAnnounce={!denied}
        pending={loadingRows}
        scanCount={showingPrevious ? undefined : scans?.length}
        showEmptyHistory={showEmpty}
        hasNextPage={hasNextPage}
      />
      {history.isPending && !showingPrevious ? <ScanListLoading /> : null}
      {history.error instanceof ScanAccessError ? (
        <Alert role="alert" tone="warning">
          {history.error.message}
        </Alert>
      ) : null}
      {showingPrevious ? (
        <p className="text-(--wb-muted)">Показаны данные последней успешной загрузки.</p>
      ) : null}
      {lastUpdated ? <ScanUpdatedStatus updatedAt={lastUpdated} history /> : null}
      {showEmpty ? (
        <div className="workbench-v2__empty scan-records-empty">
          <img
            className="scan-records-empty__art"
            src="/art/empty-tray.svg"
            alt=""
            width={148}
            height={109}
            decoding="async"
          />
          <h2>{filtered ? 'По фильтрам ничего не найдено' : 'Проверок пока нет'}</h2>
        </div>
      ) : null}
      {scans?.length ? (
        <>
          <p className="scan-history__counts text-(--wb-muted)">
            {hasMoreRows ? `Загружено ${scans.length}` : `Всего ${scans.length}`}
            {filters.source === 'all'
              ? ` · Образы: ${scans.length - githubCount} · Коммиты GitHub: ${githubCount}`
              : null}
          </p>
          <div className="workbench-v2__history scan-records" aria-busy={loadingRows}>
            <div className="workbench-v2__columns" aria-hidden="true">
              <span>Цель проверки</span>
              <span>Статус</span>
            </div>
            <ol className="workbench-v2__records" role="list">
              {scans.map((scan) => (
                <HistoryRow
                  key={scan.scanId}
                  scan={scan}
                  rememberRow={rememberRow}
                  repeatedCommit={
                    scan.source === 'github' && (commitRuns.get(scan.target.toLowerCase()) ?? 0) > 1
                  }
                />
              ))}
            </ol>
          </div>
        </>
      ) : null}
      {!denied ? (
        <div className="workbench-v2__pagination-actions">
          {canLoadMore ? (
            <GuardedButton
              ref={moreRef}
              aria-disabled={history.isFetching || undefined}
              onClick={() => void history.fetchNextPage({ cancelRefetch: false })}
            >
              Показать ещё
            </GuardedButton>
          ) : null}
          <GuardedButton
            ref={reload}
            variant="ghost"
            aria-disabled={history.isFetching || undefined}
            onClick={refreshHistory}
          >
            {history.isError && !scans ? 'Повторить' : 'Обновить список'}
          </GuardedButton>
        </div>
      ) : null}
    </div>
  );
}

function HistoryFiltersForm({
  filters,
  filterKey,
  onApply,
}: {
  filters: ScanHistoryFilters;
  filterKey: string;
  onApply: (filters: ScanHistoryFilters) => void;
}) {
  const id = useId();
  const formId = `${id}-filters`;
  const searchErrorId = `${id}-search-error`;
  const [draft, setDraft] = useState({
    filterKey,
    values: filters,
    invalidSearch: false,
    removingTo: null as string | null,
  });
  const [open, setOpen] = useState(false);
  const filterToggle = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    function revealFocusedFilter() {
      const active = document.activeElement;

      if (active instanceof HTMLElement && searchInput.current?.form?.contains(active)) {
        active.scrollIntoView({ block: 'nearest' });
      }
    }

    window.addEventListener('resize', revealFocusedFilter);

    return () => window.removeEventListener('resize', revealFocusedFilter);
  }, [open]);

  function collapseFilters() {
    if (!open || !filterToggle.current?.offsetParent) {
      return;
    }

    setOpen(false);
    filterToggle.current.focus();
  }

  function closeOnEscape(event: KeyboardEvent<HTMLDivElement>) {
    // Selects render their listbox into a portal: React bubbles those key events here,
    // but the target is outside this shell and keeps its own Escape handling.
    if (!open || event.key !== 'Escape' || event.defaultPrevented || !filterToggle.current?.offsetParent) {
      return;
    }

    if (!event.currentTarget.contains(event.target as Node)) {
      return;
    }

    event.preventDefault();
    collapseFilters();
  }

  // Back/Forward restores applied filters. A chip removal edits only its own field.
  if (draft.filterKey !== filterKey) {
    setDraft(
      draft.removingTo === filterKey
        ? { ...draft, filterKey, removingTo: null }
        : { filterKey, values: filters, invalidSearch: false, removingTo: null },
    );
  }

  const error = draft.invalidSearch ? searchError(draft.values.q) : null;
  const activeFilters = (
    [
      { key: 'source', label: filters.source === 'all' ? '' : SOURCE_LABELS[filters.source] },
      { key: 'state', label: filters.state ? stateLabels[filters.state] : '' },
      { key: 'q', label: filters.q },
    ] as const
  ).filter(({ label }) => label);

  function editFilters(changes: Partial<ScanHistoryFilters>) {
    const values = { ...draft.values, ...changes };
    setDraft({
      ...draft,
      values,
      invalidSearch: draft.invalidSearch && !isValidScanHistorySearch(values.q.trim()),
    });
  }

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = draft.values.q.trim();

    if (!isValidScanHistorySearch(q)) {
      setDraft({ ...draft, invalidSearch: true });
      searchInput.current?.focus();
      searchInput.current?.scrollIntoView?.({ block: 'center' });

      return;
    }

    editFilters({ q });
    collapseFilters();
    onApply({ ...draft.values, q });
  }

  function resetFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDraft({ filterKey, values: DEFAULT_FILTERS, invalidSearch: false, removingTo: null });
    collapseFilters();
    onApply(DEFAULT_FILTERS);
  }

  return (
    <div className="scan-history__filters-shell" onKeyDown={closeOnEscape}>
      <div className="scan-history__filters-bar">
        <button
          type="button"
          className="scan-history__filters-toggle"
          ref={filterToggle}
          aria-expanded={open}
          aria-controls={formId}
          onClick={() => setOpen(!open)}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          <span>Фильтры</span>
          {activeFilters.length ? (
            <span className="scan-history__filters-count" aria-hidden="true">
              {activeFilters.length}
            </span>
          ) : null}
          <ChevronDown size={16} aria-hidden="true" className="scan-history__filters-chevron" />
        </button>
      </div>
      <div className="scan-history__filters-collapse" data-state={open ? 'open' : 'closed'}>
        <div className="scan-history__filters-collapse-inner">
          <form
            id={formId}
            className="scan-history__filters"
            aria-label="Фильтры проверок"
            onFocus={() => {
              // Keep the focused control mounted and visible when zoom switches to compact mode.
              if (!filterToggle.current?.offsetParent) {
                setOpen(true);
              }
            }}
            onBlur={(event) => {
              if (!filterToggle.current?.offsetParent && !event.currentTarget.contains(event.relatedTarget)) {
                setOpen(false);
              }
            }}
            onSubmit={submitFilters}
            onReset={resetFilters}
          >
            <div className="scan-history__field">
              <label htmlFor={`${id}-source`}>Тип проверки</label>
              <ScanSelect
                id={`${id}-source`}
                value={draft.values.source}
                options={SOURCE_OPTIONS}
                onValueChange={(value) => editFilters({ source: filterSource(value) })}
              />
            </div>
            <div className="scan-history__field">
              <label htmlFor={`${id}-state`}>Статус</label>
              <ScanSelect
                id={`${id}-state`}
                value={draft.values.state}
                options={STATE_OPTIONS}
                onValueChange={(value) => editFilters({ state: filterState(value) })}
              />
            </div>
            <div className="scan-history__field">
              <label htmlFor={`${id}-search`}>Поиск по цели</label>
              <input
                ref={searchInput}
                id={`${id}-search`}
                name="q"
                type="search"
                value={draft.values.q}
                autoComplete="off"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? searchErrorId : undefined}
                maxLength={MAX_SCAN_HISTORY_SEARCH_BYTES}
                placeholder="Образ, репозиторий, SHA"
                onChange={(event) => editFilters({ q: event.target.value })}
              />
              {error ? (
                <p className="scan-history__search-error" id={searchErrorId} role="alert">
                  {error}
                </p>
              ) : null}
            </div>
            <div className="scan-history__filter-actions">
              <Button type="submit" variant="secondary">
                Применить
              </Button>
              <Button type="reset" variant="ghost">
                Сбросить
              </Button>
            </div>
          </form>
        </div>
      </div>
      {activeFilters.length ? (
        <div className="scan-history__filters-active" role="group" aria-label="Активные фильтры">
          {activeFilters.map(({ key, label }) => (
            <button
              type="button"
              key={key}
              aria-label={`Снять фильтр: ${FILTER_NAMES[key]}: ${label}`}
              onClick={() => {
                const toggle = filterToggle.current;

                if (!open && toggle?.offsetParent) {
                  toggle.focus();
                } else {
                  searchInput.current?.focus();
                }

                const next = { ...filters, [key]: DEFAULT_FILTERS[key] };
                setDraft({
                  ...draft,
                  removingTo: filtersToParams(next).toString(),
                  values: { ...draft.values, [key]: DEFAULT_FILTERS[key] },
                  invalidSearch: key !== 'q' && draft.invalidSearch,
                });
                onApply(next);
              }}
            >
              {FILTER_NAMES[key]}: {label} <X size={15} aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function HistoryRow({
  scan,
  repeatedCommit,
  rememberRow,
}: {
  scan: ScanHistoryRow;
  repeatedCommit: boolean;
  rememberRow: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const github = scan.source === 'github';
  const Icon = github ? GitCommitHorizontal : Box;
  const path = github ? '/scans/github' : '/scans';
  const active = scan.state === 'queued' || scan.state === 'running';
  const action = active ? 'Ход проверки' : 'Открыть отчёт';
  const commit = github ? scanCommitTarget(scan.target) : null;
  const { image: imageTarget, digest } = scanImageTarget(scan.target);
  const submitted = useSubmittedImageTag(scan.scanId, github ? undefined : scan.target, false);
  const apiTagged = github ? undefined : scanImageTagReference(scan.target, scan.imageTag);
  const tagged = apiTagged ?? submitted;
  const target = commit ? `${commit.repository} · SHA ${commit.sha.slice(0, 12)}` : (tagged ?? imageTarget);
  const taggedTarget = tagged && digest ? `${tagged}@${digest}` : tagged;
  const fullTarget = commit ? `${commit.repository} · SHA ${commit.sha}` : (taggedTarget ?? scan.target);
  const identifier = commit?.sha ?? digest;

  return (
    <li className="scan-record-item">
      <Link
        id={`history-row-${scan.scanId}`}
        onClick={rememberRow}
        className="workbench-v2__record"
        to={`${path}/${encodeURIComponent(scan.scanId)}`}
        title={github ? scan.target : fullTarget}
      >
        <span className="sr-only">{action}: </span>
        <div className="workbench-v2__target">
          <span className="workbench-v2__image-icon">
            <Icon size={21} aria-hidden="true" />
          </span>
          <h2>{target}</h2>
        </div>
        <div className="workbench-v2__state" data-state={scan.state}>
          <Badge tone={STATE_TONES[scan.state]}>{stateLabels[scan.state]}</Badge>
        </div>
        <p className="workbench-v2__metadata scan-history__metadata">
          <span>{SOURCE_LABELS[scan.source]}</span>{' '}
          {digest ? (
            <code title={digest} aria-hidden="true">
              {digest.slice(0, 19)}…
            </code>
          ) : null}{' '}
          {scan.createdAt ? (
            <time dateTime={scan.createdAt}>{formatScanTime(scan.createdAt)}</time>
          ) : (
            <span>Дата неизвестна</span>
          )}{' '}
          {repeatedCommit ? <span>Несколько запусков этого коммита</span> : null}
          <span title={scan.scanId} aria-hidden="true">
            ID {shortScanId(scan.scanId)}
          </span>
        </p>
        <span className="sr-only">
          {identifier ? `${identifier}, ` : ''}ID {scan.scanId}
        </span>
        <span className="workbench-v2__open" aria-hidden="true">
          <ChevronRight size={19} />
        </span>
      </Link>
      <ScanFavoriteButton
        scanId={scan.scanId}
        kind={scanFavoriteKind(scan.source)}
        demo={false}
        label={fullTarget}
      />
    </li>
  );
}

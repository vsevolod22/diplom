import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { Box, ChevronDown, ChevronRight, GitCommitHorizontal, SlidersHorizontal } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { stateLabels } from '@/features/scans/scanStateLabels';
import {
  ScanFavoriteButton,
  ScanFavoritesList,
  scanFavoriteKind,
} from '@/features/scan-favorites';
import { requestBrowserSessionCheck } from '@/shared/api/auth/readBrowserSession';
import { canonicalGitHubCommitUrl } from '@/shared/api/scans/githubScanTransport';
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
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { Button } from '@/shared/ui/actions/Button';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { Alert } from '@/shared/ui/feedback/Alert';
import { Badge } from '@/shared/ui/feedback/Badge';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { ScanListErrorToast } from '../list/ScanListActions/ScanListActions';
import {
  ScanListAnnouncement,
  ScanListLoading,
  ScanListSnapshot,
} from '../list/ScanListNotices/ScanListNotices';
import './unified-scan-history.css';
import '../list/ScanListRows/scan-records.css';

const DEFAULT_FILTERS: ScanHistoryFilters = { source: 'all', state: '', q: '' };
const SOURCE_LABELS = { all: 'Все типы', image: 'Образ', github: 'Коммит GitHub' };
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
const dateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'short' });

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
  if (source !== 'all') params.set('source', source);
  if (state) params.set('state', state);
  if (q) params.set('q', q);
  return params;
}

export function UnifiedScanHistory({ scope }: { scope: LiveContext['scope'] }) {
  const [params, setParams] = useSearchParams();
  const { key: locationKey } = useLocation();
  const filters = readFilters(params);
  const filterKey = filtersToParams(filters).toString();
  const client = useQueryClient();
  const reload = useRef<HTMLButtonElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const [, generation, subject] = scope;
  const queryKey = [...scope, 'scan-history', filters];
  const [beforeRefresh, setBeforeRefresh] = useState<{
    filterKey: string;
    data: InfiniteData<ScanHistoryPage>;
  } | null>(null);
  const history = useInfiniteQuery({
    queryKey,
    gcTime: 0,
    retry: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: false,
    networkMode: 'always',
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const page = await readScanHistory({ generation, subject }, filters, pageParam, signal);
      if (pageParam === null) return page;

      const previous = client.getQueryData<InfiniteData<ScanHistoryPage, string | null>>(queryKey);
      const seen = new Set(previous?.pages.flatMap(({ scans }) => scans.map(({ scanId }) => scanId)));
      if (
        (page.nextCursor !== null && previous?.pageParams.includes(page.nextCursor)) ||
        page.scans.some(({ scanId }) => seen.has(scanId))
      ) {
        throw new ScanListIdentityError();
      }
      return page;
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const denied = history.error instanceof ScanAccessError;
  const previous = beforeRefresh?.filterKey === filterKey ? beforeRefresh.data : undefined;
  if (beforeRefresh && (!previous || denied || (history.data && history.data !== beforeRefresh.data))) {
    setBeforeRefresh(null);
  }
  const showingPrevious = !denied && !history.data && previous !== undefined;
  const scans = denied ? undefined : (history.data ?? previous)?.pages.flatMap((page) => page.scans);
  const showEmpty = scans?.length === 0 && !showingPrevious && !history.isFetching && !history.error;
  const filtered = filters.source !== 'all' || filters.state !== '' || filters.q !== '';
  const activeFilterLabels = [
    filters.source !== 'all' ? SOURCE_LABELS[filters.source] : null,
    filters.state ? stateLabels[filters.state] : null,
    filters.q ? `«${filters.q}»` : null,
  ].filter((label): label is string => label !== null);
  const canLoadMore = !denied && history.hasNextPage && !(history.error instanceof ScanListIdentityError);
  const unauthorized = history.error instanceof ScanAccessError && history.error.status === 401;
  useEffect(() => {
    if (unauthorized) void requestBrowserSessionCheck(client);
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
    if (nextParams.toString() !== params.toString()) setParams(nextParams);
  }

  function refreshHistory() {
    if (history.data) setBeforeRefresh({ filterKey, data: history.data });
    // Start at page one, keeping previously verified rows until the replacement succeeds.
    void client.resetQueries({ queryKey, exact: true });
  }

  return (
    <div className="workbench-v2 workbench-v2--list scan-journey-list scan-history">
      <ScanListErrorToast error={history.error} hasSnapshot={scans !== undefined} />
      <HistoryFiltersForm
        filters={filters}
        activeFilterLabels={activeFilterLabels}
        locationKey={locationKey}
        onApply={applyFilters}
      />
      <ScanFavoritesList demo={false} />

      <ScanListAnnouncement
        canAnnounce={!denied}
        pending={history.isFetching}
        scanCount={showingPrevious ? undefined : scans?.length}
        showEmptyHistory={showEmpty}
      />
      {history.isPending && !showingPrevious ? <ScanListLoading /> : null}
      {showingPrevious ? (
        <p className="text-(--wb-muted)">Показаны данные последней успешной загрузки.</p>
      ) : null}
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
          <ScanListSnapshot scanCount={scans.length} />
          <div className="workbench-v2__history scan-records" aria-busy={history.isFetching}>
            <div className="workbench-v2__columns" aria-hidden="true">
              <span>Цель проверки</span>
              <span>Статус</span>
            </div>
            <ol className="workbench-v2__records" role="list">
              {scans.map((scan) => (
                <HistoryRow key={scan.scanId} scan={scan} />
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
            Обновить список
          </GuardedButton>
        </div>
      ) : null}
    </div>
  );
}

function HistoryFiltersForm({
  filters,
  activeFilterLabels,
  locationKey,
  onApply,
}: {
  filters: ScanHistoryFilters;
  activeFilterLabels: readonly string[];
  locationKey: string;
  onApply: (filters: ScanHistoryFilters) => void;
}) {
  const id = useId();
  const formId = `${id}-filters`;
  const searchErrorId = `${id}-search-error`;
  const [draft, setDraft] = useState({ locationKey, values: filters, invalidSearch: false });
  const [open, setOpen] = useState(false);
  const filterToggle = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    if (!draft.invalidSearch) return;
    searchInput.current?.focus();
    searchInput.current?.scrollIntoView?.({ block: 'center' });
  }, [draft]);

  useEffect(() => {
    if (!open) return;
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
    if (!open || !filterToggle.current?.offsetParent) return;
    setOpen(false);
    filterToggle.current.focus();
  }

  function closeOnEscape(event: KeyboardEvent<HTMLDivElement>) {
    // Selects render their listbox into a portal: React bubbles those key events here,
    // but the target is outside this shell and keeps its own Escape handling.
    if (!open || event.key !== 'Escape' || event.defaultPrevented || !filterToggle.current?.offsetParent) return;
    if (!event.currentTarget.contains(event.target as Node)) return;
    event.preventDefault();
    collapseFilters();
  }
  // Restore the applied values on Back/Forward while keeping the form controls mounted.
  if (draft.locationKey !== locationKey) setDraft({ locationKey, values: filters, invalidSearch: false });

  function editFilters(changes: Partial<ScanHistoryFilters>) {
    setDraft({ locationKey, values: { ...draft.values, ...changes }, invalidSearch: false });
  }

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = draft.values.q.trim();
    if (!isValidScanHistorySearch(q)) {
      setDraft({ ...draft, invalidSearch: true });
      return;
    }

    editFilters({ q });
    collapseFilters();
    onApply({ ...draft.values, q });
  }

  function resetFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDraft({ locationKey, values: DEFAULT_FILTERS, invalidSearch: false });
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
          {activeFilterLabels.length ? (
            <span className="scan-history__filters-count" aria-hidden="true">
              {activeFilterLabels.length}
            </span>
          ) : null}
          <ChevronDown size={16} aria-hidden="true" className="scan-history__filters-chevron" />
        </button>
        {activeFilterLabels.length && !open ? (
          <div className="scan-history__filters-active" role="group" aria-label="Активные фильтры">
            {activeFilterLabels.map((label, index) => (
              <span key={`${label}-${index}`}>{label}</span>
            ))}
          </div>
        ) : null}
      </div>
      <div className="scan-history__filters-collapse" data-state={open ? 'open' : 'closed'}>
        <div className="scan-history__filters-collapse-inner">
          <form
            id={formId}
            className="scan-history__filters"
            aria-label="Фильтры проверок"
            onFocus={() => {
              // Keep the focused control mounted and visible when zoom switches to compact mode.
              if (!filterToggle.current?.offsetParent) setOpen(true);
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
                aria-invalid={draft.invalidSearch || undefined}
                aria-describedby={draft.invalidSearch ? searchErrorId : undefined}
                maxLength={MAX_SCAN_HISTORY_SEARCH_BYTES}
                placeholder="Образ, репозиторий, SHA"
                onChange={(event) => editFilters({ q: event.target.value })}
              />
            </div>
            <div className="scan-history__filter-actions">
              <Button type="submit" variant="secondary">
                Применить
              </Button>
              <Button type="reset" variant="ghost">
                Сбросить
              </Button>
            </div>
            {draft.invalidSearch ? (
              <Alert className="scan-history__search-error" id={searchErrorId} role="alert" tone="danger">
                Введите более короткий поисковый запрос обычным текстом.
              </Alert>
            ) : null}
          </form>
        </div>
      </div>
    </div>
  );
}

function readCommitTarget(target: string) {
  if (!canonicalGitHubCommitUrl(target)) return null;
  const [owner, repository, , sha] = target.slice('https://github.com/'.length).split('/');
  return { repository: `${owner}/${repository}`, sha };
}

function HistoryRow({ scan }: { scan: ScanHistoryRow }) {
  const github = scan.source === 'github';
  const Icon = github ? GitCommitHorizontal : Box;
  const path = github ? '/scans/github' : '/scans';
  const active = scan.state === 'queued' || scan.state === 'running';
  const action = active ? 'Ход проверки' : 'Открыть отчёт';
  const commit = github ? readCommitTarget(scan.target) : null;
  const digest = github ? undefined : /@(sha256:[a-f0-9]{64})$/.exec(scan.target)?.[1];
  const imageTarget = digest ? scan.target.slice(0, -digest.length - 1) : scan.target;
  const target = commit ? `${commit.repository} · ${commit.sha.slice(0, 12)}` : imageTarget;
  const fullTarget = commit ? `${commit.repository} · ${commit.sha}` : scan.target;
  const identifier = commit?.sha ?? digest;
  return (
    <li className="scan-record-item">
      <Link
        className="workbench-v2__record"
        to={`${path}/${encodeURIComponent(scan.scanId)}`}
        title={github ? scan.target : undefined}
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
            <code title={digest}>
              {digest.slice(0, 19)}…
            </code>
          ) : null}{' '}
          {scan.createdAt ? (
            <time dateTime={scan.createdAt}>{dateFormat.format(new Date(scan.createdAt))}</time>
          ) : (
            <span>Дата неизвестна</span>
          )}
        </p>
        <span className="sr-only">{identifier ? `${identifier}, ` : ''}ID {scan.scanId}</span>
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

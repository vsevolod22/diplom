import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { skipToken, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useLiveScanSession, type LiveContext } from '@/features/scans/liveScanContext';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { requestBrowserSessionCheck } from '@/shared/api/auth/readBrowserSession';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import {
  canRetryGitHubRead,
  createGitHubScanTransport,
  GitHubScanHttpError,
  isGitHubScanId,
  type GitHubScan,
  type GitHubScanTransport,
} from '@/shared/api/scans/githubScanTransport';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { Button } from '@/shared/ui/actions/Button';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { ScanShell } from '@/widgets/scan-shell';
import { GitHubComparisonResults } from './github-compare/GitHubComparisonResults/GitHubComparisonResults';
import { readGitHubReport } from './githubReportNavigation';
import {
  GitHubComparisonError,
  gitHubCommitIdentity,
  gitHubTargetMismatch,
  isGitHubReportState,
  loadGitHubComparison,
  type GitHubReportPair,
} from './github-compare/githubComparison';
import './scan-workbench-v2.css';
import './github-scans.css';
import './github-compare.css';

type ReportOption = { value: string; label: string; sha: string; repository: string };
type ReportSummary = Pick<GitHubScan, 'scanId' | 'commitUrl' | 'state' | 'createdAt'>;
type Selection = { baseline: string; candidate: string; invalidLink: boolean };
type ComparisonVisit = {
  selection: Selection;
  selectedReports: ReportSummary[];
  filter: string;
  confirmed: boolean;
};
type ReportSide = 'baseline' | 'candidate';
const selectionDate = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'medium' });
const reportSides = [
  { side: 'baseline', label: 'Было — исходный отчёт' },
  { side: 'candidate', label: 'Стало — второй отчёт' },
] as const;
type RequestState =
  | { status: 'loading'; reports: GitHubReportPair | null }
  | { status: 'ready'; reports: GitHubReportPair }
  | { status: 'error'; message: string; retry: boolean; reports: GitHubReportPair | null };

function temporaryReadFailure(error: unknown) {
  return error instanceof GitHubScanHttpError
    ? canRetryGitHubRead(error)
    : error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError');
}

function requestMessage(error: unknown, fallback: string) {
  if (error instanceof GitHubComparisonError) {
    return error.message;
  }

  if (!(error instanceof GitHubScanHttpError)) {
    return fallback;
  }

  if (error.status === 401) {
    return 'Сессия истекла. Войдите снова.';
  }

  if (error.status === 429) {
    return 'Слишком много запросов. Повторите позже.';
  }

  return fallback;
}

function readReportId(params: URLSearchParams, side: ReportSide) {
  const ids = params.getAll(side);

  if (ids.length === 0) {
    return '';
  }

  return ids.length === 1 && isGitHubScanId(ids[0]) ? ids[0] : null;
}

function readSelection(search: string): Selection {
  const params = new URLSearchParams(search);
  const baseline = readReportId(params, 'baseline');
  const candidate = readReportId(params, 'candidate');

  return {
    baseline: baseline ?? '',
    candidate: candidate ?? '',
    invalidLink: baseline === null || candidate === null,
  };
}

function historyOption(scan: ReportSummary): ReportOption {
  const { repository, sha } = gitHubCommitIdentity(scan.commitUrl);
  const date = selectionDate.format(new Date(scan.createdAt));

  return {
    value: scan.scanId,
    sha,
    repository,
    label: `${sha} · ${repository} · ${stateLabels[scan.state]} · проверка от ${date}`,
  };
}

function completeLinkedSelection(
  selection: Selection,
  linkedReport: ReportSummary,
  reports: ReadonlyMap<string, ReportSummary>,
  fromReport: boolean,
): Selection {
  const missingSide = selection.baseline ? 'candidate' : 'baseline';
  const history = [...reports.values()];
  const alternatives = history.filter(
    (report) =>
      report.scanId !== linkedReport.scanId &&
      isGitHubReportState(report.state) &&
      !gitHubTargetMismatch(linkedReport.commitUrl, report.commitUrl),
  );

  if (alternatives.length !== 1) {
    return selection;
  }

  // Only suggest scan order on navigation from a report. A deliberate deep
  // link or a manual selection is authoritative, regardless of scan dates.
  const other = alternatives[0];
  // SQLite stamps can tie within one second. History is ordered by the first
  // scan event, newest first, independently of when each worker finished.
  const delta = Date.parse(other.createdAt) - Date.parse(linkedReport.createdAt);
  const linkedIndex = history.findIndex((report) => report.scanId === linkedReport.scanId);

  if (
    fromReport &&
    (delta < 0 || (delta === 0 && linkedIndex >= 0 && linkedIndex < history.indexOf(other)))
  ) {
    return { ...selection, baseline: other.scanId, candidate: linkedReport.scanId };
  }

  return { ...selection, [missingSide]: other.scanId };
}

function reportSummary({ scanId, commitUrl, state, createdAt }: ReportSummary): ReportSummary {
  return { scanId, commitUrl, state, createdAt };
}

const commitMismatchMessage = 'Коммит не совпадает с записью в истории.';

function missingReportMessage({ baseline, candidate }: Selection) {
  if (!baseline && !candidate) {
    return 'Выберите исходный и второй отчёты.';
  }

  if (!baseline) {
    return 'Выберите исходный отчёт.';
  }

  return !candidate ? 'Выберите второй отчёт.' : null;
}

function resolveReportSelection(
  selection: Selection,
  pinnedReports: ReportSummary[],
  summaries: ReadonlyMap<string, ReportSummary>,
) {
  const listedBaseline = summaries.get(selection.baseline);
  const listedCandidate = summaries.get(selection.candidate);
  const baseline = pinnedReports.find(({ scanId }) => scanId === selection.baseline) ?? listedBaseline;
  const candidate = pinnedReports.find(({ scanId }) => scanId === selection.candidate) ?? listedCandidate;
  const identityError =
    (listedBaseline && baseline?.commitUrl !== listedBaseline.commitUrl) ||
    (listedCandidate && candidate?.commitUrl !== listedCandidate.commitUrl);
  const choiceError = identityError
    ? commitMismatchMessage
    : selection.baseline && selection.baseline === selection.candidate
      ? 'Выберите два разных отчёта.'
      : baseline && candidate
        ? gitHubTargetMismatch(baseline.commitUrl, candidate.commitUrl)
        : null;

  return { baseline, candidate, identityError, choiceError } as const;
}

export function GitHubComparePage({ embedded = false }: { embedded?: boolean }) {
  const live = useLiveScanSession();
  const identity = useScanSession();

  if (!live || live.scope[1] !== identity.generation || live.scope[2] !== identity.subject) {
    return null;
  }

  return <GitHubCompareSession key={JSON.stringify(live.scope)} scope={live.scope} embedded={embedded} />;
}

function GitHubCompareSession({ scope, embedded }: { scope: LiveContext['scope']; embedded: boolean }) {
  const { key: locationKey, search, hash, state } = useLocation();
  const navigate = useNavigate();
  const entryKey = typeof state?.githubCompareEntry === 'string' ? state.githubCompareEntry : locationKey;
  const client = useQueryClient();
  const [, generation, subject] = scope;
  const selectionKey = useMemo(() => [...scope, 'github', 'compare-selection'], [scope]);
  const visitKey = useMemo(() => [...selectionKey, entryKey, search], [selectionKey, entryKey, search]);
  const searchSelection = useMemo(() => readSelection(search), [search]);
  const navigatedReport = readGitHubReport(client, scope, state?.baselineScanId);
  const fromReport =
    navigatedReport?.scanId === searchSelection.baseline && isGitHubReportState(navigatedReport.state)
      ? navigatedReport
      : undefined;
  const hasLinkedSelection = Boolean(
    searchSelection.baseline || searchSelection.candidate || searchSelection.invalidLink,
  );
  // Keep the draft alive while the page is open, including long reviews of the results.
  useQuery({ queryKey: visitKey, queryFn: skipToken, notifyOnChangeProps: [] });
  useQuery({ queryKey: selectionKey, queryFn: skipToken, notifyOnChangeProps: [] });
  const visit = client.getQueryState<ComparisonVisit>(visitKey);
  const cached =
    visit?.data || hasLinkedSelection ? visit : client.getQueryState<ComparisonVisit>(selectionKey);
  const previousVisit = cached?.status === 'success' && !cached.isInvalidated ? cached.data : undefined;
  const transport = useMemo(
    () => createGitHubScanTransport({ generation, subject }, () => void requestBrowserSessionCheck(client)),
    [client, generation, subject],
  );
  const rememberVisit = useCallback(
    (visit: ComparisonVisit) => {
      if (!transport.isCurrent()) {
        return;
      }

      // Only the same history entry may restore a result. New visits can reuse the draft.
      client.setQueryData(visitKey, visit);
      client.setQueryData(selectionKey, { ...visit, confirmed: false });
    },
    [client, selectionKey, transport, visitKey],
  );
  const queryKey = [...scope, 'github', 'list'];
  const history = useInfiniteQuery({
    queryKey,
    gcTime: 0,
    retry: (count, error) => count === 0 && transport.isCurrent() && canRetryGitHubRead(error),
    retryDelay: 500,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    networkMode: 'always',
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => transport.list(pageParam, signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const denied =
    history.error instanceof GitHubScanHttpError &&
    (history.error.status === 401 || history.error.status === 403);
  const pages = denied ? undefined : history.data?.pages;
  const summaries = useMemo(() => {
    const index = new Map<string, ReportSummary>();
    for (const page of pages ?? []) {
      for (const scan of page.scans) {
        const previous = index.get(scan.scanId);

        if (previous && previous.commitUrl !== scan.commitUrl) {
          return null;
        }

        index.set(scan.scanId, scan);
      }
    }

    return index;
  }, [pages]);
  const hasSingleLinkedSide =
    !searchSelection.invalidLink && Boolean(searchSelection.baseline) !== Boolean(searchSelection.candidate);
  const linkedReport = fromReport ?? summaries?.get(searchSelection.baseline || searchSelection.candidate);
  const initialSelection =
    hasSingleLinkedSide &&
    linkedReport &&
    isGitHubReportState(linkedReport.state) &&
    history.isSuccess &&
    !history.hasNextPage &&
    summaries
      ? completeLinkedSelection(searchSelection, linkedReport, summaries, Boolean(fromReport))
      : searchSelection;
  const reportOptions = useMemo(() => {
    const options = [...(summaries?.values() ?? [])]
      .filter((scan) => isGitHubReportState(scan.state) && scan.scanId !== fromReport?.scanId)
      .map(historyOption);

    if (fromReport) {
      options.unshift(historyOption(fromReport));
    }

    const counts = new Map<string, number>();
    for (const { label } of options) {
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }

    return options.map((option) =>
      counts.get(option.label) === 1 ? option : { ...option, label: `${option.label} · ${option.value}` },
    );
  }, [fromReport, summaries]);
  const showMore = pages !== undefined && summaries !== null && history.hasNextPage;
  const listedScans = summaries ? [...summaries.values()] : [];
  const activeScans = listedScans.filter((scan) => scan.state === 'queued' || scan.state === 'running');
  const singleReadyReport = !showMore && summaries !== null && reportOptions.length === 1;
  const waitingForReports =
    summaries !== null &&
    reportOptions.length === 0 &&
    !hasLinkedSelection &&
    !(showMore && previousVisit?.selectedReports.length);
  const historyError = history.error
    ? requestMessage(history.error, 'Не удалось загрузить историю.')
    : summaries === null
      ? 'В истории разные коммиты для одной проверки.'
      : null;
  useErrorToast(pages && summaries && !history.isFetching ? historyError : null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const moreRef = useCallback(
    (button: HTMLButtonElement | null) =>
      trackRemoval(button, () => {
        if (!button) {
          return null;
        }

        const doc = button.ownerDocument;

        return (
          doc.querySelector<HTMLButtonElement>('.github-compare__form [role="combobox"]:not(:disabled)') ??
          doc.getElementById('github-compare-selection')
        );
      }),
    [trackRemoval],
  );
  useLayoutEffect(() => {
    restoreFocus((history.isSuccess || history.isFetching) && !showMore);
  });

  const historyControls = (
    <>
      {history.isPending ? <p role="status">Загружаем историю…</p> : null}
      {historyError && (!pages || !summaries) ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="status">{denied || !summaries ? historyError : 'История недоступна'}</p>
          {!denied && !showMore ? (
            <GuardedButton
              ref={moreRef}
              aria-disabled={history.isFetching || undefined}
              onClick={() => void history.refetch({ cancelRefetch: false })}
            >
              Повторить
            </GuardedButton>
          ) : null}
        </div>
      ) : null}
      {history.isSuccess && summaries && summaries.size === 0 && !showMore ? (
        <p>В истории нет отчётов.</p>
      ) : null}
      {showMore ? (
        <GuardedButton
          ref={moreRef}
          aria-disabled={history.isFetching || undefined}
          onClick={() => void history.fetchNextPage({ cancelRefetch: false })}
        >
          Показать ещё
        </GuardedButton>
      ) : null}
    </>
  );

  const Heading = embedded ? 'h2' : 'h1';

  return (
    <ScanShell demo={false} compact embedded={embedded}>
      <div className="workbench-v2 github-scans github-compare">
        <header className="workbench-v2__heading">
          <Heading>Сравнение коммитов GitHub</Heading>
        </header>
        <WorkbenchLink to="/scans/github">К проверкам GitHub</WorkbenchLink>
        {denied || !summaries || pages === undefined ? (
          <section className="github-scans__panel" aria-labelledby="github-compare-selection">
            <h2 id="github-compare-selection" tabIndex={-1}>
              Сохранённые отчёты
            </h2>
            {historyControls}
            {!denied ? (
              <WorkbenchLink to="/scans/github#github-history">Перейти к статусам проверок</WorkbenchLink>
            ) : null}
          </section>
        ) : waitingForReports ? (
          <section className="github-scans__panel" aria-labelledby="github-compare-selection">
            <h2 id="github-compare-selection" tabIndex={-1}>
              Сохранённые отчёты
            </h2>
            {historyControls}
            {activeScans.length > 0 ? (
              <p role="status">
                {showMore
                  ? 'Проверки уже созданы. Ожидаем результаты проверок.'
                  : 'Проверки уже созданы. Ожидаем результаты: отчёты появятся после завершения проверок.'}
              </p>
            ) : summaries.size > 0 ? (
              <p role="status">
                {showMore
                  ? 'На загруженных страницах нет готовых отчётов.'
                  : 'В истории пока нет готовых отчётов.'}
              </p>
            ) : null}
            <WorkbenchLink to="/scans/github#github-history">Перейти к статусам проверок</WorkbenchLink>
          </section>
        ) : (
          <GitHubCompareSelection
            key={entryKey}
            initialSelection={initialSelection}
            previousVisit={previousVisit}
            fromReport={fromReport}
            singleReadyReport={singleReadyReport}
            rememberVisit={rememberVisit}
            confirmSelection={(selection) => {
              if (!transport.isCurrent()) {
                return;
              }

              const params = new URLSearchParams(search);
              params.set('baseline', selection.baseline);
              params.set('candidate', selection.candidate);
              const next = `?${params}`;

              if (next !== search) {
                navigate(
                  { search: next, hash },
                  {
                    replace: true,
                    state: { githubCompareEntry: entryKey },
                    preventScrollReset: true,
                  },
                );
              }
            }}
            transport={transport}
            reportOptions={reportOptions}
            summaries={summaries}
          >
            {historyControls}
          </GitHubCompareSelection>
        )}
      </div>
    </ScanShell>
  );
}

type SelectionProps = {
  initialSelection: Selection;
  previousVisit?: ComparisonVisit;
  fromReport?: ReportSummary;
  singleReadyReport: boolean;
  rememberVisit: (visit: ComparisonVisit) => void;
  confirmSelection: (selection: Selection) => void;
  transport: GitHubScanTransport;
  reportOptions: ReportOption[];
  summaries: ReadonlyMap<string, ReportSummary>;
  children: ReactNode;
};

function GitHubCompareSelection({
  initialSelection,
  previousVisit,
  fromReport,
  singleReadyReport,
  rememberVisit,
  confirmSelection,
  transport,
  reportOptions,
  summaries,
  children,
}: SelectionProps) {
  const [draft, setDraft] = useState<Selection | null>(previousVisit?.selection ?? null);
  const [filter, setFilter] = useState(previousVisit?.filter ?? '');
  const [restoreResult] = useState(previousVisit?.confirmed === true);
  const [comparison, setComparison] = useState<RequestState | null>(null);
  const [verifiedSummaries, setVerifiedSummaries] = useState<ReportSummary[]>(
    previousVisit?.selectedReports ?? [],
  );
  const operation = useRef<AbortController | null>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Re-read both reports on Back: neither the data nor access rights are cached in the visit.
    let active = true;

    if (restoreResult) {
      queueMicrotask(() => {
        if (active && !submitButton.current?.disabled) {
          submitButton.current?.form?.requestSubmit();
        }
      });
    }

    return () => {
      active = false;
      operation.current?.abort();
    };
  }, [restoreResult]);

  const selection = draft ?? initialSelection;
  const pinnedReports = fromReport ? [fromReport, ...verifiedSummaries] : verifiedSummaries;
  const { baseline, candidate, identityError, choiceError } = resolveReportSelection(
    selection,
    pinnedReports,
    summaries,
  );
  const incomplete = !selection.baseline || !selection.candidate;
  const needsAnotherReport = singleReadyReport && incomplete && !choiceError;
  const missingChoice = needsAnotherReport ? null : missingReportMessage(selection);
  const choiceMessage = choiceError ?? missingChoice;
  const missingSide =
    !choiceError && missingChoice && Boolean(selection.baseline) !== Boolean(selection.candidate)
      ? selection.baseline
        ? 'candidate'
        : 'baseline'
      : null;
  const pending = comparison?.status === 'loading';
  const ready = choiceError ? null : (comparison?.reports ?? null);
  useLayoutEffect(() => {
    if (!draft && !filter && !previousVisit) {
      return;
    }

    rememberVisit({
      selection,
      selectedReports: [baseline, candidate].flatMap((scan) => (scan ? [reportSummary(scan)] : [])),
      filter,
      confirmed: Boolean(ready),
    });
  }, [baseline, candidate, draft, filter, previousVisit, ready, rememberVisit, selection]);
  const singleReportToastShown = useRef(false);
  useEffect(() => {
    if (!needsAnotherReport || singleReportToastShown.current) {
      return;
    }

    singleReportToastShown.current = true;
    const id = toast.warning('Для сравнения нужна ещё одна завершённая проверка.', {
      id: 'github-compare-single-report',
      closeButton: true,
    });

    return () => {
      toast.dismiss(id);
    };
  }, [needsAnotherReport]);
  useLayoutEffect(() => {
    const button = submitButton.current;

    if (!ready || !button) {
      return;
    }

    const doc = button.ownerDocument;

    if (doc.activeElement === button && doc.hasFocus()) {
      resultHeading.current?.focus();
    }
  }, [ready]);

  if (identityError && comparison?.status === 'ready') {
    // History may only show the target of a linked report after loading more pages.
    setComparison({
      status: 'error',
      message: commitMismatchMessage,
      retry: false,
      reports: null,
    });
  }

  function changePair(next: Selection) {
    operation.current?.abort();
    operation.current = null;
    setComparison(null);
    setDraft(next);
  }

  function swap() {
    changePair({ baseline: selection.candidate, candidate: selection.baseline, invalidLink: false });
  }

  function choose(side: ReportSide, scanId: string) {
    const otherSide = side === 'baseline' ? 'candidate' : 'baseline';

    if (scanId && scanId === selection[otherSide]) {
      swap();

      return;
    }

    changePair({ ...selection, [side]: scanId, invalidLink: false });
  }

  async function submit() {
    if (incomplete || choiceError || pending || operation.current || !transport.isCurrent()) {
      return;
    }

    const controller = new AbortController();
    const current = () => !controller.signal.aborted && transport.isCurrent();
    operation.current = controller;
    setDraft(selection);
    setComparison({ status: 'loading', reports: ready });
    try {
      const reports = await loadGitHubComparison(
        transport,
        { scanId: selection.baseline, commitUrl: baseline?.commitUrl },
        { scanId: selection.candidate, commitUrl: candidate?.commitUrl },
        controller.signal,
      );

      if (current()) {
        confirmSelection(selection);
        setVerifiedSummaries([reportSummary(reports.baseline), reportSummary(reports.candidate)]);
        setComparison({ status: 'ready', reports });
      }
    } catch (error) {
      if (current()) {
        const retry = temporaryReadFailure(error);
        setComparison({
          status: 'error',
          reports: retry ? ready : null,
          retry,
          message: requestMessage(
            error,
            ready && retry ? 'Не удалось обновить сравнение.' : 'Не удалось загрузить отчёты.',
          ),
        });
      }
    } finally {
      if (operation.current === controller) {
        operation.current = null;
      }

      controller.abort();
    }
  }

  const normalizedFilter = filter.trim().toLowerCase();
  const knownOptions = [
    ...reportOptions,
    ...verifiedSummaries
      .filter(({ scanId }) => !reportOptions.some(({ value }) => value === scanId))
      .map(historyOption),
  ];
  const linkedOptions = [...new Set([selection.baseline, selection.candidate])]
    .filter((scanId) => scanId && !knownOptions.some(({ value }) => value === scanId))
    .sort()
    .map((scanId) => ({ value: scanId, label: `Отчёт по ссылке · ${scanId}` }));
  const allOptions = [...knownOptions, ...linkedOptions];
  const visibleOptions = allOptions.filter((option) => option.label.toLowerCase().includes(normalizedFilter));
  const error = comparison?.status === 'error' ? comparison.message : null;
  useErrorToast(
    error ?? (selection.invalidLink ? 'Неверная ссылка на отчёт.' : null),
    comparison?.status === 'error' && comparison.retry ? () => submitButton.current?.click() : undefined,
  );

  return (
    <>
      <form
        className="github-scans__panel github-compare__form"
        aria-labelledby="github-compare-selection"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <h2 id="github-compare-selection" tabIndex={-1}>
          Сохранённые отчёты
        </h2>
        {knownOptions.length > 2 || filter ? (
          <label className="github-compare__search">
            Поиск по загруженным отчётам
            <input
              type="search"
              placeholder="SHA, репозиторий или дата"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                }
              }}
            />
          </label>
        ) : null}
        {normalizedFilter && visibleOptions.length === 0 ? (
          <p>Нет совпадений в загруженных отчётах.</p>
        ) : null}
        {children}
        <div className="github-compare__columns github-compare__pair">
          {reportSides.map(({ side, label }) => {
            const value = selection[side];
            const otherValue = selection[side === 'baseline' ? 'candidate' : 'baseline'];
            const singleValue = singleReadyReport ? reportOptions[0]?.value : undefined;
            const singleTakenByOther = Boolean(otherValue && singleValue === otherValue);
            const singleBlockedOnCandidate =
              side === 'candidate' && Boolean(singleValue) && !selection.baseline && !selection.candidate;
            const availableOptions =
              singleValue && (singleTakenByOther || singleBlockedOnCandidate)
                ? visibleOptions.filter((option) => option.value !== singleValue)
                : visibleOptions;
            const options = [{ value: '', label: 'Выберите отчёт' }, ...availableOptions].map((option) => ({
              ...option,
              label:
                otherValue && option.value === otherValue && otherValue !== value
                  ? `${option.label} · поменять местами`
                  : option.label,
            }));

            if (value && !options.some((option) => option.value === value)) {
              const selected = allOptions.find((option) => option.value === value);

              if (selected) {
                options.push(selected);
              }
            }

            const id = `github-compare-${side}`;
            const report = side === 'baseline' ? baseline : candidate;
            const identity = report && gitHubCommitIdentity(report.commitUrl);
            const shortSha = identity?.sha.slice(0, 12);
            const ambiguous =
              shortSha &&
              knownOptions.some((option) => option.value !== value && option.sha.startsWith(shortSha));
            const sharedSha =
              identity &&
              ambiguous &&
              knownOptions.some(
                (option) => option.sha === identity.sha && option.repository !== identity.repository,
              );
            const selectedLabel =
              identity && sharedSha
                ? `${identity.repository} · ${shortSha}`
                : identity && !ambiguous
                  ? `${shortSha} · ${identity.repository}`
                  : options.find((option) => option.value === value)?.label;
            const showHint = missingSide === side;

            return (
              <div className="github-compare__choice" key={side}>
                <label htmlFor={id}>{label}</label>
                <ScanSelect
                  id={id}
                  value={value}
                  selectedLabel={selectedLabel}
                  className={sharedSha ? 'github-compare__shared-sha' : undefined}
                  title={identity && sharedSha ? `${identity.repository} · ${identity.sha}` : identity?.sha}
                  aria-required="true"
                  aria-invalid={choiceError ? true : undefined}
                  aria-describedby={
                    choiceMessage && (!missingSide || showHint) ? 'github-compare-choice-error' : undefined
                  }
                  disabled={options.length === 1}
                  options={options}
                  onValueChange={(next) => choose(side, next)}
                />
                {showHint ? (
                  <p id="github-compare-choice-error" role="status">
                    {missingChoice}
                  </p>
                ) : null}
              </div>
            );
          })}
          <Button
            type="button"
            className="github-compare__swap"
            variant="secondary"
            aria-label="Поменять местами"
            title="Поменять местами"
            disabled={incomplete || selection.baseline === selection.candidate}
            onClick={swap}
          >
            <ArrowRightLeft size={18} aria-hidden="true" />
          </Button>
        </div>
        {choiceMessage && !missingSide ? (
          <p id="github-compare-choice-error" role="status">
            {choiceMessage}
          </p>
        ) : null}
        <div className="github-compare__actions">
          <Button
            ref={submitButton}
            type="submit"
            disabled={incomplete || Boolean(choiceError)}
            aria-disabled={pending || undefined}
            aria-describedby={choiceMessage ? 'github-compare-choice-error' : undefined}
          >
            {pending ? 'Загружаем отчёты…' : 'Сравнить'}
          </Button>
        </div>
        <span className="sr-only" role="status">
          {pending ? 'Загружаем отчёты…' : ready && !error ? 'Сравнение готово.' : ''}
        </span>
      </form>
      {ready ? <GitHubComparisonResults {...ready} headingRef={resultHeading} /> : null}
    </>
  );
}

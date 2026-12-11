import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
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
import { Badge } from '@/shared/ui/feedback/Badge';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { ScanShell } from '@/widgets/scan-shell';
import { GitHubComparisonResults } from './github-compare/GitHubComparisonResults/GitHubComparisonResults';
import {
  GitHubComparisonError,
  gitHubCommitIdentity,
  gitHubComparisonDate,
  gitHubTargetMismatch,
  isGitHubReportState,
  loadGitHubComparison,
  type GitHubReportPair,
} from './github-compare/githubComparison';
import './scan-workbench-v2.css';
import './github-scans.css';
import './github-compare.css';

type ReportOption = { value: string; label: string };
type ReportSummary = Pick<GitHubScan, 'scanId' | 'commitUrl' | 'state' | 'createdAt'>;
type Selection = { baseline: string; candidate: string; invalidLink: boolean };
type RequestState =
  | { status: 'loading' }
  | { status: 'ready'; reports: GitHubReportPair }
  | { status: 'error'; message: string };

function requestMessage(error: unknown, fallback: string) {
  if (error instanceof GitHubComparisonError) return error.message;
  if (!(error instanceof GitHubScanHttpError)) return fallback;
  if (error.status === 401) return 'Сессия истекла. Войдите снова.';
  if (error.status === 429) return 'Слишком много запросов. Повторите позже.';
  return fallback;
}

function readReportId(params: URLSearchParams, side: 'baseline' | 'candidate') {
  const ids = params.getAll(side);
  if (ids.length === 0) return '';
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
  const date = gitHubComparisonDate.format(new Date(scan.createdAt));
  return {
    value: scan.scanId,
    label: `${sha.slice(0, 12)} · ${repository} · ${stateLabels[scan.state]} · ${date}`,
  };
}

export function GitHubComparePage({ embedded = false }: { embedded?: boolean }) {
  const live = useLiveScanSession();
  const identity = useScanSession();
  if (!live || live.scope[1] !== identity.generation || live.scope[2] !== identity.subject) return null;
  return <GitHubCompareSession key={JSON.stringify(live.scope)} scope={live.scope} embedded={embedded} />;
}

function GitHubCompareSession({ scope, embedded }: { scope: LiveContext['scope']; embedded: boolean }) {
  const { key: locationKey, search } = useLocation();
  const client = useQueryClient();
  const [, generation, subject] = scope;
  const transport = useMemo(
    () => createGitHubScanTransport({ generation, subject }, () => void requestBrowserSessionCheck(client)),
    [client, generation, subject],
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
  const pages =
    denied || (history.isError && !history.isFetchNextPageError) ? undefined : history.data?.pages;
  const summaries = useMemo(() => {
    const index = new Map<string, ReportSummary>();
    for (const page of pages ?? []) {
      for (const scan of page.scans) {
        const previous = index.get(scan.scanId);
        if (previous && previous.commitUrl !== scan.commitUrl) return null;
        index.set(scan.scanId, scan);
      }
    }
    return index;
  }, [pages]);
  const reportOptions = useMemo(() => {
    const options = [...(summaries?.values() ?? [])]
      .filter((scan) => isGitHubReportState(scan.state))
      .map(historyOption);
    const counts = new Map<string, number>();
    for (const { label } of options) counts.set(label, (counts.get(label) ?? 0) + 1);
    return options.map((option) =>
      counts.get(option.label) === 1
        ? option
        : { ...option, label: `${option.label} · ${option.value.slice(-8)}` },
    );
  }, [summaries]);
  const showMore = pages !== undefined && summaries !== null && history.hasNextPage;
  const historyError = history.error
    ? requestMessage(history.error, 'Не удалось загрузить историю.')
    : summaries === null
      ? 'В истории разные коммиты для одной проверки.'
      : null;
  useErrorToast(historyError);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const moreRef = useCallback(
    (button: HTMLButtonElement | null) => {
      const form = button?.form;
      return trackRemoval(button, () => {
        if (!form?.isConnected) return null;
        return (
          form.querySelector<HTMLButtonElement>('button[role="combobox"]:enabled') ??
          form.querySelector<HTMLHeadingElement>('#github-compare-selection')
        );
      });
    },
    [trackRemoval],
  );
  useLayoutEffect(() => {
    restoreFocus(history.isSuccess && !showMore);
  });

  const historyControls = (
    <>
      {history.isPending ? <p role="status">Загружаем историю…</p> : null}
      {history.isSuccess && summaries && reportOptions.length === 0 && !showMore ? (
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
        {denied || !summaries ? (
          <section className="github-scans__panel" aria-labelledby="github-compare-selection">
            <h2 id="github-compare-selection">Сохранённые отчёты</h2>
            {historyControls}
          </section>
        ) : (
          <GitHubCompareSelection
            key={locationKey}
            search={search}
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
  search: string;
  transport: GitHubScanTransport;
  reportOptions: ReportOption[];
  summaries: ReadonlyMap<string, ReportSummary>;
  children: ReactNode;
};

function GitHubCompareSelection({ search, transport, reportOptions, summaries, children }: SelectionProps) {
  const [selection, setSelection] = useState(() => readSelection(search));
  const [comparison, setComparison] = useState<RequestState | null>(null);
  const operation = useRef<AbortController | null>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => operation.current?.abort(), []);

  const baseline = summaries.get(selection.baseline);
  const candidate = summaries.get(selection.candidate);
  const mismatch =
    baseline && candidate ? gitHubTargetMismatch(baseline.commitUrl, candidate.commitUrl) : null;
  const choiceError =
    selection.baseline && selection.baseline === selection.candidate
      ? 'Выберите два разных отчёта.'
      : mismatch;
  const incomplete = !selection.baseline || !selection.candidate;
  const pending = comparison?.status === 'loading';
  const ready = comparison?.status === 'ready' ? comparison.reports : null;
  useLayoutEffect(() => {
    const button = submitButton.current;
    if (!ready || !button) return;
    const doc = button.ownerDocument;
    if (doc.activeElement === button && doc.hasFocus()) resultHeading.current?.focus();
  }, [ready]);

  const targetChanged =
    ready &&
    ((baseline && baseline.commitUrl !== ready.baseline.commitUrl) ||
      (candidate && candidate.commitUrl !== ready.candidate.commitUrl));
  if (targetChanged) {
    // A report opened from a link may only become visible in history after loading another page.
    setComparison({ status: 'error', message: 'Коммит не совпадает с записью в истории.' });
  }

  function choose(side: 'baseline' | 'candidate', scanId: string) {
    operation.current?.abort();
    operation.current = null;
    setComparison(null);
    setSelection((previous) => ({ ...previous, [side]: scanId, invalidLink: false }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (incomplete || choiceError || pending || operation.current || !transport.isCurrent()) return;

    const controller = new AbortController();
    const current = () => !controller.signal.aborted && transport.isCurrent();
    operation.current = controller;
    setComparison({ status: 'loading' });
    try {
      const reports = await loadGitHubComparison(
        transport,
        { scanId: selection.baseline, commitUrl: baseline?.commitUrl },
        { scanId: selection.candidate, commitUrl: candidate?.commitUrl },
        controller.signal,
      );
      if (current()) setComparison({ status: 'ready', reports });
    } catch (error) {
      if (current()) {
        setComparison({
          status: 'error',
          message: requestMessage(error, 'Не удалось загрузить отчёты.'),
        });
      }
    } finally {
      if (operation.current === controller) operation.current = null;
      controller.abort();
    }
  }

  const choices = [
    { side: 'baseline', label: 'Исходный отчёт', summary: baseline },
    { side: 'candidate', label: 'Второй отчёт', summary: candidate },
  ] as const;
  const error = comparison?.status === 'error' ? comparison.message : null;
  useErrorToast(error ?? (selection.invalidLink ? 'Неверная ссылка на отчёт.' : null));

  return (
    <>
      <form
        className="github-scans__panel github-compare__form"
        aria-labelledby="github-compare-selection"
        onSubmit={(event) => void submit(event)}
      >
        <h2 id="github-compare-selection" tabIndex={-1}>
          Сохранённые отчёты
        </h2>
        {children}
        <div className="github-compare__columns">
          {choices.map(({ side, label, summary }) => {
            const value = selection[side];
            const scan =
              ready?.[side] ?? (summary && isGitHubReportState(summary.state) ? summary : undefined);
            const options = [{ value: '', label: 'Выберите отчёт' }, ...reportOptions];
            if (value && !options.some((option) => option.value === value)) {
              options.push(scan ? historyOption(scan) : { value, label: 'Отчёт по ссылке' });
            }
            const id = `github-compare-${side}`;
            return (
              <div className="github-compare__choice" key={side}>
                <label htmlFor={id}>{label}</label>
                <ScanSelect
                  id={id}
                  value={value}
                  options={options}
                  aria-required="true"
                  aria-invalid={Boolean(choiceError)}
                  aria-describedby={choiceError ? 'github-compare-choice-error' : undefined}
                  disabled={options.length === 1}
                  onValueChange={(scanId) => choose(side, scanId)}
                />
                {scan ? (
                  <span className="github-compare__compact-value" aria-hidden="true">
                    <code>{gitHubCommitIdentity(scan.commitUrl).sha.slice(0, 12)}</code>
                    <Badge tone={scan.state === 'partial' ? 'warning' : 'neutral'}>
                      {scan.state === 'partial' ? 'Частично' : stateLabels[scan.state]}
                    </Badge>
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
        {choiceError ? <p id="github-compare-choice-error">{choiceError}</p> : null}
        <Button
          ref={submitButton}
          type="submit"
          disabled={incomplete || Boolean(choiceError)}
          aria-disabled={pending || undefined}
        >
          {pending ? 'Загружаем отчёты…' : 'Сравнить'}
        </Button>
        <span className="sr-only" role="status">
          {pending ? 'Загружаем отчёты…' : ready ? 'Сравнение готово.' : ''}
        </span>
      </form>
      {ready ? <GitHubComparisonResults {...ready} headingRef={resultHeading} /> : null}
    </>
  );
}

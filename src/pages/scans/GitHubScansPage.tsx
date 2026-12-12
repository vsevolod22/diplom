import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import { hashKey, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Ban,
  CircleAlert,
  CircleCheck,
  CircleDot,
  CircleX,
  Clock3,
  GitCommitHorizontal,
  Sparkles,
} from 'lucide-react';
import { Link, useLocation, useNavigate, useNavigationType, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { prepareGitHubReport, ReportPdfButton } from '@/features/report-pdf';
import { useLiveScanSession, type LiveContext } from '@/features/scans/liveScanContext';
import { scanElapsedAt } from '@/features/scans/scanProgressPresentation';
import { stateLabels } from '@/features/scans/scanStateLabels';
import '@/features/scans/ui/ScanProgressPanel/scan-progress-timeline.css';
import { requestBrowserSessionCheck } from '@/shared/api/auth/readBrowserSession';
import { subscribeScanSession } from '@/shared/api/auth/scanSession';
import { announceLaunch } from '@/features/scan-notifications/events';
import {
  readLastPendingGitHubCommit,
  releasePendingGitHubCreate,
  reservePendingGitHubCreate,
} from '@/shared/api/scans/githubPendingCreateIntent';
import {
  canRetryGitHubRead,
  canonicalGitHubCommitUrl,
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
import { Alert } from '@/shared/ui/feedback/Alert';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { ScanShell } from '@/widgets/scan-shell';
import { GitHubSourceReportView, type FindingReveal } from './GitHubSourceReportView/GitHubSourceReportView';
import { GitHubLunaAnalysis } from './GitHubLunaAnalysis/GitHubLunaAnalysis';
import { GitHubReportChat } from './GitHubReportChat/GitHubReportChat';
import { ScanSourceNavigation } from './ScanSourceNavigation/ScanSourceNavigation';
import { gitHubCommitIdentity, isGitHubReportState } from './github-compare/githubComparison';
import './scan-workbench-v2.css';
// Reuse the report header, summary and typography primitives of the image report.
import './scan-detail-a1.css';
import './github-scans.css';

const GITHUB_SCANS = '/scans/github';
const GITHUB_COMPARE = `${GITHUB_SCANS}/compare`;
const PUBLIC_REPOSITORY_EXAMPLES = [
  {
    label: 'GitHub Hello World',
    commitUrl: 'https://github.com/octocat/hello-world/commit/7fd1a60b01f91b314f59955a4e4d4e80d8edf11d',
  },
  {
    label: 'Bootstrap 5.3.8',
    commitUrl: 'https://github.com/twbs/bootstrap/commit/25aa8cc0b32f0d1a54be575347e6d84b70b1acd7',
  },
  {
    label: 'Vite 7.3.1',
    commitUrl: 'https://github.com/vitejs/vite/commit/95e8923f35d0252c9f6eb2d5e358c084542706f1',
  },
] as const;
const STATUS_INTERVAL_MS = 3000;
const MAX_STATUS_READS = 80;
const dateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'short' });
const stageDateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'medium' });
const queryOptions = {
  gcTime: 0,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  networkMode: 'always',
} as const;

type SessionProps = { scope: LiveContext['scope']; transport: GitHubScanTransport };

const failureMessages: Record<NonNullable<GitHubScan['failureCode']>, string> = {
  GITHUB_NOT_FOUND: 'Коммит недоступен. Проверьте SHA и убедитесь, что репозиторий публичный.',
  GITHUB_UNAVAILABLE: 'GitHub не ответил на запрос архива.',
  GITHUB_RATE_LIMITED: 'GitHub ограничил загрузку архивов. Повторите позже.',
  GITHUB_ARCHIVE_UNSUPPORTED: 'Архив слишком большой или не поддерживается.',
  SOURCE_SCAN_FAILED: 'Не удалось проанализировать коммит.',
};

const scanSteps = [
  { stage: 'queued', label: 'Очередь', hint: 'Проверка начнётся, когда её возьмёт обработчик.' },
  { stage: 'download', label: 'Загрузка архива', hint: 'Загружаем файлы выбранного коммита с GitHub.' },
  { stage: 'inspection', label: 'Проверка файлов', hint: 'Проверяем архив и выбираем файлы для анализа.' },
  { stage: 'analysis', label: 'Анализ зависимостей', hint: 'Проверяем зависимости, содержимое файлов и конфигурацию.' },
  { stage: 'saving', label: 'Сохранение отчёта', hint: 'Ждём подтверждения сохранения отчёта.' },
] as const satisfies readonly {
  stage: 'queued' | NonNullable<GitHubScan['stage']>;
  label: string;
  hint: string;
}[];

function requestMessage(error: unknown, fallback: string): string {
  if (!(error instanceof GitHubScanHttpError)) return fallback;
  switch (error.status) {
    case 401:
      return 'Сессия истекла. Войдите снова.';
    case 403:
      return 'У аккаунта нет доступа.';
    case 404:
      return 'Проверка недоступна.';
    case 429:
      return 'Слишком много запросов. Повторите позже.';
    default:
      return fallback;
  }
}

function isPendingScan(scan: GitHubScan | undefined): boolean {
  return scan?.state === 'queued' || scan?.state === 'running';
}

function ScanTime({ value, withSeconds = false }: { value: string; withSeconds?: boolean }) {
  const format = withSeconds ? stageDateFormat : dateFormat;
  return <time dateTime={value}>{format.format(new Date(value))}</time>;
}

const stateIcons = {
  queued: Clock3,
  running: CircleDot,
  completed: CircleCheck,
  partial: CircleAlert,
  failed: CircleX,
  cancelled: Ban,
} satisfies Record<GitHubScan['state'], typeof CircleCheck>;

function GitHubStateBadge({ scan }: { scan: GitHubScan }) {
  const Icon = stateIcons[scan.state];
  return (
    <p className="github-scan-status__badge" data-state={scan.state}>
      <Icon size={16} aria-hidden="true" className="github-scan-status__badge-icon" />
      {stateLabels[scan.state]}
    </p>
  );
}

function GitHubScanSteps({ currentIndex, paused }: { currentIndex: number; paused: boolean }) {
  const currentLabel = paused ? 'Последний подтверждённый этап' : 'Текущий этап';
  return (
    <ol className="scan-progress-timeline" aria-label="Этапы проверки" role="list">
      {scanSteps.map((step, index) => {
        const current = index === currentIndex;
        const passed = index < currentIndex;
        return (
          <li
            key={step.stage}
            className="scan-progress-timeline__step"
            data-step-state={passed ? 'done' : undefined}
            aria-current={current ? 'step' : undefined}
          >
            <div className="scan-progress-timeline__copy">
              <span className="scan-progress-timeline__label">{step.label}</span>
              <span className="scan-progress-timeline__status">
                {current ? currentLabel : passed ? 'Пройдено' : 'Далее'}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function GitHubScanDetailHeader({
  title,
  headingRef,
  commit,
}: {
  title: string;
  headingRef: Ref<HTMLHeadingElement>;
  commit: ReturnType<typeof gitHubCommitIdentity> | null;
}) {
  return (
    <header className="github-scans__detail-header">
      <div className="report-v2__topbar">
        <nav className="report-v2__breadcrumb" aria-label="Путь к проверке">
          <Link to={GITHUB_SCANS}>
            <ArrowLeft size={17} aria-hidden="true" /> К проверкам GitHub
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Проверка</span>
        </nav>
      </div>
      <div className="scan-a1__lead">
        <div className="scan-a1__lead-copy">
          <h1 className="github-scans__title" ref={headingRef} tabIndex={-1}>
            <span className="github-scans__title-icon" aria-hidden="true">
              <GitCommitHorizontal size={21} strokeWidth={1.7} />
            </span>
            <span className="github-scans__title-text">{title}</span>
          </h1>
          {commit ? (
            <p className="scan-a1__reference github-scans__reference">
              <a
                className="github-scans__repo"
                href={`https://github.com/${commit.repository}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {commit.repository}
              </a>
              <span className="github-scans__reference-sep" aria-hidden="true">
                ·
              </span>
              <a
                className="github-scans__sha"
                href={`https://github.com/${commit.repository}/commit/${commit.sha}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={commit.sha}
                title={commit.sha}
              >
                <code>{commit.sha.slice(0, 7)}</code>
              </a>
            </p>
          ) : null}
        </div>
      </div>
    </header>
  );
}

export function GitHubScansPage() {
  const live = useLiveScanSession();
  return live ? <GitHubScanSession key={JSON.stringify(live.scope)} scope={live.scope} /> : null;
}

function GitHubScanSession({ scope }: { scope: LiveContext['scope'] }) {
  const { scanId } = useParams();
  const { state } = useLocation();
  const navigationType = useNavigationType();
  const client = useQueryClient();
  const [, generation, subject] = scope;
  const transport = useMemo(
    () => createGitHubScanTransport({ generation, subject }, () => void requestBrowserSessionCheck(client)),
    [client, generation, subject],
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const openedAfterLaunch = navigationType === 'PUSH' && state?.launchFocusGeneration === generation;

  useEffect(() => {
    if (!scanId || !openedAfterLaunch) return;
    // Let SiteLayout set its route focus before refining it to the check title.
    const frame = requestAnimationFrame(() => {
      const target = heading.current;
      if (!target || !transport.isCurrent()) return;
      const { activeElement, body } = target.ownerDocument;
      if (activeElement === body || activeElement === target.closest('#site-content')) target.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [scanId, openedAfterLaunch, transport]);

  return (
    <ScanShell demo={false} compact>
      <div
        className={`workbench-v2 github-scans${scanId ? ' github-scans--detail report-v2' : ' github-scans--create'}`}
      >
        {scanId ? (
          isGitHubScanId(scanId) ? (
            <GitHubScanDetail
              key={scanId}
              scanId={scanId}
              scope={scope}
              transport={transport}
              headingRef={heading}
            />
          ) : (
            <GitHubScanDetailHeader title="Проверка недоступна" headingRef={heading} commit={null} />
          )
        ) : (
          <>
            <GitHubScanHeading title="Новая проверка" />
            <ScanSourceNavigation source="github" />
            <GitHubScanForm scope={scope} transport={transport} />
            <GitHubScanHistory scope={scope} transport={transport} />
          </>
        )}
      </div>
    </ScanShell>
  );
}

function GitHubScanHeading({ title, headingRef }: { title: string; headingRef?: Ref<HTMLHeadingElement> }) {
  return (
    <header className="workbench-v2__heading">
      <h1 className="github-scans__title" ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
        {title}
      </h1>
    </header>
  );
}

function GitHubCommitPreview({
  commitUrl,
  transport,
}: {
  commitUrl: string;
  transport: GitHubScanTransport;
}) {
  const { repository, sha } = gitHubCommitIdentity(commitUrl);
  const [copyState, setCopyState] = useState<'idle' | 'copying' | 'copied'>('idle');
  const operation = useRef<symbol | null>(null);
  useLayoutEffect(
    () => () => {
      operation.current = null;
    },
    [],
  );

  async function copySha() {
    if (operation.current || !transport.isCurrent()) return;
    const attempt = Symbol();
    operation.current = attempt;
    setCopyState('copying');
    let copied = false;
    try {
      await navigator.clipboard.writeText(sha);
      copied = true;
    } catch {
      // The full SHA remains available in the commit URL field.
    }
    if (operation.current !== attempt) return;
    operation.current = null;
    if (!transport.isCurrent()) return;
    setCopyState(copied ? 'copied' : 'idle');
    if (!copied) toast.error('Не удалось скопировать SHA.', { id: 'github-copy-sha' });
  }

  return (
    <div className="github-scans__target">
      <div className="github-scans__target-actions">
        <p>
          <strong>{repository}</strong>
          {' · '}
          <code>{sha.slice(0, 7)}</code>
        </p>
        <GuardedButton aria-disabled={copyState === 'copying' || undefined} onClick={() => void copySha()}>
          Скопировать полный SHA
        </GuardedButton>
      </div>
      <InlineStatus className="github-scans__copy-status">
        {copyState === 'copied' ? 'SHA скопирован.' : null}
      </InlineStatus>
    </div>
  );
}

function GitHubScanForm({ scope, transport }: SessionProps) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { state: locationState } = useLocation();
  const [, generation, subject] = scope;
  const session = { generation, subject };
  const [input, setInput] = useState(() => {
    const suggested = locationState?.commitUrl;
    return (
      (typeof suggested === 'string' ? canonicalGitHubCommitUrl(suggested) : null) ??
      readLastPendingGitHubCommit(session) ??
      ''
    );
  });
  const [authorized, setAuthorized] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useErrorToast(error);
  const operation = useRef<AbortController | null>(null);
  useEffect(() => () => operation.current?.abort(), []);

  const normalized = canonicalGitHubCommitUrl(input);
  const invalid = input.length > 0 && normalized === null;

  function changeCommitUrl(value: string) {
    setInput(value);
    setAuthorized(false);
    setError(null);
  }

  async function launch(form: HTMLFormElement | null) {
    if (!form || !normalized || !authorized || operation.current || !transport.isCurrent()) return;

    const controller = new AbortController();
    const current = () => !controller.signal.aborted && form.isConnected && transport.isCurrent();
    setError(null);
    let reservation: ReturnType<typeof reservePendingGitHubCreate> = null;
    try {
      reservation = reservePendingGitHubCreate(session, normalized);
      if (!reservation) {
        setError(
          'Слишком много запусков без подтверждения. Проверьте историю или повторите предыдущий запуск.',
        );
        return;
      }
      operation.current = controller;
      setSubmitting(true);
      const { intent } = reservation;
      const { scanId } = await transport.create({ ...intent, authorized: true }, controller.signal);
      if (!current()) return;
      releasePendingGitHubCreate(session, intent);
      announceLaunch('github', scanId);
      const { activeElement, body } = form.ownerDocument;
      const handOffFocus = activeElement === body || form.contains(activeElement);
      navigate(`${GITHUB_SCANS}/${scanId}`, {
        state: handOffFocus ? { launchFocusGeneration: generation } : null,
      });
    } catch (reason) {
      operation.current = null;
      if (!current()) return;
      setSubmitting(false);
      if (reason instanceof GitHubScanHttpError && (reason.status === 400 || reason.status === 409)) {
        // A replay's rejection does not establish whether the original request committed.
        if (reservation && !reservation.retained) releasePendingGitHubCreate(session, reservation.intent);
        setAuthorized(false);
        setError(
          reason.status === 400
            ? 'Проверьте ссылку и подтвердите разрешение.'
            : 'Запуск отклонён. Проверьте историю.',
        );
      } else {
        setError(requestMessage(reason, 'Запуск не подтверждён.'));
        if (canRetryGitHubRead(reason)) {
          setAuthorized(false);
          void client.invalidateQueries({ queryKey: [...scope, 'github', 'list'], exact: true });
        }
      }
    }
  }

  return (
    <form
      className="github-scans__panel"
      aria-label="Проверка коммита GitHub"
      onSubmit={(event) => event.preventDefault()}
    >
      <fieldset>
        <label htmlFor="github-commit-url">Ссылка на коммит GitHub</label>
        <input
          id="github-commit-url"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          required
          readOnly={submitting}
          value={input}
          aria-invalid={invalid}
          placeholder="https://github.com/owner/repo/commit/<SHA>"
          aria-describedby="github-url-help"
          onChange={(event) => changeCommitUrl(event.target.value)}
        />
        <p id="github-url-help">
          {invalid ? 'Нужна ссылка без параметров, с полным SHA.' : 'Полный SHA — 40 символов.'}
        </p>
        {normalized ? (
          <GitHubCommitPreview key={normalized} commitUrl={normalized} transport={transport} />
        ) : null}
        <details>
          <summary>Примеры коммитов</summary>
          <div className="github-scans__examples">
            {PUBLIC_REPOSITORY_EXAMPLES.map(({ label, commitUrl }) => (
              <Button
                key={commitUrl}
                type="button"
                variant="secondary"
                disabled={submitting}
                onClick={() => changeCommitUrl(commitUrl)}
              >
                {label}
              </Button>
            ))}
          </div>
        </details>
        <label className="github-scans__consent">
          <input
            type="checkbox"
            required
            disabled={submitting}
            checked={authorized}
            onChange={(event) => setAuthorized(event.target.checked)}
          />
          У меня есть разрешение на проверку этого публичного репозитория.
        </label>
        <GuardedButton
          className="workbench-v2__primary"
          variant="primary"
          disabled={!normalized || !authorized}
          aria-disabled={submitting || undefined}
          onClick={(event) => void launch(event.currentTarget.form)}
        >
          {submitting ? 'Запускаем…' : 'Запустить проверку'}
        </GuardedButton>
      </fieldset>
      <InlineStatus className="sr-only">{submitting ? 'Запускаем проверку…' : ''}</InlineStatus>
    </form>
  );
}

function GitHubScanHistory({ scope, transport }: SessionProps) {
  const queryKey = [...scope, 'github', 'list'];
  const history = useInfiniteQuery({
    ...queryOptions,
    queryKey,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => transport.list(pageParam, signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: (count, error) => count === 0 && transport.isCurrent() && canRetryGitHubRead(error),
    retryDelay: 500,
  });
  const denied =
    history.error instanceof GitHubScanHttpError && [401, 403, 404].includes(history.error.status);
  const scans = denied ? undefined : history.data?.pages.flatMap((page) => page.scans);
  useErrorToast(history.error ? requestMessage(history.error, 'Не удалось загрузить историю.') : null);

  return (
    <section className="github-scans__panel" aria-labelledby="github-history" aria-busy={history.isFetching}>
      <div className="github-scans__actions">
        <h2 id="github-history">История GitHub</h2>
        {scans?.length ? <WorkbenchLink to={GITHUB_COMPARE}>Сравнить коммиты</WorkbenchLink> : null}
      </div>
      {history.isPending ? <p role="status">Загружаем проверки…</p> : null}
      {!history.isError && scans?.length === 0 ? <p>Проверок пока нет.</p> : null}
      {scans?.length ? (
        <ul className="github-scans__rows">
          {scans.map((scan) => {
            const { repository, sha } = gitHubCommitIdentity(scan.commitUrl);
            return (
              <li key={scan.scanId}>
                <Link
                  to={`${GITHUB_SCANS}/${scan.scanId}`}
                  aria-label={`${repository} · ${sha}`}
                  title={scan.commitUrl}
                >
                  {repository} · {sha.slice(0, 12)}
                </Link>
                <div>
                  <strong>{stateLabels[scan.state]}</strong> · <ScanTime value={scan.createdAt} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      {scans && history.hasNextPage ? (
        <Button
          type="button"
          variant="secondary"
          disabled={history.isFetching}
          onClick={() => void history.fetchNextPage({ cancelRefetch: false })}
        >
          {history.isFetchingNextPage ? 'Загружаем…' : 'Показать ещё'}
        </Button>
      ) : null}
    </section>
  );
}

function GitHubScanDetail({
  scope,
  transport,
  scanId,
  headingRef,
}: SessionProps & { scanId: string; headingRef: Ref<HTMLHeadingElement> }) {
  const client = useQueryClient();
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [revealFinding, setRevealFinding] = useState<FindingReveal | null>(null);
  const operation = useRef<AbortController | null>(null);
  useEffect(() => () => operation.current?.abort(), []);
  const statusHeading = useRef<HTMLHeadingElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const actionRef = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, () => statusHeading.current),
    [trackRemoval],
  );
  useLayoutEffect(() => {
    restoreFocus(transport.isCurrent());
  });

  const queryKey = [...scope, 'github', 'detail', scanId];
  const queryHash = hashKey(queryKey);
  const status = useQuery({
    ...queryOptions,
    queryKey,
    retry: (count, error) => count === 0 && transport.isCurrent() && canRetryGitHubRead(error),
    retryDelay: 500,
    queryFn: async ({ signal }) => {
      const next = await transport.get(scanId, signal);
      const previous = client.getQueryData<GitHubScan>(queryKey);
      if (previous && previous.commitUrl !== next.commitUrl) throw new Error('Цель проверки изменилась.');
      return next;
    },
    refetchInterval: (query) =>
      !cancelling &&
      !query.state.error &&
      isPendingScan(query.state.data) &&
      query.state.dataUpdateCount < MAX_STATUS_READS
        ? STATUS_INTERVAL_MS
        : false,
  });
  const scan = status.isSuccess ? status.data : undefined;
  const subscribePdf = useCallback(
    (notify: () => void) => {
      // A refetch, invalidation or removal of this exact detail must abort an in-flight export,
      // even when the replacement payload happens to reuse the same data reference.
      const unsubscribeCache = client.getQueryCache().subscribe(({ query }) => {
        if (query.queryHash === queryHash) notify();
      });
      const unsubscribeSession = subscribeScanSession(notify);
      return () => {
        unsubscribeCache();
        unsubscribeSession();
      };
    },
    [client, queryHash],
  );
  const commit = scan ? gitHubCommitIdentity(scan.commitUrl) : null;
  const pending = isPendingScan(scan);
  const hasFindings = scan?.report && (
    scan.report.vulnerabilities.findings.length > 0 ||
    scan.report.secrets.findings.length > 0 ||
    scan.report.configuration.findings.length > 0
  );
  const title = pending
    ? 'Ход проверки'
    : scan?.report
      ? 'Отчёт по коммиту GitHub'
      : 'Проверка коммита GitHub';
  const currentStage = scan?.state === 'queued' ? 'queued' : scan?.stage;
  const currentStageIndex = scanSteps.findIndex((step) => step.stage === currentStage);
  const currentStep = scanSteps[currentStageIndex];
  const stageLabel = scan?.stage ? currentStep?.label : undefined;
  // createdAt measures queue wait; stageUpdatedAt measures this stage, which can reset on a new attempt.
  const elapsed = pending
    ? scanElapsedAt(currentStage === 'queued' ? scan?.createdAt : scan?.stageUpdatedAt, status.dataUpdatedAt)
    : null;
  const exhausted =
    pending && (client.getQueryState(queryKey)?.dataUpdateCount ?? 0) >= MAX_STATUS_READS;
  const updatesPaused = exhausted || cancelling;
  const denied = status.error instanceof GitHubScanHttpError && [401, 403, 404].includes(status.error.status);
  const statusRequestPending = status.fetchStatus !== 'idle';
  const canRefreshStatus = !denied &&
    (status.isError || exhausted || (status.isPending && status.errorUpdateCount > 0));
  const readError = status.isError
    ? requestMessage(status.error, 'Не удалось загрузить статус.')
    : null;
  const failureMessage = scan?.state === 'failed'
    ? failureMessages[scan.failureCode ?? 'SOURCE_SCAN_FAILED']
    : null;
  const waiting = status.isPending
    ? 'Загружаем статус…'
    : pending && !updatesPaused
      ? currentStep?.hint ?? 'Проверка выполняется. Сервер пока не сообщил текущий этап.'
      : null;
  const updateNotice = cancelling
    ? 'Ждём подтверждения отмены от сервера.'
    : exhausted || (readError && !denied && isPendingScan(status.data))
      ? 'Автообновление остановлено. Проверка может продолжаться. Запросите актуальный статус вручную.'
      : null;
  const announcement = [
    readError ?? (scan ? [stateLabels[scan.state], stageLabel, failureMessage].filter(Boolean).join(' · ') : waiting),
    updateNotice,
  ].filter(Boolean).join(' ');
  useErrorToast(pending ? cancelError : null);

  async function cancel() {
    if (!scan || !pending || operation.current || !transport.isCurrent()) return;
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && transport.isCurrent();
    operation.current = controller;
    setCancelling(true);
    setCancelError(null);
    try {
      await client.cancelQueries({ queryKey, exact: true });
      if (!current()) return;
      const { state } = await transport.cancel(scanId, controller.signal);
      await client.cancelQueries({ queryKey, exact: true });
      if (!current()) return;
      client.setQueryData<GitHubScan>(queryKey, {
        ...scan,
        state,
        stage: undefined,
        stageUpdatedAt: undefined,
      });
    } catch (error) {
      if (!current()) return;
      // Keep the pinned commit for identity checking while re-reading the authoritative state.
      const refreshed = await status.refetch({ cancelRefetch: false });
      if (current() && refreshed.isSuccess && isPendingScan(refreshed.data)) {
        setCancelError(requestMessage(error, 'Отмена не подтверждена.'));
      }
    } finally {
      operation.current = null;
      if (current()) setCancelling(false);
    }
  }

  return (
    <>
      <GitHubScanDetailHeader
        title={title}
        headingRef={headingRef}
        commit={scan && commit ? commit : null}
      />
      <section
        className="github-scans__panel github-scan-status"
        aria-labelledby="github-status"
        data-state={scan?.state}
      >
        <InlineStatus className="sr-only">
          {announcement ? `Статус проверки: ${announcement}` : null}
        </InlineStatus>
        <div className="github-scan-status__bar">
          <div className="github-scan-status__lead">
            <h2 id="github-status" ref={statusHeading} tabIndex={-1}>
              Статус проверки
            </h2>
            {scan ? (
              <>
                <GitHubStateBadge scan={scan} />
                <dl className="github-scan-status__facts">
                  <div>
                    <dt>Создана</dt>
                    <dd>
                      <ScanTime value={scan.createdAt} />
                    </dd>
                  </div>
                  {scan.stageUpdatedAt ? (
                    <div>
                      <dt>Этап обновлён</dt>
                      <dd>
                        <ScanTime value={scan.stageUpdatedAt} withSeconds />
                      </dd>
                    </div>
                  ) : null}
                  {elapsed ? (
                    <div>
                      <dt>{currentStage === 'queued' ? 'Ожидание в очереди' : 'На этапе'}</dt>
                      <dd>
                        <time dateTime={elapsed.dateTime}>{elapsed.label}</time>
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </>
            ) : null}
          </div>
          {!pending && scan ? (
            <div className="github-scan-status__actions">
              {scan.report ? (
                <Link to={`${GITHUB_COMPARE}?candidate=${scan.scanId}`}>
                  Сравнить с другим коммитом
                </Link>
              ) : null}
              {hasFindings ? (
                <a className="github-scan-status__analysis" href="#github-luna-analysis">
                  <Sparkles size={16} aria-hidden="true" />
                  ИИ-разбор
                </a>
              ) : null}
              <Link to={GITHUB_SCANS} state={{ commitUrl: scan.commitUrl }}>
                Проверить заново
              </Link>
            </div>
          ) : null}
          {pending || cancelling ? (
            <div className="github-scan-status__actions github-scan-status__actions--cancel">
              <GuardedButton
                ref={actionRef}
                aria-disabled={cancelling || undefined}
                onClick={() => void cancel()}
              >
                {cancelling ? 'Отменяем…' : 'Отменить проверку'}
              </GuardedButton>
            </div>
          ) : null}
        </div>
        {waiting ? <p className="github-scan-status__waiting">{waiting}</p> : null}
        {readError ? <Alert tone={denied ? 'neutral' : 'danger'}>{readError}</Alert> : null}
        {pending && currentStageIndex >= 0 ? (
          <GitHubScanSteps currentIndex={currentStageIndex} paused={updatesPaused} />
        ) : null}
        {failureMessage ? <Alert tone="danger">{failureMessage}</Alert> : null}
        {scan && isGitHubReportState(scan.state) && !scan.report ? <p>Отчёт недоступен.</p> : null}
        {pending && cancelError ? <Alert tone="danger">{cancelError}</Alert> : null}
        {updateNotice || pending ? (
          <p className="github-scan-status__hint">{updateNotice ?? 'Статус обновляется автоматически.'}</p>
        ) : null}
        {canRefreshStatus ? (
          <div className="github-scan-status__actions">
            <GuardedButton
              ref={actionRef}
              aria-disabled={statusRequestPending || cancelling || undefined}
              onClick={() => void status.refetch({ cancelRefetch: false })}
            >
              {statusRequestPending ? 'Получаем статус…' : 'Обновить статус'}
            </GuardedButton>
          </div>
        ) : null}
      </section>
      {!pending && scan?.report ? (
        <>
          <GitHubReportChat scan={scan} report={scan.report} />
          <GitHubSourceReportView
            report={scan.report}
            revealFinding={revealFinding}
            pdfAction={(
              <ReportPdfButton
                prepare={() => prepareGitHubReport(scan)}
                isCurrent={() => {
                  const current = client.getQueryState<GitHubScan>(queryKey);
                  return transport.isCurrent() && current?.data === scan && current.status === 'success' &&
                    current.fetchStatus === 'idle' && !current.isInvalidated;
                }}
                subscribe={subscribePdf}
                confirm={async (signal) => {
                  const latest = await transport.get(scanId, signal);
                  if (JSON.stringify(latest) !== JSON.stringify(scan)) {
                    // Rebind retry to a fresh validated snapshot instead of the stale proof.
                    void status.refetch({ cancelRefetch: false });
                    throw new Error('The saved scan changed');
                  }
                }}
              />
            )}
          />
          {hasFindings ? (
            <GitHubLunaAnalysis
              scanId={scan.scanId}
              report={scan.report}
              scope={scope}
              transport={transport}
              onShowFinding={(index, check) => setRevealFinding({ index, check })}
            />
          ) : null}
        </>
      ) : null}
    </>
  );
}

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import {
  hashKey,
  skipToken,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import {
  ArrowLeft,
  Ban,
  CircleAlert,
  CircleCheck,
  CircleDot,
  CircleX,
  Clock3,
  GitCommitHorizontal,
} from 'lucide-react';
import { Link, useLocation, useNavigate, useNavigationType, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { prepareGitHubReport, ReportPdfButton } from '@/features/report-pdf';
import type { ScanChatWidgetControl } from '@/features/report-chat';
import { activeHistoryInterval, refreshHistoryOnReturn, validateHistoryPage } from '@/features/scan-history';
import { useLiveScanSession, type LiveContext } from '@/features/scans/liveScanContext';
import { scanElapsedAt } from '@/features/scans/scanProgressPresentation';
import { stateLabels } from '@/features/scans/scanStateLabels';
import '@/features/scans/ui/ScanProgressPanel/scan-progress-timeline.css';
import { requestBrowserSessionCheck } from '@/shared/api/auth/readBrowserSession';
import { subscribeScanSession } from '@/shared/api/auth/scanSession';
import { announceLaunch } from '@/features/scan-notifications/events';
import { formatScanTime } from '@/features/scans/scanDisplay';
import {
  hasPendingGitHubCreate,
  readGitHubCreateLimit,
  readPendingGitHubCommits,
  releasePendingGitHubCreate,
  rememberGitHubCreateLimit,
  reservePendingGitHubCreate,
} from '@/shared/api/scans/githubPendingCreateIntent';
import {
  canRetryGitHubRead,
  createGitHubScanTransport,
  GitHubScanHttpError,
  isGitHubScanId,
  type GitHubCreationLimit,
  type GitHubScan,
  type GitHubScanTransport,
} from '@/shared/api/scans/githubScanTransport';
import { ScanListIdentityError } from '@/shared/api/scans/scanTransport';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { Button } from '@/shared/ui/actions/Button';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { Alert } from '@/shared/ui/feedback/Alert';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { ScanShell } from '@/widgets/scan-shell';
import {
  GitHubSourceReportView,
  type GitHubReportVisit,
  type FindingReveal,
} from './GitHubSourceReportView/GitHubSourceReportView';
import { GitHubLunaAnalysis, GitHubLunaLink } from './GitHubLunaAnalysis/GitHubLunaAnalysis';
import { GitHubReportChat } from './GitHubReportChat/GitHubReportChat';
import { ScanUpdatedStatus } from './detail/ScanUpdatedStatus/ScanUpdatedStatus';
import { ScanCancellationControls } from './detail/ScanCancellationControls/ScanCancellationControls';
import { ScanSourceNavigation } from './ScanSourceNavigation/ScanSourceNavigation';
import { GitHubRepositoryPicker } from './GitHubRepositoryPicker/GitHubRepositoryPicker';
import { useRepositoryPicker } from './useRepositoryPicker';
import { gitHubCommitIdentity, isGitHubReportState } from './github-compare/githubComparison';
import { readGitHubRepeat, rememberGitHubRepeat, rememberGitHubReport } from './githubReportNavigation';
import './scan-workbench-v2.css';
// Reuse the report header, summary and typography primitives of the image report.
import './scan-detail-a1.css';
import './github-scans.css';

const GITHUB_SCANS = '/scans/github';
const GITHUB_COMPARE = `${GITHUB_SCANS}/compare`;
const CREATE_LIMIT_TOAST_ID = 'github-create-limit';
// Client pause when the server refuses a launch without Retry-After.
const CREATE_LIMIT_CLIENT_PAUSE_MS = 30_000;
const creationLimits: Record<GitHubCreationLimit, string> = {
  'account-minute': 'Исчерпан минутный лимит попыток аккаунта.',
  'account-active': 'Достигнут лимит одновременных проверок аккаунта.',
  'github-active': 'В аккаунте уже две проверки GitHub в очереди или в работе.',
  capacity: 'Все места для новых проверок сейчас заняты.',
};

function limitToastText(limit: { retained: boolean; reason?: GitHubCreationLimit }, seconds: number) {
  const head = limit.retained
    ? 'Запуск временно ограничен.'
    : limit.reason
      ? creationLimits[limit.reason]
      : 'Сервис ограничил запуск.';

  return seconds > 0 ? `${head} Повторите через ${seconds} с.` : `${head} Можно повторить запуск.`;
}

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
  {
    stage: 'analysis',
    label: 'Анализ зависимостей',
    hint: 'Проверяем зависимости, содержимое файлов и конфигурацию.',
  },
  { stage: 'saving', label: 'Сохранение отчёта', hint: 'Ждём подтверждения сохранения отчёта.' },
] as const satisfies readonly {
  stage: 'queued' | NonNullable<GitHubScan['stage']>;
  label: string;
  hint: string;
}[];

function requestMessage(error: unknown, fallback: string): string {
  if (!(error instanceof GitHubScanHttpError)) {
    return fallback;
  }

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

function ScanTime({ value }: { value: string }) {
  return <time dateTime={value}>{formatScanTime(value)}</time>;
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

function gitHubScanProgress(scan: GitHubScan | undefined, progressReadAt: number | null) {
  const stage = scan?.state === 'queued' ? 'queued' : scan?.stage;
  const index = scanSteps.findIndex((step) => step.stage === stage);
  const step = scanSteps[index];
  const label = scan?.stage ? step?.label : undefined;
  // createdAt measures queue wait; stageUpdatedAt measures this stage, which can reset on a new attempt.
  const elapsed =
    progressReadAt === null
      ? null
      : scanElapsedAt(stage === 'queued' ? scan?.createdAt : scan?.stageUpdatedAt, progressReadAt);

  return { stage, index, label, hint: step?.hint, elapsed };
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
  const guard = useClickGuard();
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
    if (!scanId || !openedAfterLaunch) {
      return;
    }

    // Let SiteLayout set its route focus before refining it to the check title.
    const frame = requestAnimationFrame(() => {
      const target = heading.current;

      if (!target || !transport.isCurrent()) {
        return;
      }

      const { activeElement, body } = target.ownerDocument;

      if (activeElement === body || activeElement === target.closest('#site-content')) {
        target.focus();
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [scanId, openedAfterLaunch, transport]);

  return (
    <ScanShell demo={false} compact>
      <div
        onClickCapture={scanId ? undefined : guard}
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
            <GitHubScanFormEntry scope={scope} transport={transport} />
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
  previousScanId,
}: {
  commitUrl: string;
  transport: GitHubScanTransport;
  previousScanId?: string;
}) {
  const { repository, sha } = gitHubCommitIdentity(commitUrl);
  const [fullSha, setFullSha] = useState(false);
  const shaField = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (fullSha) {
      shaField.current?.focus();
      shaField.current?.select();
    }
  }, [fullSha]);
  const [copyState, setCopyState] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle');
  const operation = useRef<symbol | null>(null);
  useLayoutEffect(
    () => () => {
      operation.current = null;
    },
    [],
  );

  async function copySha() {
    if (operation.current || !transport.isCurrent()) {
      return;
    }

    const attempt = Symbol();
    operation.current = attempt;
    setCopyState('copying');
    let copied = false;
    try {
      await navigator.clipboard.writeText(sha);
      copied = true;
    } catch {
      /* The SHA can also be selected in the address field. */
    }

    if (operation.current !== attempt) {
      return;
    }

    operation.current = null;

    if (!transport.isCurrent()) {
      return;
    }

    setCopyState(copied ? 'copied' : 'failed');

    if (!copied) {
      toast.error('Не удалось скопировать SHA');
    }
  }

  return (
    <div className="github-scans__target">
      <div
        className="github-scans__target-actions"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setFullSha(false);
          }
        }}
      >
        <p>
          <strong>{repository}</strong>
          {' · '}
          {fullSha ? (
            <input
              ref={shaField}
              readOnly
              aria-label="Полный SHA"
              value={sha}
              className="max-w-full font-mono"
              size={40}
            />
          ) : (
            <button
              type="button"
              className="underline underline-offset-4"
              aria-label="Выделить полный SHA"
              onClick={() => setFullSha(true)}
            >
              <code>{sha.slice(0, 7)}</code>
            </button>
          )}
        </p>
        <GuardedButton aria-disabled={copyState === 'copying' || undefined} onClick={() => void copySha()}>
          Скопировать полный SHA
        </GuardedButton>
        {previousScanId ? <Link to={`${GITHUB_SCANS}/${previousScanId}`}>Предыдущая проверка</Link> : null}
      </div>
      <InlineStatus className="github-scans__copy-status">
        {copyState === 'copied' ? 'SHA скопирован.' : null}
      </InlineStatus>
    </div>
  );
}

type RepeatSource = NonNullable<ReturnType<typeof readGitHubRepeat>>;

function GitHubScanFormEntry({ scope, transport }: SessionProps) {
  const client = useQueryClient();
  const { key: entryKey, search } = useLocation();
  const navigationType = useNavigationType();
  const repeatIds = new URLSearchParams(search).getAll('repeat');
  const scanId = repeatIds.length === 1 && isGitHubScanId(repeatIds[0]) ? repeatIds[0] : null;
  const saved = readGitHubRepeat(client, scope, scanId);
  const lookup = useQuery({
    ...queryOptions,
    queryKey: [...scope, 'github', 'repeat-source', scanId],
    enabled: Boolean(scanId && !saved),
    queryFn: async ({ signal }) => {
      if (!scanId) {
        throw new Error('Неверная ссылка на проверку.');
      }

      const scan = await transport.get(scanId, signal);

      if (isPendingScan(scan)) {
        throw new Error('Проверка ещё не завершена.');
      }

      return { scanId, commitUrl: scan.commitUrl };
    },
    retry: (count, error) => count === 0 && transport.isCurrent() && canRetryGitHubRead(error),
    retryDelay: 500,
  });
  const draftKey = [...scope, 'github', 'form-draft'];
  const visit = client.getQueryData<GitHubFormDraft>([...draftKey, entryKey]);
  // Back restores this visit. A source change can carry the most recent draft into a new visit.
  const draft =
    visit ??
    (repeatIds.length === 0 && navigationType !== 'POP'
      ? client.getQueryData<GitHubFormDraft>(draftKey)
      : undefined);
  const previous = saved ?? (lookup.isSuccess ? lookup.data : undefined);

  if (scanId && !previous && lookup.isPending) {
    return <InlineStatus>Загружаем коммит из проверки…</InlineStatus>;
  }

  return (
    <GitHubScanForm
      key={entryKey}
      scope={scope}
      transport={transport}
      previous={previous ?? (repeatIds.length === 0 ? draft?.previous : undefined)}
      repeatFailed={repeatIds.length > 0 && !previous}
      initialDraft={draft?.picker}
    />
  );
}

type GitHubFormDraft = {
  picker: ReturnType<typeof useRepositoryPicker>['draft'];
  previous?: RepeatSource;
};

function GitHubScanForm({
  scope,
  transport,
  previous,
  repeatFailed,
  initialDraft,
}: SessionProps & {
  previous?: RepeatSource;
  repeatFailed: boolean;
  initialDraft?: GitHubFormDraft['picker'];
}) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { key: entryKey } = useLocation();
  const [, generation, subject] = scope;
  const session = { generation, subject };
  // A limit restored after remounting describes the previous attempt, not a current refusal.
  const [returnedLimit, setReturnedLimit] = useState(() => readGitHubCreateLimit(session));
  const [limit, setLimit] = useState<ReturnType<typeof readGitHubCreateLimit>>(null);
  const previousScanId = previous?.scanId;
  const previousCommit = previous?.commitUrl;
  const pendingCommits = readPendingGitHubCommits(session);
  const picker = useRepositoryPicker(
    () =>
      initialDraft ?? {
        input: previousCommit ?? returnedLimit?.commitUrl ?? pendingCommits[0] ?? '',
        head: null,
      },
    scope,
  );
  const { draft } = picker;
  useLayoutEffect(() => {
    if (transport.isCurrent()) {
      const key = [...scope, 'github', 'form-draft'];
      const value = { picker: draft, previous };
      client.setQueryData<GitHubFormDraft>([...key, entryKey], value);
      client.setQueryData<GitHubFormDraft>(key, value);
    }
  }, [client, scope, transport, entryKey, draft, previous]);
  const [authorized, setAuthorized] = useState(false);
  const [permissionError, setPermissionError] = useState(false);
  const permissionRef = useRef<HTMLInputElement>(null);
  const [submitting, setSubmitting] = useState<'launch' | 'receipt' | null>(null);
  const [error, setError] = useState<string | null>(null);
  useErrorToast(error);
  const operation = useRef<AbortController | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const launchRef = useRef<(target: string) => void>(() => {});
  const limitToast = useRef<string | number | null>(null);
  const limitToastSequence = useRef(0);
  function dismissLimitToast() {
    if (limitToast.current !== null) {
      toast.dismiss(limitToast.current);
    }

    limitToast.current = null;
  }

  useEffect(
    () => () => {
      operation.current?.abort();
      dismissLimitToast();
    },
    [],
  );

  const normalized = picker.commit;
  // A restored deadline only spaces manual retries; it never shows a stale toast by itself.
  const retryAt = limit?.retryAt ?? returnedLimit?.retryAt ?? null;
  const limitForTarget = Boolean(limit && limit.commitUrl === normalized);
  const returnedLimitForTarget = Boolean(returnedLimit && returnedLimit.commitUrl === normalized);
  const unconfirmed = Boolean(normalized && hasPendingGitHubCreate(session, normalized));
  const otherPending = pendingCommits.filter((url) => url !== normalized);
  const refreshing = picker.loading && Boolean(picker.name);

  function resetPermission() {
    dismissLimitToast();
    setAuthorized(false);
    setPermissionError(false);
    setError(null);
  }

  function changeCommitUrl(value: string) {
    resetPermission();
    picker.change(value);
  }

  function refreshHead() {
    resetPermission();
    picker.search(0);
  }

  function showLimitToast(source: NonNullable<ReturnType<typeof readGitHubCreateLimit>>, seconds: number) {
    // Sonner removes closed notifications asynchronously. Only update a still-visible toast.
    const id =
      limitToast.current ??
      (limitToastSequence.current++ === 0
        ? CREATE_LIMIT_TOAST_ID
        : `${CREATE_LIMIT_TOAST_ID}-${limitToastSequence.current}`);
    limitToast.current = id;
    const forget = () => {
      if (limitToast.current === id) {
        limitToast.current = null;
      }
    };
    toast.error(limitToastText(source, seconds), {
      id,
      onDismiss: forget,
      onAutoClose: forget,
      closeButton: true,
      action:
        source.commitUrl === normalized
          ? {
              label: 'Повторить',
              onClick: (event) => {
                event.preventDefault();

                if (limitToast.current === id) {
                  launchRef.current(source.commitUrl);
                }
              },
            }
          : undefined,
    });
  }

  function launch() {
    if (submitting || operation.current || !transport.isCurrent()) {
      return;
    }

    const deadline = limit?.retryAt ?? returnedLimit?.retryAt ?? null;
    const remaining = deadline === null ? 0 : Math.max(0, Math.ceil((deadline - Date.now()) / 1000));

    if (remaining > 0) {
      const source = limit ?? returnedLimit;

      if (source) {
        showLimitToast(source, remaining);
      }

      return;
    }

    if (!normalized || !authorized || refreshing) {
      return;
    }

    void submit(formRef.current, unconfirmed ? 'receipt' : 'launch');
  }

  useLayoutEffect(() => {
    launchRef.current = (target) => {
      if (target === normalized) {
        launch();
      }
    };

    return () => {
      launchRef.current = () => {};
    };
  });

  async function submit(form: HTMLFormElement | null, mode: 'launch' | 'receipt') {
    if (!form || !normalized || !authorized || operation.current || !transport.isCurrent()) {
      return;
    }

    if (retryAt !== null && Date.now() < retryAt) {
      return;
    }

    if (hasPendingGitHubCreate(session, normalized) !== (mode === 'receipt')) {
      return;
    }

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
      setSubmitting(mode);
      rememberGitHubCreateLimit(session, null);
      setLimit(null);
      setReturnedLimit(null);
      dismissLimitToast();
      const { intent } = reservation;
      const { scanId } = await transport.create({ ...intent, authorized: true }, controller.signal);

      if (!current()) {
        return;
      }

      releasePendingGitHubCreate(session, intent);
      client.removeQueries({ queryKey: [...scope, 'github', 'form-draft'], exact: true });
      client.removeQueries({ queryKey: [...scope, 'github', 'form-draft', entryKey], exact: true });

      if (reservation.retained) {
        toast.success('Проверка открыта');
      } else {
        announceLaunch('github', scanId, intent.commitUrl);
      }

      const { activeElement, body } = form.ownerDocument;
      const handOffFocus = activeElement === body || form.contains(activeElement);
      navigate(`${GITHUB_SCANS}/${scanId}`, {
        state: {
          ...(handOffFocus ? { launchFocusGeneration: generation } : {}),
        },
      });
    } catch (reason) {
      operation.current = null;

      if (!current()) {
        return;
      }

      setSubmitting(null);

      if (reason instanceof GitHubScanHttpError && reason.status === 429 && reservation) {
        const { intent, retained } = reservation;

        if (!retained) {
          releasePendingGitHubCreate(session, intent);
        }

        const refusedAt = Date.now();
        const pauseUntil = reason.retryAt ?? refusedAt + CREATE_LIMIT_CLIENT_PAUSE_MS;
        const nextLimit = {
          commitUrl: intent.commitUrl,
          retryAt: pauseUntil,
          retained,
          reason: reason.creationLimit,
        };
        rememberGitHubCreateLimit(session, nextLimit);
        setLimit(nextLimit);
        setReturnedLimit(null);
        picker.change(intent.commitUrl);
        showLimitToast(nextLimit, Math.max(0, Math.ceil((pauseUntil - refusedAt) / 1000)));

        if (reason.creationLimit === 'github-active' || reason.creationLimit === 'account-active') {
          void client.invalidateQueries({ queryKey: [...scope, 'github', 'list'], exact: true });
        }
      } else if (reason instanceof GitHubScanHttpError && [400, 401, 403, 409].includes(reason.status)) {
        // A replay's rejection does not establish whether the original request committed.
        if (reservation && !reservation.retained) {
          releasePendingGitHubCreate(session, reservation.intent);
        }

        setAuthorized(false);
        setError(
          requestMessage(
            reason,
            reason.status === 400
              ? 'Проверьте ссылку и подтвердите разрешение.'
              : 'Запуск отклонён. Проверьте историю.',
          ),
        );
      } else {
        if (!reservation || !canRetryGitHubRead(reason)) {
          setError(requestMessage(reason, 'Запуск не подтверждён.'));
        }

        if (canRetryGitHubRead(reason)) {
          setAuthorized(false);
          void client.invalidateQueries({ queryKey: [...scope, 'github', 'list'], exact: true });
        }
      }
    }
  }

  return (
    <form
      ref={formRef}
      className="github-scans__panel"
      aria-label="Проверка коммита GitHub"
      noValidate
      onSubmit={(event) => event.preventDefault()}
    >
      <fieldset>
        {repeatFailed ? (
          <Alert tone="neutral">
            Ссылка из отчёта недоступна в этой сессии. Откройте отчёт заново или укажите коммит вручную.
          </Alert>
        ) : null}
        <GitHubRepositoryPicker
          picker={picker}
          disabled={Boolean(submitting)}
          onChange={changeCommitUrl}
          onRefresh={refreshHead}
          onCommitEnter={() => {
            if (authorized) {
              return;
            }

            setPermissionError(true);
            permissionRef.current?.focus();
          }}
        />
        {normalized ? (
          <GitHubCommitPreview
            key={normalized}
            commitUrl={normalized}
            transport={transport}
            previousScanId={previousCommit === normalized ? (previousScanId ?? undefined) : undefined}
          />
        ) : null}
        <details>
          <summary>Примеры коммитов</summary>
          <div className="github-scans__examples">
            {PUBLIC_REPOSITORY_EXAMPLES.map(({ label, commitUrl }) => (
              <Button
                key={commitUrl}
                type="button"
                variant="secondary"
                disabled={Boolean(submitting)}
                onClick={() => changeCommitUrl(commitUrl)}
              >
                {label}
              </Button>
            ))}
          </div>
        </details>
        <label className="github-scans__consent">
          <input
            ref={permissionRef}
            type="checkbox"
            required
            aria-invalid={permissionError}
            aria-describedby={permissionError ? 'github-permission-error' : undefined}
            disabled={Boolean(submitting) || !normalized || refreshing}
            checked={authorized}
            onChange={(event) => {
              setPermissionError(false);
              setAuthorized(event.target.checked);
            }}
          />
          У меня есть разрешение на проверку этого публичного репозитория.
        </label>
        {permissionError ? (
          <p id="github-permission-error" role="alert">
            Подтвердите разрешение на проверку.
          </p>
        ) : null}
        {!submitting && unconfirmed ? (
          <p id="github-create-receipt" role="status">
            <strong>Запуск не подтверждён</strong>. Если первый запрос не принят, повтор создаст новую
            проверку.
          </p>
        ) : null}
        <GuardedButton
          className="workbench-v2__primary"
          variant="primary"
          disabled={!normalized || !authorized || refreshing}
          aria-disabled={Boolean(submitting) || undefined}
          aria-describedby={unconfirmed && !submitting ? 'github-create-receipt' : undefined}
          onClick={() => launch()}
        >
          {submitting === 'receipt'
            ? 'Повторяем запуск…'
            : submitting === 'launch'
              ? 'Запускаем…'
              : unconfirmed || limitForTarget || returnedLimitForTarget
                ? 'Повторить запуск'
                : 'Запустить проверку'}
        </GuardedButton>
        {!submitting && otherPending.length > 0 ? (
          <div className="github-scans__pending" role="group" aria-labelledby="github-pending-label">
            <strong id="github-pending-label">Неподтверждённые запуски</strong>
            {otherPending.map((url) => {
              const { repository, sha } = gitHubCommitIdentity(url);

              return (
                <Button
                  key={url}
                  type="button"
                  variant="secondary"
                  title={url}
                  aria-label={`Выбрать ${repository} · ${sha}`}
                  onClick={(event) => {
                    if (event.currentTarget === document.activeElement) {
                      formRef.current?.querySelector<HTMLInputElement>('#github-commit-url')?.focus();
                    }

                    changeCommitUrl(url);
                  }}
                >
                  {repository} · {sha.slice(0, 12)}
                </Button>
              );
            })}
          </div>
        ) : null}
      </fieldset>
      <InlineStatus className="sr-only">
        {submitting === 'receipt' ? 'Повторяем запуск…' : submitting ? 'Запускаем проверку…' : ''}
      </InlineStatus>
    </form>
  );
}

function GitHubScanHistory({ scope, transport }: SessionProps) {
  const client = useQueryClient();
  const { hash, key } = useLocation();
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = useRef<HTMLUListElement>(null);
  const nextFocus = useRef<{ button: HTMLButtonElement; index: number } | null>(null);
  const queryKey = [...scope, 'github', 'list'];
  const history = useInfiniteQuery({
    ...queryOptions,
    queryKey,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const page = await transport.list(pageParam, signal);
      const previous = client.getQueryData<InfiniteData<typeof page, string | null>>(queryKey);

      return validateHistoryPage(page, pageParam, signal, previous);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: activeHistoryInterval,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: refreshHistoryOnReturn,
    retry: (count, error) =>
      count === 0 &&
      transport.isCurrent() &&
      !(error instanceof ScanListIdentityError) &&
      canRetryGitHubRead(error),
    retryDelay: 500,
  });
  const denied =
    history.error instanceof GitHubScanHttpError && [401, 403, 404].includes(history.error.status);
  const scans = denied ? undefined : history.data?.pages.flatMap((page) => page.scans);
  const { error, errorUpdateCount } = history;
  useEffect(() => {
    if (!error) {
      return;
    }

    const id = toast.error(requestMessage(error, 'Не удалось загрузить историю.'), { closeButton: true });

    return () => {
      toast.dismiss(id);
    };
  }, [error, errorUpdateCount]);

  useEffect(() => {
    if (hash !== '#github-history' || history.isPending) {
      return;
    }

    const active = document.activeElement;

    if (active && active !== document.body && active.id !== 'site-content' && active !== heading.current) {
      return;
    }

    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'start' });
  }, [hash, key, history.isPending]);

  useLayoutEffect(() => {
    const pending = nextFocus.current;

    if (!pending || history.isFetching) {
      return;
    }

    nextFocus.current = null;

    if (history.isError || !transport.isCurrent() || !document.hasFocus()) {
      return;
    }

    const active = document.activeElement;

    if (active !== pending.button && (pending.button.isConnected || active !== document.body)) {
      return;
    }

    rows.current?.children[pending.index]?.querySelector('a')?.focus();
  }, [history.isFetching, history.isError, scans?.length, transport]);

  return (
    <section
      className="github-scans__panel"
      aria-labelledby="github-history"
      aria-busy={history.isPending || history.isFetchingNextPage}
    >
      <div className="github-scans__actions">
        <h2 id="github-history" ref={heading} tabIndex={-1}>
          История GitHub
        </h2>
        {scans?.length ? <WorkbenchLink to={GITHUB_COMPARE}>Сравнить коммиты</WorkbenchLink> : null}
        {!denied ? (
          <GuardedButton
            variant="ghost"
            aria-disabled={history.isFetching || undefined}
            onClick={() => void history.refetch({ cancelRefetch: false })}
          >
            Обновить список
          </GuardedButton>
        ) : null}
      </div>
      {history.isPending ? <p role="status">Загружаем проверки…</p> : null}
      {!denied && history.dataUpdatedAt ? (
        <ScanUpdatedStatus history updatedAt={new Date(history.dataUpdatedAt).toISOString()} />
      ) : null}
      {!history.isError && scans?.length === 0 ? <p>Проверок пока нет.</p> : null}
      {scans?.length ? (
        <ul className="github-scans__rows" ref={rows}>
          {scans.map((scan) => {
            const { repository, sha } = gitHubCommitIdentity(scan.commitUrl);

            return (
              <li key={scan.scanId}>
                <Link
                  to={`${GITHUB_SCANS}/${scan.scanId}`}
                  aria-label={`${repository} · ${sha} · ${stateLabels[scan.state]} · ${formatScanTime(scan.createdAt)}`}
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
      {scans && history.hasNextPage && !(history.error instanceof ScanListIdentityError) ? (
        <GuardedButton
          variant="secondary"
          aria-disabled={history.isFetching || undefined}
          onBlur={() => {
            nextFocus.current = null;
          }}
          onClick={({ currentTarget }) => {
            if (document.activeElement === currentTarget) {
              nextFocus.current = { button: currentTarget, index: scans.length };
            }

            void history.fetchNextPage({ cancelRefetch: false });
          }}
        >
          {history.isFetchingNextPage ? 'Загружаем…' : 'Показать ещё'}
        </GuardedButton>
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
  const guardStatusClick = useClickGuard();
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [revealFinding, setRevealFinding] = useState<FindingReveal | null>(null);
  const chatWidget = useRef<ScanChatWidgetControl>(null);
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
  const { hash, key } = useLocation();
  const visitKey = useMemo(() => [...scope, 'github', 'report-visit', scanId, key], [scope, scanId, key]);
  // Start cache expiry on departure, even if the user spends a long time reading the report.
  useQuery({ queryKey: visitKey, queryFn: skipToken, notifyOnChangeProps: [] });
  const rememberVisit = useCallback(
    (visit: GitHubReportVisit) => {
      if (transport.isCurrent()) {
        client.setQueryData(visitKey, visit);
      }
    },
    [client, visitKey, transport],
  );
  const status = useQuery({
    ...queryOptions,
    queryKey,
    retry: (count, error) => count === 0 && transport.isCurrent() && canRetryGitHubRead(error),
    retryDelay: 500,
    queryFn: async ({ signal }) => {
      const next = await transport.get(scanId, signal);
      signal.throwIfAborted();
      const previous = client.getQueryData<GitHubScan>(queryKey);

      if (previous && previous.commitUrl !== next.commitUrl) {
        throw new Error('Цель проверки изменилась.');
      }

      if (previous && !isPendingScan(previous) && previous.state !== next.state) {
        return previous;
      }

      if (
        previous?.stageUpdatedAt &&
        next.stageUpdatedAt &&
        Date.parse(next.stageUpdatedAt) < Date.parse(previous.stageUpdatedAt)
      ) {
        return previous;
      }

      return next;
    },
    refetchOnWindowFocus: (query) =>
      !cancelling &&
      isPendingScan(query.state.data) &&
      (!query.state.error || canRetryGitHubRead(query.state.error))
        ? 'always'
        : false,
    refetchIntervalInBackground: false,
    refetchInterval: (query) =>
      !cancelling &&
      !query.state.error &&
      isPendingScan(query.state.data) &&
      query.state.dataUpdateCount < MAX_STATUS_READS
        ? STATUS_INTERVAL_MS
        : false,
  });
  const denied = status.error instanceof GitHubScanHttpError && [401, 403, 404].includes(status.error.status);
  const staleProgress = status.isError && canRetryGitHubRead(status.error) && isPendingScan(status.data);
  const scan = status.isSuccess || staleProgress ? status.data : undefined;
  const loadedId = scan?.scanId;
  useEffect(() => {
    if (hash !== '#github-status' || !loadedId) {
      return;
    }

    const heading = statusHeading.current;
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({ block: 'center' });
  }, [hash, key, loadedId]);
  const subscribePdf = useCallback(
    (notify: () => void) => {
      // A refetch, invalidation or removal of this exact detail must abort an in-flight export,
      // even when the replacement payload happens to reuse the same data reference.
      const unsubscribeCache = client.getQueryCache().subscribe(({ query }) => {
        if (query.queryHash === queryHash) {
          notify();
        }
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
  const hasFindings =
    scan?.report &&
    (scan.report.vulnerabilities.findings.length > 0 ||
      scan.report.secrets.findings.length > 0 ||
      scan.report.configuration.findings.length > 0);
  const title = pending
    ? 'Ход проверки'
    : scan?.report
      ? 'Отчёт по коммиту GitHub'
      : 'Проверка коммита GitHub';
  const progress = gitHubScanProgress(scan, pending ? status.dataUpdatedAt : null);
  const exhausted = pending && (client.getQueryState(queryKey)?.dataUpdateCount ?? 0) >= MAX_STATUS_READS;
  const updatesPaused = exhausted || cancelling || staleProgress;
  const statusReadAt = !denied && status.dataUpdatedAt ? new Date(status.dataUpdatedAt).toISOString() : null;
  const resultUpdatedAt = scan?.report?.checkedAt ?? null;
  const statusRequestPending = status.fetchStatus !== 'idle';
  const canRefreshStatus =
    !denied && (status.isError || exhausted || (status.isPending && status.errorUpdateCount > 0));
  const readError = status.isError ? requestMessage(status.error, 'Не удалось загрузить статус.') : null;
  const failureMessage =
    scan?.state === 'failed' ? failureMessages[scan.failureCode ?? 'SOURCE_SCAN_FAILED'] : null;
  const archiveFailed =
    scan?.failureCode === 'GITHUB_UNAVAILABLE' ||
    scan?.failureCode === 'GITHUB_RATE_LIMITED' ||
    scan?.failureCode === 'GITHUB_NOT_FOUND';
  const waiting = status.isPending
    ? 'Загружаем статус…'
    : pending && !updatesPaused
      ? (progress.hint ?? 'Проверка выполняется. Сервер пока не сообщил текущий этап.')
      : null;
  const updateNotice = cancelling ? 'Ждём подтверждения отмены от сервера.' : null;
  const reportNotice = scan?.report
    ? scan.state === 'partial'
      ? 'Частичный отчёт готов.'
      : 'Отчёт готов.'
    : null;
  const announcement = [
    scan ? [stateLabels[scan.state], progress.label, failureMessage].filter(Boolean).join(' · ') : waiting,
    reportNotice,
    updateNotice,
  ]
    .filter(Boolean)
    .join(' ');
  const cancellationNotice = pending ? cancelError : null;
  useErrorToast(
    denied || cancelling ? null : (cancellationNotice ?? (statusRequestPending ? null : readError)),
  );

  async function cancel() {
    if (!scan || !pending || staleProgress || operation.current || !transport.isCurrent()) {
      return;
    }

    const controller = new AbortController();
    const current = () => !controller.signal.aborted && transport.isCurrent();
    operation.current = controller;
    setCancelling(true);
    setCancelError(null);
    try {
      await client.cancelQueries({ queryKey, exact: true });
      const latest = client.getQueryState<GitHubScan>(queryKey);

      if (!current() || latest?.status !== 'success' || !isPendingScan(latest.data)) {
        return;
      }

      const { state } = await transport.cancel(scanId, controller.signal);
      await client.cancelQueries({ queryKey, exact: true });

      if (!current()) {
        return;
      }

      client.setQueryData<GitHubScan>(queryKey, {
        ...scan,
        state,
        stage: undefined,
        stageUpdatedAt: undefined,
      });
    } catch (error) {
      if (!current()) {
        return;
      }

      // Keep the pinned commit for identity checking while re-reading the authoritative state.
      const refreshed = await status.refetch({ cancelRefetch: false });

      if (current() && (!refreshed.isSuccess || isPendingScan(refreshed.data))) {
        setCancelError(requestMessage(error, 'Отмена не подтверждена.'));
      }
    } finally {
      operation.current = null;

      if (current()) {
        setCancelling(false);
      }
    }
  }

  return (
    <>
      <GitHubScanDetailHeader title={title} headingRef={headingRef} commit={scan && commit ? commit : null} />
      <section
        className="github-scans__panel github-scan-status"
        aria-labelledby="github-status"
        data-state={scan?.state}
      >
        <InlineStatus className="sr-only">
          {announcement ? `Статус проверки: ${announcement}` : null}
        </InlineStatus>
        <div className="github-scan-status__bar" onClickCapture={guardStatusClick}>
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
                      <dt>Последнее событие этапа</dt>
                      <dd>
                        <ScanTime value={scan.stageUpdatedAt} />
                      </dd>
                    </div>
                  ) : null}
                  {progress.elapsed ? (
                    <div>
                      <dt>{progress.stage === 'queued' ? 'Ожидание в очереди' : 'На этапе'}</dt>
                      <dd>
                        <time dateTime={progress.elapsed.dateTime}>{progress.elapsed.label}</time>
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
                <Link
                  to={`${GITHUB_COMPARE}?baseline=${scan.scanId}`}
                  state={{ baselineScanId: scanId }}
                  onClick={() => {
                    if (transport.isCurrent()) {
                      rememberGitHubReport(client, scope, scan);
                    }
                  }}
                >
                  Сравнить с другим коммитом
                </Link>
              ) : null}
              {hasFindings ? <GitHubLunaLink /> : null}
              <Link
                to={`${GITHUB_SCANS}?repeat=${scanId}`}
                onClick={() => {
                  if (transport.isCurrent()) {
                    rememberGitHubRepeat(client, scope, scan);
                  }
                }}
                aria-describedby="github-repeat-hint"
              >
                {scan.state === 'failed' ? 'Повторить проверку' : 'Проверить заново'}
              </Link>
            </div>
          ) : null}
          {pending || cancelling ? (
            <div className="github-scan-status__actions github-scan-status__actions--cancel">
              <ScanCancellationControls
                source="github"
                triggerRef={actionRef}
                fallbackRef={statusHeading}
                canCancel={pending}
                staleSnapshot={staleProgress}
                pending={cancelling}
                onCancel={() => void cancel()}
              />
            </div>
          ) : null}
        </div>
        {waiting ? <p className="github-scan-status__waiting">{waiting}</p> : null}
        {pending ? (
          <p>
            Можно уйти со страницы. Чтобы вернуться к результату, откройте эту проверку в{' '}
            <Link to="/scans?source=github">истории проверок</Link>.
          </p>
        ) : null}
        {statusReadAt || canRefreshStatus ? (
          <div className="flex flex-wrap items-center gap-3">
            {statusReadAt ? <ScanUpdatedStatus updatedAt={statusReadAt} /> : null}
            {canRefreshStatus ? (
              <GuardedButton
                ref={actionRef}
                aria-disabled={statusRequestPending || cancelling || undefined}
                onClick={() => {
                  setCancelError(null);
                  void status.refetch({ cancelRefetch: false });
                }}
              >
                {statusRequestPending ? 'Получаем статус…' : 'Обновить'}
              </GuardedButton>
            ) : null}
          </div>
        ) : null}
        {resultUpdatedAt ? (
          <p>
            Дата проверки: <ScanTime value={resultUpdatedAt} />.
          </p>
        ) : null}
        {reportNotice ? (
          <p>
            {reportNotice}{' '}
            <Link to="#github-report-coverage">К результатам проверки</Link>
          </p>
        ) : null}
        {denied ? <Alert tone="neutral">{readError}</Alert> : null}
        {pending && progress.index >= 0 ? (
          <GitHubScanSteps currentIndex={progress.index} paused={updatesPaused} />
        ) : null}
        {failureMessage ? <Alert tone="danger">{failureMessage}</Alert> : null}
        {archiveFailed ? (
          <p>Проверка была создана, но завершилась на этапе получения архива GitHub.</p>
        ) : null}
        {!pending && scan ? (
          <p id="github-repeat-hint" className="github-scan-status__hint">
            Повтор откроет форму GitHub с тем же SHA. Для запуска снова нужно подтвердить разрешение.
          </p>
        ) : null}
        {scan && isGitHubReportState(scan.state) && !scan.report ? <p>Отчёт недоступен.</p> : null}
        {updateNotice ? <p className="github-scan-status__hint">{updateNotice}</p> : null}
      </section>
      {!pending && scan?.report ? (
        <>
          <GitHubReportChat controlRef={chatWidget} scan={scan} report={scan.report} />
          <GitHubSourceReportView
            report={scan.report}
            revealFinding={revealFinding}
            initialVisit={client.getQueryData<GitHubReportVisit>(visitKey)}
            onVisitChange={rememberVisit}
            pdfAction={
              <ReportPdfButton
                key={JSON.stringify(queryKey)}
                prepare={() => prepareGitHubReport(scan)}
                isCurrent={() => {
                  const current = client.getQueryState<GitHubScan>(queryKey);

                  return (
                    transport.isCurrent() &&
                    current?.data === scan &&
                    current.status === 'success' &&
                    current.fetchStatus === 'idle' &&
                    !current.isInvalidated
                  );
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
            }
          />
          {hasFindings ? (
            <GitHubLunaAnalysis
              scanId={scan.scanId}
              report={scan.report}
              scope={scope}
              transport={transport}
              onShowFinding={(index, check) => setRevealFinding({ index, check })}
              onDiscussFinding={(opener, question) => chatWidget.current?.open(opener, question)}
            />
          ) : null}
        </>
      ) : null}
    </>
  );
}

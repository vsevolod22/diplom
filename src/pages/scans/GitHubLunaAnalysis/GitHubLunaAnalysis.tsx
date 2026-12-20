import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Dialog from '@radix-ui/react-dialog';
import {
  ArrowUpRight,
  CalendarClock,
  GitCommitHorizontal,
  LoaderCircle,
  MessageCircle,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useLocation } from 'react-router-dom';

import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { githubGenerationFailureReason } from '@/shared/api/scans/githubGenerationFailure';
import {
  canRetryGitHubRead,
  GitHubScanHttpError,
  type GitHubLunaContext,
  type GitHubScanTransport,
  type GitHubSourceReport,
} from '@/shared/api/scans/githubScanTransport';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import '@/shared/ui/dialogs/scan-info-dialog.css';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import {
  GITHUB_ADVISORY_SEVERITY_ORDER,
  rankGitHubAdvisories,
  type GitHubAdvisory,
} from '../githubAdvisoryOrder';
import './github-luna-analysis.css';

type Props = {
  scanId: string;
  report: GitHubSourceReport;
  scope: LiveContext['scope'];
  transport: GitHubScanTransport;
  onShowFinding?: (index: number, check?: 'secrets' | 'configuration') => void;
  onDiscussFinding?: (opener: HTMLButtonElement, question: string) => void;
};

type Severity = GitHubSourceReport['vulnerabilities']['findings'][number]['severity'];
type SendFailure = { message: string; allowRetryAfterStatus: boolean; unknown: boolean };

const SEVERITY_ORDER = GITHUB_ADVISORY_SEVERITY_ORDER;
const severityLabels: Record<Severity, string> = {
  CRITICAL: 'Критическая',
  HIGH: 'Высокая',
  MEDIUM: 'Средняя',
  LOW: 'Низкая',
  UNKNOWN: 'Неизвестная',
};

const admissionMessages = {
  unavailable: 'Объяснение недоступно.',
  insufficient: 'Недостаточно бюджета.',
  policy_fault: 'Не удалось рассчитать стоимость.',
  'already-sent': 'Запрос принят',
};

const LUNA_STATUS_DELAYS_MS = [0, 1000, 2000];
const LUNA_STATUS_TIMEOUT_MS = 6500;
const PRIORITY_LIMIT = 5;
const FULL_REPORT_FINDING_ID = 'advisory-all';

function findingQuestion(finding: GitHubAdvisory) {
  return `Разбери уязвимость ${finding.id} в пакете ${finding.packageName}@${finding.installedVersion}: насколько она критична и что проверить в первую очередь?`;
}

function discussInReportChat(
  event: MouseEvent<HTMLButtonElement>,
  finding: GitHubAdvisory,
  onDiscussFinding: Props['onDiscussFinding'],
) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return;
  }

  // The chat closes on outside clicks. This click is the opener, not a dismissal.
  event.stopPropagation();
  onDiscussFinding?.(event.currentTarget, findingQuestion(finding));
}

const checkedAtFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'short' });
const lunaSectionId = 'github-luna-analysis';

function focusFragment(event: MouseEvent<HTMLAnchorElement>) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return;
  }

  const target = event.currentTarget.ownerDocument.getElementById(event.currentTarget.hash.slice(1));
  target?.focus({ preventScroll: true });
  target?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}

export function GitHubLunaLink() {
  return (
    <a className="github-scan-status__analysis" href={`#${lunaSectionId}`} onClick={focusFragment}>
      <Sparkles size={16} aria-hidden="true" />
      Разовое объяснение Luna
    </a>
  );
}

function plural(count: number, one: string, few: string, many: string) {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) {
    return one;
  }

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return few;
  }

  return many;
}

const countLabel = (count: number, one: string, few: string, many: string) =>
  `${count} ${plural(count, one, few, many)}`;

function commitBinding(commitUrl: string) {
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/commit\/([0-9a-f]{40})$/.exec(commitUrl);

  if (!match) {
    return { repository: commitUrl, sha: '' };
  }

  return { repository: `${match[1]}/${match[2]}`, sha: match[3] };
}

function joinParts(parts: string[]) {
  if (parts.length < 2) {
    return parts[0] ?? '';
  }

  return `${parts.slice(0, -1).join(', ')} и ${parts[parts.length - 1]}`;
}

function requestError(error: unknown, fallback: string) {
  if (!(error instanceof GitHubScanHttpError)) {
    return fallback;
  }

  switch (error.status) {
    case 401:
      return 'Сессия истекла. Войдите снова.';
    case 403:
      return 'Запрос по отчёту отклонён.';
    case 404:
      return 'Объяснение отчёта недоступно.';
    case 409:
      return 'Отчёт, условия или статус запроса изменились.';
    case 429:
      return 'Достигнут лимит запросов или бюджета.';
    default:
      return fallback;
  }
}

function explanationFailure(error: unknown) {
  const failure = error instanceof GitHubScanHttpError ? error.generationFailure : undefined;

  if (failure?.stage === 'before-dispatch') {
    return 'Запрос не отправлен.';
  }

  return failure
    ? githubGenerationFailureReason(failure)
    : requestError(error, 'Статус запроса Luna неизвестен.');
}

export function GitHubLunaAnalysis(props: Props) {
  const { scope, scanId, report, transport } = props;

  if (!transport.isCurrent()) {
    return null;
  }

  const reportKey = JSON.stringify([scanId, report.archiveSha256, report.checkedAt]);

  return <LunaAnalysisSession key={JSON.stringify([scope, reportKey])} reportKey={reportKey} {...props} />;
}

function LunaAnalysisSession({
  report,
  reportKey,
  scanId,
  scope,
  transport,
  onShowFinding,
  onDiscussFinding,
}: Props & { reportKey: string }) {
  const headingId = useId();
  const section = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== `#${lunaSectionId}`) {
      return;
    }

    const target = section.current;
    const active = target?.ownerDocument.activeElement;

    if (target && (active === target.ownerDocument.body || active?.id === 'site-content')) {
      target.focus({ preventScroll: true });
      target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    }
  }, [hash]);
  const { findings } = report.vulnerabilities;
  const rankedFindings = useMemo(() => rankGitHubAdvisories(findings), [findings]);
  const [sent, setSent] = useState<ReadonlyMap<string, SendFailure | null>>(() => new Map());
  const { repository, sha } = commitBinding(report.commitUrl);

  return (
    <section
      ref={section}
      id={lunaSectionId}
      tabIndex={-1}
      className="github-scans__panel github-luna-analysis"
      aria-labelledby={headingId}
    >
      <header className="github-luna-analysis__header">
        <div className="github-luna-analysis__title">
          <h2 id={headingId}>Объяснение Luna</h2>
          <p className="github-luna-analysis__binding">Краткая сводка по CVE и приоритетам отчёта.</p>
          <p className="github-luna-analysis__binding">
            <a className="underline underline-offset-4" href="#github-status" onClick={focusFragment}>
              К началу отчёта
            </a>
          </p>
          <p className="github-luna-analysis__binding">
            <span className="github-luna-analysis__binding-label">Коммит</span>
            <a href={report.commitUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
              <GitCommitHorizontal size={15} aria-hidden="true" />
              <span>{repository}</span>
              {sha ? <code>{sha.slice(0, 7)}</code> : null}
              <ArrowUpRight size={13} aria-hidden="true" />
            </a>
            <span className="github-luna-analysis__binding-date">
              <CalendarClock size={14} aria-hidden="true" />
              <span>Проверено</span>
              <time dateTime={report.checkedAt}>{checkedAtFormat.format(new Date(report.checkedAt))}</time>
            </span>
          </p>
        </div>
      </header>
      <ReportDigest report={report} rankedFindings={rankedFindings} onDiscussFinding={onDiscussFinding} />
      <LunaFinding
        report={report}
        scanId={scanId}
        reportKey={reportKey}
        scope={scope}
        transport={transport}
        sent={sent}
        onSend={(attempt, failure) => setSent((previous) => new Map(previous).set(attempt, failure))}
        onClearAttempt={(attempt) =>
          setSent((previous) => {
            const next = new Map(previous);
            next.delete(attempt);

            return next;
          })
        }
        onRevealFinding={onShowFinding}
      />
    </section>
  );
}

function ReportDigest({
  report,
  rankedFindings,
  onDiscussFinding,
}: {
  report: GitHubSourceReport;
  rankedFindings: { item: GitHubAdvisory; originalIndex: number }[];
  onDiscussFinding?: Props['onDiscussFinding'];
}) {
  const { vulnerabilities, secrets, configuration, dependencies } = report;
  const counts = [
    { count: vulnerabilities.findings.length, one: 'уязвимость', few: 'уязвимости', many: 'уязвимостей' },
    {
      count: secrets.findings.length,
      one: 'возможный секрет',
      few: 'возможных секрета',
      many: 'возможных секретов',
    },
    {
      count: configuration.findings.length,
      one: 'замечание к настройкам',
      few: 'замечания к настройкам',
      many: 'замечаний к настройкам',
    },
  ].filter(({ count }) => count > 0);

  if (!counts.length) {
    return null;
  }

  const total = counts.reduce((sum, { count }) => sum + count, 0);
  const severityCounts = SEVERITY_ORDER.map((severity) => ({
    severity,
    count: vulnerabilities.findings.filter((item) => item.severity === severity).length,
  })).filter(({ count }) => count > 0);
  const incomplete =
    report.omittedFiles > 0 ||
    [dependencies.outcome, vulnerabilities.outcome, secrets.outcome, configuration.outcome].some(
      (outcome) => outcome !== 'checked',
    );

  return (
    <div className="github-luna-analysis__digest">
      <p className="github-luna-analysis__digest-lead">
        {counts.length === 1
          ? `В отчёте ${countLabel(counts[0].count, counts[0].one, counts[0].few, counts[0].many)}.`
          : `В отчёте ${countLabel(total, 'находка', 'находки', 'находок')}: ${joinParts(
              counts.map(({ count, one, few, many }) => countLabel(count, one, few, many)),
            )}.`}
      </p>
      <div className="github-luna-analysis__digest-meta">
        {severityCounts.length ? (
          <ul className="github-luna-analysis__severity-list" aria-label="Уязвимости по серьёзности">
            {severityCounts.map(({ severity, count }) => (
              <li key={severity} data-severity={severity} className="github-luna-analysis__severity-chip">
                <ShieldAlert size={13} aria-hidden="true" />
                <span>{severityLabels[severity]}</span>
                <strong>{count}</strong>
              </li>
            ))}
          </ul>
        ) : null}
        {incomplete ? (
          <span className="github-luna-analysis__coverage" data-outcome="partial">
            Проверка неполная
          </span>
        ) : null}
      </div>
      {rankedFindings.length ? (
        <div className="github-luna-analysis__priorities">
          <div className="github-luna-analysis__priorities-head">
            <h3>Приоритетные CVE</h3>
          </div>
          <ol className="github-luna-analysis__priority-list" aria-label="Приоритетные уязвимости">
            {rankedFindings.slice(0, PRIORITY_LIMIT).map(({ item, originalIndex }) => (
              <li
                key={originalIndex}
                data-severity={item.severity}
                className="github-luna-analysis__priority"
              >
                <span className="github-luna-analysis__severity-tag" data-severity={item.severity}>
                  {severityLabels[item.severity]}
                </span>
                <span className="github-luna-analysis__priority-text">
                  <strong>{item.id}</strong>
                  <span>
                    {item.packageName}@{item.installedVersion}
                  </span>
                </span>
                <button
                  type="button"
                  className="github-luna-analysis__discuss"
                  aria-label={`Обсудить ${item.id} · ${item.packageName}@${item.installedVersion} в чате по отчёту`}
                  disabled={!onDiscussFinding}
                  onClick={(event) => discussInReportChat(event, item, onDiscussFinding)}
                >
                  <MessageCircle size={15} aria-hidden="true" />
                  <span>Обсудить в чате</span>
                </button>
              </li>
            ))}
          </ol>
          {rankedFindings.length > PRIORITY_LIMIT ? (
            <p className="github-luna-analysis__priorities-more">
              Показаны первые {PRIORITY_LIMIT} из{' '}
              {countLabel(rankedFindings.length, 'уязвимость', 'уязвимости', 'уязвимостей')}.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function lunaCitation(report: GitHubSourceReport, findingId: string) {
  const advisory = /^advisory-(\d+)$/.exec(findingId);

  if (advisory) {
    const position = Number(advisory[1]) - 1;
    const finding = report.vulnerabilities.findings[position];

    return finding
      ? {
          label: `${finding.id} · ${finding.packageName}@${finding.installedVersion} · ${finding.severity}`,
          severity: finding.severity,
          navigation: { index: position, check: undefined } as const,
        }
      : { label: findingId, severity: null, navigation: null };
  }

  const secret = /^secret-(\d+)$/.exec(findingId);

  if (secret) {
    const index = Number(secret[1]) - 1;
    const finding = report.secrets.findings[index];

    return {
      label: finding
        ? `${finding.ruleId} · ${finding.path ?? 'файл не указан'}${finding.line ? `:${finding.line}` : ''}`
        : findingId,
      severity: null,
      navigation: finding ? ({ index, check: 'secrets' } as const) : null,
    };
  }

  const config = /^config-(\d+)$/.exec(findingId);

  if (config) {
    const index = Number(config[1]) - 1;
    const finding = report.configuration.findings[index];

    return {
      label: finding
        ? `${finding.ruleId} · ${finding.path ?? 'файл не указан'}${finding.line ? `:${finding.line}` : ''}`
        : findingId,
      severity: null,
      navigation: finding ? ({ index, check: 'configuration' } as const) : null,
    };
  }

  return { label: findingId, severity: null, navigation: null };
}

type FindingProps = Pick<Props, 'report' | 'scanId' | 'scope' | 'transport'> & {
  reportKey: string;
  sent: ReadonlyMap<string, SendFailure | null>;
  onSend: (attempt: string, failure: SendFailure | null) => void;
  onClearAttempt: (attempt: string) => void;
  onRevealFinding?: (index: number, check?: 'secrets' | 'configuration') => void;
};

function LunaFinding({
  report,
  scanId,
  reportKey,
  scope,
  transport,
  sent,
  onSend,
  onClearAttempt,
  onRevealFinding,
}: FindingProps) {
  const findingId = FULL_REPORT_FINDING_ID;
  const guard = useClickGuard();
  const client = useQueryClient();
  const [sending, setSending] = useState(false);
  const [confirmation, setConfirmation] = useState<GitHubLunaContext | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [retryingLookup, setRetryingLookup] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const explanationHeading = useRef<HTMLHeadingElement>(null);
  const deliveryStatus = useRef<HTMLParagraphElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  useEffect(() => () => operation.current?.abort(), []);

  const trackSubmit = useCallback(
    (button: HTMLButtonElement | null) => {
      submitButton.current = button;

      if (!button) {
        return;
      }

      const onRemoval = trackRemoval(button, () => explanationHeading.current ?? deliveryStatus.current);

      return () => {
        submitButton.current = null;
        onRemoval?.();
      };
    },
    [trackRemoval],
  );
  const trackReadAction = useCallback(
    (button: HTMLButtonElement | null) =>
      trackRemoval(
        button,
        () => explanationHeading.current ?? submitButton.current ?? deliveryStatus.current,
      ),
    [trackRemoval],
  );

  const queryKey = [...scope, 'github', 'luna', reportKey, findingId];
  const lookup = useQuery({
    queryKey,
    queryFn: ({ signal }) => transport.getLunaContext(scanId, findingId, signal),
    gcTime: 0,
    retry: (count, error) => count === 0 && transport.isCurrent() && canRetryGitHubRead(error),
    retryDelay: 500,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    networkMode: 'always',
  });
  const context = lookup.isSuccess && !lookup.isFetching ? lookup.data : null;
  const explanation = context?.explanation ?? null;
  const attempt = context ? JSON.stringify([findingId, context.reportVersion]) : null;
  const submitted = attempt !== null && sent.has(attempt);
  const sendError = attempt === null ? null : sent.get(attempt);
  const canOffer = context?.admission === 'fits' && !!context.policyVersion && !explanation && !submitted;
  const selection = context?.selection;
  const coverage =
    selection && selection.omittedFindings > 0
      ? `В разбор войдут ${selection.selectedFindings} из ${countLabel(selection.totalFindings, 'находки', 'находок', 'находок')}.`
      : null;
  const showSubmit = canOffer || sending;
  const lookupNotice =
    !lookup.isFetching && lookup.isError
      ? requestError(lookup.error, 'Не удалось загрузить условия запроса.')
      : null;
  const registered = context?.admission === 'already-sent';
  const notice = registered
    ? admissionMessages['already-sent']
    : context && context.admission !== 'fits'
      ? admissionMessages[context.admission]
      : submitted && (!sendError || statusFeedback || sendError.unknown)
        ? 'Статус запроса неизвестен'
        : context && !context.policyVersion
          ? 'Условия запроса не подтверждены.'
          : null;
  useErrorToast(
    !sending && !explanation && !registered && !checkingStatus
      ? (lookupNotice ?? (submitted && notice ? null : (statusFeedback ?? sendError?.message)))
      : null,
  );
  const citations = explanation ? explanation.map((_, position) => context?.citations?.[position] ?? []) : [];
  const sourceCount = new Set(citations.flat()).size;
  useLayoutEffect(() => {
    restoreFocus(transport.isCurrent());
  });

  async function readAfterSend(
    reportVersion: string,
    operationSignal: AbortSignal,
    delays = LUNA_STATUS_DELAYS_MS,
  ) {
    const signal = AbortSignal.any([operationSignal, AbortSignal.timeout(LUNA_STATUS_TIMEOUT_MS)]);
    let latest: GitHubLunaContext | null = null;
    for (const delay of delays) {
      if (delay > 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, delay));
      }

      if (signal.aborted || !transport.isCurrent()) {
        return null;
      }

      try {
        const fresh = await transport.getLunaContext(scanId, findingId, signal);

        if (signal.aborted || !transport.isCurrent() || fresh.reportVersion !== reportVersion) {
          return null;
        }

        client.setQueryData<GitHubLunaContext>(queryKey, fresh);
        latest = fresh;

        if (fresh.explanation) {
          return fresh;
        }
      } catch (error) {
        if (!canRetryGitHubRead(error)) {
          return null;
        }
      }
    }

    return latest;
  }

  async function checkExplanationStatus() {
    if (!context || !attempt || operation.current || !transport.isCurrent()) {
      return;
    }

    const controller = new AbortController();
    operation.current = controller;
    setCheckingStatus(true);
    setStatusFeedback(null);
    try {
      const fresh = await readAfterSend(context.reportVersion, controller.signal, [0]);

      if (controller.signal.aborted || !transport.isCurrent()) {
        return;
      }

      if (!fresh) {
        setStatusFeedback('Статус запроса неизвестен');
      } else if (fresh.admission === 'already-sent' || fresh.explanation) {
        onSend(attempt, null);
      } else if (sendError?.allowRetryAfterStatus && fresh.admission === 'fits' && fresh.policyVersion) {
        onClearAttempt(attempt);
        setStatusFeedback('Запрос не отправлен.');
      }
    } finally {
      operation.current = null;

      if (!controller.signal.aborted && transport.isCurrent()) {
        setCheckingStatus(false);
      }
    }
  }

  async function confirmGeneration() {
    if (
      confirmation !== context ||
      !canOffer ||
      !context?.policyVersion ||
      !attempt ||
      operation.current ||
      !transport.isCurrent()
    ) {
      return;
    }

    const controller = new AbortController();
    const current = () => !controller.signal.aborted && transport.isCurrent();
    operation.current = controller;
    setConfirmation(null);
    onSend(attempt, null);
    setSending(true);
    setStatusFeedback(null);
    const { reportVersion, policyVersion } = context;
    try {
      const reply = await transport.explainLuna(
        scanId,
        findingId,
        { intent: 'explicit', reportVersion, consent: { accepted: true, policyVersion } },
        controller.signal,
      );

      if (!current()) {
        return;
      }

      client.setQueryData<GitHubLunaContext>(queryKey, (previous) =>
        previous?.reportVersion === reportVersion && previous.policyVersion === policyVersion
          ? {
              ...previous,
              admission: 'already-sent',
              explanation: reply.explanation,
              ...(reply.citations ? { citations: reply.citations } : {}),
              ...(reply.findingCount !== undefined && reply.findingCount !== null
                ? { findingCount: reply.findingCount }
                : {}),
              ...(reply.selection ? { selection: reply.selection } : {}),
            }
          : previous,
      );
    } catch (error) {
      if (!current()) {
        return;
      }

      const stage = error instanceof GitHubScanHttpError ? error.generationFailure?.stage : undefined;
      const uncertain =
        stage === 'publication' ||
        ((!stage || stage === 'unknown') &&
          (canRetryGitHubRead(error) || (error instanceof GitHubScanHttpError && error.status === 409)));
      const fresh = uncertain ? await readAfterSend(reportVersion, controller.signal) : null;

      if (fresh?.explanation || fresh?.admission === 'already-sent') {
        return;
      }

      if (current()) {
        onSend(attempt, {
          message: explanationFailure(error),
          unknown: uncertain || stage === 'provider-http',
          allowRetryAfterStatus: stage === 'before-dispatch' && canRetryGitHubRead(error),
        });
      }
    } finally {
      operation.current = null;

      if (current()) {
        setSending(false);
      }
    }
  }

  return (
    <>
      {lookup.isFetching && !sending ? (
        <p role="status" className="github-luna-analysis__loading">
          <LoaderCircle size={16} aria-hidden="true" />
          Загружаем условия…
        </p>
      ) : null}
      {explanation ? (
        <div className="github-luna-analysis__saved">
          <div className="github-luna-analysis__saved-head">
            <div className="github-luna-analysis__saved-titles">
              <h3 ref={explanationHeading} tabIndex={-1}>
                Сохранённое объяснение
              </h3>
              <p className="github-luna-analysis__saved-meta">
                {countLabel(explanation.length, 'пункт', 'пункта', 'пунктов')}
                {sourceCount ? ` · ${countLabel(sourceCount, 'источник', 'источника', 'источников')}` : null}
              </p>
            </div>
          </div>
          {context?.selection && context.selection.omittedFindings > 0 ? (
            <p className="github-luna-analysis__selection-count">
              В разборе: {context.selection.selectedFindings}. Не включено:{' '}
              {context.selection.omittedFindings}.
            </p>
          ) : null}
          <ol className="github-luna-analysis__points">
            {explanation.map((text, position) => {
              const pointCitations = citations[position] ?? [];

              return (
                <li className="github-luna-analysis__point" key={position}>
                  <span className="github-luna-analysis__point-index" aria-hidden="true">
                    {position + 1}
                  </span>
                  <div className="github-luna-analysis__point-body">
                    <p>{text}</p>
                    {pointCitations.length ? (
                      <ul className="github-luna-analysis__citations" aria-label="Ссылки на находки">
                        {pointCitations.map((id) => {
                          const citation = lunaCitation(report, id);
                          const navigation = citation.navigation;

                          return (
                            <li
                              key={id}
                              className="github-luna-analysis__citation"
                              data-severity={citation.severity ?? undefined}
                            >
                              {citation.label}
                              {onRevealFinding && navigation ? (
                                <button
                                  type="button"
                                  className="github-luna-analysis__citation-jump"
                                  aria-label={`К находке: ${citation.label}`}
                                  onClick={() => onRevealFinding(navigation.index, navigation.check)}
                                >
                                  <ArrowUpRight size={13} aria-hidden="true" />
                                </button>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}
      {lookupNotice || retryingLookup ? (
        <GuardedButton
          ref={trackReadAction}
          onClickCapture={guard}
          aria-disabled={lookup.isFetching || retryingLookup || undefined}
          onClick={() => {
            setRetryingLookup(true);
            void lookup.refetch({ cancelRefetch: false }).finally(() => setRetryingLookup(false));
          }}
        >
          Загрузить условия
        </GuardedButton>
      ) : null}
      {!explanation && !sending && (notice || submitted || registered) ? (
        <div className="github-luna-analysis__delivery">
          <p ref={deliveryStatus} role="status" tabIndex={-1} className={notice ? undefined : 'sr-only'}>
            {notice ?? 'Можно проверить статус запроса.'}
          </p>
          {submitted || registered ? (
            <GuardedButton
              ref={trackReadAction}
              onClickCapture={guard}
              aria-disabled={checkingStatus || undefined}
              onClick={() => void checkExplanationStatus()}
            >
              {checkingStatus ? 'Проверяем статус…' : 'Проверить статус'}
            </GuardedButton>
          ) : null}
        </div>
      ) : null}
      {showSubmit ? (
        <div className="github-luna-analysis__actions" onClickCapture={guard}>
          {coverage ? <p className="github-luna-analysis__selection-count">{coverage}</p> : null}
          <GuardedButton
            ref={trackSubmit}
            variant="primary"
            aria-haspopup="dialog"
            aria-disabled={sending || undefined}
            onClick={(event) => {
              if (canOffer && event.detail <= 1) {
                setConfirmation(context);
              }
            }}
          >
            {sending ? 'Ждём ответ…' : 'Запросить платное объяснение'}
          </GuardedButton>
          {canOffer && confirmation === context ? (
            <Dialog.Root
              open
              onOpenChange={(open) => {
                if (!open) {
                  setConfirmation(null);
                }
              }}
            >
              <Dialog.Portal>
                <Dialog.Overlay className="scan-info-overlay" />
                <Dialog.Content
                  className="scan-info-dialog"
                  onCloseAutoFocus={(event) => {
                    event.preventDefault();

                    if (document.activeElement === document.body && transport.isCurrent()) {
                      (explanationHeading.current ?? submitButton.current ?? deliveryStatus.current)?.focus();
                    }
                  }}
                >
                  <div className="scan-info-dialog__body grid gap-3">
                    <Dialog.Title className="scan-info-dialog__title">
                      Запросить объяснение Luna?
                    </Dialog.Title>
                    <Dialog.Description>Это платный запрос. {coverage}</Dialog.Description>
                    <div className="flex flex-wrap justify-end gap-3">
                      <Dialog.Close asChild>
                        <GuardedButton>Отмена</GuardedButton>
                      </Dialog.Close>
                      <GuardedButton
                        variant="primary"
                        onClick={(event) => {
                          if (event.detail <= 1) {
                            void confirmGeneration();
                          }
                        }}
                      >
                        Подтвердить платный запрос
                      </GuardedButton>
                    </div>
                  </div>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          ) : null}
        </div>
      ) : null}
      <InlineStatus className="sr-only">{sending ? 'Ждём ответ Luna…' : ''}</InlineStatus>
    </>
  );
}

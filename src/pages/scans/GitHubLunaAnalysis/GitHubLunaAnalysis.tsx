import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { formatBudgetUsd } from '@/features/auth/accountBudget';
import type { LiveContext } from '@/features/scans/liveScanContext';
import {
  canRetryGitHubRead,
  GitHubScanHttpError,
  type GitHubLunaContext,
  type GitHubScanTransport,
  type GitHubSourceReport,
} from '@/shared/api/scans/githubScanTransport';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { Button } from '@/shared/ui/actions/Button';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { ScanInfoDialog } from '@/shared/ui/dialogs/ScanInfoDialog';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';
import './github-luna-analysis.css';

type Props = {
  scanId: string;
  report: GitHubSourceReport;
  scope: LiveContext['scope'];
  transport: GitHubScanTransport;
  onShowFinding?: (index: number) => void;
};

const admissionMessages = {
  unavailable: 'Объяснение недоступно.',
  insufficient: 'Недостаточно бюджета.',
  policy_fault: 'Не удалось рассчитать стоимость.',
  'already-sent': 'Запрос отправлен, ответа пока нет.',
};

const LUNA_STATUS_DELAYS_MS = [0, 1000, 2000];
const LUNA_STATUS_TIMEOUT_MS = 6500;

function requestError(error: unknown, fallback: string) {
  if (!(error instanceof GitHubScanHttpError)) return fallback;
  switch (error.status) {
    case 401:
      return 'Сессия истекла. Войдите снова.';
    case 403:
      return 'Запрос для этой находки отклонён.';
    case 404:
      return 'Находка или её объяснение недоступны.';
    case 409:
      return 'Отчёт, условия или статус запроса изменились.';
    case 429:
      return 'Достигнут лимит запросов или бюджета.';
    default:
      return fallback;
  }
}

export function GitHubLunaAnalysis(props: Props) {
  const { scope, scanId, report, transport } = props;
  if (!transport.isCurrent()) return null;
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
}: Props & { reportKey: string }) {
  const headingId = useId();
  const selectId = useId();
  const { findings } = report.vulnerabilities;
  const [findingId, setFindingId] = useState(findings.length ? 'advisory-1' : 'advisory-all');
  const [sent, setSent] = useState<ReadonlySet<string>>(() => new Set());
  const advisoryOptions = findings.map((item, index) => ({
    value: `advisory-${index + 1}`,
    label: `${index + 1}. ${item.id} · ${item.packageName}@${item.installedVersion}`,
  }));
  const options = [{ value: 'advisory-all', label: 'Весь отчёт' }, ...advisoryOptions];
  const index = advisoryOptions.findIndex((option) => option.value === findingId);
  const fullReport = findingId === 'advisory-all';
  if (!fullReport && index === -1) return null;

  return (
    <section
      id="github-luna-analysis"
      tabIndex={-1}
      className="github-scans__panel github-luna-analysis"
      aria-labelledby={headingId}
    >
      <h2 id={headingId}>Объяснение Luna</h2>
      <div className="github-luna-analysis__selection">
        <label htmlFor={selectId}>Что объяснить</label>
        <ScanSelect
          id={selectId}
          value={findingId}
          options={options}
          onValueChange={setFindingId}
        />
      </div>
      <LunaFinding
        key={findingId}
        report={report}
        fullReport={fullReport}
        scanId={scanId}
        findingId={findingId}
        reportKey={reportKey}
        scope={scope}
        transport={transport}
        sent={sent}
        onSend={(attempt) => setSent((previous) => new Set(previous).add(attempt))}
        onShowFinding={!fullReport && index >= 0 && onShowFinding ? () => onShowFinding(index) : undefined}
      />
    </section>
  );
}

function lunaSourceLabel(report: GitHubSourceReport, findingId: string): string {
  const advisory = /^advisory-(\d+)$/.exec(findingId);
  if (advisory) {
    const finding = report.vulnerabilities.findings[Number(advisory[1]) - 1];
    return finding
      ? `${finding.id} · ${finding.packageName}@${finding.installedVersion} · ${finding.severity}`
      : findingId;
  }
  const secret = /^secret-(\d+)$/.exec(findingId);
  if (secret) {
    const finding = report.secrets.findings[Number(secret[1]) - 1];
    return finding ? `${finding.ruleId} · ${finding.path ?? 'файл не указан'}${finding.line ? `:${finding.line}` : ''}` : findingId;
  }
  const config = /^config-(\d+)$/.exec(findingId);
  if (config) {
    const finding = report.configuration.findings[Number(config[1]) - 1];
    return finding ? `${finding.ruleId} · ${finding.path ?? 'файл не указан'}${finding.line ? `:${finding.line}` : ''}` : findingId;
  }
  return findingId;
}

type FindingProps = Pick<Props, 'report' | 'scanId' | 'scope' | 'transport'> & {
  findingId: string;
  fullReport: boolean;
  reportKey: string;
  sent: ReadonlySet<string>;
  onSend: (attempt: string) => void;
  onShowFinding?: () => void;
};

function LunaFinding({
  report,
  fullReport,
  scanId,
  findingId,
  reportKey,
  scope,
  transport,
  sent,
  onSend,
  onShowFinding,
}: FindingProps) {
  const client = useQueryClient();
  const budgetId = useId();
  const [consent, setConsent] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const operation = useRef<AbortController | null>(null);
  const focusedSubmit = useRef<HTMLButtonElement | null>(null);
  const explanationHeading = useRef<HTMLHeadingElement>(null);
  const deliveryStatus = useRef<HTMLParagraphElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  useEffect(() => () => operation.current?.abort(), []);

  const trackSubmit = useCallback(
    (button: HTMLButtonElement | null) => {
      if (!button) return;
      const onRemoval = trackRemoval(button, () => explanationHeading.current ?? deliveryStatus.current);
      return () => {
        if (focusedSubmit.current !== button) return;
        focusedSubmit.current = null;
        onRemoval?.();
      };
    },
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
  const terms = context?.policyVersion
    ? JSON.stringify([context.reportVersion, context.policyVersion])
    : null;
  const canOffer = context?.admission === 'fits' && terms !== null && !explanation && !submitted;
  const showSubmit = canOffer || sending;
  const accepted = terms !== null && consent === terms;
  const budget =
    context &&
    !explanation &&
    (showSubmit || context.estimateMicros !== null || context.remainingMicros !== null)
      ? context
      : null;
  const notice =
    context && context.admission !== 'fits'
      ? admissionMessages[context.admission]
      : submitted || sendError
        ? 'Объяснение не получено.'
        : context && terms === null
          ? 'Условия запроса не подтверждены.'
          : null;
  useErrorToast(
    sendError ?? (lookup.error ? requestError(lookup.error, 'Не удалось загрузить условия запроса.') : null),
  );

  useLayoutEffect(() => {
    restoreFocus(!showSubmit && transport.isCurrent());
  }, [showSubmit, restoreFocus, transport]);

  async function readAfterSend(reportVersion: string, operationSignal: AbortSignal) {
    const signal = AbortSignal.any([operationSignal, AbortSignal.timeout(LUNA_STATUS_TIMEOUT_MS)]);
    for (const delay of LUNA_STATUS_DELAYS_MS) {
      if (delay > 0) await new Promise<void>((resolve) => setTimeout(resolve, delay));
      if (signal.aborted || !transport.isCurrent()) return false;
      try {
        const fresh = await transport.getLunaContext(scanId, findingId, signal);
        if (signal.aborted || !transport.isCurrent() || fresh.reportVersion !== reportVersion) return false;
        client.setQueryData<GitHubLunaContext>(queryKey, fresh);
        if (fresh.explanation) return true;
      } catch (error) {
        if (!canRetryGitHubRead(error)) return false;
      }
    }
    return false;
  }

  async function generate(button: HTMLButtonElement) {
    if (
      !canOffer ||
      !accepted ||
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
    focusedSubmit.current = button.ownerDocument.activeElement === button ? button : null;
    onSend(attempt);
    setSending(true);
    setSendError(null);
    const { reportVersion, policyVersion } = context;
    try {
      const reply = await transport.explainLuna(
        scanId,
        findingId,
        { intent: 'explicit', reportVersion, consent: { accepted: true, policyVersion } },
        controller.signal,
      );
      if (!current()) return;
      client.setQueryData<GitHubLunaContext>(queryKey, (previous) =>
        previous?.reportVersion === reportVersion && previous.policyVersion === policyVersion
          ? { ...previous, admission: 'already-sent', explanation: reply.explanation,
              ...(reply.citations ? { citations: reply.citations } : {}),
              ...(reply.findingCount !== undefined && reply.findingCount !== null
                ? { findingCount: reply.findingCount } : {}),
              ...(reply.selection ? { selection: reply.selection } : {}) }
          : previous,
      );
    } catch (error) {
      if (!current()) return;
      const uncertain =
        canRetryGitHubRead(error) || (error instanceof GitHubScanHttpError && error.status === 409);
      if (uncertain && (await readAfterSend(reportVersion, controller.signal))) return;
      if (current()) setSendError(requestError(error, 'Не удалось получить ответ Luna.'));
    } finally {
      operation.current = null;
      if (current()) setSending(false);
    }
  }

  return (
    <>
      {showSubmit ? (
        <ScanInfoDialog
          title="Условия запроса Luna"
          triggerLabel="Условия запроса"
          description="Платный запрос в ModuleAPI."
          onCloseAutoFocus={(event) => {
            // A reply can remove the open terms along with their trigger.
            const target = explanationHeading.current ?? deliveryStatus.current;
            if (!target || target.ownerDocument.activeElement !== target.ownerDocument.body) return;
            event.preventDefault();
            target.focus({ preventScroll: true });
          }}
        >
          <div className="mt-3 space-y-3">
            <p>
              {fullReport
                ? 'Идентификаторы и серьёзность всех advisories, имена и версии пакетов, краткие описания уязвимостей от сканера, правила и номера строк находок секретов и конфигурации, охват проверки и идентификаторы отчёта. Без исходного кода, ссылок, путей и содержимого файлов. Условия хранения неизвестны.'
                : 'ID уязвимости, её серьёзность, наличие версии с исправлением, охват проверки и идентификаторы отчёта. Без исходного кода, ссылок, путей, имён и версий пакетов. Условия хранения неизвестны.'}
            </p>
            <AgreementLink />
          </div>
        </ScanInfoDialog>
      ) : null}
      {lookup.isFetching && !sending ? <p role="status">Загружаем условия…</p> : null}
      {budget ? (
        <dl id={budgetId} className="github-luna-analysis__budget">
          <div>
            <dt>Оценка стоимости</dt>
            <dd>
              {budget.estimateMicros === null ? 'Недоступна' : `До ${formatBudgetUsd(budget.estimateMicros)}`}
            </dd>
          </div>
          <div>
            <dt>Остаток бюджета</dt>
            <dd>
              {budget.remainingMicros === null ? 'Недоступен' : formatBudgetUsd(budget.remainingMicros)}
            </dd>
          </div>
        </dl>
      ) : null}
      {explanation ? (
        <div className="github-luna-analysis__explanation">
          <div className="github-luna-analysis__explanation-heading">
            <h3 ref={explanationHeading} tabIndex={-1}>
              Сохранённое объяснение
            </h3>
            {onShowFinding ? (
              <Button type="button" variant="secondary" onClick={onShowFinding}>
                К находке
              </Button>
            ) : null}
          </div>
          {fullReport && context?.findingCount != null ? (
            <p className="github-luna-analysis__selection-count">
              Находок в отчёте: {context.findingCount}.
              {context.selection
                ? ` В разборе: ${context.selection.selectedFindings}; не включено: ${context.selection.omittedFindings}.`
                : null}
            </p>
          ) : null}
          <ol>
            {explanation.map((text, position) => {
              const citations = context?.citations?.[position] ?? [];
              return (
                <li key={position}>
                  <p>{text}</p>
                  {citations.length ? (
                    <ul className="github-luna-analysis__citations" aria-label="Ссылки на находки">
                      {citations.map((id) => (
                        <li key={id}>{lunaSourceLabel(report, id)}</li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}
      {!explanation && !sending && notice ? (
        <p ref={deliveryStatus} role="status" tabIndex={-1}>
          {notice}
        </p>
      ) : null}
      {showSubmit ? (
        <>
          <label className="github-scans__consent">
            <input
              type="checkbox"
              checked={accepted}
              disabled={sending}
              aria-describedby={budget ? budgetId : undefined}
              onChange={(event) => setConsent(event.target.checked ? terms : null)}
            />
            {fullReport
              ? 'Разрешаю передать данные полного отчёта в ModuleAPI и списать стоимость из бюджета.'
              : 'Разрешаю передать данные об уязвимости в ModuleAPI и списать стоимость из бюджета.'}
          </label>
          <GuardedButton
            ref={trackSubmit}
            variant="primary"
            disabled={!accepted && !sending}
            aria-disabled={sending || undefined}
            onClick={(event) => void generate(event.currentTarget)}
          >
            {sending ? 'Ждём ответ…' : 'Запросить объяснение'}
          </GuardedButton>
        </>
      ) : null}
      <InlineStatus className="sr-only">{sending ? 'Ждём ответ Luna…' : ''}</InlineStatus>
    </>
  );
}

import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from 'react';
import { UNSAFE_LocationContext } from 'react-router-dom';
import {
  REPORT_AUTOMATION_REVISION,
  persistReportPreferences,
  readReportPreferences,
  saveReportPreferences,
  openAiSummaryConsentSchema,
  moduleApiSummaryConsentSchema,
  subscribeReportPreferences,
  useReportPreferences,
  useReportPreferencesSyncStatus,
} from '@/shared/api/preferences/reportPreferences';
import { OpenAiDisclosure } from './OpenAiDisclosure';
import { isPaidDisclosure, REMEDIATION_SCANNER_DISCLOSURE } from '@/shared/api/scans/llmPublicContract';
import { ReportRemediation } from './ReportRemediation';
import { ReportSourceLink, type ReportSourceNavigate } from './reportSourceNavigation';
import {
  createUsageClient,
  UsageError,
  usageMatchesDisclosure,
  type LlmUsage,
} from '@/shared/api/scans/llmUsageClient';
import {
  allowAutomationDisclosure,
  allowSummaryAutomation,
  reportPreferencesCurrent,
  ReportAutomationError,
  reportAutomationKey,
  runReportAutomation,
  runReportMetadata,
} from '@/shared/api/scans/reportAutomation';
import { Activity, CheckCircle2, ChevronDown, FileText, Sparkles } from 'lucide-react';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import {
  collectSummarySources,
  contextFence,
  createSummaryClient,
  isUnsupportedSummaryReport,
  matchesSummaryTuple,
  SummaryError,
  summaryErrorMessage,
  verifiedSummarySources,
  type SummaryClient,
  type SummaryContext,
  type SummaryFailureDiagnostic,
  type SummaryIntent,
  type SummaryReply,
  type SummarySource,
} from '@/shared/api/scans/llmSummaryClient';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import { PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import { Alert, Button, Skeleton } from '@/shared/ui/scan-primitives';
import { clarifyCitedPackageNames } from './citedPackageNames';
import { SummarySourceCheck } from './SummarySourceCheck';
import { collectSavedSummarySources, type SavedSummaryEvidence } from './summarySourceEvidence';
import { useSummarySourceCheck } from './useSummarySourceCheck';
import { summaryContextId, summaryFragmentId, summaryParagraphId, summarySourcesId } from './summaryFragment';
import './scan-summary-panel.css';

const summaryPhases = {
  context: 'Проверяем доступность разбора',
  recovery: 'Ищем сохранённый разбор',
  waiting: 'Ожидаем начала разбора',
  generation: 'Модель готовит рекомендации',
  verification: 'Проверяем источники и готовим результат',
} as const;
type SummaryPhase = keyof typeof summaryPhases;

function SummaryProgress({ phase, lookup }: { phase: SummaryPhase; lookup: boolean }) {
  const [startedAt] = useState(() => Date.now());
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(
      () => setSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000))),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [startedAt]);
  return (
    <div className="scan-summary-progress" data-phase={phase} data-lookup={lookup || undefined}>
      {lookup ? (
        <div className="grid gap-3" aria-hidden="true" data-summary-loading="">
          <Skeleton className="h-4 w-40 max-w-full" />
          <Skeleton className="h-3 w-full max-w-lg" />
          <Skeleton className="h-3 w-3/4 max-w-sm" />
        </div>
      ) : null}
      <p role="status" aria-atomic="true" className={lookup ? 'sr-only' : undefined}>
        {!lookup ? (
          <span className="scan-summary-progress__indicator" aria-hidden="true">
            <Activity size={18} />
          </span>
        ) : null}
        <span>
          <span className="sr-only">Готовим разбор… </span>
          {summaryPhases[phase]}
        </span>
      </p>
      <progress aria-label="Подготовка ИИ-отчёта" />
      {!lookup ? (
        <small>
          Точный процент пока неизвестен. Исходные находки доступны в разделе «Находки и исправления».
        </small>
      ) : null}
      {seconds >= 10 ? <small className="scan-summary-progress__elapsed">Ожидание: {seconds} с</small> : null}
    </div>
  );
}

type Props = {
  status: ScanStatus;
  transport: ScanTransport;
  client?: SummaryClient;
  onNavigateSource?: ReportSourceNavigate;
};
const sessionKey = () => JSON.stringify(scanSession());
const contextTitle = 'На каких данных построен разбор';

function summaryFailure(error: unknown): SummaryError | string {
  if (error instanceof SummaryError) return error;
  if (error instanceof UsageError) return new SummaryError('LLM_QUOTA_UNAVAILABLE');
  return summaryErrorMessage(error);
}
export function ScanSummaryPanel(props: Props) {
  const session = useSyncExternalStore(subscribeScanSession, sessionKey, sessionKey);
  const preferences = useReportPreferences();
  const syncStatus = useReportPreferencesSyncStatus();
  const optInAvailable = syncStatus === 'ready' || syncStatus === 'standalone';
  const owner = scanSession();
  const scope = JSON.stringify([session, props.status]);
  // Saving can remount SummaryScope before the async write settles; keep feedback owner-scoped.
  const [saveOutcome, setSaveOutcome] = useState<{
    scope: string;
    preferences: ReturnType<typeof useReportPreferences>;
    failed: boolean;
  } | null>(null);
  // The focused opt-in button is removed when saving preferences remounts SummaryScope.
  const optInFocus = useRef<{ scope: string; preferences: typeof preferences } | null>(null);
  function takeOptInFocus() {
    const intent = optInFocus.current;
    optInFocus.current = null;
    return intent?.scope === scope && intent.preferences === preferences;
  }
  async function enableAutomation(context: SummaryContext, focused: boolean) {
    if (!optInAvailable || !reportPreferencesCurrent(preferences) || !context.enabled || !context.policyVersion)
      return;
    const grant = { version: 1, policyVersion: context.policyVersion, disclosure: context.disclosure };
    const paid =
      context.disclosure?.provider === 'OpenAI' ? openAiSummaryConsentSchema.safeParse(grant) : null;
    const moduleApi =
      context.disclosure?.provider === 'ModuleAPI' ? moduleApiSummaryConsentSchema.safeParse(grant) : null;
    if (paid && !paid.success) return;
    if (moduleApi && !moduleApi.success) return;
    if (!paid && !moduleApi && !allowAutomationDisclosure(context.disclosure, 'summary')) return;
    const input = {
      language: preferences.language,
      autoSummary: true,
      ...(paid?.success ? { openAiSummaryConsent: paid.data } : {}),
      ...(moduleApi?.success ? { moduleApiSummaryConsent: moduleApi.data } : {}),
    };
    const saved =
      syncStatus === 'standalone'
        ? saveReportPreferences(input, owner)
        : await persistReportPreferences(input, owner);
    if (sessionKey() !== session) return;
    const settled = readReportPreferences();
    optInFocus.current = saved && focused ? { scope, preferences: settled } : null;
    setSaveOutcome({ scope, preferences: settled, failed: !saved });
  }
  return (
    <SummaryScope
      key={JSON.stringify([session, props.status, preferences])}
      {...props}
      preferences={preferences}
      onEnableAutomation={enableAutomation}
      takeOptInFocus={takeOptInFocus}
      optInAvailable={optInAvailable}
      optInFailed={
        saveOutcome?.scope === scope && saveOutcome.preferences === preferences && saveOutcome.failed
      }
    />
  );
}

function jumpToSummarySection(event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
    return;

  const link = event.currentTarget;
  const id = summaryFragmentId(link.hash);
  const target = id ? link.ownerDocument.getElementById(id) : null;
  if (!target) return;

  event.preventDefault();
  revealSummarySection(target, true);
}

function revealSummarySection(target: HTMLElement, focus: boolean) {
  const details = target.closest<HTMLDetailsElement>('.scan-summary-explanation');
  if (details) {
    // Also interrupt a manual reveal in progress so the jump lands at the final position.
    details.dataset.contentsJump = '';
    details.open = true;
  }
  if (focus) target.focus({ preventScroll: true });
  target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}

function SummaryScope({
  status,
  transport,
  client: providedClient,
  onNavigateSource,
  preferences,
  onEnableAutomation,
  takeOptInFocus,
  optInAvailable,
  optInFailed,
}: Props & {
  preferences: ReturnType<typeof useReportPreferences>;
  onEnableAutomation: (context: SummaryContext, focused: boolean) => Promise<void>;
  takeOptInFocus: () => boolean;
  optInAvailable: boolean;
  optInFailed: boolean;
}) {
  const client = useMemo<SummaryClient>(
    () => providedClient ?? createSummaryClient(scanSession()),
    [providedClient],
  );
  const current = () => client.current() && reportPreferencesCurrent(preferences);
  const automationCurrent = (accepted = contextRef.current) =>
    client.current() &&
    reportPreferencesCurrent(preferences, 'summary') &&
    !!accepted &&
    allowSummaryAutomation(preferences, accepted);
  const [context, setContext] = useState<SummaryContext | null>(null);

  const [operation, setOperation] = useState<'lookup' | 'generation' | null>(() => current() ? 'lookup' : null);
  const pending = operation !== null;
  const [phase, setPhase] = useState<SummaryPhase>('context');
  const [message, setMessage] = useState<string | SummaryError>('');
  const [postFailure, setPostFailure] = useState<SummaryFailureDiagnostic | null>(null);
  const [quotaBlock, setQuotaBlock] = useState<Extract<LlmUsage, { available: true }> | null>(null);
  const [unsupportedReport, setUnsupportedReport] = useState(false);
  const [missingResult, setMissingResult] = useState(false);
  const [result, setResult] = useState<({ sources: SummarySource[] } & (
    | ({ kind: 'saved' } & SavedSummaryEvidence)
    | { kind: 'generated'; reply: SummaryReply }
  )) | null>(null);
  const savedResult = result?.kind === 'saved' && !pending ? result : null;
  const verification = useSummarySourceCheck(status, transport, client, context, savedResult);
  const request = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const contextRef = useRef<SummaryContext | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLElement>(null);
  const contentsLabelId = useId();
  // The report supplies router context, but the summary can also render on its own.
  const location = useContext(UNSAFE_LocationContext)?.location;
  const initialIntent = useRef<SummaryIntent | undefined>(
    summaryFragmentId(location?.hash ?? '') ? undefined : 'automatic',
  );
  const resultReady = !!result && !pending;
  useEffect(() => {
    const id = summaryFragmentId(location?.hash ?? '');
    const section = panel.current;
    if (!id || !resultReady || !section || section.closest('[hidden], [inert]')) return;
    const target = section.ownerDocument.getElementById(id);
    if (target && section.contains(target)) revealSummarySection(target, false);
  }, [location, resultReady]);
  const explanationToggle = useRef<HTMLElement>(null);
  const retryOrCancel = useRef<HTMLButtonElement | null>(null);
  const restoreActionFocus = useRef(false);
  const trackAction = useCallback((button: HTMLButtonElement | null) => {
    if (!button) return;
    retryOrCancel.current = button;
    return () => {
      // Check focus before React removes the old control and the browser resets it to the body.
      if (button.ownerDocument.activeElement === button) restoreActionFocus.current = true;
      retryOrCancel.current = null;
    };
  }, []);
  const trackSavedCheck = useCallback((button: HTMLButtonElement | null) => {
    if (!button) return;
    return () => {
      if (button.ownerDocument.activeElement === button) restoreActionFocus.current = true;
    };
  }, []);

  useLayoutEffect(() => {
    const restoreOptInFocus = pending && takeOptInFocus();
    if (!restoreActionFocus.current && !restoreOptInFocus) return;
    restoreActionFocus.current = false;
    const doc = heading.current?.ownerDocument;
    if (!doc || doc.activeElement !== doc.body) return;
    const action = retryOrCancel.current;
    const target = action && !action.disabled ? action : (explanationToggle.current ?? heading.current);
    target?.focus();
  });

  const authorized = !!context && allowSummaryAutomation(preferences, context);

  function invalidateRequest() {
    generation.current++;
    request.current?.abort();
    request.current = null;
  }
  function stop() {
    invalidateRequest();
    setOperation(null);
    setResult(null);
    setPostFailure(null);
    setQuotaBlock(null);
  }
  function checkContext(next: SummaryContext) {
    if (next.scanId !== status.scanId || next.digest !== status.digest || next.platform !== status.platform)
      throw new SummaryError('STALE');
    if (next.unavailableReason === 'LLM_SUMMARY_UNSUPPORTED_REPORT')
      throw new SummaryError(next.unavailableReason);
  }
  async function checkUsage(usage: LlmUsage, accepted: SummaryContext, signal: AbortSignal, recheck = false) {
    setQuotaBlock(null);
    if (
      !usage.available ||
      !usage.integrationEnabled ||
      !usage.quotaEnabled ||
      usage.admission.status === 'unavailable' ||
      !usageMatchesDisclosure(usage, accepted.disclosure)
    )
      throw new SummaryError('LLM_QUOTA_UNAVAILABLE');
    // Lifetime snapshots retain daily counters, but only their server-level reason governs exhaustion.
    const blocked =
      usage.reason === 'exhausted' ||
      usage.reason === 'policy_fault' ||
      (!usage.lifetimeBudget && (usage.user.exhausted || usage.scan.exhausted)) ||
      usage.admission.status === 'insufficient' ||
      usage.admission.status === 'policy_fault';
    if (blocked || recheck) {
      const after = await client.context(status.scanId, signal);
      checkContext(after);
      if (signal.aborted || !current() || contextFence(after) !== contextFence(accepted))
        throw new SummaryError('STALE');
    }

    if (blocked) {
      setQuotaBlock(usage);
      throw new SummaryError('LLM_QUOTA_EXCEEDED');
    }
  }
  function canReadSummary(next: SummaryContext | null) {
    // Explicit capability includes compatible legacy reports; older contexts use the profile fallback.
    return !!next && status.state === 'completed' &&
      (next.summaryResultRead ?? status.profile === PUBLIC_IMAGE_PROFILE);
  }
  async function refresh(intent?: SummaryIntent) {
    if (request.current || !current()) return;
    const controller = new AbortController();
    request.current = controller;
    const version = ++generation.current;
    setOperation('lookup');
    setPhase('context');
    setMissingResult(false);
    setMessage('');
    setQuotaBlock(null);
    setUnsupportedReport(false);
    let timedOut = false;
    const deadline = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 45_000);
    const stopped = new Promise<never>((_, reject) =>
      controller.signal.addEventListener(
        'abort',
        () => reject(new SummaryError(timedOut ? 'TIMEOUT' : 'ABORTED')),
        { once: true },
      ),
    );
    let accepted: SummaryContext | null = null;
    let recovered = false;
    const live = () => generation.current === version && !controller.signal.aborted && current();
    try {
      const next = await Promise.race([
        runReportMetadata(JSON.stringify(['summary-context', status]), controller.signal, (signal) =>
          client.context(status.scanId, signal),
        ),
        stopped,
      ]);
      checkContext(next);
      if (generation.current !== version || controller.signal.aborted || !current()) return;
      if (contextRef.current && contextFence(next) !== contextFence(contextRef.current)) {
        setResult(null);
        setPostFailure(null);
        setQuotaBlock(null);
      }
      contextRef.current = next;
      setContext(next);
      accepted = next;
      const existing = client.existing;
      if (existing && canReadSummary(next)) {
        // Reading an owner's previous result needs no autoSummary opt-in or attempt marker.
        setPhase('recovery');
        const value = await Promise.race([
          runReportMetadata(
            JSON.stringify(['summary-recovery', status, contextFence(next)]),
            controller.signal,
            async (signal) => {
              const reply = await existing(next, signal);
              if (signal.aborted || !client.current()) throw new SummaryError('STALE');
              if (reply === null) return null;
              if (!reply || !matchesSummaryTuple(reply, next)) throw new SummaryError('STALE');
              if (live()) setPhase('verification');
              const evidence = await collectSavedSummarySources(transport, status, reply, signal);
              if (signal.aborted || !client.current()) throw new SummaryError('STALE');
              const after = await client.context(status.scanId, signal);
              checkContext(after);
              if (contextFence(after) !== contextFence(next) || signal.aborted || !client.current())
                throw new SummaryError('STALE');
              return { reply, ...evidence };
            },
          ),
          stopped,
        ]);
        if (!live()) return;
        setMissingResult(value === null);
        if (value) {
          setResult({ ...value, kind: 'saved' });
          setQuotaBlock(null);
          setMessage('');
          recovered = true;
        }
      }
      if (!intent && !recovered && quotaBlock) {
        const usage = await Promise.race([
          runReportMetadata(
            JSON.stringify(['summary-usage', status, contextFence(next)]),
            controller.signal,
            (signal) => createUsageClient().get(next, signal),
          ),
          stopped,
        ]);
        if (!live()) return;
        await Promise.race([checkUsage(usage, next, controller.signal, true), stopped]);
      }
    } catch (error) {
      accepted = null;
      if (generation.current !== version || !current()) return;
      setUnsupportedReport(isUnsupportedSummaryReport(error));
      contextRef.current = null;
      setContext(null);
      setResult(null);
      setPostFailure(null);
      setMessage(summaryFailure(error));
    } finally {
      clearTimeout(deadline);
      controller.abort();
      if (generation.current === version) {
        request.current = null;
        setOperation(null);
      }
    }
    if (
      accepted?.enabled &&
      !recovered &&
      generation.current === version &&
      preferences.authorized &&
      preferences.autoSummary &&
      !allowSummaryAutomation(preferences, accepted)
    ) {
      setMessage(
        isPaidDisclosure(accepted.disclosure)
          ? `Для ${accepted.disclosure.provider} требуется новое согласие на показанные условия. Прежний opt-in не применяется.`
          : 'Условия ИИ-разбора изменились. Проверьте настройки аккаунта.',
      );
    }
    if (
      intent &&
      !recovered &&
      accepted &&
      generation.current === version &&
      allowSummaryAutomation(preferences, accepted) &&
      status.state === 'completed'
    )
      void generate(accepted, intent);
  }
  useEffect(() => {
    const unsubscribePreferences = subscribeReportPreferences(() => {
      if (reportPreferencesCurrent(preferences)) return;
      stop();
      contextRef.current = null;
      setContext(null);
      setUnsupportedReport(false);
      setMessage('Настройки изменились. Разбор остановлен.');
    });
    const unsubscribe = subscribeScanSession(() => {
      stop();
      contextRef.current = null;
      setContext(null);
      setUnsupportedReport(false);
      setMessage('Сессия изменилась. Откройте отчёт заново.');
    });
    // A copied link is a passive saved-result lookup, even on a cache miss.
    void refresh(initialIntent.current);
    // Focus and reconnect never create generation intent or discard a verified cached reply.
    return () => {
      invalidateRequest();
      unsubscribe();
      unsubscribePreferences();
    };
    // The parent keys this panel by session, scan and complete status snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, status.scanId, preferences]);

  async function generate(accepted: SummaryContext, intent: SummaryIntent) {
    if (
      unsupportedReport ||
      status.state !== 'completed' ||
      !accepted?.enabled ||
      !accepted.policyVersion ||
      !accepted.disclosure ||
      request.current ||
      !automationCurrent(accepted)
    )
      return;
    if (!allowSummaryAutomation(preferences, accepted)) {
      setMessage('Условия ИИ-разбора изменились. Проверьте настройки аккаунта.');
      return;
    }
    const controller = new AbortController();
    const version = ++generation.current;
    request.current = controller;

    setOperation('generation');
    setMissingResult(false);
    setPhase('waiting');
    setResult(null);
    setPostFailure(null);
    setQuotaBlock(null);
    setMessage('');
    let timedOut = false;
    const deadline = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 120_000);
    const stopped = new Promise<never>((_, reject) =>
      controller.signal.addEventListener(
        'abort',
        () => reject(new SummaryError(timedOut ? 'TIMEOUT' : 'ABORTED')),
        { once: true },
      ),
    );
    const updatePhase = (next: SummaryPhase) => {
      if (generation.current === version && !controller.signal.aborted && current()) setPhase(next);
    };
    const operation = async () => {
      updatePhase('context');
      const before = await client.context(status.scanId, controller.signal);
      checkContext(before);
      if (contextFence(before) !== contextFence(accepted)) {
        if (generation.current === version && !controller.signal.aborted) {
          contextRef.current = before;
          setContext(before);
        }
        throw new SummaryError('STALE');
      }
      if (controller.signal.aborted || !current() || generation.current !== version)
        throw new SummaryError('STALE');
      const usage = await createUsageClient().get(before, controller.signal);
      if (controller.signal.aborted || !current() || generation.current !== version)
        throw new SummaryError('STALE');
      await checkUsage(usage, before, controller.signal);
      if (!allowSummaryAutomation(preferences, before)) throw new ReportAutomationError('DISCLOSURE');
      if (controller.signal.aborted || !automationCurrent() || generation.current !== version)
        throw new SummaryError('STALE');
      updatePhase('generation');
      const reply = await client.summary(before, controller.signal, intent);
      if (controller.signal.aborted || !current() || generation.current !== version)
        throw new SummaryError('STALE');
      updatePhase('verification');
      const sources = await collectSummarySources(transport, status, controller.signal);
      const verified = verifiedSummarySources(reply, sources);
      if (controller.signal.aborted || !current() || generation.current !== version)
        throw new SummaryError('STALE');
      const after = await client.context(status.scanId, controller.signal);
      checkContext(after);
      if (contextFence(after) !== contextFence(accepted)) {
        if (generation.current === version && !controller.signal.aborted) {
          contextRef.current = after;
          setContext(after);
        }
        throw new SummaryError('STALE');
      }
      if (controller.signal.aborted || !current() || generation.current !== version)
        throw new SummaryError('STALE');
      return { reply, sources: verified, fence: contextFence(before) };
    };
    try {
      const key = reportAutomationKey(
        'summary',
        REPORT_AUTOMATION_REVISION,
        JSON.stringify([
          accepted.scanId,
          accepted.digest,
          accepted.platform,
          accepted.reportVersion,
          accepted.policyVersion,
        ]),
      );
      const value = await Promise.race([
        runReportAutomation(key, controller.signal, operation, intent === 'explicit'),
        stopped,
      ]);
      // A cached reply still needs the exact disclosure and current authorization before publication.
      if (generation.current !== version || controller.signal.aborted || !current()) return;
      if (value.fence !== contextFence(accepted)) throw new SummaryError('STALE');
      updatePhase('verification');
      const after = await Promise.race([
        runReportMetadata(JSON.stringify(['summary-context', status]), controller.signal, (signal) =>
          client.context(status.scanId, signal),
        ),
        stopped,
      ]);
      checkContext(after);
      if (contextFence(after) !== contextFence(accepted)) throw new SummaryError('STALE');
      if (!allowSummaryAutomation(preferences, after)) throw new ReportAutomationError('DISCLOSURE');
      if (generation.current === version && !controller.signal.aborted && automationCurrent())
        setResult({ ...value, kind: 'generated' });
    } catch (error) {
      if (generation.current === version && current()) {
        setUnsupportedReport(isUnsupportedSummaryReport(error));
        setPostFailure(error instanceof SummaryError ? (error.diagnostic ?? null) : null);
        setMessage(
          error instanceof ReportAutomationError
            ? error.code === 'DISCLOSURE'
              ? 'Условия ИИ-разбора изменились. Проверьте настройки аккаунта.'
              : 'Не удалось подготовить разбор. Отчёт сканеров доступен; можно повторить вручную.'
            : summaryFailure(error),
        );
      }
    } finally {
      clearTimeout(deadline);
      controller.abort();
      if (generation.current === version) {
        request.current = null;
        setOperation(null);
      }
    }
  }
  function enableAutomation({ currentTarget: button }: MouseEvent<HTMLButtonElement>) {
    const accepted = contextRef.current;
    if (
      !optInAvailable ||
      pending ||
      unsupportedReport ||
      !current() ||
      !accepted?.enabled ||
      !(isPaidDisclosure(accepted.disclosure) || allowAutomationDisclosure(accepted.disclosure, 'summary'))
    )
      return;
    checkContext(accepted);
    void onEnableAutomation(accepted, button.ownerDocument.activeElement === button);
  }

  const disclosure = context?.disclosure;
  const paidDisclosure = isPaidDisclosure(disclosure) ? disclosure : null;
  const freeDisclosure = disclosure?.provider === 'OpenRouter' && allowAutomationDisclosure(disclosure, 'summary')
    ? disclosure
    : null;
  const showConsent = !authorized && !result && !unsupportedReport && status.state === 'completed' &&
    !!context?.enabled && !!(paidDisclosure || freeDisclosure);
  const showSavedCheck = !!client.existing && canReadSummary(context);
  const capacityFailure = message instanceof SummaryError && message.code === 'LLM_HISTORY_CAPACITY' ? message : null;
  const failureMessage = capacityFailure
    ? 'Хранилище ИИ-разборов заполнено. Находки сканеров доступны.'
    : typeof message === 'string' ? message : summaryErrorMessage(message);
  const failure = unsupportedReport
    ? 'ИИ-разбор недоступен для этого формата отчёта. Исходные результаты доступны в разделе «Находки и исправления».'
    : optInFailed
      ? 'Не удалось сохранить настройку. Авторазбор не включён.'
      : failureMessage ||
        (status.state !== 'completed'
          ? 'ИИ-разбор доступен только для полностью завершённой проверки. Сохранённые находки доступны в отчёте.'
          : context && !context.enabled
            ? 'ИИ-разбор сейчас недоступен. Отчёт сканеров доступен.'
            : '');
  const paragraphs =
    result?.reply.hypotheses.map((paragraph, index) => {
      const sources = result.sources.filter((source) => paragraph.citations.includes(source.findingId));
      return {
        number: index + 1,
        id: summaryParagraphId(index + 1),
        text: clarifyCitedPackageNames(paragraph.text, sources.map((source) => source.finding)),
        sources,
      };
    }) ?? [];
  const sourcedParagraphs = paragraphs.filter((paragraph) => paragraph.sources.length > 0);

  return (
    <section
      ref={panel}
      className="scan-a1__ai scan-summary-panel"
      data-state={pending ? 'loading' : result ? 'result' : failure ? 'error' : 'empty'}
      aria-labelledby="scan-a1-ai"
      aria-busy={pending}
    >
      <header className="scan-summary-panel__header">
        <div className="scan-summary-panel__identity">
          <Sparkles className="scan-summary-panel__mark" size={20} aria-hidden="true" />
          <h3 ref={heading} id="scan-a1-ai" tabIndex={-1}>
            Объяснение ИИ
          </h3>
          {result ? (
            <div className="scan-summary-ready" role="status">
              <CheckCircle2 size={16} aria-hidden="true" /> ИИ-разбор готов
            </div>
          ) : null}
        </div>
        <p className="scan-summary-panel__lead">
          Разбор ИИ — не заключение о безопасности. Сверяйте выводы с отчётом сканеров.
        </p>
      </header>
      {result ? (
        <nav className="scan-summary-panel__contents" aria-labelledby={contentsLabelId}>
          <h4 id={contentsLabelId}>Содержание</h4>
          <a href={`#${summaryContextId}`} onClick={jumpToSummarySection}>
            {contextTitle}
          </a>
          {paragraphs.length > 0 ? (
            <div className="scan-summary-panel__contents-row">
              <span>Абзацы объяснения</span>
              <ul role="list" aria-label="Абзацы объяснения">
                {paragraphs.map(({ id, number }) => (
                  <li key={id}>
                    <a href={`#${id}`} aria-label={`К абзацу ${number}`} onClick={jumpToSummarySection}>
                      {number}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {sourcedParagraphs.length > 0 ? (
            <div className="scan-summary-panel__contents-row">
              <span>Источники по абзацам</span>
              <ul role="list" aria-label="Источники по абзацам">
                {sourcedParagraphs.map(({ id, number }) => (
                  <li key={id}>
                    <a
                      href={`#${summarySourcesId(number)}`}
                      aria-label={`К источникам абзаца ${number}`}
                      onClick={jumpToSummarySection}
                    >
                      {number}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </nav>
      ) : null}
      {paidDisclosure && operation !== 'lookup' && !capacityFailure ? (
        <div className="scan-summary-panel__terms" id="scan-summary-provider-terms">
          <OpenAiDisclosure disclosure={paidDisclosure} />
          <p className="scan-summary-panel__limits">
            Запросы к провайдеру платные; расчёт расходов — оценка, не счёт.
            {paidDisclosure.provider === 'ModuleAPI' ? ' Тариф провайдера не подтверждён.' : null}
          </p>
        </div>
      ) : null}

      {missingResult && !pending && !result && !failure ? (
        <div className="scan-summary-panel__empty">
          <p role="status">Сохранённого ИИ-разбора пока нет. Смотрите «Находки и исправления».</p>
          <div className="scan-summary-panel__actions">
            <button
              ref={trackAction}
              className="scan-button scan-button--secondary"
              type="button"
              disabled={!current()}
              onClick={() => void refresh()}
            >
              Проверить сохранённый разбор
            </button>
            {authorized ? (
              <Button
                type="button"
                disabled={!current() || !context?.enabled}
                aria-describedby={paidDisclosure ? 'scan-summary-provider-terms' : undefined}
                onClick={() => void refresh('explicit')}
              >
                Создать ИИ-разбор
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {showConsent && !pending ? (
        <div className="scan-summary-panel__consent">
          {freeDisclosure ? (
            <div className="scan-summary-panel__terms" id="scan-summary-provider-terms">
              <h4>{freeDisclosure.provider} → {freeDisclosure.providers.join(', ')} · {freeDisclosure.model}</h4>
              <p>
                Провайдеру передаются очищенные находки и покрытие проверок
                {freeDisclosure.data === REMEDIATION_SCANNER_DISCLOSURE
                  ? ', имена пакетов, установленные и сообщённые исправленные версии'
                  : ''}. Без исходных свидетельств и ключей.
              </p>
              <p>
                Тариф запроса у провайдера — $0. Запрет обучения заявлен, но хранение возможно.
                Согласие относится только к указанным провайдеру и условиям.
              </p>
            </div>
          ) : null}
          <p id="scan-summary-send-help">
            Включение разрешает авторазбор только для показанных {paidDisclosure?.provider ?? 'OpenRouter'} и
            условий, в том числе для следующих проверок. Его можно отключить в <a href="/account">настройках аккаунта</a>.
          </p>
          {!quotaBlock ? (
            <p className="scan-summary-panel__limits">
              <a href="/account#account-ai-limits">Лимиты ИИ — в аккаунте</a>
            </p>
          ) : null}
          <Button
            type="button"
            aria-describedby="scan-summary-provider-terms scan-summary-send-help"
            disabled={!optInAvailable || pending || !current()}
            onClick={enableAutomation}
          >
            {paidDisclosure ? `Включить авторазбор ${paidDisclosure.provider}` : 'Включить авторазбор'}
          </Button>
        </div>
      ) : null}
      {pending ? (
        <div className="scan-summary-panel__pending">
          <SummaryProgress phase={phase} lookup={operation === 'lookup'} />
          <button
            ref={trackAction}
            className="scan-button scan-button--secondary"
            type="button"
            onClick={() => {
              stop();
              setMessage('Разбор отменён. Передача данных уже могла начаться.');
            }}
          >
            Отменить разбор
          </button>
        </div>
      ) : null}

      {failure && !pending && !result ? (
        <div className="scan-summary-panel__failure" data-capacity={!!capacityFailure || undefined}>
          <Alert role="alert" tone="warning">
            {failure}
          </Alert>
          {!capacityFailure && !quotaBlock && !unsupportedReport && (showSavedCheck || postFailure) ? (
            <p id="scan-summary-retry-help">
              {showSavedCheck ? 'Сначала проверьте сохранённый разбор: эта проверка не отправляет запрос провайдеру. ' : null}
              Кнопка «Повторить разбор» может отправить новый запрос.{' '}
              {postFailure?.providerStatus === 429
                ? 'Отсутствие сохранённого разбора не объясняет отказ провайдера на POST.'
                : postFailure ? 'Предыдущий запрос уже мог быть обработан.' : null}
            </p>
          ) : null}
          {capacityFailure ? (
            client.existing ? (
              <div className="scan-summary-panel__actions">
                <button ref={trackAction} className="scan-button scan-button--secondary" type="button" disabled={!current()} onClick={() => void refresh()}>
                  Проверить сохранённый разбор
                </button>
              </div>
            ) : null
          ) : quotaBlock && current() ? (
            <>
              <p>
                <a href="/account#account-ai-limits">Лимиты ИИ — в аккаунте</a>
              </p>
              <button
                ref={trackAction}
                className="scan-button scan-button--primary"
                type="button"
                disabled={!current()}
                onClick={() => void refresh()}
              >
                Проверить доступность и сохранённый разбор
              </button>
            </>
          ) : !unsupportedReport ? (
            <div className="scan-summary-panel__actions">
              {showSavedCheck ? (
                <button
                  ref={trackSavedCheck}
                  className="scan-button scan-button--secondary"
                  type="button"
                  disabled={!current()}
                  onClick={() => void refresh()}
                >
                  Проверить сохранённый разбор
                </button>
              ) : null}
              <button
                ref={trackAction}
                className="scan-button scan-button--primary"
                type="button"
                disabled={!current()}
                aria-describedby={showSavedCheck || postFailure ? 'scan-summary-retry-help' : undefined}
                onClick={() => void refresh('explicit')}
              >
                Повторить разбор
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {(postFailure || capacityFailure) && !pending && !result && current() ? (
        <details className="scan-summary-panel__diagnostics">
          <summary>Технические сведения запроса summary</summary>
          {postFailure ? <p>Ответ на POST /llm/summary: HTTP {postFailure.httpStatus}</p> : null}
          {postFailure?.errorCode || capacityFailure ? <p>Код сервера: {postFailure?.errorCode ?? capacityFailure?.code}</p> : null}
          {capacityFailure ? <p>{summaryErrorMessage(capacityFailure)}</p> : null}
          {postFailure?.providerStatus !== undefined ? (
            <p>HTTP провайдера: {postFailure.providerStatus}</p>
          ) : null}
          {postFailure?.providerErrorCode ? <p>Код провайдера: {postFailure.providerErrorCode}</p> : null}
          {postFailure?.providerErrorParam ? <p>Параметр запроса: {postFailure.providerErrorParam}</p> : null}
          {postFailure?.phase && postFailure.reason ? (
            <p>
              Этап и причина: {postFailure.phase} / {postFailure.reason}
            </p>
          ) : null}
          {postFailure ? <p>
            Проверенный результат не получен. Запрос уже мог быть обработан. Браузер не повторяет POST
            автоматически. Для ModuleAPI сервер может выполнить одну автоматическую попытку исправления
            формата только при content / invalid_json, но не при HTTP-ошибках (включая 429), сетевых или
            других сбоях. Эти сведения не подтверждают, была ли такая попытка. Проверка сохранённого разбора
            через GET не восстанавливает причину этой ошибки.
          </p> : null}
          {capacityFailure && authorized && context?.enabled ? (
            <div className="scan-summary-panel__capacity-retry">
              <p id="scan-summary-capacity-retry-help">
                Кнопка «Повторить разбор» может отправить новый запрос. Предыдущий запрос уже мог быть обработан.
              </p>
              {paidDisclosure ? (
                <div id="scan-summary-provider-terms"><OpenAiDisclosure disclosure={paidDisclosure} /></div>
              ) : null}
              <button
                ref={trackSavedCheck}
                className="scan-button scan-button--secondary"
                type="button"
                aria-describedby={paidDisclosure ? 'scan-summary-capacity-retry-help scan-summary-provider-terms' : 'scan-summary-capacity-retry-help'}
                onClick={() => void refresh('explicit')}
              >
                Повторить разбор
              </button>
            </div>
          ) : null}
        </details>
      ) : null}

      {result ? (
        <div className="scan-summary-panel__result" aria-label="ИИ-разбор отчёта">
          <div className="scan-summary-panel__context" aria-label="Объём контекста модели">
            <h4 id={summaryContextId} tabIndex={-1} className="scan-summary-panel__jump-target">
              <FileText size={18} aria-hidden="true" /> {contextTitle}
            </h4>
            {result.reply.contextSelection ? (
              <>
                <p>
                  Модель получила {result.reply.contextSelection.selectedFindings} из{' '}
                  {result.reply.contextSelection.totalFindings} находок;{' '}
                  {result.reply.contextSelection.omittedFindings} не включены в контекст.
                </p>
                <p>
                  Включаются все критические находки (в том числе с критической оценкой отдельного источника)
                  и находки с неизвестной опасностью; остальные отбираются по уровню опасности в пределах
                  объёма контекста. Это отбор для объяснения, а не удаление находок из отчёта.
                </p>
                <p>
                  {result.reply.contextSelection.omittedFindings > 0
                    ? 'Не включённые находки тоже требуют проверки.'
                    : 'Полный контекст не означает, что все проверки поддерживаются.'}
                </p>
              </>
            ) : (
              <p>
                Объём контекста модели неизвестен: в этом сохранённом разборе нет данных об отборе находок.
                Полнота охвата не подтверждена; число цитат не равно числу переданных модели находок.
              </p>
            )}
            <p>
              <ReportSourceLink
                category="all"
                onNavigate={
                  onNavigateSource
                    ? (category) => current() && !pending && onNavigateSource(category)
                    : undefined
                }
                disabled={pending}
              >
                Полный отчёт сканеров · находки и исправления
              </ReportSourceLink>{' '}
              — проверьте все категории и страницы. Объём контекста не зависит от текущего фильтра или
              страницы.
            </p>
          </div>
          <details
            className="scan-summary-explanation"
            onToggle={(event) => {
              if (event.currentTarget.open) return;
              delete event.currentTarget.dataset.contentsJump;
              if (verification.active) verification.close();
            }}
          >
            <summary ref={explanationToggle}>
              Прочитать объяснение и проверить его источники
              <ChevronDown size={20} aria-hidden="true" />
            </summary>
            {paragraphs.map(({ id, number, text, sources }) => (
              <div className="scan-summary-panel__recommendation" key={id}>
                <h4
                  id={id}
                  tabIndex={-1}
                  className="scan-summary-panel__paragraph-heading scan-summary-panel__jump-target"
                >
                  <span>{String(number).padStart(2, '0')}</span> Абзац объяснения
                </h4>
                <p className="scan-summary-panel__prose">{text}</p>
                {sources.length > 0 ? (
                  <div className="scan-summary-panel__sources" aria-label={`Источники абзаца ${number}`}>
                    <h5
                      id={summarySourcesId(number)}
                      tabIndex={-1}
                      className="scan-summary-panel__sources-label scan-summary-panel__jump-target"
                    >
                      На чём основан абзац {number} · находок: {sources.length}
                    </h5>
                    <ul>
                      {sources.map((source) => (
                        <li key={source.findingId}>
                          <ReportRemediation
                            presentation="summary"
                            source={source}
                            onNavigate={
                              onNavigateSource
                                ? (category) => current() && !pending && onNavigateSource(category)
                                : undefined
                            }
                            disabled={pending}
                          />
                          {savedResult?.citedCves.has(source.findingId) ? (
                            <SummarySourceCheck
                              source={source}
                              paragraph={number}
                              verification={verification}
                              buttonRef={trackSavedCheck}
                            />
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ))}
          </details>
        </div>
      ) : null}
    </section>
  );
}

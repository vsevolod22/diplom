import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from 'react';
import {
  REPORT_AUTOMATION_REVISION,
  persistReportPreferences,
  readReportPreferences,
  retryReportPreferences,
  saveReportPreferences,
  openAiSummaryConsentSchema,
  moduleApiSummaryConsentSchema,
  subscribeReportPreferences,
  useReportPreferences,
  useReportPreferencesSyncStatus,
} from '@/shared/api/preferences/reportPreferences';
import { isPaidDisclosure } from '@/shared/api/scans/llmPublicContract';
import type { ReportSourceNavigate } from '@/features/report-sources/navigation';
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
import { CheckCircle2, Sparkles } from 'lucide-react';
import { scanSession, scanSessionKey, subscribeScanSession } from '@/shared/api/auth/scanSession';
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
import { Button } from '@/shared/ui/actions/Button';

import { summaryFragmentId } from '../../model/summaryFragment';
import { useSummaryErrorToast } from '../../model/useSummaryErrorToast';
import { collectSavedSummarySources, type SavedSummaryEvidence } from '../../model/summarySourceEvidence';
import { useSummarySourceCheck } from '../../model/useSummarySourceCheck';
import { PaidSummaryTerms } from '../PaidProviderDisclosure/PaidProviderDisclosure';
import { SummaryConsent } from '../SummaryConsent/SummaryConsent';
import { SummaryDiagnostics } from '../SummaryDiagnostics/SummaryDiagnostics';
import { SummaryProgress, type SummaryPhase } from '../SummaryProgress/SummaryProgress';
import {
  buildSummaryParagraphs,
  SummaryContents,
  SummaryExplanation,
  SummaryResultContext,
} from '../SummaryResult/SummaryResult';
import { SummarySourceCheck } from '../SummarySourceCheck/SummarySourceCheck';
import './scan-summary-panel.css';

type Props = {
  status: ScanStatus;
  transport: ScanTransport;
  client?: SummaryClient;
  reportLocation?: { hash: string };
  onJumpToSection?: (hash: string) => void;
  onNavigateSource?: ReportSourceNavigate;
  visible?: boolean;
};

function summaryFailure(error: unknown): SummaryError | string {
  if (error instanceof SummaryError) {
    return error;
  }

  if (error instanceof UsageError) {
    return new SummaryError('LLM_QUOTA_UNAVAILABLE');
  }

  return summaryErrorMessage(error);
}

export function ScanSummaryPanel(props: Props) {
  const session = useSyncExternalStore(subscribeScanSession, scanSessionKey, scanSessionKey);
  const preferences = useReportPreferences();
  const syncStatus = useReportPreferencesSyncStatus();
  const optInAvailable = syncStatus === 'ready' || syncStatus === 'standalone';
  const owner = scanSession();
  const scope = JSON.stringify([session, props.status]);
  // Only the first successful load or an explicit opt-in can start automation.
  // Retrying a failed read and syncing another tab's settings are passive.
  const [readOnlyScope, setReadOnlyScope] = useState<string | null>(null);
  useEffect(() => {
    if (syncStatus === 'ready' || syncStatus === 'error') {
      setReadOnlyScope(scope);
    }
  }, [scope, syncStatus]);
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
    if (
      !optInAvailable ||
      !reportPreferencesCurrent(preferences) ||
      !context.enabled ||
      !context.policyVersion
    ) {
      return;
    }

    const grant = { version: 1, policyVersion: context.policyVersion, disclosure: context.disclosure };
    const paid =
      context.disclosure?.provider === 'OpenAI' ? openAiSummaryConsentSchema.safeParse(grant) : null;
    const moduleApi =
      context.disclosure?.provider === 'ModuleAPI' ? moduleApiSummaryConsentSchema.safeParse(grant) : null;

    if (paid && !paid.success) {
      return;
    }

    if (moduleApi && !moduleApi.success) {
      return;
    }

    if (!paid && !moduleApi && !allowAutomationDisclosure(context.disclosure, 'summary')) {
      return;
    }

    const input = {
      language: preferences.language,
      autoSummary: true,
      ...(paid?.success ? { openAiSummaryConsent: paid.data } : {}),
      ...(moduleApi?.success ? { moduleApiSummaryConsent: moduleApi.data } : {}),
    };
    setReadOnlyScope(null);
    const saved =
      syncStatus === 'standalone'
        ? saveReportPreferences(input, owner)
        : await persistReportPreferences(input, owner);

    if (scanSessionKey() !== session) {
      return;
    }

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
      preferencesFailed={syncStatus === 'error'}
      readOnlyLookup={readOnlyScope === scope}
      optInFailed={
        saveOutcome?.scope === scope && saveOutcome.preferences === preferences && saveOutcome.failed
      }
    />
  );
}

function jumpToSummarySection(event: MouseEvent<HTMLAnchorElement>, onJump?: Props['onJumpToSection']) {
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

  const link = event.currentTarget;
  const id = summaryFragmentId(link.hash);
  const target = id ? link.ownerDocument.getElementById(id) : null;

  if (!target) {
    return;
  }

  event.preventDefault();
  revealSummarySection(target, true);
  onJump?.(link.hash);
}

function revealSummarySection(target: HTMLElement, focus: boolean) {
  const details = target.closest<HTMLDetailsElement>('.scan-summary-explanation');

  if (details) {
    // Also interrupt a manual reveal in progress so the jump lands at the final position.
    details.dataset.contentsJump = '';
    details.open = true;
  }

  if (focus) {
    target.focus({ preventScroll: true });
  }

  target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}

function SummaryScope({
  status,
  transport,
  client: providedClient,
  reportLocation,
  onJumpToSection,
  onNavigateSource,
  visible = true,
  preferences,
  onEnableAutomation,
  takeOptInFocus,
  optInAvailable,
  optInFailed,
  preferencesFailed,
  readOnlyLookup,
}: Props & {
  preferences: ReturnType<typeof useReportPreferences>;
  onEnableAutomation: (context: SummaryContext, focused: boolean) => Promise<void>;
  takeOptInFocus: () => boolean;
  optInAvailable: boolean;
  optInFailed: boolean;
  preferencesFailed: boolean;
  readOnlyLookup: boolean;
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

  const [operation, setOperation] = useState<'lookup' | 'generation' | null>(() =>
    current() ? 'lookup' : null,
  );
  const pending = operation !== null;
  const [phase, setPhase] = useState<SummaryPhase>('context');
  const [message, setMessage] = useState<string | SummaryError>('');
  const [postFailure, setPostFailure] = useState<{ diagnostic?: SummaryFailureDiagnostic } | null>(null);
  const [quotaBlock, setQuotaBlock] = useState<Extract<LlmUsage, { available: true }> | null>(null);
  const [unsupportedReport, setUnsupportedReport] = useState(false);
  const [missingResultContext, setMissingResultContext] = useState<SummaryContext | null>(null);
  const missingResult = missingResultContext !== null && missingResultContext === context;
  const [result, setResult] = useState<
    | ({ sources: SummarySource[] } & (
        | ({ kind: 'saved' } & SavedSummaryEvidence)
        | { kind: 'generated'; reply: SummaryReply }
      ))
    | null
  >(null);
  const savedResult = result?.kind === 'saved' && !pending ? result : null;
  const verification = useSummarySourceCheck(status, transport, client, context, savedResult);
  const request = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const contextRef = useRef<SummaryContext | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLElement>(null);
  const contentsLabelId = useId();
  const initialIntent = useRef<SummaryIntent | undefined>(
    readOnlyLookup || summaryFragmentId(reportLocation?.hash ?? '') ? undefined : 'automatic',
  );
  const resultReady = !!result && !pending;
  // Depend on location identity so revisiting the same hash reveals the target again.
  useEffect(() => {
    const id = summaryFragmentId(reportLocation?.hash ?? '');
    const section = panel.current;

    if (!id || !resultReady || !section || section.closest('[hidden], [inert]')) {
      return;
    }

    const target = section.ownerDocument.getElementById(id);

    if (target && section.contains(target)) {
      revealSummarySection(target, false);
    }
  }, [reportLocation, resultReady]);
  const explanationToggle = useRef<HTMLElement>(null);
  const retryOrCancel = useRef<HTMLButtonElement | null>(null);
  const restoreActionFocus = useRef(false);
  const trackAction = useCallback((button: HTMLButtonElement | null) => {
    if (!button) {
      return;
    }

    retryOrCancel.current = button;

    return () => {
      // Check focus before React removes the old control and the browser resets it to the body.
      if (button.ownerDocument.activeElement === button) {
        restoreActionFocus.current = true;
      }

      retryOrCancel.current = null;
    };
  }, []);
  const trackSavedCheck = useCallback((button: HTMLButtonElement | null) => {
    if (!button) {
      return;
    }

    return () => {
      if (button.ownerDocument.activeElement === button) {
        restoreActionFocus.current = true;
      }
    };
  }, []);

  useLayoutEffect(() => {
    const restoreOptInFocus = pending && takeOptInFocus();

    if (!restoreActionFocus.current && !restoreOptInFocus) {
      return;
    }

    restoreActionFocus.current = false;
    const doc = heading.current?.ownerDocument;

    if (!doc || doc.activeElement !== doc.body) {
      return;
    }

    const action = retryOrCancel.current;
    const target = action && !action.disabled ? action : (explanationToggle.current ?? heading.current);
    target?.focus();
  });

  const authorized = !!context && allowSummaryAutomation(preferences, context);
  const usageUnknown = message instanceof SummaryError && message.code === 'LLM_QUOTA_UNAVAILABLE';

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
    if (next.scanId !== status.scanId || next.digest !== status.digest || next.platform !== status.platform) {
      throw new SummaryError('STALE');
    }

    if (next.unavailableReason === 'LLM_SUMMARY_UNSUPPORTED_REPORT') {
      throw new SummaryError(next.unavailableReason);
    }
  }

  async function checkUsage(usage: LlmUsage, accepted: SummaryContext, signal: AbortSignal, recheck = false) {
    setQuotaBlock(null);

    if (
      !usage.available ||
      !usage.integrationEnabled ||
      !usage.quotaEnabled ||
      usage.admission.status === 'unavailable' ||
      !usageMatchesDisclosure(usage, accepted.disclosure)
    ) {
      throw new SummaryError('LLM_QUOTA_UNAVAILABLE');
    }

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

      if (signal.aborted || !current() || contextFence(after) !== contextFence(accepted)) {
        throw new SummaryError('STALE');
      }
    }

    if (blocked) {
      setQuotaBlock(usage);
      throw new SummaryError('LLM_QUOTA_EXCEEDED');
    }
  }

  function canReadSummary(next: SummaryContext | null) {
    // Explicit capability includes compatible legacy reports; older contexts use the profile fallback.
    return (
      !!next &&
      status.state === 'completed' &&
      (next.summaryResultRead ?? status.profile === PUBLIC_IMAGE_PROFILE)
    );
  }

  async function refresh(intent?: SummaryIntent, recoveringFailure = false) {
    if (request.current || !current()) {
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    const version = ++generation.current;
    setOperation('lookup');
    setPhase('context');
    setMissingResultContext(null);

    if (!recoveringFailure) {
      setMessage('');
    }

    setQuotaBlock(null);
    setUnsupportedReport(false);
    let timedOut = false;
    const deadline = setTimeout(
      () => {
        timedOut = true;
        controller.abort();
      },
      recoveringFailure ? 10_000 : 45_000,
    );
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

      if (generation.current !== version || controller.signal.aborted || !current()) {
        return;
      }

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

              if (signal.aborted || !client.current()) {
                throw new SummaryError('STALE');
              }

              if (reply === null) {
                return null;
              }

              if (!reply || !matchesSummaryTuple(reply, next)) {
                throw new SummaryError('STALE');
              }

              if (live()) {
                setPhase('verification');
              }

              const evidence = await collectSavedSummarySources(transport, status, reply, signal);

              if (signal.aborted || !client.current()) {
                throw new SummaryError('STALE');
              }

              const after = await client.context(status.scanId, signal);
              checkContext(after);

              if (contextFence(after) !== contextFence(next) || signal.aborted || !client.current()) {
                throw new SummaryError('STALE');
              }

              return { reply, ...evidence };
            },
          ),
          stopped,
        ]);

        if (!live()) {
          return;
        }

        if (value === null) {
          setMissingResultContext(next);
        } else {
          setResult({ ...value, kind: 'saved' });
          setQuotaBlock(null);
          setMessage('');
          recovered = true;
        }
      }

      if (!intent && !recovered && (quotaBlock || usageUnknown)) {
        const usage = await Promise.race([
          runReportMetadata(
            JSON.stringify(['summary-usage', status, contextFence(next)]),
            controller.signal,
            (signal) => createUsageClient().get(next, signal),
          ),
          stopped,
        ]);

        if (!live()) {
          return;
        }

        await Promise.race([checkUsage(usage, next, controller.signal, true), stopped]);
      }
    } catch (error) {
      accepted = null;

      if (generation.current !== version || !current()) {
        return;
      }

      setUnsupportedReport(isUnsupportedSummaryReport(error));
      contextRef.current = null;
      setContext(null);
      setResult(null);

      if (!recoveringFailure) {
        setPostFailure(null);
        setMessage(
          error instanceof SummaryError && error.code === 'TIMEOUT'
            ? 'Проверка условий не завершилась. Запрос провайдеру не отправлен.'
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
          ? `Для ${accepted.disclosure.provider} требуется новое согласие.`
          : summaryErrorMessage(new SummaryError('LLM_STALE_POLICY')),
      );
    }

    if (
      intent &&
      !recovered &&
      accepted &&
      generation.current === version &&
      allowSummaryAutomation(preferences, accepted) &&
      status.state === 'completed'
    ) {
      void generate(accepted, intent);
    }
  }

  useEffect(() => {
    const unsubscribePreferences = subscribeReportPreferences(() => {
      if (reportPreferencesCurrent(preferences)) {
        return;
      }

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
    ) {
      return;
    }

    const controller = new AbortController();
    const version = ++generation.current;
    request.current = controller;

    setOperation('generation');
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
      if (generation.current === version && !controller.signal.aborted && current()) {
        setPhase(next);
      }
    };
    let postStarted = false;
    let recoverAfterFailure = false;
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

      if (controller.signal.aborted || !current() || generation.current !== version) {
        throw new SummaryError('STALE');
      }

      const usage = await createUsageClient().get(before, controller.signal);

      if (controller.signal.aborted || !current() || generation.current !== version) {
        throw new SummaryError('STALE');
      }

      await checkUsage(usage, before, controller.signal);

      if (!allowSummaryAutomation(preferences, before)) {
        throw new ReportAutomationError('DISCLOSURE');
      }

      if (controller.signal.aborted || !automationCurrent() || generation.current !== version) {
        throw new SummaryError('STALE');
      }

      updatePhase('generation');
      // The submission may save a result even if its response is lost.
      setMissingResultContext(null);
      postStarted = true;
      const reply = await client.summary(before, controller.signal, intent);

      if (controller.signal.aborted || !current() || generation.current !== version) {
        throw new SummaryError('STALE');
      }

      updatePhase('verification');
      const sources = await collectSummarySources(transport, status, controller.signal);
      const verified = verifiedSummarySources(reply, sources);

      if (controller.signal.aborted || !current() || generation.current !== version) {
        throw new SummaryError('STALE');
      }

      const after = await client.context(status.scanId, controller.signal);
      checkContext(after);

      if (contextFence(after) !== contextFence(accepted)) {
        if (generation.current === version && !controller.signal.aborted) {
          contextRef.current = after;
          setContext(after);
        }

        throw new SummaryError('STALE');
      }

      if (controller.signal.aborted || !current() || generation.current !== version) {
        throw new SummaryError('STALE');
      }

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
      if (generation.current !== version || controller.signal.aborted || !current()) {
        return;
      }

      if (value.fence !== contextFence(accepted)) {
        throw new SummaryError('STALE');
      }

      updatePhase('verification');
      const after = await Promise.race([
        runReportMetadata(JSON.stringify(['summary-context', status]), controller.signal, (signal) =>
          client.context(status.scanId, signal),
        ),
        stopped,
      ]);
      checkContext(after);

      if (contextFence(after) !== contextFence(accepted)) {
        throw new SummaryError('STALE');
      }

      if (!allowSummaryAutomation(preferences, after)) {
        throw new ReportAutomationError('DISCLOSURE');
      }

      if (generation.current === version && !controller.signal.aborted && automationCurrent()) {
        setResult({ ...value, kind: 'generated' });
      }
    } catch (error) {
      if (generation.current === version && current()) {
        setUnsupportedReport(isUnsupportedSummaryReport(error));
        const diagnostic = error instanceof SummaryError ? error.diagnostic : undefined;
        setPostFailure(postStarted || diagnostic ? { diagnostic } : null);
        setMessage(
          error instanceof ReportAutomationError
            ? error.code === 'DISCLOSURE'
              ? summaryErrorMessage(new SummaryError('LLM_STALE_POLICY'))
              : 'Не удалось подготовить разбор.'
            : summaryFailure(error),
        );
        recoverAfterFailure =
          postStarted &&
          !!client.existing &&
          canReadSummary(accepted) &&
          (error instanceof TypeError ||
            (error instanceof SummaryError &&
              ['TIMEOUT', 'LLM_REQUEST_ABORTED', 'LLM_PROVIDER_TIMEOUT', 'LLM_HISTORY_CONFLICT'].includes(
                error.code,
              )));
      }
    } finally {
      clearTimeout(deadline);
      controller.abort();

      if (generation.current === version) {
        request.current = null;
        setOperation(null);
      }
    }

    // A lost response can leave a completed result. This check never carries generation intent.
    if (recoverAfterFailure) {
      void refresh(undefined, true);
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
    ) {
      return;
    }

    checkContext(accepted);
    void onEnableAutomation(accepted, button.ownerDocument.activeElement === button);
  }

  const disclosure = context?.disclosure;
  const paidDisclosure = isPaidDisclosure(disclosure) ? disclosure : null;
  const freeDisclosure =
    disclosure?.provider === 'OpenRouter' && allowAutomationDisclosure(disclosure, 'summary')
      ? disclosure
      : null;
  const showConsent =
    !authorized &&
    !result &&
    !unsupportedReport &&
    status.state === 'completed' &&
    !!context?.enabled &&
    !!(paidDisclosure || freeDisclosure);
  const canCheckSaved = !missingResult && !!client.existing && canReadSummary(context);
  const canRetryGeneration =
    status.state === 'completed' &&
    authorized &&
    !usageUnknown &&
    !(
      message instanceof SummaryError &&
      ['STALE', 'LLM_STALE_POLICY', 'LLM_STALE_REPORT', 'LLM_CONFIGURATION_UNAVAILABLE', 'SESSION'].includes(
        message.code,
      )
    );
  const capacityFailure =
    message instanceof SummaryError && message.code === 'LLM_HISTORY_CAPACITY' ? message : null;
  const cancellation =
    message instanceof SummaryError && message.code === 'LOOKUP_CANCELLED'
      ? 'Поиск остановлен. Проверка не отправила запрос провайдеру.'
      : message instanceof SummaryError && message.code === 'WAIT_CANCELLED'
        ? 'Ожидание остановлено. Запрос уже мог быть отправлен.'
        : '';
  const failureMessage = typeof message === 'string' ? message : summaryErrorMessage(message);
  const unavailable = unsupportedReport
    ? summaryErrorMessage(new SummaryError('LLM_SUMMARY_UNSUPPORTED_REPORT'))
    : status.state !== 'completed'
      ? 'Для ИИ-разбора нужна полностью завершённая проверка.'
      : context && !context.enabled
        ? 'ИИ-разбор сейчас недоступен.'
        : '';
  const errorMessage = optInFailed ? 'Не удалось сохранить настройку авторазбора.' : failureMessage;
  const failure = cancellation || unavailable || errorMessage;
  const alert = !pending && !result && current() && !cancellation && !unavailable ? errorMessage : null;
  useSummaryErrorToast(alert, visible);
  useSummaryErrorToast(
    preferencesFailed && !result ? 'Не удалось загрузить настройки отчётов.' : null,
    visible,
  );
  const paragraphs = result ? buildSummaryParagraphs(result.reply.hypotheses, result.sources) : [];
  const navigateResultSource: ReportSourceNavigate | undefined = onNavigateSource
    ? (category) => current() && !pending && onNavigateSource(category)
    : undefined;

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
      </header>
      {preferencesFailed && !result ? (
        <div className="scan-summary-panel__actions">
          <Button ref={trackSavedCheck} type="button" variant="secondary" onClick={retryReportPreferences}>
            Загрузить настройки
          </Button>
        </div>
      ) : null}
      {optInAvailable && !pending && !result && !preferences.autoSummary ? (
        <p>
          Авторазбор выключен. Для будущих отчётов его можно включить в{' '}
          <a href="/account#report-preferences-summary">настройках отчётов</a>.
        </p>
      ) : null}
      {result ? (
        <SummaryContents
          labelId={contentsLabelId}
          entries={paragraphs.map(({ id, number, sources }) => ({
            id,
            number,
            hasSources: sources.length > 0,
          }))}
          onJump={(event) => jumpToSummarySection(event, onJumpToSection)}
        />
      ) : null}
      <p>
        ИИ-разбор составляет сводку по отчёту. Для уточнений откройте «Задать вопрос» рядом с разделами
        отчёта.
      </p>
      {paidDisclosure && operation !== 'lookup' && !capacityFailure ? (
        <PaidSummaryTerms disclosure={paidDisclosure} showConsent={showConsent} />
      ) : null}

      {(missingResult || authorized) && !pending && !result && !failure ? (
        <div className="scan-summary-panel__empty">
          {missingResult ? <p role="status">Сохранённого ИИ-разбора пока нет.</p> : null}
          {authorized ? (
            <div className="scan-summary-panel__actions">
              <Button
                ref={trackAction}
                type="button"
                disabled={!current() || !context?.enabled}
                aria-describedby={paidDisclosure ? 'scan-summary-provider-terms' : undefined}
                onClick={() => void refresh('explicit')}
              >
                Создать ИИ-разбор
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {showConsent && !pending ? (
        <SummaryConsent
          freeDisclosure={freeDisclosure}
          paidProvider={paidDisclosure?.provider}
          showLimits={!quotaBlock}
          disabled={!optInAvailable || pending || !current()}
          onEnableAutomation={enableAutomation}
        />
      ) : null}
      {pending ? (
        <div className="scan-summary-panel__pending">
          <SummaryProgress phase={phase} lookup={operation === 'lookup'} />
          <Button
            ref={trackAction}
            variant="secondary"
            type="button"
            onClick={() => {
              stop();
              setMessage(new SummaryError(operation === 'lookup' ? 'LOOKUP_CANCELLED' : 'WAIT_CANCELLED'));
            }}
          >
            {operation === 'lookup' ? 'Отменить поиск' : 'Отменить ожидание'}
          </Button>
        </div>
      ) : null}

      {failure && !pending && !result && (!capacityFailure || canCheckSaved || unavailable) ? (
        <div className="scan-summary-panel__failure" data-capacity={!!capacityFailure || undefined}>
          {cancellation || unavailable ? <p role="status">{failure}</p> : null}
          {capacityFailure || (showConsent && cancellation && canCheckSaved) ? (
            canCheckSaved ? (
              <div className="scan-summary-panel__actions">
                <Button
                  ref={trackAction}
                  variant="secondary"
                  type="button"
                  disabled={!current()}
                  onClick={() => void refresh()}
                >
                  Проверить сохранённый разбор
                </Button>
              </div>
            ) : null
          ) : quotaBlock && current() ? (
            <>
              <p>
                <a href="/account#account-ai-limits">Лимиты ИИ — в аккаунте</a>
              </p>
              <Button ref={trackAction} type="button" disabled={!current()} onClick={() => void refresh()}>
                Проверить доступность разбора
              </Button>
            </>
          ) : status.state === 'completed' && !unsupportedReport && !showConsent ? (
            <div className="scan-summary-panel__actions">
              {canRetryGeneration ? (
                <>
                  <p id="scan-summary-retry-help" className="sr-only">
                    Если сохранённого разбора нет, действие может отправить новый запрос.
                  </p>
                  <Button
                    ref={trackAction}
                    type="button"
                    disabled={!current()}
                    aria-describedby={
                      paidDisclosure
                        ? 'scan-summary-retry-help scan-summary-provider-terms'
                        : 'scan-summary-retry-help'
                    }
                    onClick={() => void refresh('explicit')}
                  >
                    Создать ИИ-разбор
                  </Button>
                </>
              ) : (
                <Button ref={trackAction} type="button" disabled={!current()} onClick={() => void refresh()}>
                  {canCheckSaved ? 'Проверить сохранённый разбор' : 'Проверить доступность разбора'}
                </Button>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {(postFailure || capacityFailure) && !pending && !result && current() ? (
        <SummaryDiagnostics postFailure={postFailure?.diagnostic ?? null} capacityError={capacityFailure} />
      ) : null}

      {result ? (
        <div className="scan-summary-panel__result" aria-label="ИИ-разбор отчёта">
          <SummaryResultContext
            contextSelection={result.reply.contextSelection}
            navigationDisabled={pending}
            onNavigate={navigateResultSource}
          />
          <SummaryExplanation
            paragraphs={paragraphs}
            toggleRef={explanationToggle}
            onToggle={(event) => {
              if (event.currentTarget.open) {
                return;
              }

              delete event.currentTarget.dataset.contentsJump;

              if (verification.active) {
                verification.close();
              }
            }}
            navigationDisabled={pending}
            onNavigate={navigateResultSource}
            renderSourceCheck={(number, source) =>
              savedResult?.citedCves.has(source.findingId) ? (
                <SummarySourceCheck
                  source={source}
                  paragraph={number}
                  verification={verification}
                  buttonRef={trackSavedCheck}
                  visible={visible}
                />
              ) : null
            }
          />
        </div>
      ) : null}
    </section>
  );
}

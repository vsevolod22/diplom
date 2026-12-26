import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import type { ReportSourceNavigate } from '@/features/report-sources/navigation';
import { subscribeReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { isPaidDisclosure } from '@/shared/api/scans/llmPublicContract';
import {
  allowAutomationDisclosure,
  allowSummaryAutomation,
  reportPreferencesCurrent,
} from '@/shared/api/scans/reportAutomation';
import { scanSession, scanSessionKey, subscribeScanSession } from '@/shared/api/auth/scanSession';
import {
  contextFence,
  createSummaryClient,
  isUnsupportedSummaryReport,
  SummaryError,
  type SummaryClient,
  type SummaryContext,
  type SummaryIntent,
} from '@/shared/api/scans/llmSummaryClient';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import { summaryFragmentId } from '../../model/summaryFragment';
import { checkSummaryPublication, runSummaryGeneration } from '../../model/summaryGeneration';
import {
  consentRenewalMessage,
  summaryFailure,
  summaryPresentation,
  usageUnknown,
  type SummaryMessage,
  type SummaryPostFailure,
} from '../../model/summaryPresentation';
import {
  canReadSummary,
  readSavedSummary,
  readSummaryUsage,
  shouldRecoverSummary,
} from '../../model/summaryRecovery';
import {
  checkSummaryContext,
  checkSummaryUsage,
  readSummaryContext,
  summaryDeadline,
  type SummaryOperation,
  type SummaryQuotaBlock,
  type SummaryResult,
  type SummarySession,
} from '../../model/summaryRequest';
import { useSummaryErrorToast } from '../../model/useSummaryErrorToast';
import { useSummaryNavigation } from '../../model/useSummaryNavigation';
import { useSummaryPreferences } from '../../model/useSummaryPreferences';
import { useSummarySourceCheck } from '../../model/useSummarySourceCheck';
import { SummaryPanelView } from '../SummaryPanelView/SummaryPanelView';
import type { SummaryPhase } from '../SummaryProgress/SummaryProgress';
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

export function ScanSummaryPanel(props: Props) {
  const session = useSyncExternalStore(subscribeScanSession, scanSessionKey, scanSessionKey);
  const settings = useSummaryPreferences(session, props.status);

  return (
    <SummaryScope
      key={JSON.stringify([session, props.status, settings.preferences])}
      {...props}
      settings={settings}
    />
  );
}

function SummaryScope({
  status,
  transport,
  client: providedClient,
  reportLocation,
  onJumpToSection,
  onNavigateSource,
  visible = true,
  settings,
}: Props & { settings: ReturnType<typeof useSummaryPreferences> }) {
  const { preferences, readOnlyLookup, optInAvailable, optInFailed, preferencesFailed } = settings;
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
  const [operation, setOperation] = useState<SummaryOperation | null>(() => (current() ? 'lookup' : null));
  const pending = operation !== null;
  const [phase, setPhase] = useState<SummaryPhase>('context');
  const [message, setMessage] = useState<SummaryMessage>('');
  const [postFailure, setPostFailure] = useState<SummaryPostFailure | null>(null);
  const [quotaBlock, setQuotaBlock] = useState<SummaryQuotaBlock | null>(null);
  const [unsupportedReport, setUnsupportedReport] = useState(false);
  const [missingResultContext, setMissingResultContext] = useState<SummaryContext | null>(null);
  const missingResult = missingResultContext !== null && missingResultContext === context;
  const [result, setResult] = useState<SummaryResult | null>(null);
  const savedResult = result?.kind === 'saved' && !pending ? result : null;
  const verification = useSummarySourceCheck(status, transport, client, context, savedResult);
  const request = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const contextRef = useRef<SummaryContext | null>(null);
  const initialIntent = useRef<SummaryIntent | undefined>(
    readOnlyLookup || summaryFragmentId(reportLocation?.hash ?? '') ? undefined : 'automatic',
  );
  const navigation = useSummaryNavigation({
    reportLocation,
    onJumpToSection,
    resultReady: !!result && !pending,
    pending,
    takeOptInFocus: settings.takeOptInFocus,
  });
  const session: SummarySession = {
    status,
    transport,
    client,
    preferences,
    current,
    onQuotaBlock: setQuotaBlock,
  };

  function publishContext(next: SummaryContext | null) {
    contextRef.current = next;
    setContext(next);
  }

  function clearResult() {
    setResult(null);
    setPostFailure(null);
    setQuotaBlock(null);
  }

  function invalidateRequest() {
    generation.current++;
    request.current?.abort();
    request.current = null;
  }

  function stop() {
    invalidateRequest();
    setOperation(null);
    clearResult();
  }

  function beginRequest(kind: SummaryOperation, recoveringFailure = false) {
    const controller = new AbortController();
    request.current = controller;
    const version = ++generation.current;
    setOperation(kind);

    if (kind === 'generation') {
      setPhase('waiting');
      clearResult();
      setMessage('');
    } else {
      setPhase('context');
      setMissingResultContext(null);

      if (!recoveringFailure) {
        setMessage('');
      }

      setQuotaBlock(null);
      setUnsupportedReport(false);
    }

    const timeout = kind === 'generation' ? 120_000 : recoveringFailure ? 10_000 : 45_000;
    const deadline = summaryDeadline(controller, timeout);
    const isLatest = () => generation.current === version;
    const live = () => isLatest() && !controller.signal.aborted && current();

    function updatePhase(next: SummaryPhase) {
      if (live()) {
        setPhase(next);
      }
    }

    function finish() {
      deadline.close();

      if (isLatest()) {
        request.current = null;
        setOperation(null);
      }
    }

    return { version, signal: controller.signal, wait: deadline.wait, isLatest, live, updatePhase, finish };
  }

  async function refresh(intent?: SummaryIntent, recoveringFailure = false) {
    if (request.current || !current()) {
      return;
    }

    const { version, signal, wait, live, updatePhase, finish } = beginRequest('lookup', recoveringFailure);
    let accepted: SummaryContext | null = null;
    let recovered = false;
    try {
      const next = await wait(readSummaryContext(session, signal));
      checkSummaryContext(status, next);

      if (!live()) {
        return;
      }

      if (contextRef.current && contextFence(next) !== contextFence(contextRef.current)) {
        clearResult();
      }

      publishContext(next);
      accepted = next;
      const existing = client.existing;

      if (existing && canReadSummary(status, next)) {
        // Reading an owner's previous result needs no autoSummary opt-in or attempt marker.
        setPhase('recovery');
        const value = await wait(
          readSavedSummary(
            session,
            next,
            signal,
            (sharedSignal) => existing(next, sharedSignal),
            () => updatePhase('verification'),
          ),
        );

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

      if (!intent && !recovered && (quotaBlock || usageUnknown(message))) {
        const usage = await wait(readSummaryUsage(status, next, signal));

        if (!live()) {
          return;
        }

        await wait(checkSummaryUsage(session, usage, next, signal, true));
      }
    } catch (error) {
      accepted = null;

      if (generation.current !== version || !current()) {
        return;
      }

      setUnsupportedReport(isUnsupportedSummaryReport(error));
      publishContext(null);
      setResult(null);

      if (!recoveringFailure) {
        setPostFailure(null);
        setMessage(summaryFailure(error, 'lookup'));
      }
    } finally {
      finish();
    }

    if (
      accepted?.enabled &&
      !recovered &&
      generation.current === version &&
      preferences.authorized &&
      preferences.autoSummary &&
      !allowSummaryAutomation(preferences, accepted)
    ) {
      setMessage(consentRenewalMessage(accepted));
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
    function resetScope(reason: string) {
      stop();
      publishContext(null);
      setUnsupportedReport(false);
      setMessage(reason);
    }

    const unsubscribePreferences = subscribeReportPreferences(() => {
      if (!reportPreferencesCurrent(preferences)) {
        resetScope('Настройки изменились. Разбор остановлен.');
      }
    });
    const unsubscribe = subscribeScanSession(() => {
      resetScope('Сессия изменилась. Откройте отчёт заново.');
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

    const { signal, wait, isLatest, live, updatePhase, finish } = beginRequest('generation');
    let postStarted = false;
    let recoverAfterFailure = false;
    try {
      const value = await wait(
        runSummaryGeneration(session, accepted, intent, {
          signal,
          isLatest,
          automationCurrent,
          onPhase: updatePhase,
          onContextChange: publishContext,
          onSubmit() {
            // The submission may save a result even if its response is lost.
            setMissingResultContext(null);
            postStarted = true;
          },
        }),
      );

      if (!live()) {
        return;
      }

      if (value.fence !== contextFence(accepted)) {
        throw new SummaryError('STALE');
      }

      updatePhase('verification');
      const after = await wait(readSummaryContext(session, signal));
      checkSummaryPublication(session, accepted, after);

      if (isLatest() && !signal.aborted && automationCurrent()) {
        setResult({ ...value, kind: 'generated' });
      }
    } catch (error) {
      if (isLatest() && current()) {
        setUnsupportedReport(isUnsupportedSummaryReport(error));
        const diagnostic = error instanceof SummaryError ? error.diagnostic : undefined;
        setPostFailure(postStarted || diagnostic ? { diagnostic } : null);
        setMessage(summaryFailure(error, 'generation'));
        recoverAfterFailure = postStarted && shouldRecoverSummary(session, accepted, error);
      }
    } finally {
      finish();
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

    checkSummaryContext(status, accepted);
    void settings.enableAutomation(accepted, button.ownerDocument.activeElement === button);
  }

  function cancel() {
    stop();
    setMessage(new SummaryError(operation === 'lookup' ? 'LOOKUP_CANCELLED' : 'WAIT_CANCELLED'));
  }

  const view = summaryPresentation({
    status,
    context,
    preferences,
    preferencesFailed,
    optInAvailable,
    optInFailed,
    unsupportedReport,
    message,
    operation,
    result,
    missingResult,
    canCheckSaved: !missingResult && !!client.existing && canReadSummary(status, context),
    quotaBlocked: !!quotaBlock,
  });
  useSummaryErrorToast(!pending && !result && current() ? view.alert : null, visible);
  useSummaryErrorToast(view.showPreferencesRetry ? 'Не удалось загрузить настройки отчётов.' : null, visible);

  return (
    <SummaryPanelView
      view={view}
      phase={phase}
      postFailure={postFailure}
      navigation={navigation}
      verification={verification}
      visible={visible}
      onNavigateSource={onNavigateSource}
      actions={{ current, refresh, enableAutomation, cancel }}
    />
  );
}

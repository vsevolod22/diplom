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
import { consentRenewalMessage, summaryPresentation, usageUnknown } from '../../model/summaryPresentation';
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
  type SummaryOperation,
  type SummarySession,
} from '../../model/summaryRequest';
import { useSummaryErrorToast } from '../../model/useSummaryErrorToast';
import { useSummaryNavigation } from '../../model/useSummaryNavigation';
import { useSummaryOutcome } from '../../model/useSummaryOutcome';
import { useSummaryPreferences } from '../../model/useSummaryPreferences';
import { useSummaryRequest } from '../../model/useSummaryRequest';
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
  const outcome = useSummaryOutcome(context, pending);
  const { state, postFailure } = outcome;
  const verification = useSummarySourceCheck(status, transport, client, context, outcome.savedResult);
  const request = useSummaryRequest(current, setOperation, setPhase, outcome.prepare);
  const contextRef = useRef<SummaryContext | null>(null);
  const initialIntent = useRef<SummaryIntent | undefined>(
    readOnlyLookup || summaryFragmentId(reportLocation?.hash ?? '') ? undefined : 'automatic',
  );
  const navigation = useSummaryNavigation({
    reportLocation,
    onJumpToSection,
    resultReady: outcome.resultReady,
    pending,
    takeOptInFocus: settings.takeOptInFocus,
  });
  const session: SummarySession = {
    status,
    transport,
    client,
    preferences,
    current,
    onQuotaBlock: outcome.setQuotaBlock,
  };

  function publishContext(next: SummaryContext | null) {
    contextRef.current = next;
    setContext(next);
  }

  function stop() {
    request.invalidate();
    setOperation(null);
    outcome.clearResult();
  }

  async function refresh(intent?: SummaryIntent, recoveringFailure = false) {
    if (request.busy() || !current()) {
      return;
    }

    const { signal, wait, isLatest, live, updatePhase, finish } = request.begin('lookup', recoveringFailure);
    let accepted: SummaryContext | null = null;
    let recovered = false;
    try {
      const next = await wait(readSummaryContext(session, signal));
      checkSummaryContext(status, next);

      if (!live()) {
        return;
      }

      if (contextRef.current && contextFence(next) !== contextFence(contextRef.current)) {
        outcome.clearResult();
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

        recovered = outcome.acceptSaved(next, value);
      }

      if (!intent && !recovered && (state.quotaBlocked || usageUnknown(state.message))) {
        const usage = await wait(readSummaryUsage(status, next, signal));

        if (!live()) {
          return;
        }

        await wait(checkSummaryUsage(session, usage, next, signal, true));
      }
    } catch (error) {
      accepted = null;

      if (!isLatest() || !current()) {
        return;
      }

      outcome.setUnsupportedReport(isUnsupportedSummaryReport(error));
      publishContext(null);
      outcome.setResult(null);

      if (!recoveringFailure) {
        outcome.reportFailure(error, 'lookup');
      }
    } finally {
      finish();
    }

    if (
      accepted?.enabled &&
      !recovered &&
      isLatest() &&
      preferences.authorized &&
      preferences.autoSummary &&
      !allowSummaryAutomation(preferences, accepted)
    ) {
      outcome.setMessage(consentRenewalMessage(accepted));
    }

    if (
      intent &&
      !recovered &&
      accepted &&
      isLatest() &&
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
      outcome.setUnsupportedReport(false);
      outcome.setMessage(reason);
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
      request.invalidate();
      unsubscribe();
      unsubscribePreferences();
    };
    // The parent keys this panel by session, scan and complete status snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, status.scanId, preferences]);

  async function generate(accepted: SummaryContext, intent: SummaryIntent) {
    if (
      state.unsupportedReport ||
      status.state !== 'completed' ||
      !accepted?.enabled ||
      !accepted.policyVersion ||
      !accepted.disclosure ||
      request.busy() ||
      !automationCurrent(accepted)
    ) {
      return;
    }

    const { signal, wait, isLatest, live, updatePhase, finish } = request.begin('generation');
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
            outcome.setMissingResultContext(null);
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
        outcome.setResult({ ...value, kind: 'generated' });
      }
    } catch (error) {
      if (isLatest() && current()) {
        outcome.setUnsupportedReport(isUnsupportedSummaryReport(error));
        outcome.reportFailure(error, 'generation', postStarted);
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
      state.unsupportedReport ||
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
    outcome.setMessage(new SummaryError(operation === 'lookup' ? 'LOOKUP_CANCELLED' : 'WAIT_CANCELLED'));
  }

  const view = summaryPresentation({
    ...state,
    status,
    context,
    preferences,
    preferencesFailed,
    optInAvailable,
    optInFailed,
    operation,
    canCheckSaved: !state.missingResult && !!client.existing && canReadSummary(status, context),
  });
  useSummaryErrorToast(!pending && !state.result && current() ? view.alert : null, visible);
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

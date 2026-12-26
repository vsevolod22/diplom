import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import type { ReportSourceNavigate } from '@/features/report-sources/navigation';
import { subscribeReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { isPaidDisclosure } from '@/shared/api/scans/llmPublicContract';
import { allowAutomationDisclosure, reportPreferencesCurrent } from '@/shared/api/scans/reportAutomation';
import { scanSession, scanSessionKey, subscribeScanSession } from '@/shared/api/auth/scanSession';
import {
  createSummaryClient,
  SummaryError,
  type SummaryClient,
  type SummaryContext,
  type SummaryIntent,
} from '@/shared/api/scans/llmSummaryClient';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import { summaryFragmentId } from '../../model/summaryFragment';
import { createSummaryOperations } from '../../model/summaryOperations';
import { summaryPresentation } from '../../model/summaryPresentation';
import { canReadSummary } from '../../model/summaryRecovery';
import { checkSummaryContext, type SummaryOperation } from '../../model/summaryRequest';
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
  function publishContext(next: SummaryContext | null) {
    contextRef.current = next;
    setContext(next);
  }

  function stop() {
    request.invalidate();
    setOperation(null);
    outcome.clearResult();
  }

  const { refresh } = createSummaryOperations(
    { status, transport, client, preferences, current, onQuotaBlock: outcome.setQuotaBlock },
    {
      request,
      outcome,
      getContext: () => contextRef.current,
      publishContext,
      onRecovery: () => setPhase('recovery'),
    },
  );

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

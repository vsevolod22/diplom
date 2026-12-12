import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';

import { ScanChatWidget } from '@/features/report-chat';
import { SecurityScore } from '@/features/security-score';
import { ScoreEvidenceContext, useScoreEvidence } from '@/features/security-score/scoreEvidence';
import { RemediationPlan } from '@/features/remediation-plan';
import { ImageReportPdfButton } from '@/features/report-pdf';
import { ScanSummaryPanel } from '@/features/report-summary';
import {
  getStatusSnapshotGuard,
  recoverableStatusError,
  scanStatusQueryKey,
  statusQueryOptions,
  useScanStatusHints,
} from '@/features/scan-status';
import { isActiveScanState } from '@/features/scan-status/state';
import { ReportCoverage, ReportImageConfiguration } from '@/features/scans/report';
import { reportCoverageIds, reportTabs } from '@/features/scans/report/navigation';
import { ReportPageSessionExpiryContext } from '@/features/scans/report/pageSession';
import { reportSourceTargets } from '@/features/report-sources/navigation';
import { AdvisoryTranslationScope } from '@/features/advisory-translation';
import { ScanShell } from '@/widgets/scan-shell';
import { useLiveScanSession } from '@/features/scans/liveScanContext';


import { ScanStatusAnnouncement } from '@/features/scans/ui/ScanStatusAnnouncement/ScanStatusAnnouncement';
import { ScanProgressPanel } from '@/features/scans/ui/ScanProgressPanel/ScanProgressPanel';
import { scanCheckLabels, scanCheckSnapshot } from '@/features/scans/scanProgressPresentation';

import { scanSession } from '@/shared/api/auth/scanSession';
import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError, ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import type { ScanCoverage } from '@/shared/api/scans/scanTransport';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { Alert } from '@/shared/ui/feedback/Alert';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { TextLoadingSkeleton } from '@/shared/ui/loading/TextLoadingSkeleton';
import { ScanReportSections } from '@/features/scans/report/sections';
import { ScanReportOverview } from './detail/ScanReportOverview/ScanReportOverview';
import { ScanReportEvidencePage } from './detail/ScanReportEvidencePage/ScanReportEvidencePage';
import { ScanSbomWatchToggle } from '@/features/scan-sbom-watch';
import { ReportPanel } from './detail/ReportPanel/ReportPanel';
import { ScanCancellationControls } from './detail/ScanCancellationControls/ScanCancellationControls';
import { ScanDetailHeader, ScanDetailStatus } from './detail/ScanDetailHeader/ScanDetailHeader';
import { ScanFindingsSection } from './detail/ScanFindingsSection/ScanFindingsSection';
import { ScanTechnicalDetails } from './detail/ScanTechnicalDetails/ScanTechnicalDetails';
import { useReportNavigation } from './detail/useReportNavigation';
import { canCancelScanState, useScanCancellation } from './detail/useScanCancellation';
import { parseScanReportEvidence } from '@/features/saved-report/evidence';
import { isSavedScan, pinnedTarget } from '@/features/saved-report/target';
import './scan-detail-a1.css';
import '@/features/scans/scan-journey-motion.css';

const unavailableScope = ['live-scans', 'unavailable'] as const;


export function ScanDetailPage({ demo = false }: { demo?: boolean }) {
  const { scanId = '' } = useParams();
  const live = useLiveScanSession();
  const { hash } = useLocation();
  const evidence = parseScanReportEvidence(hash);
  const pageKey = JSON.stringify([demo, live?.scope, scanId]);
  if (evidence !== undefined) {
    return (
      <ScanReportEvidencePage
        key={JSON.stringify([pageKey, evidence])}
        demo={demo}
        scanId={scanId}
        evidence={evidence}
        transport={demo ? fixtureScanTransport : (live?.transport ?? unavailableScanTransport)}
        scope={demo ? ['fixture'] : (live?.scope ?? unavailableScope)}
      />
    );
  }
  // Remount all page state before requesting a different route, subject or session.
  return <ScanDetailContent key={pageKey} demo={demo} />;
}

function ScanDetailContent({ demo }: { demo: boolean }) {
  const { scanId = '' } = useParams();
  // Keep the router's layout effect ahead of the status retry focus effect.
  const navigate = useNavigate();

  const live = useLiveScanSession();
  const transport = demo ? fixtureScanTransport : (live?.transport ?? unavailableScanTransport);
  const enabled = !!scanId && (demo || transport.capabilities.list);
  const queryClient = useQueryClient();
  const scope = live?.scope ?? unavailableScope;
  const scanQueryKey = scanStatusQueryKey(demo, scope, scanId);
  const [snapshotGuard] = useState(() => getStatusSnapshotGuard(queryClient, scanQueryKey, scanId));
  const cancellation = useScanCancellation({ queryClient, scanQueryKey, snapshotGuard, enabled, transport, scope });
  const scan = useQuery(
    statusQueryOptions({ queryClient, scanQueryKey, scanId, transport, snapshotGuard, demo, enabled }),
  );
  const [reportSessionExpired, setReportSessionExpired] = useState(false);
  const snapshot = scan.data;
  const evidence = useScoreEvidence(snapshot);
  const onReportSessionExpired = useCallback(
    (error: ScanAccessError) => {
      if (demo || live?.transport.kind !== 'live' || !snapshot || snapshotGuard.accessFailure) return;
      const { generation, subject } = scanSession();
      if (generation !== live.scope[1] || subject !== live.scope[2]) return;

      const key = scanStatusQueryKey(false, live.scope, scanId);
      const query = queryClient.getQueryCache().find({ queryKey: key, exact: true });
      if (!query || query.meta?.statusSnapshotGuard !== snapshotGuard || query.state.data !== snapshot) return;

      snapshotGuard.accessFailure = error;
      snapshotGuard.retainable = false;
      void queryClient.cancelQueries({ queryKey: key, exact: true });
      // Revoke the status proof synchronously, including for a pending full SBOM read.
      void queryClient.invalidateQueries({ queryKey: key, exact: true, refetchType: 'none' });
      setReportSessionExpired(true);
    },
    [demo, live, queryClient, scanId, snapshot, snapshotGuard],
  );
  const showStatusError = scan.isError || reportSessionExpired;
  const statusRequestPending = scan.fetchStatus !== 'idle';
  const loadingReport = scan.isPending && enabled;
  // With no data, a retry clears isError until it settles, but the query remembers the last failure.
  const showStatusRetry =
    enabled &&
    !snapshotGuard.accessFailure &&
    !(scan.error instanceof ScanAccessError) &&
    (scan.isError || (scan.isPending && statusRequestPending && scan.errorUpdateCount > 0));
  const statusHeading = useRef<HTMLHeadingElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const trackStatusRetry = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, () => statusHeading.current),
    [trackRemoval],
  );
  const trackPdfButton = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, () => statusHeading.current),
    [trackRemoval],
  );

  const staleSnapshot =
    scan.isRefetchError &&
    snapshotGuard.retainable &&
    !snapshotGuard.accessFailure &&
    recoverableStatusError(scan.error);
  const showSnapshot =
    enabled &&
    !snapshotGuard.accessFailure &&
    scan.data?.scanId === scanId &&
    (scan.isSuccess || staleSnapshot);
  useLayoutEffect(() => {
    // Consume a focus handoff when the report (and its PDF action) is replaced by a denial.
    restoreFocus(enabled && !showStatusRetry);
  }, [enabled, showStatusRetry, restoreFocus, showSnapshot]);
  useErrorToast(showStatusError
    ? reportSessionExpired ? 'Доступ к отчёту утрачен.'
      : staleSnapshot ? 'Не удалось обновить статус.'
        : 'Не удалось загрузить отчёт.'
    : null);
  const cancelError = cancellation.error;
  const showCancelError = showSnapshot && cancellation.isError &&
    scan.data?.state !== 'cancelling' && scan.data?.state !== 'cancelled';
  useErrorToast(!showCancelError ? null : cancelError instanceof ScanAccessError
    ? cancelError.status === 401 ? 'Сессия недействительна. Войдите заново.' : 'Нет доступа к отмене.'
    : cancelError instanceof ScanHttpError && [400, 409].includes(cancelError.status)
      ? 'Отмена отклонена.'
      : 'Отмена не подтверждена.');
  const checkSnapshot = showSnapshot && scan.data ? scanCheckSnapshot(scan.data) : undefined;
  const vulnEntry = checkSnapshot?.entries.find((entry) => entry.check === 'vuln');
  const report = useQuery({
    queryKey: ['scan-results', 'fixture', scanId],
    queryFn: ({ signal }) => fixtureScanTransport.results(scanId, undefined, signal),
    enabled: demo && enabled && scan.isSuccess && scan.data.scanId === scanId,
    retry: false,
  });
  const active = showSnapshot && !!scan.data && isActiveScanState(scan.data.state);
  const tabbedReport = showSnapshot && !staleSnapshot && scan.data?.state === 'completed';
  const showSummary = tabbedReport && !demo && !!live;
  const showChat = !demo && !!live && showSnapshot && !staleSnapshot && !active;

  useScanStatusHints({ demo, active, transport, queryClient, scanId, scope });

  const reportData = demo && scan.isSuccess && report.isSuccess ? report.data : undefined;
  const pendingChecks = demo
    ? []
    : (checkSnapshot?.entries.filter((item) => item.outcome === null).map((item) => item.check) ?? []);
  const statusCoverage: Array<ScanCoverage & { pendingPublication?: boolean }> | undefined =
    checkSnapshot?.entries.flatMap(({ check, outcome, result }) =>
      outcome === null
        ? []
        : [
            {
              check: scanCheckLabels[check],
              status: outcome,
              reason: result?.reason ?? result?.errorCode ?? undefined,
              scannerVersion: result?.scannerVersion ?? undefined,
              checksVersion: result?.checksVersion,
              resourcePolicyVersion: result?.resourcePolicyVersion,
              pendingPublication: active && !!scan.data?.progress,
            },
          ],
    );
  // Pinned comparison demos store coverage on the status; legacy demo fixtures use the results page.
  const useStatusCoverage = !demo || (scan.data && pinnedTarget(scan.data) !== null);
  const coverage = (useStatusCoverage ? statusCoverage : reportData?.coverage) ?? [];
  const {
    location,
    activeTab,
    tabList,
    chatWidget,
    chatOpener,
    filter,
    coverageOpen,
    changeFilter,
    setCoverageOpen,
    openCoverage,
    activateTab,
    handleOverviewLink,
    handleOverviewFindings,
    handleOverviewCoverage,
    handleChatLink,
    navigateSource,
  } = useReportNavigation({
    navigate,
    demo,
    live,
    queryClient,
    scanId,
    snapshot: scan.data,
    snapshotGuard,
    showSnapshot,
    staleSnapshot,
    tabbedReport,
    showSummary,
    showChat,
  });

  const statusDetails =
    showSnapshot && scan.data ? (
      <ScanTechnicalDetails
        status={scan.data}
        scanId={scanId}
        terminalProgress={!active ? (
          <details className="scan-a1__technical scan-a1__terminal-progress">
            <summary>Ход проверки</summary>
            <ScanProgressPanel scan={scan.data} />
          </details>
        ) : null}
        cancellation={
          <ScanCancellationControls
            canCancel={!demo && transport.capabilities.cancel && canCancelScanState(scan.data.state)}
            staleSnapshot={staleSnapshot}
            pending={cancellation.isPending}
            onCancel={() => cancellation.mutate(scanId)}
          />
        }
      />
    ) : null;

  const chatLink = showChat ? (
    <a
      ref={chatOpener}
      className="scan-a1__chat-action"
      href="#scan-report-chat"
      onClick={handleChatLink}
    >
      Задать вопрос
    </a>
  ) : null;

  return (
    <ScoreEvidenceContext.Provider value={evidence.capture}>
    <ScanShell demo={demo} compact>
      <section className="scan-a1-detail report-v2" aria-labelledby="scan-detail">
        <ScanDetailHeader
          demo={demo}
          title={!demo && active && !staleSnapshot ? 'Ход проверки' : 'Отчёт по образу'}
          headingRef={statusHeading}
          snapshot={showSnapshot ? scan.data : undefined}
          loadingReport={loadingReport}
          actions={showSnapshot && scan.data && isSavedScan(scan.data) ? (
            <ImageReportPdfButton
              status={scan.data}
              transport={transport}
              demo={demo}
              scope={scope}
              onAccessLost={onReportSessionExpired}
              buttonRef={trackPdfButton}
            />
          ) : null}
        >
          {showSnapshot && scan.data ? (
            <ScanDetailStatus
              state={scan.data.state}
              active={active}
            >
              {active ? <ScanProgressPanel scan={scan.data} /> : null}
            </ScanDetailStatus>
          ) : null}
        </ScanDetailHeader>
        {/* Keep transition history outside statusDetails, which moves after findings at completion. */}
        {showSnapshot && !staleSnapshot && scan.data ? (
          <ScanStatusAnnouncement key={JSON.stringify([demo, scope, scanId])} scan={scan.data} />
        ) : null}
        {!enabled ? (
          <Alert tone="neutral">
            <Link to="/login" className="font-bold underline">
              Войдите, чтобы открыть отчёт
            </Link>
            .
          </Alert>
        ) : null}
        {loadingReport ? (
          <>
            <p role="status" className="sr-only">Загружаем отчёт…</p>
            <div className="scan-a1__panel grid gap-4" data-report-loading="">
              <TextLoadingSkeleton />
            </div>
          </>
        ) : null}
        {staleSnapshot || showStatusRetry ? (
          <div className="scan-a1__status-recovery">
            {staleSnapshot ? <p className="scan-a1__muted">Последние подтверждённые данные</p> : null}
            {showStatusRetry ? (
              <GuardedButton
                ref={trackStatusRetry}
                variant="secondary"
                className="aria-disabled:cursor-wait aria-disabled:opacity-75"
                aria-disabled={statusRequestPending || undefined}
                onClick={() => void scan.refetch({ cancelRefetch: false })}
              >
                {statusRequestPending ? 'Получаем статус…' : 'Обновить статус'}
              </GuardedButton>
            ) : null}
          </div>
        ) : null}
        {!demo &&
        live?.scope[2] &&
        showSnapshot &&
        !staleSnapshot &&
        scan.isFetchedAfterMount &&
        scan.data ? (
          <ScanSbomWatchToggle owner={live.scope[2]} status={scan.data} />
        ) : null}
        {showSnapshot && scan.data ? (
          <Tabs.Root
            value={activeTab}
            activationMode="manual"
            onValueChange={activateTab}
          >
            <div onClick={handleOverviewLink}>
              {demo && scanId === 'full-demo' ? (
                <p className="scan-a1__muted">Учебный пример. Пакеты, находки и время проверки смоделированы.</p>
              ) : null}
              <ScanReportOverview
                status={scan.data}
                onShowFindings={handleOverviewFindings}
                onShowCoverage={handleOverviewCoverage}
              />
              {!active && !staleSnapshot && (
                <>
                  <SecurityScore status={scan.data} counts={evidence.counts} />
                  <ReportPageSessionExpiryContext.Provider value={onReportSessionExpired}>
                    <RemediationPlan
                      status={scan.data}
                      transport={transport}
                      scope={demo ? ['fixture'] : scope}
                      demo={demo}
                      onNavigateSource={navigateSource}
                    />
                  </ReportPageSessionExpiryContext.Provider>
                </>
              )}
            </div>
            {tabbedReport ? (
              <div className="scan-a1__tab-bar">
                <Tabs.List ref={tabList} className="scan-a1__tab-list" aria-label="Разделы отчёта">
                  {reportTabs
                    .filter(({ id }) => id !== 'ai' || showSummary)
                    .map(({ id, label }) => (
                      <Tabs.Trigger key={id} value={id} className="scan-a1__tab">
                        {label}
                      </Tabs.Trigger>
                    ))}
                </Tabs.List>
                {chatLink}
              </div>
            ) : (
              <nav className="scan-a1__report-nav" aria-label="Разделы отчёта">
                <a href={`#${reportSourceTargets.all}`} onClick={() => changeFilter('all')}>
                  Находки и исправления
                </a>
                <a href={`#${reportCoverageIds.disclosure}`} onClick={openCoverage}>
                  Что проверено
                </a>
                {chatLink}
              </nav>
            )}

            {active ? statusDetails : null}

            <div className={tabbedReport ? 'scan-a1__tab-panels' : 'scan-a1__grid'}>
              <ReportPanel value="findings" tabbed={tabbedReport} selected={activeTab === 'findings'}>
                <ScanFindingsSection
                  demo={demo}
                  filter={filter}
                  disabled={staleSnapshot}
                  onFilterChange={changeFilter}
                  configuration={scan.data.config ? (
                    <ReportImageConfiguration config={scan.data.config} />
                  ) : null}
                >
                  <AdvisoryTranslationScope
                    status={!demo && live && !staleSnapshot && !active ? scan.data : null}
                    visible={!tabbedReport || activeTab === 'findings'}
                  >
                    <ReportPageSessionExpiryContext.Provider value={onReportSessionExpired}>
                      <ScanReportSections
                        status={scan.data}
                        transport={transport}
                        scope={scope}
                        demo={demo}
                        filter={filter}
                        findingsVisible={!tabbedReport || activeTab === 'findings'}
                        onResetFilter={() => changeFilter('all')}
                      />
                    </ReportPageSessionExpiryContext.Provider>
                  </AdvisoryTranslationScope>
                </ScanFindingsSection>
              </ReportPanel>
              <ReportPanel value="coverage" tabbed={tabbedReport} selected={activeTab === 'coverage'}>
                <ReportCoverage
                  status={scan.data}
                  coverage={coverage}
                  pendingChecks={pendingChecks}
                  vulnEntry={vulnEntry}
                  active={active}
                  open={coverageOpen}
                  visible={!tabbedReport || activeTab === 'coverage'}
                  scope={scope}
                  demo={demo}
                  isSnapshotVerified={() => snapshotGuard.retainable && !snapshotGuard.accessFailure}
                  onOpenChange={setCoverageOpen}
                />
              </ReportPanel>
              {showSummary ? (
                <ReportPanel value="ai" tabbed={tabbedReport} selected={activeTab === 'ai'}>
                  <ScanSummaryPanel
                    key={JSON.stringify(['summary', scope, scan.data])}
                    status={scan.data}
                    transport={transport}
                    reportLocation={location}
                    onNavigateSource={navigateSource}
                    visible={!tabbedReport || activeTab === 'ai'}
                  />
                </ReportPanel>
              ) : null}
            </div>
            {!active ? statusDetails : null}
            {showChat ? (
              <ScanChatWidget
                key={JSON.stringify(['chat', scope, scan.data])}
                controlRef={chatWidget}
                status={scan.data}
                transport={transport}
                onNavigateSource={navigateSource}
              />
            ) : null}
          </Tabs.Root>
        ) : null}
      </section>
    </ScanShell>
    </ScoreEvidenceContext.Provider>
  );
}

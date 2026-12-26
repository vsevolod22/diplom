import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';

import { ScanChatWidget } from '@/features/report-chat';
import { SecurityScore } from '@/features/security-score';
import { ScoreEvidenceContext, useScoreEvidence } from '@/features/security-score/scoreEvidence';
import { RemediationPlan } from '@/features/remediation-plan';
import { ImageReportPdfButton, usePdfEvidenceNavigation } from '@/features/report-pdf';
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
import { reportCoverageIds } from '@/features/scans/report/navigation';
import { FindingsVisit, useFindingsVisit } from '@/features/scans/report/model/findingsVisit';
import { ReportPageSessionExpiryContext } from '@/features/scans/report/pageSession';
import { AdvisoryTranslationScope } from '@/features/advisory-translation';
import { ScanShell } from '@/widgets/scan-shell';
import { useLiveScanSession } from '@/features/scans/liveScanContext';

import { ScanStatusAnnouncement } from '@/features/scans/ui/ScanStatusAnnouncement/ScanStatusAnnouncement';
import { ScanProgressPanel } from '@/features/scans/ui/ScanProgressPanel/ScanProgressPanel';
import { scanCheckLabels, scanCheckSnapshot } from '@/features/scans/scanProgressPresentation';

import { scanSession } from '@/shared/api/auth/scanSession';
import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanCoverage, ScanResults, ScanStatus } from '@/shared/api/scans/scanTransport';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { Alert } from '@/shared/ui/feedback/Alert';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { TextLoadingSkeleton } from '@/shared/ui/loading/TextLoadingSkeleton';
import { ScanReportSections } from '@/features/scans/report/sections';
import { ScanReportOverview, scanReportOutcomeId } from './detail/ScanReportOverview/ScanReportOverview';
import { ScanReportEvidencePage } from './detail/ScanReportEvidencePage/ScanReportEvidencePage';
import { ScanSbomWatchToggle } from '@/features/scan-sbom-watch';
import { ScanReportTabs } from './detail/ScanReportTabs/ScanReportTabs';
import {
  cancellationErrorMessage,
  reportPresentation,
  statusErrorMessage,
} from './detail/scanDetailPresentation';
import { ScanCancellationControls } from './detail/ScanCancellationControls/ScanCancellationControls';
import { ScanDetailHeader, ScanDetailStatus } from './detail/ScanDetailHeader/ScanDetailHeader';
import { ScanFindingsSection } from './detail/ScanFindingsSection/ScanFindingsSection';
import { ScanTechnicalDetails } from './detail/ScanTechnicalDetails/ScanTechnicalDetails';
import { ScanUpdatedStatus } from './detail/ScanUpdatedStatus/ScanUpdatedStatus';
import { useFindingsCategory } from './detail/useFindingsCategory';
import { useReportNavigation } from './detail/useReportNavigation';
import { useHomeEntryScroll } from './useHomeEntryScroll';
import { canCancelScanState, useScanCancellation } from './detail/useScanCancellation';
import { parseScanReportEvidence } from '@/features/saved-report/evidence';
import { isSavedScan, pinnedTarget } from '@/features/saved-report/target';
import './scan-detail-a1.css';
import '@/features/scans/scan-journey-motion.css';

const unavailableScope = ['live-scans', 'unavailable'] as const;

export function ScanDetailPage({ demo = false }: { demo?: boolean }) {
  useHomeEntryScroll();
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
  const pdfNavigation = usePdfEvidenceNavigation();

  const live = useLiveScanSession();
  const transport = demo ? fixtureScanTransport : (live?.transport ?? unavailableScanTransport);
  const enabled = !!scanId && (demo || transport.capabilities.list);
  const queryClient = useQueryClient();
  const scope = live?.scope ?? unavailableScope;
  const scanQueryKey = scanStatusQueryKey(demo, scope, scanId);
  const [snapshotGuard] = useState(() => getStatusSnapshotGuard(queryClient, scanQueryKey, scanId));
  const cancellation = useScanCancellation({
    queryClient,
    scanQueryKey,
    snapshotGuard,
    enabled,
    transport,
    scope,
  });
  const scan = useQuery(
    statusQueryOptions({ queryClient, scanQueryKey, scanId, transport, snapshotGuard, demo, enabled }),
  );
  const [reportSessionExpired, setReportSessionExpired] = useState(false);
  const snapshot = scan.data;
  const evidence = useScoreEvidence(snapshot);
  const scoreDetails = useRef<HTMLDetailsElement>(null);
  function showScoreDetails() {
    const details = scoreDetails.current;

    if (!details || snapshotGuard.accessFailure || !snapshotGuard.retainable) {
      return false;
    }

    details.open = true;
    const summary = details.querySelector('summary');
    summary?.focus({ preventScroll: true });
    summary?.scrollIntoView?.({ block: 'center', behavior: 'instant' });

    return true;
  }

  const onReportSessionExpired = useCallback(
    (error: ScanAccessError) => {
      if (demo || live?.transport.kind !== 'live' || !snapshot || snapshotGuard.accessFailure) {
        return;
      }

      const { generation, subject } = scanSession();

      if (generation !== live.scope[1] || subject !== live.scope[2]) {
        return;
      }

      const key = scanStatusQueryKey(false, live.scope, scanId);
      const query = queryClient.getQueryCache().find({ queryKey: key, exact: true });

      if (!query || query.meta?.statusSnapshotGuard !== snapshotGuard || query.state.data !== snapshot) {
        return;
      }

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
  const [retriedError, setRetriedError] = useState<number>();
  const loadingReport = scan.isPending && enabled;
  // With no data, a retry clears isError until it settles, but the query remembers the last failure.
  const showStatusRetry =
    enabled &&
    !snapshotGuard.accessFailure &&
    !(scan.error instanceof ScanAccessError) &&
    (scan.isError || (scan.isPending && statusRequestPending && scan.errorUpdateCount > 0));
  const statusHeading = useRef<HTMLHeadingElement>(null);
  const resultsLink = useRef<HTMLAnchorElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const trackCancel = useCallback(
    (button: HTMLButtonElement | null) =>
      trackRemoval(button, () => resultsLink.current ?? statusHeading.current),
    [trackRemoval],
  );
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
  const canShowSnapshot =
    enabled &&
    !snapshotGuard.accessFailure &&
    scan.data?.scanId === scanId &&
    (scan.isSuccess || staleSnapshot);
  const waitingForCancelledResults =
    canShowSnapshot &&
    snapshotGuard.cancellationConfirmed &&
    !!scan.data &&
    isActiveScanState(scan.data.state);
  const showSnapshot = canShowSnapshot && !waitingForCancelledResults;
  const reportStatus = showSnapshot ? snapshot : undefined;
  useLayoutEffect(() => {
    // Consume a focus handoff when the report (and its PDF action) is replaced by a denial.
    restoreFocus(enabled && !showStatusRetry);
  }, [enabled, showStatusRetry, restoreFocus, showSnapshot, snapshot?.state]);
  // Keep the toast identity across background polls. Only an explicit retry starts new feedback.
  const backgroundRetry = staleSnapshot && retriedError !== scan.errorUpdateCount;
  useErrorToast(
    showStatusError && (!statusRequestPending || backgroundRetry)
      ? statusErrorMessage({
          reportSessionExpired,
          waitingForCancelledResults,
          staleSnapshot,
          showStatusRetry,
        })
      : null,
  );
  const cancelError = cancellation.error;
  const showCancelError =
    showSnapshot &&
    cancellation.isError &&
    scan.data?.state !== 'cancelling' &&
    scan.data?.state !== 'cancelled';
  useErrorToast(showCancelError ? cancellationErrorMessage(cancelError) : null);
  const checkSnapshot = reportStatus ? scanCheckSnapshot(reportStatus) : undefined;
  const vulnEntry = checkSnapshot?.entries.find((entry) => entry.check === 'vuln');
  const report = useQuery({
    queryKey: ['scan-results', 'fixture', scanId],
    queryFn: ({ signal }) => fixtureScanTransport.results(scanId, undefined, signal),
    enabled: demo && enabled && scan.isSuccess && scan.data.scanId === scanId,
    retry: false,
  });
  const active = showSnapshot && !!scan.data && isActiveScanState(scan.data.state);
  const lastUpdated =
    !demo && showSnapshot && scan.dataUpdatedAt ? new Date(scan.dataUpdatedAt).toISOString() : null;
  const reportReady =
    lastUpdated && !staleSnapshot && (scan.data?.state === 'completed' || scan.data?.state === 'partial');
  const { tabbedReport, showSummary, showChat, showScore, translationStatus } = reportPresentation({
    status: reportStatus,
    demo,
    live: !!live,
    active,
    stale: staleSnapshot,
  });

  useScanStatusHints({ demo, active, transport, queryClient, scanId, scope });
  const wasActive = useRef(false);
  useLayoutEffect(() => {
    const finished = wasActive.current && reportReady;
    wasActive.current = active;

    if (!finished) {
      return;
    }

    const focused = document.activeElement;

    if (focused?.id === reportCoverageIds.disclosure && !focused.closest('[hidden], [inert]')) {
      // The chat launcher occupies the bottom right corner of the newly published report.
      focused.scrollIntoView?.({ block: 'center', behavior: 'instant' });
    }
  }, [active, reportReady]);

  const reportData = demo && scan.isSuccess && report.isSuccess ? report.data : undefined;
  const { pendingChecks, coverage } = reportCoverage({ demo, active, snapshot, checkSnapshot, reportData });
  const navigation = useReportNavigation({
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

  const { location, filter, changeFilter, navigateSource } = navigation;
  const visit = useFindingsVisit(scope, scanId, demo);
  const chooseCategory = useFindingsCategory({
    initialCategory: visit.initial?.category,
    location,
    navigate,
    demo,
    showSnapshot,
    staleSnapshot,
    filter,
    changeFilter,
  });

  // Both panels reset on any change to the full snapshot or its session.
  const snapshotKey = showSummary || showChat ? JSON.stringify([scope, reportStatus]) : null;

  function jumpToSummarySection(hash: string) {
    if (hash !== location.hash) {
      void navigate({ pathname: location.pathname, search: location.search, hash }, { replace: true });
    }
  }

  return (
    <ScoreEvidenceContext.Provider value={evidence.capture}>
      <ScanShell demo={demo} compact>
        <section
          className="scan-a1-detail report-v2"
          aria-labelledby="scan-detail"
          onClickCapture={pdfNavigation.onClickCapture}
        >
          {pdfNavigation.dialog}
          <ScanDetailHeader
            demo={demo}
            title={
              !demo && (active || waitingForCancelledResults)
                ? 'Ход проверки'
                : showStatusRetry && !showSnapshot
                  ? 'Статус недоступен'
                  : 'Отчёт по образу'
            }
            headingRef={statusHeading}
            snapshot={canShowSnapshot ? scan.data : undefined}
            stale={staleSnapshot}
            loadingReport={loadingReport}
            actions={
              showStatusRetry ? (
                <GuardedButton
                  ref={trackStatusRetry}
                  className="report-v2__new-scan aria-disabled:cursor-wait aria-disabled:opacity-75"
                  aria-disabled={statusRequestPending || undefined}
                  onClick={() => {
                    setRetriedError(scan.errorUpdateCount);
                    void scan.refetch({ cancelRefetch: false });
                  }}
                >
                  {statusRequestPending ? 'Получаем статус…' : 'Попробовать ещё раз'}
                </GuardedButton>
              ) : reportStatus && isSavedScan(reportStatus) ? (
                <ImageReportPdfButton
                  status={reportStatus}
                  transport={transport}
                  demo={demo}
                  scope={scope}
                  onAccessLost={onReportSessionExpired}
                  buttonRef={trackPdfButton}
                  requestRef={pdfNavigation.requestRef}
                />
              ) : null
            }
          >
            {waitingForCancelledResults ? (
              <ScanDetailStatus state="cancelled" active={false}>
                <p role="status">
                  {statusRequestPending ? 'Загружаем результаты…' : 'Ожидаем обновления результатов.'}
                </p>
              </ScanDetailStatus>
            ) : reportStatus ? (
              <ScanDetailStatus state={reportStatus.state} active={active}>
                {active ? <ScanProgressPanel scan={reportStatus} observedAt={scan.dataUpdatedAt} /> : null}
                {lastUpdated ? <ScanUpdatedStatus updatedAt={lastUpdated} /> : null}
                {reportReady ? (
                  <p>
                    {reportStatus.state === 'partial' ? 'Частичный отчёт готов.' : 'Отчёт готов.'}{' '}
                    <a ref={resultsLink} href={`#${scanReportOutcomeId}`}>
                      К результатам проверки
                    </a>
                  </p>
                ) : null}
              </ScanDetailStatus>
            ) : null}
          </ScanDetailHeader>
          {reportStatus && !staleSnapshot ? (
            <ScanStatusAnnouncement key={JSON.stringify([demo, scope, scanId])} scan={reportStatus} />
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
              <p role="status" className="sr-only">
                Загружаем отчёт…
              </p>
              <div className="scan-a1__panel grid gap-4" data-report-loading="">
                <TextLoadingSkeleton />
              </div>
            </>
          ) : null}
          {!demo && live?.scope[2] && reportStatus && !staleSnapshot && scan.isFetchedAfterMount ? (
            <ScanSbomWatchToggle owner={live.scope[2]} status={reportStatus} />
          ) : null}
          {reportStatus ? (
            <ScanReportTabs
              navigation={navigation}
              tabbed={tabbedReport}
              active={active}
              overview={
                <>
                  <ScanReportOverview
                    status={reportStatus}
                    onShowFindings={navigation.handleOverviewFindings}
                    onShowCoverage={navigation.handleOverviewCoverage}
                  />
                  {showScore && (
                    <>
                      <SecurityScore
                        status={reportStatus}
                        counts={evidence.counts}
                        detailsRef={scoreDetails}
                      />
                      <ReportPageSessionExpiryContext.Provider value={onReportSessionExpired}>
                        <RemediationPlan
                          status={reportStatus}
                          transport={transport}
                          scope={demo ? ['fixture'] : scope}
                          demo={demo}
                          onNavigateSource={navigateSource}
                        />
                      </ReportPageSessionExpiryContext.Provider>
                    </>
                  )}
                </>
              }
              details={
                <ScanTechnicalDetails
                  key="scan-details"
                  demo={demo}
                  status={reportStatus}
                  scanId={scanId}
                  terminalProgress={
                    !active ? (
                      <details className="scan-a1__technical scan-a1__terminal-progress">
                        <summary>Ход проверки</summary>
                        <ScanProgressPanel scan={reportStatus} />
                      </details>
                    ) : null
                  }
                  cancellation={
                    <ScanCancellationControls
                      triggerRef={trackCancel}
                      fallbackRef={statusHeading}
                      canCancel={
                        !demo && transport.capabilities.cancel && canCancelScanState(reportStatus.state)
                      }
                      staleSnapshot={staleSnapshot}
                      pending={cancellation.isPending}
                      onCancel={() => cancellation.mutate(scanId)}
                    />
                  }
                />
              }
              renderFindings={(visible) => (
                <ScanFindingsSection
                  demo={demo}
                  vulnerabilitiesUnavailable={demo && !checkSnapshot?.requested.includes('vuln')}
                  filter={filter}
                  disabled={staleSnapshot}
                  onFilterChange={chooseCategory}
                  configuration={
                    reportStatus.config ? <ReportImageConfiguration config={reportStatus.config} /> : null
                  }
                >
                  <AdvisoryTranslationScope status={translationStatus} visible={visible}>
                    <ReportPageSessionExpiryContext.Provider value={onReportSessionExpired}>
                      <FindingsVisit.Provider value={visit}>
                        <ScanReportSections
                          status={reportStatus}
                          transport={transport}
                          scope={scope}
                          demo={demo}
                          filter={filter}
                          findingsVisible={visible}
                          onResetFilter={() => chooseCategory('all')}
                        />
                      </FindingsVisit.Provider>
                    </ReportPageSessionExpiryContext.Provider>
                  </AdvisoryTranslationScope>
                </ScanFindingsSection>
              )}
              renderCoverage={(visible) => (
                <ReportCoverage
                  status={reportStatus}
                  coverage={coverage}
                  pendingChecks={pendingChecks}
                  vulnEntry={vulnEntry}
                  active={active}
                  open={navigation.coverageOpen}
                  visible={visible}
                  scope={scope}
                  demo={demo}
                  isSnapshotVerified={() => snapshotGuard.retainable && !snapshotGuard.accessFailure}
                  onOpenChange={navigation.setCoverageOpen}
                />
              )}
              renderSummary={
                showSummary
                  ? (visible) => (
                      <ScanSummaryPanel
                        key={`summary:${snapshotKey}`}
                        status={reportStatus}
                        transport={transport}
                        reportLocation={location}
                        onJumpToSection={jumpToSummarySection}
                        onNavigateSource={navigateSource}
                        visible={visible}
                      />
                    )
                  : null
              }
              chat={
                showChat ? (
                  <ScanChatWidget
                    key={`chat:${snapshotKey}`}
                    controlRef={navigation.chatWidget}
                    draftScope="image"
                    onShowScore={showScoreDetails}
                    status={reportStatus}
                    transport={transport}
                    onNavigateSource={navigateSource}
                  />
                ) : null
              }
            />
          ) : null}
        </section>
      </ScanShell>
    </ScoreEvidenceContext.Provider>
  );
}

function reportCoverage({
  demo,
  active,
  snapshot,
  checkSnapshot,
  reportData,
}: {
  demo: boolean;
  active: boolean;
  snapshot: ScanStatus | undefined;
  checkSnapshot: ReturnType<typeof scanCheckSnapshot> | undefined;
  reportData: ScanResults | undefined;
}) {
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
              failureDetail: result?.failureDetail,
              scannerVersion: result?.scannerVersion ?? undefined,
              checksVersion: result?.checksVersion,
              resourcePolicyVersion: result?.resourcePolicyVersion,
              pendingPublication: active && !!snapshot?.progress && !result,
            },
          ],
    );
  // Pinned comparison demos store coverage on the status; legacy demo fixtures use the results page.
  const useStatusCoverage = !demo || (snapshot && pinnedTarget(snapshot) !== null);
  const coverage = (useStatusCoverage ? statusCoverage : reportData?.coverage) ?? [];

  return { pendingChecks, coverage };
}

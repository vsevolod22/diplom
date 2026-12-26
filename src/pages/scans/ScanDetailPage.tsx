import { useCallback, useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';

import { ScanChatWidget } from '@/features/report-chat';
import { SecurityScore } from '@/features/security-score';
import { ScoreEvidenceContext, useScoreEvidence } from '@/features/security-score/scoreEvidence';
import { RemediationPlan } from '@/features/remediation-plan';
import { usePdfEvidenceNavigation } from '@/features/report-pdf';
import { ScanSummaryPanel } from '@/features/report-summary';
import {
  getStatusSnapshotGuard,
  scanStatusQueryKey,
  statusQueryOptions,
  useScanStatusHints,
} from '@/features/scan-status';
import { ReportCoverage, ReportImageConfiguration } from '@/features/scans/report';
import { useCoverageFocus, useScoreDetails } from './detail/useDetailFocus';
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
import type { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanCoverage, ScanResults, ScanStatus } from '@/shared/api/scans/scanTransport';
import { Alert } from '@/shared/ui/feedback/Alert';
import { useDetailStatus } from './detail/useDetailStatus';
import { TextLoadingSkeleton } from '@/shared/ui/loading/TextLoadingSkeleton';
import { ScanReportSections } from '@/features/scans/report/sections';
import { ScanReportOverview } from './detail/ScanReportOverview/ScanReportOverview';
import { ScanReportEvidencePage } from './detail/ScanReportEvidencePage/ScanReportEvidencePage';
import { ScanSbomWatchToggle } from '@/features/scan-sbom-watch';
import { ScanReportTabs } from './detail/ScanReportTabs/ScanReportTabs';
import { reportReadiness } from './detail/scanDetailReadiness';
import { ScanCancellationControls } from './detail/ScanCancellationControls/ScanCancellationControls';
import { renderScanStatusHeader } from './detail/ScanStatusHeader/ScanStatusHeader';
import { ScanFindingsSection } from './detail/ScanFindingsSection/ScanFindingsSection';
import { ScanTechnicalDetails } from './detail/ScanTechnicalDetails/ScanTechnicalDetails';
import { useFindingsCategory } from './detail/useFindingsCategory';
import { useReportNavigation } from './detail/useReportNavigation';
import { useHomeEntryScroll } from './useHomeEntryScroll';
import { canCancelScanState, useScanCancellation } from './detail/useScanCancellation';
import { parseScanReportEvidence } from '@/features/saved-report/evidence';
import { pinnedTarget } from '@/features/saved-report/target';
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
  const { scoreDetails, showScoreDetails } = useScoreDetails(snapshotGuard);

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
  const status = useDetailStatus(
    { scan, scanId, enabled, snapshotGuard },
    cancellation,
    reportSessionExpired,
  );
  const { showSnapshot, reportStatus, staleSnapshot, loadingReport, focus } = status;
  const checkSnapshot = reportStatus ? scanCheckSnapshot(reportStatus) : undefined;
  const vulnEntry = checkSnapshot?.entries.find((entry) => entry.check === 'vuln');
  const report = useQuery({
    queryKey: ['scan-results', 'fixture', scanId],
    queryFn: ({ signal }) => fixtureScanTransport.results(scanId, undefined, signal),
    enabled: demo && enabled && scan.isSuccess && scan.data.scanId === scanId,
    retry: false,
  });
  const readiness = reportReadiness(scan, status, demo, !!live);
  const { active, tabbedReport, showSummary, showChat, showScore, translationStatus } = readiness;

  useScanStatusHints({ demo, active, transport, queryClient, scanId, scope });
  useCoverageFocus(readiness);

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
          {renderScanStatusHeader(demo, status, readiness, {
            transport,
            scope,
            onAccessLost: onReportSessionExpired,
            requestRef: pdfNavigation.requestRef,
          })}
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
                      triggerRef={focus.trackCancel}
                      fallbackRef={focus.statusHeading}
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

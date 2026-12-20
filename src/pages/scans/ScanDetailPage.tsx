import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';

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
import {
  filterForReportSource,
  reportAnchor,
  reportCoverageIds,
  reportTabs,
} from '@/features/scans/report/navigation';
import { FindingsVisit, useFindingsVisit } from '@/features/scans/report/model/findingsVisit';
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
import { ScanReportOverview, scanReportOutcomeId } from './detail/ScanReportOverview/ScanReportOverview';
import { ScanReportEvidencePage } from './detail/ScanReportEvidencePage/ScanReportEvidencePage';
import { ScanSbomWatchToggle } from '@/features/scan-sbom-watch';
import { ReportPanel } from './detail/ReportPanel/ReportPanel';
import { ScanCancellationControls } from './detail/ScanCancellationControls/ScanCancellationControls';
import { ScanDetailHeader, ScanDetailStatus } from './detail/ScanDetailHeader/ScanDetailHeader';
import { ScanFindingsSection } from './detail/ScanFindingsSection/ScanFindingsSection';
import { ScanTechnicalDetails } from './detail/ScanTechnicalDetails/ScanTechnicalDetails';
import { ScanUpdatedStatus } from './detail/ScanUpdatedStatus/ScanUpdatedStatus';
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
  useLayoutEffect(() => {
    // Consume a focus handoff when the report (and its PDF action) is replaced by a denial.
    restoreFocus(enabled && !showStatusRetry);
  }, [enabled, showStatusRetry, restoreFocus, showSnapshot, snapshot?.state]);
  // Keep the toast identity across background polls. Only an explicit retry starts new feedback.
  const backgroundRetry = staleSnapshot && retriedError !== scan.errorUpdateCount;
  useErrorToast(
    showStatusError && (!statusRequestPending || backgroundRetry)
      ? reportSessionExpired
        ? 'Доступ к отчёту утрачен.'
        : waitingForCancelledResults
          ? 'Не удалось обновить результаты.'
          : staleSnapshot
            ? 'Не удалось обновить статус.'
            : showStatusRetry
              ? 'Не удалось загрузить статус проверки.'
              : 'Не удалось загрузить отчёт.'
      : null,
  );
  const cancelError = cancellation.error;
  const showCancelError =
    showSnapshot &&
    cancellation.isError &&
    scan.data?.state !== 'cancelling' &&
    scan.data?.state !== 'cancelled';
  useErrorToast(
    !showCancelError
      ? null
      : cancelError instanceof ScanAccessError
        ? cancelError.status === 401
          ? 'Сессия недействительна. Войдите заново.'
          : 'Нет доступа к отмене.'
        : cancelError instanceof ScanHttpError && [400, 409].includes(cancelError.status)
          ? 'Отмена отклонена.'
          : 'Отмена не подтверждена.',
  );
  const checkSnapshot = showSnapshot && scan.data ? scanCheckSnapshot(scan.data) : undefined;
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
  const tabbedReport = showSnapshot && !staleSnapshot && scan.data?.state === 'completed';
  const showSummary = tabbedReport && !demo && !!live;
  const showChat = !demo && !!live && showSnapshot && !staleSnapshot && !active;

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
              pendingPublication: active && !!scan.data?.progress && !result,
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

  const visit = useFindingsVisit(scope, scanId, demo);
  const restoreCategory = useRef(visit.initial?.category);
  const findingsEntry = useRef(location.key);
  useLayoutEffect(() => {
    if (!showSnapshot || staleSnapshot) {
      return;
    }

    const anchor = reportAnchor(location.hash);
    const changed = findingsEntry.current !== location.key;
    findingsEntry.current = location.key;
    const previous = restoreCategory.current;
    restoreCategory.current = undefined;

    if (!anchor?.category) {
      if (previous) {
        changeFilter(previous);
      }

      return;
    }

    // Back can leave focus in a portalled menu instead of on the overview target.
    if (
      !changed ||
      !document.querySelector('.scan-report-sections .scan-report-view-controls [aria-expanded="true"]')
    ) {
      return;
    }

    const target = filterForReportSource(anchor.category, demo);

    if (target === filter || !anchor.focusId) {
      return;
    }

    changeFilter(target);
    const id = anchor.focusId;
    const section = reportSourceTargets[anchor.category];
    // Let the browser finish restoring focus to the fragment's section first.
    requestAnimationFrame(() => {
      if (findingsEntry.current !== location.key) {
        return;
      }

      const heading = document.getElementById(id);

      if (
        (document.activeElement === document.body || document.activeElement?.id === section) &&
        heading &&
        !heading.closest('[hidden], [inert]')
      ) {
        heading.focus();
      }
    });
  }, [showSnapshot, staleSnapshot, changeFilter, location.hash, location.key, demo, filter]);
  function chooseCategory(value: string) {
    if (staleSnapshot) {
      return;
    }

    changeFilter(value);

    // A manually changed category supersedes the overview anchor in this history entry.
    if (reportAnchor(location.hash)?.category) {
      void navigate(
        { pathname: location.pathname, search: location.search, hash: '#scan-tab-findings' },
        { replace: true },
      );
    }
  }

  const statusDetails =
    showSnapshot && scan.data ? (
      <ScanTechnicalDetails
        key="scan-details"
        demo={demo}
        status={scan.data}
        scanId={scanId}
        terminalProgress={
          !active ? (
            <details className="scan-a1__technical scan-a1__terminal-progress">
              <summary>Ход проверки</summary>
              <ScanProgressPanel scan={scan.data} />
            </details>
          ) : null
        }
        cancellation={
          <ScanCancellationControls
            triggerRef={trackCancel}
            fallbackRef={statusHeading}
            canCancel={!demo && transport.capabilities.cancel && canCancelScanState(scan.data.state)}
            staleSnapshot={staleSnapshot}
            pending={cancellation.isPending}
            onCancel={() => cancellation.mutate(scanId)}
          />
        }
      />
    ) : null;

  const chatLink = showChat ? (
    <a ref={chatOpener} className="scan-a1__chat-action" href="#scan-report-chat" onClick={handleChatLink}>
      Задать вопрос
    </a>
  ) : null;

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
              ) : showSnapshot && scan.data && isSavedScan(scan.data) ? (
                <ImageReportPdfButton
                  status={scan.data}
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
            ) : showSnapshot && scan.data ? (
              <ScanDetailStatus state={scan.data.state} active={active}>
                {active ? <ScanProgressPanel scan={scan.data} observedAt={scan.dataUpdatedAt} /> : null}
                {lastUpdated ? <ScanUpdatedStatus updatedAt={lastUpdated} /> : null}
                {reportReady ? (
                  <p>
                    {scan.data.state === 'partial' ? 'Частичный отчёт готов.' : 'Отчёт готов.'}{' '}
                    <a ref={resultsLink} href={`#${scanReportOutcomeId}`}>
                      К результатам проверки
                    </a>
                  </p>
                ) : null}
              </ScanDetailStatus>
            ) : null}
          </ScanDetailHeader>
          {/* The keyed details panel moves after findings without closing its open sheet. */}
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
              <p role="status" className="sr-only">
                Загружаем отчёт…
              </p>
              <div className="scan-a1__panel grid gap-4" data-report-loading="">
                <TextLoadingSkeleton />
              </div>
            </>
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
            <Tabs.Root value={activeTab} activationMode="manual" onValueChange={activateTab}>
              <div onClick={handleOverviewLink}>
                <ScanReportOverview
                  status={scan.data}
                  onShowFindings={handleOverviewFindings}
                  onShowCoverage={handleOverviewCoverage}
                />
                {!active && !staleSnapshot && (
                  <>
                    <SecurityScore status={scan.data} counts={evidence.counts} detailsRef={scoreDetails} />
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
                    vulnerabilitiesUnavailable={demo && !checkSnapshot?.requested.includes('vuln')}
                    filter={filter}
                    disabled={staleSnapshot}
                    onFilterChange={chooseCategory}
                    configuration={
                      scan.data.config ? <ReportImageConfiguration config={scan.data.config} /> : null
                    }
                  >
                    <AdvisoryTranslationScope
                      status={!demo && live && !staleSnapshot && !active ? scan.data : null}
                      visible={!tabbedReport || activeTab === 'findings'}
                    >
                      <ReportPageSessionExpiryContext.Provider value={onReportSessionExpired}>
                        <FindingsVisit.Provider value={visit}>
                          <ScanReportSections
                            status={scan.data}
                            transport={transport}
                            scope={scope}
                            demo={demo}
                            filter={filter}
                            findingsVisible={!tabbedReport || activeTab === 'findings'}
                            onResetFilter={() => chooseCategory('all')}
                          />
                        </FindingsVisit.Provider>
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
                      onJumpToSection={(hash) => {
                        if (hash !== location.hash) {
                          void navigate(
                            { pathname: location.pathname, search: location.search, hash },
                            { replace: true },
                          );
                        }
                      }}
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
                  draftScope="image"
                  onShowScore={!active && !staleSnapshot ? showScoreDetails : undefined}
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

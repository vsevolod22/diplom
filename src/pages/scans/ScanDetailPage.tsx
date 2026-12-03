import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';

import { ScanChatWidget } from '@/features/report-chat';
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
import { reportSourceTargets } from '@/features/report-sources/navigation';
import { AdvisoryTranslationScope } from '@/features/advisory-translation';
import { ScanShell } from '@/widgets/scan-shell';
import { useLiveScanSession } from '@/features/scans/liveScanContext';


import { ScanStatusAnnouncement } from '@/features/scans/ScanStatusAnnouncement';
import { ScanProgressPanel } from '@/features/scans/ScanProgressPanel';
import { scanCheckLabels, scanCheckSnapshot } from '@/features/scans/scanProgressPresentation';

import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanCoverage } from '@/shared/api/scans/scanTransport';
import { Alert, Skeleton } from '@/shared/ui/scan-primitives';
import { ScanReportSections } from '@/features/scans/report/sections';
import { ScanReportOverview } from './ScanReportOverview';
import { ScanReportEvidencePage } from './ScanReportEvidencePage';
import { ScanSbomWatchToggle } from '@/features/scan-sbom-watch';
import { ReportPanel } from './detail/ReportPanel';
import { ScanCancellationControls } from './detail/ScanCancellationControls';
import { ScanDetailHeader, ScanDetailStatus } from './detail/ScanDetailHeader';
import { ScanFindingsSection } from './detail/ScanFindingsSection';
import { ScanCancelledNotice, ScanTechnicalDetails } from './detail/ScanTechnicalDetails';
import { useReportNavigation } from './detail/useReportNavigation';
import { canCancelScanState, useScanCancellation } from './detail/useScanCancellation';
import { parseScanReportEvidence } from '@/features/saved-report/evidence';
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
  const statusRequestPending = scan.fetchStatus !== 'idle';
  const loadingReport = scan.isPending && enabled;
  // With no data, a retry clears isError until it settles, but the query remembers the last failure.
  const showStatusRetry =
    enabled &&
    !snapshotGuard.accessFailure &&
    !(scan.error instanceof ScanAccessError) &&
    (scan.isError || (scan.isPending && statusRequestPending && scan.errorUpdateCount > 0));
  const statusHeading = useRef<HTMLHeadingElement>(null);
  const removedRetry = useRef<HTMLButtonElement | null>(null);
  const trackStatusRetry = useCallback((button: HTMLButtonElement | null) => {
    if (!button) return;
    return () => {
      // The body may have focus after removal even if the user had already left the button.
      const doc = button.ownerDocument;
      if (doc.activeElement === button && doc.hasFocus()) removedRetry.current = button;
    };
  }, []);
  useLayoutEffect(() => {
    const button = removedRetry.current;
    removedRetry.current = null;
    if (showStatusRetry || !enabled || !button || button.isConnected) return;
    const doc = button.ownerDocument;
    if (doc.activeElement === doc.body) statusHeading.current?.focus();
  }, [enabled, showStatusRetry]);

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

  const realtime = useScanStatusHints({ demo, active, transport, queryClient, scanId, scope });

  const reportData = demo && scan.isSuccess && report.isSuccess ? report.data : undefined;
  const pendingChecks = demo
    ? []
    : (checkSnapshot?.entries.filter((item) => item.outcome === null).map((item) => item.check) ?? []);
  const liveCoverage: Array<ScanCoverage & { pendingPublication?: boolean }> | undefined = demo
    ? undefined
    : checkSnapshot?.entries.flatMap(({ check, outcome, result }) =>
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
  const coverage: Array<ScanCoverage & { pendingPublication?: boolean }> =
    liveCoverage ?? reportData?.coverage ?? [];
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
            <summary>Подробности · ход завершённой проверки</summary>
            <ScanProgressPanel scan={scan.data} />
          </details>
        ) : null}
        cancellation={
          <ScanCancellationControls
            canCancel={!demo && transport.capabilities.cancel && canCancelScanState(scan.data.state)}
            state={scan.data.state}
            staleSnapshot={staleSnapshot}
            pending={cancellation.isPending}
            failed={cancellation.isError}
            error={cancellation.error}
            statusFetching={scan.isFetching}
            onCancel={() => cancellation.mutate(scanId)}
            onCheckStatus={() => void scan.refetch({ cancelRefetch: false })}
          />
        }
      >
        {!demo && scan.data.state === 'cancelled' ? (
          <ScanCancelledNotice hasSavedResults={!!liveCoverage?.length} />
        ) : null}
      </ScanTechnicalDetails>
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
    <ScanShell demo={demo} compact>
      <section className="scan-a1-detail report-v2" aria-labelledby="scan-detail">
        <ScanDetailHeader
          demo={demo}
          title={!demo && active && !staleSnapshot ? 'Ход проверки' : 'Отчёт по образу'}
          headingRef={statusHeading}
          snapshot={showSnapshot ? scan.data : undefined}
          loadingReport={loadingReport}
        >
          {showSnapshot && scan.data ? (
            <ScanDetailStatus
              state={scan.data.state}
              active={active}
              realtimeLabel={
                !demo
                  ? active
                    ? {
                        connecting: 'SSE: подключаемся; статус обновляется через GET',
                        connected: 'SSE: подключён; этап подтверждается GET',
                        reconnecting: 'SSE: переподключение; статус обновляется через GET',
                        polling: 'SSE: недоступен; статус обновляется через GET',
                      }[realtime]
                    : scan.data.state === 'cancelled'
                      ? 'Скан отменён; realtime остановлен'
                      : 'Скан завершён; realtime остановлен'
                  : undefined
              }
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
              Войдите, чтобы открыть доступный вам отчёт
            </Link>
            .
          </Alert>
        ) : null}
        {loadingReport ? (
          <>
            <p role="status" className="sr-only">Загружаем отчёт…</p>
            <div className="scan-a1__panel grid gap-4" data-report-loading="">
              <Skeleton className="h-5 w-48 max-w-full" />
              <Skeleton className="h-3 w-full max-w-lg" />
              <Skeleton className="h-3 w-3/4 max-w-sm" />
            </div>
          </>
        ) : null}
        {scan.isError || showStatusRetry ? (
          <Alert role={scan.isError ? 'alert' : undefined} tone={scan.isError ? 'danger' : 'neutral'}>
            {scan.isError ? (
              <p>
                {staleSnapshot && showSnapshot
                  ? 'Не удалось обновить статус. Показан последний подтверждённый снимок. Отмена и действия с отчётом недоступны до успешного обновления.'
                  : 'Не удалось получить данные скана. Его существование и доступность не подтверждены.'}
              </p>
            ) : null}
            {showStatusRetry ? (
              <button
                ref={trackStatusRetry}
                type="button"
                className="scan-button scan-button--secondary aria-disabled:cursor-wait aria-disabled:opacity-75"
                aria-disabled={statusRequestPending || undefined}
                onClick={() => {
                  if (!statusRequestPending) void scan.refetch({ cancelRefetch: false });
                }}
              >
                {statusRequestPending ? 'Получаем статус…' : 'Обновить статус'}
              </button>
            ) : null}
          </Alert>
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
              <ScanReportOverview
                status={scan.data}
                onShowFindings={handleOverviewFindings}
                onShowCoverage={handleOverviewCoverage}
              />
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
                  configuration={!demo && scan.data.config ? (
                    <ReportImageConfiguration config={scan.data.config} />
                  ) : null}
                >
                  <AdvisoryTranslationScope
                    status={!demo && live && !staleSnapshot && !active ? scan.data : null}
                  >
                    <ScanReportSections
                      status={scan.data}
                      transport={transport}
                      scope={scope}
                      demo={demo}
                      filter={filter}
                      onResetFilter={() => changeFilter('all')}
                    />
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
  );
}

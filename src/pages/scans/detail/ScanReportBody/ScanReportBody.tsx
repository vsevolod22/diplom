import { ScanChatWidget } from '@/features/report-chat';
import { SecurityScore } from '@/features/security-score';
import { RemediationPlan } from '@/features/remediation-plan';
import { ScanSummaryPanel } from '@/features/report-summary';
import { ReportCoverage, ReportImageConfiguration } from '@/features/scans/report';
import { FindingsVisit } from '@/features/scans/report/model/findingsVisit';
import { ReportPageSessionExpiryContext } from '@/features/scans/report/pageSession';
import { AdvisoryTranslationScope } from '@/features/advisory-translation';
import { ScanProgressPanel } from '@/features/scans/ui/ScanProgressPanel/ScanProgressPanel';
import { ScanReportSections } from '@/features/scans/report/sections';
import { ScanReportOverview } from '../ScanReportOverview/ScanReportOverview';
import { ScanReportTabs } from '../ScanReportTabs/ScanReportTabs';
import { ScanCancellationControls } from '../ScanCancellationControls/ScanCancellationControls';
import { ScanFindingsSection } from '../ScanFindingsSection/ScanFindingsSection';
import { ScanTechnicalDetails } from '../ScanTechnicalDetails/ScanTechnicalDetails';
import { canCancelScanState } from '../useScanCancellation';
import type { useScanDetail } from '../useScanDetail';

type Panels = NonNullable<ReturnType<typeof useScanDetail>['panels']>;

export function renderScanReportBody({
  demo,
  scanId,
  scope,
  transport,
  reportStatus,
  staleSnapshot,
  snapshotGuard,
  readiness,
  navigation,
  onReportSessionExpired,
  focus,
  cancellation,
  score,
  counts,
  checkSnapshot,
  vulnEntry,
  coverage,
  visit,
  chooseCategory,
  snapshotKey,
  jumpToSummarySection,
}: Panels) {
  const { active, tabbedReport, showSummary, showChat, showScore, translationStatus } = readiness;
  const { filter, location, navigateSource } = navigation;

  return (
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
              <SecurityScore status={reportStatus} counts={counts} detailsRef={score.scoreDetails} />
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
              canCancel={!demo && transport.capabilities.cancel && canCancelScanState(reportStatus.state)}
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
          coverage={coverage.coverage}
          pendingChecks={coverage.pendingChecks}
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
            onShowScore={score.showScoreDetails}
            status={reportStatus}
            transport={transport}
            onNavigateSource={navigateSource}
          />
        ) : null
      }
    />
  );
}

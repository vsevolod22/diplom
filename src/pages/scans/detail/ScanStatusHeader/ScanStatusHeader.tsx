import type { ComponentProps } from 'react';
import { ImageReportPdfButton } from '@/features/report-pdf';
import { ScanProgressPanel } from '@/features/scans/ui/ScanProgressPanel/ScanProgressPanel';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { scanReportOutcomeId } from '../ScanReportOverview/ScanReportOverview';
import { ScanDetailHeader, ScanDetailStatus } from '../ScanDetailHeader/ScanDetailHeader';
import { ScanUpdatedStatus } from '../ScanUpdatedStatus/ScanUpdatedStatus';
import { isSavedScan } from '@/features/saved-report/target';
import type { reportReadiness } from '../scanDetailReadiness';
import type { useDetailStatus } from '../useDetailStatus';

type Status = ReturnType<typeof useDetailStatus>;
type Readiness = ReturnType<typeof reportReadiness>;
type PdfOptions = Pick<
  ComponentProps<typeof ImageReportPdfButton>,
  'transport' | 'scope' | 'onAccessLost' | 'requestRef'
>;

function headerActions(demo: boolean, status: Status, pdf: PdfOptions) {
  const { showStatusRetry, statusRequestPending, reportStatus, focus, retryStatus } = status;

  if (showStatusRetry) {
    return (
      <GuardedButton
        ref={focus.trackStatusRetry}
        className="report-v2__new-scan aria-disabled:cursor-wait aria-disabled:opacity-75"
        aria-disabled={statusRequestPending || undefined}
        onClick={retryStatus}
      >
        {statusRequestPending ? 'Получаем статус…' : 'Попробовать ещё раз'}
      </GuardedButton>
    );
  }

  return reportStatus && isSavedScan(reportStatus) ? (
    <ImageReportPdfButton
      status={reportStatus}
      transport={pdf.transport}
      demo={demo}
      scope={pdf.scope}
      onAccessLost={pdf.onAccessLost}
      buttonRef={focus.trackPdfButton}
      requestRef={pdf.requestRef}
    />
  ) : null;
}

function headerStatus(status: Status, { active, observedAt, lastUpdated, reportReady }: Readiness) {
  const { waitingForCancelledResults, statusRequestPending, reportStatus, focus } = status;

  if (waitingForCancelledResults) {
    return (
      <ScanDetailStatus state="cancelled" active={false}>
        <p role="status">
          {statusRequestPending ? 'Загружаем результаты…' : 'Ожидаем обновления результатов.'}
        </p>
      </ScanDetailStatus>
    );
  }

  return reportStatus ? (
    <ScanDetailStatus state={reportStatus.state} active={active}>
      {active ? <ScanProgressPanel scan={reportStatus} observedAt={observedAt} /> : null}
      {lastUpdated ? <ScanUpdatedStatus updatedAt={lastUpdated} /> : null}
      {reportReady ? (
        <p>
          {reportStatus.state === 'partial' ? 'Частичный отчёт готов.' : 'Отчёт готов.'}{' '}
          <a ref={focus.resultsLink} href={`#${scanReportOutcomeId}`}>
            К результатам проверки
          </a>
        </p>
      ) : null}
    </ScanDetailStatus>
  ) : null;
}

export function renderScanStatusHeader(demo: boolean, status: Status, readiness: Readiness, pdf: PdfOptions) {
  const title =
    !demo && (readiness.active || status.waitingForCancelledResults)
      ? 'Ход проверки'
      : status.showStatusRetry && !status.showSnapshot
        ? 'Статус недоступен'
        : 'Отчёт по образу';

  return (
    <ScanDetailHeader
      demo={demo}
      title={title}
      headingRef={status.focus.statusHeading}
      snapshot={status.headerSnapshot}
      stale={status.staleSnapshot}
      loadingReport={status.loadingReport}
      actions={headerActions(demo, status, pdf)}
    >
      {headerStatus(status, readiness)}
    </ScanDetailHeader>
  );
}

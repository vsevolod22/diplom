import { ScoreEvidence } from '@/features/security-score/scoreEvidence';
import type { VulnReportQuery } from '@/shared/api/scans/reportView';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { severityFilterLabel } from '../../../controls';
import { ReportDetailsDialog } from '../../../ui/ReportDetailsDialog/ReportDetailsDialog';
import { VulnPageTriage } from '../../../ui/VulnPageTriage/VulnPageTriage';
import { VulnerabilityCoverage } from '../../../ui/VulnerabilityCoverage/VulnerabilityCoverage';
import { CveDbSection } from '../CveDbSection/CveDbSection';
import { vulnPageSummary, type CheckedVulnPage } from '../model/vulnPageSummary';

type Props = {
  page: CheckedVulnPage;
  severity: VulnReportQuery['severity'];
  status: ScanStatus;
};

export function VulnSummary({ page, severity, status }: Props) {
  const { emptyFilterResult, singlePage, pageIsWholeReport, pageCounts, reportCounts, uniqueCounts } =
    vulnPageSummary(page, severity);
  const countsLabel = pageIsWholeReport ? `Весь отчёт: ${reportCounts}` : `На странице: ${pageCounts}`;

  return (
    <>
      {singlePage ? <ScoreEvidence status={status} rows={page.findings} /> : null}
      <div className="report-v2__result-context">
        {emptyFilterResult ? (
          <p className="scan-vuln-empty">По фильтру «{severityFilterLabel(severity)}» ничего не найдено.</p>
        ) : null}
        <VulnerabilityCoverage os={page.os} node={page.node} />
        <div className="report-check-summary">
          {page.identifierCounts && !emptyFilterResult ? (
            <p className="report-check-summary__counts">
              {`${countsLabel} · уникальных ID: ${uniqueCounts}.`}
            </p>
          ) : null}
          <ReportDetailsDialog
            triggerLabel="Подробности проверки"
            title="Проверки уязвимостей"
            description="Итоги сохранённого отчёта, параметры сканера и сведения о базе уязвимостей."
          >
            <section className="report-details-dialog__section" aria-label="Итоги проверки">
              <h4>Итоги проверки</h4>
              {page.identifierCounts ? (
                <p>
                  Весь сохранённый отчёт (до фильтров) — {reportCounts}.
                  {pageIsWholeReport ? null : ` На этой странице — ${pageCounts}.`}{' '}
                  {'Уникальных ID на странице: '}
                  {uniqueCounts}.
                </p>
              ) : null}
              <p>
                scanner {page.scannerVersion} · проверено {page.checkedAt}
                {status.perCheck?.vuln?.checksVersion
                  ? ` · checks ${status.perCheck.vuln.checksVersion}`
                  : ''}
              </p>
            </section>
            <VulnPageTriage findings={page.findings} />
            <CveDbSection page={page} />
          </ReportDetailsDialog>
        </div>
      </div>
    </>
  );
}

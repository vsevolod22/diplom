import { useId, type ReactNode } from 'react';
import { toast } from 'sonner';
import { downloadGitHubReport } from '@/shared/api/scans/githubReportExport';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { Button } from '@/shared/ui/actions/Button';
import { GITHUB_ADVISORY_SEVERITY_ORDER } from '../../githubAdvisoryOrder';
import type { ReportCoverage } from '../reportCoverage';
import { severityLabels, type AdvisoryFilters, type AdvisoryIndex } from '../reportFilters';
import { ReportSummary } from '../ReportSummary/ReportSummary';
import type { StageTab } from '../reportVisit';

function ReportExports({ report, pdfAction }: { report: GitHubSourceReport; pdfAction?: ReactNode }) {
  const headingId = useId();

  function download(format: Parameters<typeof downloadGitHubReport>[1]) {
    try {
      downloadGitHubReport(report, format);
    } catch {
      toast.error('Не удалось скачать файл.', { id: 'github-report-export' });
    }
  }

  return (
    <section className="github-source-report__panel" aria-labelledby={headingId}>
      <h3 id={headingId}>Экспорт</h3>
      <div className="github-source-report__actions">
        {pdfAction}
        <Button type="button" variant="secondary" onClick={() => download('cyclonedx')}>
          Список пакетов (CycloneDX)
        </Button>
        <Button type="button" variant="secondary" onClick={() => download('sarif')}>
          Находки (SARIF)
        </Button>
      </div>
    </section>
  );
}

type Props = {
  report: GitHubSourceReport;
  coverage: ReportCoverage;
  bySeverity: AdvisoryIndex['bySeverity'];
  headingId: string;
  advisoriesId: string;
  onOpenTab: (tab: StageTab) => void;
  onOpenAdvisories: (severity: AdvisoryFilters['severity']) => void;
  pdfAction?: ReactNode;
};

export function ReportOverview({
  report,
  coverage,
  bySeverity,
  headingId,
  advisoriesId,
  onOpenTab,
  onOpenAdvisories,
  pdfAction,
}: Props) {
  const hasAdvisories = report.vulnerabilities.findings.length > 0;
  const checked = report.vulnerabilities.outcome === 'checked';

  return (
    <div className="github-source-report__overview" data-severity-panel={hasAdvisories || undefined}>
      <ReportSummary report={report} coverage={coverage} onOpenTab={onOpenTab} />
      {hasAdvisories ? (
        <section className="github-source-report__panel" aria-labelledby={headingId}>
          <h3 id={headingId}>Уязвимости по серьёзности</h3>
          <div className="github-source-report__severity-counts">
            {GITHUB_ADVISORY_SEVERITY_ORDER.map((level) => {
              const count = bySeverity[level].length;

              return count > 0 ? (
                <Button
                  key={level}
                  type="button"
                  variant="secondary"
                  data-severity={level}
                  aria-controls={advisoriesId}
                  onClick={() => onOpenAdvisories(level)}
                >
                  <strong>{count}</strong> {severityLabels[level]}
                </Button>
              ) : (
                <span key={level} className="github-source-report__empty-severity">
                  <strong>{checked ? 0 : '—'}</strong> {severityLabels[level]}
                </span>
              );
            })}
          </div>
          <p className="github-source-report__muted">
            {checked ? 'По проверенным lock-файлам.' : '«—» означает, что итог по уровню неизвестен.'}
          </p>
          <Button
            type="button"
            variant="secondary"
            aria-controls={advisoriesId}
            onClick={() => onOpenAdvisories('')}
          >
            Все уязвимости
          </Button>
        </section>
      ) : null}
      <ReportExports report={report} pdfAction={pdfAction} />
    </div>
  );
}

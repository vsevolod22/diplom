import type { Ref } from 'react';
import { ScanCheckFailure } from '@/features/scans/ui/ScanCheckFailure/ScanCheckFailure';
import { canonicalAnalystReviewTime, type AnalystReviewTransport } from '@/shared/api/scans/analystReview';
import type { VulnReportQuery } from '@/shared/api/scans/reportView';
import type { ScanVuln } from '@/shared/api/scans/scanTransport';
import { reportCheckReason } from '../../../coverageLabels';
import type { SectionProps } from '../../../model/reportSectionModel';
import { cvePackageCounts } from '../../../model/groupVulnerabilityFindings';
import { FindingAnalystReview } from '../../../ui/FindingAnalystReview/FindingAnalystReview';
import { ReportDetailsDialog } from '../../../ui/ReportDetailsDialog/ReportDetailsDialog';
import { VulnAdvisoryCard } from '../../../ui/VulnAdvisoryCard/VulnAdvisoryCard';
import { VulnerabilityCoverage } from '../../../ui/VulnerabilityCoverage/VulnerabilityCoverage';
import { CveDbSection } from '../CveDbSection/CveDbSection';
import { VulnSummary } from '../VulnSummary/VulnSummary';

type Props = Pick<SectionProps, 'status' | 'demo' | 'dependencySource'> & {
  page: ScanVuln;
  severity: VulnReportQuery['severity'];
  label: string;
  listRef: Ref<HTMLUListElement> | undefined;
  review?: { key: string; transport: AnalystReviewTransport; digest: string };
};

function UnsupportedVulnPage({ page }: { page: Extract<ScanVuln, { outcome: 'unsupported' }> }) {
  return (
    <div className="scan-report-unavailable">
      {page.os?.outcome === 'unsupported' && page.os.reason === page.reason ? null : (
        <p>{reportCheckReason(page.reason)?.label ?? 'Причина не указана'}.</p>
      )}
      <p>
        Без результата нельзя сделать вывод об уязвимостях пакетов.
        {page.reason === 'OS_UNKNOWN'
          ? ' Для новой проверки выберите сборку, в которой сканер сможет определить поддерживаемую ОС.'
          : null}
        {page.reason === 'OS_EOL'
          ? ' Выберите образ на поддерживаемой версии ОС и проверьте его заново. Повтор той же сборки не обновит ОС.'
          : null}
      </p>
      {page.os || page.node ? <VulnerabilityCoverage os={page.os} node={page.node} /> : null}
      <ReportDetailsDialog
        triggerLabel="Сведения о базе уязвимостей"
        title="База уязвимостей"
        description="Сведения о сохранённой базе уязвимостей для этого отчёта."
      >
        <CveDbSection page={page} />
      </ReportDetailsDialog>
    </div>
  );
}

export function VulnPage({ page, status, demo, dependencySource, severity, label, listRef, review }: Props) {
  if (page.outcome === 'failed') {
    return <ScanCheckFailure detail={page.failureDetail} reason={page.reason ?? page.errorCode} />;
  }

  if (page.outcome === 'unsupported') {
    return <UnsupportedVulnPage page={page} />;
  }

  const packageCounts = cvePackageCounts(page.findings);
  const checkedAt = review && page.analystReviewKeys ? canonicalAnalystReviewTime(page.checkedAt) : undefined;

  return (
    <>
      <VulnSummary page={page} severity={severity} status={status} />
      <ul ref={listRef} className="scan-vuln-list" aria-label={`Находки ${label}`}>
        {page.findings.map((finding) => {
          const snapshotKey = page.analystReviewKeys?.[finding.findingId];

          return (
            <VulnAdvisoryCard
              key={finding.findingId}
              finding={finding}
              pagePackageCount={packageCounts.get(finding.cveId)}
              comparisonOrigin={{ scanId: status.scanId, demo }}
              dependencySource={dependencySource}
              analystReview={
                review && snapshotKey && checkedAt ? (
                  <FindingAnalystReview
                    key={review.key}
                    scanId={status.scanId}
                    findingId={finding.findingId}
                    digest={review.digest}
                    platform={page.platform}
                    checkedAt={checkedAt}
                    snapshotKey={snapshotKey}
                    transport={review.transport}
                  />
                ) : null
              }
            />
          );
        })}
      </ul>
    </>
  );
}

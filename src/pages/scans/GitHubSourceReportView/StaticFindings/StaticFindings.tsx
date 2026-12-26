import { useLayoutEffect, useRef } from 'react';
import { gitHubStaticAdvice } from '@/features/scans/report/model/findingAdvice';
import { FindingAdviceDetails } from '@/features/scans/report/ui/FindingAdviceDetails/FindingAdviceDetails';
import type { GitHubStaticCheck } from '@/shared/api/scans/githubReportExport';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import type { ReportCoverage } from '../reportCoverage';
import { CoverageReasonList, ReportFacts } from '../ReportFacts/ReportFacts';
import { ReportRows } from '../ReportRows/ReportRows';
import { stageHeadingIds, type FindingReveal } from '../reportVisit';

export function StaticFindings({
  check,
  result,
  coverage,
  reveal,
  page,
  onPageChange,
}: {
  check: GitHubStaticCheck;
  result: GitHubSourceReport[GitHubStaticCheck];
  coverage: ReportCoverage[GitHubStaticCheck];
  reveal: FindingReveal | null;
  page: number;
  onPageChange: (page: number) => void;
}) {
  const headingId = stageHeadingIds[check];
  const target = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (reveal) {
      target.current?.focus();
    }
  }, [reveal]);
  const isSecretCheck = check === 'secrets';
  const title = isSecretCheck ? 'Возможные секреты' : 'Конфигурация';
  const scope = isSecretCheck
    ? 'Текстовые файлы и файлы секретов; форматы ключей, без проверки действительности.'
    : 'Dockerfile и Compose: USER root и privileged.';

  return (
    <section className="github-source-report__panel" aria-labelledby={headingId}>
      <h3 id={headingId} tabIndex={-1}>
        {title}
      </h3>
      <ReportFacts result={result} message={coverage.message} scope={scope}>
        <div>
          <dt>Файлы</dt>
          <dd>{coverage.files}</dd>
        </div>
      </ReportFacts>
      {coverage.note ? <p className="github-source-report__scope">{coverage.note}</p> : null}
      {coverage.reasons.length > 0 ? (
        <CoverageReasonList label={`Причины пропуска на этапе «${title}»`} items={coverage.reasons} />
      ) : null}
      {result.findings.length > 0 ? (
        <ReportRows
          rows={result.findings}
          label={isSecretCheck ? 'Возможные секреты' : 'Находки конфигурации'}
          pageIndex={page}
          onPageChange={onPageChange}
          renderRow={(item, index) => {
            const advice = gitHubStaticAdvice(check, item);

            return (
              <div
                className="github-source-report__static"
                tabIndex={-1}
                ref={reveal?.index === index ? target : undefined}
              >
                <strong>{advice.title}</strong>
                <FindingAdviceDetails advice={advice} />
              </div>
            );
          }}
        />
      ) : null}
    </section>
  );
}

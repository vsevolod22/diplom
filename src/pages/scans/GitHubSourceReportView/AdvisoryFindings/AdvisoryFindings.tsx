import { useMemo, useRef, type Ref } from 'react';
import { gitHubVulnerabilityAdvice } from '@/features/scans/report/model/findingAdvice';
import { FindingAdviceDetails } from '@/features/scans/report/ui/FindingAdviceDetails/FindingAdviceDetails';
import { githubAdvisoryReference } from '@/shared/api/scans/githubReportExport';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { advisorySummaryForDisplay } from '@/shared/utils/advisorySummaryForDisplay';
import { GITHUB_ADVISORY_SEVERITY_ORDER, type GitHubAdvisory } from '../../githubAdvisoryOrder';
import { ReportFacts, ReportTime } from '../ReportFacts/ReportFacts';
import {
  advisoryFix,
  emptyFilters,
  filterAdvisories,
  severityLabels,
  type AdvisoryFilters,
  type AdvisoryIndex,
} from '../reportFilters';
import { ReportRows } from '../ReportRows/ReportRows';
import { stageHeadingIds, type GitHubReportVisit } from '../reportVisit';

const severityOptions = [
  { value: '', label: 'Все уровни' },
  ...GITHUB_ADVISORY_SEVERITY_ORDER.map((value) => ({ value, label: severityLabels[value] })),
];

function AdvisoryRow({
  item,
  commitUrl,
  focusRef,
}: {
  item: GitHubAdvisory;
  commitUrl: string;
  focusRef?: Ref<HTMLDivElement>;
}) {
  const reference = githubAdvisoryReference(item.id);
  const fix = advisoryFix(item);
  const advice = gitHubVulnerabilityAdvice(item, commitUrl);
  const summary = advisorySummaryForDisplay(item);

  return (
    <div className="github-source-report__advisory" tabIndex={-1} ref={focusRef}>
      <div className="github-source-report__row-heading">
        {reference ? (
          <a href={reference.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
            {reference.id}
          </a>
        ) : (
          <strong>Идентификатор недоступен</strong>
        )}
        <span className="github-source-report__severity-label" data-severity={item.severity}>
          {severityLabels[item.severity]}
        </span>
      </div>
      <div className="github-source-report__row-heading">
        <span>
          В lock-файле:{' '}
          <code>
            {item.packageName}@{item.installedVersion}
          </code>
        </span>
        {fix === null ? (
          <span className="github-source-report__muted">Версия с исправлением не указана</span>
        ) : (
          <span>
            {item.fixedVersions ? 'Версии' : 'Версия'} с исправлением по данным сканера: <code>{fix}</code>
          </span>
        )}
      </div>
      {summary ? <p className="github-source-report__muted">{summary}</p> : null}
      <FindingAdviceDetails advice={{ ...advice, links: [] }} />
    </div>
  );
}

type Props = {
  panelId: string;
  severityId: string;
  report: Pick<GitHubSourceReport, 'vulnerabilities' | 'commitUrl'>;
  message: string;
  index: AdvisoryIndex;
  view: Pick<GitHubReportVisit, 'filters' | 'page'>;
  onFiltersChange: (filters: AdvisoryFilters) => void;
  onPageChange: (page: number) => void;
  revealIndex?: number;
  revealedRow: Ref<HTMLDivElement>;
};

export function AdvisoryFindings({
  panelId,
  severityId,
  report: { vulnerabilities, commitUrl },
  message,
  index,
  view: { filters, page },
  onFiltersChange,
  onPageChange,
  revealIndex,
  revealedRow,
}: Props) {
  const headingId = stageHeadingIds.vulnerabilities;
  const searchField = useRef<HTMLInputElement>(null);
  const search = filters.search.trim().toLowerCase();
  const packageName = filters.packageName.trim().toLowerCase();
  const { severity } = filters;
  const rows = useMemo(
    () => filterAdvisories(index, { search, packageName, severity }),
    [index, packageName, search, severity],
  );
  const hasAdvisories = vulnerabilities.findings.length > 0;

  return (
    <section id={panelId} className="github-source-report__panel" aria-labelledby={headingId}>
      <h3 id={headingId} tabIndex={-1}>
        Уязвимости зависимостей
      </h3>
      <ReportFacts result={vulnerabilities} message={message} scope="Lock-файлы npm и база уязвимостей.">
        {vulnerabilities.dbUpdatedAt ? (
          <div>
            <dt>База</dt>
            <dd>
              обновлена <ReportTime value={vulnerabilities.dbUpdatedAt} />
            </dd>
          </div>
        ) : null}
      </ReportFacts>
      {hasAdvisories ? (
        <>
          <div className="github-source-report__filters">
            <label className="github-source-report__field">
              Поиск по уязвимостям
              <input
                type="search"
                ref={searchField}
                placeholder="CVE, GHSA или lock-файл"
                value={filters.search}
                onChange={(event) => onFiltersChange({ ...filters, search: event.target.value })}
              />
            </label>
            <div className="github-source-report__field">
              <label htmlFor={severityId}>Серьёзность</label>
              <ScanSelect
                id={severityId}
                value={severity}
                options={severityOptions}
                onValueChange={(value) =>
                  onFiltersChange({ ...filters, severity: value as AdvisoryFilters['severity'] })
                }
              />
            </div>
            <label className="github-source-report__field">
              Название пакета
              <input
                type="search"
                placeholder="Например, lodash"
                value={filters.packageName}
                onChange={(event) => onFiltersChange({ ...filters, packageName: event.target.value })}
              />
            </label>
          </div>
          <ReportRows
            rows={rows}
            label="Уязвимости"
            pageIndex={page}
            onPageChange={onPageChange}
            partial={vulnerabilities.outcome === 'partial'}
            resetFilters={() => {
              onFiltersChange(emptyFilters);
              searchField.current?.focus();
            }}
            rowKey={({ originalIndex }) => originalIndex}
            renderRow={({ item, originalIndex }) => (
              <AdvisoryRow
                item={item}
                commitUrl={commitUrl}
                focusRef={originalIndex === revealIndex ? revealedRow : undefined}
              />
            )}
          />
        </>
      ) : null}
    </section>
  );
}

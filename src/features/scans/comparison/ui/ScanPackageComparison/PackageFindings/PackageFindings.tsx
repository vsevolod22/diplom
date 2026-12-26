import type { ReactNode } from 'react';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { reportSourceTargets } from '@/features/report-sources/navigation';
import type { ComparedPackage, VulnRow } from '../../../analysis';
import { ScanSeverityComparison } from '../../ScanSeverityComparison/ScanSeverityComparison';
import { EvidenceSides } from '../EvidenceSides/EvidenceSides';
import { FindingLink } from '../FindingLink/FindingLink';
import type { ReportLinks, Side } from '../packageEvidence';

function FindingDetails({ row, side, report }: { row: VulnRow; side: Side; report: string }) {
  return (
    <FindingLink
      row={row}
      report={report}
      label={`Открыть ${row.cveId}, ${row.packageName} ${row.installedVersion} в отчёте ${side}`}
    >
      <code>{row.installedVersion}</code> / {row.severity}
    </FindingLink>
  );
}

function FindingRecords({ rows, side, report }: { rows: readonly VulnRow[]; side: Side; report: string }) {
  if (!rows.length) {
    return 'Нет записей';
  }

  return (
    <ul role="list">
      {rows.map((row) => (
        <li key={row.findingId}>
          <FindingDetails row={row} side={side} report={report} />
        </li>
      ))}
    </ul>
  );
}

type FindingGroupProps<Entry> = {
  title: string;
  rows: readonly Entry[];
  finding: (entry: Entry) => VulnRow;
  render: (entry: Entry) => ReactNode;
};

function FindingGroup<Entry extends { key: string }>({
  title,
  rows,
  finding,
  render,
}: FindingGroupProps<Entry>) {
  if (!rows.length) {
    return null;
  }

  return (
    <div className="scan-compare-packages__findings">
      <h4>{title}</h4>
      <ul role="list">
        {rows.map((entry) => (
          <li key={entry.key}>
            <strong>
              <code>{finding(entry).cveId}</code>
            </strong>
            {render(entry)}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PackageFindings({ item, reports }: { item: ComparedPackage; reports: ReportLinks }) {
  if (!item.added.length && !item.retained.length && !item.removed.length && !item.ambiguous.length) {
    return <p>Нет записей CVE в A и B.</p>;
  }

  function renderOneSidedGroup(side: Side) {
    const rows = side === 'B' ? item.added : item.removed;

    return (
      <FindingGroup
        title={`Только в ${side}`}
        rows={rows}
        finding={({ row }) => row}
        render={({ row }) => (
          <p>
            {`${side}: `}
            <FindingDetails row={row} side={side} report={reports[side]} />
          </p>
        )}
      />
    );
  }

  return (
    <div className="scan-compare-packages__groups">
      {renderOneSidedGroup('B')}
      <FindingGroup
        title="В обоих отчётах"
        rows={item.retained}
        finding={({ before }) => before}
        render={({ before, after, changed }) => (
          <>
            <EvidenceSides
              before={before}
              after={after}
              render={(row, side) => <FindingDetails row={row} side={side} report={reports[side]} />}
            />
            {changed && before.severity !== after.severity ? (
              <ScanSeverityComparison before={before} after={after} />
            ) : null}
          </>
        )}
      />
      {renderOneSidedGroup('A')}
      {item.removed.length ? (
        <WorkbenchLink
          className="scan-compare-packages__report-link"
          to={`${reports.B}#${reportSourceTargets.vuln}`}
        >
          Открыть результаты CVE в отчёте B
        </WorkbenchLink>
      ) : null}
      {item.ambiguous.length ? (
        <div className="scan-compare-packages__unmatched">
          <FindingGroup
            title="CVE не сопоставлены: несколько записей"
            rows={item.ambiguous}
            finding={({ before, after }) => before[0] ?? after[0]}
            render={({ before, after }) => (
              <EvidenceSides
                before={before}
                after={after}
                render={(rows, side) => <FindingRecords rows={rows} side={side} report={reports[side]} />}
              />
            )}
          />
        </div>
      ) : null}
    </div>
  );
}

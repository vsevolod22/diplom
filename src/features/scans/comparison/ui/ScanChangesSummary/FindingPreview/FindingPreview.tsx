import type { VulnRow } from '../../../analysis';
import { FindingLink } from '../../ScanPackageComparison/FindingLink/FindingLink';
import type { ReportLinks, Side } from '../../ScanPackageComparison/packageEvidence';
import type { CveSummary, ChangeSummary } from '../changeSummary';
import { PreviewList } from '../PreviewList/PreviewList';

function Finding({ row, report, side }: { row: VulnRow; report: string; side: Side }) {
  return (
    <>
      <FindingLink row={row} report={report} label={`${row.cveId}, ${row.packageName}: запись в ${side}`}>
        <code>{row.cveId}</code>
      </FindingLink>{' '}
      <span>
        {row.ecosystem} / {row.packageName}
      </span>
    </>
  );
}

export function FindingPreview({
  rows,
  title,
  side,
  reports,
}: {
  rows: CveSummary['added'];
  title: string;
  side: Side;
  reports: ReportLinks;
}) {
  return (
    <div className="scan-changes__card">
      <h3>
        {title}: {rows.length}
      </h3>
      <PreviewList
        rows={rows}
        renderRow={({ row }) => (
          <>
            <Finding row={row} report={reports[side]} side={side} />
            <p>
              {row.severity} · <code>{row.installedVersion}</code>
            </p>
          </>
        )}
      />
    </div>
  );
}

export function PriorityPreview({
  findings,
  user,
  reports,
}: Pick<ChangeSummary, 'findings' | 'user'> & { reports: ReportLinks }) {
  const rootRegression =
    user.comparable &&
    user.before.classification === 'NONZERO_UID' &&
    user.after.classification !== 'NONZERO_UID';
  const priorityCount = (findings?.priorities.length ?? 0) + Number(rootRegression);
  const comparable = Boolean(findings) || user.comparable;

  return (
    <div className="scan-changes__card scan-changes__priority">
      <h3>Подтверждённые приоритетные регрессии: {comparable ? priorityCount : 'нет данных'}</h3>
      {priorityCount ? (
        <PreviewList
          rows={findings?.priorities ?? []}
          leading={
            rootRegression ? (
              <li>
                <strong>USER перешёл на root</strong>
                <p>
                  A: ненулевой UID; B:{' '}
                  {user.after.classification === 'DEFAULT_ROOT' ? 'root по умолчанию' : 'явный UID 0'}.
                </p>
              </li>
            ) : null
          }
          renderRow={({ row, before }) => (
            <>
              <Finding row={row} report={reports.B} side="B" />
              <p>
                {before
                  ? `Оценка в отчётах: ${before.severity} → ${row.severity}`
                  : `Только в B · ${row.severity}`}
              </p>
            </>
          )}
        />
      ) : (
        <p>
          {comparable
            ? 'В доступных сопоставимых результатах приоритетные регрессии не подтверждены.'
            : 'Нет сопоставимых результатов CVE или USER для оценки регрессий.'}
        </p>
      )}
    </div>
  );
}

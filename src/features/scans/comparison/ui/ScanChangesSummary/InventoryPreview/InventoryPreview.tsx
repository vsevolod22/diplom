import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import type { SbomRow } from '@/features/saved-report';
import { versionTarget, type Side, type ReportLinks } from '../../ScanPackageComparison/packageEvidence';
import type { InventorySummary } from '../changeSummary';
import { PreviewList } from '../PreviewList/PreviewList';

function Version({ side, row, reports }: { side: Side; row: SbomRow; reports: ReportLinks }) {
  return (
    <span>
      {`${side}:`}{' '}
      <WorkbenchLink to={versionTarget(reports[side], row)}>
        <code>{row.version}</code>
      </WorkbenchLink>
    </span>
  );
}

export function InventoryPreview({ summary, reports }: { summary: InventorySummary; reports: ReportLinks }) {
  return (
    <div className="scan-changes__card">
      <h3>Изменения версий по SBOM: {summary.changed.length}</h3>
      <p>
        Записи SBOM: A — {summary.before}, B — {summary.after}.
      </p>
      <p>
        Пакеты: только в A — {summary.removed}, только в B — {summary.added}.
      </p>
      <PreviewList
        rows={summary.changed}
        renderRow={({ before, after }) => (
          <>
            <strong>
              {after.ecosystem} / {after.name}
            </strong>
            <div className="scan-changes__versions">
              <Version side="A" row={before} reports={reports} />
              <Version side="B" row={after} reports={reports} />
            </div>
          </>
        )}
      />
    </div>
  );
}

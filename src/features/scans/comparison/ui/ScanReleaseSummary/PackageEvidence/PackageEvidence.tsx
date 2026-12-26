import type { SbomRow } from '@/features/saved-report';
import { scanReportEvidenceHash } from '@/features/saved-report/evidence';
import { compareBulletinPackage } from '../../../analysis';
import { PackageEvidenceLink, UserEvidenceLinks } from '../ReleaseEvidenceLinks/ReleaseEvidenceLinks';
import type { ReleaseSummaryData } from '../releaseSummaryTypes';

export function PackageEvidence({
  query,
  snapshots,
  inventory,
  decision,
  reports,
}: ReleaseSummaryData & { query: SbomRow }) {
  const result = compareBulletinPackage(snapshots, inventory, query);

  if (result.kind === 'unavailable') {
    return <p>SBOM: {result.reason}</p>;
  }

  const { before, after } = result;
  const exactMatch = scanReportEvidenceHash({ kind: 'sbom', row: query });
  const disappeared = before.exact && !after.exact;
  const otherVersions = [before.otherVersions && 'A', after.otherVersions && 'B'].filter(Boolean).join(' и ');

  return (
    <>
      <p>
        <code>
          {query.ecosystem} / {query.name} / {query.version}
        </code>
      </p>
      <p>
        Точная версия в SBOM: A — {before.exact ? 'найдена' : 'не найдена'}, B —{' '}
        {after.exact ? 'найдена' : 'не найдена'}.
        {otherVersions ? ` Другие версии: в ${otherVersions}.` : null}
      </p>
      <div className="scan-release-summary__line">
        <PackageEvidenceLink side="A" reports={reports} exact={before.exact} exactMatch={exactMatch} />
        <PackageEvidenceLink side="B" reports={reports} exact={after.exact} exactMatch={exactMatch} />
      </div>
      {disappeared && decision.user.outcome === 'FAIL' ? (
        <p>
          <strong>USER в B: root.</strong> <UserEvidenceLinks decision={decision} reports={reports} />
        </p>
      ) : null}
    </>
  );
}

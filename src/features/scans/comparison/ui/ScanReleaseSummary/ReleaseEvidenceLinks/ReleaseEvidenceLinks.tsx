import type { ReactNode } from 'react';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { reportSourceTargets } from '@/features/report-sources/navigation';
import { reportCoverageIds } from '@/features/scans/report/navigation';
import { isComparisonFindingId } from '@/shared/api/scans/scanTransport';
import { scanReportEvidenceHash } from '@/features/saved-report/evidence';
import { userComparisonAnchor } from '../../../analysis';
import type { ReleaseEvidenceProps } from '../releaseSummaryTypes';

const coverage = `#${reportCoverageIds.heading}`;
const cveSection = `#${reportSourceTargets.vuln}`;

type PairLinksProps = Pick<ReleaseEvidenceProps, 'reports'> & { label: string; hash?: string };

export function ReportPairLinks({ reports, label, hash = coverage }: PairLinksProps) {
  return (
    <>
      <WorkbenchLink to={`${reports.A}${hash}`}>{`${label} A`}</WorkbenchLink>
      <WorkbenchLink to={`${reports.B}${hash}`}>{`${label} B`}</WorkbenchLink>
    </>
  );
}

export function CveEvidenceLinks({ decision, reports }: ReleaseEvidenceProps) {
  const example = decision.cve.example;
  const comparable = decision.cveComparable;

  return (
    <>
      <ReportPairLinks
        reports={reports}
        hash={comparable ? cveSection : coverage}
        label={comparable ? 'CVE в' : 'Охват CVE в'}
      />
      {comparable && example && isComparisonFindingId(example.findingId) ? (
        <WorkbenchLink
          to={`${reports.B}${scanReportEvidenceHash({ kind: 'vuln', findingId: example.findingId })}`}
          aria-label={`Пример в B: ${example.cveId}, ${example.packageName}`}
        >
          <code>{example.cveId}</code> в B
        </WorkbenchLink>
      ) : null}
    </>
  );
}

export function UserComparisonLink({ children }: { children: ReactNode }) {
  return (
    <a className="workbench-v2__text-link" href={`#${userComparisonAnchor}`}>
      {children}
    </a>
  );
}

export function UserEvidenceLinks({ decision, reports }: ReleaseEvidenceProps) {
  return decision.userDetailsVisible ? (
    <UserComparisonLink>Настройки USER в A и B</UserComparisonLink>
  ) : (
    <ReportPairLinks reports={reports} label="Охват USER в" />
  );
}

type PackageLinkProps = Pick<ReleaseEvidenceProps, 'reports'> & {
  side: 'A' | 'B';
  exact: boolean;
  exactMatch: string;
};

export function PackageEvidenceLink({ side, reports, exact, exactMatch }: PackageLinkProps) {
  return (
    <WorkbenchLink to={`${reports[side]}${exact ? exactMatch : coverage}`}>
      {exact ? `Точная запись SBOM ${side}` : `Охват SBOM в ${side}`}
    </WorkbenchLink>
  );
}

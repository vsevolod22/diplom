import type { SbomRow } from '@/features/saved-report';
import { scanReportEvidenceHash } from '@/features/saved-report/evidence';
import { isComparisonFindingId } from '@/shared/api/scans/scanTransport';
import type { VulnRow } from '../../analysis';

export type Side = 'A' | 'B';
export type ReportLinks = Readonly<Record<Side, string>>;

export function findingTarget(report: string, { findingId }: VulnRow) {
  return isComparisonFindingId(findingId)
    ? `${report}${scanReportEvidenceHash({ kind: 'vuln', findingId })}`
    : null;
}

export function versionTarget(report: string, row: SbomRow) {
  return `${report}${scanReportEvidenceHash({ kind: 'sbom', row })}`;
}

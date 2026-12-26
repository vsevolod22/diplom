import type { compareInventories, ReleaseDecision, ScanSnapshot } from '../../analysis';

type Reports = Readonly<Record<'A' | 'B', string>>;
export type ReleaseSummaryData = {
  decision: ReleaseDecision;
  snapshots: readonly [ScanSnapshot, ScanSnapshot];
  inventory: ReturnType<typeof compareInventories>;
  reports: Reports;
};

export type ReleaseEvidenceProps = Pick<ReleaseSummaryData, 'decision' | 'reports'>;

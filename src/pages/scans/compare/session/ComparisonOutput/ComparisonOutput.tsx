import type { ScanSnapshot } from '@/features/scans/comparison/analysis';
import {
  ComparisonVisit,
  ScanComparisonResults,
  ScanConfigComparison,
  ScanFindingFollowup,
} from '@/features/scans/comparison/presentation';
import type { ScanSummary } from '@/shared/api/scans/scanTransport';
import { CopyPair } from '../CopyPair/CopyPair';
import type { useCommittedComparison } from '../useCommittedComparison';

type Props = {
  applied: ReturnType<typeof useCommittedComparison>;
  snapshots: readonly [ScanSnapshot, ScanSnapshot];
  scans: readonly ScanSummary[];
  listPath: string;
  canCopyReleaseSummary?: () => boolean;
  onRetryInventory?: () => void;
};

export function ComparisonOutput({
  applied,
  onRetryInventory,
  snapshots,
  scans,
  listPath,
  canCopyReleaseSummary,
}: Props) {
  const { committed, shareSearch, visit, followupId, reassessment } = applied;
  const labelFor = (id: string) => scans.find((scan) => scan.scanId === id)?.targetLabel;

  return (
    <ComparisonVisit.Provider value={visit}>
      <ScanComparisonResults
        key={shareSearch}
        snapshots={snapshots}
        onRetryInventory={onRetryInventory}
        listPath={listPath}
        canCopyReleaseSummary={canCopyReleaseSummary}
        actions={<CopyPair key={shareSearch} search={shareSearch} />}
        reassessment={reassessment}
        followup={
          followupId ? <ScanFindingFollowup a={snapshots[0]} b={snapshots[1]} findingId={followupId} /> : null
        }
        supplement={<ScanConfigComparison a={snapshots[0]} b={snapshots[1]} />}
        selectors={[labelFor(committed.a), labelFor(committed.b)]}
      />
    </ComparisonVisit.Provider>
  );
}

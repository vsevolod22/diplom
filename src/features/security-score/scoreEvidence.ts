import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ScanStatus, VulnFinding } from '@/shared/api/scans/scanTransport';
import type { VulnerabilitySeverityCounts } from './calculateSecurityScore';

type Capture = (status: ScanStatus, findings: readonly VulnFinding[]) => void;
export const ScoreEvidenceContext = createContext<Capture | null>(null);

export function severityCounts(findings: readonly Pick<VulnFinding, 'severity'>[]) {
  const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 };
  for (const { severity } of findings) {
    counts[severity]++;
  }

  return counts;
}

// Only consume rows after their report owner has validated identity and paging.
// Keep the aggregate across filters, never across different status snapshots.
export function useScoreEvidence(snapshot?: ScanStatus) {
  const [whole, setWhole] = useState<{ status: ScanStatus; counts: VulnerabilitySeverityCounts }>();
  const capture = useCallback<Capture>((status, findings) => {
    const outcome = status.perCheck?.vuln;

    if (outcome?.outcome !== 'checked' || !findings.length || outcome.findingCount !== findings.length) {
      return;
    }

    if (new Set(findings.map(({ findingId }) => findingId)).size !== findings.length) {
      return;
    }

    const counts = severityCounts(findings);
    setWhole((prev) => (prev?.status === status ? prev : { status, counts }));
  }, []);

  return { capture, counts: whole && whole.status === snapshot ? whole.counts : undefined };
}

export function ScoreEvidence({ status, rows }: { status: ScanStatus; rows: readonly VulnFinding[] }) {
  const capture = useContext(ScoreEvidenceContext);
  useEffect(() => capture?.(status, rows), [capture, status, rows]);

  return null;
}

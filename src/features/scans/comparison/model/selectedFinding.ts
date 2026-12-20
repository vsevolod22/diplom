import { isCveId } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import type { ScanSnapshot } from './scanComparison';

export function selectedFinding(a: ScanSnapshot, findingId: string) {
  if (!findingId || a.invalidReports.includes('vuln')) {
    return;
  }

  const matches = a.vuln?.rows.filter((row) => row.findingId === findingId);

  return matches?.length === 1 && isCveId(matches[0].cveId) ? matches[0] : undefined;
}

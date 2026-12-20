import { comparisonFixture, compareDemoIds } from '@/shared/api/scans/scanComparisonFixture';
import { parseCurrentStatus, scanChecks } from '@/shared/api/scans/scanTransport';

export const checkedAt = '2026-11-01T10:00:00.000Z';
export const asOf = Date.parse(checkedAt);
export const publicationDeadline = Date.parse('2026-11-02T08:00:00.000Z');
export const dbExpiry = Date.parse('2026-11-15T08:00:00.000Z');

export function completeSecurityScan({
  vulnerabilities = 0,
  possibleSecrets = 0,
  root = false,
}: {
  vulnerabilities?: number;
  possibleSecrets?: number;
  root?: boolean;
} = {}) {
  const { status } = comparisonFixture(root ? compareDemoIds.a : compareDemoIds.b);

  return parseCurrentStatus({
    ...status,
    checks: scanChecks,
    identifierCounts: { cve: vulnerabilities, debianTemp: 0 },
    perCheck: {
      ...status.perCheck,
      vuln: { ...status.perCheck.vuln, findingCount: vulnerabilities },
      secret: {
        check: 'secret',
        coverage: 'image',
        outcome: 'checked',
        errorCode: null,
        scannerVersion: '0.69.3',
        findingCount: possibleSecrets,
        checkedAt,
      },
    },
  });
}

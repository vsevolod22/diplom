import { compareDemoDependencies, compareDemoIds, comparisonFixture } from './scanComparisonFixture';
import { parseCurrentSbom, parseCurrentStatus, parseCurrentVuln, type ScanResults } from './scanTransport';
import { scanChecks } from './types';
import { normalizeReportQuery, type VulnReportQuery } from './reportView';

export const fullDemoId = 'full-demo';

// The standalone training example has a simulated clock. Keep it fixed across
// all pages of this visit, independent of the historical comparison fixtures.
const clock = Math.floor(Date.now() / 60_000) * 60_000;
const stamp = (minutes: number) =>
  new Date(clock + minutes * 60_000).toISOString().replace('.000Z', '.000000000Z');

export function fullReportFixture(query?: VulnReportQuery) {
  const { status, sbom, vuln } = comparisonFixture(compareDemoIds.a);
  if (!('db' in vuln)) throw new Error('В примере отсутствует база CVE');
  const checkedAt = new Date(clock).toISOString();
  const metadata = {
    checkedAt,
    workerCheckedAt: clock,
    dbPolicy: { ...vuln.dbPolicy, evaluatedAt: clock },
    db: { ...vuln.db, updatedAt: stamp(-60), downloadedAt: stamp(-55), nextUpdate: stamp(1380) },
    usableUntil: stamp(14 * 1440 - 60),
  };
  const secret = {
    check: 'secret',
    coverage: 'image',
    outcome: 'checked',
    findingCount: 0,
    scannerVersion: sbom.scannerVersion,
    checkedAt,
    errorCode: null,
    checksVersion: status.perCheck.sbom.checksVersion,
  };
  const results: ScanResults = {
    findings: [],
    nextCursor: null,
    coverage: [
      {
        check: 'Secrets',
        status: 'checked',
        findingCount: 0,
        scannerVersion: secret.scannerVersion,
        checkedAt,
      },
    ],
  };
  return {
    status: parseCurrentStatus({
      ...status,
      scanId: fullDemoId,
      checks: scanChecks,
      perCheck: {
        ...status.perCheck,
        secret,
        sbom: { ...status.perCheck.sbom, checkedAt },
        vuln: { ...status.perCheck.vuln, ...metadata },
      },
    }),
    results,
    vuln: parseCurrentVuln(
      {
        ...vuln,
        ...metadata,
        ...(query
          ? {
              page: {
                version: 1,
                ...normalizeReportQuery('vuln', query),
                offset: 0,
                returnedCount: vuln.findings.length,
                totalCount: vuln.findings.length,
                matchedCount: vuln.findings.length,
              },
            }
          : {}),
      },
      query,
    ),
    sbom: parseCurrentSbom({ ...sbom, checkedAt }),
    dependencies: { ...compareDemoDependencies(compareDemoIds.a), scanId: fullDemoId },
  };
}

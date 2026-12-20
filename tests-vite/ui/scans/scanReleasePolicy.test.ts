// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  compareBulletinPackage,
  compareCveReassessment,
  compareInventories,
  compareVulnerabilities,
  evaluateReleaseDecision,
  type ScanSnapshot,
} from '@/features/scans/comparison/analysis';
import { loadScanComparison } from '@/features/scans/comparison/reports';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { countVulnerabilityIdentifiers } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import { compareDemoIds as ids, comparisonFixture } from '@/shared/api/scans/scanComparisonFixture';
import { parseCurrentStatus } from '@/shared/api/scans/scanTransport';

const loadPair = (a: string = ids.a, b: string = ids.b) =>
  loadScanComparison(fixtureScanTransport, a, b, new AbortController().signal);

const evaluate = (a: ScanSnapshot, b: ScanSnapshot, reevaluating = false) =>
  evaluateReleaseDecision([a, b], compareVulnerabilities(a, b), compareInventories(a, b), reevaluating);

function addCveRows({ status, vuln }: ScanSnapshot, ...rows: NonNullable<ScanSnapshot['vuln']>['rows']) {
  const coverage = status.perCheck?.vuln;

  if (!coverage || !vuln) {
    throw new Error('Expected a checked CVE report');
  }

  vuln.rows.push(...rows);
  coverage.findingCount = vuln.metadata.findingCount = vuln.rows.length;
  status.identifierCounts = vuln.metadata.identifierCounts = countVulnerabilityIdentifiers(vuln.rows);
}

describe('oci-release-v1', () => {
  it('passes when all three rules pass, without requiring Secrets', async () => {
    const [a, b] = await loadPair();
    expect(a.status.checks).not.toContain('secret');
    expect(b.status.checks).not.toContain('secret');
    expect(evaluate(a, b)).toStrictEqual({
      policyVersion: 'oci-release-v1',
      targets: {
        A: {
          scanId: a.status.scanId,
          digest: a.status.digest,
          platform: a.status.platform,
          updatedAt: a.status.updatedAt,
        },
        B: {
          scanId: b.status.scanId,
          digest: b.status.digest,
          platform: b.status.platform,
          updatedAt: b.status.updatedAt,
        },
      },
      outcome: 'PASS',
      cve: {
        ruleId: 'new-high-critical',
        outcome: 'PASS',
        reason: 'Новых записей HIGH/CRITICAL нет в сопоставимых отчётах CVE.',
        facts: { addedHighCritical: 0 },
      },
      user: {
        ruleId: 'user-root-regression',
        outcome: 'PASS',
        reason: 'В B подтверждён ненулевой числовой UID.',
        facts: { before: 'DEFAULT_ROOT', after: 'NONZERO_UID' },
      },
      coverage: {
        ruleId: 'required-coverage',
        outcome: 'PASS',
        reason: 'Подтверждены полные сопоставимые отчёты CVE и SBOM и сопоставимая проверка USER.',
        facts: { cveComparable: true, sbomComparable: true, userComparable: true },
      },
      userDetailsVisible: true,
      cveComparable: true,
      noLongerDetected: 1,
    });
  });

  it('fails for a confirmed new critical CVE even alongside a coverage gap', async () => {
    const [a, b] = await loadPair();
    const added = b.vuln?.rows.find((row) => row.cveId === 'CVE-2099-1003');

    if (!added) {
      throw new Error('Expected an added CVE fixture');
    }

    added.severity = 'CRITICAL';
    b.invalidReports.push('sbom');

    expect(evaluate(a, b)).toMatchObject({
      outcome: 'FAIL',
      cve: {
        ruleId: 'new-high-critical',
        outcome: 'FAIL',
        reason: 'В B появились записи HIGH/CRITICAL: 1.',
        example: added,
        facts: { addedHighCritical: 1 },
      },
      user: { outcome: 'PASS' },
      coverage: { outcome: 'INDETERMINATE' },
    });
  });

  it('fails for a confirmed root regression despite missing CVE and SBOM evidence', async () => {
    const [a, b] = await loadPair(ids.partial, ids.a);
    b.invalidReports.push('sbom');

    const decision = evaluate(a, b);
    expect(decision).toMatchObject({
      outcome: 'FAIL',
      cve: { outcome: 'INDETERMINATE', reason: expect.stringContaining('DB_UNAVAILABLE') },
      user: {
        ruleId: 'user-root-regression',
        outcome: 'FAIL',
        reason: expect.stringContaining('DEFAULT_ROOT'),
        facts: { before: 'NONZERO_UID', after: 'DEFAULT_ROOT' },
      },
      coverage: {
        outcome: 'INDETERMINATE',
        reason: 'Не подтверждены обязательные данные для сравнения: CVE, SBOM.',
        facts: { cveComparable: false, sbomComparable: false, userComparable: true },
      },
      cveComparable: false,
      noLongerDetected: 0,
    });
    expect(decision?.cve).not.toHaveProperty('facts');
    expect(decision?.cve).not.toHaveProperty('example');
  });

  it('does not pass on CVE and USER alone when the SBOM report is unconfirmed', async () => {
    const [a, b] = await loadPair();
    b.invalidReports.push('sbom');

    expect(evaluate(a, b)).toMatchObject({
      outcome: 'INDETERMINATE',
      cve: { outcome: 'PASS' },
      user: { outcome: 'PASS' },
      coverage: {
        ruleId: 'required-coverage',
        outcome: 'INDETERMINATE',
        reason: 'Не подтверждены обязательные данные для сравнения: SBOM.',
        facts: { cveComparable: true, sbomComparable: false, userComparable: true },
      },
    });
  });

  it.each([{ reason: 'SCAN_TIMEOUT' }, { errorCode: 'SCAN_FAILED' }])(
    'does not count a checked SBOM status carrying failure evidence (%o)',
    async (failure) => {
      const { status } = comparisonFixture(ids.b);
      const transport = {
        ...fixtureScanTransport,
        get: async (id: string, signal?: AbortSignal) =>
          id === ids.b
            ? parseCurrentStatus({
                ...status,
                perCheck: { ...status.perCheck, sbom: { ...status.perCheck.sbom, ...failure } },
              })
            : fixtureScanTransport.get(id, signal),
      };
      const [a, b] = await loadScanComparison(transport, ids.a, ids.b, new AbortController().signal);
      expect(b.sbom?.rows.length).toBeGreaterThan(0);
      expect(b.status.perCheck?.sbom).toMatchObject({ outcome: 'checked', ...failure });
      const inventory = compareInventories(a, b);
      expect(inventory).toEqual({ reason: expect.stringContaining('статус «проверено» противоречит') });

      expect(evaluate(a, b)).toMatchObject({
        outcome: 'INDETERMINATE',
        cve: { outcome: 'PASS' },
        user: { outcome: 'PASS' },
        coverage: {
          outcome: 'INDETERMINATE',
          reason: 'Не подтверждены обязательные данные для сравнения: SBOM.',
          facts: { cveComparable: true, sbomComparable: false, userComparable: true },
        },
      });
      const query = { ecosystem: 'npm', name: 'example-parser', version: '1.0.0' } as const;
      expect(compareBulletinPackage([a, b], inventory, query)).toMatchObject({
        kind: 'unavailable',
        reason: expect.stringContaining('противоречит'),
      });
    },
  );

  it('discards a previously computed CVE delta when one report can no longer be confirmed', async () => {
    const [a, b] = await loadPair();
    const cve = compareVulnerabilities(a, b);
    expect(cve.delta?.removed).toHaveLength(1);
    b.invalidReports.push('vuln');

    const decision = evaluateReleaseDecision([a, b], cve, compareInventories(a, b), false);
    expect(decision).toMatchObject({
      outcome: 'INDETERMINATE',
      cve: {
        outcome: 'INDETERMINATE',
        reason: expect.stringContaining('B: не удалось подтвердить полный отчёт.'),
      },
      coverage: { outcome: 'INDETERMINATE', facts: { cveComparable: false } },
      noLongerDetected: 0,
    });
    expect(decision?.cve).not.toHaveProperty('facts');
  });

  it('counts high and critical rows in a repeated B-only CVE key and keeps the example stable', async () => {
    const [a, b] = await loadPair();
    const added = b.vuln?.rows.find((row) => row.cveId === 'CVE-2099-1003');

    if (!added || !b.vuln) {
      throw new Error('Expected an added CVE fixture');
    }

    added.severity = 'HIGH';
    const repeated = {
      ...added,
      findingId: 'second-install',
      installedVersion: '2.0.0',
      severity: 'CRITICAL' as const,
    };
    const unknown = {
      ...added,
      findingId: 'third-install',
      installedVersion: '3.0.0',
      severity: 'UNKNOWN' as const,
    };
    addCveRows(b, repeated, unknown);

    expect(compareVulnerabilities(a, b).delta?.ambiguous).toMatchObject([
      { before: [], after: [added, repeated, unknown] },
    ]);
    expect(evaluate(a, b)).toMatchObject({
      outcome: 'FAIL',
      cve: { outcome: 'FAIL', example: added, facts: { addedHighCritical: 2 } },
    });
    b.vuln.rows.reverse();
    expect(evaluate(a, b)?.cve).toMatchObject({ example: added, facts: { addedHighCritical: 2 } });

    const single = { ...added, findingId: 'single-install', cveId: 'CVE-2099-4567' };
    addCveRows(b, single);
    expect(evaluate(a, b)?.cve).toMatchObject({ example: single, facts: { addedHighCritical: 3 } });
  });

  it.each(['HIGH', 'UNKNOWN'] as const)(
    'leaves a repeated CVE key seen on both sides indeterminate (%s)',
    async (severity) => {
      const [a, b] = await loadPair();
      const retained = b.vuln?.rows.find((row) => row.cveId === 'CVE-2099-1002');

      if (!retained || !b.vuln) {
        throw new Error('Expected a retained CVE fixture');
      }

      addCveRows(b, { ...retained, findingId: 'second-install', installedVersion: '3.0.0', severity });

      const decision = evaluate(a, b);
      expect(decision).toMatchObject({
        outcome: 'INDETERMINATE',
        cve: {
          outcome: 'INDETERMINATE',
          reason: expect.stringContaining('неоднозначные'),
          facts: { addedHighCritical: 0 },
        },
      });
      expect(decision?.cve).not.toHaveProperty('example');
    },
  );

  it.each(['single', 'repeated'] as const)(
    'does not turn an unknown new CVE severity into PASS (%s key)',
    async (kind) => {
      const [a, b] = await loadPair();
      const added = b.vuln?.rows.find((row) => row.cveId === 'CVE-2099-1003');

      if (!added || !b.vuln) {
        throw new Error('Expected an added CVE fixture');
      }

      if (kind === 'repeated') {
        addCveRows(b, { ...added, findingId: 'second-install', installedVersion: '2.0.0' });
      }

      added.severity = 'UNKNOWN';

      expect(evaluate(a, b)).toMatchObject({
        outcome: 'INDETERMINATE',
        cve: {
          outcome: 'INDETERMINATE',
          reason: 'У новых записей в B есть неизвестный уровень опасности.',
          facts: { addedHighCritical: 0 },
        },
        user: { outcome: 'PASS' },
        coverage: { outcome: 'PASS' },
      });
    },
  );

  it('requires comparable USER evidence even with both complete reports', async () => {
    const [a, b] = await loadPair();
    b.status.config = undefined;

    const decision = evaluate(a, b);
    expect(decision).toMatchObject({
      outcome: 'INDETERMINATE',
      cve: { outcome: 'PASS' },
      user: { outcome: 'INDETERMINATE' },
      coverage: {
        outcome: 'INDETERMINATE',
        reason: 'Не подтверждены обязательные данные для сравнения: USER.',
        facts: { cveComparable: true, sbomComparable: true, userComparable: false },
      },
    });
    expect(decision?.user).not.toHaveProperty('facts');
  });

  it('recomputes directional CVE and USER evidence when A and B are swapped', async () => {
    const [a, b] = await loadPair();
    expect(evaluate(a, b)).toMatchObject({ outcome: 'PASS', noLongerDetected: 1 });
    expect(evaluate(b, a)).toMatchObject({
      outcome: 'FAIL',
      cve: {
        outcome: 'FAIL',
        example: { cveId: 'CVE-2099-1001', severity: 'HIGH' },
        facts: { addedHighCritical: 1 },
      },
      user: { outcome: 'FAIL', facts: { before: 'NONZERO_UID', after: 'DEFAULT_ROOT' } },
      coverage: { outcome: 'PASS' },
      noLongerDetected: 1,
    });
  });

  it('excludes the same image digest scanned against a different CVE database from release', async () => {
    const [b, repeat] = await loadPair(ids.b, ids.reassessment);
    const reassessment = compareCveReassessment(b, repeat);
    expect(reassessment.delta?.added).toHaveLength(1);
    expect(evaluate(b, repeat)).toBeNull();
    expect(
      evaluateReleaseDecision([b, repeat], reassessment, compareInventories(b, repeat), true),
    ).toBeNull();
  });

  it('withholds release CVE evidence for different database versions on distinct builds', async () => {
    const [a, repeat] = await loadPair(ids.a, ids.reassessment);
    expect(evaluate(a, repeat)).toMatchObject({
      outcome: 'INDETERMINATE',
      cve: { outcome: 'INDETERMINATE', reason: expect.stringContaining('разные релизы') },
      user: { outcome: 'PASS' },
      coverage: {
        reason: 'Не подтверждены обязательные данные для сравнения: CVE.',
        facts: { cveComparable: false, sbomComparable: true, userComparable: true },
      },
    });
  });

  it('returns null in reevaluation mode even for an otherwise eligible release pair', async () => {
    const [a, b] = await loadPair();
    expect(evaluate(a, b, true)).toBeNull();
  });
});

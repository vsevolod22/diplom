import { describe, expect, it, vi } from 'vitest';
import {
  canReassessCve,
  compareCveReassessment,
  compareInventories,
  compareVulnerabilities,
  evaluateReleaseDecision,
  type ScanSnapshot,
} from '@/features/scans/comparison/analysis';
import { loadScanComparison, ScanPairUnavailable } from '@/features/scans/comparison/reports';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError, ScanNotFoundError } from '@/shared/api/scans/httpScanTransport';
import { countVulnerabilityIdentifiers } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import { compareDemoIds as ids } from '@/shared/api/scans/scanComparisonFixture';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';

const signal = () => new AbortController().signal;
const snapshots = () => loadScanComparison(fixtureScanTransport, ids.a, ids.b, signal());

function attestCveRows({ status, vuln }: ScanSnapshot) {
  const coverage = status.perCheck?.vuln;

  if (!coverage || !vuln) {
    throw new Error('Expected a checked CVE report');
  }

  coverage.findingCount = vuln.metadata.findingCount = vuln.rows.length;
  status.identifierCounts = vuln.metadata.identifierCounts = countVulnerabilityIdentifiers(vuln.rows);
}

function pagedFixture(
  fault?: 'repeat' | 'offset' | 'total' | 'metadata' | 'wrong-image' | 'duplicate' | 'filter',
) {
  const get = vi.fn<ScanTransport['get']>(async (id, abort) => {
    const item = await fixtureScanTransport.get(id, abort);

    if (id === ids.a && item.perCheck?.sbom) {
      item.perCheck.sbom.componentCount = 101;
    }

    return item;
  });
  const sbom = vi.fn<ScanTransport['sbom']>(async (id, cursor, abort, query) => {
    const report = await fixtureScanTransport.sbom(id, undefined, abort, query);

    if (id !== ids.a || report.outcome !== 'checked' || !report.page) {
      return report;
    }

    const offset = cursor === undefined ? 0 : cursor === 'p50' ? 50 : 100;
    const count = Math.min(50, 101 - offset);

    return {
      ...report,
      ...(offset === 100 && fault === 'metadata' ? { os: { ...report.os, version: '13' } } : {}),
      ...(offset === 100 && fault === 'wrong-image'
        ? { image: report.image.replace(/a{64}$/, 'b'.repeat(64)) }
        : {}),
      components: Array.from({ length: count }, (_, index) => ({
        ecosystem: 'npm',
        name: `pkg-${offset === 100 && fault === 'duplicate' ? 0 : offset + index}`,
        version: '1.0.0',
      })),
      componentCount: 101,
      page: {
        ...report.page,
        offset: offset === 100 && fault === 'offset' ? 50 : offset,
        totalCount: 101,
        matchedCount: offset === 100 && fault === 'total' ? 100 : 101,
        returnedCount: count,
        ...(offset === 100 && fault === 'filter' ? { filters: { ecosystem: 'npm', name: null } } : {}),
      },
      nextCursor:
        offset === 0 || (offset === 50 && fault === 'repeat') ? 'p50' : offset === 50 ? 'p100' : null,
    };
  });

  return { ...fixtureScanTransport, get, sbom };
}

describe('saved Docker comparison', () => {
  it('returns the expected CVE and package sets, in both directions', async () => {
    const [a, b] = await snapshots();
    expect(a.status.digest).not.toBe(b.status.digest);
    const cve = compareVulnerabilities(a, b);
    const sbom = compareInventories(a, b);
    expect(cve.delta?.added.map((item) => item.row.cveId)).toEqual(['CVE-2099-1003']);
    expect(cve.delta?.removed.map((item) => item.row.cveId)).toEqual(['CVE-2099-1001']);
    expect(
      cve.delta?.changed.map(({ before, after }) => [
        before.cveId,
        before.installedVersion,
        after.installedVersion,
      ]),
    ).toEqual([['CVE-2099-1002', '1.0.0', '2.0.0']]);
    expect(sbom.delta?.added.map((item) => item.row.name)).toEqual(['example-parser']);
    expect(sbom.delta?.removed.map((item) => item.row.name)).toEqual(['example-compat']);
    expect(
      sbom.delta?.changed.map(({ before, after }) => [before.name, before.version, after.version]),
    ).toEqual([['example-web', '1.0.0', '2.0.0']]);
    expect(sbom.delta?.unchanged).toHaveLength(1);
    expect(compareVulnerabilities(b, a).delta?.added).toEqual(cve.delta?.removed);
    expect(compareInventories(b, a).delta?.removed).toEqual(sbom.delta?.added);
  });

  it.each(['vuln', 'sbom'] as const)('rejects a partial %s row set despite checked status', async (check) => {
    const [a, b] = await snapshots();
    const report = b[check];

    if (!report) {
      throw new Error('Expected a complete report');
    }

    const compare = check === 'vuln' ? compareVulnerabilities : compareInventories;
    expect(compare(a, b).delta).toBeDefined();
    report.rows.pop();
    expect(report.rows.length).toBeGreaterThan(0);

    const cve = compareVulnerabilities(a, b);
    const sbom = compareInventories(a, b);
    expect(check === 'vuln' ? cve : sbom).toEqual({ reason: expect.stringContaining('число строк') });
    expect((check === 'vuln' ? sbom : cve).delta).toBeDefined();
    expect(evaluateReleaseDecision([a, b], cve, sbom, false)?.outcome).toBe('INDETERMINATE');
  });

  it.each(['vuln', 'sbom'] as const)('requires the %s status and report counts to agree', async (check) => {
    const [a, b] = await snapshots();
    const status = b.status.perCheck?.[check];
    const report = b[check];

    if (!status || !report) {
      throw new Error('Expected a complete report');
    }

    const countKey = check === 'vuln' ? 'findingCount' : 'componentCount';
    const compare = check === 'vuln' ? compareVulnerabilities : compareInventories;

    // Rows match the saved status, not the report, and then the converse.
    Object.assign(report.metadata, { [countKey]: report.rows.length + 1 });
    expect(compare(a, b).delta).toBeUndefined();
    Object.assign(report.metadata, { [countKey]: report.rows.length });
    Object.assign(status, { [countKey]: report.rows.length + 1 });
    expect(compare(a, b).delta).toBeUndefined();
  });

  it('accepts a complete checked-zero CVE result in both reports', async () => {
    const [a, b] = await snapshots();
    for (const snapshot of [a, b]) {
      const report = snapshot.vuln;

      if (!report) {
        throw new Error('Expected a complete CVE report');
      }

      report.rows = [];
      attestCveRows(snapshot);
    }
    const cve = compareVulnerabilities(a, b);
    expect(cve).toEqual({
      delta: { added: [], removed: [], changed: [], unchanged: [], ambiguous: [] },
      excluded: [0, 0],
    });
    expect(evaluateReleaseDecision([a, b], cve, compareInventories(a, b), false)?.outcome).toBe('PASS');
  });

  it('does not confirm an empty SBOM even when its counts agree', async () => {
    const [a, b] = await snapshots();
    const coverage = b.status.perCheck?.sbom;

    if (!coverage || !b.sbom) {
      throw new Error('Expected a complete SBOM');
    }

    b.sbom.rows = [];
    coverage.componentCount = b.sbom.metadata.componentCount = 0;

    expect(compareInventories(a, b).delta).toBeUndefined();
    expect(compareVulnerabilities(a, b).delta).toBeDefined();
  });

  it('loads a snapshot against itself exactly once and reports no changes', async () => {
    const transport = {
      ...fixtureScanTransport,
      get: vi.fn(fixtureScanTransport.get),
      vuln: vi.fn(fixtureScanTransport.vuln),
      sbom: vi.fn(fixtureScanTransport.sbom),
    };
    const [a, b] = await loadScanComparison(transport, ids.a, ids.a, signal());
    for (const read of [transport.get, transport.vuln, transport.sbom]) {
      expect(read).toHaveBeenCalledTimes(1);
    }
    for (const result of [compareVulnerabilities(a, b), compareInventories(a, b)]) {
      expect(result.delta).toMatchObject({ added: [], removed: [], changed: [], ambiguous: [] });
    }
  });

  it('rejects inconsistent database evidence for the same database digest in both modes, without affecting SBOM', async () => {
    const [a, b] = await loadScanComparison(fixtureScanTransport, ids.b, ids.b, signal());
    const differentBase = structuredClone(b);

    if (differentBase.vuln?.metadata.db) {
      differentBase.vuln.metadata.db.dbSha256 = '1'.repeat(64);
    }

    expect(compareVulnerabilities(a, differentBase)).toEqual({
      reason: expect.stringContaining('хеши базы CVE различаются'),
    });
    expect(canReassessCve(a, differentBase)).toBe(false);
    expect(compareCveReassessment(a, differentBase).delta).toBeUndefined();
    expect(compareInventories(a, differentBase).delta?.changed).toEqual([]);
  });

  it('only compares different releases on identical builds in the explicit reassessment mode', async () => {
    const [original, repeat] = await loadScanComparison(
      fixtureScanTransport,
      ids.b,
      ids.reassessment,
      signal(),
    );
    const [otherBuild] = await snapshots();
    expect(original.status.digest).toBe(repeat.status.digest);
    expect(compareVulnerabilities(original, repeat).reason).toContain('разные релизы');
    expect(canReassessCve(original, repeat)).toBe(true);
    expect(compareCveReassessment(original, repeat).delta?.added.map(({ row }) => row.cveId)).toEqual([
      'CVE-2099-1004',
    ]);
    expect(compareCveReassessment(repeat, original).delta?.removed.map(({ row }) => row.cveId)).toEqual([
      'CVE-2099-1004',
    ]);
    expect(compareInventories(original, repeat).delta).toMatchObject({ added: [], removed: [], changed: [] });
    expect(compareCveReassessment(original, original).reason).toContain('один релиз');
    expect(compareCveReassessment(otherBuild, repeat).reason).toContain('один и тот же digest');
    expect(compareVulnerabilities(otherBuild, repeat).delta).toBeUndefined();
  });

  it('does not allow reassessment when coverage, completeness or scanner differ', async () => {
    const [original, repeat] = await loadScanComparison(
      fixtureScanTransport,
      ids.b,
      ids.reassessment,
      signal(),
    );
    const noCve = { ...repeat, invalidReports: ['vuln'] as ['vuln'] };
    const differentMethod = structuredClone(repeat);

    if (differentMethod.status.perCheck?.vuln) {
      differentMethod.status.perCheck.vuln.scannerVersion = 'another';
    }

    const unknownCoverage = structuredClone(repeat);

    if (unknownCoverage.vuln) {
      unknownCoverage.vuln.metadata.node = undefined;
    }

    const lostRow = structuredClone(repeat);
    lostRow.vuln?.rows.pop();
    const contradictoryStatus = structuredClone(repeat);

    if (!contradictoryStatus.status.perCheck?.vuln) {
      throw new Error('Expected a checked CVE status');
    }

    contradictoryStatus.status.perCheck.vuln.errorCode = 'SCAN_FAILED';
    for (const candidate of [noCve, differentMethod, unknownCoverage, lostRow, contradictoryStatus]) {
      expect(canReassessCve(original, candidate)).toBe(false);
      expect(compareCveReassessment(original, candidate).delta).toBeUndefined();
    }
  });

  it('does not assume coverage, DB or methodology for incomplete and older reports', async () => {
    const [a, partial] = await loadScanComparison(fixtureScanTransport, ids.a, ids.partial, signal());
    expect(compareVulnerabilities(a, partial)).toEqual({ reason: expect.stringContaining('DB_UNAVAILABLE') });
    expect(compareInventories(a, partial).delta?.changed).toHaveLength(1);
    const [, checked] = await snapshots();
    const unknownNode = structuredClone(checked);

    if (unknownNode.vuln) {
      unknownNode.vuln.metadata.node = { outcome: 'unsupported', reason: 'NODE_INVENTORY_UNKNOWN' };
    }

    expect(compareVulnerabilities(a, unknownNode).reason).toContain('NODE_INVENTORY_UNKNOWN');
    const ordinary = structuredClone(checked);

    if (ordinary.status.perCheck?.sbom) {
      delete ordinary.status.perCheck.sbom.checksVersion;
    }

    expect(compareInventories(a, ordinary).reason).toContain('не сохранена версия');
    const differentRepository = structuredClone(checked);
    differentRepository.status.imageReference = checked.status.imageReference?.replace(
      '/example/',
      '/other/',
    );
    expect(compareInventories(a, differentRepository).reason).toContain('разным репозиториям');
    const differentPlatform = { ...checked, status: { ...checked.status, platform: 'linux/arm64' } };
    expect(compareVulnerabilities(a, differentPlatform).reason).toContain('Платформы');
  });

  it('orders duplicate evidence by finding ID without changing the saved rows', async () => {
    const [a, b] = await snapshots();

    if (!a.vuln || !b.vuln) {
      throw new Error('Expected two vulnerability reports');
    }

    const sample = b.vuln.rows[0];
    a.vuln.rows = [];
    b.vuln.rows = ['z', 'a'].map((findingId) => ({ ...sample, findingId }));
    attestCveRows(a);
    attestCveRows(b);

    const forward = compareVulnerabilities(a, b).delta;
    const reverse = compareVulnerabilities(b, a).delta;
    const sorted = [b.vuln.rows[1], b.vuln.rows[0]];
    expect(forward).toMatchObject({ added: [], ambiguous: [{ before: [], after: sorted }] });
    expect(reverse).toMatchObject({ removed: [], ambiguous: [{ before: sorted, after: [] }] });
    expect(b.vuln.rows.map((row) => row.findingId)).toEqual(['z', 'a']);
  });

  it('keeps matching exact and deterministic, excludes TEMP/DLA and separates duplicate instances', async () => {
    const [a, b] = await snapshots();
    const sbomStatus = b.status.perCheck?.sbom;

    if (!a.vuln || !b.vuln || !b.sbom || !sbomStatus) {
      throw new Error('Invalid fixture');
    }

    const sample = a.vuln.rows[0];
    a.vuln.rows.push(
      { ...sample, findingId: 'a-second-install', installedVersion: '1.1.0' },
      { ...sample, findingId: 'a-temp', cveId: 'TEMP-1234567-ABCDEF', ecosystem: 'deb' },
    );
    b.vuln.rows.push(
      { ...sample, findingId: 'b-dla', cveId: 'DLA-123-1', ecosystem: 'deb' },
      { ...sample, findingId: 'b-uppercase', packageName: 'EXAMPLE-WEB' },
    );
    attestCveRows(a);
    attestCveRows(b);
    b.sbom.rows.push({ ecosystem: 'npm', name: 'example-web', version: '3.0.0' });
    sbomStatus.componentCount = b.sbom.metadata.componentCount = b.sbom.rows.length;
    const cve = compareVulnerabilities(a, b);
    expect(cve.excluded).toEqual([1, 1]);
    expect(cve.delta?.removed).toEqual([]);
    expect(cve.delta?.added.map((item) => item.row.packageName)).toContain('EXAMPLE-WEB');
    expect(cve.delta?.ambiguous[0]).toMatchObject({
      before: [{ installedVersion: '1.0.0' }, { installedVersion: '1.1.0' }],
      after: [],
    });
    expect(compareInventories(a, b).delta?.ambiguous).toHaveLength(1);
    expect(compareInventories(a, b).delta?.changed).toEqual([]);
    a.vuln.rows.reverse();
    b.vuln.rows.reverse();
    expect(compareVulnerabilities(a, b)).toEqual(cve);
  });

  it('includes the last page without forwarding any user filter', async () => {
    const transport = pagedFixture();
    const [a, b] = await loadScanComparison(transport, ids.a, ids.b, signal());
    expect(a.sbom?.rows).toHaveLength(101);
    expect(compareInventories(a, b).delta?.removed.some((item) => item.row.name === 'pkg-100')).toBe(true);
    expect(transport.sbom.mock.calls.filter(([id]) => id === ids.a).map(([, cursor]) => cursor)).toEqual([
      undefined,
      'p50',
      'p100',
    ]);
    expect(transport.sbom.mock.calls.map(([, , , query]) => query)).toEqual(
      Array(4).fill({ view: 'report-v1', limit: 50 }),
    );
  });

  it.each(['repeat', 'offset', 'total', 'metadata', 'wrong-image', 'duplicate', 'filter'] as const)(
    'withholds only the broken dataset (%s)',
    async (fault) => {
      const [a, b] = await loadScanComparison(pagedFixture(fault), ids.a, ids.b, signal());
      expect(compareInventories(a, b)).toEqual({ reason: expect.stringContaining('полный отчёт') });
      expect(compareVulnerabilities(a, b).delta?.added).toHaveLength(1);
    },
  );

  it.each([new ScanAccessError(403), new ScanNotFoundError()])(
    'does not read reports before both statuses are accessible',
    async (error) => {
      const vuln = vi.fn(fixtureScanTransport.vuln);
      const sbom = vi.fn(fixtureScanTransport.sbom);
      const get: ScanTransport['get'] = async (id, abort) => {
        if (id === ids.b) {
          throw error;
        }

        return fixtureScanTransport.get(id, abort);
      };
      await expect(
        loadScanComparison({ ...fixtureScanTransport, get, vuln, sbom }, ids.a, ids.b, signal()),
      ).rejects.toBeInstanceOf(ScanPairUnavailable);
      expect(vuln).not.toHaveBeenCalled();
      expect(sbom).not.toHaveBeenCalled();
    },
  );

  it('hides an already verified pair if access is lost loading a report', async () => {
    const sbom: ScanTransport['sbom'] = async () => {
      throw new ScanAccessError(401);
    };
    await expect(
      loadScanComparison({ ...fixtureScanTransport, sbom }, ids.a, ids.b, signal()),
    ).rejects.toBeInstanceOf(ScanPairUnavailable);
  });

  it('does not continue pagination or return a snapshot after cancellation', async () => {
    const controller = new AbortController();
    const transport = pagedFixture();
    const underlying = transport.sbom.getMockImplementation()!;
    transport.sbom.mockImplementation(async (...args) => {
      const response = await underlying(...args);
      controller.abort();

      return response;
    });
    await expect(loadScanComparison(transport, ids.a, ids.b, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(transport.sbom.mock.calls.every(([, cursor]) => cursor === undefined)).toBe(true);
  });
});

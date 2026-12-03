import { describe, expect, it, vi } from 'vitest';
import { parseScanReportEvidence, scanReportEvidenceHash } from '@/features/saved-report/evidence';
import { loadScanReportEvidence } from '@/features/saved-report/record';
import { sbomRowKey } from '@/features/saved-report/sbom-row';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError, ScanNotFoundError } from '@/shared/api/scans/httpScanTransport';
import { compareDemoIds } from '@/shared/api/scans/scanComparisonFixture';

const target = { kind: 'vuln', findingId: 'a-CVE-2099-1001' } as const;
const signal = () => new AbortController().signal;

it('keeps ecosystem, exact name and version distinct in SBOM row keys', () => {
  const row = { ecosystem: 'npm', name: '@team/a+b', version: '2.0+build' } as const;
  const distinct = [
    row,
    { ...row, ecosystem: 'deb' as const },
    { ...row, name: '@team/A+b' },
    { ...row, version: '2.0.0' },
  ];
  expect(new Set(distinct.map(sbomRowKey)).size).toBe(distinct.length);
  expect(sbomRowKey({ ...row })).toBe(sbomRowKey(row));
});

describe('scan report evidence links', () => {
  it('keeps the full SBOM tuple, including URL punctuation', () => {
    const evidence = {
      kind: 'sbom',
      row: { ecosystem: 'npm', name: '@team/x+y', version: '1.0+build' },
    } as const;
    expect(parseScanReportEvidence(scanReportEvidenceHash(evidence))).toEqual(evidence);
    expect(parseScanReportEvidence('#scan-report-vulnerabilities')).toBeUndefined();
    expect(parseScanReportEvidence('#scan-evidence?kind=vuln&id=first&id=second')).toBeNull();
    expect(parseScanReportEvidence('#scan-evidence?kind=sbom&ecosystem=other&name=x&version=y')).toBeNull();
  });

  it('loads only the selected category and returns only the exact row', async () => {
    const sbom = vi.fn(fixtureScanTransport.sbom);
    const result = await loadScanReportEvidence(
      { ...fixtureScanTransport, sbom },
      compareDemoIds.a,
      target,
      signal(),
    );
    expect(result).toMatchObject({
      kind: 'vuln',
      row: { findingId: target.findingId, fixedVersion: '2.0.0' },
    });
    expect(sbom).not.toHaveBeenCalled();
    await expect(
      loadScanReportEvidence(fixtureScanTransport, compareDemoIds.b, target, signal()),
    ).resolves.toBeNull();
  });

  it('does not substitute another SBOM version', async () => {
    const evidence = {
      kind: 'sbom',
      row: { ecosystem: 'npm', name: 'example-web', version: '2.0.0' },
    } as const;
    await expect(
      loadScanReportEvidence(fixtureScanTransport, compareDemoIds.a, evidence, signal()),
    ).resolves.toBeNull();
    await expect(
      loadScanReportEvidence(fixtureScanTransport, compareDemoIds.b, evidence, signal()),
    ).resolves.toMatchObject({
      kind: 'sbom',
      row: evidence.row,
    });
  });

  it.each([
    { ecosystem: 'deb', name: 'example-web', version: '2.0.0' },
    { ecosystem: 'npm', name: 'Example-web', version: '2.0.0' },
  ] as const)('does not substitute an SBOM row for $ecosystem / $name / $version', async (row) => {
    await expect(
      loadScanReportEvidence(fixtureScanTransport, compareDemoIds.b, { kind: 'sbom', row }, signal()),
    ).resolves.toBeNull();
  });

  it.each([new ScanNotFoundError(), new ScanAccessError(403)])(
    'conceals unavailable reports (%s)',
    async (error) => {
      const get = vi.fn().mockRejectedValue(error);
      const vuln = vi.fn(fixtureScanTransport.vuln);
      await expect(
        loadScanReportEvidence({ ...fixtureScanTransport, get, vuln }, compareDemoIds.a, target, signal()),
      ).resolves.toBeNull();
      expect(vuln).not.toHaveBeenCalled();
    },
  );

  it('rejects a row from a report whose platform does not match the confirmed status', async () => {
    const get = vi.fn(async (id: string) => ({
      ...(await fixtureScanTransport.get(id)),
      platform: 'linux/arm64',
    }));
    await expect(
      loadScanReportEvidence({ ...fixtureScanTransport, get }, compareDemoIds.a, target, signal()),
    ).rejects.toThrow('Inconsistent saved report');
  });
});

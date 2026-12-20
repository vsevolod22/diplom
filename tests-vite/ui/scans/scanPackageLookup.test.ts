import { describe, expect, it, vi } from 'vitest';
import { lookupSavedPackage, lookupSavedPackages } from '@/features/saved-package-lookup';
import { parsePackageQuery } from '@/features/saved-package-lookup/query';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { compareDemoIds, comparisonFixture } from '@/shared/api/scans/scanComparisonFixture';

const fixture = comparisonFixture(compareDemoIds.a);
const source = { scanId: compareDemoIds.a, image: fixture.sbom.image, platform: fixture.sbom.platform };
const query = { ecosystem: 'npm', name: 'example-web', version: '1.0.0' } as const;
const signal = () => new AbortController().signal;

describe('saved package SBOM lookup', () => {
  it('validates the exact coordinate without interpreting version syntax', () => {
    expect(parsePackageQuery('npm', ' @team/web ', ' 1.2+build ')).toEqual({
      ecosystem: 'npm',
      name: '@team/web',
      version: '1.2+build',
    });
    expect(parsePackageQuery('npm', 'web lib', '1.0')).toBeNull();
    expect(parsePackageQuery('apk', 'web', '1.0\u0000')).toBeNull();
    expect(parsePackageQuery('unknown', 'web', '1.0')).toBeNull();
  });

  it('binds every lookup to the exact saved image and returns only the named package', async () => {
    const read = vi.fn(fixtureScanTransport.sbom);
    const transport = { ...fixtureScanTransport, sbom: read };
    await expect(lookupSavedPackage(transport, source, query, signal())).resolves.toEqual({
      kind: 'verified',
      checkedAt: fixture.sbom.checkedAt,
      versions: [query],
    });
    read.mockClear();
    await expect(
      lookupSavedPackage(transport, { ...source, platform: 'linux/arm64' }, query, signal()),
    ).resolves.toMatchObject({
      kind: 'unavailable',
      reason: 'unconfirmed',
    });
    expect(read).not.toHaveBeenCalled();
  });

  it('does not claim absence from an incomplete SBOM', async () => {
    const transport = {
      ...fixtureScanTransport,
      sbom: vi.fn(async (...args: Parameters<typeof fixtureScanTransport.sbom>) => {
        const data = await fixtureScanTransport.sbom(...args);

        return data.outcome === 'checked' ? { ...data, components: [] } : data;
      }),
    };
    await expect(lookupSavedPackage(transport, source, query, signal())).resolves.toMatchObject({
      kind: 'unavailable',
      reason: 'unconfirmed',
    });
  });

  it('aborts other reads and rejects the batch on lost access', async () => {
    const failure = new ScanAccessError(403);
    let siblingSignal: AbortSignal | undefined;
    const get = vi
      .fn<typeof fixtureScanTransport.get>()
      .mockRejectedValueOnce(failure)
      .mockImplementationOnce((_, abort) => {
        siblingSignal = abort;

        return new Promise((_, reject) =>
          abort?.addEventListener('abort', () => reject(abort.reason), { once: true }),
        );
      });
    await expect(
      lookupSavedPackages({ ...fixtureScanTransport, get }, [source, source], query, signal()),
    ).rejects.toBe(failure);
    expect(siblingSignal?.aborted).toBe(true);
  });
});

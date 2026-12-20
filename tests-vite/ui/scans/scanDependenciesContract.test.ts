import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAuthorizedScanTransport, ScanNotFoundError } from '@/shared/api/scans/httpScanTransport';
import { compareDemoDependencies, compareDemoIds } from '@/shared/api/scans/scanComparisonFixture';
import { parseScanDependencies } from '@/shared/api/scans/scanDependencies';

const id = '10000000-0000-4000-8000-000000000001';
const payload = () => ({ ...compareDemoDependencies(compareDemoIds.a), scanId: id });
afterEach(() => vi.unstubAllGlobals());

describe('saved dependency graph wire contract', () => {
  it('uses the owner-bound GET, and never sends package identities in its URL', async () => {
    const fetcher = vi.fn(async () => Response.json(payload()));
    vi.stubGlobal('fetch', fetcher);
    const abort = new AbortController();
    const transport = createAuthorizedScanTransport({ subject: 'owner', currentSubject: () => 'owner' });
    await expect(transport.dependencies?.(id, abort.signal)).resolves.toEqual(payload());
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      `/api/v1/browser/scans/${id}/sbom/dependencies`,
      expect.objectContaining({
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        signal: abort.signal,
      }),
    );
  });

  it('keeps access failure distinct from an authorized result without a graph', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 404 })),
    );
    const transport = createAuthorizedScanTransport({ subject: 'owner', currentSubject: () => 'owner' });
    await expect(transport.dependencies?.(id)).rejects.toBeInstanceOf(ScanNotFoundError);
    const unavailable = { outcome: 'unavailable', scanId: id, reason: 'NO_GRAPH' };
    expect(parseScanDependencies(unavailable, id)).toEqual(unavailable);
  });

  it.each(
    [
      [[-1, 1000]],
      [[-2, -1]],
      [[-1, -1]],
      [
        [-1, 0],
        [-1, 0],
      ],
      [
        [0, 1],
        [-1, 0],
      ],
      [[-1, 0.5]],
      [[-1, -0]],
      Array.from({ length: 4097 }, () => [-1, 0]),
    ].map((edges) => ({ edges })),
  )('rejects invalid edges', ({ edges }) => {
    expect(() =>
      parseScanDependencies({ ...payload(), dependencyGraph: { version: 1, edges } }, id),
    ).toThrow();
  });

  it('rejects graph fields with raw references, a wrong binding or ambiguous package identities', () => {
    const value = payload();

    if (value.outcome !== 'available') {
      throw new Error('Need demo graph');
    }

    expect(() => parseScanDependencies(value, 'other')).toThrow();
    expect(() => parseScanDependencies({ ...value, raw: '/private/workdir' }, id)).toThrow();
    expect(() =>
      parseScanDependencies({ ...value, components: [...value.components, value.components[0]] }, id),
    ).toThrow();
    expect(() =>
      parseScanDependencies(
        { ...value, dependencyGraph: { ...value.dependencyGraph, 'bom-ref': 'raw' } },
        id,
      ),
    ).toThrow();
  });
});

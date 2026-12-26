import { afterEach, expect, it, vi } from 'vitest';
import { createAuthorizedScanTransport } from '@/shared/api/scans/httpScanTransport';
import { scanId } from './reportViewSynthetic';

afterEach(() => vi.unstubAllGlobals());

it('treats an empty legacy cursor as omitted only for secret results', async () => {
  const body = { findings: [], nextCursor: null, coverage: null };
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
  vi.stubGlobal('fetch', fetchMock);
  const transport = createAuthorizedScanTransport({ subject: 'a', currentSubject: () => 'a' });

  await expect(transport.sbom(scanId, '')).rejects.toThrow('Недопустимая страница');
  await expect(transport.vuln(scanId, '')).rejects.toThrow('Недопустимая страница');
  expect(fetchMock).not.toHaveBeenCalled();

  await transport.results(scanId, '');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0]).toBe(`/api/v1/browser/scans/${scanId}/results?limit=50`);
});

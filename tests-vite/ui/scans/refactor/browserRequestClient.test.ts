import { expect, it, vi } from 'vitest';
import type { Client, RequestConfig, ResponseConfig } from '@/shared/api/browser/request-client';
import { listBrowserScans } from '@/shared/api/generated/browser/client/listBrowserScans';

it('rejects without fetching when no session-bound client is supplied', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);

  try {
    await expect(listBrowserScans({ params: { limit: 50 } })).rejects.toThrow(
      'Browser API requires an explicit session-bound client',
    );
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('passes the relative GET, raw cursor and signal to the explicit client and returns its envelope', async () => {
  const { signal } = new AbortController();
  const envelope = {
    data: { scans: [], nextCursor: null },
    status: 200,
    statusText: 'OK',
    headers: new Headers({ 'Cache-Control': 'no-store' }),
  };
  const requested = vi.fn();
  const client: Client = async <TData>(config: RequestConfig) => {
    requested(config);

    // This fake implements only the single generated operation under test.
    return envelope as ResponseConfig<TData>;
  };

  await expect(
    listBrowserScans({ params: { limit: 50, cursor: '100:90' } }, { client, signal }),
  ).resolves.toBe(envelope);
  expect(requested).toHaveBeenCalledExactlyOnceWith({
    method: 'GET',
    url: '/api/v1/browser/scans',
    params: { limit: 50, cursor: '100:90' },
    signal,
  });
});

import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type { ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';
import { refreshedScan } from './scanListSnapshot';

export const historyReadOptions = {
  staleTime: 0,
  gcTime: 0,
  retry: false,
  networkMode: 'always',
} as const;

async function read<T>(
  client: QueryClient,
  key: QueryKey,
  controller: AbortController,
  load: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  return client.fetchQuery({
    queryKey: key,
    ...historyReadOptions,
    queryFn: async ({ signal }) => {
      const abort = () => controller.abort();
      signal.addEventListener('abort', abort, { once: true });
      try {
        signal.throwIfAborted();
        controller.signal.throwIfAborted();
        const result = await load(controller.signal);
        signal.throwIfAborted();
        controller.signal.throwIfAborted();

        return result;
      } finally {
        signal.removeEventListener('abort', abort);
      }
    },
  });
}

export function readListPage(
  client: QueryClient,
  transport: ScanTransport,
  key: QueryKey,
  controller: AbortController,
  cursor?: string,
) {
  return read(client, [...key, 'page', cursor ?? null], controller, (signal) =>
    transport.listPage
      ? transport.listPage(cursor, signal)
      : transport.list(signal).then((scans) => ({ scans, nextCursor: null })),
  );
}

export function readActiveBatch(
  client: QueryClient,
  transport: ScanTransport,
  key: QueryKey,
  controller: AbortController,
  batch: readonly ScanSummary[],
) {
  return Promise.all(
    batch.map(async (scan) => {
      const incoming = await read(client, [...key, 'active', scan.scanId], controller, (signal) =>
        transport.get(scan.scanId, signal),
      );

      return refreshedScan(scan, incoming);
    }),
  );
}

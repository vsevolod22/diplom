import type { QueryClient, QueryKey, UseQueryOptions } from '@tanstack/react-query';

import { ScanAccessError, ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';

export const terminalStates: ReadonlySet<ScanStatus['state']> = new Set([
  'completed',
  'partial',
  'failed',
  'cancelled',
]);

class StatusSnapshotGuard {
  accessFailure: ScanAccessError | null = null;
  constructor(public retainable: boolean) {}
}

export function scanStatusQueryKey(demo: boolean, scope: QueryKey, scanId: string): QueryKey {
  return demo ? ['scan', 'fixture', scanId] : [...scope, 'scan', scanId];
}

export function getStatusSnapshotGuard(
  queryClient: QueryClient,
  scanQueryKey: QueryKey,
  scanId: string,
): StatusSnapshotGuard {
  const cached = queryClient.getQueryCache().find({ queryKey: scanQueryKey, exact: true });
  const guard = cached?.meta?.statusSnapshotGuard;
  if (guard instanceof StatusSnapshotGuard) return guard;
  const state = queryClient.getQueryState<ScanStatus>(scanQueryKey);
  return new StatusSnapshotGuard(
    state?.status === 'success' && state.data?.scanId === scanId && state.dataUpdatedAt > 0,
  );
}

export function recoverableStatusError(error: unknown): boolean {
  if (error instanceof ScanAccessError) return false;
  if (error instanceof ScanHttpError) {
    // An auth-store outage does not confirm access, even when it uses HTTP 503.
    if (
      error.code &&
      (/(?:^|_)(?:AUTH|AUTHENTICATION|AUTHORIZATION|SESSION|ACCESS|UNAUTHORIZED|FORBIDDEN|CREDENTIALS)(?:_|$)/i.test(
        error.code,
      ) ||
        error.code === 'INVALID_ORIGIN')
    )
      return false;
    // GET status reports scanner availability as 503; unknown application codes stay fail-closed.
    if (error.code !== null) return error.status === 503 && error.code === 'SCANNER_UNAVAILABLE';
    // A proxy may return no application code; retain only for these transient server statuses.
    return [500, 502, 503, 504].includes(error.status);
  }
  // The existing transport does not type every HTTP failure. Unknown errors stay fail-closed;
  // only known browser fetch failures may preserve a previously validated snapshot.
  return (
    error instanceof TypeError &&
    [
      'Failed to fetch',
      'Load failed',
      'NetworkError when attempting to fetch resource.',
      'Network request failed',
      'fetch failed',
    ].includes(error.message)
  );
}

export function statusQueryOptions({
  queryClient,
  scanQueryKey,
  scanId,
  transport,
  snapshotGuard,
  demo,
  enabled,
}: {
  queryClient: QueryClient;
  scanQueryKey: QueryKey;
  scanId: string;
  transport: ScanTransport;
  snapshotGuard: StatusSnapshotGuard;
  demo: boolean;
  enabled: boolean;
}): UseQueryOptions<ScanStatus> {
  return {
    queryKey: scanQueryKey,
    // The guard shares this exact session/owner/scan query's lifetime, including remounts and eviction.
    meta: { statusSnapshotGuard: snapshotGuard },
    queryFn: async ({ signal }) => {
      try {
        if (snapshotGuard.accessFailure) throw snapshotGuard.accessFailure;
        const next = await transport.get(scanId, signal);
        if (signal.aborted || next.scanId !== scanId) throw new Error('Снимок скана устарел');
        const current = queryClient.getQueryState<ScanStatus>(scanQueryKey);
        if (snapshotGuard.accessFailure) throw snapshotGuard.accessFailure;
        if (current?.error instanceof ScanAccessError) throw current.error;
        const previous = current?.data;
        if (
          previous &&
          (previous.scanId !== next.scanId ||
            (previous.digest && previous.digest !== next.digest) ||
            (previous.platform && previous.platform !== next.platform) ||
            (previous.imageReference && previous.imageReference !== next.imageReference))
        ) {
          throw new Error('Снимок скана устарел');
        }
        snapshotGuard.retainable = true;
        // An older in-flight poll must not reopen a scan after another GET confirmed its terminal state.
        if (previous && terminalStates.has(previous.state) && next.state !== previous.state) return previous;
        return next;
      } catch (error) {
        if (!signal.aborted) {
          if (error instanceof ScanAccessError) snapshotGuard.accessFailure = error;
          if (!recoverableStatusError(error)) snapshotGuard.retainable = false;
        }
        throw error;
      }
    },
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: demo
      ? false
      : (query) => {
          if (
            snapshotGuard.accessFailure ||
            (query.state.error && !recoverableStatusError(query.state.error))
          )
            return false;
          const snapshot = query.state.data;
          // Durable checkpoints do not emit SSE events; poll while active even when the stream is connected.
          return snapshot && ['queued', 'running', 'cancelling'].includes(snapshot.state) ? 2000 : false;
        },
  };
}

import { useMutation, type QueryClient, type QueryKey } from '@tanstack/react-query';

import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';

export function canCancelScanState(state: ScanStatus['state']): boolean {
  return state === 'queued' || state === 'running';
}

export function useScanCancellation({
  queryClient,
  scanQueryKey,
  snapshotGuard,
  enabled,
  transport,
  scope,
}: {
  queryClient: QueryClient;
  scanQueryKey: QueryKey;
  snapshotGuard: Readonly<{ accessFailure: ScanAccessError | null }>;
  enabled: boolean;
  transport: ScanTransport;
  scope: QueryKey;
}) {
  return useMutation({
    mutationFn: (id: string) => {
      const current = queryClient.getQueryState<ScanStatus>(scanQueryKey);
      if (
        !enabled ||
        snapshotGuard.accessFailure ||
        current?.status !== 'success' ||
        current.data?.scanId !== id ||
        !canCancelScanState(current.data.state)
      ) {
        throw new Error('Для отмены требуется свежий подтверждённый статус');
      }
      return transport.cancel(id);
    },
    onError: async (error) => {
      if (!(error instanceof ScanAccessError)) {
        await queryClient.invalidateQueries({ queryKey: scanQueryKey, exact: true });
      }
    },
    onSuccess: async (_, id) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...scope, 'scan', id] }),
        queryClient.invalidateQueries({ queryKey: [...scope, 'results', id] }),
        queryClient.invalidateQueries({ queryKey: [...scope, 'sbom', id] }),
        queryClient.invalidateQueries({ queryKey: [...scope, 'vuln', id] }),
      ]);
    },
  });
}

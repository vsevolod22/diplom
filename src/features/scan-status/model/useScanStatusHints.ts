import { useEffect, useState } from 'react';
import type { QueryClient, QueryKey } from '@tanstack/react-query';

import type { ScanTransport } from '@/shared/api/scans/scanTransport';

export function useScanStatusHints({
  demo,
  active,
  transport,
  queryClient,
  scanId,
  scope,
}: {
  demo: boolean;
  active: boolean;
  transport: ScanTransport;
  queryClient: QueryClient;
  scanId: string;
  scope: QueryKey;
}) {
  const streamKey = `${scope.join(':')}:${scanId}`;
  const [realtime, setRealtime] = useState<'connecting' | 'connected' | 'reconnecting' | 'polling'>(
    'polling',
  );

  useEffect(() => {
    if (demo || !active || !transport.capabilities.events || !transport.subscribeEvents) {
      return;
    }

    let mounted = true;
    let refreshing = false;
    let pending = false;
    let lastRefresh = Date.now();
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    setRealtime('connecting');
    const refresh = () => {
      if (document.visibilityState === 'hidden') {
        return;
      }

      pending = true;

      if (refreshing || refreshTimer || !mounted) {
        return;
      }

      refreshTimer = setTimeout(
        async () => {
          refreshTimer = undefined;
          pending = false;

          if (!mounted || document.visibilityState === 'hidden') {
            return;
          }

          refreshing = true;
          lastRefresh = Date.now();
          try {
            // Hints never replace status. Do not cancel/restart an overlapping GET.
            await queryClient.invalidateQueries(
              { queryKey: [...scope, 'scan', scanId] },
              { cancelRefetch: false },
            );

            if (
              mounted &&
              !document.hidden &&
              queryClient.getQueryState([...scope, 'scan', scanId])?.status === 'success'
            ) {
              await Promise.all([
                queryClient.invalidateQueries(
                  { queryKey: [...scope, 'results', scanId] },
                  { cancelRefetch: false },
                ),
                queryClient.invalidateQueries(
                  { queryKey: [...scope, 'sbom', scanId] },
                  { cancelRefetch: false },
                ),
                queryClient.invalidateQueries(
                  { queryKey: [...scope, 'vuln', scanId] },
                  { cancelRefetch: false },
                ),
              ]);
            }
          } finally {
            refreshing = false;

            if (pending && mounted) {
              refresh();
            }
          }
        },
        Math.max(0, 1000 - (Date.now() - lastRefresh)),
      );
    };
    let close: () => void;
    try {
      close = transport.subscribeEvents(
        scanId,
        refresh,
        () => {
          if (!mounted) {
            return;
          }

          setRealtime('reconnecting');
          reconnectTimer ??= setTimeout(() => {
            if (mounted) {
              setRealtime('polling');
            }
          }, 15_000);
        },
        () => {
          if (!mounted) {
            return;
          }

          clearTimeout(reconnectTimer);
          reconnectTimer = undefined;
          setRealtime('connected');
          refresh();
        },
      );
    } catch {
      // Invalid ID or unavailable EventSource: keep polling the GET snapshot.
      setRealtime('polling');

      return;
    }

    return () => {
      mounted = false;
      clearTimeout(refreshTimer);
      clearTimeout(reconnectTimer);
      close();
    };
  }, [demo, active, transport, queryClient, scanId, streamKey, scope]);

  return realtime;
}

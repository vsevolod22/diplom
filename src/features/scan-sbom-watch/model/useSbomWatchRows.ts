import { useEffect, useRef, useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { isTerminalScanState } from '@/features/scan-status/state';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus, ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';
import { sbomWatchStatus, useSbomWatch, type SbomWatchStatus } from '../scanSbomWatch';

export type WatchRow = {
  scanId: string;
  pending: boolean;
  imageReference: ScanStatus['imageReference'] | undefined;
  kind: SbomWatchStatus;
};

export type WatchHistory = {
  owner: string;
  scope: readonly unknown[];
  transport: ScanTransport;
  scans?: readonly ScanSummary[];
};

function matchingTerminalScan(scans: readonly ScanSummary[], data: ScanStatus) {
  const scan = scans.find((row) => row.scanId === data.scanId);

  if (
    !scan ||
    !isTerminalScanState(scan.state) ||
    (scan.digest && data.digest && scan.digest !== data.digest) ||
    (scan.platform && data.platform && scan.platform !== data.platform)
  ) {
    return;
  }

  return scan;
}

function watchQuery({ scope, transport }: WatchHistory, id: string, scanId: string, denied: boolean) {
  return {
    queryKey: [...scope, 'sbom-watch', id, scanId],
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const status = await transport.get(scanId, signal);
      signal.throwIfAborted();

      return status.scanId === scanId ? status : null;
    },
    enabled: !denied,
    retry: false,
    gcTime: 0,
    networkMode: 'always' as const,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  };
}

export function useSbomWatchRows(history: WatchHistory, id: string) {
  const { owner, scans } = history;
  const client = useQueryClient();
  const remaining = useSbomWatch(owner);
  const [hadWatches, setHadWatches] = useState(Boolean(remaining?.length));

  if (!hadWatches && remaining?.length) {
    setHadWatches(true);
  }

  const [denied, setDenied] = useState(false);
  const checkedTerminal = useRef(new Set<string>());
  const queries = (remaining ?? []).map((scanId) => watchQuery(history, id, scanId, denied));
  const statuses = useQueries({ queries });
  const accessLost = denied || statuses.some(({ error }) => error instanceof ScanAccessError);

  if (!denied && accessLost) {
    setDenied(true);
  }

  useEffect(() => {
    if (accessLost || !scans) {
      return;
    }

    statuses.forEach(({ data, refetch }, index) => {
      if (!data || sbomWatchStatus(data) !== 'waiting') {
        return;
      }

      const scan = matchingTerminalScan(scans, data);

      if (!scan) {
        return;
      }

      // Active row updates include the verified report. A manual list refresh only carries the state.
      if (scan.perCheck) {
        client.setQueryData(queries[index].queryKey, scan);
      } else if (!checkedTerminal.current.has(scan.scanId)) {
        checkedTerminal.current.add(scan.scanId);
        void refetch();
      }
    });
  }, [accessLost, client, queries, scans, statuses]);

  const rows = remaining?.map<WatchRow>((scanId, index) => {
    const status = statuses[index];
    const result = !accessLost && status.isSuccess ? status.data : null;

    return {
      scanId,
      pending: !accessLost && status.isPending,
      imageReference: result?.imageReference,
      kind: result ? sbomWatchStatus(result) : 'unknown',
    };
  });

  return { rows, hadWatches };
}

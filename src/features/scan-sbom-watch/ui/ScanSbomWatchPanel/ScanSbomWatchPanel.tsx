import { useEffect, useId, useRef, useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { isTerminalScanState } from '@/features/scan-status/state';
import type { ScanStatus, ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import { Button } from '@/shared/ui/actions/Button';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { sbomWatchStatus, setSbomWatch, useSbomWatch, type SbomWatchStatus } from '../../scanSbomWatch';
import './scan-sbom-watch.css';

const statusLabels = {
  waiting: 'Ожидаем SBOM.',
  ready: 'SBOM готов.',
  'not-produced': 'Результат SBOM не получен.',
  unknown: 'Статус SBOM неизвестен.',
} satisfies Record<SbomWatchStatus, string>;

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

// The parent mounts a fresh panel for each history visit and each confirmed session.
export function ScanSbomWatchPanel({
  owner,
  scope,
  transport,
  scans,
}: {
  owner: string;
  scope: readonly unknown[];
  transport: ScanTransport;
  scans?: readonly ScanSummary[];
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const guard = useClickGuard();
  const client = useQueryClient();
  const remaining = useSbomWatch(owner);
  const [hadWatches, setHadWatches] = useState(Boolean(remaining?.length));

  if (!hadWatches && remaining?.length) {
    setHadWatches(true);
  }

  const [denied, setDenied] = useState(false);
  const checkedTerminal = useRef(new Set<string>());
  const queries = (remaining ?? []).map((scanId) => ({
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
  }));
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

  if (!hadWatches && remaining?.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby={id} onClickCapture={guard}>
      <div className="scan-sbom-watch grid min-w-0 gap-3">
        <h2 id={id} ref={heading} tabIndex={-1} className="text-lg font-bold">
          Жду SBOM
        </h2>
        {remaining ? (
          remaining.length > 0 ? (
            <ul className="grid gap-3" aria-label="Отмеченные сканы">
              {remaining.map((scanId, index) => {
                const status = statuses[index];
                const result = !accessLost && status.isSuccess ? status.data : null;
                const kind = result ? sbomWatchStatus(result) : 'unknown';

                return (
                  <li
                    key={scanId}
                    aria-busy={!accessLost && status.isPending}
                    className="grid min-w-0 gap-1 border-t border-(--wb-line) pt-3"
                  >
                    {result?.imageReference ? (
                      <p className="[overflow-wrap:anywhere]">{result.imageReference.split('@')[0]}</p>
                    ) : null}
                    <p className="text-sm [overflow-wrap:anywhere]" id={`${id}-${scanId}`}>
                      ID <code>{scanId}</code>
                    </p>
                    <p role="status" aria-describedby={`${id}-${scanId}`}>
                      {!accessLost && status.isPending ? 'Проверяем статус SBOM…' : statusLabels[kind]}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      {kind === 'ready' ? (
                        <WorkbenchLink to={`/scans/${scanId}`} aria-describedby={`${id}-${scanId}`}>
                          Открыть отчёт
                        </WorkbenchLink>
                      ) : null}
                      <Button
                        variant="secondary"
                        type="button"
                        aria-describedby={`${id}-${scanId}`}
                        onClick={(event) => {
                          if (setSbomWatch(owner, scanId, false) !== 'saved') {
                            toast.error('Не удалось снять отметку.', { id: `sbom-watch:${scanId}` });

                            return;
                          }

                          if (event.currentTarget.ownerDocument.activeElement === event.currentTarget) {
                            heading.current?.focus();
                          }

                          toast.success('Отметка снята.', { id: `sbom-watch:${scanId}` });
                        }}
                      >
                        Снять отметку
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>Отмеченных сканов больше нет.</p>
          )
        ) : (
          <p>Не удалось прочитать отметки. Проверьте настройки хранилища браузера.</p>
        )}
      </div>
    </section>
  );
}

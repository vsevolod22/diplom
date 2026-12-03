import { useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { Button } from '@/shared/ui/actions/Button';
import { Card } from '@/shared/ui/surfaces/Card';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { readSbomWatch, sbomWatchStatus, setSbomWatch, type SbomWatchStatus } from '../../scanSbomWatch';

const statusLabels = {
  waiting: 'Ожидаем SBOM.',
  ready: 'SBOM готов.',
  'not-produced': 'Результат SBOM не получен.',
  unknown: 'Статус SBOM неизвестен.',
} satisfies Record<SbomWatchStatus, string>;

async function checkWatches(transport: ScanTransport, ids: readonly string[], signal: AbortSignal) {
  const entries = await Promise.all(
    ids.map(async (id) => {
      try {
        const status = await transport.get(id, signal);
        if (status.scanId === id)
          return [id, { kind: sbomWatchStatus(status), image: status.imageReference }] as const;
      } catch (error) {
        if (error instanceof ScanAccessError) throw error;
      }
      return [id, null] as const;
    }),
  );
  signal.throwIfAborted();
  return new Map(entries);
}

// The parent mounts a fresh panel for each history visit and each confirmed session.
export function ScanSbomWatchPanel({
  owner,
  scope,
  transport,
}: {
  owner: string;
  scope: readonly unknown[];
  transport: ScanTransport;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [watchIds] = useState(() => readSbomWatch(owner));
  const [removed, setRemoved] = useState<string[]>([]);
  const [feedback, setFeedback] = useState('');
  const statuses = useQuery({
    queryKey: [...scope, 'sbom-watch', id],
    queryFn: ({ signal }) => checkWatches(transport, watchIds ?? [], signal),
    enabled: Boolean(watchIds?.length),
    retry: false,
    gcTime: 0,
    networkMode: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: false,
  });
  if (watchIds?.length === 0) return null;

  const remaining = watchIds?.filter((scanId) => !removed.includes(scanId));
  return (
    <section aria-labelledby={id}>
      <Card className="grid min-w-0 gap-3">
        <h2 id={id} ref={heading} tabIndex={-1} className="text-lg font-bold">
          Жду SBOM
        </h2>
        <p>Проверяем отмеченные сканы при открытии истории. Уведомления не отправляются.</p>
        {remaining ? (
          remaining.length > 0 ? (
            <ul className="grid gap-3" aria-label="Отмеченные сканы" aria-busy={statuses.isPending}>
              {remaining.map((scanId) => {
                const result = statuses.isSuccess ? statuses.data.get(scanId) : null;
                return (
                  <li key={scanId} className="grid min-w-0 gap-1 border-t border-(--wb-line) pt-3">
                    {result?.image ? (
                      <p className="[overflow-wrap:anywhere]">{result.image.split('@')[0]}</p>
                    ) : null}
                    <p className="text-sm [overflow-wrap:anywhere]" id={`${id}-${scanId}`}>
                      ID <code>{scanId}</code>
                    </p>
                    <p role="status" aria-describedby={`${id}-${scanId}`}>
                      {statuses.isPending
                        ? 'Проверяем статус SBOM…'
                        : statusLabels[result?.kind ?? 'unknown']}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      {result?.kind === 'ready' ? (
                        <WorkbenchLink
                          to={`/scans/${scanId}`}
                          aria-describedby={`${id}-${scanId}`}
                        >
                          Открыть отчёт
                        </WorkbenchLink>
                      ) : null}
                      <Button
                        variant="secondary"
                        type="button"
                        aria-describedby={`${id}-${scanId}`}
                        onClick={(event) => {
                          if (setSbomWatch(owner, scanId, false) !== 'saved') {
                            setFeedback('Не удалось снять отметку в этом браузере. Попробуйте ещё раз.');
                            return;
                          }
                          if (event.currentTarget.ownerDocument.activeElement === event.currentTarget)
                            heading.current?.focus();
                          setRemoved((current) => [...current, scanId]);
                          setFeedback('Отметка снята.');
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
        <p role="status">{feedback}</p>
      </Card>
    </section>
  );
}

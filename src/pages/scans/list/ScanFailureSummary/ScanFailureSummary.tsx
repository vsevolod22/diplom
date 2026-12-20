import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { ExpandRegion } from '@/shared/ui/ExpandRegion/ExpandRegion';
import { ChevronDown } from 'lucide-react';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus, ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';

import { groupScanFailures } from './scanFailureGroups';
import './scan-failure-summary.css';

// A long paginated history must not fan out into hundreds of GETs on one click.
const batchSize = 12;
const concurrency = 3;
const runKey = (scan: ScanSummary) =>
  JSON.stringify([scan.scanId, scan.state, scan.digest, scan.platform, scan.targetLabel]);

type Props = { scans: ScanSummary[]; transport: ScanTransport; demo: boolean };

export function ScanFailureSummary({ scans, transport, demo }: Props) {
  const id = useId();
  const toggleButton = useRef<HTMLButtonElement>(null);
  const trackAction = useCallback((button: HTMLButtonElement | null) => {
    if (!button) {
      return;
    }

    return () => {
      if (button === button.ownerDocument.activeElement) {
        toggleButton.current?.focus();
      }
    };
  }, []);
  const candidates = useMemo(
    () => scans.filter((s) => s.state === 'failed' || s.state === 'partial'),
    [scans],
  );
  const [open, setOpen] = useState(false);
  const [statuses, setStatuses] = useState(() => new Map<string, ScanStatus | null>());
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
    },
    [transport],
  );

  const remaining = candidates.filter((scan) => !statuses.has(runKey(scan)));
  const unreadable = candidates.filter((scan) => statuses.get(runKey(scan)) === null);
  const groups = useMemo(
    () =>
      groupScanFailures(
        candidates.flatMap((scan) => {
          const status = statuses.get(runKey(scan));

          return status === undefined ? [] : [{ scan, status }];
        }),
      ),
    [candidates, statuses],
  );

  async function load(rows: ScanSummary[]) {
    if (pending.current || !rows.length) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setBusy(true);
    const batch = rows.slice(0, batchSize);
    const updates = new Map<string, ScanStatus | null>();
    try {
      for (let i = 0; i < batch.length; i += concurrency) {
        signal.throwIfAborted();
        await Promise.all(
          batch.slice(i, i + concurrency).map(async (scan) => {
            let status: ScanStatus | null = null;
            try {
              const result = await transport.get(scan.scanId, signal);

              if (
                result.scanId === scan.scanId &&
                result.state === scan.state &&
                !(result.digest && scan.digest && result.digest !== scan.digest) &&
                !(result.platform && scan.platform && result.platform !== scan.platform)
              ) {
                status = result;
              }
            } catch (error) {
              if (error instanceof ScanAccessError) {
                throw error;
              }
            }
            updates.set(runKey(scan), status);
          }),
        );
      }

      if (!signal.aborted) {
        setStatuses((previous) => new Map([...previous, ...updates]));
      }
    } catch (error) {
      if (!signal.aborted && error instanceof ScanAccessError) {
        controller.abort();
        setStatuses(new Map());
        setDenied(true);
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  if (!candidates.length) {
    return null;
  }

  function toggle() {
    if (open) {
      pending.current?.abort();
      pending.current = null;
      setBusy(false);
      setStatuses(new Map());
      setDenied(false);
    } else {
      void load(candidates);
    }

    setOpen(!open);
  }

  return (
    <div className="scan-failure-summary">
      <button
        type="button"
        ref={toggleButton}
        className="scan-failure-summary__toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={toggle}
      >
        Почему проверки не завершились? <ChevronDown size={18} aria-hidden="true" />
      </button>
      <ExpandRegion id={id} open={open}>
        <section aria-label="Причины незавершённых проверок">
          <p>
            Только неудачные и частичные запуски из загруженной истории. Один запуск может иметь несколько
            причин.
          </p>
          <p role="status">
            {denied
              ? 'Нет доступа к статусам. Проверьте сессию и обновите историю.'
              : busy
                ? 'Загружаем причины…'
                : `Разобрано запусков: ${candidates.length - remaining.length - unreadable.length} из ${candidates.length}.`}
          </p>
          {groups.map((group) => (
            <div className="scan-failure-summary__group" key={group.key}>
              <h3>{group.title}</h3>
              <p>
                {group.stage && <>Этап: {group.stage}. </>}Запусков: {group.scans.length}
              </p>
              <ul>
                {group.scans.map((scan) => (
                  <li key={scan.scanId}>
                    <WorkbenchLink to={`${demo ? '/demo' : ''}/scans/${encodeURIComponent(scan.scanId)}`}>
                      {scan.targetLabel} · {scan.scanId}
                    </WorkbenchLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {!denied && remaining.length > 0 && (statuses.size > 0 || !busy) && (
            <GuardedButton ref={trackAction} aria-disabled={busy} onClick={() => void load(remaining)}>
              Разобрать ещё: {Math.min(remaining.length, batchSize)}
            </GuardedButton>
          )}
          {!denied && unreadable.length > 0 && (
            <GuardedButton ref={trackAction} aria-disabled={busy} onClick={() => void load(unreadable)}>
              Повторить чтение статусов
            </GuardedButton>
          )}
        </section>
      </ExpandRegion>
    </div>
  );
}

import { useId, useRef } from 'react';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import { useSbomWatchRows, type WatchHistory } from '../../model/useSbomWatchRows';
import { ScanSbomWatchRow } from '../ScanSbomWatchRow/ScanSbomWatchRow';
import { changeSbomWatch } from '../changeSbomWatch';
import './scan-sbom-watch.css';

// The parent mounts a fresh panel for each history visit and each confirmed session.
export function ScanSbomWatchPanel(history: WatchHistory) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const guard = useClickGuard();
  const { rows, hadWatches } = useSbomWatchRows(history, id);

  if (!hadWatches && rows?.length === 0) {
    return null;
  }

  function removeWatch(scanId: string, button: HTMLButtonElement) {
    changeSbomWatch(history.owner, scanId, {
      source: 'history',
      marked: false,
      onRemoved() {
        if (button.ownerDocument.activeElement === button) {
          heading.current?.focus();
        }
      },
    });
  }

  return (
    <section aria-labelledby={id} onClickCapture={guard}>
      <div className="scan-sbom-watch grid min-w-0 gap-3">
        <h2 id={id} ref={heading} tabIndex={-1} className="text-lg font-bold">
          Жду SBOM
        </h2>
        {rows ? (
          rows.length > 0 ? (
            <ul className="grid gap-3" aria-label="Отмеченные сканы">
              {rows.map((row) => (
                <ScanSbomWatchRow
                  key={row.scanId}
                  row={row}
                  descriptionId={`${id}-${row.scanId}`}
                  onRemove={removeWatch}
                />
              ))}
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

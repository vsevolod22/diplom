import { Button } from '@/shared/ui/actions/Button';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import type { WatchRow } from '../../model/useSbomWatchRows';
import type { SbomWatchStatus } from '../../scanSbomWatch';

const statusLabels = {
  waiting: 'Ожидаем SBOM.',
  ready: 'SBOM готов.',
  'not-produced': 'Результат SBOM не получен.',
  unknown: 'Статус SBOM неизвестен.',
} satisfies Record<SbomWatchStatus, string>;

type Props = {
  row: WatchRow;
  descriptionId: string;
  onRemove: (scanId: string, button: HTMLButtonElement) => void;
};

export function ScanSbomWatchRow({ row, descriptionId, onRemove }: Props) {
  const { scanId, pending, imageReference, kind } = row;

  return (
    <li aria-busy={pending} className="grid min-w-0 gap-1 border-t border-(--wb-line) pt-3">
      {imageReference ? <p className="[overflow-wrap:anywhere]">{imageReference.split('@')[0]}</p> : null}
      <p className="text-sm [overflow-wrap:anywhere]" id={descriptionId}>
        ID <code>{scanId}</code>
      </p>
      <p role="status" aria-describedby={descriptionId}>
        {pending ? 'Проверяем статус SBOM…' : statusLabels[kind]}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {kind === 'ready' ? (
          <WorkbenchLink to={`/scans/${scanId}`} aria-describedby={descriptionId}>
            Открыть отчёт
          </WorkbenchLink>
        ) : null}
        <Button
          variant="secondary"
          type="button"
          aria-describedby={descriptionId}
          onClick={(event) => onRemove(scanId, event.currentTarget)}
        >
          Снять отметку
        </Button>
      </div>
    </li>
  );
}

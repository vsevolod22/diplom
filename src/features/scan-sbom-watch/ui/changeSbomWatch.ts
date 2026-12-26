import { toast } from 'sonner';
import { SBOM_WATCH_LIMIT, setSbomWatch } from '../scanSbomWatch';

type WatchChange =
  | { source: 'detail'; marked: boolean }
  | { source: 'history'; marked: false; onRemoved: () => void };

export function changeSbomWatch(owner: string, scanId: string, change: WatchChange) {
  const result = setSbomWatch(owner, scanId, change.marked);
  const options = { id: `sbom-watch:${scanId}` };

  if (result === 'saved') {
    if (change.source === 'history') {
      change.onRemoved();
    }

    toast.success(change.marked ? 'Отметка сохранена.' : 'Отметка снята.', options);
  } else if (change.source === 'history') {
    toast.error('Не удалось снять отметку.', options);
  } else if (result === 'full') {
    toast.error(`Можно сохранить до ${SBOM_WATCH_LIMIT} отметок. Снимите ненужную в истории.`, options);
  } else {
    toast.error('Не удалось изменить отметку.', options);
  }
}

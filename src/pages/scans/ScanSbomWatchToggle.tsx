import { useId, useState } from 'react';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { Button } from '@/shared/ui/scan-primitives';
import {
  isWatchScanId,
  readSbomWatch,
  SBOM_WATCH_LIMIT,
  sbomWatchStatus,
  setSbomWatch,
} from './scanSbomWatch';

export function ScanSbomWatchToggle({ owner, status }: { owner: string; status: ScanStatus }) {
  const id = useId();
  const scanId = status.scanId;
  const [marked, setMarked] = useState(() => readSbomWatch(owner)?.includes(scanId) ?? false);
  const [feedback, setFeedback] = useState('');
  const canMark = sbomWatchStatus(status) === 'waiting';
  if (!isWatchScanId(scanId) || (!canMark && !marked && !feedback)) return null;

  const unavailable = !marked && !canMark;
  return (
    <div className="grid justify-items-start gap-2">
      <Button
        type="button"
        variant="secondary"
        aria-pressed={marked}
        aria-disabled={unavailable || undefined}
        aria-describedby={id}
        onClick={() => {
          if (unavailable) return;
          const result = setSbomWatch(owner, scanId, !marked);
          if (result === 'saved') {
            setMarked(!marked);
            setFeedback(marked ? 'Отметка снята.' : 'Отметка сохранена.');
          } else {
            setFeedback(
              result === 'full'
                ? `Можно сохранить до ${SBOM_WATCH_LIMIT} отметок. Снимите ненужную в истории.`
                : 'Не удалось изменить отметку. Проверьте настройки хранилища браузера и попробуйте ещё раз.',
            );
          }
        }}
      >
        Жду SBOM
      </Button>
      <p id={id}>Отметка хранится в этом браузере. Статус проверяется при открытии истории.</p>
      <p role="status">{feedback}</p>
    </div>
  );
}

import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { Button } from '@/shared/ui/actions/Button';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import '@/shared/ui/dialogs/scan-info-dialog.css';
import {
  isWatchScanId,
  SBOM_WATCH_LIMIT,
  sbomWatchStatus,
  setSbomWatch,
  useSbomWatch,
} from '../../scanSbomWatch';

export function ScanSbomWatchToggle({ owner, status }: { owner: string; status: ScanStatus }) {
  const scanId = status.scanId;
  const marked = useSbomWatch(owner)?.includes(scanId) ?? false;
  const trigger = useRef<HTMLButtonElement>(null);
  const [confirming, setConfirming] = useState(false);
  const canMark = sbomWatchStatus(status) === 'waiting';

  if (!isWatchScanId(scanId) || (!canMark && !marked)) {
    return null;
  }

  function changeWatch() {
    const result = setSbomWatch(owner, scanId, !marked);

    if (result === 'saved') {
      toast.success(marked ? 'Отметка снята.' : 'Отметка сохранена.', {
        id: `sbom-watch:${scanId}`,
      });
    } else {
      toast.error(
        result === 'full'
          ? `Можно сохранить до ${SBOM_WATCH_LIMIT} отметок. Снимите ненужную в истории.`
          : 'Не удалось изменить отметку.',
        { id: `sbom-watch:${scanId}` },
      );
    }

    setConfirming(false);
  }

  return (
    <div className="grid justify-items-start gap-2">
      <GuardedButton
        ref={trigger}
        variant="secondary"
        aria-pressed={canMark ? marked : undefined}
        aria-haspopup={canMark ? undefined : 'dialog'}
        onClick={canMark ? changeWatch : () => setConfirming(true)}
      >
        {canMark ? 'Жду SBOM' : 'Снять отметку «Жду SBOM»'}
      </GuardedButton>
      <AlertDialog.Root open={confirming && marked && !canMark} onOpenChange={setConfirming}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="scan-info-overlay" />
          <AlertDialog.Content
            className="scan-info-dialog max-w-md"
            onCloseAutoFocus={(event) => {
              event.preventDefault();

              if (document.activeElement === document.body) {
                (trigger.current ?? document.getElementById('scan-detail'))?.focus();
              }
            }}
          >
            <div className="scan-info-dialog__body grid gap-4">
              <AlertDialog.Title className="scan-info-dialog__title">
                Снять отметку «Жду SBOM»?
              </AlertDialog.Title>
              <AlertDialog.Description>
                Проверка завершена. Поставить отметку заново уже не получится.
              </AlertDialog.Description>
              <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
                <AlertDialog.Cancel asChild>
                  <Button type="button" variant="secondary">
                    Отмена
                  </Button>
                </AlertDialog.Cancel>
                <AlertDialog.Action asChild>
                  <Button type="button" onClick={changeWatch}>
                    Снять отметку
                  </Button>
                </AlertDialog.Action>
              </div>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  );
}

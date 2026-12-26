import * as AlertDialog from '@radix-ui/react-alert-dialog';
import type { RefObject } from 'react';
import { Button } from '@/shared/ui/actions/Button';
import '@/shared/ui/dialogs/scan-info-dialog.css';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  trigger: RefObject<HTMLButtonElement | null>;
};

export function RemoveSbomWatchDialog({ open, onOpenChange, onConfirm, trigger }: Props) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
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
                <Button type="button" onClick={onConfirm}>
                  Снять отметку
                </Button>
              </AlertDialog.Action>
            </div>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

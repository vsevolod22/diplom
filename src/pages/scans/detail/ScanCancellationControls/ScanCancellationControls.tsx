import * as AlertDialog from '@radix-ui/react-alert-dialog';

import { Button } from '@/shared/ui/actions/Button';

type ScanCancellationControlsProps = {
  canCancel: boolean;
  staleSnapshot: boolean;
  pending: boolean;
  onCancel: () => void;
};

export function ScanCancellationControls({
  canCancel,
  staleSnapshot,
  pending,
  onCancel,
}: ScanCancellationControlsProps) {
  if (!canCancel) return null;
  return (
    <AlertDialog.Root>
          <AlertDialog.Trigger asChild>
            <Button variant="secondary" type="button" disabled={staleSnapshot || pending}>
              {pending ? 'Отменяем…' : 'Отменить скан'}
            </Button>
          </AlertDialog.Trigger>
          <AlertDialog.Portal>
            <AlertDialog.Overlay className="scan-info-overlay" />
            <AlertDialog.Content className="scan-info-dialog scan-cancel-dialog">
              <AlertDialog.Title className="text-xl font-semibold">Отменить скан?</AlertDialog.Title>
              <AlertDialog.Description className="text-sm leading-relaxed">
                Готовые результаты сохранятся.
              </AlertDialog.Description>
              <div className="flex flex-wrap justify-end gap-3">
                <AlertDialog.Cancel asChild>
                  <Button variant="secondary" type="button">
                    Продолжить сканирование
                  </Button>
                </AlertDialog.Cancel>
                <AlertDialog.Action asChild>
                  <Button
                    type="button"
                    disabled={staleSnapshot || pending}
                    onClick={() => {
                      if (!staleSnapshot && !pending) onCancel();
                    }}
                  >
                    Подтвердить отмену
                  </Button>
                </AlertDialog.Action>
              </div>
            </AlertDialog.Content>
          </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

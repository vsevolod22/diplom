import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { Button } from '@/shared/ui/actions/Button';
import { checkSetLabel, type CheckSet } from '../checkSets';

export type TemplateConfirmation = {
  action: 'replace' | 'remove';
  saved: CheckSet;
  selected: CheckSet;
};

type Props = {
  confirmation: TemplateConfirmation;
  onClose: () => void;
  onConfirm: () => void;
  restoreFocus: () => void;
};

export function CheckTemplateDialog({ confirmation, onClose, onConfirm, restoreFocus }: Props) {
  const removing = confirmation.action === 'remove';

  return (
    <AlertDialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="scan-info-overlay" />
        <AlertDialog.Content
          className="scan-info-dialog preference-leave max-w-md"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            restoreFocus();
          }}
        >
          <div className="scan-info-dialog__body grid gap-4">
            <AlertDialog.Title className="scan-info-dialog__title">
              {removing ? 'Удалить сохранённый набор?' : 'Заменить сохранённый набор?'}
            </AlertDialog.Title>
            <AlertDialog.Description>
              {removing ? 'Будет удалён' : 'Будет заменён'} набор: {checkSetLabel(confirmation.saved)}.
              {!removing && ` Новый набор: ${checkSetLabel(confirmation.selected)}.`}
            </AlertDialog.Description>
            <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
              <AlertDialog.Cancel asChild>
                <Button type="button">Отмена</Button>
              </AlertDialog.Cancel>
              <AlertDialog.Action asChild>
                <Button type="button" variant="secondary" onClick={onConfirm}>
                  {removing ? 'Удалить набор' : 'Заменить набор'}
                </Button>
              </AlertDialog.Action>
            </div>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

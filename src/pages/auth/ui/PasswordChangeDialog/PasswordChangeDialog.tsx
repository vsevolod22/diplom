import * as Dialog from '@radix-ui/react-dialog';
import { Button } from '@/shared/ui/actions/Button';
import '@/shared/ui/dialogs/scan-info-dialog.css';

type Props = {
  form: HTMLFormElement;
  recovery?: boolean;
  focusConfirm?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function PasswordChangeDialog({ form, recovery, focusConfirm, onCancel, onConfirm }: Props) {
  function close(confirm: boolean) {
    onCancel();

    if (!form.isConnected) {
      return;
    }

    if (confirm) {
      onConfirm();
    }
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          close(false);
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="scan-info-overlay" />
        <Dialog.Content
          className="scan-info-dialog auth-password-dialog"
          onOpenAutoFocus={(event) => {
            if (!focusConfirm) {
              return;
            }

            event.preventDefault();
            document.getElementById('account-password-confirm')?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();

            if (document.activeElement === document.body) {
              form.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus();
            }
          }}
        >
          <div className="scan-info-dialog__body">
            <Dialog.Title className="scan-info-dialog__title">Сменить пароль?</Dialog.Title>
            <Dialog.Description>
              Все сеансы аккаунта завершатся. Для входа понадобится новый пароль.
              {recovery ? ' Если здесь открыт другой аккаунт, вы выйдете и из него.' : null}
            </Dialog.Description>
            <div className="flex flex-wrap justify-end gap-3">
              <Dialog.Close asChild>
                <Button
                  id={recovery ? undefined : 'account-password-cancel'}
                  type="button"
                  variant="secondary"
                >
                  Отмена
                </Button>
              </Dialog.Close>
              <Button
                id={recovery ? undefined : 'account-password-confirm'}
                type="button"
                onClick={() => close(true)}
              >
                Сменить пароль и выйти
              </Button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

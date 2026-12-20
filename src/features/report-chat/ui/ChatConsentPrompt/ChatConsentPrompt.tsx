import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useRef } from 'react';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';
import { Button } from '@/shared/ui/actions/Button';
import '../../../../shared/ui/dialogs/scan-info-dialog.css';
import './chat-consent-dialog.css';

export function ChatConsentDialog({
  open,
  disabled,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  disabled: boolean;
  onCancel(): void;
  onConfirm(): void;
}) {
  const opener = useRef<HTMLElement | null>(null);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onCancel();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="scan-info-overlay" />
        <Dialog.Content
          className="scan-info-dialog scan-chat-consent-dialog"
          aria-modal="true"
          onOpenAutoFocus={() => {
            const active = document.activeElement;
            opener.current =
              active instanceof HTMLElement && active.closest('.scan-a1__compose') ? active : null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = opener.current;
            opener.current = null;
            const active = document.activeElement;

            if (
              active !== document.body &&
              !(event.target instanceof Node && event.target.contains(active))
            ) {
              return;
            }

            if (
              target?.isConnected &&
              !target.closest('[inert], [hidden], :disabled, [aria-disabled="true"]')
            ) {
              target.focus();
            }
          }}
        >
          <header className="scan-info-dialog__header">
            <Dialog.Title className="scan-info-dialog__title">Отправка вопроса</Dialog.Title>
            <Dialog.Close asChild>
              <button type="button" className="scan-info-dialog__close" aria-label="Закрыть">
                <X size={18} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </header>
          <div className="scan-info-dialog__body">
            <Dialog.Description className="scan-info-dialog__description">
              Отправляя вопрос, вы соглашаетесь с{' '}
              <AgreementLink label="пользовательским соглашением" hash="chat" /> и передаёте провайдеру ИИ
              данные отчёта и текст вопроса.
            </Dialog.Description>
            <div className="scan-chat-consent-dialog__actions">
              <Button type="button" variant="secondary" onClick={onCancel}>
                Отмена
              </Button>
              <Button type="button" disabled={disabled} onClick={onConfirm}>
                Согласен и отправить
              </Button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

import type { MouseEventHandler, Ref } from 'react';
import * as Dialog from '@radix-ui/react-dialog';

import { GuardedButton } from '@/shared/ui/actions/GuardedButton';

type Props = {
  guard: MouseEventHandler<HTMLElement>;
  coverage: string | null;
  trackSubmit: Ref<HTMLButtonElement>;
  sending: boolean;
  canOffer: boolean;
  confirming: boolean;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
  onCloseFocus: () => void;
};

export function GenerationActions({
  guard,
  coverage,
  trackSubmit,
  sending,
  canOffer,
  confirming,
  onConfirm,
  onOpenChange,
  onCloseFocus,
}: Props) {
  return (
    <div className="github-luna-analysis__actions" onClickCapture={guard}>
      {coverage ? <p className="github-luna-analysis__selection-count">{coverage}</p> : null}
      <GuardedButton
        ref={trackSubmit}
        variant="primary"
        aria-haspopup="dialog"
        aria-disabled={sending || undefined}
        onClick={(event) => {
          if (canOffer && event.detail <= 1) {
            onOpenChange(true);
          }
        }}
      >
        {sending ? 'Ждём ответ…' : 'Запросить платное объяснение'}
      </GuardedButton>

      {confirming ? (
        <Dialog.Root
          open
          onOpenChange={(open) => {
            if (!open) {
              onOpenChange(false);
            }
          }}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="scan-info-overlay" />
            <Dialog.Content
              className="scan-info-dialog"
              onCloseAutoFocus={(event) => {
                event.preventDefault();

                onCloseFocus();
              }}
            >
              <div className="scan-info-dialog__body grid gap-3">
                <Dialog.Title className="scan-info-dialog__title">Запросить объяснение Luna?</Dialog.Title>
                <Dialog.Description>Это платный запрос. {coverage}</Dialog.Description>
                <div className="flex flex-wrap justify-end gap-3">
                  <Dialog.Close asChild>
                    <GuardedButton>Отмена</GuardedButton>
                  </Dialog.Close>
                  <GuardedButton
                    variant="primary"
                    onClick={(event) => {
                      if (event.detail <= 1) {
                        onConfirm();
                      }
                    }}
                  >
                    Подтвердить платный запрос
                  </GuardedButton>
                </div>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      ) : null}
    </div>
  );
}

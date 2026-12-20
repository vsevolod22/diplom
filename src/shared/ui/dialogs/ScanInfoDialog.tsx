import * as Dialog from '@radix-ui/react-dialog';
import type { ComponentProps, ReactNode } from 'react';
import { Info, X } from 'lucide-react';
import './scan-info-dialog.css';

type Props = {
  title: string;
  triggerLabel?: string;
  description: string;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  presentation?: 'dialog' | 'sheet';
  onCloseAutoFocus?: ComponentProps<typeof Dialog.Content>['onCloseAutoFocus'];
};

/** Informational only: opening this dialog never initiates an operation. */
export function ScanInfoDialog({
  title,
  triggerLabel = title,
  description,
  children,
  open,
  onOpenChange,
  presentation = 'dialog',
  onCloseAutoFocus,
}: Props) {
  const isSheet = presentation === 'sheet';

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>
        <button type="button" className="scan-info-trigger">
          <Info size={16} aria-hidden="true" /> {triggerLabel}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="scan-info-overlay" />
        <Dialog.Content
          className="scan-info-dialog"
          data-presentation={presentation}
          aria-modal="true"
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <header className="scan-info-dialog__header">
            <Dialog.Title className="scan-info-dialog__title">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                className="scan-info-dialog__close"
                aria-label={isSheet ? 'Закрыть' : undefined}
              >
                {isSheet ? null : 'Закрыть'} <X size={18} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </header>
          <div
            className="scan-info-dialog__body"
            role={isSheet ? 'region' : undefined}
            aria-label={isSheet ? 'Содержимое панели' : undefined}
            tabIndex={isSheet ? 0 : undefined}
          >
            <Dialog.Description className="scan-info-dialog__description">{description}</Dialog.Description>
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

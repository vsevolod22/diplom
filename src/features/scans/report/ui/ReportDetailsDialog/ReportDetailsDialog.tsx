import * as Dialog from '@radix-ui/react-dialog';
import { ChevronRight, X } from 'lucide-react';
import { useContext, type ReactNode } from 'react';
import { ReportDetailsHidden } from './reportDetailsHidden';
import './report-details-dialog.css';

export function ReportDetailsDialog({
  triggerLabel,
  title,
  description,
  children,
}: {
  triggerLabel: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  // Portals are outside the hidden tab. Unmount the focus trap with its trigger.
  if (useContext(ReportDetailsHidden)) {
    return null;
  }

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button type="button" className="report-details-link">
          <span>{triggerLabel}</span>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="report-details-dialog__overlay" />
        <Dialog.Content className="report-details-dialog">
          <header className="report-details-dialog__header">
            <div className="report-details-dialog__heading">
              <Dialog.Title className="report-details-dialog__title">{title}</Dialog.Title>
              <Dialog.Description className="report-details-dialog__description">
                {description}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" className="report-details-dialog__close" aria-label="Закрыть подробности">
                <X size={18} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </header>
          <div className="report-details-dialog__body" role="region" aria-label={title} tabIndex={0}>
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

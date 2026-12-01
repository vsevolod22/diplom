import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/Button/Button';
import { Dialog, DialogContent, DialogTitle } from '@/shared/ui/Dialog/Dialog';
import { Spinner } from '@/shared/ui/Spinner/Spinner';

interface UnsavedChangesDialogProps {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  isProcessing?: boolean;
  title?: string;
  confirmLabel?: string;
  processingLabel?: string;
  cancelLabel?: string;
  showCancelButton?: boolean;
}

/**
 * Показывает подтверждение действия при несохраненных изменениях.
 * Принимает состояние открытия, callbacks и тексты кнопок, возвращает JSX диалога.
 */
export const UnsavedChangesDialog = ({
  open,
  onConfirm,
  onCancel,
  isProcessing = false,
  title,
  confirmLabel,
  processingLabel,
  cancelLabel,
  showCancelButton = true,
}: UnsavedChangesDialogProps) => {
  const { t } = useTranslation('global');
  const resolvedTitle = title ?? t('unsaved_changes.title');
  const resolvedConfirmLabel = confirmLabel ?? t('unsaved_changes.confirm');
  const resolvedProcessingLabel = processingLabel ?? resolvedConfirmLabel;
  const resolvedCancelLabel = cancelLabel ?? t('unsaved_changes.cancel');

  // Закрывает диалог через cancel, если сохранение сейчас не выполняется.
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && !isProcessing) {
      onCancel();
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="md:w-[537px] gap-9 overflow-hidden rounded-[20px] bg-fill-primary md:p-10 outline outline-1 outline-fill-tertiary outline-offset-[-1px]"
      >
        <div className="flex flex-col items-center justify-start gap-9 self-stretch">
          <DialogTitle className="self-stretch text-center font-inter text-2xl font-semibold leading-8 text-text-quaternary">
            {resolvedTitle}
          </DialogTitle>
          <div className="inline-flex items-center justify-center gap-2.5">
            <Button
              onClick={onConfirm}
              disabled={isProcessing}
              className="w-26 overflow-hidden rounded-lg bg-primary px-5 py-2.5"
            >
              {isProcessing ? (
                <span className="inline-flex items-center gap-2 font-inter text-md leading-6 text-on-primary normal-case">
                  <Spinner className="size-4" aria-hidden />
                  <span>{resolvedProcessingLabel}</span>
                </span>
              ) : (
                <span className="font-inter text-md uppercase leading-6 text-on-primary">
                  {resolvedConfirmLabel}
                </span>
              )}
            </Button>
            {showCancelButton && (
              <Button
                variant="secondary"
                onClick={onCancel}
                disabled={isProcessing}
                className="w-24 overflow-hidden rounded-lg px-5 py-2.5"
              >
                <span className="font-inter text-md uppercase leading-6 text-text-tertiary">
                  {resolvedCancelLabel}
                </span>
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogTitle } from '@/shared/ui';
import { Download, Trash2, XIcon } from 'lucide-react';

export interface SaveRecordingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: () => void;
  onDiscard: () => void;
}

/**
 * Спрашивает, сохранить ли результат записи или отказаться от него.
 * @returns JSX модального окна с действиями сохранения и отмены.
 */
export const SaveRecordingModal = ({ open, onOpenChange, onSave, onDiscard }: SaveRecordingModalProps) => {
  const { t } = useTranslation('meetings');

  const handleSave = () => {
    onSave();
    onOpenChange(false);
  };

  const handleDiscard = () => {
    onDiscard();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[92vw] max-w-[40.75rem] rounded-3xl bg-fill-primary px-6 py-8 outline outline-1 outline-fill-quaternary outline-offset-[-0.0625rem] sm:px-10 sm:py-10"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">{t('recording.save_modal.title')}</DialogTitle>

        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="absolute right-6 top-6 inline-flex size-6 items-center justify-center text-text-quaternary transition-colors hover:text-text-tertiary"
        >
          <XIcon className="size-3.5" />
          <span className="sr-only">{t('recording.save_modal.close')}</span>
        </button>

        <div className="flex flex-col items-center gap-10 pt-2">
          <h2
            className="text-center font-inter text-3xl font-semibold leading-8 text-text-quaternary"
            aria-hidden="true"
          >
            {t('recording.save_modal.heading')}
          </h2>

          <div className="flex w-full flex-col gap-3">
            <Button
              onClick={handleSave}
              className="h-11 w-full rounded-lg bg-primary px-3 py-2.5 font-inter text-sm font-semibold tracking-[0.02em] text-on-primary transition-colors hover:bg-primary-hover"
            >
              <span className="flex items-center justify-center gap-2">
                <Download className="size-5" />
                {t('recording.save_modal.save')}
              </span>
            </Button>

            <Button
              onClick={handleDiscard}
              className="h-11 w-full rounded-lg bg-button-secondary px-3 py-2.5 font-inter text-sm font-semibold tracking-[0.02em] text-text-tertiary transition-colors hover:bg-button-secondary-hover"
            >
              <span className="flex items-center justify-center gap-2">
                <Trash2 className="size-5 text-text-tertiary" />
                {t('recording.save_modal.discard')}
              </span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

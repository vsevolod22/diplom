import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@/shared/ui';
import { useTranslation } from 'react-i18next';

interface LogoutConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

/**
 * Показывает подтверждение выхода из аккаунта из бокового меню.
 * Принимает состояние открытия и callbacks диалога, возвращает JSX модального окна.
 */
export const LogoutConfirmDialog = ({ open, onOpenChange, onConfirm }: LogoutConfirmDialogProps) => {
  const { t } = useTranslation('global');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="w-[420px] max-w-[90vw] gap-8 overflow-hidden rounded-[20px] bg-fill-primary p-8 outline outline-fill-tertiary -outline-offset-1"
      >
        <div className="flex flex-col items-center justify-start gap-6 self-stretch text-center">
          <DialogTitle className="self-stretch font-inter font-semibold text-xl text-text-quaternary leading-7">
            {t('navigation.logout_confirm_title')}
          </DialogTitle>
          <DialogDescription className="sr-only" />
          <div className="inline-flex items-center justify-center gap-3">
            <Button onClick={onConfirm} className="w-24 overflow-hidden rounded-lg bg-primary px-5 py-2.5">
              <span className="font-inter text-md uppercase leading-6 text-on-primary">
                {t('common.yes')}
              </span>
            </Button>
            <Button
              onClick={() => onOpenChange(false)}
              className="w-24 overflow-hidden rounded-lg bg-button-secondary px-5 py-2.5 hover:bg-button-secondary-hover"
            >
              <span className="font-inter text-md uppercase leading-6 text-text-tertiary">
                {t('common.cancel')}
              </span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

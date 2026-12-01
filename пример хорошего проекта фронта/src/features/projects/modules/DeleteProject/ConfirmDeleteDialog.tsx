import { Button, Dialog, DialogContent, DialogTitle } from '@/shared/ui';
import { LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
interface ConfirmDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void | Promise<void>;
  projectName?: string;
  isPending?: boolean;
}

interface ProjectAccessPendingDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  title: string;
  yesLabel: string;
  noLabel: string;
  isPending?: boolean;
}

import { cn } from '@/shared/utils';

/**
 * Подтверждает удаление проекта и пробрасывает пользовательское решение наружу.
 * @returns JSX модального окна подтверждения удаления проекта.
 */
export const ConfirmDeleteDialog = ({
  open,
  onOpenChange,
  onConfirm,
  projectName,
  isPending = false,
}: ConfirmDeleteDialogProps) => {
  const { t } = useTranslation('project');
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && isPending) {
      return;
    }

    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="md:w-[537px] gap-9 overflow-hidden rounded-[20px] bg-fill-primary md:p-10 outline outline-1 outline-fill-tertiary outline-offset-[-1px]"
      >
        <div className="flex flex-col items-center justify-start gap-9 self-stretch">
          <DialogTitle className="self-stretch text-center font-inter font-semibold text-2xl text-text-quaternary leading-8">
            {t('delete.confirm.message', { name: projectName ? ` «${projectName}»` : '' })}
          </DialogTitle>
          <div className="inline-flex items-center justify-center gap-2.5">
            <Button
              onClick={() => {
                void onConfirm();
              }}
              disabled={isPending}
              className={cn('overflow-hidden rounded-lg bg-primary px-3 py-2.5', !isPending && 'w-24')}
            >
              {isPending ? <LoaderCircle className="size-4 animate-spin" /> : null}
              <span className="font-inter text-md leading-6 text-on-primary">
                {isPending ? t('actions.deleting') : t('delete.confirm.yes')}
              </span>
            </Button>
            <Button
              onClick={() => onOpenChange(false)}
              disabled={isPending}
              className="w-24 overflow-hidden rounded-lg bg-button-secondary px-5 py-2.5 hover:bg-button-secondary-hover"
            >
              <span className="font-inter text-md  uppercase leading-6 text-text-tertiary">
                {t('delete.confirm.no')}
              </span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

/**
 * Сообщает о невозможности удалить проект из-за оставшихся участников с доступом.
 * @returns JSX предупреждающего диалога с действиями подтверждения и отмены.
 */
export const ProjectAccessPendingDeleteDialog = ({
  open,
  onOpenChange,
  onConfirm,
  onCancel,
  title,
  yesLabel,
  noLabel,
  isPending = false,
}: ProjectAccessPendingDeleteDialogProps) => {
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && isPending) {
      return;
    }

    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="w-[537px] gap-9 overflow-hidden rounded-[20px] bg-fill-primary p-10 outline outline-1 outline-fill-tertiary outline-offset-[-1px]"
      >
        <div className="flex flex-col items-center justify-start gap-9 self-stretch">
          <DialogTitle className="self-stretch text-center font-semibold text-2xl text-text-quaternary leading-8">
            {title}
          </DialogTitle>
          <div className="inline-flex items-center justify-center gap-2.5">
            <Button
              onClick={() => {
                void onConfirm();
              }}
              className="w-24 overflow-hidden rounded-lg bg-primary px-5 py-2.5"
            >
              <span className="text-md text-on-primary uppercase leading-6">{yesLabel}</span>
            </Button>
            <Button
              onClick={onCancel}
              disabled={isPending}
              className="w-24 overflow-hidden rounded-lg bg-button-secondary px-5 py-2.5 hover:bg-button-secondary-hover"
            >
              <span className="text-md text-text-tertiary uppercase leading-6">{noLabel}</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

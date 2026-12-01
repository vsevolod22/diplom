import { useEffect, useState } from 'react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
} from '@/shared/ui';

interface AdminCompanyDangerZoneProps {
  companyTitle: string;
  deleteErrorMessage?: string;
  isDeletePending: boolean;
  isPageBusy: boolean;
  onDelete: () => void | Promise<void>;
}

type AdminCompanyDeleteDialogStep = 'warning' | 'confirm';

export const AdminCompanyDangerZone = ({
  companyTitle,
  deleteErrorMessage,
  isDeletePending,
  isPageBusy,
  onDelete,
}: AdminCompanyDangerZoneProps) => {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [dialogStep, setDialogStep] = useState<AdminCompanyDeleteDialogStep>('warning');

  useEffect(() => {
    if (isDialogOpen) {
      return;
    }

    setDialogStep('warning');
  }, [isDialogOpen]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && isDeletePending) {
      return;
    }

    setIsDialogOpen(nextOpen);
  };

  const isConfirmStep = dialogStep === 'confirm';

  return (
    <>
      <Button
        type="button"
        variant="destructive"
        disabled={isPageBusy}
        onClick={() => {
          handleOpenChange(true);
        }}
      >
        Удалить компанию
      </Button>

      <AlertDialog open={isDialogOpen} onOpenChange={handleOpenChange}>
        <AlertDialogContent className="max-w-[42rem] p-7 sm:p-8">
          <div className="space-y-6">
            <AlertDialogHeader className="gap-2 sm:flex-col sm:gap-2">
              <div className="text-sm text-text-secondary">{isConfirmStep ? 'Шаг 2 из 2' : 'Шаг 1 из 2'}</div>
              <AlertDialogTitle className="max-w-[32rem]">
                {isConfirmStep ? 'Подтвердите удаление компании' : 'Удаление компании'}
              </AlertDialogTitle>
              <AlertDialogDescription className="max-w-[34rem] leading-6">
                {isConfirmStep
                  ? `Компания «${companyTitle}» будет заморожена. Участники потеряют доступ к рабочему пространству. Если нужна дополнительная проверка, вернитесь назад перед финальным подтверждением.`
                  : 'Компания останется в реестре, но перейдёт в замороженное состояние. На следующем шаге нужно будет ещё раз подтвердить удаление. Действие нельзя отменить.'}
              </AlertDialogDescription>
            </AlertDialogHeader>

            {deleteErrorMessage ? (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
                {deleteErrorMessage}
              </div>
            ) : null}

            <AlertDialogFooter className="justify-end gap-3 pt-1">
              {isConfirmStep ? (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full sm:w-auto"
                    disabled={isDeletePending}
                    onClick={() => {
                      setDialogStep('warning');
                    }}
                  >
                    Назад
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    className="w-full sm:w-auto"
                    disabled={isPageBusy}
                    onClick={() => {
                      void onDelete();
                    }}
                  >
                    {isDeletePending ? 'Удаляем…' : 'Удалить компанию'}
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full sm:w-auto"
                    disabled={isPageBusy}
                    onClick={() => {
                      handleOpenChange(false);
                    }}
                  >
                    Отмена
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    className="w-full sm:w-auto"
                    disabled={isPageBusy}
                    onClick={() => {
                      setDialogStep('confirm');
                    }}
                  >
                    Продолжить
                  </Button>
                </>
              )}
            </AlertDialogFooter>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

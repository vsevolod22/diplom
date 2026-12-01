import { useIsMobile } from '@/shared/hooks';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Separator,
} from '@/shared/ui';
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/shared/ui/Drawer/Drawer';
import { cn } from '@/shared/utils';
import { X } from 'lucide-react';
import { FormProvider } from 'react-hook-form';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useDownloadMeetingShare } from '../model/api/use-download-meeting-share';
import { useSendMeetingShareEmail } from '../model/api/use-send-meeting-share-email';
import {
  createShareMeetingDialogFormValues,
  type ShareMeetingDialogSubmitValues,
  useShareMeetingDialogForm,
} from '../model/form/share-meeting-dialog-form';
import { createShareMeetingDialogSubmitPlan } from '../model/utils/share-meeting-dialog-submit-plan';
import type { ShareMeetingDialogProps } from '../model/types/types';
import { ShareMeetingDialogSubmitButton } from '../ui/ShareMeetingDialogSubmitButton';
import { ShareMeetingDialogForm } from './ShareMeetingDialogForm';

/**
 * Рендерит диалог/выдвижную панель шеринга встречи и связывает форму с submit-оркестрацией.
 * @returns Мобильную или десктопную версию интерфейса в зависимости от брейкпоинта.
 */
export const ShareMeetingDialog = ({
  trigger,
  meetingId,
  meetingTitle,
  defaultValues,
  onSendEmail,
  onDownload,
  className,
  onOpenChange,
}: ShareMeetingDialogProps) => {
  const { t } = useTranslation('share');
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const form = useShareMeetingDialogForm(defaultValues);
  const { handleSubmit, reset } = form;
  const { downloadMeetingShare, isPending: isDownloadPending } = useDownloadMeetingShare();
  const { sendMeetingShareEmail, isPending: isSendPending } = useSendMeetingShareEmail();

  const isBusy = isDownloadPending || isSendPending;
  // Возвращает форму к начальным значениям при закрытии.
  const resetForm = useCallback(() => {
    reset(createShareMeetingDialogFormValues(defaultValues));
  }, [defaultValues, reset]);

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen);
      onOpenChange?.(nextOpen);
      resetForm();
    },
    [onOpenChange, resetForm],
  );

  // Выполняет действие согласно submit-плану и показывает статусы в тостах.
  const handleValidSubmit = useCallback(
    async (values: ShareMeetingDialogSubmitValues) => {
      const submitPlan = createShareMeetingDialogSubmitPlan({
        meetingId,
        meetingTitle,
        values,
      });

      const requestPromise =
        submitPlan.action === 'email'
          ? sendMeetingShareEmail(submitPlan.request)
          : downloadMeetingShare(submitPlan.request);

      const handleSuccess = submitPlan.action === 'email' ? onSendEmail : onDownload;

      try {
        await toast.promise(requestPromise, {
          loading: t(submitPlan.toastKeys.loading),
          success: t(submitPlan.toastKeys.success),
          error: () => t(submitPlan.toastKeys.error),
        });
        handleSuccess?.(submitPlan.payload);
      } catch {
        return;
      }
    },
    [downloadMeetingShare, meetingId, meetingTitle, onDownload, onSendEmail, sendMeetingShareEmail, t],
  );

  const submitHandler = handleSubmit(handleValidSubmit);

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={handleOpenChange}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent className="border border-transparent bg-background">
          <FormProvider {...form}>
            <form onSubmit={submitHandler}>
              <DrawerHeader className="flex flex-row items-center justify-between rounded-t-3xl">
                <DrawerTitle className="font-semibold text-lg">{t('title')}</DrawerTitle>
                <DrawerClose asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleOpenChange(false)}
                    className="size-6 text-text-tertiary"
                  >
                    <X className="size-5" />
                  </Button>
                </DrawerClose>
              </DrawerHeader>
              <Separator />
              <div className="px-5 py-3">
                <ShareMeetingDialogForm isCompact />
              </div>
              <DrawerFooter className="px-5 pt-10 pb-6">
                <ShareMeetingDialogSubmitButton isFullWidth isBusy={isBusy} />
              </DrawerFooter>
            </form>
          </FormProvider>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        showCloseButton
        className={cn(
          'max-w-xl space-y-8 rounded-3xl border border-fill-quaternary bg-fill-primary px-8 py-8',
          className,
        )}
      >
        <DialogHeader className="space-y-2 text-left">
          <DialogTitle className="font-semibold text-3xl text-text-quaternary leading-9">
            {t('title')}
          </DialogTitle>
        </DialogHeader>
        <FormProvider {...form}>
          <form onSubmit={submitHandler}>
            <ShareMeetingDialogForm isCompact={false} />
            <DialogFooter className="mb-0 mt-8 flex gap-3">
              <ShareMeetingDialogSubmitButton isFullWidth={false} isBusy={isBusy} />
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
};

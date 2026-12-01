import { FormEvent, ReactNode } from 'react';
import { useFormContext } from 'react-hook-form';

import {
  defaultSupportRequestFormValues,
  type SupportRequestFormValues,
} from '../../model/form/support-request-form';
import { selectHelpCenterCloseSupport, selectHelpCenterIsSupportOpen } from '../../model/store/selectors';
import { useHelpCenterFlowStore } from '../../model/store/store';
import { DashboardPageHeader, DashboardPageLayout } from '@/shared/ui/DashboardShell';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/shared/ui';

interface SupportRequestFormShellProps {
  isMobile: boolean;
  isSubmitting: boolean;
  title: string;
  description: string;
  children: ReactNode;
  onSubmit: (event?: FormEvent<HTMLFormElement>) => void | Promise<void>;
}

/**
 * Отрисовывает адаптивную оболочку формы обращения в поддержку.
 * @returns Полноэкранный мобильный диалог или desktop-диалог.
 */
export const SupportRequestFormShell = ({
  isMobile,
  isSubmitting,
  title,
  description,
  children,
  onSubmit,
}: SupportRequestFormShellProps) => {
  const { reset } = useFormContext<SupportRequestFormValues>();
  const open = useHelpCenterFlowStore(selectHelpCenterIsSupportOpen);
  const closeSupport = useHelpCenterFlowStore(selectHelpCenterCloseSupport);

  const finalizeClose = () => {
    closeSupport();
    reset(defaultSupportRequestFormValues);
  };

  const requestClose = () => {
    if (isSubmitting) {
      return;
    }

    finalizeClose();
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      requestClose();
    }
  };

  if (isMobile) {
    return (
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          className="top-0 left-0 h-dvh w-screen max-h-none max-w-none translate-x-0 translate-y-0 rounded-none border-0 bg-background p-0 shadow-none"
          showCloseButton={false}
        >
          <DashboardPageLayout className="h-full max-w-none gap-5 overflow-y-auto">
            <DashboardPageHeader
              title={<span className="font-semibold text-3xl">{title}</span>}
              onBack={requestClose}
            />
            <DialogDescription className="sr-only">{description}</DialogDescription>
            <div className="flex flex-col gap-5 sm:p-2">
              <form onSubmit={onSubmit} className="flex h-full flex-col gap-5">
                {children}
              </form>
            </div>
          </DashboardPageLayout>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="max-w-120 h-150 rounded-4xl border border-fill-quaternary bg-background p-6 sm:p-8"
        showCloseButton={false}
      >
        <form onSubmit={onSubmit} className="flex h-full flex-col gap-5">
          <DialogHeader className="justify-center sm:justify-center tracking-[0.5px]">
            <DialogTitle className="text-xl sm:text-xl text-center font-medium leading-[130%]">
              {title}
            </DialogTitle>
            <DialogDescription className="sr-only">{description}</DialogDescription>
          </DialogHeader>
          {children}
        </form>
      </DialogContent>
    </Dialog>
  );
};

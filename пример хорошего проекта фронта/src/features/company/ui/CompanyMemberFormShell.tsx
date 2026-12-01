import { X } from 'lucide-react';
import { FormEvent, ReactNode } from 'react';

import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Separator,
} from '@/shared/ui';
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/shared/ui';

export interface CompanyMemberFormShellProps {
  open: boolean;
  isMobile: boolean;
  title: string;
  submitLabel: string;
  isSubmitDisabled: boolean;
  isBusy?: boolean;
  children: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSubmit: (event?: FormEvent<HTMLFormElement>) => void | Promise<void>;
}

/**
 * Отрисовывает общую адаптивную оболочку формы участника компании.
 * @param props Состояние открытия, заголовок, submit label и содержимое формы.
 * @returns Drawer на мобильных устройствах или Dialog на desktop.
 */
export const CompanyMemberFormShell = ({
  open,
  isMobile,
  title,
  submitLabel,
  isSubmitDisabled,
  isBusy = false,
  children,
  onOpenChange,
  onSubmit,
}: CompanyMemberFormShellProps) => {
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && isBusy) {
      return;
    }

    onOpenChange(nextOpen);
  };

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={handleOpenChange}>
        <DrawerContent className="border border-transparent bg-background">
          <DrawerHeader className="flex flex-row items-center justify-between rounded-t-3xl px-5 pb-2 pt-4">
            <DrawerTitle className="font-semibold text-lg">{title}</DrawerTitle>
            <DrawerClose asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => handleOpenChange(false)}
                className="size-6 text-text-tertiary"
                disabled={isBusy}
              >
                <X className="size-5" />
              </Button>
            </DrawerClose>
          </DrawerHeader>
          <Separator />
          <form onSubmit={onSubmit} className="flex flex-col gap-10 px-5 py-4">
            {children}
            <DrawerFooter className="px-0 pb-2 pt-2">
              <Button type="submit" disabled={isSubmitDisabled} className="w-full">
                {submitLabel}
              </Button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={!isBusy}
        onEscapeKeyDown={(event) => {
          if (isBusy) {
            event.preventDefault();
          }
        }}
        onInteractOutside={(event) => {
          if (isBusy) {
            event.preventDefault();
          }
        }}
      >
        <form onSubmit={onSubmit} className="flex flex-col gap-16">
          <DialogHeader>
            <DialogTitle className="text-3xl text-text-quaternary leading-8">{title}</DialogTitle>
          </DialogHeader>
          {children}
          <DialogFooter className="gap-3">
            <Button type="submit" disabled={isSubmitDisabled} className="min-w-32">
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

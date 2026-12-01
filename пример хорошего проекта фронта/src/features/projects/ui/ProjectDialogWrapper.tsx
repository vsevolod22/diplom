import { X } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  Separator,
} from '@/shared/ui';
import { Drawer, DrawerClose, DrawerContent, DrawerHeader } from '@/shared/ui/Drawer/Drawer';
import { cn } from '@/shared/utils';
import type { ReactNode } from 'react';

interface ProjectDialogWrapperProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  className?: string;
  onClose?: () => void;
}

/**
 * Обертка диалога для проектов
 * Минимальная ширина 45% с адаптивностью до мобилки
 */
export const ProjectDialogWrapper = ({
  open,
  onOpenChange,
  children,
  className = '',
  onClose,
}: ProjectDialogWrapperProps) => {
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      onClose?.();
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogPortal>
        <DialogOverlay />
        <DialogContent
          className={`w-[95vw] min-w-[280px] sm:w-[85vw] sm:min-w-[400px] md:w-[70vw] md:min-w-[45%] lg:w-auto ${className}`}
        >
          {children}
        </DialogContent>
      </DialogPortal>
    </Dialog>
  );
};

interface CreateProjectDialogSurfaceProps {
  open: boolean;
  modal: boolean;
  isMdAndBelow: boolean;
  dialogTitle: string;
  onOpenChange: (open: boolean) => void;
  onDrawerOpenChange: (open: boolean) => void;
  onDialogClose: () => void;
  children: ReactNode;
}

/**
 * Выбирает между drawer и dialog для сценария создания проекта в зависимости от брейкпоинта.
 * @returns JSX адаптивной поверхности диалога с переданным содержимым.
 */
export const CreateProjectDialogSurface = ({
  open,
  modal,
  isMdAndBelow,
  dialogTitle,
  onOpenChange,
  onDrawerOpenChange,
  onDialogClose,
  children,
}: CreateProjectDialogSurfaceProps) => {
  if (isMdAndBelow) {
    return (
      <Drawer open={open} onOpenChange={onDrawerOpenChange} modal={modal}>
        <DrawerContent
          disableAnimations={!modal}
          className={cn(
            'h-(--main-height) max-h-screen rounded-none border border-fill-quaternary bg-fill-primary data-[vaul-drawer-direction=bottom]:mt-0 data-[vaul-drawer-direction=bottom]:max-h-none',
            !modal && 'data-[vaul-drawer-direction=bottom]:rounded-none',
          )}
        >
          {modal ? (
            <>
              <DrawerHeader className="flex flex-row items-center justify-between px-4 py-3">
                <div />
                <DrawerClose asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size={'icon'}
                    onClick={() => onDrawerOpenChange(false)}
                    className="size-6.5 text-text-tertiary transition hover:bg-fill-tertiary hover:text-text-quaternary"
                  >
                    <X className="size-5" />
                  </Button>
                </DrawerClose>
              </DrawerHeader>
              <Separator className="border-fill-quaternary" />
            </>
          ) : null}
          <div className="flex flex-1 min-h-0 flex-col gap-6 overflow-y-auto px-4 pt-4 pb-6 sm:gap-7">
            <h1 className="sr-only">{dialogTitle}</h1>
            {children}
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <ProjectDialogWrapper
      open={open}
      onOpenChange={onOpenChange}
      onClose={onDialogClose}
      className="lg:min-h-[500px] lg:w-[883px]"
    >
      <DialogTitle className="sr-only">{dialogTitle}</DialogTitle>
      <div className="flex flex-col gap-6 sm:gap-7">{children}</div>
    </ProjectDialogWrapper>
  );
};

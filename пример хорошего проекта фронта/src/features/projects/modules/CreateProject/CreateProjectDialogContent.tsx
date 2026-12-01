import type { ReactNode } from 'react';
import { CreateProjectDialogSurface } from '../../ui/ProjectDialogWrapper';

interface CreateProjectDialogContentProps {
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
 * Оболочка диалога создания проекта; шаги передаются как children.
 */
export const CreateProjectDialogContent = ({
  open,
  modal,
  isMdAndBelow,
  dialogTitle,
  onOpenChange,
  onDrawerOpenChange,
  onDialogClose,
  children,
}: CreateProjectDialogContentProps) => {
  return (
    <CreateProjectDialogSurface
      open={open}
      modal={modal}
      isMdAndBelow={isMdAndBelow}
      dialogTitle={dialogTitle}
      onOpenChange={onOpenChange}
      onDrawerOpenChange={onDrawerOpenChange}
      onDialogClose={onDialogClose}
    >
      {children}
    </CreateProjectDialogSurface>
  );
};

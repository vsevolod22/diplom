import { DialogTitle } from '@/shared/ui';
import type { ReactNode } from 'react';
import { ProjectDialogWrapper } from '../../../ui/ProjectDialogWrapper';

interface ProjectSettingsDesktopShellProps {
  open: boolean;
  title: string;
  showSkeletonTitle: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  modalStack: ReactNode;
}

/**
 * Desktop-оболочка настроек проекта внутри общего project dialog wrapper.
 */
export const ProjectSettingsDesktopShell = ({
  open,
  title,
  showSkeletonTitle,
  onOpenChange,
  children,
  modalStack,
}: ProjectSettingsDesktopShellProps) => {
  return (
    <ProjectDialogWrapper
      open={open}
      onOpenChange={onOpenChange}
      className="md:w-[90%] md:min-w-[90%] lg:min-w-[1000px] max-h-[90vh] flex flex-col overflow-hidden"
    >
      {showSkeletonTitle ? <DialogTitle className="sr-only">{title}</DialogTitle> : null}
      {children}
      {modalStack}
    </ProjectDialogWrapper>
  );
};

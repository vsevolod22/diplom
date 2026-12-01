import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';

interface ProjectSettingsMobileShellProps {
  open: boolean;
  backLabel: string;
  onBack: () => void;
  children: ReactNode;
  modalStack: ReactNode;
}

/**
 * Полноэкранная мобильная оболочка настроек проекта.
 */
export const ProjectSettingsMobileShell = ({
  open,
  backLabel,
  onBack,
  children,
  modalStack,
}: ProjectSettingsMobileShellProps) => {
  if (!open) {
    return null;
  }

  return (
    <>
      <div className="flex min-h-screen w-full flex-col overflow-hidden bg-background">
        <button type="button" onClick={onBack} className="flex items-center gap-2 px-4 py-4 text-text-tertiary">
          <ArrowLeft className="h-4 w-4" />
          <span className="font-medium text-base">{backLabel}</span>
        </button>
        {children}
      </div>
      {modalStack}
    </>
  );
};

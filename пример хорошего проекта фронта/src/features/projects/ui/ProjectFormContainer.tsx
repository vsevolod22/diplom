import type { ReactNode } from 'react';

interface ProjectFormContainerProps {
  children: ReactNode;
  isDialog?: boolean;
  className?: string;
}

/**
 * Вариативный контейнер формы проекта
 * isDialog=false: десктопная карточка с фиксированными размерами
 * isDialog=true: мобильная версия без дополнительной обертки
 */
export const ProjectFormContainer = ({
  children,
  isDialog = false,
  className = '',
}: ProjectFormContainerProps) => {
  if (isDialog) {
    // Мобильная версия - без дополнительной обертки
    return <div className={`flex h-full w-full flex-col gap-6 justify-between ${className}`}>{children}</div>;
  }

  // Десктопная версия - карточка с фиксированными размерами
  return (
    <div className="relative h-[609px] w-[695px] overflow-hidden rounded-3xl bg-fill-primary outline outline-1 outline-fill-quaternary outline-offset-[-1px]">
      <div className="absolute top-8 left-8 inline-flex items-start justify-start gap-10">
        <div className={`inline-flex w-[631px] flex-col items-start justify-start gap-6 ${className}`}>
          {children}
        </div>
      </div>
    </div>
  );
};

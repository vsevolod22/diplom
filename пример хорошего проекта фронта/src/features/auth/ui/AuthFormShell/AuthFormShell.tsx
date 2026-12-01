import Logo from '@/shared/assets/icons/logo.svg?react';
import type { ReactNode } from 'react';

type AuthCardMaxWidth = 'sm' | 'md' | 'lg';
type AuthFormWrapperGap = 'sm' | 'md' | 'lg';

interface AuthFormShellProps {
  children: ReactNode;
  headerSlot?: ReactNode;
  maxWidth?: AuthCardMaxWidth;
  gap?: AuthFormWrapperGap;
}

const maxWidthClasses = {
  sm: 'sm:max-w-[540px]',
  md: 'sm:max-w-[640px]',
  lg: 'sm:max-w-135',
};

const gapClasses = {
  sm: 'gap-5',
  md: 'gap-6',
  lg: 'gap-7',
};

/**
 * Собирает общую оболочку auth-экрана: карточку, логотип и колонку содержимого.
 * @param children Основное содержимое экрана.
 * @param headerSlot Дополнительный блок над формой.
 * @param maxWidth Максимальная ширина карточки.
 * @param gap Вертикальный отступ между блоками внутри формы.
 * @returns Общую оболочку auth-экрана.
 */
export const AuthFormShell = ({
  children,
  headerSlot,
  maxWidth = 'sm',
  gap = 'lg',
}: AuthFormShellProps) => {
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background sm:p-4">
      <div
        className={`flex h-screen w-screen flex-col items-center justify-center gap-7 rounded-xl bg-background-secondary px-8 py-10 sm:h-auto ${maxWidthClasses[maxWidth]} md:px-16 md:py-14`}
      >
        <div className="flex items-center justify-center gap-1.5">
          <Logo className="relative h-8 w-9 overflow-hidden" />
          <div className="font-prosto text-4xl text-text-tertiary leading-10">AutoBrief</div>
        </div>
        <div className={`flex w-full flex-col ${gapClasses[gap]}`}>
          {headerSlot}
          {children}
        </div>
      </div>
    </div>
  );
};

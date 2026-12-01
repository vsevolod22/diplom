import type { ReactNode } from 'react';

import { cn } from '@/shared/utils';

interface DashboardPageLayoutProps {
  children: ReactNode;
  className?: string;
}

/**
 * Создает базовый контейнер страницы dashboard с общими отступами и шириной.
 * Принимает children и дополнительные классы, возвращает JSX layout-обертки.
 */
export const DashboardPageLayout = ({ children, className }: DashboardPageLayoutProps) => {
  return (
    <div
      className={cn(
        'mx-auto flex h-full w-full max-w-300 flex-col gap-7 px-5 py-6 lg:px-11 lg:py-10',
        className,
      )}
    >
      {children}
    </div>
  );
};

import type { ReactNode } from 'react';

import { DashboardPageHeader, DashboardPageLayout } from '@/shared/ui/DashboardShell';

interface MeetingFormPageProps {
  /** Заголовок страницы/экрана формы. */
  title: string;
  /** Возврат на предыдущий экран. */
  onBack: () => void;
  /** Кнопки справа от заголовка (например, «Прикрепить файл»). */
  headerActions?: ReactNode;
  /** Секции содержимого формы. */
  children: ReactNode;
}

/**
 * Каркас страницы формы встречи: шапка Dashboard и область контента.
 */
export const MeetingFormPage = ({
  title,
  onBack,
  headerActions,
  children,
}: MeetingFormPageProps) => {
  return (
    <DashboardPageLayout>
      <DashboardPageHeader title={title} onBack={onBack} actions={headerActions} />
      {children}
    </DashboardPageLayout>
  );
};

import { NotificationDialog } from '@/features/notifications';
import { Button, UserAvatar, useSidebar } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { Menu } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

interface HeaderProps {
  className?: string;
}

/**
 * Отрисовывает верхнюю панель layout с burger-кнопкой, уведомлениями и аватаром пользователя.
 * Принимает дополнительные классы контейнера и возвращает JSX заголовка.
 */
export const LayoutHeader = ({ className }: HeaderProps) => {
  const { t } = useTranslation('global');
  const { toggleSidebar } = useSidebar();

  return (
    <header
      className={cn(
        'h-11 w-full shrink-0 md:h-(--header-height)',
        'flex items-center justify-between',
        'px-5 py-3 md:py-2',
        'md:justify-end bg-background md:bg-background-secondary md:px-11',
        className,
      )}
    >
      {/* Burger Menu */}
      <Button
        variant="ghost"
        size="icon"
        onClick={toggleSidebar}
        className="h-8 w-8 p-0 hover:bg-transparent md:hidden"
        aria-label="Открыть меню"
      >
        <Menu className="h-5 w-5 text-text-secondary" strokeWidth={2} />
      </Button>
      <div className="flex gap-3">
        <NotificationDialog />
        <Link to="/settings" aria-label={t('navigation.profile')} className="flex items-center gap-2 lg:gap-4">
          <UserAvatar size="md" fallbackClassName="text-sm font-medium" />
        </Link>
      </div>
    </header>
  );
};

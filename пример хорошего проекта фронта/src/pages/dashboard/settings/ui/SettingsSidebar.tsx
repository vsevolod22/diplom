import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/utils';
import * as ScrollSpy from '@/shared/ui/ScrollSpy/ScrollSpy';
import { SETTINGS_SECTIONS } from '../model/constants/settings-sections';

interface SettingsSidebarProps {
  className?: string;
}

/**
 * Отрисовывает боковую навигацию по разделам страницы настроек.
 * Принимает опциональный класс контейнера и возвращает JSX списка ссылок на секции.
 */
export const SettingsSidebar = ({ className }: SettingsSidebarProps) => {
  const { t } = useTranslation('settings');

  return (
    <ScrollSpy.Nav className={cn('hidden w-52 flex-col gap-2 lg:flex', className)}>
      {SETTINGS_SECTIONS.map((item) => (
        <ScrollSpy.Link
          key={item.id}
          value={item.id}
          className={cn(
            'inline-flex h-auto w-full items-center justify-start rounded-lg px-4 py-2 text-text-secondary hover:bg-hover-primary',
            'data-[state=active]:bg-fill-secondary data-[state=active]:py-2.5 data-[state=active]:text-text-tertiary data-[state=active]:transition-none data-[state=active]:duration-0 data-[state=active]:animate-none data-[state=active]:[&_*]:transition-none data-[state=active]:[&_*]:duration-0 data-[state=active]:[&_*]:animate-none light:data-[state=active]:bg-[#ececec]',
          )}
        >
          {t(item.sidebarLabelKey)}
        </ScrollSpy.Link>
      ))}
    </ScrollSpy.Nav>
  );
};

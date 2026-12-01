import { SidebarMenuButton, SidebarMenuItem } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import {
  SIDEBAR_MENU_ICON_CLASS,
  SIDEBAR_MENU_LABEL_CLASS,
} from '../model/constants/sidebar-menu-classnames';
import { isSidebarItemActive } from '../model/utils/sidebar-link-state';
import type { SidebarLinkItem } from '../model/types/sidebar-types';

type SidebarLinkMenuItemsProps = {
  items: SidebarLinkItem[];
  pathname: string;
  buttonClassName: string;
};

/**
 * Отрисовывает навигационные пункты sidebar и подсвечивает активный маршрут.
 * Принимает список ссылок, текущий pathname и переводчик, возвращает набор элементов меню.
 */
export const SidebarLinkMenuItems = ({ items, pathname, buttonClassName }: SidebarLinkMenuItemsProps) => {
  const { t } = useTranslation('global');

  return items.map((item) => {
    const isActive = isSidebarItemActive(pathname, item.url);

    return (
      <SidebarMenuItem key={item.titleKey}>
        <SidebarMenuButton
          asChild
          tooltip={t(item.titleKey)}
          isActive={isActive}
          className={cn(
            buttonClassName,
            isActive &&
              'transition-none duration-0 animate-none [&_*]:transition-none [&_*]:duration-0 [&_*]:animate-none',
          )}
        >
          <Link to={item.url}>
            <item.icon className={SIDEBAR_MENU_ICON_CLASS} />
            <span className={SIDEBAR_MENU_LABEL_CLASS}>{t(item.titleKey)}</span>
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  });
};

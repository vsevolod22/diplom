import { SidebarMenuButton, SidebarMenuItem } from '@/shared/ui';
import { useTranslation } from 'react-i18next';

import {
  SIDEBAR_MENU_ICON_CLASS,
  SIDEBAR_MENU_LABEL_CLASS,
} from '../model/constants/sidebar-menu-classnames';
import type { SidebarFooterAction, SidebarFooterItem } from '../model/types/sidebar-types';

type SidebarFooterMenuItemsProps = {
  items: SidebarFooterItem[];
  buttonClassName: string;
  onAction: (action: SidebarFooterAction) => void;
};

/**
 * Отрисовывает элементы футера sidebar и делегирует обработку действий наружу.
 * Принимает список пунктов, переводчик и callback действия, возвращает набор `SidebarMenuItem`.
 */
export const SidebarFooterMenuItems = ({
  items,
  buttonClassName,
  onAction,
}: SidebarFooterMenuItemsProps) => {
  const { t } = useTranslation('global');

  return items.map((item) => (
    <SidebarMenuItem key={item.titleKey}>
      <SidebarMenuButton
        tooltip={t(item.titleKey)}
        className={buttonClassName}
        onClick={() => {
          onAction(item.action);
        }}
      >
        <item.icon className={SIDEBAR_MENU_ICON_CLASS} />
        <span className={SIDEBAR_MENU_LABEL_CLASS}>{t(item.titleKey)}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  ));
};

import {
  SIDEBAR_NAVIGATION_MENU_BUTTON_CLASS,
  SIDEBAR_SECONDARY_MENU_BUTTON_CLASS,
} from './sidebar-menu-classnames';
import {
  adminNavigationItems,
  adminSettingsItems,
  dashboardDesktopOnlyItems,
  dashboardNavigationItems,
  dashboardSettingsItems,
} from './sidebar-config';
import type { SidebarLinkSection } from '../types/sidebar-types';
import { isAdminRoutePath } from '@/app/providers/router/routes/route-paths';

const DASHBOARD_SIDEBAR_LINK_SECTIONS: SidebarLinkSection[] = [
  {
    key: 'navigation',
    items: dashboardNavigationItems,
    buttonClassName: SIDEBAR_NAVIGATION_MENU_BUTTON_CLASS,
  },
  {
    key: 'desktop-only',
    items: dashboardDesktopOnlyItems,
    buttonClassName: SIDEBAR_SECONDARY_MENU_BUTTON_CLASS,
  },
  {
    key: 'settings',
    items: dashboardSettingsItems,
    buttonClassName: SIDEBAR_SECONDARY_MENU_BUTTON_CLASS,
    withMobileSeparator: true,
  },
];

const ADMIN_SIDEBAR_LINK_SECTIONS: SidebarLinkSection[] = [
  {
    key: 'navigation',
    items: adminNavigationItems,
    buttonClassName: SIDEBAR_NAVIGATION_MENU_BUTTON_CLASS,
  },
  {
    key: 'settings',
    items: adminSettingsItems,
    buttonClassName: SIDEBAR_SECONDARY_MENU_BUTTON_CLASS,
    withMobileSeparator: true,
  },
];

export const getSidebarLinkSections = (pathname: string): SidebarLinkSection[] => {
  return isAdminRoutePath(pathname) ? ADMIN_SIDEBAR_LINK_SECTIONS : DASHBOARD_SIDEBAR_LINK_SECTIONS;
};

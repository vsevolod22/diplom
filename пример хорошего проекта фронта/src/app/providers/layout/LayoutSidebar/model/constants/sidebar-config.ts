import Company from '@/assets/icons/Company.svg?react';
import FAQ from '@/assets/icons/FAQ.svg?react';
import Folder from '@/assets/icons/Folder.svg?react';
import History from '@/assets/icons/History.svg?react';
import Home from '@/assets/icons/Home.svg?react';
import Logout from '@/assets/icons/Logout.svg?react';
import Settings from '@/assets/icons/Settings.svg?react';
import type { SidebarFooterItem, SidebarLinkItem } from '../types/sidebar-types';

// Навигационные элементы
export const dashboardNavigationItems: SidebarLinkItem[] = [
  { titleKey: 'navigation.main', url: '/', icon: Home },
  { titleKey: 'navigation.projects', url: '/projects', icon: Folder },
  { titleKey: 'navigation.meetings', url: '/meetings', icon: History },
];

export const dashboardDesktopOnlyItems: SidebarLinkItem[] = [
  { titleKey: 'navigation.company', url: '/company', icon: Company },
];

export const dashboardSettingsItems: SidebarLinkItem[] = [
  { titleKey: 'navigation.settings', url: '/settings', icon: Settings },
];

export const adminNavigationItems: SidebarLinkItem[] = [
  { titleKey: 'navigation.admin_overview', url: '/admin', icon: Home },
  { titleKey: 'navigation.admin_companies', url: '/admin/companies', icon: Company },
  { titleKey: 'navigation.admin_support', url: '/admin/support', icon: FAQ },
];

export const adminSettingsItems: SidebarLinkItem[] = [
  { titleKey: 'navigation.admin_about', url: '/admin/about', icon: Settings },
];

export const footerItems: SidebarFooterItem[] = [
  { titleKey: 'navigation.help_center', action: 'help', icon: FAQ },
  { titleKey: 'navigation.logout', action: 'logout', icon: Logout },
];

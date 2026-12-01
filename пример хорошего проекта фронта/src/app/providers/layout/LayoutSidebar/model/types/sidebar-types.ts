import type { ComponentType, SVGProps } from 'react';

export type SidebarIconComponent = ComponentType<SVGProps<SVGSVGElement>>;

export type SidebarLinkItem = {
  titleKey: string;
  url: string;
  icon: SidebarIconComponent;
};

export type SidebarLinkSection = {
  key: 'navigation' | 'desktop-only' | 'settings';
  items: SidebarLinkItem[];
  buttonClassName: string;
  withMobileSeparator?: boolean;
};

export type SidebarFooterAction = 'help' | 'logout';

export type SidebarFooterItem = {
  titleKey: string;
  action: SidebarFooterAction;
  icon: SidebarIconComponent;
};

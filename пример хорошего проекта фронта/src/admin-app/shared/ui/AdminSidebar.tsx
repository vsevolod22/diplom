import Company from '@/assets/icons/Company.svg?react';
import FAQ from '@/assets/icons/FAQ.svg?react';
import Home from '@/assets/icons/Home.svg?react';
import Logo from '@/assets/icons/logo.svg?react';
import Logout from '@/assets/icons/Logout.svg?react';
import Settings from '@/assets/icons/Settings.svg?react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  Separator,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/shared/ui';
import { cn } from '@/shared/utils';
import { ChevronLeft } from 'lucide-react';
import type { ComponentProps, ComponentType, SVGProps } from 'react';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { ADMIN_APP_ROUTE_PATHS } from '../config/route-paths';

interface AdminSidebarProps extends ComponentProps<typeof Sidebar> {
  onLogoutConfirm: () => Promise<void> | void;
}

type NavigationIcon = ComponentType<SVGProps<SVGSVGElement>>;

interface AdminSidebarLinkItem {
  icon: NavigationIcon;
  titleKey: string;
  url: string;
}

interface AdminSidebarLinkSection {
  buttonClassName: string;
  items: AdminSidebarLinkItem[];
  key: string;
  withMobileSeparator?: boolean;
}

const SIDEBAR_MENU_BUTTON_BASE_CLASS = [
  'flex items-center gap-2.5',
  'h-12 rounded-[0.625rem] p-3',
  'hover:bg-hover-primary hover:text-foreground data-[active=true]:bg-fill-secondary data-[active=true]:font-semibold data-[active=true]:text-foreground data-[active=true]:hover:bg-hover-secondary',
  'font-medium text-sm leading-tight lg:font-normal lg:text-base lg:leading-snug',
].join(' ');

const SIDEBAR_NAVIGATION_MENU_BUTTON_CLASS = [
  SIDEBAR_MENU_BUTTON_BASE_CLASS,
  'group-data-[collapsible=icon]:!p-0 group-data-[collapsible=icon]:!size-12',
].join(' ');

const SIDEBAR_SECONDARY_MENU_BUTTON_CLASS = [
  SIDEBAR_MENU_BUTTON_BASE_CLASS,
  'transition-all',
  'group-data-[collapsible=icon]:!size-12 group-data-[collapsible=icon]:!p-0',
].join(' ');

const SIDEBAR_FOOTER_MENU_BUTTON_CLASS = ['cursor-pointer', SIDEBAR_SECONDARY_MENU_BUTTON_CLASS].join(' ');

const SIDEBAR_MENU_ICON_CLASS = 'fill-foreground group-data-[collapsible=icon]:ml-4';

const SIDEBAR_MENU_LABEL_CLASS = 'text-nowrap leading-tight group-data-[collapsible=icon]:ml-4';

const ADMIN_SIDEBAR_LINK_SECTIONS: AdminSidebarLinkSection[] = [
  {
    key: 'navigation',
    items: [
      { titleKey: 'navigation.admin_overview', url: ADMIN_APP_ROUTE_PATHS.overview, icon: Home },
      { titleKey: 'navigation.admin_companies', url: ADMIN_APP_ROUTE_PATHS.companies, icon: Company },
      { titleKey: 'navigation.admin_support', url: ADMIN_APP_ROUTE_PATHS.support, icon: FAQ },
    ],
    buttonClassName: SIDEBAR_NAVIGATION_MENU_BUTTON_CLASS,
  },
  {
    key: 'settings',
    items: [{ titleKey: 'navigation.admin_about', url: ADMIN_APP_ROUTE_PATHS.about, icon: Settings }],
    buttonClassName: SIDEBAR_SECONDARY_MENU_BUTTON_CLASS,
    withMobileSeparator: true,
  },
];

const normalizePath = (path: string): string => {
  if (path === '/') {
    return '/';
  }

  const trimmed = path.replace(/^\/+|\/+$/g, '');
  return `/${trimmed}`;
};

const isAdminSidebarItemActive = (pathname: string, itemUrl: string): boolean => {
  const normalizedPathname = normalizePath(pathname);
  const normalizedItemUrl = normalizePath(itemUrl);

  if (normalizedItemUrl === ADMIN_APP_ROUTE_PATHS.overview) {
    return normalizedPathname === normalizedItemUrl;
  }

  return normalizedPathname === normalizedItemUrl || normalizedPathname.startsWith(`${normalizedItemUrl}/`);
};

export const AdminSidebar = ({ onLogoutConfirm, ...props }: AdminSidebarProps) => {
  const { t } = useTranslation('global');
  const { pathname } = useLocation();
  const { state, toggleSidebar } = useSidebar();
  const [isLogoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const isCollapsed = state === 'collapsed';

  return (
    <>
      <Sidebar collapsible="icon" className="border-none bg-background-secondary px-5 py-7.5" {...props}>
        <SidebarHeader className="mb-10">
          <Link to={ADMIN_APP_ROUTE_PATHS.overview}>
            <Logo className="h-7 w-7 fill-foreground" />
          </Link>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup className="p-0">
            <SidebarMenu className="gap-3">
              {ADMIN_SIDEBAR_LINK_SECTIONS.map((section) => (
                <Fragment key={section.key}>
                  {section.withMobileSeparator ? <Separator className="block lg:hidden" /> : null}
                  {section.items.map((item) => {
                    const isActive = isAdminSidebarItemActive(pathname, item.url);

                    return (
                      <SidebarMenuItem key={item.titleKey}>
                        <SidebarMenuButton
                          asChild
                          tooltip={t(item.titleKey)}
                          isActive={isActive}
                          className={cn(
                            section.buttonClassName,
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
                  })}
                </Fragment>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter>
          <SidebarGroup className="p-0">
            <SidebarMenu className="gap-3">
              <SidebarMenuItem>
                <SidebarMenuButton
                  tooltip={t('navigation.logout')}
                  className={SIDEBAR_FOOTER_MENU_BUTTON_CLASS}
                  onClick={() => setLogoutConfirmOpen(true)}
                >
                  <Logout className={SIDEBAR_MENU_ICON_CLASS} />
                  <span className={SIDEBAR_MENU_LABEL_CLASS}>{t('navigation.logout')}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        </SidebarFooter>

        <Button
          variant="ghost"
          size="icon"
          onClick={toggleSidebar}
          className="-right-3 absolute top-12 z-50 hidden h-6 w-6 rounded-full bg-fill-tertiary p-0 hover:bg-fill-quaternary md:flex"
          aria-label={isCollapsed ? t('common.expand') : t('common.collapse')}
        >
          <ChevronLeft className={cn('h-3.5 w-3.5 text-foreground', isCollapsed && 'rotate-180')} />
        </Button>
      </Sidebar>

      <Dialog open={isLogoutConfirmOpen} onOpenChange={setLogoutConfirmOpen}>
        <DialogContent
          showCloseButton={false}
          className="w-[420px] max-w-[90vw] gap-8 overflow-hidden rounded-[20px] bg-fill-primary p-8 outline outline-fill-tertiary -outline-offset-1"
        >
          <div className="flex flex-col items-center justify-start gap-6 self-stretch text-center">
            <DialogTitle className="self-stretch font-inter font-semibold text-xl text-text-quaternary leading-7">
              {t('navigation.logout_confirm_title')}
            </DialogTitle>
            <div className="inline-flex items-center justify-center gap-3">
              <Button
                onClick={() => {
                  setLogoutConfirmOpen(false);
                  void onLogoutConfirm();
                }}
                className="w-24 overflow-hidden rounded-lg bg-primary px-5 py-2.5"
              >
                <span className="font-inter text-md uppercase leading-6 text-on-primary">
                  {t('common.yes')}
                </span>
              </Button>
              <Button
                onClick={() => setLogoutConfirmOpen(false)}
                className="w-24 overflow-hidden rounded-lg bg-button-secondary px-5 py-2.5 hover:bg-button-secondary-hover"
              >
                <span className="font-inter text-md uppercase leading-6 text-text-tertiary">
                  {t('common.cancel')}
                </span>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

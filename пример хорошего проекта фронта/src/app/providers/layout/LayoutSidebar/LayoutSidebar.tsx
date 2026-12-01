import { appSessionManager } from '@/features/auth';
import Logo from '@/assets/icons/logo.svg?react';
import {
  Button,
  Separator,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  useSidebar,
} from '@/shared/ui';
import { cn } from '@/shared/utils';
import { ChevronLeft } from 'lucide-react';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ADMIN_ROUTE_PATHS,
  DASHBOARD_ROUTE_PATHS,
  isAdminRoutePath,
} from '@/app/providers/router/routes/route-paths';
import { footerItems } from './model/constants/sidebar-config';
import type { SidebarFooterAction } from './model/types/sidebar-types';
import { SIDEBAR_FOOTER_MENU_BUTTON_CLASS } from './model/constants/sidebar-menu-classnames';
import { getSidebarLinkSections } from './model/constants/sidebar-link-sections';
import { LogoutConfirmDialog } from './ui/LogoutConfirmDialog';
import { SidebarFooterMenuItems } from './ui/SidebarFooterMenuItems';
import { SidebarLinkMenuItems } from './ui/SidebarLinkMenuItems';

interface LayoutSidebarProps extends React.ComponentProps<typeof Sidebar> {
  onLogoutConfirm?: () => Promise<void> | void;
}

/**
 * Отрисовывает боковую навигацию dashboard со ссылками разделов и действиями в футере.
 * Принимает props базового `Sidebar` и возвращает JSX сайдбара с диалогом выхода.
 */
export function LayoutSidebar({ onLogoutConfirm, ...props }: LayoutSidebarProps) {
  const { t } = useTranslation('global');

  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isAdminPath = isAdminRoutePath(pathname);
  const sidebarSections = getSidebarLinkSections(pathname);
  const logoLink = isAdminPath ? ADMIN_ROUTE_PATHS.overview : DASHBOARD_ROUTE_PATHS.home;
  const sidebarFooterItems = isAdminPath ? footerItems.filter((item) => item.action !== 'help') : footerItems;

  const { state, toggleSidebar } = useSidebar();
  const [isLogoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const isCollapsed = state === 'collapsed';

  const handleFooterAction = (action: SidebarFooterAction): void => {
    switch (action) {
      case 'help':
        navigate(isAdminPath ? ADMIN_ROUTE_PATHS.support : DASHBOARD_ROUTE_PATHS.helpCenter);
        return;
      case 'logout':
        setLogoutConfirmOpen(true);
        return;
      default: {
        const exhaustiveCheck: never = action;
        return exhaustiveCheck;
      }
    }
  };

  return (
    <Sidebar collapsible="icon" className="border-none bg-background-secondary px-5 py-7.5" {...props}>
      <SidebarHeader className="mb-10">
        <Link to="/" aria-label={t('navigation.main')}>
          <Logo className="h-7 w-7 fill-foreground" />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup className="p-0">
          <SidebarMenu className="gap-3">
            {sidebarSections.map((section) => (
              <Fragment key={section.key}>
                {section.withMobileSeparator ? <Separator className="block lg:hidden" /> : null}
                <SidebarLinkMenuItems
                  items={section.items}
                  pathname={pathname}
                  buttonClassName={section.buttonClassName}
                />
              </Fragment>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarGroup className="p-0">
          <SidebarMenu className="gap-3">
            <SidebarFooterMenuItems
              items={sidebarFooterItems}
              buttonClassName={SIDEBAR_FOOTER_MENU_BUTTON_CLASS}
              onAction={handleFooterAction}
            />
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
      <LogoutConfirmDialog
        open={isLogoutConfirmOpen}
        onOpenChange={setLogoutConfirmOpen}
        onConfirm={() => {
          if (onLogoutConfirm) {
            void onLogoutConfirm();
            return;
          }
          void appSessionManager.logout();
        }}
      />
    </Sidebar>
  );
}

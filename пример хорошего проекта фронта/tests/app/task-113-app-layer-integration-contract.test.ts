import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-113 app layer integration contracts', () => {
  it('keeps router guard/layout chain and key page routes stable', () => {
    const routerProvider = readSource('src/app/providers/Router/RouterProvider.tsx');
    const dashboardRoutes = readSource('src/app/providers/Router/routes/routes.tsx');

    expect(routerProvider.source).toContain("import { useAuthInitialization } from './AuthInitializer';");
    expect(routerProvider.source).toContain('const isAuthInitialized = useAuthInitialization();');
    expect(routerProvider.source).toContain('return <InitializedRouterProvider />;');
    expect(routerProvider.source).toContain('path: \'auth\'');
    expect(routerProvider.source).toContain('element: <AuthRoute />');
    expect(routerProvider.source).toContain('element: <ProtectedRoute />');
    expect(routerProvider.source).toContain('element: <CompanyGuard />');
    expect(routerProvider.source).toContain("id: 'dashboard-layout'");
    expect(routerProvider.source).toContain('element: <HomeLayout />');
    expect(routerProvider.source).toContain('loader: userLoader');
    expect(routerProvider.source).toContain('children: Object.values(DASHBOARD_ROUTES');

    expect(dashboardRoutes.source).toContain("path: '/settings'");
    expect(dashboardRoutes.source).toContain("path: '/meetings'");
    expect(dashboardRoutes.source).toContain("path: '/projects'");
    expect(dashboardRoutes.source).toContain("path: '/company'");
    expect(dashboardRoutes.source).toContain("path: '/help-center'");
  });

  it('keeps startup/loader/guard auth errors on centralized session invalidation flow', () => {
    const authInitializer = readSource('src/app/providers/Router/AuthInitializer.tsx');
    const userLoader = readSource('src/app/providers/Router/loader/userLoader.tsx');
    const companyGuard = readSource('src/app/providers/Router/CompanyGuard.tsx');
    const authSessionContract = readSource('src/app/providers/Router/auth-session-contract.ts');

    expect(authInitializer.source).toContain('createAuthSessionInvalidationInput');
    expect(authInitializer.source).toContain('appSessionManager.invalidateSession(createAuthSessionInvalidationInput());');
    expect(authInitializer.source).not.toContain("redirect('/auth/login')");
    expect(authInitializer.source).not.toContain('window.location');

    expect(userLoader.source).toContain("appSessionManager.invalidateSession({ reason: 'api_401' });");
    expect(userLoader.source).not.toContain("redirect('/auth/login')");

    expect(companyGuard.source).toContain('shouldInvalidateSessionOnCurrentUserError(error)');
    expect(companyGuard.source).toContain('appSessionManager.invalidateSession(createAuthSessionInvalidationInput());');
    expect(companyGuard.source).not.toContain('<Navigate');

    expect(authSessionContract.source).toContain(
      "export const AUTH_SESSION_INVALIDATION_REASON: SessionInvalidationReason = 'api_401';",
    );
  });

  it('preserves session-manager cleanup order and login navigation callback contract', () => {
    const routerProvider = readSource('src/app/providers/Router/RouterProvider.tsx');
    const appSessionManager = readSource('src/app/session/app-session-manager.ts');
    const sessionManager = readSource('src/app/session/session-manager.ts');

    expect(routerProvider.source).toContain('appSessionManager.setNavigateToLogin(() => {');
    expect(routerProvider.source).toContain("void appRouter.navigate('/auth/login', { replace: true });");

    expect(appSessionManager.source).toContain('clearAccessToken: () => useAuthStore.getState().clearAccessToken(),');
    expect(appSessionManager.source).toContain('clearQueryCache: () => queryClient.clear(),');

    expect(sessionManager.source).toContain('dependencies.clearAccessToken();');
    expect(sessionManager.source).toContain('dependencies.clearQueryCache();');
    expect(sessionManager.source).toContain('navigateToLogin();');
    expect(sessionManager.source).toContain("invalidateSession({ reason: 'manual_logout' });");
  });

  it('keeps direct public-api auth wiring and post-S2 layout sidebar composition in use', () => {
    const authInitializer = readSource('src/app/providers/Router/AuthInitializer.tsx');
    const authRoute = readSource('src/app/providers/Router/AuthRoute.tsx');
    const protectedRoute = readSource('src/app/providers/Router/ProtectedRoute.tsx');
    const userLoader = readSource('src/app/providers/Router/loader/userLoader.tsx');
    const authInitializerRefresh = readSource('src/app/providers/Router/auth-initializer-refresh.ts');
    const homeLayout = readSource('src/app/providers/layout/Layout.tsx');
    const layoutHeader = readSource('src/app/providers/layout/LayoutHeader/LayoutHeader.tsx');
    const layoutSidebar = readSource('src/app/providers/layout/LayoutSidebar/LayoutSidebar.tsx');
    const sidebarFooterActionHandler = readSource(
      'src/app/providers/layout/LayoutSidebar/model/modules/sidebar-footer-action-handler.ts',
    );
    const sidebarFooterActions = readSource('src/app/providers/layout/LayoutSidebar/model/modules/sidebar-footer-actions.ts');

    expect(authInitializer.source).toContain("from '@/features/auth';");
    expect(authInitializer.source).toContain("from '@/app/session';");
    expect(authRoute.source).toContain("from '@/features/auth';");
    expect(protectedRoute.source).toContain("from '@/features/auth';");
    expect(userLoader.source).toContain("from '@/features/auth';");
    expect(userLoader.source).toContain("from '@/app/session';");
    expect(authInitializerRefresh.source).toContain("from '@/features/auth';");

    expect(authInitializer.source).not.toContain("from '@/features/auth/model/store';");
    expect(userLoader.source).not.toContain("from '@/features/auth/model/api/users/current-user-query-options';");
    expect(authInitializer.source).not.toContain('/model/adapters/');
    expect(userLoader.source).not.toContain('/model/adapters/');
    expect(authInitializerRefresh.source).not.toContain('/model/adapters/');

    expect(homeLayout.source).toContain('<SidebarProvider defaultOpen={true}>');
    expect(homeLayout.source).toContain('<LayoutSidebar />');
    expect(homeLayout.source).toContain('<LayoutHeader className="sticky top-0 z-40" />');
    expect(homeLayout.source).toContain('<Outlet />');

    expect(layoutHeader.source).toContain("from '../model/layout-navigation-boundary';");
    expect(layoutHeader.source).toContain('<LayoutNotificationsDialog />');
    expect(layoutHeader.source).toContain('<Link to="/settings"');

    expect(layoutSidebar.source).toContain('<SidebarLinkMenuItems');
    expect(layoutSidebar.source).toContain('<SidebarFooterMenuItems');
    expect(layoutSidebar.source).toContain('createSidebarFooterActionHandler({');
    expect(layoutSidebar.source).toContain('SIDEBAR_LINK_SECTIONS.map((section) => (');
    expect(layoutSidebar.source).toContain("navigate('/help-center');");
    expect(layoutSidebar.source).toContain("from '../model/layout-navigation-boundary';");
    expect(layoutSidebar.source).toContain('layoutSessionManager.logout();');
    expect(layoutSidebar.source).not.toContain('navigationItems.map(');
    expect(layoutSidebar.source).not.toContain('footerItems.map(');

    expect(sidebarFooterActionHandler.source).toContain('runSidebarFooterAction(action, {');
    expect(sidebarFooterActionHandler.source).toContain('onHelp: deps.openHelpCenter');
    expect(sidebarFooterActionHandler.source).toContain('onLogout: deps.openLogoutConfirm');
    expect(sidebarFooterActions.source).toContain("if (action === 'logout')");
    expect(sidebarFooterActions.source).toContain('handlers.onHelp();');
  });
});

import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../../');
const providersRoot = path.resolve(repoRoot, 'src/app/providers');
const routerRoot = path.resolve(providersRoot, 'Router');
const themeRoot = path.resolve(providersRoot, 'Theme');
const layoutRoot = path.resolve(providersRoot, 'layout');
const routerAdaptersDir = path.resolve(routerRoot, 'model/adapters');
const themeAdaptersDir = path.resolve(themeRoot, 'model/adapters');
const layoutAdaptersDir = path.resolve(layoutRoot, 'model/adapters');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

const collectSourceFiles = (dirPath: string): string[] => {
  if (!fs.existsSync(dirPath)) {
    return [];
  }

  return fs.readdirSync(dirPath, { withFileTypes: true }).flatMap((entry) => {
    const targetPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      return collectSourceFiles(targetPath);
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    return entry.isFile() && isSourceFile ? [targetPath] : [];
  });
};

describe('TASK-182 app/layout stack integration contracts', () => {
  test('keeps provider composition, route guard chain, and key route coverage stable', () => {
    const mainEntry = readSource('src/main.tsx');
    const providersIndex = readSource('src/app/providers/index.ts');
    const routerProvider = readSource('src/app/providers/Router/RouterProvider.tsx');
    const dashboardRoutes = readSource('src/app/providers/Router/routes/routes.tsx');

    expect(mainEntry.source).toContain("import './app/styles/index.css';");
    expect(mainEntry.source).toContain('<ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme">');
    expect(mainEntry.source).toContain('<RouterProvider />');

    expect(providersIndex.source).toContain("export { RouterProvider } from './Router/RouterProvider';");
    expect(providersIndex.source).toContain("export { ThemeProvider } from './Theme/ThemeProvider';");

    expect(routerProvider.source).toContain("import { useAuthInitialization } from './AuthInitializer';");
    expect(routerProvider.source).toContain('const isAuthInitialized = useAuthInitialization();');
    expect(routerProvider.source).toContain("if (!isAuthInitialized) {\n    return <Loader type=\"page\" />;\n  }");
    expect(routerProvider.source).toContain("path: 'auth'");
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

  test('keeps auth failure handling on centralized session invalidation pipeline', () => {
    const authInitializer = readSource('src/app/providers/Router/AuthInitializer.tsx');
    const userLoader = readSource('src/app/providers/Router/loader/userLoader.tsx');
    const companyGuard = readSource('src/app/providers/Router/CompanyGuard.tsx');
    const authSessionContract = readSource('src/app/providers/Router/auth-session-contract.ts');
    const routerProvider = readSource('src/app/providers/Router/RouterProvider.tsx');

    expect(authInitializer.source).toContain("from '@/features/auth';");
    expect(authInitializer.source).toContain("from '@/app/session';");
    expect(authInitializer.source).toContain('createAuthSessionInvalidationInput');
    expect(authInitializer.source).toContain('appSessionManager.invalidateSession(createAuthSessionInvalidationInput());');
    expect(authInitializer.source).not.toContain('window.location');
    expect(authInitializer.source).not.toContain("redirect('/auth/login')");

    expect(userLoader.source).toContain("from '@/features/auth';");
    expect(userLoader.source).toContain("from '@/app/session';");
    expect(userLoader.source).toContain("appSessionManager.invalidateSession({ reason: 'api_401' });");
    expect(userLoader.source).not.toContain("redirect('/auth/login')");

    expect(companyGuard.source).toContain('shouldInvalidateSessionOnCurrentUserError(error)');
    expect(companyGuard.source).toContain('appSessionManager.invalidateSession(createAuthSessionInvalidationInput());');
    expect(companyGuard.source).not.toContain('<Navigate');

    expect(authSessionContract.source).toContain(
      "export const AUTH_SESSION_INVALIDATION_REASON: SessionInvalidationReason = 'api_401';",
    );

    expect(routerProvider.source).toContain('appSessionManager.setNavigateToLogin(() => {');
    expect(routerProvider.source).toContain("void appRouter.navigate('/auth/login', { replace: true });");
  });

  test('keeps theme/storage/dom modules integrated with shell layout and app styles', () => {
    const themeProvider = readSource('src/app/providers/Theme/ThemeProvider.tsx');
    const themeStorage = readSource('src/app/providers/Theme/model/modules/theme-storage.ts');
    const themeDom = readSource('src/app/providers/Theme/model/modules/theme-dom.ts');
    const themeBoundary = readSource('src/app/providers/Theme/model/theme-provider-boundary.ts');
    const homeLayout = readSource('src/app/providers/layout/Layout.tsx');
    const appStyles = readSource('src/app/styles/index.css');
    const globalStyles = readSource('src/app/styles/globals.css');

    expect(themeProvider.source).toContain("from './model/theme-provider-boundary';");
    expect(themeProvider.source).toContain("from './model/modules/theme-storage';");
    expect(themeProvider.source).toContain("from './model/modules/theme-dom';");
    expect(themeProvider.source).toContain('resolveInitialTheme({');
    expect(themeProvider.source).toContain('persistTheme({');
    expect(themeProvider.source).toContain('syncThemeWithDom({');

    expect(themeStorage.source).toContain('export const resolveInitialTheme');
    expect(themeStorage.source).toContain('export const persistTheme');
    expect(themeDom.source).toContain('export const syncThemeWithDom');
    expect(themeDom.source).toContain("root.classList.toggle('dark', isDark);");

    expect(themeBoundary.source).toContain("from '@/shared/hooks/useTheme/theme-provider-context';");

    expect(homeLayout.source).toContain('<SidebarProvider defaultOpen={true}>');
    expect(homeLayout.source).toContain('<LayoutSidebar />');
    expect(homeLayout.source).toContain('<LayoutHeader className="sticky top-0 z-40" />');
    expect(homeLayout.source).toContain('<Outlet />');

    expect(appStyles.source).toContain("@import './globals.css';");
    expect(appStyles.source).toContain('@custom-variant dark (&:where(.dark, .dark *));');

    expect(globalStyles.source).toContain(':root {');
    expect(globalStyles.source).toContain('.dark {');
    expect(globalStyles.source).toContain('@apply min-h-screen bg-background text-foreground font-inter;');
  });

  test('keeps app/providers cross-domain imports isolated to boundary and owner files', () => {
    const allowedImportFiles = new Set([
      path.resolve(routerRoot, 'model/router-boundary.ts'),
      path.resolve(routerRoot, 'AuthInitializer.tsx'),
      path.resolve(routerRoot, 'AuthRoute.tsx'),
      path.resolve(routerRoot, 'ProtectedRoute.tsx'),
      path.resolve(routerRoot, 'loader/userLoader.tsx'),
      path.resolve(routerRoot, 'auth-session-contract.ts'),
      path.resolve(themeRoot, 'model/theme-provider-boundary.ts'),
      path.resolve(layoutRoot, 'model/layout-navigation-boundary.ts'),
    ]);
    const forbiddenLineMatchers = [
      "from '@/pages/utils';",
      'from "@/pages/utils";',
      "from '@/pages/dashboard';",
      'from "@/pages/dashboard";',
      "from '@/features/auth';",
      'from "@/features/auth";',
      "from '@/app/session';",
      'from "@/app/session";',
      "from '@/shared/hooks/useTheme/theme-provider-context';",
      'from "@/shared/hooks/useTheme/theme-provider-context";',
      "from '@/features/notifications';",
      'from "@/features/notifications";',
    ];

    const violations = collectSourceFiles(providersRoot)
      .filter((filePath) => !allowedImportFiles.has(filePath))
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenLineMatchers.some((pattern) => line.trim().includes(pattern)))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
    expect(collectSourceFiles(routerAdaptersDir)).toEqual([]);
    expect(collectSourceFiles(themeAdaptersDir)).toEqual([]);
    expect(collectSourceFiles(layoutAdaptersDir)).toEqual([]);
  });
});

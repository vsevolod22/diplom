import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const providersRoot = path.resolve(repoRoot, 'src/app/providers');
const routerRoot = path.resolve(providersRoot, 'Router');
const themeRoot = path.resolve(providersRoot, 'Theme');
const layoutRoot = path.resolve(providersRoot, 'layout');
const routerAdaptersDir = path.resolve(routerRoot, 'model/adapters');
const themeAdaptersDir = path.resolve(themeRoot, 'model/adapters');
const layoutAdaptersDir = path.resolve(layoutRoot, 'model/adapters');

const routerProviderPath = path.resolve(routerRoot, 'RouterProvider.tsx');
const routerRoutesPath = path.resolve(routerRoot, 'routes/routes.tsx');
const companyGuardPath = path.resolve(routerRoot, 'CompanyGuard.tsx');
const authInitializerPath = path.resolve(routerRoot, 'AuthInitializer.tsx');
const authRoutePath = path.resolve(routerRoot, 'AuthRoute.tsx');
const protectedRoutePath = path.resolve(routerRoot, 'ProtectedRoute.tsx');
const userLoaderPath = path.resolve(routerRoot, 'loader/userLoader.tsx');
const authSessionContractPath = path.resolve(routerRoot, 'auth-session-contract.ts');
const routerBoundaryPath = path.resolve(routerRoot, 'model/router-boundary.ts');

const themeProviderPath = path.resolve(themeRoot, 'ThemeProvider.tsx');
const themeBoundaryPath = path.resolve(themeRoot, 'model/theme-provider-boundary.ts');
const providersIndexPath = path.resolve(providersRoot, 'index.ts');

const layoutBoundaryPath = path.resolve(layoutRoot, 'model/layout-navigation-boundary.ts');
const homeLayoutPath = path.resolve(layoutRoot, 'Layout.tsx');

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

describe('TASK-180 app/layout stack boundary contracts', () => {
  test('keeps cross-domain imports in app/providers limited to explicit boundary and owner files', () => {
    const allowedImportFiles = new Set([
      routerBoundaryPath,
      authInitializerPath,
      authRoutePath,
      protectedRoutePath,
      userLoaderPath,
      authSessionContractPath,
      themeBoundaryPath,
      layoutBoundaryPath,
    ]);
    const files = collectSourceFiles(providersRoot).filter((filePath) => !allowedImportFiles.has(filePath));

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

    const violations = files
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
    expect(files).toContain(routerProviderPath);
    expect(files).toContain(themeProviderPath);
  });

  test('wires router providers through local router boundary and direct public APIs', () => {
    const routerProviderSource = fs.readFileSync(routerProviderPath, 'utf8');
    const routesSource = fs.readFileSync(routerRoutesPath, 'utf8');
    const companyGuardSource = fs.readFileSync(companyGuardPath, 'utf8');
    const authInitializerSource = fs.readFileSync(authInitializerPath, 'utf8');
    const authRouteSource = fs.readFileSync(authRoutePath, 'utf8');
    const protectedRouteSource = fs.readFileSync(protectedRoutePath, 'utf8');
    const userLoaderSource = fs.readFileSync(userLoaderPath, 'utf8');
    const authSessionContractSource = fs.readFileSync(authSessionContractPath, 'utf8');
    const routerBoundarySource = fs.readFileSync(routerBoundaryPath, 'utf8');

    expect(routerProviderSource).toContain("from './model/router-boundary';");
    expect(routesSource).toContain("from '../model/router-boundary';");
    expect(companyGuardSource).toContain("from './model/router-boundary';");

    expect(authInitializerSource).toContain("from '@/features/auth';");
    expect(authInitializerSource).toContain("from '@/app/session';");
    expect(authRouteSource).toContain("from '@/features/auth';");
    expect(protectedRouteSource).toContain("from '@/features/auth';");
    expect(userLoaderSource).toContain("from '@/features/auth';");
    expect(userLoaderSource).toContain("from '@/app/session';");
    expect(authSessionContractSource).toContain("from '@/app/session';");

    expect(routerBoundarySource).toContain("from '@/pages/utils';");
    expect(routerBoundarySource).toContain("from '@/pages/dashboard';");
    expect(routerBoundarySource).toContain("from '@/features/auth';");
    expect(routerBoundarySource).toContain("from '@/app/session';");

    expect(collectSourceFiles(routerAdaptersDir)).toEqual([]);
  });

  test('keeps theme provider and shell layout contracts stable through local boundaries', () => {
    const themeProviderSource = fs.readFileSync(themeProviderPath, 'utf8');
    const themeBoundarySource = fs.readFileSync(themeBoundaryPath, 'utf8');
    const providersIndexSource = fs.readFileSync(providersIndexPath, 'utf8');
    const homeLayoutSource = fs.readFileSync(homeLayoutPath, 'utf8');

    expect(themeProviderSource).toContain("from './model/theme-provider-boundary';");
    expect(themeBoundarySource).toContain("from '@/shared/hooks/useTheme/theme-provider-context';");
    expect(providersIndexSource).toContain("from './Theme/model/theme-provider-boundary';");

    expect(homeLayoutSource).toContain('<SidebarProvider defaultOpen={true}>');
    expect(homeLayoutSource).toContain('<LayoutSidebar />');
    expect(homeLayoutSource).toContain('<LayoutHeader className="sticky top-0 z-40" />');
    expect(homeLayoutSource).toContain('<Outlet />');

    expect(collectSourceFiles(themeAdaptersDir)).toEqual([]);
    expect(collectSourceFiles(layoutAdaptersDir)).toEqual([]);
  });
});

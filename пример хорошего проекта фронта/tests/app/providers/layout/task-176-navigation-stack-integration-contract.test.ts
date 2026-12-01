import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../../../');
const layoutRoot = path.resolve(repoRoot, 'src/app/providers/layout');
const layoutBoundaryPath = path.resolve(layoutRoot, 'model/layout-navigation-boundary.ts');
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

describe('TASK-176 navigation stack integration contracts', () => {
  it('keeps protected dashboard shell wiring stable through HomeLayout', () => {
    const homeLayout = readSource('src/app/providers/layout/Layout.tsx');

    expect(homeLayout.source).toContain('<Suspense fallback={<Loader type="page" />}>');
    expect(homeLayout.source).toContain('<SidebarProvider defaultOpen={true}>');
    expect(homeLayout.source).toContain('<LayoutSidebar />');
    expect(homeLayout.source).toContain('<LayoutHeader className="sticky top-0 z-40" />');
    expect(homeLayout.source).toContain('<Outlet />');
  });

  it('keeps header and sidebar route-level entrypoints stable for key navigation pages', () => {
    const layoutHeader = readSource('src/app/providers/layout/LayoutHeader/LayoutHeader.tsx');
    const sidebarConfig = readSource('src/app/providers/layout/LayoutSidebar/sidebarConfig.ts');

    expect(layoutHeader.source).toContain("from '../model/layout-navigation-boundary';");
    expect(layoutHeader.source).toContain('<LayoutNotificationsDialog />');
    expect(layoutHeader.source).toContain('<Link to="/settings"');

    expect(sidebarConfig.source).toContain("url: '/'");
    expect(sidebarConfig.source).toContain("url: '/projects'");
    expect(sidebarConfig.source).toContain("url: '/meetings'");
    expect(sidebarConfig.source).toContain("url: '/company'");
    expect(sidebarConfig.source).toContain("url: '/settings'");
    expect(sidebarConfig.source).toContain("action: 'help'");
    expect(sidebarConfig.source).toContain("action: 'logout'");
  });

  it('keeps sidebar integration flow wired through S2 modules and action pipeline', () => {
    const layoutSidebar = readSource('src/app/providers/layout/LayoutSidebar/LayoutSidebar.tsx');
    const linkSections = readSource(
      'src/app/providers/layout/LayoutSidebar/model/modules/sidebar-link-sections.ts',
    );
    const footerActionHandler = readSource(
      'src/app/providers/layout/LayoutSidebar/model/modules/sidebar-footer-action-handler.ts',
    );
    const footerActions = readSource(
      'src/app/providers/layout/LayoutSidebar/model/modules/sidebar-footer-actions.ts',
    );
    const linkMenuItems = readSource(
      'src/app/providers/layout/LayoutSidebar/ui/SidebarLinkMenuItems.tsx',
    );
    const footerMenuItems = readSource(
      'src/app/providers/layout/LayoutSidebar/ui/SidebarFooterMenuItems.tsx',
    );

    expect(layoutSidebar.source).toContain("from './model/modules/sidebar-link-sections';");
    expect(layoutSidebar.source).toContain("from './model/modules/sidebar-footer-action-handler';");
    expect(layoutSidebar.source).toContain('SIDEBAR_LINK_SECTIONS.map((section) => (');
    expect(layoutSidebar.source).toContain('<SidebarLinkMenuItems');
    expect(layoutSidebar.source).toContain('<SidebarFooterMenuItems');
    expect(layoutSidebar.source).toContain('onAction={handleFooterAction}');
    expect(layoutSidebar.source).toContain('createSidebarFooterActionHandler({');
    expect(layoutSidebar.source).toContain("navigate('/help-center');");
    expect(layoutSidebar.source).toContain('layoutSessionManager.logout();');
    expect(layoutSidebar.source).toContain('<LogoutConfirmDialog');

    expect(linkSections.source).toContain("key: 'navigation'");
    expect(linkSections.source).toContain("key: 'desktop-only'");
    expect(linkSections.source).toContain("key: 'settings'");
    expect(linkSections.source).toContain('withMobileSeparator: true');

    expect(footerActionHandler.source).toContain('runSidebarFooterAction(action, {');
    expect(footerActionHandler.source).toContain('onHelp: deps.openHelpCenter');
    expect(footerActionHandler.source).toContain('onLogout: deps.openLogoutConfirm');

    expect(footerActions.source).toContain("if (action === 'logout')");
    expect(footerActions.source).toContain('handlers.onHelp();');

    expect(linkMenuItems.source).toContain('isSidebarItemActive(pathname, item.url)');
    expect(footerMenuItems.source).toContain('onAction(item.action);');
  });

  it('keeps cross-domain imports isolated to local layout boundary', () => {
    const forbiddenLineMatchers = [
      "from '@/features/notifications';",
      'from "@/features/notifications";',
      "from '@/app/session';",
      'from "@/app/session";',
    ];

    const violations = collectSourceFiles(layoutRoot)
      .filter((filePath) => filePath !== layoutBoundaryPath)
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

    const layoutBoundary = readSource('src/app/providers/layout/model/layout-navigation-boundary.ts');

    expect(violations).toEqual([]);
    expect(layoutBoundary.source).toContain("from '@/features/notifications';");
    expect(layoutBoundary.source).toContain("from '@/app/session';");
    expect(layoutBoundary.source).toContain('export const LayoutNotificationsDialog = NotificationDialog;');
    expect(layoutBoundary.source).toContain('export const layoutSessionManager = appSessionManager;');
    expect(collectSourceFiles(layoutAdaptersDir)).toEqual([]);
  });
});

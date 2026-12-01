import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../');

const readSource = (relativePath: string): string =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

describe('TASK-112 app layer internal decomposition contracts', () => {
  it('LayoutSidebar composes menu rendering via dedicated ui/model modules', () => {
    const layoutSidebarSource = readSource('src/app/providers/layout/LayoutSidebar/LayoutSidebar.tsx');

    expect(layoutSidebarSource).toContain(
      "from './model/modules/sidebar-footer-action-handler';",
    );
    expect(layoutSidebarSource).toContain(
      "from './model/modules/sidebar-link-sections';",
    );
    expect(layoutSidebarSource).toContain(
      "from './model/modules/sidebar-menu-classnames';",
    );
    expect(layoutSidebarSource).toContain(
      "from './ui/SidebarLinkMenuItems';",
    );
    expect(layoutSidebarSource).toContain(
      "from './ui/SidebarFooterMenuItems';",
    );

    expect(layoutSidebarSource).toContain('<SidebarLinkMenuItems');
    expect(layoutSidebarSource).toContain('<SidebarFooterMenuItems');
    expect(layoutSidebarSource).toContain('SIDEBAR_LINK_SECTIONS.map((section) => (');
    expect(layoutSidebarSource).toContain('createSidebarFooterActionHandler({');

    expect(layoutSidebarSource).not.toContain('navigationItems.map(');
    expect(layoutSidebarSource).not.toContain('desktopOnly.map(');
    expect(layoutSidebarSource).not.toContain('settingsItem.map(');
    expect(layoutSidebarSource).not.toContain('footerItems.map(');
  });

  it('shared sidebar menu classnames and active-state logic are centralized in model modules', () => {
    const classnamesSource = readSource(
      'src/app/providers/layout/LayoutSidebar/model/modules/sidebar-menu-classnames.ts',
    );
    const linkStateSource = readSource(
      'src/app/providers/layout/LayoutSidebar/model/modules/sidebar-link-state.ts',
    );
    const linkItemsSource = readSource(
      'src/app/providers/layout/LayoutSidebar/ui/SidebarLinkMenuItems.tsx',
    );
    const footerItemsSource = readSource(
      'src/app/providers/layout/LayoutSidebar/ui/SidebarFooterMenuItems.tsx',
    );

    expect(classnamesSource).toContain('SIDEBAR_NAVIGATION_MENU_BUTTON_CLASS');
    expect(classnamesSource).toContain('SIDEBAR_SECONDARY_MENU_BUTTON_CLASS');
    expect(classnamesSource).toContain('SIDEBAR_FOOTER_MENU_BUTTON_CLASS');
    expect(linkStateSource).toContain('export const isSidebarItemActive');

    expect(linkItemsSource).toContain("from '../model/modules/sidebar-link-state';");
    expect(linkItemsSource).toContain("from '../model/modules/sidebar-menu-classnames';");
    expect(linkItemsSource).toContain('isSidebarItemActive(pathname, item.url)');

    expect(footerItemsSource).toContain("from '../model/modules/sidebar-menu-classnames';");
    expect(footerItemsSource).toContain('onAction(item.action);');
  });
});

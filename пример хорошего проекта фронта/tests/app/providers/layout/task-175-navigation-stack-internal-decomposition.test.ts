import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../../');
const layoutSidebarPath = path.resolve(
  repoRoot,
  'src/app/providers/layout/LayoutSidebar/LayoutSidebar.tsx',
);
const sectionsPath = path.resolve(
  repoRoot,
  'src/app/providers/layout/LayoutSidebar/model/modules/sidebar-link-sections.ts',
);
const actionHandlerPath = path.resolve(
  repoRoot,
  'src/app/providers/layout/LayoutSidebar/model/modules/sidebar-footer-action-handler.ts',
);

describe('TASK-175 navigation stack internal decomposition', () => {
  test('moves sidebar section structure to model/modules and renders it as a single mapped flow', () => {
    const layoutSidebarSource = fs.readFileSync(layoutSidebarPath, 'utf8');
    const sectionsSource = fs.readFileSync(sectionsPath, 'utf8');

    expect(layoutSidebarSource).toContain(
      "from './model/modules/sidebar-link-sections';",
    );
    expect(layoutSidebarSource).toContain('SIDEBAR_LINK_SECTIONS.map((section) => (');
    expect(layoutSidebarSource).not.toContain('items={navigationItems}');
    expect(layoutSidebarSource).not.toContain('items={desktopOnly}');
    expect(layoutSidebarSource).not.toContain('items={settingsItem}');

    expect(sectionsSource).toContain('export const SIDEBAR_LINK_SECTIONS');
    expect(sectionsSource).toContain("key: 'navigation'");
    expect(sectionsSource).toContain("key: 'desktop-only'");
    expect(sectionsSource).toContain("key: 'settings'");
  });

  test('delegates footer action branching to a dedicated model module', () => {
    const layoutSidebarSource = fs.readFileSync(layoutSidebarPath, 'utf8');
    const actionHandlerSource = fs.readFileSync(actionHandlerPath, 'utf8');

    expect(layoutSidebarSource).toContain(
      "from './model/modules/sidebar-footer-action-handler';",
    );
    expect(layoutSidebarSource).toContain('createSidebarFooterActionHandler({');
    expect(layoutSidebarSource).not.toContain("if (item.action === 'help')");

    expect(actionHandlerSource).toContain('runSidebarFooterAction(action, {');
    expect(actionHandlerSource).toContain('onHelp: deps.openHelpCenter');
    expect(actionHandlerSource).toContain('onLogout: deps.openLogoutConfirm');
  });
});

import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../../../../../');
const sectionsPath = path.resolve(
  repoRoot,
  'src/app/providers/layout/LayoutSidebar/model/modules/sidebar-link-sections.ts',
);

describe('sidebar-link-sections', () => {
  it('keeps a stable section order and class mapping for layout sidebar links', () => {
    const source = fs.readFileSync(sectionsPath, 'utf8');

    expect(source).toContain('export const SIDEBAR_LINK_SECTIONS');
    expect(source).toContain("key: 'navigation'");
    expect(source).toContain('items: navigationItems');
    expect(source).toContain("key: 'desktop-only'");
    expect(source).toContain('items: desktopOnly');
    expect(source).toContain("key: 'settings'");
    expect(source).toContain('items: settingsItem');
    expect(source).toContain('withMobileSeparator: true');
    expect(source).toContain('SIDEBAR_NAVIGATION_MENU_BUTTON_CLASS');
    expect(source).toContain('SIDEBAR_SECONDARY_MENU_BUTTON_CLASS');
  });
});

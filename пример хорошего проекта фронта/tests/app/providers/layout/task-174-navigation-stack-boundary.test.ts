import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../../');
const layoutRoot = path.resolve(repoRoot, 'src/app/providers/layout');
const layoutAdaptersDir = path.resolve(layoutRoot, 'model/adapters');

const layoutHeaderPath = path.resolve(layoutRoot, 'LayoutHeader/LayoutHeader.tsx');
const layoutSidebarPath = path.resolve(layoutRoot, 'LayoutSidebar/LayoutSidebar.tsx');
const layoutBoundaryPath = path.resolve(layoutRoot, 'model/layout-navigation-boundary.ts');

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

describe('TASK-174 navigation stack boundary contracts', () => {
  test('keeps feature and session cross-domain imports localized to layout boundary', () => {
    const files = collectSourceFiles(layoutRoot).filter((filePath) => filePath !== layoutBoundaryPath);

    const forbiddenLineMatchers = [
      "from '@/features/notifications';",
      'from "@/features/notifications";',
      "from '@/app/session';",
      'from "@/app/session";',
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
    expect(files).toContain(layoutHeaderPath);
    expect(files).toContain(layoutSidebarPath);
  });

  test('wires layout header and sidebar through local navigation boundary facade', () => {
    const layoutHeaderSource = fs.readFileSync(layoutHeaderPath, 'utf8');
    const layoutSidebarSource = fs.readFileSync(layoutSidebarPath, 'utf8');
    const layoutBoundarySource = fs.readFileSync(layoutBoundaryPath, 'utf8');

    expect(layoutHeaderSource).toContain("from '../model/layout-navigation-boundary';");
    expect(layoutHeaderSource).toContain('<LayoutNotificationsDialog />');

    expect(layoutSidebarSource).toContain("from '../model/layout-navigation-boundary';");
    expect(layoutSidebarSource).toContain('layoutSessionManager.logout();');

    expect(layoutBoundarySource).toContain("from '@/features/notifications';");
    expect(layoutBoundarySource).toContain("from '@/app/session';");
    expect(layoutBoundarySource).toContain('export const LayoutNotificationsDialog = NotificationDialog;');
    expect(layoutBoundarySource).toContain('export const layoutSessionManager = appSessionManager;');

    expect(collectSourceFiles(layoutAdaptersDir)).toEqual([]);
  });
});

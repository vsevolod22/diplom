import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const dashboardRoot = path.resolve(repoRoot, 'src/features/dashboard');
const modulesRoot = path.resolve(dashboardRoot, 'modules');

const featureBackButtonPath = path.resolve(dashboardRoot, 'BackButton.tsx');
const featureHeaderPath = path.resolve(dashboardRoot, 'DashboardPageHeader.tsx');
const featureLayoutPath = path.resolve(dashboardRoot, 'DashboardPageLayout.tsx');
const featureIndexPath = path.resolve(dashboardRoot, 'index.ts');
const modulesIndexPath = path.resolve(modulesRoot, 'index.ts');

const collectSourceFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
      continue;
    }

    if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-103 dashboard internal decomposition contracts', () => {
  it('dashboard public entrypoints delegate to internal modules barrel', () => {
    const backButtonSource = fs.readFileSync(featureBackButtonPath, 'utf8');
    const headerSource = fs.readFileSync(featureHeaderPath, 'utf8');
    const layoutSource = fs.readFileSync(featureLayoutPath, 'utf8');
    const featureIndexSource = fs.readFileSync(featureIndexPath, 'utf8');

    expect(backButtonSource).toContain("export { BackButton } from './modules';");
    expect(headerSource).toContain("export { DashboardPageHeader } from './modules';");
    expect(layoutSource).toContain("export { DashboardPageLayout } from './modules';");
    expect(featureIndexSource).toContain(
      "export { BackButton, DashboardPageHeader, DashboardPageLayout } from './modules';",
    );
  });

  it('dashboard modules expose shared shell directly as the single integration point', () => {
    const modulesIndexSource = fs.readFileSync(modulesIndexPath, 'utf8');
    const featureSources = collectSourceFiles(dashboardRoot).map((filePath) =>
      fs.readFileSync(filePath, 'utf8'),
    );

    expect(modulesIndexSource).toContain("from '@/shared/ui/DashboardShell';");
    expect(fs.existsSync(path.resolve(modulesRoot, 'dashboard-shell-adapter.ts'))).toBe(false);

    const sharedImportMatches = featureSources
      .flatMap((source) => source.match(/@\/shared\/ui\/DashboardShell/g) ?? [])
      .length;
    expect(sharedImportMatches).toBe(1);
  });
});

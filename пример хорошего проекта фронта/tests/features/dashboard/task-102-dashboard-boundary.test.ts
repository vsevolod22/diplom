import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const featuresRoot = path.resolve(repoRoot, 'src/features');
const dashboardRoot = path.resolve(featuresRoot, 'dashboard');
const sharedDashboardShellRoot = path.resolve(repoRoot, 'src/shared/ui/DashboardShell');

const featureBackButtonPath = path.resolve(dashboardRoot, 'BackButton.tsx');
const featureHeaderPath = path.resolve(dashboardRoot, 'DashboardPageHeader.tsx');
const featureLayoutPath = path.resolve(dashboardRoot, 'DashboardPageLayout.tsx');
const featureIndexPath = path.resolve(dashboardRoot, 'index.ts');
const featureModulesIndexPath = path.resolve(dashboardRoot, 'modules/index.ts');

const sharedShellIndexPath = path.resolve(sharedDashboardShellRoot, 'index.ts');
const helpCenterViewPath = path.resolve(repoRoot, 'src/features/help-center/modules/HelpCenterView/HelpCenterView.tsx');
const supportModalPath = path.resolve(repoRoot, 'src/features/help-center/modules/SupportModal/SupportModal.tsx');
const meetingFormShellPath = path.resolve(
  repoRoot,
  'src/features/meetings/form/ui/MeetingFormShell/MeetingFormShell.tsx',
);
const meetingFormShellSkeletonPath = path.resolve(
  repoRoot,
  'src/features/meetings/form/ui/MeetingFormShell/MeetingFormShellSkeleton.tsx',
);

const collectSourceFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
      continue;
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    if (entry.isFile() && isSourceFile) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-102 dashboard boundary contracts', () => {
  it('dashboard feature has no deep imports from other feature internals', () => {
    const forbiddenPattern = /from ['"]@\/features\/(?!dashboard\b)[^'"]+\/(model|modules|ui|lib|api)\//;
    const files = collectSourceFiles(dashboardRoot);

    const violations = files
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenPattern.test(line))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
  });

  it('dashboard feature keeps public UI through direct shared dashboard-shell re-exports', () => {
    const backButtonSource = fs.readFileSync(featureBackButtonPath, 'utf8');
    const headerSource = fs.readFileSync(featureHeaderPath, 'utf8');
    const layoutSource = fs.readFileSync(featureLayoutPath, 'utf8');
    const featureIndexSource = fs.readFileSync(featureIndexPath, 'utf8');
    const featureModulesIndexSource = fs.readFileSync(featureModulesIndexPath, 'utf8');
    const sharedIndexSource = fs.readFileSync(sharedShellIndexPath, 'utf8');

    expect(backButtonSource).toContain("export { BackButton } from './modules';");
    expect(headerSource).toContain("export { DashboardPageHeader } from './modules';");
    expect(layoutSource).toContain("export { DashboardPageLayout } from './modules';");
    expect(featureIndexSource).toContain(
      "export { BackButton, DashboardPageHeader, DashboardPageLayout } from './modules';",
    );

    expect(featureModulesIndexSource).toContain("from '@/shared/ui/DashboardShell';");
    expect(fs.existsSync(path.resolve(dashboardRoot, 'modules/dashboard-shell-adapter.ts'))).toBe(false);

    expect(sharedIndexSource).toContain("export { BackButton } from './BackButton';");
    expect(sharedIndexSource).toContain("export { DashboardPageHeader } from './DashboardPageHeader';");
    expect(sharedIndexSource).toContain("export { DashboardPageLayout } from './DashboardPageLayout';");
  });

  it('foreign features consume dashboard shell through shared layer, not via dashboard feature', () => {
    const helpCenterViewSource = fs.readFileSync(helpCenterViewPath, 'utf8');
    const supportModalSource = fs.readFileSync(supportModalPath, 'utf8');
    const meetingFormShellSource = fs.readFileSync(meetingFormShellPath, 'utf8');
    const meetingFormShellSkeletonSource = fs.readFileSync(meetingFormShellSkeletonPath, 'utf8');

    expect(helpCenterViewSource).toContain("from '@/shared/ui/DashboardShell';");
    expect(helpCenterViewSource).not.toContain("from '@/features/dashboard';");

    expect(supportModalSource).toContain("from '@/shared/ui/DashboardShell';");
    expect(supportModalSource).not.toContain("from '@/features/dashboard';");

    expect(meetingFormShellSource).toContain("from '@/shared/ui/DashboardShell';");
    expect(meetingFormShellSource).not.toContain("from '@/features/dashboard';");

    expect(meetingFormShellSkeletonSource).toContain("from '@/shared/ui/DashboardShell';");
    expect(meetingFormShellSkeletonSource).not.toContain("from '@/features/dashboard';");

    const foreignFeatureFiles = collectSourceFiles(featuresRoot).filter(
      (filePath) => !filePath.startsWith(`${dashboardRoot}${path.sep}`),
    );

    const violations = foreignFeatureFiles
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => /from ['"]@\/features\/dashboard['"]/.test(line))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
  });
});

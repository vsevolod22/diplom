import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-104 dashboard integration contracts on key pages', () => {
  it('dashboard routes and dashboard pages index keep meeting/project details wiring stable', () => {
    const dashboardRoutes = readSource('src/app/providers/Router/routes/routes.tsx');
    const dashboardPagesIndex = readSource('src/pages/dashboard/index.ts');

    expect(dashboardRoutes.source).toContain('meetingView: {');
    expect(dashboardRoutes.source).toContain("path: '/meetings/:id'");
    expect(dashboardRoutes.source).toContain('element: <MeetingPage />');

    expect(dashboardRoutes.source).toContain('projectDetails: {');
    expect(dashboardRoutes.source).toContain("path: '/projects/:projectId'");
    expect(dashboardRoutes.source).toContain('element: <ProjectDetailsPage />');

    expect(dashboardPagesIndex.source).toContain(
      "export const MeetingPage = lazy(() => import('./meeting/view/MeetingPage'));",
    );
    expect(dashboardPagesIndex.source).toContain(
      "export const ProjectDetailsPage = lazy(() => import('./project-details/ProjectDetailsPage'));",
    );
  });

  it('meeting and project details pages consume dashboard shell through feature boundary', () => {
    const meetingPage = readSource('src/pages/dashboard/meeting/view/MeetingPage.tsx');
    const meetingMainContent = readSource('src/pages/dashboard/meeting/view/modules/MeetingMainContent.tsx');
    const projectDetailsPage = readSource('src/pages/dashboard/project-details/ProjectDetailsPage.tsx');
    const projectDetailsPageContent = readSource(
      'src/pages/dashboard/project-details/modules/ProjectDetailsPageContent.tsx',
    );
    const projectDetailsSkeleton = readSource(
      'src/pages/dashboard/projects/ProjectDetailsPage/ui/ProjectDetailsSkeleton.tsx',
    );

    expect(meetingPage.source).toContain("from './modules/MeetingMainContent';");
    expect(meetingMainContent.source).toContain("import { DashboardPageHeader } from '@/features/dashboard';");
    expect(meetingMainContent.source).toContain('<DashboardPageHeader');
    expect(meetingMainContent.source).toContain('onBack={onBack}');
    expect(meetingPage.source).not.toContain("from '@/shared/ui/DashboardShell';");

    expect(projectDetailsPageContent.source).toContain(
      "import { DashboardPageHeader, DashboardPageLayout } from '@/features/dashboard';",
    );
    expect(projectDetailsPageContent.source).toContain('<DashboardPageLayout');
    expect(projectDetailsPageContent.source).toContain('<DashboardPageHeader');
    expect(projectDetailsPageContent.source).toContain('onBack={onBack}');
    expect(projectDetailsPage.source).not.toContain("from '@/shared/ui/DashboardShell';");

    expect(projectDetailsSkeleton.source).toContain(
      "import { DashboardPageLayout } from '@/features/dashboard';",
    );
    expect(projectDetailsSkeleton.source).toContain('<DashboardPageLayout');
    expect(projectDetailsSkeleton.source).not.toContain("from '@/shared/ui/DashboardShell';");
  });

  it('dashboard feature public boundary stays thin and delegates directly to shared dashboard-shell', () => {
    const featureIndex = readSource('src/features/dashboard/index.ts');
    const compatibilityBackButton = readSource('src/features/dashboard/BackButton.tsx');
    const compatibilityHeader = readSource('src/features/dashboard/DashboardPageHeader.tsx');
    const compatibilityLayout = readSource('src/features/dashboard/DashboardPageLayout.tsx');
    const modulesIndex = readSource('src/features/dashboard/modules/index.ts');
    const sharedDashboardShellIndex = readSource('src/shared/ui/DashboardShell/index.ts');

    expect(featureIndex.source).toContain(
      "export { BackButton, DashboardPageHeader, DashboardPageLayout } from './modules';",
    );

    expect(compatibilityBackButton.source.trim()).toBe("export { BackButton } from './modules';");
    expect(compatibilityHeader.source.trim()).toBe("export { DashboardPageHeader } from './modules';");
    expect(compatibilityLayout.source.trim()).toBe("export { DashboardPageLayout } from './modules';");

    expect(modulesIndex.source).toContain("from '@/shared/ui/DashboardShell';");

    expect(sharedDashboardShellIndex.source).toContain("export { BackButton } from './BackButton';");
    expect(sharedDashboardShellIndex.source).toContain("export { DashboardPageHeader } from './DashboardPageHeader';");
    expect(sharedDashboardShellIndex.source).toContain("export { DashboardPageLayout } from './DashboardPageLayout';");
  });

  it('foreign feature consumers keep dashboard shell imports on shared layer', () => {
    const helpCenterView = readSource('src/features/help-center/modules/HelpCenterView/HelpCenterView.tsx');
    const supportModal = readSource('src/features/help-center/modules/SupportModal/SupportModal.tsx');
    const meetingFormShell = readSource('src/features/meetings/form/ui/MeetingFormShell/MeetingFormShell.tsx');
    const meetingFormShellSkeleton = readSource(
      'src/features/meetings/form/ui/MeetingFormShell/MeetingFormShellSkeleton.tsx',
    );

    expect(helpCenterView.source).toContain("from '@/shared/ui/DashboardShell';");
    expect(helpCenterView.source).not.toContain("from '@/features/dashboard';");

    expect(supportModal.source).toContain("from '@/shared/ui/DashboardShell';");
    expect(supportModal.source).not.toContain("from '@/features/dashboard';");

    expect(meetingFormShell.source).toContain("from '@/shared/ui/DashboardShell';");
    expect(meetingFormShell.source).not.toContain("from '@/features/dashboard';");

    expect(meetingFormShellSkeleton.source).toContain("from '@/shared/ui/DashboardShell';");
    expect(meetingFormShellSkeleton.source).not.toContain("from '@/features/dashboard';");
  });

  it('shared dashboard-shell primitives keep responsive header/back and layout container contracts', () => {
    const backButton = readSource('src/shared/ui/DashboardShell/BackButton.tsx');
    const header = readSource('src/shared/ui/DashboardShell/DashboardPageHeader.tsx');
    const layout = readSource('src/shared/ui/DashboardShell/DashboardPageLayout.tsx');

    expect(backButton.source).toContain('interface BackButtonProps');
    expect(backButton.source).toContain('onClick: () => void;');
    expect(backButton.source).toContain('{label && <span');

    expect(header.source).toContain("import { useIsMobile } from '@/shared/hooks';");
    expect(header.source).toContain("import { BackButton } from './BackButton';");
    expect(header.source).toContain("const { t } = useTranslation('global');");
    expect(header.source).toContain("label={t('common.back')}");

    expect(layout.source).toContain("className={cn(");
    expect(layout.source).toContain("'mx-auto flex h-full w-full max-w-300 flex-col gap-7 px-5 py-6 lg:px-11 lg:py-10'");
    expect(layout.source).toContain('{children}');
  });
});

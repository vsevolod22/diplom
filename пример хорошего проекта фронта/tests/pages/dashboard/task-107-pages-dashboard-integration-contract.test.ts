import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../../');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-107 pages/dashboard integration contracts on key pages', () => {
  it('dashboard router bindings and page entrypoints remain stable', () => {
    const dashboardRoutes = readSource('src/app/providers/router/routes/routes.tsx');
    const dashboardPagesIndex = readSource('src/pages/dashboard/index.ts');

    expect(dashboardRoutes.source).toContain('index: {');
    expect(dashboardRoutes.source).toContain('element: <MainPage />');
    expect(dashboardRoutes.source).toContain('meetings: {');
    expect(dashboardRoutes.source).toContain("path: '/meetings'");
    expect(dashboardRoutes.source).toContain('element: <MeetingsPage />');
    expect(dashboardRoutes.source).toContain('meetingCreate: {');
    expect(dashboardRoutes.source).toContain("path: '/meetings/create'");
    expect(dashboardRoutes.source).toContain('meetingCreateWithLoad: {');
    expect(dashboardRoutes.source).toContain("path: '/meetings/upload'");
    expect(dashboardRoutes.source).toContain('projectDetails: {');
    expect(dashboardRoutes.source).toContain("path: '/projects/:projectId'");
    expect(dashboardRoutes.source).toContain('element: <ProjectDetailsPage />');
    expect(dashboardRoutes.source).toContain('company: {');
    expect(dashboardRoutes.source).toContain("path: '/company'");
    expect(dashboardRoutes.source).toContain('helpCenter: {');
    expect(dashboardRoutes.source).toContain("path: '/help-center'");

    expect(dashboardPagesIndex.source).toContain("export const MainPage = lazy(() => import('./main/MainPage'));\n");
    expect(dashboardPagesIndex.source).toContain("export const MeetingsPage = lazy(() => import('./meeting/list/MeetingsPage'));\n");
    expect(dashboardPagesIndex.source).toContain(
      "export const ProjectDetailsPage = lazy(() => import('./project-details/ProjectDetailsPage'));\n",
    );
    expect(dashboardPagesIndex.source).toContain("export const CompanyPage = lazy(() => import('./company/CompanyPage'));\n");
    expect(dashboardPagesIndex.source).toContain(
      "export const HelpCenterPage = lazy(() => import('./help-center/HelpCenterPage'));\n",
    );
  });

  it('main, meetings and project details pages keep shared recording-flow orchestration contract', () => {
    const mainPage = readSource('src/pages/dashboard/main/MainPage.tsx');
    const meetingsPage = readSource('src/pages/dashboard/meeting/list/MeetingsPage.tsx');
    const projectDetailsPage = readSource('src/pages/dashboard/project-details/ProjectDetailsPage.tsx');

    expect(mainPage.source).toContain("import { useRecordingFlow } from '@/pages/dashboard/model/hooks/useRecordingFlow';");
    expect(mainPage.source).toContain('<StartRecordingModal');
    expect(mainPage.source).toContain('<SaveRecordingModal');
    expect(mainPage.source).toContain('<UnsavedChangesDialog');
    expect(mainPage.source).toContain('onCreateProject={openCreateProjectDialog}');

    expect(meetingsPage.source).toContain(
      "import { useRecordingFlow } from '@/pages/dashboard/model/hooks/useRecordingFlow';",
    );
    expect(meetingsPage.source).toContain('<StartRecordingModal {...startRecordingModalProps} onCreateProject={handleCreateProject} />');
    expect(meetingsPage.source).toContain('<SaveRecordingModal {...saveRecordingModalProps} />');
    expect(meetingsPage.source).toContain('{screenRecorder.shouldRender && <ScreenRecorder {...screenRecorder.props} />}');
    expect(meetingsPage.source).toContain('<UnsavedChangesDialog {...errorDialogProps} />');

    expect(projectDetailsPage.source).toContain(
      "import { useRecordingFlow } from '@/pages/dashboard/model/hooks/useRecordingFlow';",
    );
    expect(projectDetailsPage.source).toContain('const recordingModals = (');
    expect(projectDetailsPage.source).toContain('<StartRecordingModal {...startRecordingModalProps} onCreateProject={handleCreateProject} />');
    expect(projectDetailsPage.source).toContain('<SaveRecordingModal {...saveRecordingModalProps} />');
    expect(projectDetailsPage.source).toContain('{screenRecorder.shouldRender && <ScreenRecorder {...screenRecorder.props} />}');
    expect(projectDetailsPage.source).toContain('<UnsavedChangesDialog {...errorDialogProps} />');
  });

  it('recording helpers and typed list-query contracts remain central after removing the page super-barrel', () => {
    const recordingFlowHook = readSource('src/pages/dashboard/model/hooks/useRecordingFlow.ts');
    const meetingsPage = readSource('src/pages/dashboard/meeting/list/MeetingsPage.tsx');
    const projectDetailsData = readSource('src/pages/dashboard/project-details/model/useProjectDetailsData.ts');

    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/pages/dashboard/model/adapters/feature-internals.ts')),
    ).toBe(false);

    expect(recordingFlowHook.source).toContain(
      "import { useCreateMeeting } from '@/features/meetings';",
    );
    expect(recordingFlowHook.source).toContain(
      "import { useDeleteMeeting } from '@/features/meetings';",
    );
    expect(recordingFlowHook.source).toContain(
      "import { useUpdateMeeting } from '@/features/meetings';",
    );
    expect(recordingFlowHook.source).toContain("from '@/pages/dashboard/model/modules/recording-flow';");
    expect(recordingFlowHook.source).toContain('buildCreateMeetingNavigationState');
    expect(recordingFlowHook.source).toContain('buildRecordingDraftPayload');
    expect(recordingFlowHook.source).toContain('resolveRecordingProject');

    expect(meetingsPage.source).toContain(
      "import { getMeetingItems, getMeetingsNextCursor, meetingQueryKeys, type Meeting, type MeetingsSortBy, type MeetingsSortDir } from '@/features/meetings';",
    );
    expect(meetingsPage.source).toContain("import { useListProjects } from '@/features/projects';");
    expect(meetingsPage.source).toContain('queryKey: meetingQueryKeys.list({');
    expect(meetingsPage.source).toContain('getNextPageParam: (lastPage) => getMeetingsNextCursor(lastPage),');

    expect(projectDetailsData.source).toContain("import { projectQueryKeys } from '@/features/projects';");
    expect(projectDetailsData.source).toContain(
      "import { getMeetingItems, getMeetingsNextCursor } from '@/features/meetings';",
    );
    expect(projectDetailsData.source).toContain('queryKey: projectQueryKeys.meetingsPath(projectId, {');
    expect(projectDetailsData.source).toContain('getNextPageParam: (lastPage) => getMeetingsNextCursor(lastPage),');
    expect(projectDetailsData.source).toContain("url: `/api/v1/project/${projectId ?? ''}/meeting/`,");
    expect(projectDetailsData.source).not.toContain("from '@/features/projects/model/api/project-query-keys';");
  });
});

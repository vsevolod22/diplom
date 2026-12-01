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

describe('TASK-146 projects component integration contracts', () => {
  it('keeps projects route pages integrated with projects component stack', () => {
    const projectsPage = readSource('src/pages/dashboard/projects/ProjectsPage.tsx');
    const projectsPageModel = readSource('src/pages/dashboard/projects/model/useProjectsPageModel.ts');
    const projectDetailsPage = readSource('src/pages/dashboard/project-details/ProjectDetailsPage.tsx');
    const projectsPublicApi = readSource('src/features/projects/index.ts');

    expect(projectsPublicApi.source).toContain(
      "export { CreateProjectDialog } from './modules/create-project/CreateProjectDialog';",
    );
    expect(projectsPublicApi.source).toContain(
      "export { ProjectSettingsDialog } from './modules/settings/ProjectSettingsDialog';",
    );
    expect(projectsPublicApi.source).not.toContain("export { useCreateProject } from './model/api/use-create-project';");
    expect(projectsPublicApi.source).not.toContain("export { useAddProjectUsers } from './model/api/use-add-project-users';");
    expect(projectsPublicApi.source).not.toContain(
      "export { useDeleteProjectUser } from './model/api/use-delete-project-user';",
    );
    expect(projectsPublicApi.source).not.toContain("export { useUpdateProject } from './model/api/use-update-project';");
    expect(projectsPublicApi.source).not.toContain(
      "export { useUpdateProjectUserRole } from './model/api/use-update-project-user-role';",
    );
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/pages/dashboard/model/adapters/feature-internals.ts')),
    ).toBe(false);

    expect(projectsPage.source).toContain(
      "import { CreateProjectDialog, ProjectSettingsDialog } from '@/features/projects';",
    );
    expect(projectsPage.source).toContain("import { useProjectsPageModel } from './model/useProjectsPageModel';");
    expect(projectsPage.source).toContain('<CreateProjectDialog modal={false} {...createProjectDialogProps} />');
    expect(projectsPage.source).toContain('{settingsDialogProps && <ProjectSettingsDialog {...settingsDialogProps} />}');
    expect(projectsPage.source).toContain(
      'const shouldHideContent = isMobile && (createProjectDialogProps.open || settingsDialogProps?.open);',
    );

    expect(projectsPageModel.source).toContain('const createProjectDialogProps = {');
    expect(projectsPageModel.source).toContain('onOpenChange: (open: boolean) => {');
    expect(projectsPageModel.source).toContain('if (!open) {');
    expect(projectsPageModel.source).toContain('refetch();');
    expect(projectsPageModel.source).toContain('onProjectCreated: () => {');
    expect(projectsPageModel.source).toContain('void refetch();');
    expect(projectsPageModel.source).toContain('const settingsDialogProps = settingsProjectId');
    expect(projectsPageModel.source).toContain('onDeleteSuccess: () => {');
    expect(projectsPageModel.source).toContain('setSettingsProjectId(null);');

    expect(projectDetailsPage.source).toContain("import { CreateProjectDialog } from '@/features/projects';");
    expect(projectDetailsPage.source).toContain("import { ProjectSettingsDialog } from '@/features/projects';");
    expect(projectDetailsPage.source).toContain("import { useListProjects } from '@/features/projects';");
    expect(projectDetailsPage.source).toContain("import { useProjectUsers } from '@/features/projects';");
    expect(projectDetailsPage.source).toContain("import { AskAiWidget } from '@/features/ai-chat';");
    expect(projectDetailsPage.source).toContain('const [isSettingsOpen, setIsSettingsOpen] = useState(false);');
    expect(projectDetailsPage.source).toContain(
      'const [isCreateProjectDialogOpen, setIsCreateProjectDialogOpen] = useState(false);',
    );
    expect(projectDetailsPage.source).toContain('const [settingsDefaultTab, setSettingsDefaultTab] = useState<');
    expect(projectDetailsPage.source).toContain('const handleDeleteSuccess = () => {');
    expect(projectDetailsPage.source).toContain("navigate('/projects');");
    expect(projectDetailsPage.source).toContain('<CreateProjectDialog');
    expect(projectDetailsPage.source).toContain('skipNavigate={true}');
    expect(projectDetailsPage.source).toContain('onSuccess={(createdProject) => {');
    expect(projectDetailsPage.source).toContain('setSelectedProjectForRecording(createdProject.id);');
    expect(projectDetailsPage.source).toContain('void refetchProjects?.();');
    expect(projectDetailsPage.source).toContain('<ProjectSettingsDialog');
    expect(projectDetailsPage.source).toContain('defaultTab={settingsDefaultTab}');
    expect(projectDetailsPage.source).toContain('onDeleteSuccess={handleDeleteSuccess}');
  });

  it('keeps CreateProjectDialog integrated with direct owner imports and S2 helper modules', () => {
    const createDialog = readSource('src/features/projects/modules/create-project/CreateProjectDialog.tsx');
    const createDialogSteps = readSource('src/features/projects/modules/create-project/ProjectInfoForm.tsx');
    const createProjectSubmit = readSource(
      'src/features/projects/model/modules/create-project/create-project-submit.ts',
    );

    expect(createDialog.source).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(createDialog.source).toContain("import { useListCompanyUsers } from '@/features/company';");
    expect(createDialog.source).toContain(
      "from '../../model/modules/create-project/create-project-submit';",
    );
    expect(createDialog.source).toContain('const { user: authUser } = useCurrentUser();');
    expect(createDialog.source).toContain('const [currentStep, setCurrentStep] = useState<CreateProjectStep>(');
    expect(createDialog.source).toContain("setCurrentStep('members');");
    expect(createDialog.source).toContain("setCurrentStep('integrations');");
    expect(createDialog.source).toContain('const projectData = buildCreateProjectPayload({');
    expect(createDialog.source).toContain('const projectTeamMembers = toProjectTeamMembers(participants, fallbackName);');
    expect(createDialog.source).toContain('resolveCreateProjectStepTitleKey({');
    expect(createDialog.source).toContain('buildParticipantSuggestions(users, fallbackName);');
    expect(createDialog.source).toContain("import { CreateProjectDialogSteps } from './ProjectInfoForm';");
    expect(createDialogSteps.source).toContain('<ParticipantsManager');
    expect(createDialogSteps.source).toContain('<ProjectIntegrationsTab projectId={createdProjectId ?? \'new-project\'} />');
    expect(createDialog.source).toContain("const { users, isLoading: isLoadingUsers } = useListCompanyUsers(currentCompanyId, 'active');");

    expect(createProjectSubmit.source).toContain('export const buildCreateProjectPayload =');
    expect(createProjectSubmit.source).toContain('export const toProjectTeamMembers =');
    expect(createProjectSubmit.source).toContain('export const resolveCreateProjectStepTitleKey =');

    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/projects/model/adapters/projects-user-context.auth-adapter.ts')),
    ).toBe(false);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/projects/model/adapters/projects-company-users.company-adapter.ts')),
    ).toBe(false);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/projects/model/ports/projects-company-users.port.ts')),
    ).toBe(false);
  });

  it('keeps settings/access flows integrated with centralized role helpers without boundary rollback', () => {
    const settingsDialog = readSource('src/features/projects/modules/settings/ProjectSettingsDialog.tsx');
    const settingsDialogState = readSource('src/features/projects/modules/settings/project-members.ts');
    const accessTab = readSource('src/features/projects/modules/settings/ProjectAccessTab.tsx');
    const settingsAccessModule = readSource(
      'src/features/projects/model/modules/project-settings/project-settings-access.ts',
    );

    expect(settingsDialog.source).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(settingsDialog.source).toContain("import { useProjectUsers } from '../../model/api/use-project-users';");
    expect(settingsDialog.source).toContain("import { toProjectMembers } from '../../model/utils/project-members';");
    expect(settingsDialog.source).toContain("from '../../model/modules/project-settings/project-settings-access';");
    expect(settingsDialog.source).toContain("import { useProjectSettingsDialogState } from './project-members';");
    expect(settingsDialog.source).toContain('const { user } = useCurrentUser();');
    expect(settingsDialog.source).toContain('findProjectMemberByUserId(');
    expect(settingsDialog.source).toContain('resolveProjectMemberRole(');
    expect(settingsDialog.source).toContain('resolveIsProjectCreator({');
    expect(settingsDialog.source).not.toContain("from '@/features/company';");
    expect(settingsDialogState.source).toContain("activeTab === 'about' && hasUnsavedChanges");
    expect(settingsDialogState.source).toContain('setIsUnsavedDialogOpen(true);');
    expect(settingsDialogState.source).toContain('onDeleteSuccess?.();');

    expect(accessTab.source).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(accessTab.source).toContain("import { useListCompanyUsers } from '@/features/company';");
    expect(accessTab.source).toContain("from '../../model/modules/project-settings/project-settings-access';");
    expect(accessTab.source).toContain("from '../../model/utils/project-members';");
    expect(accessTab.source).toContain('const { user } = useCurrentUser();');
    expect(accessTab.source).toContain("const { users: companyUsers } = useListCompanyUsers(companyId, 'active');");
    expect(accessTab.source).toContain('const hasElevatedProjectRole = resolveHasElevatedProjectRole(currentProjectRole);');
    expect(accessTab.source).toContain('const canManageParticipants = isCurrentUserCreator || hasElevatedProjectRole;');
    expect(accessTab.source).toContain('if (!prev.add && next.add) {');
    expect(accessTab.source).toContain('if (!prev.delete && next.delete) {');
    expect(accessTab.source).toContain('hideToolbar={currentProjectRole === \'user\' && !isCurrentUserCreator}');

    expect(settingsAccessModule.source).toContain('export const findProjectMemberByUserId =');
    expect(settingsAccessModule.source).toContain('export const resolveHasElevatedProjectRole =');
    expect(settingsAccessModule.source).toContain('export const resolveProjectMemberRole =');
    expect(settingsAccessModule.source).toContain('export const resolveIsProjectCreator =');
    expect(settingsAccessModule.source).toContain('export const resolveIsProjectParticipantRemovalDisabled =');
  });
});

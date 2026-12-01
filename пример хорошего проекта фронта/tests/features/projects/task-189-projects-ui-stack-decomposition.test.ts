import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../..');
const projectsRoot = path.resolve(repoRoot, 'src/features/projects');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);

  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

const resolveProjectsTsxFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const result: string[] = [];

  for (const entry of entries) {
    const absolutePath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      result.push(...resolveProjectsTsxFiles(absolutePath));
      continue;
    }
    if (entry.isFile() && entry.name.endsWith('.tsx')) {
      result.push(absolutePath);
    }
  }

  return result;
};

describe('TASK-189 projects ui stack decomposition contracts', () => {
  it('closes critical projects UI candidates by enforcing <=200 LOC on TASK-206 target files', () => {
    const targetFiles = new Set([
      'src/features/projects/modules/create-project/CreateProjectDialog.tsx',
      'src/features/projects/modules/settings/ProjectAccessTab.tsx',
      'src/features/projects/modules/settings/ProjectSettingsDialog.tsx',
    ]);
    const targetLoc = resolveProjectsTsxFiles(projectsRoot)
      .map((absolutePath) => {
        const source = fs.readFileSync(absolutePath, 'utf8');
        return {
          relativePath: path.relative(repoRoot, absolutePath).split(path.sep).join('/'),
          loc: source.split('\n').length,
        };
      })
      .filter((entry) => targetFiles.has(entry.relativePath));

    expect(targetLoc).toHaveLength(3);
    expect(targetLoc.every((entry) => entry.loc <= 200)).toBe(true);
  });

  it('extracts projects dialog/tab types into dedicated type modules', () => {
    const createDialog = readSource('src/features/projects/modules/create-project/CreateProjectDialog.tsx');
    const projectInfoForm = readSource('src/features/projects/modules/create-project/ProjectInfoForm.tsx');
    const confirmDeleteDialog = readSource('src/features/projects/modules/delete-project/ConfirmDeleteDialog.tsx');
    const deleteResultDialog = readSource('src/features/projects/modules/delete-project/DeleteResultDialog.tsx');
    const editProjectDialog = readSource('src/features/projects/modules/edit-project/EditProjectDialog.tsx');
    const projectAboutTab = readSource('src/features/projects/modules/settings/ProjectAboutTab.tsx');
    const accessTab = readSource('src/features/projects/modules/settings/ProjectAccessTab.tsx');
    const settingsDialog = readSource('src/features/projects/modules/settings/ProjectSettingsDialog.tsx');
    const projectMembersState = readSource('src/features/projects/modules/settings/project-members.ts');
    const dialogFooter = readSource('src/features/projects/ui/DialogFooter/DialogFooter.tsx');
    const projectCard = readSource('src/features/projects/ui/ProjectCard.tsx');
    const projectDialogWrapper = readSource('src/features/projects/ui/ProjectDialogWrapper/ProjectDialogWrapper.tsx');
    const projectFormContainer = readSource(
      'src/features/projects/ui/ProjectFormContainer/ProjectFormContainer.tsx',
    );
    const projectFormField = readSource('src/features/projects/ui/ProjectFormField/ProjectFormField.tsx');
    const projectFormFooter = readSource('src/features/projects/ui/ProjectFormFooter/ProjectFormFooter.tsx');
    const projectInfoHeader = readSource('src/features/projects/ui/ProjectInfoHeader/ProjectInfoHeader.tsx');
    const projectsHeader = readSource('src/features/projects/ui/ProjectsHeader.tsx');
    const projectsTabs = readSource('src/features/projects/ui/ProjectsTabs.tsx');
    const projectStatusRadioGroup = readSource(
      'src/features/projects/ui/ProjectStatusRadioGroup/ProjectStatusRadioGroup.tsx',
    );
    const projectStatusRadioGroupIndex = readSource('src/features/projects/ui/ProjectStatusRadioGroup/index.ts');
    const settingsNavigation = readSource(
      'src/features/projects/ui/SettingsNavigation/SettingsNavigation.tsx',
    );
    const teamMemberRow = readSource('src/features/projects/ui/TeamMemberRow/TeamMemberRow.tsx');
    const projectsUiTypes = readSource('src/features/projects/model/ui-types.ts');

    const createDialogTypesPath = path.resolve(
      repoRoot,
      'src/features/projects/modules/create-project/model/types/create-project-dialog.types.ts',
    );
    const deleteDialogTypesPath = path.resolve(
      repoRoot,
      'src/features/projects/modules/delete-project/model/types/delete-project-dialog.types.ts',
    );
    const editDialogTypesPath = path.resolve(
      repoRoot,
      'src/features/projects/modules/edit-project/model/types/edit-project-dialog.types.ts',
    );
    const accessTabTypesPath = path.resolve(
      repoRoot,
      'src/features/projects/modules/settings/model/types/project-access-tab.types.ts',
    );
    const aboutTabTypesPath = path.resolve(
      repoRoot,
      'src/features/projects/modules/settings/model/types/project-about-tab.types.ts',
    );
    const settingsDialogTypesPath = path.resolve(
      repoRoot,
      'src/features/projects/modules/settings/model/types/project-settings-dialog.types.ts',
    );
    const settingsStateTypesPath = path.resolve(
      repoRoot,
      'src/features/projects/modules/settings/model/types/project-settings-state.types.ts',
    );
    const projectsUiTypesPath = path.resolve(repoRoot, 'src/features/projects/model/ui-types.ts');

    expect(fs.existsSync(createDialogTypesPath)).toBe(true);
    expect(fs.existsSync(deleteDialogTypesPath)).toBe(true);
    expect(fs.existsSync(editDialogTypesPath)).toBe(true);
    expect(fs.existsSync(accessTabTypesPath)).toBe(true);
    expect(fs.existsSync(aboutTabTypesPath)).toBe(true);
    expect(fs.existsSync(settingsDialogTypesPath)).toBe(true);
    expect(fs.existsSync(settingsStateTypesPath)).toBe(true);
    expect(fs.existsSync(projectsUiTypesPath)).toBe(true);

    expect(createDialog.source).toContain("from './model/types/create-project-dialog.types';");
    expect(createDialog.source).not.toContain('interface CreateProjectDialogProps');
    expect(createDialog.source).not.toContain("type CreateProjectStep = 'info' | 'members' | 'integrations';");
    expect(projectInfoForm.source).toContain("from './model/types/create-project-dialog.types';");
    expect(projectInfoForm.source).not.toContain('interface ProjectInfoFormProps');
    expect(projectInfoForm.source).not.toContain('interface CreateProjectDialogStepsProps');

    expect(confirmDeleteDialog.source).toContain("from './model/types/delete-project-dialog.types';");
    expect(confirmDeleteDialog.source).not.toContain('interface ConfirmDeleteDialogProps');
    expect(confirmDeleteDialog.source).not.toContain('interface ProjectAccessPendingDeleteDialogProps');

    expect(deleteResultDialog.source).toContain("from './model/types/delete-project-dialog.types';");
    expect(deleteResultDialog.source).not.toContain("type DeleteResultType = 'success' | 'error' | null;");
    expect(deleteResultDialog.source).not.toContain('interface DeleteResultDialogProps');
    expect(deleteResultDialog.source).not.toContain('interface ProjectSettingsDialogModalStackProps');

    expect(editProjectDialog.source).toContain("from './model/types/edit-project-dialog.types';");
    expect(editProjectDialog.source).not.toContain('interface EditProjectDialogProps');

    expect(accessTab.source).toContain("from './model/types/project-access-tab.types';");
    expect(accessTab.source).not.toContain('interface ProjectAccessTabProps');

    expect(settingsDialog.source).toContain("from './model/types/project-settings-dialog.types';");
    expect(settingsDialog.source).not.toContain('interface ProjectSettingsDialogProps');
    expect(settingsDialog.source).not.toContain("type SettingsTab = 'about' | 'access' | 'integrations';");

    expect(projectAboutTab.source).toContain("from './model/types/project-about-tab.types';");
    expect(projectAboutTab.source).not.toContain('interface ProjectAboutTabProps');
    expect(projectAboutTab.source).not.toContain('export interface ProjectAboutTabHandle');
    expect(projectAboutTab.source).not.toContain('interface ProjectSettingsDialogContentProps');

    expect(projectMembersState.source).toContain("from './model/types/project-settings-state.types';");
    expect(projectMembersState.source).toContain("from './model/types/project-about-tab.types';");
    expect(projectMembersState.source).not.toContain('interface AboutTabHandle');
    expect(projectMembersState.source).not.toContain('interface UseProjectSettingsDialogStateParams');

    expect(projectsUiTypes.source).toContain('export interface ProjectDialogWrapperProps');
    expect(projectsUiTypes.source).toContain('export interface CreateProjectDialogSurfaceProps');
    expect(projectsUiTypes.source).toContain('export interface ProjectFormContainerProps');
    expect(projectsUiTypes.source).toContain('export interface ProjectFormFieldProps');
    expect(projectsUiTypes.source).toContain('export interface ProjectFormFooterProps');
    expect(projectsUiTypes.source).toContain('export interface ProjectSettingsNavigationItem');
    expect(projectsUiTypes.source).toContain('export interface SettingsNavigationProps');
    expect(projectsUiTypes.source).toContain('export interface DialogFooterProps');
    expect(projectsUiTypes.source).toContain('export interface ProjectCardProps');
    expect(projectsUiTypes.source).toContain('export interface ProjectCardStatusConfig');
    expect(projectsUiTypes.source).toContain('export interface ProjectInfoHeaderProps');
    expect(projectsUiTypes.source).toContain('export interface ProjectsHeaderProps');
    expect(projectsUiTypes.source).toContain('export interface ProjectTabItem');
    expect(projectsUiTypes.source).toContain('export interface ProjectsTabsProps');
    expect(projectsUiTypes.source).toContain('export interface ProjectStatusOption');
    expect(projectsUiTypes.source).toContain('export interface ProjectStatusRadioGroupProps');
    expect(projectsUiTypes.source).toContain('export interface TeamMemberRowProps');

    expect(projectDialogWrapper.source).toContain("from '../../model/ui-types';");
    expect(projectDialogWrapper.source).not.toContain('interface ProjectDialogWrapperProps');
    expect(projectDialogWrapper.source).not.toContain('interface CreateProjectDialogSurfaceProps');

    expect(projectFormContainer.source).toContain("from '../../model/ui-types';");
    expect(projectFormContainer.source).not.toContain('interface ProjectFormContainerProps');

    expect(projectFormField.source).toContain("from '../../model/ui-types';");
    expect(projectFormField.source).not.toContain('interface ProjectFormFieldProps');

    expect(projectFormFooter.source).toContain("from '../../model/ui-types';");
    expect(projectFormFooter.source).not.toContain('interface ProjectFormFooterProps');

    expect(settingsNavigation.source).toContain("from '../../model/ui-types';");
    expect(settingsNavigation.source).not.toContain('interface SettingsNavigationProps');

    expect(dialogFooter.source).toContain("from '../../model/ui-types';");
    expect(dialogFooter.source).not.toContain('interface DialogFooterProps');

    expect(projectCard.source).toContain("from '../model/ui-types';");
    expect(projectCard.source).toContain('ProjectCardStatusConfig');
    expect(projectCard.source).not.toContain('interface ProjectCardProps');

    expect(projectInfoHeader.source).toContain("from '../../model/ui-types';");
    expect(projectInfoHeader.source).not.toContain('interface ProjectInfoHeaderProps');

    expect(projectsHeader.source).toContain("from '../model/ui-types';");
    expect(projectsHeader.source).not.toContain('interface ProjectsHeaderProps');

    expect(projectsTabs.source).toContain("from '../model/ui-types';");
    expect(projectsTabs.source).not.toContain('export interface ProjectTabItem');
    expect(projectsTabs.source).not.toContain('interface ProjectsTabsProps');

    expect(projectStatusRadioGroup.source).toContain("from '../../model/ui-types';");
    expect(projectStatusRadioGroup.source).not.toContain("export type ProjectStatus = 'active' | 'frozen' | 'archive';");
    expect(projectStatusRadioGroup.source).not.toContain('interface ProjectStatusRadioGroupProps');
    expect(projectStatusRadioGroupIndex.source).toContain("export type { ProjectStatus } from '../../model/ui-types';");

    expect(teamMemberRow.source).toContain("from '../../model/ui-types';");
    expect(teamMemberRow.source).not.toContain('interface TeamMemberRowProps');
  });

  it('delegates participants mapping/update helpers to model/modules for projects UI stack', () => {
    const createDialog = readSource('src/features/projects/modules/create-project/CreateProjectDialog.tsx');
    const accessTab = readSource('src/features/projects/modules/settings/ProjectAccessTab.tsx');
    const createParticipantsModule = readSource(
      'src/features/projects/model/modules/create-project/create-project-participant.ts',
    );
    const accessParticipantsModule = readSource(
      'src/features/projects/model/modules/project-settings/project-access-participants.ts',
    );

    expect(createDialog.source).toContain("from '../../model/modules/create-project/create-project-participant';");
    expect(createDialog.source).toContain('appendParticipantIfMissing(');
    expect(createDialog.source).toContain('mapSuggestionToParticipant(');
    expect(createDialog.source).toContain('suggestionSourcesById');

    expect(accessTab.source).toContain(
      "from '../../model/modules/project-settings/project-access-participants';",
    );
    expect(accessTab.source).toContain('mapProjectMembersToParticipants(');
    expect(accessTab.source).toContain('normalizedProjectUsers');
    expect(accessTab.source).toContain('resolvePendingDeleteDisplayName(');

    expect(createParticipantsModule.source).toContain('export const mapSuggestionToParticipant =');
    expect(createParticipantsModule.source).toContain('export const appendParticipantIfMissing =');
    expect(accessParticipantsModule.source).toContain('export const mapProjectMembersToParticipants =');
    expect(accessParticipantsModule.source).toContain('export const resolvePendingDeleteDisplayName =');
  });
});

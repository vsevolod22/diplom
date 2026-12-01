import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const projectsRoot = path.resolve(repoRoot, 'src/features/projects');

const createProjectDialogPath = path.resolve(projectsRoot, 'modules/create-project/CreateProjectDialog.tsx');
const projectAccessTabPath = path.resolve(projectsRoot, 'modules/settings/ProjectAccessTab.tsx');
const projectSettingsDialogPath = path.resolve(projectsRoot, 'modules/settings/ProjectSettingsDialog.tsx');
const createProjectSubmitModulePath = path.resolve(
  projectsRoot,
  'model/modules/create-project/create-project-submit.ts',
);
const projectSettingsAccessModulePath = path.resolve(
  projectsRoot,
  'model/modules/project-settings/project-settings-access.ts',
);

describe('TASK-145 projects component internal decomposition contracts', () => {
  it('creates reusable modules for create-project submit flow and settings access flow', () => {
    expect(fs.existsSync(createProjectSubmitModulePath)).toBe(true);
    expect(fs.existsSync(projectSettingsAccessModulePath)).toBe(true);
  });

  it('CreateProjectDialog delegates submit and title logic to model/modules helper', () => {
    const source = fs.readFileSync(createProjectDialogPath, 'utf8');

    expect(source).toContain("from '../../model/modules/create-project/create-project-submit';");
    expect(source).toContain('buildCreateProjectPayload({');
    expect(source).toContain('toProjectTeamMembers(participants, fallbackName)');
    expect(source).toContain('resolveCreateProjectStepTitleKey({');
    expect(source).not.toContain('const toProjectTeamMember =');
  });

  it('settings tabs/dialogs share centralized current-member and permissions logic', () => {
    const accessTabSource = fs.readFileSync(projectAccessTabPath, 'utf8');
    const settingsDialogSource = fs.readFileSync(projectSettingsDialogPath, 'utf8');

    expect(accessTabSource).toContain("from '../../model/modules/project-settings/project-settings-access';");
    expect(accessTabSource).toContain('findProjectMemberByUserId(');
    expect(accessTabSource).toContain('resolveIsProjectCreator({');
    expect(accessTabSource).toContain('resolveProjectMemberRole(');

    expect(settingsDialogSource).toContain(
      "from '../../model/modules/project-settings/project-settings-access';",
    );
    expect(settingsDialogSource).toContain('findProjectMemberByUserId(');
    expect(settingsDialogSource).toContain('resolveIsProjectCreator({');
    expect(settingsDialogSource).toContain('resolveProjectMemberRole(');
  });
});

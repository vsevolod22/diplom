import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const projectAccessTabPath = path.resolve(repoRoot, 'src/features/projects/modules/settings/ProjectAccessTab.tsx');
const projectSettingsDialogPath = path.resolve(
  repoRoot,
  'src/features/projects/modules/settings/ProjectSettingsDialog.tsx',
);
const createProjectParticipantsPath = path.resolve(
  repoRoot,
  'src/features/projects/modules/create-project/project-participants.ts',
);
const settingsProjectMembersPath = path.resolve(repoRoot, 'src/features/projects/modules/settings/project-members.ts');

describe('TASK-073 projects internal decomposition contracts', () => {
  it('ProjectAccessTab uses centralized project-members helpers', () => {
    const source = fs.readFileSync(projectAccessTabPath, 'utf8');

    expect(source).toContain("from '../../model/utils/project-members';");
    expect(source).not.toContain('const ensureId =');
    expect(source).not.toContain('const toComparableId =');
    expect(source).not.toContain('const mapUserToSuggestion =');
  });

  it('ProjectSettingsDialog uses centralized id resolvers for project members', () => {
    const source = fs.readFileSync(projectSettingsDialogPath, 'utf8');

    expect(source).toContain("from '../../model/utils/project-members';");
    expect(source).not.toContain('const toComparableId =');
    expect(source).not.toContain('const resolveMemberUserId =');
  });

  it('module-level participants/members adapters delegate to model utils', () => {
    const createProjectSource = fs.readFileSync(createProjectParticipantsPath, 'utf8');
    const settingsSource = fs.readFileSync(settingsProjectMembersPath, 'utf8');

    expect(createProjectSource).toContain("from '../../model/utils/project-members';");
    expect(settingsSource).toContain("from '../../model/utils/project-members';");
  });
});

import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const meetingDialogsRoot = path.resolve(repoRoot, 'src/features/meetings/form/modules/MeetingDialogs');
const meetingMembersRoot = path.resolve(repoRoot, 'src/features/meetings/members');
const meetingFormRoot = path.resolve(repoRoot, 'src/features/meetings/form/ui/MeetingForm');
const meetingFormShellRoot = path.resolve(repoRoot, 'src/features/meetings/form/ui/MeetingFormShell');
const meetingFormEntitiesHookPath = path.resolve(
  repoRoot,
  'src/features/meetings/form/model/hooks/use-meeting-form-entities.ts',
);
const meetingParticipantsAdapterHookPath = path.resolve(
  repoRoot,
  'src/features/meetings/members/model/hooks/use-meeting-participants-adapter.ts',
);
const meetingSettingsDialogModelHookPath = path.resolve(
  repoRoot,
  'src/features/meetings/form/model/hooks/use-meeting-settings-dialog-model.ts',
);
const meetingUserRoleHookPath = path.resolve(
  repoRoot,
  'src/features/meetings/members/model/hooks/use-meeting-user-role.ts',
);
const dependenciesAdapterPath = path.resolve(
  repoRoot,
  'src/features/meetings/form/model/adapters/meeting-form-dialog-dependencies.adapter.ts',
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

describe('TASK-132 meetings forms/dialogs boundary contracts', () => {
  it('MeetingDialogs and MeetingForm stack avoid deep imports from other feature internals', () => {
    const forbiddenPattern = /from ['"]@\/features\/(?!meetings\b)[^'"]+\/(model|modules|ui|lib)\//;
    const files = [
      ...collectSourceFiles(meetingDialogsRoot),
      ...collectSourceFiles(meetingMembersRoot),
      ...collectSourceFiles(meetingFormRoot),
      ...collectSourceFiles(meetingFormShellRoot),
      meetingFormEntitiesHookPath,
      meetingSettingsDialogModelHookPath,
      meetingUserRoleHookPath,
      dependenciesAdapterPath,
    ];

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

  it('hooks consume cross-feature dependencies via local meetings adapter contract', () => {
    const participantsHookSource = fs.readFileSync(meetingParticipantsAdapterHookPath, 'utf8');
    const entitiesHookSource = fs.readFileSync(meetingFormEntitiesHookPath, 'utf8');
    const settingsDialogModelSource = fs.readFileSync(meetingSettingsDialogModelHookPath, 'utf8');
    const meetingUserRoleSource = fs.readFileSync(meetingUserRoleHookPath, 'utf8');
    const dependenciesAdapterSource = fs.readFileSync(dependenciesAdapterPath, 'utf8');

    expect(participantsHookSource).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(participantsHookSource).toContain("import { useListCompanyUsers } from '@/features/company';");
    expect(participantsHookSource).toContain("import { useProjectUsers } from '@/features/projects';");
    expect(participantsHookSource).not.toContain("from '@/features/auth/model/api/users/use-current-user';");
    expect(participantsHookSource).not.toContain("from '@/features/projects/model/api/use-project-users';");

    expect(entitiesHookSource).toContain(
      "from '../adapters/meeting-form-dialog-dependencies.adapter';",
    );
    expect(entitiesHookSource).not.toContain("from '@/features/projects/model/api/use-list-projects';");
    expect(entitiesHookSource).not.toContain("from '@/features/projects/model/api/use-project-users';");
    expect(entitiesHookSource).not.toContain("from '@/features/projects/model/types';");

    expect(settingsDialogModelSource).toContain(
      "from '../adapters/meeting-form-dialog-dependencies.adapter';",
    );
    expect(settingsDialogModelSource).not.toContain("from '@/features/projects/model/api/use-project-users';");

    expect(meetingUserRoleSource).toContain("from './use-meeting-participants';");
    expect(meetingUserRoleSource).not.toContain("from '../store/meeting-user-role.store';");

    expect(dependenciesAdapterSource).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(dependenciesAdapterSource).toContain("import { useListCompanyUsers } from '@/features/company';");
    expect(dependenciesAdapterSource).toContain(
      "import { useListProjects, useProjectUsers } from '@/features/projects';",
    );
    expect(dependenciesAdapterSource).not.toMatch(
      /from ['"]@\/features\/(auth|company|projects)\/(model|modules|ui|lib)\//,
    );
  });
});

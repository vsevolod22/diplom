import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../..');
const meetingsRoot = path.resolve(repoRoot, 'src/features/meetings');
const settingsDialogFile = path.resolve(
  repoRoot,
  'src/features/meetings/form/modules/MeetingDialogs/MeetingSettingsDialog.tsx',
);
const mobileCardFile = path.resolve(
  repoRoot,
  'src/features/meetings/list/modules/MeetingsCard/MobileMeetingCard.tsx',
);
const columnsFile = path.resolve(repoRoot, 'src/features/meetings/list/modules/MeetingsCard/createColumns.tsx');
const actionDialogsFile = path.resolve(
  repoRoot,
  'src/features/meetings/list/modules/MeetingsCard/MeetingActionDialogs.tsx',
);
const meetingQueryKeysFile = path.resolve(repoRoot, 'src/features/meetings/core/model/api/meeting-query-keys.ts');
const meetingsPublicApiFile = path.resolve(repoRoot, 'src/features/meetings/index.ts');
const meetingsLegacyRootFile = path.resolve(repoRoot, 'src/features/meetings/index.api.ts');
const meetingsLegacyModelIndexFile = path.resolve(repoRoot, 'src/features/meetings/model/index.ts');
const meetingQueryKeysShimFile = path.resolve(repoRoot, 'src/features/meetings/model/api/meeting-query-keys.ts');
const createMeetingApiFile = path.resolve(repoRoot, 'src/features/meetings/core/model/api/use-create-meeting.ts');
const createMeetingShimFile = path.resolve(repoRoot, 'src/features/meetings/model/api/use-create-meeting.ts');
const deleteMeetingApiFile = path.resolve(repoRoot, 'src/features/meetings/core/model/api/use-delete-meeting.ts');
const deleteMeetingShimFile = path.resolve(repoRoot, 'src/features/meetings/model/api/use-delete-meeting.ts');
const meetingSummaryApiFile = path.resolve(repoRoot, 'src/features/meetings/core/model/api/use-meeting-summary.ts');
const meetingSummaryShimFile = path.resolve(repoRoot, 'src/features/meetings/model/api/use-meeting-summary.ts');
const updateMeetingSummaryApiFile = path.resolve(
  repoRoot,
  'src/features/meetings/core/model/api/use-update-meeting-summary.ts',
);
const updateMeetingSummaryShimFile = path.resolve(
  repoRoot,
  'src/features/meetings/model/api/use-update-meeting-summary.ts',
);
const updateMeetingApiFile = path.resolve(repoRoot, 'src/features/meetings/core/model/api/use-update-meeting.ts');
const updateMeetingShimFile = path.resolve(repoRoot, 'src/features/meetings/model/api/use-update-meeting.ts');
const participantSuggestionsHookFile = path.resolve(
  repoRoot,
  'src/features/meetings/form/model/modules/meeting-form-participant-suggestions.ts',
);
const meetingSettingsDialogModelFile = path.resolve(
  repoRoot,
  'src/features/meetings/form/model/hooks/use-meeting-settings-dialog-model.ts',
);
const meetingUserRoleHookFile = path.resolve(
  repoRoot,
  'src/features/meetings/members/model/hooks/use-meeting-user-role.ts',
);

const collectMeetingsSourceFiles = (dir: string): string[] => {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const absolutePath = path.resolve(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectMeetingsSourceFiles(absolutePath));
      continue;
    }

    if (entry.isFile() && (absolutePath.endsWith('.ts') || absolutePath.endsWith('.tsx'))) {
      files.push(absolutePath);
    }
  }

  return files;
};

describe('TASK-078 meetings boundary contracts', () => {
  test('src/features/meetings/** does not import pages layer directly', () => {
    const forbiddenImportPattern = /from ['"]@\/pages\/[^'"]+['"]/;
    const meetingsFiles = collectMeetingsSourceFiles(meetingsRoot);

    const violations = meetingsFiles
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenImportPattern.test(line))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
  });

  test('meetings UI modules use local adapters for settings model and participants badge text', () => {
    const settingsSource = fs.readFileSync(settingsDialogFile, 'utf8');
    const mobileCardSource = fs.readFileSync(mobileCardFile, 'utf8');
    const columnsSource = fs.readFileSync(columnsFile, 'utf8');
    const actionDialogsSource = fs.readFileSync(actionDialogsFile, 'utf8');

    expect(settingsSource).toContain(
      "import { useMeetingSettingsDialogModel } from '../../model/hooks/use-meeting-settings-dialog-model';",
    );
    expect(settingsSource).not.toContain(
      "from '@/pages/dashboard/meeting/settings/model/hooks/use-meeting-settings-page-model'",
    );

    expect(actionDialogsSource).toContain("} from '@/features/meetings/members';");
    expect(actionDialogsSource).toContain('getParticipantsBadgeText,');
    expect(actionDialogsSource).not.toContain("from '@/pages/dashboard/meeting/view/model/constants'");

    expect(mobileCardSource).not.toContain("from '@/pages/dashboard/meeting/view/model/constants'");
    expect(columnsSource).not.toContain("from '@/pages/dashboard/meeting/view/model/constants'");
  });

  test('TASK-232 closes meetings deep imports to auth/projects internals', () => {
    const meetingQueryKeysSource = fs.readFileSync(meetingQueryKeysFile, 'utf8');
    const meetingsPublicApiSource = fs.readFileSync(meetingsPublicApiFile, 'utf8');
    const createMeetingSource = fs.readFileSync(createMeetingApiFile, 'utf8');
    const deleteMeetingSource = fs.readFileSync(deleteMeetingApiFile, 'utf8');
    const meetingSummarySource = fs.readFileSync(meetingSummaryApiFile, 'utf8');
    const updateMeetingSummarySource = fs.readFileSync(updateMeetingSummaryApiFile, 'utf8');
    const updateMeetingSource = fs.readFileSync(updateMeetingApiFile, 'utf8');
    const participantSuggestionsSource = fs.readFileSync(participantSuggestionsHookFile, 'utf8');
    const settingsDialogModelSource = fs.readFileSync(meetingSettingsDialogModelFile, 'utf8');
    const meetingUserRoleSource = fs.readFileSync(meetingUserRoleHookFile, 'utf8');

    expect(meetingQueryKeysSource).toContain(
      "const PROJECT_MEETINGS_PATH = '/api/v1/project/{project_id}/meeting/';",
    );
    expect(meetingQueryKeysSource).not.toContain("from '@/features/projects/model/api/project-query-keys';");
    expect(meetingQueryKeysSource).not.toContain("from '@/features/projects';");
    expect(meetingsPublicApiSource).toContain("from './core';");
    expect(fs.existsSync(meetingsLegacyRootFile)).toBe(false);
    expect(fs.existsSync(meetingsLegacyModelIndexFile)).toBe(false);
    expect(fs.existsSync(meetingQueryKeysShimFile)).toBe(false);

    expect(createMeetingSource).toContain(
      "import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';",
    );
    expect(createMeetingSource).toContain("from './meeting-query-keys';");
    expect(createMeetingSource).not.toContain("from '@/features/auth/model/api/utils/format-error';");
    expect(createMeetingSource).not.toContain("from '@/features/projects/model/api/project-query-keys';");
    expect(fs.existsSync(createMeetingShimFile)).toBe(false);

    expect(deleteMeetingSource).toContain(
      "import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';",
    );
    expect(deleteMeetingSource).toContain("from './meeting-query-keys';");
    expect(deleteMeetingSource).toContain("from '../modules/meeting-list';");
    expect(deleteMeetingSource).not.toContain("from '@/features/auth/model/api/utils/format-error';");
    expect(deleteMeetingSource).not.toContain("from '@/features/projects/model/api/project-query-keys';");
    expect(fs.existsSync(deleteMeetingShimFile)).toBe(false);

    expect(meetingSummarySource).toContain(
      "import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';",
    );
    expect(meetingSummarySource).toContain("from './meeting-query-keys';");
    expect(meetingSummarySource).not.toContain("from '@/features/auth/model/api/utils/format-error';");
    expect(fs.existsSync(meetingSummaryShimFile)).toBe(false);

    expect(updateMeetingSummarySource).toContain(
      "import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';",
    );
    expect(updateMeetingSummarySource).not.toContain("from '@/features/auth/model/api/utils/format-error';");
    expect(fs.existsSync(updateMeetingSummaryShimFile)).toBe(false);

    expect(updateMeetingSource).toContain(
      "import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';",
    );
    expect(updateMeetingSource).toContain("from './meeting-query-keys';");
    expect(updateMeetingSource).not.toContain("from '@/features/auth/model/api/utils/format-error';");
    expect(updateMeetingSource).not.toContain("from '@/features/projects/model/api/project-query-keys';");
    expect(fs.existsSync(updateMeetingShimFile)).toBe(false);

    expect(participantSuggestionsSource).toContain(
      "import type { MeetingFormProjectMember } from '../types/meeting-form-dialog-dependencies.types';",
    );
    expect(participantSuggestionsSource).not.toContain("from '@/features/projects/model/types';");

    expect(settingsDialogModelSource).toContain(
      "from '../adapters/meeting-form-dialog-dependencies.adapter';",
    );
    expect(settingsDialogModelSource).not.toContain(
      "from '@/features/projects/model/api/use-project-users';",
    );

    expect(meetingUserRoleSource).toContain("from '../modules/meeting-participants-state';");
    expect(meetingUserRoleSource).toContain("from './use-meeting-participants';");
    expect(meetingUserRoleSource).not.toContain("from '../store/meeting-user-role.store';");
  });
});

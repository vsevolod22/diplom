import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../../../');
const createColumnsFile = path.resolve(
  repoRoot,
  'src/features/meetings/list/modules/MeetingsCard/createColumns.tsx',
);
const createColumnsRegistryFile = path.resolve(
  repoRoot,
  'src/features/meetings/list/modules/MeetingsCard/createColumns.registry.tsx',
);
const meetingActionsCellFile = path.resolve(
  repoRoot,
  'src/features/meetings/list/modules/MeetingsCard/MeetingActionsCell.tsx',
);
const participantsCellFile = path.resolve(
  repoRoot,
  'src/features/meetings/list/modules/MeetingsCard/MeetingParticipantsCell.tsx',
);
const accessesCellFile = path.resolve(
  repoRoot,
  'src/features/meetings/list/modules/MeetingsCard/MeetingAccessesCell.tsx',
);
const mobileCardFile = path.resolve(
  repoRoot,
  'src/features/meetings/list/modules/MeetingsCard/MobileMeetingCard.tsx',
);
const dialogsFile = path.resolve(
  repoRoot,
  'src/features/meetings/list/modules/MeetingsCard/MeetingActionDialogs.tsx',
);

describe('TASK-079 meetings card decomposition', () => {
  test('desktop and mobile cards use shared action hook and shared dialogs component', () => {
    const createColumnsSource = fs.readFileSync(createColumnsFile, 'utf8');
    const createColumnsRegistrySource = fs.readFileSync(createColumnsRegistryFile, 'utf8');
    const meetingActionsCellSource = fs.readFileSync(meetingActionsCellFile, 'utf8');
    const mobileCardSource = fs.readFileSync(mobileCardFile, 'utf8');

    expect(createColumnsSource).toContain("import { buildColumnsRegistry } from './createColumns.registry';");
    expect(createColumnsRegistrySource).toContain(
      "import { MeetingActionsCell } from './MeetingActionsCell';",
    );
    expect(createColumnsRegistrySource).toContain(
      "import { MeetingParticipantsCell } from './MeetingParticipantsCell';",
    );
    expect(createColumnsRegistrySource).toContain(
      "import { MeetingAccessesCell } from './MeetingAccessesCell';",
    );
    expect(createColumnsRegistrySource).not.toContain('const MeetingActionsCell = (');
    expect(createColumnsRegistrySource).not.toContain('useMeetingCardActions({');
    expect(createColumnsRegistrySource).toContain('<MeetingActionsCell');

    expect(meetingActionsCellSource).toContain(
      "import { useMeetingCardActions } from '../../model/hooks/use-meeting-card-actions';",
    );
    expect(meetingActionsCellSource).toContain(
      "import { MeetingActionDialogs } from './MeetingActionDialogs';",
    );
    expect(meetingActionsCellSource).not.toContain("from '@/features/meetings/model/api/use-delete-meeting'");
    expect(meetingActionsCellSource).toContain('useMeetingCardActions({');
    expect(meetingActionsCellSource).toContain('<MeetingActionDialogs');

    expect(mobileCardSource).toContain(
      "import { useMeetingCardActions } from '../../model/hooks/use-meeting-card-actions';",
    );
    expect(mobileCardSource).toContain("import { MeetingActionDialogs } from './MeetingActionDialogs';");
    expect(mobileCardSource).not.toContain("from '@/features/meetings/model/api/use-delete-meeting'");
    expect(mobileCardSource).toContain('useMeetingCardActions({');
    expect(mobileCardSource).toContain('<MeetingActionDialogs');
  });

  test('participants/share dialogs and table cells stay centralized in meetings-card UI adapters', () => {
    const dialogsSource = fs.readFileSync(dialogsFile, 'utf8');
    const participantsCellSource = fs.readFileSync(participantsCellFile, 'utf8');
    const accessesCellSource = fs.readFileSync(accessesCellFile, 'utf8');

    expect(dialogsSource).toContain('import {');
    expect(dialogsSource).toContain('getParticipantsBadgeText,');
    expect(dialogsSource).toContain('MeetingParticipantsDialog');
    expect(dialogsSource).toContain("} from '@/features/meetings/members';");
    expect(dialogsSource).toContain("import { ShareMeetingDialog } from '@/features/share';");
    expect(dialogsSource).toContain('interface MeetingActionDialogsProps');
    expect(dialogsSource).toContain('<ShareMeetingDialog');
    expect(dialogsSource).toContain('<MeetingParticipantsDialog');

    expect(participantsCellSource).toContain('interface MeetingParticipantsCellProps');
    expect(participantsCellSource).toContain('<DropdownMenu');

    expect(accessesCellSource).toContain('interface MeetingAccessesCellProps');
    expect(accessesCellSource).toContain('<DropdownMenu');
  });
});

import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const dialogPath = path.resolve(
  repoRoot,
  'src/features/meetings/members/MeetingDialogs/MeetingParticipantsDialog.tsx',
);

describe('TASK-202 meetings targeted dialog refactor', () => {
  const source = fs.readFileSync(dialogPath, 'utf8');
  const loc = source.split('\n').length;
  const inlineTypePattern = /(?:^|\n)\s*(?:export\s+)?(?:type|interface)\s+/;
  const looseAnyPattern = new RegExp(['\\b', 'a', 'ny', '\\b'].join(''));
  const castAnyPattern = new RegExp(['as\\s+', 'a', 'ny'].join(''));

  test('keeps ParticipantsDialog under hard soft-limit without inline type declarations or loose casts', () => {
    expect(loc).toBeLessThanOrEqual(200);
    expect(source).not.toMatch(inlineTypePattern);
    expect(source).not.toMatch(looseAnyPattern);
    expect(source).not.toMatch(castAnyPattern);
  });

  test('preserves participants adapter and permission wiring after decomposition', () => {
    expect(source).toContain(
      "import { useMeetingParticipantsAdapter } from '../use-meeting-participants-adapter';",
    );
    expect(source).toContain('useMeetingParticipantsAdapter(meetingId, projectId, companyId, true);');
    expect(source).toContain('if (!canManageParticipants) {');
    expect(source).toContain("toast.info(t('meeting_dialogs.participants.forbidden_add'));");
    expect(source).toContain('showRemoveAction={canManageParticipants}');
  });

  test('uses extracted confirm dialog subcomponent without changing mobile/desktop shell contracts', () => {
    expect(source).toContain("from './MeetingParticipantsDeleteConfirmDialog';");
    expect(source).toContain('<MeetingParticipantsDeleteConfirmDialog');
    expect(source).toContain('if (isMobile) {');
    expect(source).toContain('<Drawer');
    expect(source).toContain('<Dialog');
  });
});

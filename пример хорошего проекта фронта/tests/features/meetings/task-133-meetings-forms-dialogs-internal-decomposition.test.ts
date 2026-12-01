import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');

const meetingParticipantsAdapterPath = path.resolve(
  repoRoot,
  'src/features/meetings/members/use-meeting-participants-adapter.ts',
);
const meetingParticipantsStateModulePath = path.resolve(
  repoRoot,
  'src/features/meetings/members/meeting-participants-state.ts',
);
const meetingFormEntitiesHookPath = path.resolve(
  repoRoot,
  'src/features/meetings/form/use-meeting-form-entities.ts',
);
const meetingFormEntitiesStateModulePath = path.resolve(
  repoRoot,
  'src/features/meetings/form/model/meeting-form-entities-state.ts',
);

describe('TASK-133 meetings forms/dialogs internal decomposition', () => {
  it('useMeetingParticipantsAdapter delegates query/search/access rules to model helper module', () => {
    const source = fs.readFileSync(meetingParticipantsAdapterPath, 'utf8');

    expect(source).toContain("from './meeting-participants-state';");
    expect(source).toContain('resolveMeetingGlobalElevatedAccess');
    expect(source).toContain('resolveCanManageMeetingParticipants');
    expect(source).toContain('buildMeetingParticipantSearchSuggestions');
    expect(source).toContain('isMeetingParticipantRemovalDisabled');

    expect(source).not.toContain('const normalizeQuery =');
    expect(source).not.toContain('const createMeetingParticipantsPredicate =');
    expect(source).not.toContain('const createMeetingQueriesPredicate =');
  });

  it('useMeetingFormEntities delegates project normalization/loading calculation to model helper module', () => {
    const source = fs.readFileSync(meetingFormEntitiesHookPath, 'utf8');

    expect(source).toContain("from './model/meeting-form-entities-state';");
    expect(source).toContain('toMeetingFormProjectOptions');
    expect(source).toContain('resolveSelectedMeetingProjectId');
    expect(source).toContain('resolveMeetingParticipantsLoading');

    expect(source).not.toContain('.map((project) => ({');
    expect(source).not.toContain('if (typeof watchedProjectId ===');
  });

  it('new helper modules export reusable meetings-form/dialog decomposition primitives', () => {
    const participantsModuleSource = fs.readFileSync(meetingParticipantsStateModulePath, 'utf8');
    const formEntitiesModuleSource = fs.readFileSync(meetingFormEntitiesStateModulePath, 'utf8');

    expect(participantsModuleSource).toContain('export const createMeetingParticipantsPredicate =');
    expect(participantsModuleSource).toContain('export const createMeetingQueriesPredicate =');
    expect(participantsModuleSource).toContain('export const resolveCanManageMeetingParticipants =');
    expect(participantsModuleSource).toContain(
      'export const buildMeetingParticipantSearchSuggestions =',
    );

    expect(formEntitiesModuleSource).toContain('export const toMeetingFormProjectOptions =');
    expect(formEntitiesModuleSource).toContain('export const resolveSelectedMeetingProjectId =');
    expect(formEntitiesModuleSource).toContain('export const resolveMeetingParticipantsLoading =');
  });
});

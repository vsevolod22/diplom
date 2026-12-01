import {
  resolveMeetingParticipantsLoading,
  resolveSelectedMeetingProjectId,
  toMeetingFormProjectOptions,
} from '@/features/meetings/form/model/meeting-form-entities-state';

describe('meeting-form-entities-state', () => {
  it('normalizes projects into options with non-empty ids', () => {
    expect(
      toMeetingFormProjectOptions([
        { id: 'project-1', title: 'Roadmap' },
        { id: ' project-2 ', title: '  Platform  ' },
        { id: '', title: 'Empty id' },
        { id: null, title: 'Null id' },
      ]),
    ).toEqual([
      { id: 'project-1', title: 'Roadmap' },
      { id: 'project-2', title: 'Platform' },
    ]);
  });

  it('normalizes selected project id to nullable value', () => {
    expect(resolveSelectedMeetingProjectId(' project-17 ')).toBe('project-17');
    expect(resolveSelectedMeetingProjectId('')).toBeNull();
    expect(resolveSelectedMeetingProjectId('   ')).toBeNull();
    expect(resolveSelectedMeetingProjectId(undefined)).toBeNull();
  });

  it('resolves participants loading with busy and project dependencies', () => {
    expect(
      resolveMeetingParticipantsLoading({
        includeParticipants: false,
        isBusy: true,
        ignoreBusyLoading: false,
        selectedProjectId: 'project-1',
        hasSelectedProject: false,
        isProjectsLoading: true,
        isProjectUsersLoading: true,
        isCompanyUsersLoading: true,
      }),
    ).toBe(false);

    expect(
      resolveMeetingParticipantsLoading({
        includeParticipants: true,
        isBusy: true,
        ignoreBusyLoading: false,
        selectedProjectId: null,
        hasSelectedProject: false,
        isProjectsLoading: false,
        isProjectUsersLoading: false,
        isCompanyUsersLoading: false,
      }),
    ).toBe(true);

    expect(
      resolveMeetingParticipantsLoading({
        includeParticipants: true,
        isBusy: true,
        ignoreBusyLoading: true,
        selectedProjectId: 'project-1',
        hasSelectedProject: false,
        isProjectsLoading: false,
        isProjectUsersLoading: false,
        isCompanyUsersLoading: false,
      }),
    ).toBe(true);

    expect(
      resolveMeetingParticipantsLoading({
        includeParticipants: true,
        isBusy: false,
        ignoreBusyLoading: true,
        selectedProjectId: 'project-1',
        hasSelectedProject: true,
        isProjectsLoading: false,
        isProjectUsersLoading: false,
        isCompanyUsersLoading: false,
      }),
    ).toBe(false);
  });
});

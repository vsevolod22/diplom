import {
  buildRecordingProjectSelection,
  canStartRecording,
  resolveSelectedProjectId,
} from '@/features/meetings/media/model/start-recording-modal-state';

describe('start-recording-modal state helpers', () => {
  const projects = [
    { id: 'p1', title: 'Project 1' },
    { id: 'p2', title: null },
  ];

  it('resolveSelectedProjectId keeps default only when it exists in options', () => {
    expect(resolveSelectedProjectId({ defaultProjectId: 'p2', projects })).toBe('p2');
    expect(resolveSelectedProjectId({ defaultProjectId: 'missing', projects })).toBeNull();
    expect(resolveSelectedProjectId({ defaultProjectId: null, projects })).toBeNull();
  });

  it('canStartRecording validates link, selection and in-flight state', () => {
    expect(
      canStartRecording({
        meetingLink: ' https://meet.test/123 ',
        selectedProjectId: 'p1',
        isCreatingMeeting: false,
      }),
    ).toBe(true);

    expect(
      canStartRecording({
        meetingLink: '   ',
        selectedProjectId: 'p1',
        isCreatingMeeting: false,
      }),
    ).toBe(false);

    expect(
      canStartRecording({
        meetingLink: 'https://meet.test/123',
        selectedProjectId: null,
        isCreatingMeeting: false,
      }),
    ).toBe(false);
  });

  it('buildRecordingProjectSelection maps selected id to id/title payload', () => {
    expect(buildRecordingProjectSelection(projects, 'p1')).toEqual({
      id: 'p1',
      title: 'Project 1',
    });

    expect(buildRecordingProjectSelection(projects, 'missing')).toEqual({
      id: null,
      title: null,
    });
  });
});

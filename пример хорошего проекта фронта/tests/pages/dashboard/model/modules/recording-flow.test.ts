import {
  buildCreateMeetingNavigationState,
  buildRecordingDraftPayload,
  resolveRecordingProject,
  resolveRecordingProjectTitle,
  type RecordingProjectOption,
} from '@/pages/dashboard/model/modules/recording-flow';

describe('dashboard recording-flow helpers', () => {
  const projectOptions: RecordingProjectOption[] = [
    { id: 'project-1', title: 'Project One' },
    { id: 'project-2', title: 'Project Two' },
  ];

  it('resolves project title from options by id', () => {
    expect(resolveRecordingProjectTitle('project-2', projectOptions)).toBe('Project Two');
    expect(resolveRecordingProjectTitle('missing', projectOptions)).toBeNull();
    expect(resolveRecordingProjectTitle(null, projectOptions)).toBeNull();
  });

  it('resolves recording project with fallback title', () => {
    expect(
      resolveRecordingProject(
        {
          id: 'project-1',
          title: null,
        },
        projectOptions,
      ),
    ).toEqual({
      id: 'project-1',
      title: 'Project One',
    });

    expect(
      resolveRecordingProject(
        {
          id: 'project-1',
          title: 'Preset Title',
        },
        projectOptions,
      ),
    ).toEqual({
      id: 'project-1',
      title: 'Preset Title',
    });
  });

  it('builds draft payload with translated defaults', () => {
    const payload = buildRecordingDraftPayload({
      meetingLink: '',
      startTime: new Date('2026-03-02T10:00:00.000Z'),
      project: { id: 'project-1', title: null },
      translate: (key) => `translated:${key}`,
    });

    expect(payload.title).toBe('translated:recording.draft_meeting');
    expect(payload.start_datetime).toBe('2026-03-02T10:00:00.000Z');
    expect(payload.project_id).toBe('project-1');
    expect(payload.project_title).toBe('translated:recording.draft_project');
    expect(payload.status).toBe('active');
    expect(payload.tags).toEqual(['draft']);
    expect(payload.members).toEqual([]);
    expect(payload.url.startsWith('https://autobrief.local/meetings/')).toBe(true);
  });

  it('keeps explicit meeting link and project title in draft payload', () => {
    const payload = buildRecordingDraftPayload({
      meetingLink: 'https://meet.example.com/abc',
      startTime: new Date('2026-03-02T10:00:00.000Z'),
      project: { id: 'project-2', title: 'Known Project' },
      translate: (key) => key,
    });

    expect(payload.url).toBe('https://meet.example.com/abc');
    expect(payload.project_title).toBe('Known Project');
  });

  it('builds create-meeting navigation state without transformations', () => {
    const state = buildCreateMeetingNavigationState({
      startDate: new Date('2026-03-02T10:00:00.000Z'),
      meetingUrl: 'https://meet.example.com/abc',
      meetingId: 'meeting-1',
      projectId: 'project-2',
      projectTitle: 'Project Two',
    });

    expect(state).toEqual({
      startDate: new Date('2026-03-02T10:00:00.000Z'),
      meetingUrl: 'https://meet.example.com/abc',
      meetingId: 'meeting-1',
      projectId: 'project-2',
      projectTitle: 'Project Two',
    });
  });
});

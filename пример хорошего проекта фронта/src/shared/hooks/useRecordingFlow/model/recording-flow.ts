export interface RecordingProject {
  id: string | null;
  title: string | null;
}

export interface RecordingProjectOption {
  id: string;
  title: string | null;
}

export interface RecordingDraftPayload {
  title: string;
  url: string;
  start_datetime: string;
  project_id: string | null;
  project_title: string;
  status: 'active';
  tags: string[];
  members: string[];
}

interface BuildRecordingDraftPayloadParams {
  meetingLink: string;
  startTime: Date;
  project: RecordingProject;
  translate: (key: string) => string;
}

export interface BuildCreateMeetingNavigationStateParams {
  startDate: Date | null;
  meetingUrl: string;
  meetingId: string | null;
  projectId: string | null;
  projectTitle: string | null;
}

export const resolveRecordingProjectTitle = (
  projectId: string | null,
  projectOptions: RecordingProjectOption[],
): string | null => {
  if (!projectId) {
    return null;
  }

  return projectOptions.find((project) => project.id === projectId)?.title ?? null;
};

export const resolveRecordingProject = (
  project: RecordingProject,
  projectOptions: RecordingProjectOption[],
): RecordingProject => ({
  id: project.id ?? null,
  title: project.title ?? resolveRecordingProjectTitle(project.id ?? null, projectOptions),
});

export const buildRecordingDraftPayload = ({
  meetingLink,
  startTime,
  project,
  translate,
}: BuildRecordingDraftPayloadParams): RecordingDraftPayload => ({
  title: translate('recording.draft_meeting'),
  url: meetingLink || `https://autobrief.local/meetings/${Date.now()}`,
  start_datetime: startTime.toISOString(),
  project_id: project.id,
  project_title: project.title ?? translate('recording.draft_project'),
  status: 'active',
  tags: ['draft'],
  members: [],
});

export const buildCreateMeetingNavigationState = ({
  startDate,
  meetingUrl,
  meetingId,
  projectId,
  projectTitle,
}: BuildCreateMeetingNavigationStateParams): BuildCreateMeetingNavigationStateParams => ({
  startDate,
  meetingUrl,
  meetingId,
  projectId,
  projectTitle,
});

import type { RecordingProjectOption } from './model/recording-flow';

export interface RecordingFlowOptions {
  projectOptions: RecordingProjectOption[];
  projectsLoading?: boolean;
}

export interface NavigateCreatePayload {
  startDate: Date | null;
  meetingUrl: string;
  meetingId: string | null;
  projectId: string | null;
  projectTitle: string | null;
}

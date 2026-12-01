import type { Participant } from '@/features/participants';
export interface MeetingRecordingChapter {
  id: string;
  label: string;
  timeInSeconds: number;
  description?: string;
}

export interface MeetingRecordingCaptionTrack {
  src: string;
  label: string;
  srclang: string;
  kind?: 'subtitles' | 'captions';
  default?: boolean;
}

export interface MeetingRecordingAsset {
  title: string;
  description?: string;
  durationLabel?: string;
  poster?: string;
  downloadUrl?: string;
  source: {
    src: string;
    type?: string;
  };
  chapters?: MeetingRecordingChapter[];
  captions?: MeetingRecordingCaptionTrack[];
}

export interface MeetingDetails {
  id: string;
  title: string;
  platform: string;
  participantsCount: number;
  datetime: string;
  project: string;
  projectId?: string | null;
  companyId?: string | null;
  duration: string;
  url?: string;
  participants: Participant[];
  recording?: MeetingRecordingAsset | null;
}

export interface MeetingSummaryItem {
  title: string;
  description: string;
}

export interface MeetingTodoItem {
  title: string;
  description: string;
}

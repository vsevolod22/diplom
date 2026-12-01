export interface MeetingParticipant {
  id: string;
  name: string | null;
  email: string | null;
  avatar: string | null;
}

export interface Meeting {
  id: string;
  title: string;
  role?: string | null;
  duration: string;
  project: string;
  projectId: string | null;
  companyId?: string | null;
  startDate: string | null;
  dateLabel: string;
  timeLabel: string;
  participants: MeetingParticipant[];
  accesses: string[];
  speakers: { name: string; image?: string }[];
}

export type MeetingsSortBy = 'created_at' | 'start_datetime' | 'duration';
export type MeetingsSortDir = 'asc' | 'desc';
export type MeetingsHeaderActionType = 'add' | 'all';
export type MeetingsCardClickAction = 'navigate' | 'settings' | 'custom';

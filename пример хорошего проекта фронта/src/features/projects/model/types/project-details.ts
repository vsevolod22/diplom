import type { Meeting as MeetingCardType } from '@/features/meetings';

export interface ProjectDetailsView {
  id: string;
  title: string;
  description: string;
  peopleCount: number;
  dateTime: string;
  meetings: MeetingCardType[];
}

export type ProjectMeetingsSortBy = 'created_at' | 'start_datetime' | 'duration';
export type ProjectMeetingsSortDir = 'asc' | 'desc';

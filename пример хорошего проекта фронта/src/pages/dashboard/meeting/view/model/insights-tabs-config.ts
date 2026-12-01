export interface MeetingInsightTab {
  value: 'summary' | 'transcript' | 'todo';
  label: string;
}

export const MEETING_INSIGHTS_TABS: MeetingInsightTab[] = [
  { value: 'summary', label: 'Summary' },
  { value: 'transcript', label: 'Transcript' },
  { value: 'todo', label: 'To-Do' },
];

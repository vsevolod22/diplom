import type { Meeting, MeetingsSortBy, MeetingsSortDir } from './MeetingsCard';

export type ColumnKey = 'title' | 'duration' | 'project' | 'date' | 'participants' | 'accesses' | 'actions';

export type ColumnsConfig = ColumnKey[];
export type SortableColumn = MeetingsSortBy;

export type ColumnsBuildOptions = {
  onOpenSettings?: (meetingId: string) => void;
  onOpenMeeting?: (meeting: Meeting) => void;
  sortState?: {
    sortBy: MeetingsSortBy;
    sortDir: MeetingsSortDir;
  };
  onSortChange?: (sortBy: SortableColumn) => void;
};

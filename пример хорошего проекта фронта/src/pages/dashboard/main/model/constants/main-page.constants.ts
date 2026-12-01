import type { MeetingsSortBy, MeetingsSortDir } from '@/features/meetings';

export const PROJECTS_PREVIEW_LIMIT = 4;
export const RECENT_MEETINGS_LIMIT = 4;

export const DEFAULT_MAIN_MEETINGS_SORT = {
  sortBy: 'created_at',
  sortDir: 'desc',
} as const satisfies {
  sortBy: MeetingsSortBy;
  sortDir: MeetingsSortDir;
};

export const MAIN_MEETINGS_BASE_QUERY = {
  time_days: 0,
  sep: '|',
  status: 'active',
  is_delete: false,
  limit: RECENT_MEETINGS_LIMIT,
} as const;

export const PROJECT_CARD_SKELETON_KEYS = [
  'main-project-skeleton-1',
  'main-project-skeleton-2',
  'main-project-skeleton-3',
  'main-project-skeleton-4',
] as const;

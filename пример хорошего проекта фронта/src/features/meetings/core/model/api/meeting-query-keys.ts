import type { QueryKey } from '@tanstack/react-query';
import {
  createGetQueryKey,
  extractPathParamFromQueryKey,
  isGetPathQueryKey,
  isLegacyPrefixedQueryKey,
} from '@/shared/api/query-key-utils';

const MEETING_LIST_PATH = '/api/v1/meeting/';
const MEETING_DETAIL_PATH = '/api/v1/meeting/{meeting_id}/';
const MEETING_SUMMARY_PATH = '/api/v1/meeting/{meeting_id}/summary/';
const PROJECT_MEETINGS_PATH = '/api/v1/project/{project_id}/meeting/';
const LEGACY_MEETINGS_LIST_PREFIX = 'meetings';
const LEGACY_PROJECT_MEETINGS_PREFIX = 'project-meetings';

const normalizeMeetingId = (meetingId?: string | null) =>
  typeof meetingId === 'string' ? meetingId : '';

const normalizeProjectId = (projectId?: string | null) => {
  if (typeof projectId !== 'string') {
    return null;
  }

  const normalized = projectId.trim();
  return normalized.length > 0 ? normalized : null;
};

export const meetingQueryKeys = {
  listBase: () => createGetQueryKey(MEETING_LIST_PATH),
  list: (query?: Record<string, unknown>) =>
    createGetQueryKey(
      MEETING_LIST_PATH,
      query
        ? {
            query,
          }
        : undefined,
    ),
  detail: (meetingId?: string | null) =>
    createGetQueryKey(MEETING_DETAIL_PATH, {
      path: {
        meeting_id: normalizeMeetingId(meetingId),
      },
    }),
  summary: (meetingId?: string | null) =>
    createGetQueryKey(MEETING_SUMMARY_PATH, {
      path: {
        meeting_id: normalizeMeetingId(meetingId),
      },
    }),
  legacyListBase: () => [LEGACY_MEETINGS_LIST_PREFIX] as const,
};

export const isMeetingListQueryKey = (queryKey: QueryKey): boolean => {
  if (isLegacyPrefixedQueryKey(queryKey, LEGACY_MEETINGS_LIST_PREFIX)) {
    return true;
  }

  return isGetPathQueryKey(queryKey, MEETING_LIST_PATH);
};

export const isMeetingDetailQueryKey = (queryKey: QueryKey, meetingId?: string | null): boolean => {
  if (!isGetPathQueryKey(queryKey, MEETING_DETAIL_PATH)) {
    return false;
  }

  const normalizedMeetingId = meetingId?.trim();
  if (!normalizedMeetingId) {
    return true;
  }

  return extractPathParamFromQueryKey(queryKey, 'meeting_id') === normalizedMeetingId;
};

const extractProjectIdFromQueryKey = (queryKey: QueryKey): string | null => {
  if (isLegacyPrefixedQueryKey(queryKey, LEGACY_PROJECT_MEETINGS_PREFIX)) {
    const projectIdCandidate = queryKey[1];
    if (typeof projectIdCandidate !== 'string') {
      return null;
    }

    return normalizeProjectId(projectIdCandidate);
  }

  return extractPathParamFromQueryKey(queryKey, 'project_id');
};

export const isProjectMeetingsQueryKey = (queryKey: QueryKey, projectId?: string | null): boolean => {
  const normalizedProjectId = normalizeProjectId(projectId);

  if (isLegacyPrefixedQueryKey(queryKey, LEGACY_PROJECT_MEETINGS_PREFIX)) {
    if (!normalizedProjectId) {
      return true;
    }

    return extractProjectIdFromQueryKey(queryKey) === normalizedProjectId;
  }

  if (!isGetPathQueryKey(queryKey, PROJECT_MEETINGS_PATH)) {
    return false;
  }

  if (!normalizedProjectId) {
    return true;
  }

  return extractProjectIdFromQueryKey(queryKey) === normalizedProjectId;
};

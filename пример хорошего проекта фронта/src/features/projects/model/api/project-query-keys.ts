import type { QueryKey } from '@tanstack/react-query';
import {
  projectMembersGetProjectUsersApiV1ProjectUserProjectIdQueryKey,
  projectMeetingsGetProjectMeetingsApiV1ProjectProjectIdMeetingQueryKey,
  projectsGetListProjectsApiV1ProjectQueryKey,
  projectsGetOneProjectApiV1ProjectProjectIdQueryKey,
} from '@/shared/api/kubb';
import type {
  ProjectMeetingsGetProjectMeetingsApiV1ProjectProjectIdMeetingQueryParams,
  ProjectStatus,
} from '@/shared/api/kubb/types';
import {
  createGetQueryKey,
  extractPathParamFromQueryKey,
  isGetPathQueryKey,
  isLegacyPrefixedQueryKey,
} from '@/shared/api/query-key-utils';

export interface ProjectListQueryParams {
  page?: number;
  page_size?: number;
  q?: string;
  status?: ProjectStatus;
}

const normalizeProjectId = (projectId?: string | null) =>
  typeof projectId === 'string' ? projectId : '';

const PROJECT_LIST_PATH = '/api/v1/project/';
const PROJECT_DETAIL_PATH = '/api/v1/project/{project_id}/';
const PROJECT_USERS_PATH = '/api/v1/project-user/{project_id}/';
const PROJECT_MEETINGS_PATH = '/api/v1/project/{project_id}/meeting/';
const LEGACY_PROJECT_MEETINGS_PREFIX = 'project-meetings';

export const projectQueryKeys = {
  listBase: () => projectsGetListProjectsApiV1ProjectQueryKey(),
  list: (params: ProjectListQueryParams = {}) =>
    createGetQueryKey(PROJECT_LIST_PATH, {
      query: {
        page: params.page,
        page_size: params.page_size,
        q: params.q,
        status: params.status,
      },
    }),
  detail: (projectId?: string | null) =>
    projectsGetOneProjectApiV1ProjectProjectIdQueryKey({
      project_id: normalizeProjectId(projectId),
    }),
  usersBase: () => createGetQueryKey(PROJECT_USERS_PATH),
  users: (projectId?: string | null, searchQuery?: string) =>
    projectMembersGetProjectUsersApiV1ProjectUserProjectIdQueryKey(
      {
        project_id: normalizeProjectId(projectId),
      },
      {
        q: searchQuery,
      },
    ),
  meetingsPath: (
    projectId?: string | null,
    query?: ProjectMeetingsGetProjectMeetingsApiV1ProjectProjectIdMeetingQueryParams,
  ) =>
    projectMeetingsGetProjectMeetingsApiV1ProjectProjectIdMeetingQueryKey(
      {
        project_id: normalizeProjectId(projectId),
      },
      query,
    ),
  meetingsLegacyBase: () => [LEGACY_PROJECT_MEETINGS_PREFIX] as const,
  meetingsLegacy: (projectId?: string | null) =>
    [LEGACY_PROJECT_MEETINGS_PREFIX, normalizeProjectId(projectId)] as const,
};

export const extractProjectIdFromQueryKey = (queryKey: QueryKey): string | null => {
  if (isLegacyPrefixedQueryKey(queryKey, LEGACY_PROJECT_MEETINGS_PREFIX)) {
    const projectIdCandidate = queryKey[1];
    if (typeof projectIdCandidate !== 'string') {
      return null;
    }

    const normalizedProjectId = projectIdCandidate.trim();
    return normalizedProjectId.length > 0 ? normalizedProjectId : null;
  }

  return extractPathParamFromQueryKey(queryKey, 'project_id');
};

export const isProjectUsersQueryKey = (queryKey: QueryKey, projectId?: string | null): boolean => {
  if (!isGetPathQueryKey(queryKey, PROJECT_USERS_PATH)) {
    return false;
  }

  const normalizedProjectId = projectId?.trim();
  if (!normalizedProjectId) {
    return true;
  }

  return extractProjectIdFromQueryKey(queryKey) === normalizedProjectId;
};

export const isProjectMeetingsQueryKey = (queryKey: QueryKey, projectId?: string | null): boolean => {
  const normalizedProjectId = projectId?.trim();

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

import { useMemo } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';

import { getMeetingItems, getMeetingsNextCursor, mapMeeting } from '@/features/meetings';
import { projectMeetingsGetProjectMeetingsApiV1ProjectProjectIdMeeting } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { parseApiError } from '@/shared/api/parse-api-error';

import { formatErrorMessage } from '../api/format-project-error';
import { projectQueryKeys } from '../api/project-query-keys';
import type { ProjectMeetingsSortBy, ProjectMeetingsSortDir } from '../types/project-details';

interface UseProjectMeetingsQueryOptions {
  sortBy: ProjectMeetingsSortBy;
  sortDir: ProjectMeetingsSortDir;
  limit: number;
}

export const useProjectMeetingsQuery = (
  projectId: string | undefined,
  { sortBy, sortDir, limit }: UseProjectMeetingsQueryOptions,
) => {
  const meetingsQuery = useInfiniteQuery({
    queryKey: projectQueryKeys.meetingsPath(projectId, {
      limit,
      sort_by: sortBy,
      sort_dir: sortDir,
    }),
    initialPageParam: '',
    enabled: Boolean(projectId),
    placeholderData: (previousData) => previousData,
    queryFn: async ({ pageParam, signal }) => {
      const cursor = typeof pageParam === 'string' && pageParam.length > 0 ? pageParam : undefined;
      const response = await projectMeetingsGetProjectMeetingsApiV1ProjectProjectIdMeeting(
        {
          project_id: projectId ?? '',
          params: {
            limit,
            sort_by: sortBy,
            sort_dir: sortDir,
            ...(cursor ? { cursor } : {}),
          },
        },
        {
          ...kubbAuthClientConfig,
          signal,
        },
      );

      return response.data ?? [];
    },
    getNextPageParam: (lastPage) => getMeetingsNextCursor(lastPage),
  });

  const meetings = useMemo(() => {
    if (!projectId) {
      return [];
    }

    const pages = meetingsQuery.data?.pages ?? [];
    const list = pages.flatMap((page) => getMeetingItems(page));
    return list.map(mapMeeting);
  }, [meetingsQuery.data, projectId]);

  return {
    meetings,
    isMeetingsLoading: meetingsQuery.isLoading && meetings.length === 0,
    isMeetingsRefreshing: meetingsQuery.isFetching && meetings.length > 0,
    isMeetingsError: meetingsQuery.isError,
    meetingsErrorMessage: meetingsQuery.isError
      ? formatErrorMessage(parseApiError(meetingsQuery.error).detail)
      : undefined,
    refetchMeetings: meetingsQuery.refetch,
    hasNextMeetingsPage: meetingsQuery.hasNextPage,
    isFetchingNextMeetingsPage: meetingsQuery.isFetchingNextPage,
    fetchNextMeetingsPage: meetingsQuery.fetchNextPage,
  };
};

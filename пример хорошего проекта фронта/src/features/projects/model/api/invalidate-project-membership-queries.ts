import { isMeetingListQueryKey, isProjectMeetingsQueryKey } from '@/features/meetings/core';
import type { QueryClient } from '@tanstack/react-query';
import { isProjectUsersQueryKey, projectQueryKeys } from './project-query-keys';

interface InvalidateProjectMembershipQueriesParams {
  projectId?: string | null;
}

/**
 * Обновляет все запросы, зависящие от состава участников проекта и их прав.
 */
export const invalidateProjectMembershipQueries = async (
  queryClient: QueryClient,
  { projectId }: InvalidateProjectMembershipQueriesParams,
) => {
  await Promise.all([
    queryClient.invalidateQueries({
      predicate: (query) => isProjectUsersQueryKey(query.queryKey, projectId),
      refetchType: 'all',
    }),
    queryClient.invalidateQueries({
      queryKey: projectQueryKeys.detail(projectId),
      refetchType: 'all',
    }),
    queryClient.invalidateQueries({
      queryKey: projectQueryKeys.listBase(),
      refetchType: 'all',
    }),
    queryClient.invalidateQueries({
      predicate: (query) => isProjectMeetingsQueryKey(query.queryKey, projectId),
      refetchType: 'all',
    }),
    queryClient.invalidateQueries({
      predicate: (query) => isMeetingListQueryKey(query.queryKey),
      refetchType: 'all',
    }),
  ]);
};

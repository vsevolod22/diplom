import { formatErrorMessage } from './format-project-error';
import { useProjectMembersGetProjectUsersApiV1ProjectUserProjectId } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { parseApiError } from '@/shared/api/parse-api-error';
import type { ProjectUserDataDTO } from '@/shared/api/kubb/types';

/**
 * Загружает участников проекта с поиском и внешним флагом включения запроса.
 * @param projectId ID проекта для загрузки участников.
 * @param searchQuery Поисковая строка по участникам.
 * @param enabled Включает или отключает запрос.
 * @returns Список участников, флаги загрузки/ошибки и `refetch`.
 */
export function useProjectUsers(projectId?: string, searchQuery?: string, enabled = true) {
  const query = useProjectMembersGetProjectUsersApiV1ProjectUserProjectId(
    {
      project_id: projectId ?? '',
      params: {
        q: searchQuery,
      },
    },
    {
      client: kubbAuthClientConfig,
      query: {
        enabled: Boolean(projectId) && enabled,
        select: (response): ProjectUserDataDTO[] => response.data,
      },
    },
  );

  const errorMessage = query.isError ? formatErrorMessage(parseApiError(query.error).detail) : undefined;

  return {
    users: query.data ?? [],
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isSuccess: query.isSuccess,
    isError: query.isError,
    hasResolvedUsers: query.data !== undefined,
    errorMessage,
    refetch: query.refetch,
  };
}

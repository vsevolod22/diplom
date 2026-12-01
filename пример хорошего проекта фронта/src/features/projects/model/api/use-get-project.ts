import { formatErrorMessage } from './format-project-error';
import { useProjectsGetOneProjectApiV1ProjectProjectId } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { parseApiError } from '@/shared/api/parse-api-error';
import type { ProjectDTO } from '@/shared/api/kubb/types';

/**
 * Загружает проект по идентификатору и возвращает состояние запроса.
 * @param projectId ID проекта для запроса.
 * @returns Проект, флаги загрузки/ошибки и `refetch`.
 */
export function useGetProject(projectId?: string) {
  const query = useProjectsGetOneProjectApiV1ProjectProjectId(
    {
      project_id: projectId ?? '',
    },
    {
      client: kubbAuthClientConfig,
      query: {
        enabled: Boolean(projectId),
        select: (response): ProjectDTO => response.data,
      },
    },
  );

  const errorMessage = query.isError ? formatErrorMessage(parseApiError(query.error).detail) : undefined;

  return {
    project: query.data,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isSuccess: query.isSuccess,
    isError: query.isError,
    errorMessage,
    refetch: query.refetch,
  };
}

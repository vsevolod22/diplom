import type { ProjectDTO, ProjectStatus } from '@/shared/api/kubb/types';
import { formatErrorMessage } from './format-project-error';
import { useProjectsGetListProjectsApiV1Project } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { parseApiError } from '@/shared/api/parse-api-error';
import type { ProjectsGetListProjectsApiV1ProjectQueryParams } from '@/shared/api/kubb/types';

interface UseListProjectsParams {
  page?: number;
  page_size?: number;
  q?: string;
  status?: ProjectStatus;
}

/**
 * Загружает список проектов с фильтрами поиска, статуса и пагинации.
 * @param params Параметры фильтрации и пагинации.
 * @returns Список проектов, флаги загрузки/ошибки и `refetch`.
 */
export function useListProjects(params?: UseListProjectsParams) {
  const queryParams = {
    page: params?.page,
    page_size: params?.page_size,
    q: params?.q,
    status: params?.status,
  };
  const query = useProjectsGetListProjectsApiV1Project(
    {
      params: queryParams as ProjectsGetListProjectsApiV1ProjectQueryParams,
    },
    {
      client: kubbAuthClientConfig,
      query: {
        placeholderData: (previousData) => previousData,
        select: (response): ProjectDTO[] => response.data,
      },
    },
  );

  // Формирует человекочитаемую ошибку только при неуспешном запросе.
  const errorMessage = query.isError ? formatErrorMessage(parseApiError(query.error).detail) : undefined;

  return {
    projects: query.data ?? [],
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isSuccess: query.isSuccess,
    isError: query.isError,
    hasResolvedProjects: query.data !== undefined,
    errorMessage,
    refetch: query.refetch,
  };
}

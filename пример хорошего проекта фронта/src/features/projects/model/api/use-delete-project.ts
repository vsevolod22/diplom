import { formatErrorMessage } from './format-project-error';
import { useProjectsDeleteProjectApiV1ProjectProjectId } from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import { getParsedErrorDetail, parseApiError } from '@/shared/api/parse-api-error';
import { isMeetingDetailQueryKey, isMeetingListQueryKey } from '@/features/meetings';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { isProjectMeetingsQueryKey, projectQueryKeys } from './project-query-keys';
import type { ProjectDTO } from '@/shared/api/kubb/types';
import type { ResponseConfig } from '@/shared/api/request-client';

/**
 * Удаляет проект и инвалидирует список проектов и связанные встречи.
 * @returns Хендлеры удаления, флаги статуса, ошибку и данные ответа.
 */
export function useDeleteProject() {
  const queryClient = useQueryClient();
  const { t } = useTranslation('project');

  const mutation = useProjectsDeleteProjectApiV1ProjectProjectId({
    ...kubbAuthHookClientOptions,
    mutation: {
      onSuccess(_data, variables) {
        const deletedProjectId = variables?.project_id ?? null;

        queryClient.setQueriesData(
          {
            queryKey: projectQueryKeys.listBase(),
          },
          (previousResponse: ResponseConfig<ProjectDTO[]> | undefined) => {
            if (!previousResponse || !Array.isArray(previousResponse.data)) {
              return previousResponse;
            }

            return {
              ...previousResponse,
              data: previousResponse.data.filter((project) => project.id !== deletedProjectId),
            };
          },
        );

        if (deletedProjectId) {
          queryClient.removeQueries({
            queryKey: projectQueryKeys.detail(deletedProjectId),
            exact: true,
          });
        }

        queryClient.invalidateQueries({
          queryKey: projectQueryKeys.listBase(),
        });

        queryClient.invalidateQueries({
          predicate: (query) => {
            const key = query.queryKey;
            if (isMeetingListQueryKey(key)) {
              return true;
            }

            if (isMeetingDetailQueryKey(key)) {
              return true;
            }

            return isProjectMeetingsQueryKey(key, deletedProjectId);
          },
        });
      },
      onError(error) {
        const parsedError = parseApiError(error);
        if (typeof parsedError.status === 'number' && parsedError.status < 400) {
          return;
        }

        console.error('❌ Project deletion error:', error);
        const message = formatErrorMessage(parsedError.detail) ?? t('errors.delete_project');
        toast.error(message);
      },
    },
  });

  // Запускает удаление проекта по его идентификатору.
  const deleteProject = (projectId: string) => {
    mutation.mutate({ project_id: projectId });
  };

  // Возвращает промис удаления для сценариев с `await`.
  const deleteProjectAsync = (projectId: string) => mutation.mutateAsync({ project_id: projectId });

  const errorMessage = mutation.isError
    ? formatErrorMessage(getParsedErrorDetail(mutation.error))
    : undefined;

  return {
    deleteProject,
    deleteProjectAsync,
    isPending: mutation.isPending,
    isSuccess: mutation.isSuccess,
    isError: mutation.isError,
    errorMessage,
    data: mutation.data?.data,
  };
}

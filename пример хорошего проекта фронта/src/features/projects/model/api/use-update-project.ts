import { formatErrorMessage } from './format-project-error';
import { useProjectsUpdateProjectApiV1ProjectProjectId } from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import { getParsedErrorDetail } from '@/shared/api/parse-api-error';
import type { ProjectUpdateDTO } from '@/shared/api/kubb/types';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { projectQueryKeys } from './project-query-keys';
import type { ProjectDTO } from '@/shared/api/kubb/types';
import type { ResponseConfig } from '@/shared/api/request-client';

/**
 * Обновляет проект и синхронизирует кэш деталей и списка проектов.
 * @returns Хендлер `updateProject`, флаги статуса, ошибку и данные ответа.
 */
export function useUpdateProject() {
  const queryClient = useQueryClient();
  const { t } = useTranslation('project');

  const mutation = useProjectsUpdateProjectApiV1ProjectProjectId({
    ...kubbAuthHookClientOptions,
    mutation: {
      onSuccess(response, variables) {
        const updatedProject = response.data;

        queryClient.setQueryData<ResponseConfig<ProjectDTO>>(
          projectQueryKeys.detail(variables.project_id),
          response,
        );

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
              data: previousResponse.data.map((project) =>
                project.id === updatedProject.id ? { ...project, ...updatedProject } : project,
              ),
            };
          },
        );

        queryClient.invalidateQueries({
          queryKey: projectQueryKeys.listBase(),
        });
      },
      onError(error) {
        console.error('❌ Project update error:', error);
        const message = formatErrorMessage(getParsedErrorDetail(error)) ?? t('errors.update_project');
        toast.error(message);
      },
    },
  });

  // Отправляет обновлённые поля проекта в API.
  const updateProject = (
    projectId: string,
    data: ProjectUpdateDTO,
    options?: Parameters<typeof mutation.mutate>[1],
  ) => {
    mutation.mutate({ project_id: projectId, data }, options);
  };

  const updateProjectAsync = (projectId: string, data: ProjectUpdateDTO) => {
    return mutation.mutateAsync({ project_id: projectId, data });
  };

  const errorMessage = mutation.isError
    ? formatErrorMessage(getParsedErrorDetail(mutation.error))
    : undefined;

  return {
    updateProject,
    updateProjectAsync,
    isPending: mutation.isPending,
    isSuccess: mutation.isSuccess,
    isError: mutation.isError,
    errorMessage,
    data: mutation.data?.data,
  };
}

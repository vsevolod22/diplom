import { formatErrorMessage } from './format-project-error';
import { useProjectsCreateProjectApiV1Project } from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import { getParsedErrorDetail } from '@/shared/api/parse-api-error';
import type { ProjectCreateDTO } from '@/shared/api/kubb/types';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { projectQueryKeys } from './project-query-keys';

/**
 * Создаёт проект и обновляет кэш списка проектов после успешного ответа.
 * @returns Хендлер `createProject`, флаги статуса, ошибку, данные ответа и `reset` мутации.
 */
export function useCreateProject() {
  const queryClient = useQueryClient();
  const { t } = useTranslation('project');

  const mutation = useProjectsCreateProjectApiV1Project({
    ...kubbAuthHookClientOptions,
    mutation: {
      onSuccess() {
        queryClient.invalidateQueries({
          queryKey: projectQueryKeys.listBase(),
        });
      },
      onError(error) {
        console.error('❌ Project creation error:', error);
        const message = formatErrorMessage(getParsedErrorDetail(error)) ?? t('errors.create_project');
        toast.error(message);
      },
    },
  });

  // Отправляет payload создания проекта в API.
  const createProject = (data: ProjectCreateDTO) => {
    mutation.mutate({ data });
  };

  const errorMessage = mutation.isError
    ? formatErrorMessage(getParsedErrorDetail(mutation.error))
    : undefined;

  return {
    createProject,
    isPending: mutation.isPending,
    isSuccess: mutation.isSuccess,
    isError: mutation.isError,
    errorMessage,
    data: mutation.data?.data,
    reset: mutation.reset,
  };
}

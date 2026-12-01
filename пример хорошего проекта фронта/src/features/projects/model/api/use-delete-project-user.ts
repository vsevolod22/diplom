import { formatErrorMessage } from './format-project-error';
import { useProjectMembersDeleteProjectUserApiV1ProjectUserProjectIdUserId } from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import { getParsedErrorDetail } from '@/shared/api/parse-api-error';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateProjectMembershipQueries } from './invalidate-project-membership-queries';

/**
 * Удаляет пользователя из проекта и обновляет кэш участников и деталей проекта.
 * @returns Синхронный и async-хендлеры удаления, флаги статуса, ошибку и данные ответа.
 */
export function useDeleteProjectUser() {
  const queryClient = useQueryClient();
  const mutation = useProjectMembersDeleteProjectUserApiV1ProjectUserProjectIdUserId({
    ...kubbAuthHookClientOptions,
    mutation: {
      async onSuccess(_data, variables) {
        await invalidateProjectMembershipQueries(queryClient, {
          projectId: variables.project_id,
        });
      },
      onError(error) {
        console.error('❌ Error removing user from project:', error);
      },
    },
  });

  // Запускает удаление пользователя из выбранного проекта.
  const deleteProjectUser = (projectId: string, userId: string) => {
    mutation.mutate({ project_id: projectId, user_id: userId });
  };

  // Возвращает промис удаления для сценариев, где нужен `await`.
  const deleteProjectUserAsync = (projectId: string, userId: string) => {
    return mutation.mutateAsync({ project_id: projectId, user_id: userId });
  };

  const errorMessage = mutation.isError
    ? formatErrorMessage(getParsedErrorDetail(mutation.error))
    : undefined;

  return {
    deleteProjectUser,
    deleteProjectUserAsync,
    isPending: mutation.isPending,
    isSuccess: mutation.isSuccess,
    isError: mutation.isError,
    errorMessage,
    data: mutation.data?.data,
  };
}

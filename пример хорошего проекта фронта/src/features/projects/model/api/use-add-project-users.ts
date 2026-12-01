import { formatErrorMessage } from './format-project-error';
import { useProjectMembersAddProjectUsersApiV1ProjectUserProjectIdAddUsers } from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import { getParsedErrorDetail } from '@/shared/api/parse-api-error';
import type { ProjectUserDTO } from '@/shared/api/kubb/types';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { invalidateProjectMembershipQueries } from './invalidate-project-membership-queries';

/**
 * Добавляет выбранных пользователей в проект и сбрасывает связанные react-query кэши.
 * @returns Хендлер `addProjectUsers`, флаги статуса мутации, ошибку и данные ответа.
 */
export function useAddProjectUsers() {
  const queryClient = useQueryClient();
  const { t } = useTranslation('project');
  const mutation = useProjectMembersAddProjectUsersApiV1ProjectUserProjectIdAddUsers({
    ...kubbAuthHookClientOptions,
    mutation: {
      async onSuccess(_data, variables) {
        await invalidateProjectMembershipQueries(queryClient, {
          projectId: variables.project_id,
        });
      },
      onError(error) {
        console.error('❌ Error adding users to project:', error);
        const message = formatErrorMessage(getParsedErrorDetail(error)) ?? t('errors.add_users');
        toast.error(message);
      },
    },
  });

  // Запускает добавление списка пользователей в указанный проект.
  const addProjectUsers = (projectId: string, userIds: string[]) => {
    mutation.mutate({
      project_id: projectId,
      data: userIds,
    });
  };

  const errorMessage = mutation.isError
    ? formatErrorMessage(getParsedErrorDetail(mutation.error))
    : undefined;

  return {
    addProjectUsers,
    isPending: mutation.isPending,
    isSuccess: mutation.isSuccess,
    isError: mutation.isError,
    errorMessage,
    data: mutation.data?.data as ProjectUserDTO[] | undefined,
  };
}

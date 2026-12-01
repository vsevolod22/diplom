import { formatErrorMessage } from './format-project-error';
import { useProjectMembersPatchProjectUserApiV1ProjectUserProjectIdUserIdRole } from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import { getParsedErrorDetail } from '@/shared/api/parse-api-error';
import type { ProjectUserDTO, ProjectUserRolePatchDTO } from '@/shared/api/kubb/types';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { invalidateProjectMembershipQueries } from './invalidate-project-membership-queries';

/**
 * Обновляет роль участника проекта и инвалидирует связанные кэши.
 * @returns Хендлер `updateUserRole`, флаги статуса, ошибку и данные ответа.
 */
export function useUpdateProjectUserRole() {
  const queryClient = useQueryClient();
  const { t } = useTranslation('project');
  const mutation = useProjectMembersPatchProjectUserApiV1ProjectUserProjectIdUserIdRole({
    ...kubbAuthHookClientOptions,
    mutation: {
      async onSuccess(_data, variables) {
        await invalidateProjectMembershipQueries(queryClient, {
          projectId: variables.project_id,
        });
      },
      onError(error) {
        console.error('❌ Error updating user role:', error);
        const message = formatErrorMessage(getParsedErrorDetail(error)) ?? t('errors.update_role');
        toast.error(message);
      },
    },
  });

  // Отправляет новую роль для выбранного участника проекта.
  const updateUserRole = (projectId: string, userId: string, role: ProjectUserRolePatchDTO) => {
    mutation.mutate({ project_id: projectId, user_id: userId, data: role });
  };

  const errorMessage = mutation.isError ? formatErrorMessage(getParsedErrorDetail(mutation.error)) : undefined;

  return {
    updateUserRole,
    isPending: mutation.isPending,
    isSuccess: mutation.isSuccess,
    isError: mutation.isError,
    errorMessage,
    data: mutation.data?.data as ProjectUserDTO | undefined,
  };
}

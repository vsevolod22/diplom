import { useNotificationsClearGroupApiV1NotificationsClearGroupGroup } from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import type { NotificationsClearGroupApiV1NotificationsClearGroupGroupPathParams } from '@/shared/api/kubb/types';

export type NotificationClearGroup =
  NotificationsClearGroupApiV1NotificationsClearGroupGroupPathParams['group'];

export const useClearNotificationsGroup = () => {
  const mutation = useNotificationsClearGroupApiV1NotificationsClearGroupGroup(
    kubbAuthHookClientOptions,
  );

  const clearNotificationsGroupAsync = async (group: NotificationClearGroup) => {
    const response = await mutation.mutateAsync({ group });

    return response.data;
  };

  return {
    clearNotificationsGroupAsync,
    isPending: mutation.isPending,
    isError: mutation.isError,
    error: mutation.error,
  };
};

import { useNotificationsClearAllApiV1NotificationsClearAll } from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';

export const useClearAllNotifications = () => {
  const mutation = useNotificationsClearAllApiV1NotificationsClearAll(kubbAuthHookClientOptions);

  const clearAllNotificationsAsync = async () => {
    const response = await mutation.mutateAsync();

    return response.data;
  };

  return {
    clearAllNotificationsAsync,
    isPending: mutation.isPending,
    isError: mutation.isError,
    error: mutation.error,
  };
};

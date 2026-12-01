import { useNotificationsArchiveNotificationApiV1NotificationsNotificationId } from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';

export const useArchiveNotification = () => {
  const mutation = useNotificationsArchiveNotificationApiV1NotificationsNotificationId(
    kubbAuthHookClientOptions,
  );

  const archiveNotificationAsync = async (notificationId: string) => {
    const response = await mutation.mutateAsync({ notification_id: notificationId });

    return response.data;
  };

  return {
    archiveNotificationAsync,
    isPending: mutation.isPending,
    isError: mutation.isError,
    error: mutation.error,
  };
};

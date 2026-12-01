import { useNotificationsMarkReadApiV1NotificationsNotificationIdRead } from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';

export const useMarkNotificationRead = () => {
  const mutation = useNotificationsMarkReadApiV1NotificationsNotificationIdRead(
    kubbAuthHookClientOptions,
  );

  const markNotificationReadAsync = async (notificationId: string) => {
    const response = await mutation.mutateAsync({ notification_id: notificationId });

    return response.data;
  };

  return {
    markNotificationReadAsync,
    isPending: mutation.isPending,
    isError: mutation.isError,
    error: mutation.error,
  };
};

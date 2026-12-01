import { useNotificationsMarkAckApiV1NotificationsNotificationIdAck } from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';

export const useMarkNotificationAck = () => {
  const mutation = useNotificationsMarkAckApiV1NotificationsNotificationIdAck(
    kubbAuthHookClientOptions,
  );

  const markNotificationAckAsync = async (notificationId: string) => {
    const response = await mutation.mutateAsync({ notification_id: notificationId });

    return response.data;
  };

  return {
    markNotificationAckAsync,
    isPending: mutation.isPending,
    isError: mutation.isError,
    error: mutation.error,
  };
};

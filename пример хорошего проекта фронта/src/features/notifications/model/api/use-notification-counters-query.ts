import { useNotificationsCountersApiV1NotificationsCounters } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import type { NotificationCounters } from '../types/notifications.types';

export const useNotificationCountersQuery = () => {
  const query = useNotificationsCountersApiV1NotificationsCounters<NotificationCounters>({
    client: kubbAuthClientConfig,
    query: {
      retry: 1,
      select: (response): NotificationCounters => response.data,
    },
  });

  return {
    ...query,
    data: query.data,
  };
};

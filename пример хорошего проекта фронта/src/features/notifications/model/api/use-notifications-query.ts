import {
  useNotificationsListNotificationsApiV1Notifications,
} from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { adaptNotificationsListResponse } from '../adapters/notification-dialog-adapter';
import type { NotificationsListResult } from '../types/notifications.types';

export const useNotificationsQuery = () => {
  const query = useNotificationsListNotificationsApiV1Notifications<NotificationsListResult>(
    {
      params: {},
    },
    {
      client: kubbAuthClientConfig,
      query: {
        retry: 1,
        select: (response): NotificationsListResult => adaptNotificationsListResponse(response.data),
      },
    },
  );

  return {
    ...query,
    data: query.data,
  };
};

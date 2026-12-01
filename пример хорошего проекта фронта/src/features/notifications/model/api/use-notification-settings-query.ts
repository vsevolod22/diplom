import {
  useNotificationSettingsListSettingsApiV1NotificationSettings,
  type NotificationSettingsListSettingsApiV1NotificationSettingsQueryResponse,
  notificationSettingsListSettingsApiV1NotificationSettingsQueryOptions,
} from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import type { ResponseConfig } from '@/shared/api/request-client';

export const notificationSettingsQueryOptions = () => {
  return {
    ...notificationSettingsListSettingsApiV1NotificationSettingsQueryOptions(kubbAuthClientConfig),
    select: (
      response: ResponseConfig<NotificationSettingsListSettingsApiV1NotificationSettingsQueryResponse>,
    ) => response.data,
  };
};

export const useNotificationSettingsQuery = () => {
  const query = useNotificationSettingsListSettingsApiV1NotificationSettings({
    client: kubbAuthClientConfig,
    query: {
      select: (response) => response.data,
    },
  });

  return {
    data: query.data,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    refetch: query.refetch,
  };
};

import {
  useNotificationSettingsUpdateSettingsApiV1NotificationSettings,
} from '@/shared/api/kubb';
import type { SettingUpdateRequestDTO, SettingsUpdateResponseDTO } from '@/shared/api/kubb/types';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';

export const useUpdateNotificationSettings = () => {
  const mutation = useNotificationSettingsUpdateSettingsApiV1NotificationSettings(
    kubbAuthHookClientOptions,
  );

  const updateNotificationSettingsAsync = async (
    body: SettingUpdateRequestDTO[],
  ): Promise<SettingsUpdateResponseDTO> => {
    const response = await mutation.mutateAsync({ data: body });

    return response.data;
  };

  return {
    updateNotificationSettingsAsync,
    isPending: mutation.isPending,
    isError: mutation.isError,
    error: mutation.error,
  };
};

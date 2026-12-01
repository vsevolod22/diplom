import { useCallback } from 'react';
import {
  bodyAuthenticationUploadAvatarMeApiV1AuthUsersMeAvatarSchema,
  type BodyAuthenticationUploadAvatarMeApiV1AuthUsersMeAvatar,
  type UserUpdateMeDTO,
  useAuthenticationUpdateUserMeApiV1AuthUsersMe,
  useAuthenticationUploadAvatarMeApiV1AuthUsersMeAvatar,
  userUpdateMeDTOSchema,
} from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import { type CurrentUser, updateCurrentUserCache } from '@/features/auth';
import type { UpdateUserFormValues } from '../form/settings-form';
import { getAvatarImageTypeFromFile } from '../utils/avatar-upload';

type UpdateUserPayloadSource = Pick<CurrentUser, 'lang' | 'is_meeting_notif' | 'is_summary_notif'>;

interface UpdateSettingsUserOptions {
  userData: UpdateUserPayloadSource;
  values: UpdateUserFormValues;
}

/**
 * Готовит transport payload обновления профиля на базе формы и неизменяемых полей пользователя.
 */
export const createUpdateUserPayload = ({
  userData,
  values,
}: UpdateSettingsUserOptions): UserUpdateMeDTO => {
  return userUpdateMeDTOSchema.parse({
    full_name: values.userName,
    email: values.userEmail,
    lang: userData.lang,
    is_meeting_notif: userData.is_meeting_notif,
    is_summary_notif: userData.is_summary_notif,
  });
};

/**
 * Готовит transport payload загрузки аватара через generated schema.
 */
export const createAvatarUploadPayload = (
  file: File,
): BodyAuthenticationUploadAvatarMeApiV1AuthUsersMeAvatar => {
  return bodyAuthenticationUploadAvatarMeApiV1AuthUsersMeAvatarSchema.parse({
    file,
    file_type: getAvatarImageTypeFromFile(file),
  });
};

/**
 * Kubb-first мутация обновления профиля с синхронизацией кеша текущего пользователя.
 */
export const useSettingsUpdateUserMutation = () => {
  const mutation = useAuthenticationUpdateUserMeApiV1AuthUsersMe({
    ...kubbAuthHookClientOptions,
    mutation: {
      onSuccess: (response) => {
        updateCurrentUserCache((currentUser) => ({
          ...currentUser,
          ...response.data,
        }));
      },
    },
  });

  const updateUser = useCallback(
    async ({ userData, values }: UpdateSettingsUserOptions) => {
      const response = await mutation.mutateAsync({
        data: createUpdateUserPayload({
          userData,
          values,
        }),
      });

      return response.data;
    },
    [mutation],
  );

  return {
    updateUser,
    isPending: mutation.isPending,
  };
};

/**
 * Kubb-first мутация загрузки аватара с обновлением локального кеша профиля.
 */
export const useSettingsUploadAvatarMutation = () => {
  const mutation = useAuthenticationUploadAvatarMeApiV1AuthUsersMeAvatar(kubbAuthHookClientOptions);

  const uploadAvatar = useCallback(
    async (file: File) => {
      const response = await mutation.mutateAsync({
        data: createAvatarUploadPayload(file),
      });

      const nextImageUrl = response.data.url;
      const nextAvatarVersion = Date.now();

      updateCurrentUserCache((currentUser) => ({
        ...currentUser,
        image_url: nextImageUrl ?? currentUser.image_url,
        __avatarVersion: nextAvatarVersion,
      }));

      return nextImageUrl;
    },
    [mutation],
  );

  return {
    uploadAvatar,
    isPending: mutation.isPending,
  };
};

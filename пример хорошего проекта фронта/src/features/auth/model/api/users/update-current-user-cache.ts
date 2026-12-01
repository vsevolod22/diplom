import { queryClient } from '@/shared/api/query-client';
import type { ResponseConfig } from '@/shared/api/request-client';
import { currentUserQueryKey, type CurrentUser } from './use-current-user';

export type CurrentUserCacheData = CurrentUser & {
  __avatarVersion?: number;
};

type CurrentUserCacheUpdater = (currentUser: CurrentUserCacheData) => CurrentUserCacheData;

/**
 * Обновляет кеш текущего пользователя через канонический auth query key.
 */
export const updateCurrentUserCache = (updater: CurrentUserCacheUpdater): void => {
  queryClient.setQueryData<ResponseConfig<CurrentUserCacheData> | undefined>(currentUserQueryKey(), (previousValue) =>
    previousValue
      ? {
          ...previousValue,
          data: updater(previousValue.data),
        }
      : previousValue,
  );
};

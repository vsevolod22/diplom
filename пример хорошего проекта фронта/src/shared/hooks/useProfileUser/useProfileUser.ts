import { DASHBOARD_LAYOUT_ROUTE_ID } from '@/app/providers/router/routes/routes';
import { CurrentUser } from '@/features/auth';
import { authenticationReadUserMeApiV1AuthUsersMeQueryOptions, UserBaseDTO } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { useImage } from '@/shared/hooks/useImage/useImage';
import { buildAvatarCacheBustedUrl, normalizeAvatarUrl } from '@/shared/utils/avatarCache';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouteLoaderData } from 'react-router-dom';

type AvatarVersionAwareUser = UserBaseDTO & {
  __avatarVersion?: number;
};

/**
 * Загружает профиль текущего пользователя и нормализует данные для аватара интерфейса.
 * Возвращает пользователя, инициалы, URL аватара и флаги загрузки/обновления.
 */
export function useProfileUser() {
  // Данные пользователя, подготовленные загрузчиком роутера на этапе навигации.
  const loaderUserData = useRouteLoaderData(DASHBOARD_LAYOUT_ROUTE_ID) as CurrentUser | undefined;
  // Актуализация профиля поверх загрузчика через единый query-контракт.
  const userQuery = useQuery({
    ...authenticationReadUserMeApiV1AuthUsersMeQueryOptions(kubbAuthClientConfig),
    select: (response) => response.data as UserBaseDTO,
  });
  const { data, isPending, isFetching, refetch } = userQuery;

  const userData = (data ?? loaderUserData) as AvatarVersionAwareUser;

  if (!userData) {
    throw new Error('User data is undefined');
  }

  // Вычисляет базовый URL аватара без cache-busting параметров.
  const avatarBaseUrl = useMemo(() => normalizeAvatarUrl(userData.image_url) || null, [userData.image_url]);
  const avatarVersionSeed = typeof userData.__avatarVersion === 'number' ? userData.__avatarVersion : 0;

  // Хранит версию аватара для принудительного обновления изображения после refetch.
  const [avatarVersion, setAvatarVersion] = useState(() => (avatarBaseUrl ? Date.now() : 0));
  const previousAvatarBaseUrlRef = useRef<string | null>(avatarBaseUrl);
  const previousAvatarVersionSeedRef = useRef<number>(avatarVersionSeed);

  // Обновляет версию аватара при смене URL файла или при явном локальном сигнале после upload.
  useEffect(() => {
    if (!avatarBaseUrl) {
      previousAvatarBaseUrlRef.current = null;
      previousAvatarVersionSeedRef.current = 0;
      setAvatarVersion((prev) => (prev === 0 ? prev : 0));
      return;
    }

    const baseChanged = previousAvatarBaseUrlRef.current !== avatarBaseUrl;
    const versionSeedChanged = previousAvatarVersionSeedRef.current !== avatarVersionSeed;

    if (!baseChanged && !versionSeedChanged) {
      return;
    }

    previousAvatarBaseUrlRef.current = avatarBaseUrl;
    previousAvatarVersionSeedRef.current = avatarVersionSeed;
    setAvatarVersion(avatarVersionSeed || Date.now());
  }, [avatarBaseUrl, avatarVersionSeed]);

  // Собирает итоговый URL аватара с cache-busting параметром.
  const avatarUrl = useMemo(() => {
    if (!avatarBaseUrl) {
      return null;
    }

    const version = avatarVersion || Date.now();
    return buildAvatarCacheBustedUrl(avatarBaseUrl, version);
  }, [avatarBaseUrl, avatarVersion]);

  const imageState = useImage(avatarUrl ?? '', {
    enabled: Boolean(avatarUrl),
    keys: [avatarUrl ?? ''],
    retry: 1,
    retryDelay: 500,
  });

  // Вычисляет инициалы пользователя для fallback-аватара.
  const initials = useMemo(() => {
    const rawName = (userData.full_name ?? '').trim();

    if (!rawName) {
      return '';
    }

    const names = rawName.split(/\s+/).filter(Boolean);

    if (names.length === 0) {
      return '';
    }

    const firstInitial = names[0][0]?.toUpperCase() ?? '';

    if (names.length > 1) {
      const lastInitial = names[names.length - 1][0]?.toUpperCase() ?? '';
      return `${firstInitial}${lastInitial}`.trim();
    }

    return firstInitial;
  }, [userData.full_name]);

  return {
    userData,
    avatarUrl,
    initials,
    isLoading: isPending && !data,
    isFetching,
    isAvatarImageLoading: imageState.isLoading || imageState.isFetching,
    isAvatarImageError: imageState.isError,
    refetch,
  };
}

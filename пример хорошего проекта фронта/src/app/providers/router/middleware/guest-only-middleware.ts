import { useAuthStore } from '@/features/auth';
import { AUTH_ROUTES } from '@/features/auth';
import { replace } from 'react-router-dom';
import { AppMiddleware } from './middleware';

/**
 * Не пускает авторизованного пользователя на login/register ветку.
 */
export const guestOnlyMiddleware: AppMiddleware = async () => {
  // Если сессия уже есть, отправляем пользователя в кабинет.
  if (useAuthStore.getState().access_token) {
    throw replace(AUTH_ROUTES.home);
  }
};

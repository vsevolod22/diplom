import { parseApiError } from '@/shared/api/parse-api-error';
import { replace } from 'react-router-dom';
import { adminQueryClient } from '../../../../shared/api/query-client';
import {
  ADMIN_AUTH_ROUTES,
  adminCurrentUserResponseQueryOptions,
  adminSessionManager,
  hasAdminRouteAccess,
  useAdminAuthStore,
  type AdminCurrentUser,
} from '../../../../features/auth';
import { selectAdminAuthAccessToken } from '../../../../features/auth/model/store/selectors';
import { currentUserContext } from '../loader/current-user-context';
import type { AppMiddleware } from './middleware';

export const authenticatedMiddleware: AppMiddleware = async ({ context }) => {
  const accessToken = selectAdminAuthAccessToken(useAdminAuthStore.getState());

  if (!accessToken) {
    throw replace(ADMIN_AUTH_ROUTES.login);
  }

  try {
    const currentUserResponse = await adminQueryClient.ensureQueryData(
      adminCurrentUserResponseQueryOptions(),
    );
    const currentUser: AdminCurrentUser = currentUserResponse.data;

    if (!hasAdminRouteAccess(currentUser)) {
      await adminSessionManager.invalidateSession({
        reason: 'forbidden',
        redirectToLogin: false,
      });

      throw replace(ADMIN_AUTH_ROUTES.login);
    }

    context.set(currentUserContext, currentUser);
  } catch (error) {
    const { status } = parseApiError(error);

    if (status === 401 || status === 403) {
      await adminSessionManager.invalidateSession({
        reason: 'api_401',
        redirectToLogin: false,
      });

      throw replace(ADMIN_AUTH_ROUTES.login);
    }

    throw error;
  }
};

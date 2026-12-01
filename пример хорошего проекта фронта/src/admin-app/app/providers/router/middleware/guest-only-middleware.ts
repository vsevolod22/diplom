import { replace } from 'react-router-dom';
import { ADMIN_AUTH_ROUTES, useAdminAuthStore } from '../../../../features/auth';
import { selectAdminAuthAccessToken } from '../../../../features/auth/model/store/selectors';
import type { AppMiddleware } from './middleware';

export const guestOnlyMiddleware: AppMiddleware = async () => {
  if (selectAdminAuthAccessToken(useAdminAuthStore.getState())) {
    throw replace(ADMIN_AUTH_ROUTES.home);
  }
};

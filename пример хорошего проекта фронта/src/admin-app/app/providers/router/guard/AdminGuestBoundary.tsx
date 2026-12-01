import { Navigate, Outlet } from 'react-router-dom';
import { ADMIN_AUTH_ROUTES, useAdminAuthStore } from '../../../../features/auth';
import { selectAdminAuthAccessToken } from '../../../../features/auth/model/store/selectors';

export const AdminGuestBoundary = () => {
  const accessToken = useAdminAuthStore(selectAdminAuthAccessToken);

  if (accessToken) {
    return <Navigate to={ADMIN_AUTH_ROUTES.home} replace />;
  }

  return <Outlet />;
};

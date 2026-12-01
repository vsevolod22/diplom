import { useCurrentUser, type CurrentUser } from '@/features/auth';
import { Loader } from '@/shared/ui';
import { Navigate, Outlet } from 'react-router-dom';

const hasAdminRouteAccess = (user: CurrentUser | null): boolean => {
  if (!user) {
    return false;
  }

  if (user.is_superuser === true) {
    return true;
  }

  const normalizedRole = typeof user.role === 'string' ? user.role.toLowerCase() : '';

  return normalizedRole === 'admin' || normalizedRole === 'super_admin';
};

/**
 * Ограничивает admin workspace пользователями с административным доступом.
 * Возвращает `Outlet` для admin-пользователей и редирект на dashboard для остальных.
 */
export const AdminRoute = () => {
  const { user, isLoading, isError } = useCurrentUser();

  if (isLoading || isError) {
    return <Loader type="page" />;
  }

  if (!hasAdminRouteAccess(user)) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
};

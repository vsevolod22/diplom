import type { UserPublicDTO } from '@/shared/api/kubb/types';

export const hasAdminRouteAccess = (user: UserPublicDTO | null): boolean => {
  if (!user) {
    return false;
  }

  if (user.is_superuser === true) {
    return true;
  }

  const normalizedRole = typeof user.role === 'string' ? user.role.toLowerCase() : '';

  return normalizedRole === 'admin' || normalizedRole === 'super_admin';
};

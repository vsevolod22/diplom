import type { UserRole } from '@/shared/constants/roles';
import i18n from '@/shared/config/i18n/i18n';

const ROLE_LABEL_FALLBACKS: Record<UserRole, string> = {
  super_admin: 'Супер администратор',
  admin: 'Администратор',
  user: 'Участник',
};

export const getUserRoleLabel = (role: UserRole | null | undefined): string => {
  const resolvedRole = role ?? 'user';

  return i18n.t(`global:roles.${resolvedRole}`, {
    defaultValue: ROLE_LABEL_FALLBACKS[resolvedRole],
  });
};

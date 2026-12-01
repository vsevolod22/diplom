import type { UserPublicDTO } from '@/shared/api/kubb/types';

/**
 * Минимальный снимок текущего пользователя для support boundary.
 */
export interface HelpCenterCurrentUser {
  spec: string | null;
  workEmail: string | null;
  companyId: string | null;
}

/**
 * Приводит generated user DTO к локальному снимку, нужному для обращения в поддержку.
 * @param user Пользователь из auth boundary.
 * @returns Минимальный снимок пользователя или null.
 */
export const resolveHelpCenterCurrentUser = (user: UserPublicDTO | null): HelpCenterCurrentUser | null => {
  if (!user) {
    return null;
  }

  return {
    spec: user.spec ?? null,
    workEmail: user.email ?? null,
    companyId: user.company_id ?? null,
  };
};

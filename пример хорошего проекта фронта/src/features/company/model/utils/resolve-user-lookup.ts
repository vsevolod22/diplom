import type { UsersPublicDTO } from '@/shared/api/kubb/types';

export type UserLookupResult =
  | { user: UsersPublicDTO['data'][number] }
  | { errorMessage: string };

export const resolveUserLookup = (
  email: string,
  { data, count }: UsersPublicDTO,
): UserLookupResult => {
  const normalizedTargetEmail = email.toLowerCase();

  if (count === 0 || data.length === 0) {
    return { errorMessage: 'errors.user_not_found' };
  }

  if (count > 1 || data.length > 1) {
    return { errorMessage: 'errors.multiple_users' };
  }

  const [user] = data;
  const normalizedUserEmail = typeof user.email === 'string' ? user.email.toLowerCase() : '';
  if (!normalizedUserEmail || normalizedUserEmail !== normalizedTargetEmail) {
    return { errorMessage: 'errors.user_not_found' };
  }

  return { user };
};

import type { AuthenticationReadUsersApiV1AuthUsersQueryParams } from '@/shared/api/kubb/types';

export const normalizeListUsersQueryParams = (
  params?: AuthenticationReadUsersApiV1AuthUsersQueryParams,
) => ({
  q: params?.q,
  skip: params?.skip ?? 0,
  limit: params?.limit,
});

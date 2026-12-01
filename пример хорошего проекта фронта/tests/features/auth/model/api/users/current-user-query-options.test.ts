import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const getApiV1AuthUsersMeQueryOptionsMock = jest.fn();
const CURRENT_USER_QUERY_KEY = [{ url: '/api/v1/auth/users/me/' }] as const;
const getApiV1AuthUsersMeQueryKeyMock = jest.fn(() => CURRENT_USER_QUERY_KEY);
const kubbAuthRequestClientMock = { request: jest.fn() };

jest.mock('@/shared/api/kubb', () => ({
  getApiV1AuthUsersMeQueryKey: (...args: unknown[]) => getApiV1AuthUsersMeQueryKeyMock(...args),
  getApiV1AuthUsersMeQueryOptions: (...args: unknown[]) => getApiV1AuthUsersMeQueryOptionsMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: kubbAuthRequestClientMock,
}));

import { currentUserQueryKey, currentUserQueryOptions } from '@/features/auth/model/api/users/current-user-query-options';

describe('currentUserQueryOptions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getApiV1AuthUsersMeQueryOptionsMock.mockReturnValue({
      queryKey: CURRENT_USER_QUERY_KEY,
      queryFn: jest.fn(),
    });
  });

  it('builds reusable query options with stable query key and stale time', () => {
    const options = currentUserQueryOptions();

    expect(options.queryKey).toEqual(currentUserQueryKey);
    expect(options.staleTime).toBe(1000 * 60 * 5);
  });

  it('loads current user via kubb auth request client', async () => {
    const response = { id: 'user-1', email: 'user@example.com' };
    const generatedQueryFn = jest.fn(async () => ({ data: response }));
    getApiV1AuthUsersMeQueryOptionsMock.mockReturnValueOnce({
      queryKey: CURRENT_USER_QUERY_KEY,
      queryFn: generatedQueryFn,
    });
    const options = currentUserQueryOptions();

    const data = await (options.queryFn as () => Promise<unknown>)();

    expect(getApiV1AuthUsersMeQueryOptionsMock).toHaveBeenCalledWith({
      client: kubbAuthRequestClientMock,
    });
    expect(generatedQueryFn).toHaveBeenCalledWith({});
    expect(data).toEqual(response);
  });
});

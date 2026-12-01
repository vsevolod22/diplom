const useQueryMock = jest.fn();
const getApiV1AuthUsersQueryKeyMock = jest.fn();
const getApiV1AuthUsersQueryOptionsMock = jest.fn();
const kubbAuthRequestClientMock = jest.fn();
const formatErrorMessageMock = jest.fn((detail: unknown) =>
  typeof detail === 'string' ? `formatted:${detail}` : undefined,
);

jest.mock('@tanstack/react-query', () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
}));

jest.mock('@/shared/api/kubb', () => ({
  getApiV1AuthUsersQueryKey: (...args: unknown[]) => getApiV1AuthUsersQueryKeyMock(...args),
  getApiV1AuthUsersQueryOptions: (...args: unknown[]) => getApiV1AuthUsersQueryOptionsMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: kubbAuthRequestClientMock,
}));

jest.mock('@/features/auth/model/api/utils/format-error', () => ({
  formatErrorMessage: (detail: unknown) => formatErrorMessageMock(detail),
}));

import { useListUsers } from '@/features/auth/model/api/users/use-list-users';
import type { UsersPublicDTO } from '@/shared/api/kubb/types';
import { createGetQueryKey } from '@/shared/api/query-key-utils';

type QueryLike = {
  data: UsersPublicDTO | undefined;
  isLoading: boolean;
  isFetching: boolean;
  isSuccess: boolean;
  isError: boolean;
  error: unknown;
  refetch: jest.Mock;
};

type QueryOptionsLike = {
  queryKey: unknown[];
  queryFn: () => Promise<UsersPublicDTO>;
  enabled?: boolean;
};

const createQuery = (overrides: Partial<QueryLike> = {}): QueryLike => ({
  data: undefined,
  isLoading: false,
  isFetching: false,
  isSuccess: false,
  isError: false,
  error: undefined,
  refetch: jest.fn(),
  ...overrides,
});

describe('useListUsers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getApiV1AuthUsersQueryKeyMock.mockImplementation((params?: Record<string, unknown>) =>
      createGetQueryKey('/api/v1/auth/users/', {
        query: params ?? {},
      }),
    );
    getApiV1AuthUsersQueryOptionsMock.mockReturnValue({
      queryKey: createGetQueryKey('/api/v1/auth/users/', {
        query: {},
      }),
      queryFn: jest.fn(async () => ({
        data: { data: [], count: 0 },
      })),
    });
  });

  it('calls generated users query options with params and auth request client', async () => {
    const query = createQuery();
    useQueryMock.mockReturnValue(query);
    const generatedQueryFn = jest.fn(async () => ({
      data: { data: [], count: 0 },
    }));
    getApiV1AuthUsersQueryOptionsMock.mockReturnValueOnce({
      queryKey: createGetQueryKey('/api/v1/auth/users/', {
        query: {
          q: 'alex',
          skip: 10,
          limit: 20,
        },
      }),
      queryFn: generatedQueryFn,
    });

    useListUsers({ q: 'alex', skip: 10, limit: 20 }, { enabled: true });

    const [options] = useQueryMock.mock.calls[0] as [QueryOptionsLike];
    expect(options.queryKey).toEqual(
      createGetQueryKey('/api/v1/auth/users/', {
        query: {
          q: 'alex',
          skip: 10,
          limit: 20,
        },
      }),
    );
    expect(options.enabled).toBe(true);

    await options.queryFn();

    expect(getApiV1AuthUsersQueryOptionsMock).toHaveBeenCalledWith(
      {
        params: {
          q: 'alex',
          skip: 10,
          limit: 20,
        },
      },
      {
        client: kubbAuthRequestClientMock,
      },
    );
    expect(generatedQueryFn).toHaveBeenCalledWith({});
  });

  it('maps users/count response and preserves query flags', () => {
    const refetch = jest.fn();
    useQueryMock.mockReturnValue(
      createQuery({
        data: {
          data: [{ id: '1' }, { id: '2' }],
          count: 2,
        },
        isLoading: true,
        isFetching: true,
        isSuccess: true,
        refetch,
      }),
    );

    const result = useListUsers();

    expect(result.users).toEqual([{ id: '1' }, { id: '2' }]);
    expect(result.count).toBe(2);
    expect(result.isLoading).toBe(true);
    expect(result.isFetching).toBe(true);
    expect(result.isSuccess).toBe(true);
    expect(result.refetch).toBe(refetch);
  });

  it('normalizes unknown API payload in query function', async () => {
    const query = createQuery();
    useQueryMock.mockReturnValue(query);
    getApiV1AuthUsersQueryOptionsMock.mockReturnValueOnce({
      queryKey: createGetQueryKey('/api/v1/auth/users/', {
        query: {
          q: undefined,
          skip: 0,
          limit: undefined,
        },
      }),
      queryFn: jest.fn(async () => ({
        data: {
          data: [{ id: '1', email: 'user@example.com' }, 42, null, { email: ['bad'] }],
          count: '3',
        },
      })),
    });

    useListUsers();
    const [options] = useQueryMock.mock.calls[0] as [QueryOptionsLike];
    const data = await options.queryFn();

    expect(data).toEqual({
      data: [{ id: '1', email: 'user@example.com' }, {}],
      count: 2,
    });
  });

  it('formats API detail when query is in error state', () => {
    useQueryMock.mockReturnValue(
      createQuery({
        isError: true,
        error: {
          response: {
            data: {
              detail: 'Users fetch failed',
            },
          },
        },
      }),
    );

    const result = useListUsers();

    expect(formatErrorMessageMock).toHaveBeenCalledWith('Users fetch failed');
    expect(result.errorMessage).toBe('formatted:Users fetch failed');
  });
});

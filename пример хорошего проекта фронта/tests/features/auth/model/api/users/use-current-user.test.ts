const useQueryMock = jest.fn();
const currentUserQueryOptionsMock = jest.fn();
const parseCurrentUserResponseMock = jest.fn();
const i18nTranslateMock = jest.fn(() => 'auth:errors.load_current_user');

jest.mock('@tanstack/react-query', () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
}));

jest.mock('@/features/auth/model/api/users/current-user-query-options', () => ({
  currentUserQueryOptions: (...args: unknown[]) => currentUserQueryOptionsMock(...args),
}));

jest.mock('@/features/auth/model/api/users/current-user-response', () => ({
  parseCurrentUserResponse: (payload: unknown) => parseCurrentUserResponseMock(payload),
}));

jest.mock('@/shared/config/i18n/i18n', () => ({
  __esModule: true,
  default: {
    t: (...args: unknown[]) => i18nTranslateMock(...args),
  },
}));

import { useCurrentUser } from '@/features/auth/model/api/users/use-current-user';
import { createGetQueryKey } from '@/shared/api/query-key-utils';

type QueryLike = {
  data: unknown;
  error: unknown;
  isLoading: boolean;
  isSuccess: boolean;
  isError: boolean;
  refetch: jest.Mock;
};

const createQuery = (overrides: Partial<QueryLike> = {}): QueryLike => ({
  data: undefined,
  error: null,
  isLoading: false,
  isSuccess: false,
  isError: false,
  refetch: jest.fn(),
  ...overrides,
});

describe('useCurrentUser', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    parseCurrentUserResponseMock.mockImplementation((payload: unknown) => payload);
  });

  it('uses shared current-user query options', () => {
    const query = createQuery();
    const sharedQueryOptions = {
      queryKey: createGetQueryKey('/api/v1/auth/users/me/'),
      queryFn: jest.fn(),
      staleTime: 1000 * 60 * 5,
    };
    currentUserQueryOptionsMock.mockReturnValue(sharedQueryOptions);
    useQueryMock.mockReturnValue(query);

    useCurrentUser();

    expect(currentUserQueryOptionsMock).toHaveBeenCalledTimes(1);
    expect(useQueryMock).toHaveBeenCalledWith(sharedQueryOptions);
  });

  it('returns parsed user and passthrough query state', () => {
    const refetch = jest.fn();
    const rawUser = { id: 'raw-user' };
    const parsedUser = { id: 'parsed-user' };
    const queryError = { status: 500 };

    parseCurrentUserResponseMock.mockReturnValue(parsedUser);
    useQueryMock.mockReturnValue(
      createQuery({
        data: rawUser,
        error: queryError,
        isLoading: true,
        isSuccess: true,
        refetch,
      }),
    );

    const result = useCurrentUser();

    expect(parseCurrentUserResponseMock).toHaveBeenCalledWith(rawUser);
    expect(result.user).toEqual(parsedUser);
    expect(result.error).toBe(queryError);
    expect(result.isLoading).toBe(true);
    expect(result.isSuccess).toBe(true);
    expect(result.refetch).toBe(refetch);
    expect(result.errorMessage).toBeUndefined();
  });

  it('uses i18n fallback message for error state', () => {
    useQueryMock.mockReturnValue(
      createQuery({
        isError: true,
      }),
    );

    const result = useCurrentUser();

    expect(i18nTranslateMock).toHaveBeenCalledWith('auth:errors.load_current_user', {
      defaultValue: 'Ошибка загрузки данных пользователя',
    });
    expect(result.errorMessage).toBe('auth:errors.load_current_user');
  });
});

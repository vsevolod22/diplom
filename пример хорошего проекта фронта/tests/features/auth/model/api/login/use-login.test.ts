const usePostApiV1AuthLoginAccessTokenMock = jest.fn();
const kubbPublicRequestClientMock = jest.fn();
const setAccessTokenMock = jest.fn();
const resetLoginMock = jest.fn();
const formatErrorMessageMock = jest.fn((detail: unknown) =>
  typeof detail === 'string' ? `formatted:${detail}` : undefined,
);

jest.mock('@/shared/api/kubb', () => ({
  usePostApiV1AuthLoginAccessToken: (...args: unknown[]) => usePostApiV1AuthLoginAccessTokenMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbPublicRequestClient: kubbPublicRequestClientMock,
}));

jest.mock('@/features/auth/model/store', () => ({
  useAuthStore: (selector: (state: { setAccessToken: (token: string) => void }) => unknown) =>
    selector({
      setAccessToken: setAccessTokenMock,
    }),
}));

jest.mock('@/features/auth/model/form/login-form.control', () => ({
  resetLogin: (...args: unknown[]) => resetLoginMock(...args),
}));

jest.mock('@/features/auth/model/api/utils/format-error', () => ({
  formatErrorMessage: (detail: unknown) => formatErrorMessageMock(detail),
}));

import { useLogin } from '@/features/auth/model/api/login/use-login';

type MutationLike = {
  mutate: jest.Mock<void, [unknown]>;
  isPending: boolean;
  isSuccess: boolean;
  isError: boolean;
  data: unknown;
  error: unknown;
};

type LoginParams = {
  email: string;
  password: string;
};

const createMutation = (overrides: Partial<MutationLike> = {}): MutationLike => ({
  mutate: jest.fn(),
  isPending: false,
  isSuccess: false,
  isError: false,
  data: undefined,
  error: undefined,
  ...overrides,
});

describe('useLogin', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('calls generated kubb login mutation with auth payload and public request client', () => {
    const mutation = createMutation();
    usePostApiV1AuthLoginAccessTokenMock.mockReturnValue(mutation);

    const api = useLogin();
    api.login('user@example.com', 'Password123!');

    expect(usePostApiV1AuthLoginAccessTokenMock).toHaveBeenCalledWith(
      {
        client: {
          client: kubbPublicRequestClientMock,
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
        },
        mutation: expect.objectContaining({
          onSuccess: expect.any(Function),
          onError: expect.any(Function),
        }),
      },
    );
    expect(mutation.mutate).toHaveBeenCalledWith(
      {
        data: {
          email: 'user@example.com',
          password: 'Password123!',
          grant_type: 'password',
          scope: '',
        },
      },
    );
  });

  it('saves access token and resets login form on successful response', () => {
    const mutation = createMutation();
    usePostApiV1AuthLoginAccessTokenMock.mockReturnValue(mutation);

    useLogin();

    const [options] = usePostApiV1AuthLoginAccessTokenMock.mock.calls[0] as [
      { mutation: { onSuccess: (data: unknown) => void } },
    ];
    options.mutation.onSuccess({ data: { access_token: 'token-123' } });

    expect(setAccessTokenMock).toHaveBeenCalledWith('token-123');
    expect(resetLoginMock).toHaveBeenCalledTimes(1);
  });

  it('formats error detail from failed login response', () => {
    const mutation = createMutation({
      isError: true,
      error: {
        detail: 'Incorrect email or password',
      },
    });
    usePostApiV1AuthLoginAccessTokenMock.mockReturnValue(mutation);

    const api = useLogin();

    expect(formatErrorMessageMock).toHaveBeenCalledWith('Incorrect email or password');
    expect(api.errorMessage).toBe('formatted:Incorrect email or password');
  });
});

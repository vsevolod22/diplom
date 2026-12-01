const usePostApiV1AuthUsersSignupMock = jest.fn();
const kubbPublicRequestClientMock = jest.fn();
const setAccessTokenMock = jest.fn();
const resetRegisterMock = jest.fn();
const formatErrorMessageMock = jest.fn((detail: unknown) =>
  typeof detail === 'string' ? `formatted:${detail}` : undefined,
);

jest.mock('@/shared/api/kubb', () => ({
  usePostApiV1AuthUsersSignup: (...args: unknown[]) => usePostApiV1AuthUsersSignupMock(...args),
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

jest.mock('@/features/auth/model/form/register-form.control', () => ({
  resetRegister: (...args: unknown[]) => resetRegisterMock(...args),
}));

jest.mock('@/features/auth/model/api/utils/format-error', () => ({
  formatErrorMessage: (detail: unknown) => formatErrorMessageMock(detail),
}));

import { useRegister } from '@/features/auth/model/api/register/use-register';

type MutationLike = {
  mutate: jest.Mock<void, [unknown]>;
  isPending: boolean;
  isSuccess: boolean;
  isError: boolean;
  data: unknown;
  error: unknown;
};

type RegisterPayload = {
  full_name: string;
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

describe('useRegister', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('calls generated kubb register mutation and preserves payload shape', () => {
    const mutation = createMutation();
    usePostApiV1AuthUsersSignupMock.mockReturnValue(mutation);

    const api = useRegister();
    const payload: RegisterPayload = {
      full_name: 'Test User',
      email: 'user@example.com',
      password: 'Password123!',
    };

    api.register(payload);

    expect(mutation.mutate).toHaveBeenCalledWith({ data: payload });

    expect(usePostApiV1AuthUsersSignupMock).toHaveBeenCalledWith(
      {
        client: {
          client: kubbPublicRequestClientMock,
        },
        mutation: expect.objectContaining({
          onSuccess: expect.any(Function),
          onError: expect.any(Function),
        }),
      },
    );
    expect(mutation.mutate).toHaveBeenCalledWith({ data: payload });
  });

  it('saves access token and resets register form after success', () => {
    const mutation = createMutation();
    usePostApiV1AuthUsersSignupMock.mockReturnValue(mutation);

    useRegister();

    const [options] = usePostApiV1AuthUsersSignupMock.mock.calls[0] as [
      { mutation: { onSuccess: (data: unknown) => void } },
    ];
    options.mutation.onSuccess({ data: { access_token: 'token-123' } });

    expect(setAccessTokenMock).toHaveBeenCalledWith('token-123');
    expect(resetRegisterMock).toHaveBeenCalledTimes(1);
  });

  it('formats API detail from register mutation error', () => {
    const mutation = createMutation({
      isError: true,
      error: {
        response: {
          data: {
            detail: 'Email already exists',
          },
        },
      },
    });
    usePostApiV1AuthUsersSignupMock.mockReturnValue(mutation);

    const api = useRegister();

    expect(formatErrorMessageMock).toHaveBeenCalledWith('Email already exists');
    expect(api.errorMessage).toBe('formatted:Email already exists');
  });
});

const usePostApiV1AuthResetPasswordWithCodeTokenMock = jest.fn();
const kubbPublicRequestClientMock = jest.fn();
const resetResetPasswordMock = jest.fn();
const formatErrorMessageMock = jest.fn((detail: unknown) =>
  typeof detail === 'string' ? `formatted:${detail}` : undefined,
);

jest.mock('@/shared/api/kubb', () => ({
  usePostApiV1AuthResetPasswordWithCodeToken: (...args: unknown[]) =>
    usePostApiV1AuthResetPasswordWithCodeTokenMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbPublicRequestClient: kubbPublicRequestClientMock,
}));

jest.mock('@/features/auth/model/form/reset-password-form.control', () => ({
  resetResetPassword: (...args: unknown[]) => resetResetPasswordMock(...args),
}));

jest.mock('@/features/auth/model/api/utils/format-error', () => ({
  formatErrorMessage: (detail: unknown) => formatErrorMessageMock(detail),
}));

import { useResetPassword } from '@/features/auth/model/api/password-recovery/use-reset-password';

type MutationLike = {
  mutate: jest.Mock<void, [unknown]>;
  isPending: boolean;
  isSuccess: boolean;
  isError: boolean;
  data: unknown;
  error: unknown;
};

type ResetParams = {
  token: string;
  email: string;
  new_password: string;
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

describe('useResetPassword', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('uses generated kubb reset-password mutation and sends typed token/body payload', () => {
    const mutation = createMutation();
    usePostApiV1AuthResetPasswordWithCodeTokenMock.mockReturnValue(mutation);

    const api = useResetPassword();
    api.resetPassword({
      token: 'reset-token',
      email: 'user@example.com',
      new_password: 'Password123!',
    });

    expect(usePostApiV1AuthResetPasswordWithCodeTokenMock).toHaveBeenCalledWith(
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
    expect(mutation.mutate).toHaveBeenCalledWith(
      {
        token: 'reset-token',
        data: {
          email: 'user@example.com',
          new_password: 'Password123!',
        },
      },
    );
  });

  it('resets form control after successful reset callback', () => {
    const mutation = createMutation();
    usePostApiV1AuthResetPasswordWithCodeTokenMock.mockReturnValue(mutation);

    useResetPassword();

    const [options] = usePostApiV1AuthResetPasswordWithCodeTokenMock.mock.calls[0] as [
      { mutation: { onSuccess: (data: unknown) => void } },
    ];
    options.mutation.onSuccess({ data: { ok: true } });

    expect(resetResetPasswordMock).toHaveBeenCalledTimes(1);
  });

  it('keeps success state/data for final reset-password step', () => {
    const mutation = createMutation({
      isSuccess: true,
      data: { data: { ok: true } },
    });
    usePostApiV1AuthResetPasswordWithCodeTokenMock.mockReturnValue(mutation);

    const api = useResetPassword();

    expect(api.isSuccess).toBe(true);
    expect(api.data).toEqual({ ok: true });
    expect(api.errorMessage).toBeUndefined();
    expect(formatErrorMessageMock).not.toHaveBeenCalled();
  });

  it('formats API error detail for reset-password error state', () => {
    const mutation = createMutation({
      isError: true,
      error: {
        response: {
          data: {
            detail: 'Token expired',
          },
        },
      },
    });
    usePostApiV1AuthResetPasswordWithCodeTokenMock.mockReturnValue(mutation);

    const api = useResetPassword();

    expect(formatErrorMessageMock).toHaveBeenCalledWith('Token expired');
    expect(api.errorMessage).toBe('formatted:Token expired');
  });
});

const usePostApiV1AuthVerifyPasswordRecoveryCodeMock = jest.fn();
const kubbPublicRequestClientMock = jest.fn();
const formatErrorMessageMock = jest.fn((detail: unknown) =>
  typeof detail === 'string' ? `formatted:${detail}` : undefined,
);

jest.mock('@/shared/api/kubb', () => ({
  usePostApiV1AuthVerifyPasswordRecoveryCode: (...args: unknown[]) =>
    usePostApiV1AuthVerifyPasswordRecoveryCodeMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbPublicRequestClient: kubbPublicRequestClientMock,
}));

jest.mock('@/features/auth/model/api/utils/format-error', () => ({
  formatErrorMessage: (detail: unknown) => formatErrorMessageMock(detail),
}));

import { useVerifyRecoveryCode } from '@/features/auth/model/api/password-recovery/use-verify-code';

type MutationLike = {
  mutate: jest.Mock<void, [unknown]>;
  isPending: boolean;
  isSuccess: boolean;
  isError: boolean;
  data: unknown;
  error: unknown;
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

describe('useVerifyRecoveryCode', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('uses generated kubb verify mutation and sends typed email/code payload', () => {
    const mutation = createMutation();
    usePostApiV1AuthVerifyPasswordRecoveryCodeMock.mockReturnValue(mutation);

    const api = useVerifyRecoveryCode();
    api.verifyCode({ email: 'user@example.com', code: '123456' });

    expect(usePostApiV1AuthVerifyPasswordRecoveryCodeMock).toHaveBeenCalledWith(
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
        data: {
          email: 'user@example.com',
          code: '123456',
        },
      },
    );
  });

  it('keeps success state/data for valid verify-code step', () => {
    const mutation = createMutation({
      isSuccess: true,
      data: { data: { token: 'reset-token' } },
    });
    usePostApiV1AuthVerifyPasswordRecoveryCodeMock.mockReturnValue(mutation);

    const api = useVerifyRecoveryCode();

    expect(api.isSuccess).toBe(true);
    expect(api.data).toEqual({ token: 'reset-token' });
    expect(api.errorMessage).toBeUndefined();
    expect(formatErrorMessageMock).not.toHaveBeenCalled();
  });

  it('formats API error detail for invalid verify-code step', () => {
    const mutation = createMutation({
      isError: true,
      error: {
        response: {
          data: {
            detail: 'Invalid verification code',
          },
        },
      },
    });
    usePostApiV1AuthVerifyPasswordRecoveryCodeMock.mockReturnValue(mutation);

    const api = useVerifyRecoveryCode();

    expect(formatErrorMessageMock).toHaveBeenCalledWith('Invalid verification code');
    expect(api.errorMessage).toBe('formatted:Invalid verification code');
  });
});

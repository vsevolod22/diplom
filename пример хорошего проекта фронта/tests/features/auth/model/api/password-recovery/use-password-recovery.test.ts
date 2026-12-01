const usePostApiV1AuthPasswordRecoveryMock = jest.fn();
const kubbPublicRequestClientMock = jest.fn();
const formatErrorMessageMock = jest.fn((detail: unknown) =>
  typeof detail === 'string' ? `formatted:${detail}` : undefined,
);

jest.mock('@/shared/api/kubb', () => ({
  usePostApiV1AuthPasswordRecovery: (...args: unknown[]) => usePostApiV1AuthPasswordRecoveryMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbPublicRequestClient: kubbPublicRequestClientMock,
}));

jest.mock('@/features/auth/model/api/utils/format-error', () => ({
  formatErrorMessage: (detail: unknown) => formatErrorMessageMock(detail),
}));

import { usePasswordRecovery } from '@/features/auth/model/api/password-recovery/use-password-recovery';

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

describe('usePasswordRecovery', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('uses generated kubb mutation hook and sends email payload without shape changes', () => {
    const mutation = createMutation();
    usePostApiV1AuthPasswordRecoveryMock.mockReturnValue(mutation);

    const api = usePasswordRecovery();
    api.sendRecoveryCode('user@example.com');

    expect(usePostApiV1AuthPasswordRecoveryMock).toHaveBeenCalledWith(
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
    expect(mutation.mutate).toHaveBeenCalledWith({ data: { email: 'user@example.com' } });
  });

  it('keeps success state/data for transition to code input step', () => {
    const mutation = createMutation({
      isSuccess: true,
      data: { data: { ok: true } },
    });
    usePostApiV1AuthPasswordRecoveryMock.mockReturnValue(mutation);

    const api = usePasswordRecovery();

    expect(api.isSuccess).toBe(true);
    expect(api.data).toEqual({ ok: true });
    expect(api.errorMessage).toBeUndefined();
    expect(formatErrorMessageMock).not.toHaveBeenCalled();
  });

  it('formats API detail from unknown error payload via parser', () => {
    const mutation = createMutation({
      isError: true,
      error: {
        response: {
          data: {
            detail: 'Email not found',
          },
        },
      },
    });
    usePostApiV1AuthPasswordRecoveryMock.mockReturnValue(mutation);

    const api = usePasswordRecovery();

    expect(formatErrorMessageMock).toHaveBeenCalledWith('Email not found');
    expect(api.errorMessage).toBe('formatted:Email not found');
  });
});

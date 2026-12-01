const usePostApiV1AuthTokenRefreshMock = jest.fn();
const kubbPublicRequestClientMock = jest.fn();
const setAccessTokenMock = jest.fn();
const clearTokensMock = jest.fn();

jest.mock('@/shared/api/kubb', () => ({
  usePostApiV1AuthTokenRefresh: (...args: unknown[]) => usePostApiV1AuthTokenRefreshMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbPublicRequestClient: kubbPublicRequestClientMock,
}));

jest.mock('@/features/auth/model/store', () => ({
  useAuthStore: () => ({
    setAccessToken: setAccessTokenMock,
    clearTokens: clearTokensMock,
  }),
}));

import { useRefreshToken } from '@/features/auth/model/api/refresh-token/use-refresh-token';

type MutationLike = {
  mutate: jest.Mock<void, []>;
  isPending: boolean;
  isSuccess: boolean;
  isError: boolean;
  data: unknown;
};

const createMutation = (overrides: Partial<MutationLike> = {}): MutationLike => ({
  mutate: jest.fn(),
  isPending: false,
  isSuccess: false,
  isError: false,
  data: undefined,
  ...overrides,
});

describe('useRefreshToken', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('calls generated kubb refresh mutation with cookie-based payload and public client', () => {
    const mutation = createMutation();
    usePostApiV1AuthTokenRefreshMock.mockReturnValue(mutation);

    const api = useRefreshToken();
    api.refresh();

    expect(usePostApiV1AuthTokenRefreshMock).toHaveBeenCalledWith(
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
    expect(mutation.mutate).toHaveBeenCalledWith({ data: {} });
  });

  it('writes access token on successful refresh response', () => {
    const mutation = createMutation();
    usePostApiV1AuthTokenRefreshMock.mockReturnValue(mutation);

    useRefreshToken();

    const [options] = usePostApiV1AuthTokenRefreshMock.mock.calls[0] as [
      { mutation: { onSuccess: (data: unknown) => void } },
    ];
    options.mutation.onSuccess({ data: { access_token: 'token-123' } });

    expect(setAccessTokenMock).toHaveBeenCalledWith('token-123');
    expect(clearTokensMock).not.toHaveBeenCalled();
  });

  it('clears tokens when refreshed payload misses access token or request fails', () => {
    const mutation = createMutation();
    usePostApiV1AuthTokenRefreshMock.mockReturnValue(mutation);

    useRefreshToken();

    const [options] = usePostApiV1AuthTokenRefreshMock.mock.calls[0] as [
      { mutation: { onSuccess: (data: unknown) => void; onError: () => void } },
    ];
    options.mutation.onSuccess({ data: {} });
    options.mutation.onSuccess({ data: { access_token: '' } });
    options.mutation.onError();

    expect(clearTokensMock).toHaveBeenCalledTimes(3);
  });
});

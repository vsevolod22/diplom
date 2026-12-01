const useMutationMock = jest.fn();
const useQueryMock = jest.fn();
const kubbAuthRequestClientMock = jest.fn();
const formatErrorMessageMock = jest.fn((detail: unknown) =>
  typeof detail === 'string' ? `formatted:${detail}` : undefined,
);
const toastErrorMock = jest.fn();
const toastSuccessMock = jest.fn();

jest.mock('@tanstack/react-query', () => ({
  queryOptions: (config: unknown) => config,
  useMutation: (config: unknown) => useMutationMock(config),
  useQuery: (config: unknown) => useQueryMock(config),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: (...args: unknown[]) => kubbAuthRequestClientMock(...args),
}));

jest.mock('@/features/auth', () => ({
  formatErrorMessage: (detail: unknown) => formatErrorMessageMock(detail),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.mock('sonner', () => ({
  toast: {
    error: (...args: unknown[]) => toastErrorMock(...args),
    success: (...args: unknown[]) => toastSuccessMock(...args),
  },
}));

import {
  useIntegrationExists,
  useIntegrationSave,
} from '@/features/integrations/model/api/use-integration-creds';

type MutationLike = {
  mutateAsync: jest.Mock<Promise<unknown>, [unknown?]>;
  isPending: boolean;
};

type QueryResultLike = {
  data?: unknown;
  isError: boolean;
  isLoading: boolean;
  refetch: jest.Mock;
};

type MutationConfig = {
  mutationFn: (payload?: unknown) => Promise<unknown>;
};

type QueryConfig = {
  queryKey: unknown[];
  queryFn: () => Promise<unknown>;
};

const createMutation = (implementation: (payload?: unknown) => Promise<unknown>): MutationLike => ({
  mutateAsync: jest.fn(implementation),
  isPending: false,
});

const createQueryResult = (overrides: Partial<QueryResultLike> = {}): QueryResultLike => ({
  data: true,
  isError: false,
  isLoading: false,
  refetch: jest.fn(),
  ...overrides,
});

const getMutationConfig = (index: number): MutationConfig =>
  useMutationMock.mock.calls[index][0] as MutationConfig;
const getQueryConfig = (): QueryConfig => useQueryMock.mock.calls[0][0] as QueryConfig;

describe('TASK-056 useIntegrationSave kubb migration', () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    useQueryMock.mockReturnValue(createQueryResult());
    kubbAuthRequestClientMock.mockResolvedValue({ data: {} });
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('uses kubb auth request client for save/delete endpoints', async () => {
    const create = createMutation(async () => ({}));
    const remove = createMutation(async () => ({}));

    useMutationMock.mockReturnValueOnce(create).mockReturnValueOnce(remove);

    useIntegrationSave('atlassian');
    const createConfig = getMutationConfig(0);
    const deleteConfig = getMutationConfig(1);

    await createConfig.mutationFn({ token: 'secret' });
    await deleteConfig.mutationFn();

    expect(kubbAuthRequestClientMock).toHaveBeenNthCalledWith(1, {
      method: 'POST',
      url: '/api/v1/cred/atlassian/',
      data: { token: 'secret' },
    });
    expect(kubbAuthRequestClientMock).toHaveBeenNthCalledWith(2, {
      method: 'DELETE',
      url: '/api/v1/cred/atlassian/',
    });
  });

  it('keeps auth error message mapping for 401 responses', async () => {
    const create = createMutation(async () => {
      throw {
        response: { status: 401 },
        detail: 'Unauthorized',
      };
    });
    const remove = createMutation(async () => ({}));

    useMutationMock.mockReturnValueOnce(create).mockReturnValueOnce(remove);

    const api = useIntegrationSave('atlassian');
    const ok = await api.saveCreds(false, { token: '  secret  ', empty: '   ' });

    expect(ok).toBe(false);
    expect(create.mutateAsync).toHaveBeenCalledWith({ token: 'secret' });
    expect(formatErrorMessageMock).toHaveBeenCalledWith('Unauthorized');
    expect(toastErrorMock).toHaveBeenCalledWith('integrations.toasts.auth');
  });

  it.each([
    [400, 'integrations.toasts.validation'],
    [401, 'integrations.toasts.auth'],
    [403, 'integrations.toasts.auth'],
    [429, 'integrations.toasts.rate'],
  ])('maps saveCreds status %i to %s', async (statusCode, expectedToast) => {
    const create = createMutation(async () => {
      throw {
        response: { status: statusCode },
        detail: `save-failure-${statusCode}`,
      };
    });
    const remove = createMutation(async () => ({}));

    useMutationMock.mockReturnValueOnce(create).mockReturnValueOnce(remove);

    const api = useIntegrationSave('yandex');
    const ok = await api.saveCreds(false, { token: 'secret' });

    expect(ok).toBe(false);
    expect(formatErrorMessageMock).toHaveBeenCalledWith(`save-failure-${statusCode}`);
    expect(toastErrorMock).toHaveBeenCalledWith(expectedToast);
  });

  it.each([
    [400, 'integrations.toasts.validation'],
    [401, 'integrations.toasts.auth'],
    [403, 'integrations.toasts.auth'],
    [429, 'integrations.toasts.rate'],
  ])('maps deleteCreds status %i to %s', async (statusCode, expectedToast) => {
    const create = createMutation(async () => ({}));
    const remove = createMutation(async () => {
      throw {
        response: { status: statusCode },
        detail: `delete-failure-${statusCode}`,
      };
    });

    useMutationMock.mockReturnValueOnce(create).mockReturnValueOnce(remove);

    const api = useIntegrationSave('atlassian');
    const ok = await api.deleteCreds();

    expect(ok).toBe(false);
    expect(remove.mutateAsync).toHaveBeenCalledWith();
    expect(formatErrorMessageMock).toHaveBeenCalledWith(`delete-failure-${statusCode}`);
    expect(toastErrorMock).toHaveBeenCalledWith(expectedToast);
  });

  it('uses formatted API detail when status-specific mapping is absent', async () => {
    const create = createMutation(async () => ({}));
    const remove = createMutation(async () => {
      throw {
        detail: 'Service unavailable',
      };
    });

    useMutationMock.mockReturnValueOnce(create).mockReturnValueOnce(remove);

    const api = useIntegrationSave('atlassian');
    const ok = await api.deleteCreds();

    expect(ok).toBe(false);
    expect(formatErrorMessageMock).toHaveBeenCalledWith('Service unavailable');
    expect(toastErrorMock).toHaveBeenCalledWith('formatted:Service unavailable');
  });
});

describe('TASK-056 useIntegrationExists kubb migration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useQueryMock.mockReturnValue(createQueryResult());
    kubbAuthRequestClientMock.mockResolvedValue({ data: { exists: true } });
  });

  it('keeps query key contract and uses kubb request client with provider path', async () => {
    const refetch = jest.fn();
    useQueryMock.mockReturnValueOnce(
      createQueryResult({
        data: { exists: true },
        refetch,
      }),
    );

    const result = useIntegrationExists('yandex');
    const queryConfig = getQueryConfig();

    expect(queryConfig.queryKey).toEqual([
      {
        url: '/api/v1/cred/:provider/exists/',
        params: {
          provider: 'yandex',
        },
      },
    ]);

    await queryConfig.queryFn();

    expect(kubbAuthRequestClientMock).toHaveBeenCalledWith({
      method: 'GET',
      url: '/api/v1/cred/yandex/exists/',
    });
    expect(result.exists).toBe(true);
    expect(result.refetch).toBe(refetch);
  });

  it('normalizes status=ok response to exists=true', () => {
    useQueryMock.mockReturnValueOnce(
      createQueryResult({
        data: { status: 'ok' },
      }),
    );

    const result = useIntegrationExists('atlassian');

    expect(result.exists).toBe(true);
  });

  it('forces exists=false when query is errored', () => {
    useQueryMock.mockReturnValueOnce(
      createQueryResult({
        data: { exists: true },
        isError: true,
      }),
    );

    const result = useIntegrationExists('atlassian');

    expect(result.exists).toBe(false);
  });
});

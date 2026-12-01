const useGetApiV1ThreadsByUserUserIdLatestMock = jest.fn();
const kubbAuthClientConfigMock = { client: 'kubb-auth-client-config-mock' };

jest.mock('@/shared/api/kubb', () => ({
  useGetApiV1ThreadsByUserUserIdLatest: (...args: unknown[]) =>
    useGetApiV1ThreadsByUserUserIdLatestMock(...args),
}));

jest.mock('@/shared/api/kubb-client-config', () => ({
  kubbAuthClientConfig: kubbAuthClientConfigMock,
}));

import { useGetLatestThreadId } from '@/features/ai-chat/model/api/use-get-latest-thread';
import type { AiChatLatestThreadResponse } from '@/shared/api/kubb';

type QueryResultLike = {
  data?: unknown;
  isPending: boolean;
  isLoading: boolean;
  isError: boolean;
  error?: unknown;
};

type GeneratedHookOptions = {
  client?: unknown;
  query?: {
    enabled?: boolean;
    staleTime?: number;
    refetchOnWindowFocus?: boolean;
    select?: (response: { data: unknown }) => unknown;
  };
};

const createQueryResult = (overrides: Partial<QueryResultLike> = {}): QueryResultLike => ({
  data: undefined,
  isPending: false,
  isLoading: false,
  isError: false,
  error: undefined,
  ...overrides,
});

const getGeneratedHookCall = () =>
  useGetApiV1ThreadsByUserUserIdLatestMock.mock.calls[0] as [
    {
      user_id: string;
      params: {
        tenant_id: string;
        meeting_id?: string;
        project_id?: string;
      };
    },
    GeneratedHookOptions,
  ];

describe('TASK-056 useGetLatestThreadId typed query contract', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useGetApiV1ThreadsByUserUserIdLatestMock.mockReturnValue(createQueryResult());
  });

  it('delegates to the generated Kubb latest-thread hook and preserves wrapper options', () => {
    const response: AiChatLatestThreadResponse = {
      thread_id: 'latest-thread',
    };
    const queryResult = createQueryResult({ data: response });
    useGetApiV1ThreadsByUserUserIdLatestMock.mockReturnValue(queryResult);

    const result = useGetLatestThreadId({
      userId: 'user-1',
      tenantId: 'tenant-1',
      meetingId: 'meeting-1',
      projectId: 'project-1',
      enabled: true,
    });

    const [request, options] = getGeneratedHookCall();

    expect(result).toBe(queryResult);
    expect(request).toEqual({
      user_id: 'user-1',
      params: {
        tenant_id: 'tenant-1',
        meeting_id: 'meeting-1',
        project_id: 'project-1',
      },
    });
    expect(options.client).toBe(kubbAuthClientConfigMock);
    expect(options.query?.enabled).toBe(true);
    expect(options.query?.staleTime).toBe(0);
    expect(options.query?.refetchOnWindowFocus).toBe(false);
    expect(options.query?.select?.({ data: response })).toEqual(response);
  });

  it('uses placeholder params and disables the generated query when user or tenant are missing', () => {
    useGetLatestThreadId({
      userId: null,
      tenantId: null,
    });

    const [request, options] = getGeneratedHookCall();

    expect(request).toEqual({
      user_id: '',
      params: {
        tenant_id: '',
        meeting_id: undefined,
        project_id: undefined,
      },
    });
    expect(options.query?.enabled).toBe(false);
    expect(options.query?.staleTime).toBe(0);
    expect(options.query?.refetchOnWindowFocus).toBe(false);
  });

  it('treats the live 404 latest-thread drift as an empty latest-thread payload in one boundary owner', () => {
    const queryResult = createQueryResult({
      isError: true,
      error: {
        status: 404,
        detail: 'Thread not found',
      },
    });
    useGetApiV1ThreadsByUserUserIdLatestMock.mockReturnValue(queryResult);

    const result = useGetLatestThreadId({
      userId: 'user-1',
      tenantId: 'tenant-1',
      enabled: true,
    });

    expect(result).toMatchObject({
      data: {
        thread_id: null,
      },
      error: undefined,
      isError: false,
      isLoading: false,
      isPending: false,
      isSuccess: true,
      status: 'success',
    });
  });
});

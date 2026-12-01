const useGetApiV1ThreadsByUserUserIdMock = jest.fn();
const kubbAuthClientConfigMock = { client: 'kubb-auth-client-config-mock' };

jest.mock('@/shared/api/kubb', () => ({
  useGetApiV1ThreadsByUserUserId: (...args: unknown[]) => useGetApiV1ThreadsByUserUserIdMock(...args),
}));

jest.mock('@/shared/api/kubb-client-config', () => ({
  kubbAuthClientConfig: kubbAuthClientConfigMock,
}));

import { useGetUserThreads } from '@/features/ai-chat/model/api/use-get-user-threads';
import type { AiChatThreadsResponse } from '@/shared/api/kubb';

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
  useGetApiV1ThreadsByUserUserIdMock.mock.calls[0] as [
    {
      user_id: string;
      params: {
        tenant_id: string;
        meeting_id?: string;
        project_id?: string;
        limit?: number;
        offset?: number;
      };
    },
    GeneratedHookOptions,
  ];

describe('TASK-056 useGetUserThreads typed query contract', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useGetApiV1ThreadsByUserUserIdMock.mockReturnValue(createQueryResult());
  });

  it('delegates to the generated Kubb hook and keeps the current wrapper contract', () => {
    const response: AiChatThreadsResponse = {
      thread_ids: ['thread-1', 'thread-2'],
    };
    const queryResult = createQueryResult({ data: response });
    useGetApiV1ThreadsByUserUserIdMock.mockReturnValue(queryResult);

    const result = useGetUserThreads({
      userId: 'user-1',
      tenantId: 'tenant-1',
      meetingId: 'meeting-1',
      projectId: 'project-1',
      limit: 25,
      offset: 10,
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
        limit: 25,
        offset: 10,
      },
    });
    expect(options.client).toBe(kubbAuthClientConfigMock);
    expect(options.query?.enabled).toBe(true);
    expect(options.query?.staleTime).toBe(0);
    expect(options.query?.refetchOnWindowFocus).toBe(false);
    expect(options.query?.select?.({ data: response })).toEqual(response);
  });

  it('keeps placeholder params and disables the generated query when user or tenant are missing', () => {
    useGetUserThreads({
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
        limit: 50,
        offset: 0,
      },
    });
    expect(options.query?.enabled).toBe(false);
    expect(options.query?.staleTime).toBe(0);
    expect(options.query?.refetchOnWindowFocus).toBe(false);
  });
});

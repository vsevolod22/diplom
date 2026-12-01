const useGetApiV1ThreadsThreadIdMock = jest.fn();
const kubbAuthClientConfigMock = { client: 'kubb-auth-client-config-mock' };

jest.mock('@/shared/api/kubb', () => ({
  useGetApiV1ThreadsThreadId: (...args: unknown[]) => useGetApiV1ThreadsThreadIdMock(...args),
}));

jest.mock('@/shared/api/kubb-client-config', () => ({
  kubbAuthClientConfig: kubbAuthClientConfigMock,
}));

import { useGetThreadMessages } from '@/features/ai-chat/model/api/use-get-thread-messages';
import type { AiChatThreadResponse } from '@/shared/api/kubb';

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
  useGetApiV1ThreadsThreadIdMock.mock.calls[0] as [
    {
      thread_id: string;
    },
    GeneratedHookOptions,
  ];

describe('TASK-056 useGetThreadMessages typed query contract', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useGetApiV1ThreadsThreadIdMock.mockReturnValue(createQueryResult());
  });

  it('delegates to the generated Kubb thread hook and normalizes thread messages once at the boundary', () => {
    const response: AiChatThreadResponse = {
      thread_id: 'thread-1',
      messages: [],
    };
    const queryResult = createQueryResult({ data: response });
    useGetApiV1ThreadsThreadIdMock.mockReturnValue(queryResult);

    const result = useGetThreadMessages('thread-1', { enabled: true });

    const [request, options] = getGeneratedHookCall();

    expect(result).toBe(queryResult);
    expect(request).toEqual({
      thread_id: 'thread-1',
    });
    expect(options.client).toBe(kubbAuthClientConfigMock);
    expect(options.query?.enabled).toBe(true);
    expect(options.query?.staleTime).toBe(0);
    expect(options.query?.refetchOnWindowFocus).toBe(false);
    expect(
      options.query?.select?.({
        data: {
          thread_id: 'thread-1',
          messages: [
            {
              id: 'valid-user',
              role: 'user',
              content: 'hello',
              status: 'done',
              created_at: '2024-01-01T00:00:00.000Z',
              updated_at: '2024-01-01T00:00:00.000Z',
            },
            {
              id: 'drop-me',
              role: 'system',
              content: 'hidden',
              status: 'done',
              created_at: '2024-01-01T00:00:00.000Z',
              updated_at: '2024-01-01T00:00:00.000Z',
            },
          ],
        },
      }),
    ).toEqual({
      thread_id: 'thread-1',
      messages: [
        {
          id: 'valid-user',
          role: 'user',
          content: 'hello',
          status: 'done',
          created_at: '2024-01-01T00:00:00.000Z',
          updated_at: '2024-01-01T00:00:00.000Z',
        },
      ],
    });
  });

  it('keeps valid messages when the live API returns updated_at as null', () => {
    useGetThreadMessages('thread-1', { enabled: true });

    const [, options] = getGeneratedHookCall();

    expect(
      options.query?.select?.({
        data: {
          thread_id: 'thread-1',
          messages: [
            {
              id: 'assistant-1',
              role: 'assistant',
              content: 'answer',
              status: 'done',
              created_at: '2024-01-01T00:00:00.000Z',
              updated_at: null,
            },
          ],
        },
      }),
    ).toEqual({
      thread_id: 'thread-1',
      messages: [
        {
          id: 'assistant-1',
          role: 'assistant',
          content: 'answer',
          status: 'done',
          created_at: '2024-01-01T00:00:00.000Z',
          updated_at: '2024-01-01T00:00:00.000Z',
        },
      ],
    });
  });

  it('uses a placeholder thread id and disables the generated query when threadId is missing', () => {
    useGetThreadMessages(null, { enabled: true });

    const [request, options] = getGeneratedHookCall();

    expect(request).toEqual({
      thread_id: '',
    });
    expect(options.query?.enabled).toBe(false);
    expect(options.query?.staleTime).toBe(0);
    expect(options.query?.refetchOnWindowFocus).toBe(false);
  });

  it('disables the thread query when chat lifecycle is disabled', () => {
    useGetThreadMessages('thread-1', { enabled: false });

    const [, options] = getGeneratedHookCall();

    expect(options.query?.enabled).toBe(false);
  });
});

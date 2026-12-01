const useMutationMock = jest.fn();
const useQueryClientMock = jest.fn();
const formatErrorMessageMock = jest.fn();
const parseApiErrorDetailMock = jest.fn();

const postApiV1MeetingMock = jest.fn();
const usePatchApiV1MeetingMeetingIdMock = jest.fn();
const useDeleteApiV1MeetingMeetingIdMock = jest.fn();
const getApiV1MeetingMeetingIdMock = jest.fn();
const kubbAuthRequestClientMock = jest.fn();

const invalidateQueriesMock = jest.fn();
const getQueriesDataMock = jest.fn();
const setQueryDataMock = jest.fn();
const removeQueriesMock = jest.fn();

jest.mock('@tanstack/react-query', () => ({
  useMutation: (config: unknown) => useMutationMock(config),
  useQueryClient: () => useQueryClientMock(),
}));

jest.mock('@/shared/api/kubb', () => ({
  postApiV1Meeting: (...args: unknown[]) => postApiV1MeetingMock(...args),
  usePatchApiV1MeetingMeetingId: (...args: unknown[]) => usePatchApiV1MeetingMeetingIdMock(...args),
  useDeleteApiV1MeetingMeetingId: (...args: unknown[]) => useDeleteApiV1MeetingMeetingIdMock(...args),
  getApiV1MeetingMeetingId: (...args: unknown[]) => getApiV1MeetingMeetingIdMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: (...args: unknown[]) => kubbAuthRequestClientMock(...args),
}));

jest.mock('@/shared/api/query-client', () => ({
  queryClient: {
    invalidateQueries: (...args: unknown[]) => invalidateQueriesMock(...args),
    getQueriesData: (...args: unknown[]) => getQueriesDataMock(...args),
    setQueryData: (...args: unknown[]) => setQueryDataMock(...args),
    removeQueries: (...args: unknown[]) => removeQueriesMock(...args),
  },
}));

jest.mock('@/features/auth', () => ({
  formatErrorMessage: (...args: unknown[]) => formatErrorMessageMock(...args),
}));

jest.mock('@/shared/api/parse-api-error', () => ({
  parseApiError: (...args: unknown[]) => parseApiErrorDetailMock(...args),
}));

import { useCreateMeeting } from '@/features/meetings/core/use-create-meeting';
import { useDeleteMeeting } from '@/features/meetings/core/use-delete-meeting';
import { useUpdateMeeting } from '@/features/meetings/core/use-update-meeting';
import { useUpdateMeetingSummary } from '@/features/meetings/core/use-update-meeting-summary';
import { createGetQueryKey } from '@/shared/api/query-key-utils';

type MutationLike = {
  mutate: jest.Mock;
  mutateAsync: jest.Mock<Promise<unknown>, [unknown, unknown?]>;
  isPending: boolean;
  isSuccess: boolean;
  isError: boolean;
  error?: unknown;
  data?: unknown;
};

type UseMutationConfig = {
  mutationFn: (variables: unknown) => Promise<unknown>;
  onSuccess?: (data: unknown, variables: unknown) => Promise<void> | void;
};

type GeneratedMutationOptions = {
  client: {
    client: unknown;
  };
  mutation?: {
    onSuccess?: (data: unknown, variables: unknown) => Promise<void> | void;
    onError?: (error: unknown) => void;
  };
};

const createMutation = (overrides: Partial<MutationLike> = {}): MutationLike => ({
  mutate: jest.fn(),
  mutateAsync: jest.fn(async () => ({})),
  isPending: false,
  isSuccess: false,
  isError: false,
  error: undefined,
  data: undefined,
  ...overrides,
});

const getMutationConfig = () => useMutationMock.mock.calls[0][0] as UseMutationConfig;

describe('TASK-055 meetings REST hooks migration to kubb', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    useMutationMock.mockReturnValue(createMutation());
    useQueryClientMock.mockReturnValue({
      invalidateQueries: invalidateQueriesMock,
      getQueriesData: getQueriesDataMock,
    });

    parseApiErrorDetailMock.mockReturnValue({});
    formatErrorMessageMock.mockReturnValue(undefined);

    postApiV1MeetingMock.mockResolvedValue({ data: { id: 'meeting-1' } });
    getApiV1MeetingMeetingIdMock.mockResolvedValue({ data: { id: 'meeting-1', project_id: 'project-10' } });
    kubbAuthRequestClientMock.mockResolvedValue({ data: { summary: 'ok' } });
    usePatchApiV1MeetingMeetingIdMock.mockReturnValue(createMutation());
    useDeleteApiV1MeetingMeetingIdMock.mockReturnValue(createMutation());

    getQueriesDataMock.mockReturnValue([]);
  });

  it('useCreateMeeting uses kubb POST and keeps list invalidation/query wrappers', async () => {
    const mutation = createMutation();
    useMutationMock.mockReturnValue(mutation);

    const hook = useCreateMeeting();
    const mutationConfig = getMutationConfig();

    const payload = {
      title: 'Meeting title',
      status: 'active',
    };

    await mutationConfig.mutationFn(payload);

    expect(postApiV1MeetingMock).toHaveBeenCalledWith(
      {
        data: payload,
      },
      expect.anything(),
    );
    const postConfig = postApiV1MeetingMock.mock.calls[0][1] as { client?: unknown };
    expect(typeof postConfig.client).toBe('function');

    await mutationConfig.onSuccess?.({}, payload);

    expect(invalidateQueriesMock).toHaveBeenCalledTimes(2);
    const firstCallOptions = invalidateQueriesMock.mock.calls[0][0] as {
      predicate: (query: { queryKey: unknown[] }) => boolean;
    };
    expect(firstCallOptions.predicate({ queryKey: createGetQueryKey('/api/v1/meeting/') })).toBe(true);
    expect(firstCallOptions.predicate({ queryKey: ['meetings', 'search', 'created_at', 'desc'] })).toBe(true);
    expect(
      firstCallOptions.predicate({
        queryKey: createGetQueryKey('/api/v1/meeting/{meeting_id}/', {
          path: { meeting_id: 'meeting-1' },
        }),
      }),
    ).toBe(false);

    const secondCallOptions = invalidateQueriesMock.mock.calls[1][0] as {
      predicate: (query: { queryKey: unknown[] }) => boolean;
    };
    expect(
      secondCallOptions.predicate({
        queryKey: createGetQueryKey('/api/v1/project/{project_id}/meeting/', {
          path: { project_id: 'project-1' },
        }),
      }),
    ).toBe(true);
    expect(secondCallOptions.predicate({ queryKey: ['project-meetings', 'project-1'] })).toBe(true);

    const createPayload = payload as unknown as Parameters<typeof hook.createMeeting>[0];
    hook.createMeeting(createPayload);
    expect(mutation.mutate).toHaveBeenCalledWith(payload);

    await hook.createMeetingAsync(createPayload);
    expect(mutation.mutateAsync).toHaveBeenCalledWith(payload);
  });

  it('useUpdateMeeting uses kubb PATCH and preserves invalidate predicate contract', async () => {
    const mutation = createMutation();
    usePatchApiV1MeetingMeetingIdMock.mockReturnValue(mutation);

    useUpdateMeeting();
    expect(usePatchApiV1MeetingMeetingIdMock).toHaveBeenCalledWith({
      client: {
        client: expect.any(Function),
      },
      mutation: {
        onSuccess: expect.any(Function),
      },
    });
    const mutationConfig = usePatchApiV1MeetingMeetingIdMock.mock.calls[0][0] as GeneratedMutationOptions;
    const body = {
      title: 'Updated title',
      status: 'active',
    };

    await mutationConfig.mutation?.onSuccess?.({}, { meeting_id: 'meeting-1', data: body });
    expect(invalidateQueriesMock).toHaveBeenCalledTimes(2);

    const meetingsPredicate = invalidateQueriesMock.mock.calls[0][0].predicate as (
      query: { queryKey: unknown[] },
    ) => boolean;
    expect(meetingsPredicate({ queryKey: createGetQueryKey('/api/v1/meeting/') })).toBe(true);
    expect(
      meetingsPredicate({
        queryKey: createGetQueryKey('/api/v1/meeting/{meeting_id}/', {
          path: { meeting_id: 'meeting-1' },
        }),
      }),
    ).toBe(true);
    expect(
      meetingsPredicate({
        queryKey: createGetQueryKey('/api/v1/meeting/{meeting_id}/', {
          path: { meeting_id: 'meeting-2' },
        }),
      }),
    ).toBe(false);

    const projectMeetingsPredicate = invalidateQueriesMock.mock.calls[1][0].predicate as (
      query: { queryKey: unknown[] },
    ) => boolean;
    expect(projectMeetingsPredicate({ queryKey: ['project-meetings', 'project-2'] })).toBe(true);
    expect(
      projectMeetingsPredicate({
        queryKey: createGetQueryKey('/api/v1/project/{project_id}/meeting/', {
          path: { project_id: 'project-2' },
        }),
      }),
    ).toBe(true);
  });

  it('useDeleteMeeting uses kubb DELETE and keeps list/detail/project invalidation behavior', async () => {
    const mutation = createMutation();
    useDeleteApiV1MeetingMeetingIdMock.mockReturnValue(mutation);

    const hook = useDeleteMeeting();
    expect(useDeleteApiV1MeetingMeetingIdMock).toHaveBeenCalledWith({
      client: {
        client: expect.any(Function),
      },
    });

    hook.deleteMeeting('meeting-1');

    expect(mutation.mutate).toHaveBeenCalledWith({ meeting_id: 'meeting-1' }, expect.anything());
    const mutateOptions = mutation.mutate.mock.calls[0][1] as { onSuccess?: unknown };
    expect(typeof mutateOptions.onSuccess).toBe('function');

    await hook.deleteMeetingAsync('meeting-2');
    expect(mutation.mutateAsync).toHaveBeenCalledWith({ meeting_id: 'meeting-2' }, expect.anything());
    const mutateAsyncOptions = mutation.mutateAsync.mock.calls[0][1] as { onError?: unknown };
    expect(typeof mutateAsyncOptions.onError).toBe('function');
  });

  it('useUpdateMeetingSummary uses kubb auth request client and removes unsafe summary casts', async () => {
    const mutation = createMutation();
    useMutationMock.mockReturnValue(mutation);

    const hook = useUpdateMeetingSummary();
    const mutationConfig = getMutationConfig();

    const summaryPayload = {
      contain: 'contain',
      summary: 'summary',
      to_do: [],
      transcribe: [],
    };

    await mutationConfig.mutationFn({
      meetingId: 'meeting id/42',
      body: summaryPayload,
    });

    expect(kubbAuthRequestClientMock).toHaveBeenCalledWith({
      method: 'PATCH',
      url: '/api/v1/meeting/meeting%20id%2F42/summary/',
      data: summaryPayload,
    });

    const updatePayload = summaryPayload as unknown as Parameters<typeof hook.updateSummary>[1];
    hook.updateSummary('meeting-1', updatePayload);
    expect(mutation.mutate).toHaveBeenCalledWith({
      meetingId: 'meeting-1',
      body: summaryPayload,
    });

    await hook.updateSummaryAsync('meeting-1', updatePayload);
    expect(mutation.mutateAsync).toHaveBeenCalledWith({
      meetingId: 'meeting-1',
      body: summaryPayload,
    });
  });
});

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const useMemoMock = jest.fn();
const useCallbackMock = jest.fn();

const useCurrentUserMock = jest.fn();
const useMeetingParticipantsMock = jest.fn();
const useProjectUsersMock = jest.fn();
const useListCompanyUsersMock = jest.fn();

const usePostApiV1MeetingUserMeetingIdAddUsersMock = jest.fn();
const useDeleteApiV1MeetingUserMeetingIdUserIdMock = jest.fn();

const invalidateQueriesMock = jest.fn();

jest.mock('react', () => ({
  useMemo: <T>(factory: () => T) => useMemoMock(factory),
  useCallback: <T extends (...args: never[]) => unknown>(callback: T) => useCallbackMock(callback),
}));

jest.mock('@/features/auth', () => ({
  useCurrentUser: (...args: unknown[]) => useCurrentUserMock(...args),
}));

jest.mock('@/features/company', () => ({
  useListCompanyUsers: (...args: unknown[]) => useListCompanyUsersMock(...args),
}));

jest.mock('@/features/projects', () => ({
  useProjectUsers: (...args: unknown[]) => useProjectUsersMock(...args),
}));

jest.mock('@/features/meetings/members/model/hooks/use-meeting-participants', () => ({
  useMeetingParticipants: (...args: unknown[]) => useMeetingParticipantsMock(...args),
}));

jest.mock('@/shared/api/kubb', () => ({
  usePostApiV1MeetingUserMeetingIdAddUsers: (...args: unknown[]) =>
    usePostApiV1MeetingUserMeetingIdAddUsersMock(...args),
  useDeleteApiV1MeetingUserMeetingIdUserId: (...args: unknown[]) =>
    useDeleteApiV1MeetingUserMeetingIdUserIdMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: { id: 'kubb-auth-client' },
}));

jest.mock('@/shared/api/query-client', () => ({
  queryClient: {
    invalidateQueries: (...args: unknown[]) => invalidateQueriesMock(...args),
  },
}));

import { useMeetingParticipantsAdapter } from '@/features/meetings/members/model/hooks/use-meeting-participants-adapter';

type MutationLike = {
  mutateAsync: jest.Mock<Promise<unknown>, [unknown]>;
  isPending: boolean;
  error?: unknown;
};

const createMutation = (overrides: Partial<MutationLike> = {}): MutationLike => ({
  mutateAsync: jest.fn(async () => undefined),
  isPending: false,
  error: undefined,
  ...overrides,
});

describe('useMeetingParticipantsAdapter', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    useMemoMock.mockImplementation(<T>(factory: () => T) => factory());
    useCallbackMock.mockImplementation(<T extends (...args: never[]) => unknown>(callback: T) => callback);

    useCurrentUserMock.mockReturnValue({
      user: {
        id: 'owner-1',
        role: 'admin',
        company_id: 'company-1',
      },
    });
    useMeetingParticipantsMock.mockReturnValue({
      currentUserId: 'owner-1',
      currentParticipant: {
        id: 'owner-1',
        role: 'admin',
        roleKey: 'admin',
        isCreator: true,
      },
      error: null,
      isLoading: false,
      participants: [
        {
          id: 'owner-1',
          role: 'admin',
          roleKey: 'admin',
          isCreator: true,
        },
      ],
    });
    useProjectUsersMock.mockReturnValue({
      users: [{ user_id: 'project-user-1', email: 'project@example.com', full_name: 'Project User' }],
      isLoading: false,
      isError: false,
    });
    useListCompanyUsersMock.mockReturnValue({
      users: [{ id: 'candidate-1', email: 'candidate@example.com', full_name: 'Candidate User' }],
      isLoading: false,
    });

    usePostApiV1MeetingUserMeetingIdAddUsersMock.mockReturnValue(createMutation());
    useDeleteApiV1MeetingUserMeetingIdUserIdMock.mockReturnValue(createMutation());
    invalidateQueriesMock.mockResolvedValue(undefined);
  });

  it('wires generated meeting participant mutations with auth client and invalidates participant caches after add/remove', async () => {
    const addMutation = createMutation();
    const deleteMutation = createMutation();

    usePostApiV1MeetingUserMeetingIdAddUsersMock.mockReturnValue(addMutation);
    useDeleteApiV1MeetingUserMeetingIdUserIdMock.mockReturnValue(deleteMutation);

    const adapter = useMeetingParticipantsAdapter('meeting-1', 'project-1', 'company-1', true);

    expect(usePostApiV1MeetingUserMeetingIdAddUsersMock).toHaveBeenCalledWith({
      client: {
        client: { id: 'kubb-auth-client' },
      },
    });
    expect(useDeleteApiV1MeetingUserMeetingIdUserIdMock).toHaveBeenCalledWith({
      client: {
        client: { id: 'kubb-auth-client' },
      },
    });

    await adapter.addParticipant({
      id: 'candidate-1',
      name: 'Candidate User',
      email: 'candidate@example.com',
    });
    expect(addMutation.mutateAsync).toHaveBeenCalledWith({
      meeting_id: 'meeting-1',
      data: ['candidate-1'],
    });

    await adapter.removeParticipant('owner-1');
    expect(deleteMutation.mutateAsync).toHaveBeenCalledWith({
      meeting_id: 'meeting-1',
      user_id: 'owner-1',
    });

    expect(invalidateQueriesMock).toHaveBeenCalledTimes(4);
  });

  it('does not trigger generated add mutation for duplicate meeting/project participants', async () => {
    const addMutation = createMutation();
    usePostApiV1MeetingUserMeetingIdAddUsersMock.mockReturnValue(addMutation);
    useMeetingParticipantsMock.mockReturnValue({
      currentUserId: 'owner-1',
      currentParticipant: {
        id: 'owner-1',
        role: 'member',
        roleKey: 'member',
        isCreator: false,
      },
      error: null,
      isLoading: false,
      participants: [
        {
          id: 'candidate-1',
          role: 'member',
          roleKey: 'member',
          isCreator: false,
        },
      ],
    });

    const adapter = useMeetingParticipantsAdapter('meeting-1', 'project-1', 'company-1', true);
    await adapter.addParticipant({
      id: 'candidate-1',
      name: 'Candidate User',
      email: 'candidate@example.com',
    });

    expect(addMutation.mutateAsync).not.toHaveBeenCalled();
    expect(invalidateQueriesMock).not.toHaveBeenCalled();
  });
});

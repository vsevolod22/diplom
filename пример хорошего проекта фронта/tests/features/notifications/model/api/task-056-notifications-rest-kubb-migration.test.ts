const useQueryMock = jest.fn();
const useMutationMock = jest.fn();

const getApiV1NotificationsQueryKeyMock = jest.fn();
const getApiV1NotificationsQueryOptionsMock = jest.fn();
const getApiV1NotificationsCountersQueryKeyMock = jest.fn();
const getApiV1NotificationsCountersQueryOptionsMock = jest.fn();
const usePatchApiV1NotificationsNotificationIdReadMock = jest.fn();
const usePatchApiV1NotificationsNotificationIdAckMock = jest.fn();
const usePostApiV1NotificationsClearAllMock = jest.fn();
const usePostApiV1NotificationsClearGroupGroupMock = jest.fn();
const usePostApiV1NotificationsClearMock = jest.fn();
const useDeleteApiV1NotificationsNotificationIdMock = jest.fn();

const adaptNotificationsListResponseMock = jest.fn();
const adaptNotificationCountersResponseMock = jest.fn();

const kubbAuthRequestClientMock = { id: 'kubb-auth-client' };

jest.mock('@tanstack/react-query', () => ({
  useQuery: (config: unknown) => useQueryMock(config),
  useMutation: (config: unknown) => useMutationMock(config),
  queryOptions: (config: unknown) => config,
}));

jest.mock('@/shared/api/kubb', () => ({
  getApiV1NotificationsQueryKey: (...args: unknown[]) => getApiV1NotificationsQueryKeyMock(...args),
  getApiV1NotificationsQueryOptions: (...args: unknown[]) => getApiV1NotificationsQueryOptionsMock(...args),
  getApiV1NotificationsCountersQueryKey: (...args: unknown[]) =>
    getApiV1NotificationsCountersQueryKeyMock(...args),
  getApiV1NotificationsCountersQueryOptions: (...args: unknown[]) =>
    getApiV1NotificationsCountersQueryOptionsMock(...args),
  usePatchApiV1NotificationsNotificationIdRead: (...args: unknown[]) =>
    usePatchApiV1NotificationsNotificationIdReadMock(...args),
  usePatchApiV1NotificationsNotificationIdAck: (...args: unknown[]) =>
    usePatchApiV1NotificationsNotificationIdAckMock(...args),
  usePostApiV1NotificationsClearAll: (...args: unknown[]) => usePostApiV1NotificationsClearAllMock(...args),
  usePostApiV1NotificationsClearGroupGroup: (...args: unknown[]) =>
    usePostApiV1NotificationsClearGroupGroupMock(...args),
  usePostApiV1NotificationsClear: (...args: unknown[]) => usePostApiV1NotificationsClearMock(...args),
  useDeleteApiV1NotificationsNotificationId: (...args: unknown[]) =>
    useDeleteApiV1NotificationsNotificationIdMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: kubbAuthRequestClientMock,
}));

jest.mock('@/features/notifications/model/notification-dialog-adapter', () => ({
  adaptNotificationsListResponse: (...args: unknown[]) => adaptNotificationsListResponseMock(...args),
  adaptNotificationCountersResponse: (...args: unknown[]) => adaptNotificationCountersResponseMock(...args),
}));

import {
  DEFAULT_NOTIFICATIONS_LIMIT,
  notificationsQueryOptions,
  useNotificationsQuery,
} from '@/features/notifications/model/api/use-notifications-query';
import { useNotificationCountersQuery } from '@/features/notifications/model/api/use-notification-counters-query';
import { createGetQueryKey } from '@/shared/api/query-key-utils';
import { useMarkNotificationRead } from '@/features/notifications/model/api/use-mark-notification-read';
import { useMarkNotificationAck } from '@/features/notifications/model/api/use-mark-notification-ack';
import { useClearAllNotifications } from '@/features/notifications/model/api/use-clear-all-notifications';
import { useClearNotificationsGroup } from '@/features/notifications/model/api/use-clear-notifications-group';
import { useClearInfoNotifications } from '@/features/notifications/model/api/use-clear-info-notifications';
import { useArchiveNotification } from '@/features/notifications/model/api/use-archive-notification';

type QueryLike = {
  data?: unknown;
  isLoading: boolean;
  isFetching: boolean;
  isPending: boolean;
  isError: boolean;
  refetch: jest.Mock;
};

type MutationLike = {
  mutateAsync: jest.Mock<Promise<unknown>, [unknown?]>;
  isPending: boolean;
  isError: boolean;
  error?: unknown;
};

type QueryConfig = {
  queryKey: unknown[];
  queryFn: () => Promise<unknown>;
  enabled?: boolean;
  retry?: number;
  select?: (value: unknown) => unknown;
};

const createQueryResult = (overrides: Partial<QueryLike> = {}): QueryLike => ({
  data: undefined,
  isLoading: false,
  isFetching: false,
  isPending: false,
  isError: false,
  refetch: jest.fn(),
  ...overrides,
});

const createMutation = (overrides: Partial<MutationLike> = {}): MutationLike => ({
  mutateAsync: jest.fn(async () => ({})),
  isPending: false,
  isError: false,
  error: undefined,
  ...overrides,
});

const getQueryConfig = (): QueryConfig => useQueryMock.mock.calls[0][0] as QueryConfig;
describe('TASK-056 notifications list/counters queries migration to kubb', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useQueryMock.mockReturnValue(createQueryResult());
    getApiV1NotificationsQueryKeyMock.mockImplementation((params?: Record<string, unknown>) =>
      createGetQueryKey('/api/v1/notifications/', { query: params ?? {} }),
    );
    getApiV1NotificationsQueryOptionsMock.mockReturnValue({
      queryKey: createGetQueryKey('/api/v1/notifications/', { query: {} }),
      queryFn: jest.fn(async () => ({ data: { items: [] } })),
    });
    getApiV1NotificationsCountersQueryKeyMock.mockReturnValue(
      createGetQueryKey('/api/v1/notifications/counters/'),
    );
    getApiV1NotificationsCountersQueryOptionsMock.mockReturnValue({
      queryKey: createGetQueryKey('/api/v1/notifications/counters/'),
      queryFn: jest.fn(async () => ({ data: { unread: 0 } })),
    });
    adaptNotificationsListResponseMock.mockImplementation((value: unknown) => value);
    adaptNotificationCountersResponseMock.mockImplementation((value: unknown) => value);
  });

  it('notificationsQueryOptions keeps query key contract and uses kubb endpoint', async () => {
    const generatedQueryFn = jest.fn(async () => ({ data: { items: [] } }));
    getApiV1NotificationsQueryOptionsMock.mockReturnValueOnce({
      queryKey: createGetQueryKey('/api/v1/notifications/', { query: {} }),
      queryFn: generatedQueryFn,
    });
    const options = notificationsQueryOptions({
      limit: DEFAULT_NOTIFICATIONS_LIMIT,
    });

    expect(options.queryKey).toEqual(createGetQueryKey('/api/v1/notifications/', { query: {} }));

    await options.queryFn();

    expect(getApiV1NotificationsQueryOptionsMock).toHaveBeenCalledWith(
      {
        params: {},
      },
      {
        client: kubbAuthRequestClientMock,
      },
    );
    expect(generatedQueryFn).toHaveBeenCalledWith({});
  });

  it('useNotificationsQuery keeps enabled/retry and select adapter wiring', () => {
    useNotificationsQuery({
      limit: 25,
      enabled: true,
    });

    const queryConfig = getQueryConfig();
    expect(queryConfig.enabled).toBe(true);
    expect(queryConfig.retry).toBe(1);
    expect(queryConfig.select?.({ items: [{ id: 'n-1' }] })).toEqual({
      items: [{ id: 'n-1' }],
    });
    expect(adaptNotificationsListResponseMock).toHaveBeenCalledWith({
      items: [{ id: 'n-1' }],
    });
  });

  it('useNotificationCountersQuery keeps query key and kubb query function', async () => {
    const generatedQueryFn = jest.fn(async () => ({ data: { unread: 0 } }));
    getApiV1NotificationsCountersQueryOptionsMock.mockReturnValueOnce({
      queryKey: createGetQueryKey('/api/v1/notifications/counters/'),
      queryFn: generatedQueryFn,
    });
    useNotificationCountersQuery();
    const queryConfig = getQueryConfig();

    expect(queryConfig.queryKey).toEqual(createGetQueryKey('/api/v1/notifications/counters/'));
    expect(queryConfig.retry).toBe(1);
    expect(queryConfig.select?.({ unread: 5 })).toEqual({ unread: 5 });
    expect(adaptNotificationCountersResponseMock).toHaveBeenCalledWith({ unread: 5 });

    await queryConfig.queryFn();
    expect(getApiV1NotificationsCountersQueryOptionsMock).toHaveBeenCalledWith({
      client: kubbAuthRequestClientMock,
    });
    expect(generatedQueryFn).toHaveBeenCalledWith({});
  });
});

describe('TASK-056 notifications mutations migration to kubb', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useMutationMock.mockReturnValue(createMutation());
    usePatchApiV1NotificationsNotificationIdReadMock.mockReturnValue(createMutation());
    usePatchApiV1NotificationsNotificationIdAckMock.mockReturnValue(createMutation());
    usePostApiV1NotificationsClearAllMock.mockReturnValue(createMutation());
    usePostApiV1NotificationsClearGroupGroupMock.mockReturnValue(createMutation());
    usePostApiV1NotificationsClearMock.mockReturnValue(createMutation());
    useDeleteApiV1NotificationsNotificationIdMock.mockReturnValue(createMutation());
  });

  it('useMarkNotificationRead uses generated kubb patch hook and keeps wrapper signature', async () => {
    const mutation = createMutation();
    usePatchApiV1NotificationsNotificationIdReadMock.mockReturnValue(mutation);

    const hook = useMarkNotificationRead();

    expect(usePatchApiV1NotificationsNotificationIdReadMock).toHaveBeenCalledWith(
      {
        client: {
          client: kubbAuthRequestClientMock,
        },
      },
    );

    await hook.markNotificationReadAsync('notif-2');
    expect(mutation.mutateAsync).toHaveBeenCalledWith({ notification_id: 'notif-2' });
  });

  it('useMarkNotificationAck uses generated kubb patch hook and keeps wrapper signature', async () => {
    const mutation = createMutation();
    usePatchApiV1NotificationsNotificationIdAckMock.mockReturnValue(mutation);

    const hook = useMarkNotificationAck();

    expect(usePatchApiV1NotificationsNotificationIdAckMock).toHaveBeenCalledWith(
      {
        client: {
          client: kubbAuthRequestClientMock,
        },
      },
    );

    await hook.markNotificationAckAsync('notif-2');
    expect(mutation.mutateAsync).toHaveBeenCalledWith({ notification_id: 'notif-2' });
  });

  it('useClearAllNotifications uses generated kubb clear-all hook and keeps wrapper signature', async () => {
    const mutation = createMutation();
    usePostApiV1NotificationsClearAllMock.mockReturnValue(mutation);

    const hook = useClearAllNotifications();

    expect(usePostApiV1NotificationsClearAllMock).toHaveBeenCalledWith({
      client: {
        client: kubbAuthRequestClientMock,
      },
    });

    await hook.clearAllNotificationsAsync();
    expect(mutation.mutateAsync).toHaveBeenCalledWith();
  });

  it('useClearNotificationsGroup uses generated kubb clear-group hook and keeps wrapper signature', async () => {
    const mutation = createMutation();
    usePostApiV1NotificationsClearGroupGroupMock.mockReturnValue(mutation);

    const hook = useClearNotificationsGroup();

    expect(usePostApiV1NotificationsClearGroupGroupMock).toHaveBeenCalledWith(
      {
        client: {
          client: kubbAuthRequestClientMock,
        },
      },
    );

    await hook.clearNotificationsGroupAsync('info');
    expect(mutation.mutateAsync).toHaveBeenCalledWith({ group: 'info' });
  });

  it('useClearInfoNotifications uses generated kubb clear-info hook and keeps wrapper signature', async () => {
    const mutation = createMutation();
    usePostApiV1NotificationsClearMock.mockReturnValue(mutation);

    const hook = useClearInfoNotifications();

    expect(usePostApiV1NotificationsClearMock).toHaveBeenCalledWith({
      client: {
        client: kubbAuthRequestClientMock,
      },
    });

    await hook.clearInfoNotificationsAsync();
    expect(mutation.mutateAsync).toHaveBeenCalledWith();
  });

  it('useArchiveNotification uses generated kubb delete hook and keeps wrapper signature', async () => {
    const mutation = createMutation();
    useDeleteApiV1NotificationsNotificationIdMock.mockReturnValue(mutation);

    const hook = useArchiveNotification();

    expect(useDeleteApiV1NotificationsNotificationIdMock).toHaveBeenCalledWith(
      {
        client: {
          client: kubbAuthRequestClientMock,
        },
      },
    );

    await hook.archiveNotificationAsync('notif-10');
    expect(mutation.mutateAsync).toHaveBeenCalledWith({ notification_id: 'notif-10' });
  });
});

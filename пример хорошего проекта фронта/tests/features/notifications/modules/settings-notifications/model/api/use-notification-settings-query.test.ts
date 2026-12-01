const useQueryMock = jest.fn();
const queryOptionsMock = jest.fn((options: unknown) => options);
const NOTIFICATION_SETTINGS_QUERY_KEY = [{ url: '/api/v1/notification-settings/' }] as const;
const getApiV1NotificationSettingsQueryKeyMock = jest.fn(() => NOTIFICATION_SETTINGS_QUERY_KEY);
const getApiV1NotificationSettingsQueryOptionsMock = jest.fn();

const kubbAuthRequestClientMock = { id: 'kubb-auth-client' };

jest.mock('@tanstack/react-query', () => ({
  queryOptions: (options: unknown) => queryOptionsMock(options),
  useQuery: (options: unknown) => useQueryMock(options),
}));

jest.mock('@/shared/api/kubb', () => ({
  getApiV1NotificationSettingsQueryKey: (...args: unknown[]) =>
    getApiV1NotificationSettingsQueryKeyMock(...args),
  getApiV1NotificationSettingsQueryOptions: (...args: unknown[]) =>
    getApiV1NotificationSettingsQueryOptionsMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: kubbAuthRequestClientMock,
}));

import {
  notificationSettingsQueryOptions,
  useNotificationSettingsQuery,
} from '@/features/notifications/modules/settings-notifications/model/api/use-notification-settings-query';

type QueryLike = {
  data?: unknown;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  refetch: jest.Mock;
};

type QueryConfig = {
  queryKey: unknown[];
  queryFn: () => Promise<unknown>;
};

const createQueryResult = (overrides: Partial<QueryLike> = {}): QueryLike => ({
  data: undefined,
  isLoading: false,
  isFetching: false,
  isError: false,
  refetch: jest.fn(),
  ...overrides,
});

describe('TASK-056 notification settings query migration to kubb', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useQueryMock.mockReturnValue(createQueryResult());
    getApiV1NotificationSettingsQueryOptionsMock.mockReturnValue({
      queryKey: NOTIFICATION_SETTINGS_QUERY_KEY,
      queryFn: jest.fn(async () => ({ data: [{ group_key: 'system' }] })),
    });
  });

  it('keeps query key contract and uses kubb endpoint query function', async () => {
    const generatedQueryFn = jest.fn(async () => ({ data: [{ group_key: 'system' }] }));
    getApiV1NotificationSettingsQueryOptionsMock.mockReturnValueOnce({
      queryKey: NOTIFICATION_SETTINGS_QUERY_KEY,
      queryFn: generatedQueryFn,
    });
    const options = notificationSettingsQueryOptions() as QueryConfig;

    expect(queryOptionsMock).toHaveBeenCalledTimes(1);
    expect(options.queryKey).toEqual(NOTIFICATION_SETTINGS_QUERY_KEY);

    await options.queryFn();

    expect(getApiV1NotificationSettingsQueryOptionsMock).toHaveBeenCalledWith({
      client: kubbAuthRequestClientMock,
    });
    expect(generatedQueryFn).toHaveBeenCalledWith({});
  });

  it('useNotificationSettingsQuery preserves public return contract', () => {
    const refetch = jest.fn();
    useQueryMock.mockReturnValueOnce(
      createQueryResult({
        data: [{ group_key: 'system' }],
        isLoading: true,
        isFetching: true,
        isError: false,
        refetch,
      }),
    );

    const result = useNotificationSettingsQuery();

    const queryConfig = useQueryMock.mock.calls[0][0] as QueryConfig;
    expect(queryConfig.queryKey).toEqual(NOTIFICATION_SETTINGS_QUERY_KEY);
    expect(result.data).toEqual([{ group_key: 'system' }]);
    expect(result.isLoading).toBe(true);
    expect(result.isFetching).toBe(true);
    expect(result.isError).toBe(false);
    expect(result.refetch).toBe(refetch);
  });
});

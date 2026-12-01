const useQueryMock = jest.fn();
const kubbAuthRequestClientMock = jest.fn();

jest.mock('@tanstack/react-query', () => ({
  useQuery: (options: unknown) => useQueryMock(options),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: (...args: unknown[]) => kubbAuthRequestClientMock(...args),
}));

import {
  notificationSettingsSchemaQueryOptions,
  useNotificationSettingsSchemaQuery,
} from '@/features/notifications/modules/settings-notifications/model/api/use-notification-settings-schema-query';
import { createGetQueryKey } from '@/shared/api/query-key-utils';

type QueryLike = {
  data?: unknown;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  refetch: jest.Mock;
};

type QueryConfig = {
  queryKey: unknown[];
  queryFn: (context: { signal?: AbortSignal }) => Promise<unknown>;
};

const createQueryResult = (overrides: Partial<QueryLike> = {}): QueryLike => ({
  data: undefined,
  isLoading: false,
  isFetching: false,
  isError: false,
  refetch: jest.fn(),
  ...overrides,
});

describe('TASK-056 notification settings schema query migration to kubb', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useQueryMock.mockReturnValue(createQueryResult());
  });

  it('keeps query key contract and normalizes schema response from kubb request client', async () => {
    kubbAuthRequestClientMock.mockResolvedValue({
      data: [
        {
          group_key: ' system ',
          label: ' System ',
          description: '  ',
          types: ['notify', '  ', 10],
          can_disable: false,
          defaults: [
            { channel: 'ws', mode: 'immediate' },
            { channel: 'email', mode: 'off' },
            { channel: 'sms', mode: 'immediate' },
          ],
        },
        {
          group_key: '',
          label: 'ignored',
          description: 'ignored',
          types: ['ignored'],
        },
      ],
    });

    const options = notificationSettingsSchemaQueryOptions() as QueryConfig;
    const controller = new AbortController();
    const result = await options.queryFn({
      signal: controller.signal,
    });

    expect(options.queryKey).toEqual(createGetQueryKey('/api/v1/notification-settings/schema/'));
    expect(kubbAuthRequestClientMock).toHaveBeenCalledWith({
      method: 'GET',
      url: '/api/v1/notification-settings/schema/',
      signal: controller.signal,
    });
    expect(result).toEqual([
      {
        group_key: 'system',
        label: 'System',
        description: null,
        types: ['notify'],
        can_disable: false,
        defaults: {
          ws: 'immediate',
          email: 'off',
        },
      },
    ]);
  });

  it('useNotificationSettingsSchemaQuery preserves public return contract', () => {
    const refetch = jest.fn();
    useQueryMock.mockReturnValueOnce(
      createQueryResult({
        data: [{ group_key: 'system' }],
        isLoading: true,
        isFetching: false,
        isError: false,
        refetch,
      }),
    );

    const result = useNotificationSettingsSchemaQuery();
    const queryConfig = useQueryMock.mock.calls[0][0] as QueryConfig;

    expect(queryConfig.queryKey).toEqual(createGetQueryKey('/api/v1/notification-settings/schema/'));
    expect(result.data).toEqual([{ group_key: 'system' }]);
    expect(result.isLoading).toBe(true);
    expect(result.isFetching).toBe(false);
    expect(result.isError).toBe(false);
    expect(result.refetch).toBe(refetch);
  });
});

const usePutApiV1NotificationSettingsMock = jest.fn();

const kubbAuthRequestClientMock = { id: 'kubb-auth-client' };

jest.mock('@/shared/api/kubb', () => ({
  usePutApiV1NotificationSettings: (...args: unknown[]) => usePutApiV1NotificationSettingsMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: kubbAuthRequestClientMock,
}));

import { useUpdateNotificationSettings } from '@/features/notifications/modules/settings-notifications/model/use-update-notification-settings';

type MutationLike = {
  mutateAsync: jest.Mock<Promise<unknown>, [unknown]>;
  isPending: boolean;
  isError: boolean;
  error?: unknown;
};

const createMutation = (overrides: Partial<MutationLike> = {}): MutationLike => ({
  mutateAsync: jest.fn(async () => []),
  isPending: false,
  isError: false,
  error: undefined,
  ...overrides,
});

describe('TASK-056 update notification settings migration to kubb', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    usePutApiV1NotificationSettingsMock.mockReturnValue(createMutation());
  });

  it('uses generated kubb PUT mutation hook', () => {
    useUpdateNotificationSettings();

    expect(usePutApiV1NotificationSettingsMock).toHaveBeenCalledWith(
      {
        client: {
          client: kubbAuthRequestClientMock,
        },
      },
    );
  });

  it('keeps updateNotificationSettingsAsync wrapper signature', async () => {
    const mutation = createMutation();
    usePutApiV1NotificationSettingsMock.mockReturnValue(mutation);

    const hook = useUpdateNotificationSettings();
    const body = [
      {
        group_key: 'action',
      },
    ];

    await hook.updateNotificationSettingsAsync(body);

    expect(mutation.mutateAsync).toHaveBeenCalledWith({ data: body });
  });
});

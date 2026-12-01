import { expect, type BrowserContext, type Page, type Route } from '@playwright/test';

import {
  authenticationReadUserMeApiV1AuthUsersMeQueryResponseSchema,
  authenticationUpdateUserMeApiV1AuthUsersMeMutationResponseSchema,
  avatarDTOSchema,
  notificationSettingsListSettingsApiV1NotificationSettingsQueryResponseSchema,
  notificationSettingsSettingsSchemaApiV1NotificationSettingsSchemaQueryResponseSchema,
  notificationsCountersApiV1NotificationsCountersQueryResponseSchema,
  notificationsListNotificationsApiV1NotificationsQueryResponseSchema,
  settingsUpdateResponseDTOSchema,
} from '../../src/shared/api/kubb/zod';

export const APP_ORIGIN = 'http://127.0.0.1:4173';
export const TEST_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
export const TEST_USER_ID = '22222222-2222-4222-8222-222222222222';
export const TEST_USER_NAME = 'Анна Администратор';
export const TEST_USER_EMAIL = 'admin@autobrief.test';

const createJwt = () => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      exp: Math.floor(Date.now() / 1000) + 60 * 60,
    }),
  ).toString('base64url');

  return `${header}.${payload}.signature`;
};

export const createSettingsStorageState = (origin = APP_ORIGIN) => ({
  cookies: [],
  origins: [
    {
      origin,
      localStorage: [
        {
          name: 'language',
          value: 'ru',
        },
        {
          name: 'theme',
          value: 'light',
        },
        {
          name: 'auth-storage',
          value: JSON.stringify({
            state: { access_token: createJwt() },
            version: 0,
          }),
        },
      ],
    },
  ],
});

const baseCurrentUser = authenticationReadUserMeApiV1AuthUsersMeQueryResponseSchema.parse({
  id: TEST_USER_ID,
  email: TEST_USER_EMAIL,
  role: 'admin',
  is_superuser: false,
  company_id: TEST_COMPANY_ID,
  full_name: TEST_USER_NAME,
  image_url: null,
  spec: 'Руководитель',
  is_delete: false,
  lang: 'ru',
  is_meeting_notif: true,
  is_summary_notif: true,
  permissions: [],
});

const notifications = notificationsListNotificationsApiV1NotificationsQueryResponseSchema.parse({
  items: [],
  nextCursor: null,
});

const notificationCounters = notificationsCountersApiV1NotificationsCountersQueryResponseSchema.parse({
  unread: 0,
  system: 0,
  action: 0,
  info: 0,
});

const notificationSettings = notificationSettingsListSettingsApiV1NotificationSettingsQueryResponseSchema.parse([
  { id: '1', group_key: 'comments', event_key: null, channel: 'ws', mode: 'center_only' },
  { id: '2', group_key: 'meetings_changes', event_key: null, channel: 'ws', mode: 'center_only' },
  { id: '3', group_key: 'projects_changes', event_key: null, channel: 'ws', mode: 'center_only' },
  { id: '4', group_key: 'platform_updates', event_key: null, channel: 'ws', mode: 'center_only' },
  { id: '5', group_key: 'meeting_summary', event_key: null, channel: 'ws', mode: 'center_only' },
  { id: '6', group_key: 'tasks', event_key: null, channel: 'ws', mode: 'center_only' },
  { id: '7', group_key: 'projects_meetings', event_key: null, channel: 'ws', mode: 'center_only' },
  { id: '8', group_key: 'roles_access', event_key: null, channel: 'ws', mode: 'center_only' },
]);

const notificationSettingsSchema =
  notificationSettingsSettingsSchemaApiV1NotificationSettingsSchemaQueryResponseSchema.parse([
    {
      group_key: 'comments',
      label: 'Комментарии',
      description: 'Настройки уведомлений о комментариях',
      types: ['comments'],
      can_disable: true,
      defaults: { ws: true, email: false },
    },
  ]);

const fulfillJson = async (route: Route, status: number, data: unknown) => {
  await route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(data),
  });
};

export const installTimerFreeze = async (context: BrowserContext) => {
  await context.addInitScript(() => {
    const nativeSetInterval = window.setInterval;

    window.setInterval = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
      if (timeout === 1000) {
        return 0;
      }

      return nativeSetInterval(handler, timeout, ...args);
    }) as typeof window.setInterval;
  });
};

export const installWebSocketStub = async (context: BrowserContext) => {
  await context.addInitScript(() => {
    class MockWebSocket {
      static CONNECTING = 0;
      static OPEN = 1;
      static CLOSING = 2;
      static CLOSED = 3;

      url: string;
      readyState = MockWebSocket.CONNECTING;
      binaryType: BinaryType = 'blob';
      bufferedAmount = 0;
      extensions = '';
      protocol = '';
      onopen: ((event: Event) => void) | null = null;
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      onclose: ((event: CloseEvent) => void) | null = null;

      constructor(url: string) {
        this.url = url;
        queueMicrotask(() => {
          this.readyState = MockWebSocket.OPEN;
          this.onopen?.(new Event('open'));
        });
      }

      addEventListener() {}

      removeEventListener() {}

      dispatchEvent() {
        return true;
      }

      send() {}

      close() {
        this.readyState = MockWebSocket.CLOSED;
        this.onclose?.(new CloseEvent('close'));
      }
    }

    Object.defineProperty(window, 'WebSocket', {
      writable: true,
      value: MockWebSocket,
    });
  });
};

interface SettingsApiMockOptions {
  currentUser?: Partial<typeof baseCurrentUser>;
  notificationSettingsStatus?: number;
  notificationSettingsData?: typeof notificationSettings;
  updateUserStatus?: number;
  updateUserDetail?: string;
  avatarUploadStatus?: number;
}

const buildCurrentUser = (overrides?: Partial<typeof baseCurrentUser>) =>
  authenticationReadUserMeApiV1AuthUsersMeQueryResponseSchema.parse({
    ...baseCurrentUser,
    ...overrides,
  });

export const mockSettingsApi = async (context: BrowserContext, options: SettingsApiMockOptions = {}) => {
  const currentUser = buildCurrentUser(options.currentUser);
  const notificationSettingsStatus = options.notificationSettingsStatus ?? 200;
  const updateUserStatus = options.updateUserStatus ?? 200;
  const avatarUploadStatus = options.avatarUploadStatus ?? 200;
  const nextNotificationSettings = options.notificationSettingsData ?? notificationSettings;

  await context.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (url.pathname === '/api/v1/auth/users/me/' && method === 'GET') {
      await fulfillJson(route, 200, currentUser);
      return;
    }

    if (url.pathname === '/api/v1/auth/users/me/' && method === 'PATCH') {
      await fulfillJson(
        route,
        updateUserStatus,
        updateUserStatus === 200
          ? authenticationUpdateUserMeApiV1AuthUsersMeMutationResponseSchema.parse({
              ...currentUser,
              ...JSON.parse(route.request().postData() ?? '{}'),
            })
          : {
              detail: [
                {
                  loc: ['body', 'email'],
                  msg: options.updateUserDetail ?? 'Email already exists',
                  type: 'value_error',
                },
              ],
            },
      );
      return;
    }

    if (url.pathname === '/api/v1/auth/users/me/avatar/' && method === 'POST') {
      await fulfillJson(
        route,
        avatarUploadStatus,
        avatarUploadStatus === 200
          ? avatarDTOSchema.parse({
              url: `${APP_ORIGIN}/avatars/settings-test.png`,
            })
          : { detail: 'Avatar upload failed' },
      );
      return;
    }

    if (url.pathname === '/api/v1/notifications/' && method === 'GET') {
      await fulfillJson(route, 200, notifications);
      return;
    }

    if (url.pathname === '/api/v1/notifications/counters/' && method === 'GET') {
      await fulfillJson(route, 200, notificationCounters);
      return;
    }

    if (url.pathname === '/api/v1/notification-settings/' && method === 'GET') {
      await fulfillJson(
        route,
        notificationSettingsStatus,
        notificationSettingsStatus === 200 ? nextNotificationSettings : { detail: 'Settings load failed' },
      );
      return;
    }

    if (url.pathname === '/api/v1/notification-settings/' && method === 'PUT') {
      await fulfillJson(
        route,
        200,
        settingsUpdateResponseDTOSchema.parse({
          updated: 1,
          items: nextNotificationSettings,
        }),
      );
      return;
    }

    if (url.pathname === '/api/v1/notification-settings/schema/' && method === 'GET') {
      await fulfillJson(route, 200, notificationSettingsSchema);
      return;
    }

    await fulfillJson(route, 404, {
      detail: `Unhandled mock: ${method} ${url.pathname}`,
    });
  });
};

export const stabilizePage = async (page: Page) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await page.addStyleTag({
    content: `
      *,
      *::before,
      *::after {
        animation: none !important;
        transition: none !important;
        caret-color: transparent !important;
      }
    `,
  });

  await page.evaluate(async () => {
    if (document.fonts) {
      await document.fonts.ready;
    }
  });
};

export const expectStableScreenshot = async (page: Page, snapshotName: string) => {
  await stabilizePage(page);

  await expect(page).toHaveScreenshot(snapshotName, {
    fullPage: true,
    animations: 'disabled',
    caret: 'hide',
    scale: 'css',
  });
};

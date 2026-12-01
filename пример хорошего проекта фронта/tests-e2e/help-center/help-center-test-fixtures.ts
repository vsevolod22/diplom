import { expect, type BrowserContext, type Page, type Route } from '@playwright/test';

import {
  authenticationReadUserMeApiV1AuthUsersMeQueryResponseSchema,
  notificationSettingsListSettingsApiV1NotificationSettingsQueryResponseSchema,
  notificationsCountersApiV1NotificationsCountersQueryResponseSchema,
  notificationsListNotificationsApiV1NotificationsQueryResponseSchema,
  ticketCreateTicketApiV1TicketMutationResponseSchema,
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

export const createHelpCenterStorageState = (origin = APP_ORIGIN) => ({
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

const notificationSettings = notificationSettingsListSettingsApiV1NotificationSettingsQueryResponseSchema.parse(
  [],
);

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

interface HelpCenterApiMockOptions {
  currentUser?: Partial<typeof baseCurrentUser>;
  createTicketStatus?: number;
  createTicketDetail?: string;
}

const buildCurrentUser = (overrides?: Partial<typeof baseCurrentUser>) =>
  authenticationReadUserMeApiV1AuthUsersMeQueryResponseSchema.parse({
    ...baseCurrentUser,
    ...overrides,
  });

export const mockHelpCenterApi = async (
  context: BrowserContext,
  options: HelpCenterApiMockOptions = {},
) => {
  const currentUser = buildCurrentUser(options.currentUser);
  const createTicketStatus = options.createTicketStatus ?? 200;

  await context.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (url.pathname === '/api/v1/auth/users/me/' && method === 'GET') {
      await fulfillJson(route, 200, currentUser);
      return;
    }

    if (url.pathname === '/api/v1/ticket/' && method === 'POST') {
      await fulfillJson(
        route,
        createTicketStatus,
        createTicketStatus === 200
          ? ticketCreateTicketApiV1TicketMutationResponseSchema.parse({
              id: '55555555-5555-4555-8555-555555555555',
              tema: 'technical-issue',
              work_email: currentUser.email ?? TEST_USER_EMAIL,
              company: 'АвтоБриф',
              position: currentUser.spec ?? 'Не указано',
              content: 'Test support request',
            })
          : { detail: options.createTicketDetail ?? 'Support request failed' },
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
      await fulfillJson(route, 200, notificationSettings);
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

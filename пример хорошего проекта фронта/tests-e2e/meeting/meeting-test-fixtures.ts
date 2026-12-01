import { expect, type BrowserContext, type Page, type Route } from '@playwright/test';

import {
  authenticationRouterRefreshTokenApiV1AuthTokenRefreshMutationResponseSchema,
  authenticationReadUserMeApiV1AuthUsersMeQueryResponseSchema,
  meetingListResponseDTOSchema,
  notificationSettingsListSettingsApiV1NotificationSettingsQueryResponseSchema,
  notificationsCountersApiV1NotificationsCountersQueryResponseSchema,
  notificationsListNotificationsApiV1NotificationsQueryResponseSchema,
  projectsGetListProjectsApiV1ProjectQueryResponseSchema,
} from '../../src/shared/api/kubb/zod';

export const APP_ORIGIN = 'http://127.0.0.1:4173';
export const TEST_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
export const TEST_USER_ID = '22222222-2222-4222-8222-222222222222';
export const TEST_PROJECT_ID = '33333333-3333-4333-8333-333333333333';
export const TEST_MEETING_ALPHA_ID = '44444444-4444-4444-8444-444444444444';
export const TEST_MEETING_BETA_ID = '55555555-5555-4555-8555-555555555555';

const FIXED_TIME = '2026-04-06T09:00:00.000Z';

const createJwt = () => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      exp: Math.floor(new Date('2030-01-01T00:00:00.000Z').valueOf() / 1000),
    }),
  ).toString('base64url');

  return `${header}.${payload}.signature`;
};

export const createMeetingStorageState = (origin = APP_ORIGIN) => ({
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
  email: 'admin@autobrief.test',
  role: 'admin',
  is_superuser: false,
  company_id: TEST_COMPANY_ID,
  full_name: 'Анна Администратор',
  image_url: null,
  spec: 'Руководитель',
  is_delete: false,
  lang: 'ru',
  is_meeting_notif: true,
  is_summary_notif: true,
  permissions: [],
});

const baseProjects = projectsGetListProjectsApiV1ProjectQueryResponseSchema.parse([
  {
    id: TEST_PROJECT_ID,
    title: 'Проект Альфа',
    desc: 'Основной проект для встреч команды',
    company_id: TEST_COMPANY_ID,
    creator_id: TEST_USER_ID,
    status: 'active',
    role: 'admin',
    spec: 'Operations',
    is_creator: true,
    is_delete: false,
    created_at: '2026-03-24T10:00:00.000Z',
    members: [
      {
        id: TEST_USER_ID,
        email: 'admin@autobrief.test',
        full_name: 'Анна Администратор',
        company_id: TEST_COMPANY_ID,
        image_url: null,
        spec: 'Руководитель',
        role: 'admin',
        permissions: [],
        is_superuser: false,
        is_delete: false,
        lang: 'ru',
        is_meeting_notif: true,
        is_summary_notif: true,
      },
      {
        id: '66666666-6666-4666-8666-666666666666',
        email: 'analyst@autobrief.test',
        full_name: 'Мария Аналитик',
        company_id: TEST_COMPANY_ID,
        image_url: null,
        spec: 'Аналитик',
        role: 'user',
        permissions: [],
        is_superuser: false,
        is_delete: false,
        lang: 'ru',
        is_meeting_notif: true,
        is_summary_notif: true,
      },
    ],
  },
]);

const baseMeetings = meetingListResponseDTOSchema.parse({
  items: [
    {
      id: TEST_MEETING_ALPHA_ID,
      title: 'Синк по аналитике',
      creator_id: TEST_USER_ID,
      is_delete: false,
      project_id: TEST_PROJECT_ID,
      project_title: 'Проект Альфа',
      start_datetime: '2026-04-07T10:00:00.000Z',
      record_duration_sec: 3720,
      url: 'https://meet.autobrief.test/alpha',
      members: [
        {
          id: TEST_USER_ID,
          email: 'admin@autobrief.test',
          full_name: 'Анна Администратор',
          image_url: null,
        },
        {
          id: '77777777-7777-4777-8777-777777777777',
          email: 'pm@autobrief.test',
          full_name: 'Илья Продакт',
          image_url: null,
        },
      ],
    },
    {
      id: TEST_MEETING_BETA_ID,
      title: 'Демо клиентского кабинета',
      creator_id: TEST_USER_ID,
      is_delete: false,
      project_id: TEST_PROJECT_ID,
      project_title: 'Проект Альфа',
      start_datetime: '2026-04-08T14:30:00.000Z',
      record_duration_sec: 1800,
      url: 'https://meet.autobrief.test/beta',
      members: [
        {
          id: TEST_USER_ID,
          email: 'admin@autobrief.test',
          full_name: 'Анна Администратор',
          image_url: null,
        },
      ],
    },
  ],
  next_cursor: null,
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
  await context.addInitScript(({ fixedTime }) => {
    const fixedTimestamp = new Date(fixedTime).valueOf();
    const NativeDate = Date;
    const nativeSetInterval = window.setInterval;

    class MockDate extends NativeDate {
      constructor(...args: unknown[]) {
        if (args.length === 0) {
          super(fixedTimestamp);
          return;
        }

        super(...(args as [string | number | Date]));
      }

      static now() {
        return fixedTimestamp;
      }

      static parse = NativeDate.parse;
      static UTC = NativeDate.UTC;
    }

    Object.setPrototypeOf(MockDate, NativeDate);

    Object.defineProperty(window, 'Date', {
      writable: true,
      value: MockDate,
    });

    window.setInterval = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
      if (timeout === 1000) {
        return 0;
      }

      return nativeSetInterval(handler, timeout, ...args);
    }) as typeof window.setInterval;
  }, { fixedTime: FIXED_TIME });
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

interface MeetingApiMockOptions {
  currentUser?: Partial<typeof baseCurrentUser>;
  projects?: typeof baseProjects;
  meetings?: typeof baseMeetings;
}

const buildCurrentUser = (overrides?: Partial<typeof baseCurrentUser>) =>
  authenticationReadUserMeApiV1AuthUsersMeQueryResponseSchema.parse({
    ...baseCurrentUser,
    ...overrides,
  });

const normalize = (value: string | null) => value?.trim().toLowerCase() ?? '';

export const mockMeetingApi = async (context: BrowserContext, options: MeetingApiMockOptions = {}) => {
  const currentUser = buildCurrentUser(options.currentUser);
  const projects = options.projects ?? baseProjects;
  const meetings = options.meetings ?? baseMeetings;

  await context.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (url.pathname === '/api/v1/auth/users/me/' && method === 'GET') {
      await fulfillJson(route, 200, currentUser);
      return;
    }

    if (url.pathname === '/api/v1/auth/token/refresh/' && method === 'POST') {
      await fulfillJson(
        route,
        200,
        authenticationRouterRefreshTokenApiV1AuthTokenRefreshMutationResponseSchema.parse({
          user_id: TEST_USER_ID,
          role: 'admin',
          access_token: createJwt(),
          refresh_token: 'refresh-token',
          access_ttl: 3600,
          refresh_ttl: 86400,
        }),
      );
      return;
    }

    if (url.pathname === '/api/v1/project/' && method === 'GET') {
      await fulfillJson(route, 200, projects);
      return;
    }

    if (url.pathname === '/api/v1/meeting/' && method === 'GET') {
      const titleQuery = normalize(url.searchParams.get('title'));
      const filteredItems = meetings.items.filter((meeting) => {
        return !titleQuery || normalize(meeting.title ?? null).includes(titleQuery);
      });

      await fulfillJson(
        route,
        200,
        meetingListResponseDTOSchema.parse({
          items: filteredItems,
          next_cursor: null,
        }),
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

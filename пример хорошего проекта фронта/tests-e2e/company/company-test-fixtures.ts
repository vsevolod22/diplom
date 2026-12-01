import { expect, type BrowserContext, type Page, type Route } from '@playwright/test';

import {
  authenticationReadUserMeApiV1AuthUsersMeQueryResponseSchema,
  authenticationReadUsersApiV1AuthUsersQueryResponseSchema,
  companiesGetOneCompanyApiV1CompanyCompanyIdQueryResponseSchema,
  notificationSettingsListSettingsApiV1NotificationSettingsQueryResponseSchema,
  notificationsCountersApiV1NotificationsCountersQueryResponseSchema,
  notificationsListNotificationsApiV1NotificationsQueryResponseSchema,
} from '../../src/shared/api/kubb/zod';

export const APP_ORIGIN = 'http://127.0.0.1:4173';
export const TEST_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
export const TEST_COMPANY_ADMIN_ID = '22222222-2222-4222-8222-222222222222';
export const TEST_COMPANY_MEMBER_ID = '33333333-3333-4333-8333-333333333333';
export const TEST_COMPANY_MEMBER_TWO_ID = '44444444-4444-4444-8444-444444444444';

export const TEST_COMPANY_TITLE = 'АвтоБриф';
export const TEST_COMPANY_MEMBER_NAME = 'Мария Участник';
export const TEST_COMPANY_MEMBER_TWO_NAME = 'Илья Разработчик';
export const TEST_COMPANY_DESCRIPTION = 'Команда платформы и внутренних инструментов';

const createJwt = () => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      exp: Math.floor(Date.now() / 1000) + 60 * 60,
    }),
  ).toString('base64url');

  return `${header}.${payload}.signature`;
};

export const createCompanyStorageState = (origin = APP_ORIGIN) => ({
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
  id: TEST_COMPANY_ADMIN_ID,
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

const baseCompany = {
  id: TEST_COMPANY_ID,
  title: TEST_COMPANY_TITLE,
  desc: TEST_COMPANY_DESCRIPTION,
  is_delete: false,
  created_at: '2026-03-24T10:00:00.000Z',
  creator_id: TEST_COMPANY_ADMIN_ID,
  image_url: null,
  members: [
    {
      id: TEST_COMPANY_ADMIN_ID,
      company_id: TEST_COMPANY_ID,
      full_name: 'Анна Администратор',
      email: 'admin@autobrief.test',
      spec: 'Руководитель',
      role: 'admin',
      image_url: null,
    },
    {
      id: TEST_COMPANY_MEMBER_ID,
      company_id: TEST_COMPANY_ID,
      full_name: TEST_COMPANY_MEMBER_NAME,
      email: 'member.one@autobrief.test',
      spec: 'Аналитик',
      role: 'user',
      image_url: null,
    },
    {
      id: TEST_COMPANY_MEMBER_TWO_ID,
      company_id: TEST_COMPANY_ID,
      full_name: TEST_COMPANY_MEMBER_TWO_NAME,
      email: 'member.two@autobrief.test',
      spec: 'Разработчик',
      role: 'user',
      image_url: null,
    },
  ],
};

const baseLookupUsers = {
  data: [
    {
      id: TEST_COMPANY_MEMBER_ID,
      email: 'member.one@autobrief.test',
      full_name: TEST_COMPANY_MEMBER_NAME,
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
    {
      id: TEST_COMPANY_MEMBER_TWO_ID,
      email: 'member.two@autobrief.test',
      full_name: TEST_COMPANY_MEMBER_TWO_NAME,
      company_id: TEST_COMPANY_ID,
      image_url: null,
      spec: 'Разработчик',
      role: 'user',
      permissions: [],
      is_superuser: false,
      is_delete: false,
      lang: 'ru',
      is_meeting_notif: true,
      is_summary_notif: true,
    },
  ],
  count: 2,
};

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

interface CompanyApiMockOptions {
  currentUser?: Partial<typeof baseCurrentUser>;
  company?: Partial<typeof baseCompany>;
  companyStatus?: number;
  companyErrorDetail?: string;
  lookupUsers?: Partial<typeof baseLookupUsers>;
  addMemberStatus?: number;
  addMemberErrorDetail?: string;
  updateMemberStatus?: number;
  updateMemberErrorDetail?: string;
}

const buildCurrentUser = (overrides?: Partial<typeof baseCurrentUser>) =>
  authenticationReadUserMeApiV1AuthUsersMeQueryResponseSchema.parse({
    ...baseCurrentUser,
    ...overrides,
  });

const buildCompany = (overrides?: Partial<typeof baseCompany>) =>
  companiesGetOneCompanyApiV1CompanyCompanyIdQueryResponseSchema.parse({
    ...baseCompany,
    ...overrides,
  });

const buildLookupUsers = (overrides?: Partial<typeof baseLookupUsers>) =>
  authenticationReadUsersApiV1AuthUsersQueryResponseSchema.parse({
    ...baseLookupUsers,
    ...overrides,
  });

export const mockCompanyApi = async (context: BrowserContext, options: CompanyApiMockOptions = {}) => {
  const currentUser = buildCurrentUser(options.currentUser);
  const company = buildCompany(options.company);
  const patchableMember = company.members?.find((member) => member.id === TEST_COMPANY_MEMBER_ID) ?? null;
  const lookupUsers = buildLookupUsers(options.lookupUsers);
  const companyStatus = options.companyStatus ?? 200;
  const addMemberStatus = options.addMemberStatus ?? 200;
  const updateMemberStatus = options.updateMemberStatus ?? 200;

  await context.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (url.pathname === '/api/v1/auth/users/me/' && method === 'GET') {
      await fulfillJson(route, 200, currentUser);
      return;
    }

    if (url.pathname === `/api/v1/company/${TEST_COMPANY_ID}/` && method === 'GET') {
      await fulfillJson(
        route,
        companyStatus,
        companyStatus === 200
          ? company
          : { detail: options.companyErrorDetail ?? 'Internal Server Error' },
      );
      return;
    }

    if (url.pathname === '/api/v1/auth/users/' && method === 'GET') {
      await fulfillJson(route, 200, lookupUsers);
      return;
    }

    if (
      url.pathname === `/api/v1/company-user/${TEST_COMPANY_ID}/${TEST_COMPANY_MEMBER_ID}/` &&
      method === 'PATCH'
    ) {
      await fulfillJson(
        route,
        patchableMember && updateMemberStatus === 200
          ? 200
          : updateMemberStatus,
        patchableMember && updateMemberStatus === 200
          ? {
              ...patchableMember,
              role: 'user',
            }
          : { detail: options.updateMemberErrorDetail ?? 'Internal Server Error' },
      );
      return;
    }

    if (
      url.pathname === `/api/v1/company-user/${TEST_COMPANY_ID}/${TEST_COMPANY_MEMBER_ID}/` &&
      method === 'DELETE'
    ) {
      await route.fulfill({
        status: 204,
        body: '',
      });
      return;
    }

    if (
      url.pathname === `/api/v1/company-user/${TEST_COMPANY_ID}/add-users/` &&
      method === 'POST'
    ) {
      await fulfillJson(
        route,
        addMemberStatus,
        addMemberStatus === 200
          ? {
              added: 1,
            }
          : { detail: options.addMemberErrorDetail ?? 'Internal Server Error' },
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

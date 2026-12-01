import { expect, type BrowserContext, type Page, type Route } from '@playwright/test';

import {
  authenticationReadUserMeApiV1AuthUsersMeQueryResponseSchema,
  companyMembersGetListCompanyUserApiV1CompanyUserCompanyIdQueryResponseSchema,
  notificationSettingsListSettingsApiV1NotificationSettingsQueryResponseSchema,
  notificationsCountersApiV1NotificationsCountersQueryResponseSchema,
  notificationsListNotificationsApiV1NotificationsQueryResponseSchema,
  projectsDeleteProjectApiV1ProjectProjectIdMutationResponseSchema,
  projectsGetListProjectsApiV1ProjectQueryResponseSchema,
} from '../../src/shared/api/kubb/zod';

export const APP_ORIGIN = 'http://127.0.0.1:4173';
export const TEST_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
export const TEST_USER_ID = '22222222-2222-4222-8222-222222222222';
export const TEST_PROJECT_ALPHA_ID = '33333333-3333-4333-8333-333333333333';
export const TEST_PROJECT_BETA_ID = '44444444-4444-4444-8444-444444444444';

const createJwt = () => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      exp: Math.floor(Date.now() / 1000) + 60 * 60,
    }),
  ).toString('base64url');

  return `${header}.${payload}.signature`;
};

export const createProjectsStorageState = (origin = APP_ORIGIN) => ({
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
    id: TEST_PROJECT_ALPHA_ID,
    title: 'Проект Альфа',
    desc: 'Главный контур аналитики и отчетности',
    company_id: TEST_COMPANY_ID,
    creator_id: TEST_USER_ID,
    status: 'active',
    role: 'admin',
    spec: 'Аналитика',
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
        id: '55555555-5555-4555-8555-555555555555',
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
      {
        id: '66666666-6666-4666-8666-666666666666',
        email: 'pm@autobrief.test',
        full_name: 'Илья Продакт',
        company_id: TEST_COMPANY_ID,
        image_url: null,
        spec: 'Продакт',
        role: 'user',
        permissions: [],
        is_superuser: false,
        is_delete: false,
        lang: 'ru',
        is_meeting_notif: true,
        is_summary_notif: true,
      },
      {
        id: '77777777-7777-4777-8777-777777777777',
        email: 'designer@autobrief.test',
        full_name: 'Елена Дизайнер',
        company_id: TEST_COMPANY_ID,
        image_url: null,
        spec: 'Дизайнер',
        role: 'user',
        permissions: [],
        is_superuser: false,
        is_delete: false,
        lang: 'ru',
        is_meeting_notif: true,
        is_summary_notif: true,
      },
      {
        id: '88888888-8888-4888-8888-888888888888',
        email: 'dev@autobrief.test',
        full_name: 'Олег Разработчик',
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
  },
  {
    id: TEST_PROJECT_BETA_ID,
    title: 'Проект Бета',
    desc: 'Обновление клиентского кабинета',
    company_id: TEST_COMPANY_ID,
    creator_id: TEST_USER_ID,
    status: 'active',
    role: 'admin',
    spec: 'Frontend',
    is_creator: true,
    is_delete: false,
    created_at: '2026-03-20T08:30:00.000Z',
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
        id: '99999999-9999-4999-8999-999999999999',
        email: 'qa@autobrief.test',
        full_name: 'Павел QA',
        company_id: TEST_COMPANY_ID,
        image_url: null,
        spec: 'QA',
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
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    title: 'Проект Гамма',
    desc: 'Замороженная инициатива',
    company_id: TEST_COMPANY_ID,
    creator_id: TEST_USER_ID,
    status: 'frozen',
    role: 'admin',
    spec: 'Operations',
    is_creator: true,
    is_delete: false,
    created_at: '2026-03-10T08:30:00.000Z',
    members: [],
  },
]);

const baseCompanyUsers = companyMembersGetListCompanyUserApiV1CompanyUserCompanyIdQueryResponseSchema.parse([
  {
    id: TEST_USER_ID,
    user_id: TEST_USER_ID,
    creator_id: TEST_USER_ID,
    company_id: TEST_COMPANY_ID,
    full_name: 'Анна Администратор',
    email: 'admin@autobrief.test',
    spec: 'Руководитель',
    role: 'admin',
    image_url: null,
    permissions: [],
    is_superuser: false,
    is_delete: false,
    is_creator: true,
    lang: 'ru',
    is_meeting_notif: true,
    is_summary_notif: true,
    status: 'active',
    created_at: '2026-03-01T10:00:00.000Z',
  },
  {
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    user_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    creator_id: TEST_USER_ID,
    company_id: TEST_COMPANY_ID,
    full_name: 'Мария Аналитик',
    email: 'analyst@autobrief.test',
    spec: 'Аналитик',
    role: 'user',
    image_url: null,
    permissions: [],
    is_superuser: false,
    is_delete: false,
    is_creator: false,
    lang: 'ru',
    is_meeting_notif: true,
    is_summary_notif: true,
    status: 'active',
    created_at: '2026-03-02T10:00:00.000Z',
  },
  {
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    user_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    creator_id: TEST_USER_ID,
    company_id: TEST_COMPANY_ID,
    full_name: 'Илья Продакт',
    email: 'pm@autobrief.test',
    spec: 'Продакт',
    role: 'user',
    image_url: null,
    permissions: [],
    is_superuser: false,
    is_delete: false,
    is_creator: false,
    lang: 'ru',
    is_meeting_notif: true,
    is_summary_notif: true,
    status: 'active',
    created_at: '2026-03-03T10:00:00.000Z',
  },
]);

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

interface ProjectsApiMockOptions {
  currentUser?: Partial<typeof baseCurrentUser>;
  projects?: typeof baseProjects;
  companyUsers?: typeof baseCompanyUsers;
  deleteProjectStatus?: number;
  deleteProjectDetail?: string;
}

const buildCurrentUser = (overrides?: Partial<typeof baseCurrentUser>) =>
  authenticationReadUserMeApiV1AuthUsersMeQueryResponseSchema.parse({
    ...baseCurrentUser,
    ...overrides,
  });

const normalize = (value: string | null) => value?.trim().toLowerCase() ?? '';

export const mockProjectsApi = async (context: BrowserContext, options: ProjectsApiMockOptions = {}) => {
  const currentUser = buildCurrentUser(options.currentUser);
  const projects = options.projects ?? baseProjects;
  const companyUsers = options.companyUsers ?? baseCompanyUsers;
  const deleteProjectStatus = options.deleteProjectStatus ?? 200;

  await context.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (url.pathname === '/api/v1/auth/users/me/' && method === 'GET') {
      await fulfillJson(route, 200, currentUser);
      return;
    }

    if (url.pathname === '/api/v1/project/' && method === 'GET') {
      const status = url.searchParams.get('status');
      const query = normalize(url.searchParams.get('q'));
      const filteredProjects = projects.filter((project) => {
        const matchesStatus = !status || project.status === status;
        const matchesQuery =
          !query ||
          normalize(project.title ?? null).includes(query) ||
          normalize(project.desc ?? null).includes(query);

        return matchesStatus && matchesQuery;
      });

      await fulfillJson(route, 200, projectsGetListProjectsApiV1ProjectQueryResponseSchema.parse(filteredProjects));
      return;
    }

    if (url.pathname === `/api/v1/company-user/${currentUser.company_id}/` && method === 'GET') {
      await fulfillJson(route, 200, companyUsers);
      return;
    }

    if (url.pathname.startsWith('/api/v1/project/') && method === 'DELETE') {
      const pathSegments = url.pathname.split('/').filter(Boolean);
      const projectId = pathSegments[pathSegments.length - 1] ?? null;
      const deletedProject = projects.find((project) => project.id === projectId) ?? projects[0];

      await fulfillJson(
        route,
        deleteProjectStatus,
        deleteProjectStatus === 200
          ? projectsDeleteProjectApiV1ProjectProjectIdMutationResponseSchema.parse(deletedProject)
          : { detail: options.deleteProjectDetail ?? 'Project delete failed' },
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

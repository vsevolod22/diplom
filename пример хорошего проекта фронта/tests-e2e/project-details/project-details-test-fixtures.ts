import { expect, type BrowserContext, type Page, type Route } from '@playwright/test';

import {
  authenticationRouterRefreshTokenApiV1AuthTokenRefreshMutationResponseSchema,
  authenticationReadUserMeApiV1AuthUsersMeQueryResponseSchema,
  companyMembersGetListCompanyUserApiV1CompanyUserCompanyIdQueryResponseSchema,
  meetingListResponseDTOSchema,
  notificationSettingsListSettingsApiV1NotificationSettingsQueryResponseSchema,
  notificationsCountersApiV1NotificationsCountersQueryResponseSchema,
  notificationsListNotificationsApiV1NotificationsQueryResponseSchema,
  projectMembersGetProjectUsersApiV1ProjectUserProjectIdQueryResponseSchema,
  projectsGetListProjectsApiV1ProjectQueryResponseSchema,
  projectsGetOneProjectApiV1ProjectProjectIdQueryResponseSchema,
} from '../../src/shared/api/kubb/zod';

export const APP_ORIGIN = 'http://127.0.0.1:4173';
export const TEST_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
export const TEST_USER_ID = '22222222-2222-4222-8222-222222222222';
export const TEST_PROJECT_ALPHA_ID = '33333333-3333-4333-8333-333333333333';
export const TEST_PROJECT_BETA_ID = '44444444-4444-4444-8444-444444444444';
export const TEST_MEETING_ALPHA_ID = '55555555-5555-4555-8555-555555555555';
export const TEST_MEETING_BETA_ID = '66666666-6666-4666-8666-666666666666';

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

export const createProjectDetailsStorageState = (origin = APP_ORIGIN) => ({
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
        id: '77777777-7777-4777-8777-777777777777',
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
        id: '88888888-8888-4888-8888-888888888888',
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
    ],
  },
]);

const baseProject = projectsGetOneProjectApiV1ProjectProjectIdQueryResponseSchema.parse({
  ...baseProjects[0],
});

const baseProjectMeetings = meetingListResponseDTOSchema.parse({
  items: [
    {
      id: TEST_MEETING_ALPHA_ID,
      title: 'Синк по аналитике',
      creator_id: TEST_USER_ID,
      is_delete: false,
      project_id: TEST_PROJECT_ALPHA_ID,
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
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          email: 'design@autobrief.test',
          full_name: 'Елена Дизайнер',
          image_url: null,
        },
      ],
    },
    {
      id: TEST_MEETING_BETA_ID,
      title: 'Демо клиентского кабинета',
      creator_id: TEST_USER_ID,
      is_delete: false,
      project_id: TEST_PROJECT_ALPHA_ID,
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

const baseProjectUsers = projectMembersGetProjectUsersApiV1ProjectUserProjectIdQueryResponseSchema.parse([
  {
    id: '99999999-9999-4999-8999-999999999999',
    email: 'admin@autobrief.test',
    is_delete: false,
    is_superuser: false,
    full_name: 'Анна Администратор',
    image_s3k: null,
    company_id: TEST_COMPANY_ID,
    note_id: null,
    created_at: '2026-03-24T10:00:00.000Z',
    project_id: TEST_PROJECT_ALPHA_ID,
    user_id: TEST_USER_ID,
    spec: 'Руководитель',
    image_url: null,
    role: 'admin',
    permissions: [],
  },
  {
    id: 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',
    email: 'analyst@autobrief.test',
    is_delete: false,
    is_superuser: false,
    full_name: 'Мария Аналитик',
    image_s3k: null,
    company_id: TEST_COMPANY_ID,
    note_id: null,
    created_at: '2026-03-24T10:10:00.000Z',
    project_id: TEST_PROJECT_ALPHA_ID,
    user_id: '77777777-7777-4777-8777-777777777777',
    spec: 'Аналитик',
    image_url: null,
    role: 'user',
    permissions: [],
  },
  {
    id: 'bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb',
    email: 'pm@autobrief.test',
    is_delete: false,
    is_superuser: false,
    full_name: 'Илья Продакт',
    image_s3k: null,
    company_id: TEST_COMPANY_ID,
    note_id: null,
    created_at: '2026-03-24T10:20:00.000Z',
    project_id: TEST_PROJECT_ALPHA_ID,
    user_id: '88888888-8888-4888-8888-888888888888',
    spec: 'Продакт',
    image_url: null,
    role: 'user',
    permissions: [],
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
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    user_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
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
    id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    user_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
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

interface ProjectDetailsApiMockOptions {
  currentUser?: Partial<typeof baseCurrentUser>;
  projects?: typeof baseProjects;
  project?: typeof baseProject;
  projectMeetings?: typeof baseProjectMeetings;
  projectUsers?: typeof baseProjectUsers;
  companyUsers?: typeof baseCompanyUsers;
}

const buildCurrentUser = (overrides?: Partial<typeof baseCurrentUser>) =>
  authenticationReadUserMeApiV1AuthUsersMeQueryResponseSchema.parse({
    ...baseCurrentUser,
    ...overrides,
  });

const normalize = (value: string | null) => value?.trim().toLowerCase() ?? '';

export const mockProjectDetailsApi = async (
  context: BrowserContext,
  options: ProjectDetailsApiMockOptions = {},
) => {
  const currentUser = buildCurrentUser(options.currentUser);
  const projects = options.projects ?? baseProjects;
  const project = options.project ?? baseProject;
  const projectMeetings = options.projectMeetings ?? baseProjectMeetings;
  const projectUsers = options.projectUsers ?? baseProjectUsers;
  const companyUsers = options.companyUsers ?? baseCompanyUsers;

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
      const status = url.searchParams.get('status');
      const query = normalize(url.searchParams.get('q'));
      const filteredProjects = projects.filter((projectItem) => {
        const matchesStatus = !status || projectItem.status === status;
        const matchesQuery =
          !query ||
          normalize(projectItem.title ?? null).includes(query) ||
          normalize(projectItem.desc ?? null).includes(query);

        return matchesStatus && matchesQuery;
      });

      await fulfillJson(route, 200, projectsGetListProjectsApiV1ProjectQueryResponseSchema.parse(filteredProjects));
      return;
    }

    if (url.pathname === `/api/v1/project/${project.id}/` && method === 'GET') {
      await fulfillJson(route, 200, project);
      return;
    }

    if (url.pathname === `/api/v1/project/${project.id}/meeting/` && method === 'GET') {
      await fulfillJson(route, 200, projectMeetings);
      return;
    }

    if (url.pathname === `/api/v1/project-user/${project.id}/` && method === 'GET') {
      const query = normalize(url.searchParams.get('q'));
      const filteredUsers = projectUsers.filter((projectUser) => {
        return (
          !query ||
          normalize(projectUser.full_name ?? null).includes(query) ||
          normalize(projectUser.email ?? null).includes(query)
        );
      });

      await fulfillJson(
        route,
        200,
        projectMembersGetProjectUsersApiV1ProjectUserProjectIdQueryResponseSchema.parse(filteredUsers),
      );
      return;
    }

    if (url.pathname === `/api/v1/company-user/${currentUser.company_id}/` && method === 'GET') {
      await fulfillJson(route, 200, companyUsers);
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

import { http, HttpResponse } from 'msw';

import { createAuthUser } from '../../fixtures/auth-user.fixtures';

const TEST_API_BASE_URL = 'http://localhost';
const DEFAULT_ACCESS_TOKEN = 'test-access-token';
const DEFAULT_REFRESH_TOKEN = 'test-refresh-token';

/**
 * Базовые обработчики auth-эндпоинтов для интеграционных UI-тестов.
 * Любой сценарий можно точечно переопределить через `server.use(...)` в конкретном тесте.
 */
export const authHandlers = [
  http.post(`${TEST_API_BASE_URL}/api/v1/auth/login/access-token/`, async () => {
    return HttpResponse.json({
      access_token: DEFAULT_ACCESS_TOKEN,
      refresh_token: DEFAULT_REFRESH_TOKEN,
      access_ttl: 3600,
      refresh_ttl: 86400,
    });
  }),

  http.post(`${TEST_API_BASE_URL}/api/v1/auth/users/signup/`, async () => {
    return HttpResponse.json({
      access_token: DEFAULT_ACCESS_TOKEN,
      refresh_token: DEFAULT_REFRESH_TOKEN,
      access_ttl: 3600,
      refresh_ttl: 86400,
    });
  }),

  http.post(`${TEST_API_BASE_URL}/api/v1/auth/password-recovery/`, async () => {
    return HttpResponse.json({
      message: 'Recovery code sent',
    });
  }),

  http.post(`${TEST_API_BASE_URL}/api/v1/auth/verify-password-recovery-code/`, async () => {
    // Бэкенд-контракт исторически нестабилен; UI уже поддерживает вариант с token.
    return HttpResponse.json({
      token: '00000000-0000-4000-8000-000000000123',
    });
  }),

  http.post(`${TEST_API_BASE_URL}/api/v1/auth/reset-password-with-code/:token/`, async () => {
    return HttpResponse.json({
      message: 'Password changed',
    });
  }),

  http.post(`${TEST_API_BASE_URL}/api/v1/auth/token/refresh/`, async () => {
    return HttpResponse.json({
      access_token: DEFAULT_ACCESS_TOKEN,
      refresh_token: DEFAULT_REFRESH_TOKEN,
      access_ttl: 3600,
      refresh_ttl: 86400,
    });
  }),

  http.get(`${TEST_API_BASE_URL}/api/v1/auth/users/me/`, async () => {
    return HttpResponse.json(createAuthUser());
  }),

  http.patch(`${TEST_API_BASE_URL}/api/v1/auth/users/me/`, async ({ request }) => {
    const payload = (await request.json()) as Partial<ReturnType<typeof createAuthUser>>;

    return HttpResponse.json(
      createAuthUser({
        full_name: payload.full_name ?? 'Анна Администратор',
        email: payload.email ?? 'admin@autobrief.test',
        lang: payload.lang ?? 'ru',
        is_meeting_notif: payload.is_meeting_notif ?? true,
        is_summary_notif: payload.is_summary_notif ?? true,
      }),
    );
  }),

  http.post(`${TEST_API_BASE_URL}/api/v1/auth/users/me/avatar/`, async () => {
    return HttpResponse.json({
      url: 'https://cdn.autobrief.test/avatar-updated.png',
    });
  }),
];

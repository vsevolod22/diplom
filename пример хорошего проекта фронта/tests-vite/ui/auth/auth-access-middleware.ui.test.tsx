import { http, HttpResponse } from 'msw';
import { vi } from 'vitest';

import { currentUserContext } from '../../../src/app/providers/router/loader/current-user-context';
import { authenticatedMiddleware } from '../../../src/app/providers/router/middleware/auth-middleware';
import { guestOnlyMiddleware } from '../../../src/app/providers/router/middleware/guest-only-middleware';
import { useAuthStore } from '../../../src/features/auth/model/store/authStore';
import { createAuthUser } from '../fixtures/auth-user.fixtures';
import { server } from '../msw/server';
import { resetAuthTestState } from './test-env/reset-auth-test-state';

const TEST_API_BASE_URL = 'http://localhost';

const extractRedirectLocation = (error: unknown) => {
  if (!(error instanceof Response)) {
    return null;
  }

  return error.headers.get('Location');
};

describe('Auth middleware', () => {
  beforeEach(() => {
    resetAuthTestState();
  });

  it('authenticated middleware перенаправляет на вход без access token', async () => {
    try {
      await authenticatedMiddleware({
        context: { set: vi.fn() } as never,
      } as never, async () => undefined);
      throw new Error('Expected redirect response');
    } catch (error) {
      expect(extractRedirectLocation(error)).toBe('/auth/login');
    }
  });

  it('guest-only middleware перенаправляет в кабинет при активной сессии', async () => {
    useAuthStore.getState().setAccessToken('test-access-token');

    try {
      await guestOnlyMiddleware({} as never, async () => undefined);
      throw new Error('Expected redirect response');
    } catch (error) {
      expect(extractRedirectLocation(error)).toBe('/');
    }
  });

  it('authenticated middleware подготавливает current user в контексте роутера', async () => {
    const setContext = vi.fn();
    const currentUser = createAuthUser();

    server.use(
      http.get(`${TEST_API_BASE_URL}/api/v1/auth/users/me/`, async () => {
        return HttpResponse.json(currentUser);
      }),
    );

    useAuthStore.getState().setAccessToken('test-access-token');

    await authenticatedMiddleware({
      context: { set: setContext } as never,
    } as never, async () => undefined);

    expect(setContext).toHaveBeenCalledWith(currentUserContext, currentUser);
  });
});

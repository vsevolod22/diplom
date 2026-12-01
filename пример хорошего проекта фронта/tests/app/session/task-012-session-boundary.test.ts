import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, beforeEach, describe, expect, test } from '@jest/globals';
import { createSessionManager } from '../../../src/app/session/session-manager';
import { queryClient } from '../../../src/shared/api/query-client';
import { createGetQueryKey } from '../../../src/shared/api/query-key-utils';

type AuthStoreType = typeof import('../../../src/features/auth/model/store/authStore');

type LocalStorageLike = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  clear: () => void;
};

const repoRoot = path.resolve(__dirname, '../../../');
const authInitializerPath = path.resolve(repoRoot, 'src/app/providers/Router/AuthInitializer.tsx');
const layoutSidebarPath = path.resolve(repoRoot, 'src/app/providers/layout/LayoutSidebar/LayoutSidebar.tsx');
const userQueryKey = createGetQueryKey('/api/v1/auth/users/me/');

let useAuthStore: AuthStoreType['useAuthStore'];

function ensureLocalStorage(): void {
  if (typeof globalThis.localStorage !== 'undefined') {
    globalThis.localStorage.clear();
    return;
  }

  const storage = new Map<string, string>();
  const localStorageMock: LocalStorageLike = {
    getItem: (key) => (storage.has(key) ? storage.get(key)! : null),
    setItem: (key, value) => {
      storage.set(key, value);
    },
    removeItem: (key) => {
      storage.delete(key);
    },
    clear: () => {
      storage.clear();
    },
  };

  Object.defineProperty(globalThis, 'localStorage', {
    value: localStorageMock,
    configurable: true,
  });
}

describe('TASK-012 session boundary', () => {
  beforeAll(async () => {
    ensureLocalStorage();
    ({ useAuthStore } = await import('../../../src/features/auth/model/store/authStore'));
  });

  beforeEach(() => {
    queryClient.clear();
    useAuthStore.setState({ access_token: null });
  });

  test('logout scenario clears token and query cache via session-manager', () => {
    useAuthStore.getState().setAccessToken('stale-token');
    queryClient.setQueryData(userQueryKey, { id: 1, email: 'stale@example.com' });

    const sessionManager = createSessionManager({
      clearAccessToken: () => useAuthStore.getState().clearAccessToken(),
      clearQueryCache: () => queryClient.clear(),
    });

    sessionManager.logout();

    expect(useAuthStore.getState().getAccessToken()).toBeNull();
    expect(queryClient.getQueryData(userQueryKey)).toBeUndefined();
  });

  test('re-login after logout starts without stale user cache', () => {
    useAuthStore.getState().setAccessToken('old-token');
    queryClient.setQueryData(userQueryKey, { id: 1, email: 'old@example.com' });

    const sessionManager = createSessionManager({
      clearAccessToken: () => useAuthStore.getState().clearAccessToken(),
      clearQueryCache: () => queryClient.clear(),
    });

    sessionManager.logout();

    expect(queryClient.getQueryData(userQueryKey)).toBeUndefined();

    useAuthStore.getState().setAccessToken('new-token');
    const freshUser = { id: 2, email: 'fresh@example.com' };
    queryClient.setQueryData(userQueryKey, freshUser);

    expect(useAuthStore.getState().getAccessToken()).toBe('new-token');
    expect(queryClient.getQueryData(userQueryKey)).toEqual(freshUser);
  });

  test('app-level handlers delegate invalidation to appSessionManager', () => {
    const authInitializerSource = fs.readFileSync(authInitializerPath, 'utf8');
    const layoutSidebarSource = fs.readFileSync(layoutSidebarPath, 'utf8');

    expect(authInitializerSource).toContain('createAuthSessionInvalidationInput');
    expect(authInitializerSource).toContain('appSessionManager.invalidateSession(createAuthSessionInvalidationInput());');
    expect(authInitializerSource).not.toContain('clearTokens();');

    expect(layoutSidebarSource).toContain("from '../model/layout-navigation-boundary';");
    expect(layoutSidebarSource).toContain('layoutSessionManager.logout();');
    expect(layoutSidebarSource).not.toContain('clearTokens();');
  });
});

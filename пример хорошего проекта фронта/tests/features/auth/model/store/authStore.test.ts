import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, beforeEach, describe, expect, test } from '@jest/globals';

type AuthStoreType = typeof import('../../../../../src/features/auth/model/store/authStore');

type LocalStorageLike = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  clear: () => void;
};

const repoRoot = path.resolve(__dirname, '../../../../../');
const authStorePath = path.resolve(repoRoot, 'src/features/auth/model/store/authStore.ts');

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

describe('authStore (TASK-012)', () => {
  beforeAll(async () => {
    ensureLocalStorage();
    ({ useAuthStore } = await import('../../../../../src/features/auth/model/store/authStore'));
  });

  beforeEach(() => {
    useAuthStore.setState({ access_token: null });
  });

  test('clearTokens clears access token', () => {
    useAuthStore.getState().setAccessToken('token-before-logout');

    useAuthStore.getState().clearTokens();

    expect(useAuthStore.getState().getAccessToken()).toBeNull();
    expect(useAuthStore.getState().isAuthenticated()).toBe(false);
  });

  test('store source has no query-client dependency', () => {
    const source = fs.readFileSync(authStorePath, 'utf8');

    expect(source).not.toContain("@/shared/api/query-client");
    expect(source).not.toContain('queryClient.clear(');
  });
});

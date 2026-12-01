import { describe, expect, jest, test } from '@jest/globals';
import { createSessionManager } from '../../../src/app/session/session-manager';

describe('session-manager', () => {
  test('invalidateSession clears token, then query cache, then navigates to login', () => {
    const callOrder: string[] = [];
    const clearAccessToken = jest.fn(() => {
      callOrder.push('clearAccessToken');
    });
    const clearQueryCache = jest.fn(() => {
      callOrder.push('clearQueryCache');
    });
    const navigateToLogin = jest.fn(() => {
      callOrder.push('navigateToLogin');
    });

    const sessionManager = createSessionManager({
      clearAccessToken,
      clearQueryCache,
      navigateToLogin,
    });

    sessionManager.invalidateSession({ reason: 'api_401' });

    expect(clearAccessToken).toHaveBeenCalledTimes(1);
    expect(clearQueryCache).toHaveBeenCalledTimes(1);
    expect(navigateToLogin).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(['clearAccessToken', 'clearQueryCache', 'navigateToLogin']);
  });

  test('logout uses the same invalidation chain', () => {
    const clearAccessToken = jest.fn();
    const clearQueryCache = jest.fn();
    const navigateToLogin = jest.fn();

    const sessionManager = createSessionManager({
      clearAccessToken,
      clearQueryCache,
      navigateToLogin,
    });

    sessionManager.logout();

    expect(clearAccessToken).toHaveBeenCalledTimes(1);
    expect(clearQueryCache).toHaveBeenCalledTimes(1);
    expect(navigateToLogin).toHaveBeenCalledTimes(1);
  });
});

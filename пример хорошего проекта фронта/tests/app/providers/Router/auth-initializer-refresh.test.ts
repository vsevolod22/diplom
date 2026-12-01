import { describe, expect, it, jest } from '@jest/globals';

jest.mock('@/features/auth', () => ({
  parseRefreshTokenResponse: (value: unknown) =>
    value && typeof value === 'object' && typeof (value as { access_token?: unknown }).access_token === 'string'
      ? (value as { access_token: string })
      : undefined,
}));

import { readAccessTokenFromRefreshResponse } from '@/app/providers/Router/auth-initializer-refresh';

describe('readAccessTokenFromRefreshResponse', () => {
  it('extracts access token for startup refresh flow', () => {
    expect(readAccessTokenFromRefreshResponse({ access_token: 'startup-token' })).toBe('startup-token');
  });

  it('returns undefined for invalid refresh payload', () => {
    expect(readAccessTokenFromRefreshResponse({ access_token: 42 })).toBeUndefined();
    expect(readAccessTokenFromRefreshResponse(undefined)).toBeUndefined();
  });
});

import { describe, expect, it } from '@jest/globals';
import {
  parseRefreshTokenResponse,
  type RefreshTokenResponse,
} from '@/features/auth/model/api/refresh-token/refresh-token-response';

describe('parseRefreshTokenResponse', () => {
  it('returns typed refresh response when payload has valid access token', () => {
    const payload = {
      access_token: 'access-123',
      refresh_token: 'refresh-456',
      access_ttl: 300,
      refresh_ttl: 3600,
      role: 'admin',
      user_id: 'user-1',
      ignored: true,
    };

    const parsed = parseRefreshTokenResponse(payload);

    const expected: RefreshTokenResponse = {
      access_token: 'access-123',
      refresh_token: 'refresh-456',
      access_ttl: 300,
      refresh_ttl: 3600,
      role: 'admin',
      user_id: 'user-1',
    };

    expect(parsed).toEqual(expected);
  });

  it('returns undefined when payload is not an object', () => {
    expect(parseRefreshTokenResponse(null)).toBeUndefined();
    expect(parseRefreshTokenResponse('token')).toBeUndefined();
    expect(parseRefreshTokenResponse(123)).toBeUndefined();
    expect(parseRefreshTokenResponse([])).toBeUndefined();
  });

  it('returns undefined when access_token is missing or not a string', () => {
    expect(parseRefreshTokenResponse({})).toBeUndefined();
    expect(parseRefreshTokenResponse({ access_token: '' })).toBeUndefined();
    expect(parseRefreshTokenResponse({ access_token: 123 })).toBeUndefined();
  });
});

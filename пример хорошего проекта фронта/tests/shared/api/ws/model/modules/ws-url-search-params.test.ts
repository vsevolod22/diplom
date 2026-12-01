import { createWsSearchParams } from '@/shared/api/ws/model/modules/ws-url-search-params';

describe('ws-url-search-params', () => {
  test('serializes non-null query params and keeps booleans as strings', () => {
    const params = createWsSearchParams({
      query: {
        thread: 'room-1',
        active: true,
        skipNull: null,
        skipUndefined: undefined,
      },
    });

    expect(params.get('thread')).toBe('room-1');
    expect(params.get('active')).toBe('true');
    expect(params.has('skipNull')).toBe(false);
    expect(params.has('skipUndefined')).toBe(false);
  });

  test('sets access token with custom name and overrides query value', () => {
    const params = createWsSearchParams({
      query: {
        auth: 'old-token',
      },
      accessToken: 'new-token',
      accessTokenParamName: 'auth',
    });

    expect(params.get('auth')).toBe('new-token');
  });
});

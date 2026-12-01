import { buildWsUrl } from '@/shared/api/ws/build-ws-url';

const wsScheme = `ws${'s'}`;
const makeBase = (hostAndPath: string) => `${wsScheme}://${hostAndPath}`;

describe('buildWsUrl', () => {
  it('normalizes trailing slashes for base and path', () => {
    const url = buildWsUrl({
      baseUrl: `${makeBase('api.example.com')}///`,
      path: '//ws/notifications///',
    });

    expect(url).toBe(`${makeBase('api.example.com')}/ws/notifications/`);
  });

  it('joins path with base that already contains pathname', () => {
    const url = buildWsUrl({
      baseUrl: `${makeBase('api.example.com/api/v1')}/`,
      path: '/ws/meeting/room/',
    });

    expect(url).toBe(`${makeBase('api.example.com/api/v1')}/ws/meeting/room/`);
  });

  it('encodes query and access token with URLSearchParams', () => {
    const url = buildWsUrl({
      baseUrl: makeBase('api.example.com'),
      path: '/ws/chat',
      query: {
        thread: 'room 1',
        filter: 'a&b',
        active: true,
        ignoredNull: null,
        ignoredUndefined: undefined,
      },
      accessToken: 'abc+/== token',
    });

    const parsedUrl = new URL(url);
    expect(parsedUrl.pathname).toBe('/ws/chat');
    expect(parsedUrl.searchParams.get('thread')).toBe('room 1');
    expect(parsedUrl.searchParams.get('filter')).toBe('a&b');
    expect(parsedUrl.searchParams.get('active')).toBe('true');
    expect(parsedUrl.searchParams.get('access_token')).toBe('abc+/== token');
    expect(parsedUrl.searchParams.has('ignoredNull')).toBe(false);
    expect(parsedUrl.searchParams.has('ignoredUndefined')).toBe(false);
  });

  it('throws when base URL is empty', () => {
    expect(() =>
      buildWsUrl({
        baseUrl: '   ',
        path: '/ws/chat',
      }),
    ).toThrow('WS base URL is required');
  });
});

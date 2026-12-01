import {
  resolveWindowLocationWsBaseUrl,
  resolveWsBaseUrlCandidate,
} from '@/shared/api/ws/model/modules/ws-base-url-resolution';

const wsScheme = `ws${'s'}`;
const plainWsScheme = 'ws';

describe('ws-base-url-resolution', () => {
  test('returns explicit base URL first', () => {
    expect(
      resolveWsBaseUrlCandidate({
        explicitBaseUrl: `${wsScheme}://override.example.test/ws`,
        runtimeBaseUrl: `${wsScheme}://runtime.example.test/ws`,
      }),
    ).toBe(`${wsScheme}://override.example.test/ws`);
  });

  test('returns runtime base URL when explicit value is missing', () => {
    expect(
      resolveWsBaseUrlCandidate({
        runtimeBaseUrl: `${wsScheme}://runtime.example.test/ws`,
      }),
    ).toBe(`${wsScheme}://runtime.example.test/ws`);
  });

  test('resolves scheme from provided window-like fallback', () => {
    expect(
      resolveWsBaseUrlCandidate({
        allowWindowLocationFallback: true,
        windowLike: {
          location: {
            protocol: 'https:',
            host: 'fallback.example.test',
          },
        },
      }),
    ).toBe(`${wsScheme}://fallback.example.test`);

    expect(
      resolveWindowLocationWsBaseUrl({
        location: {
          protocol: 'http:',
          host: 'fallback.example.test',
        },
      }),
    ).toBe(`${plainWsScheme}://fallback.example.test`);
  });

  test('throws when no base URL source is available', () => {
    expect(() => resolveWsBaseUrlCandidate({})).toThrow('WS_BASE_URL is not configured');
  });
});

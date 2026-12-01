const wsScheme = `ws${'s'}`;
const configuredWsBaseUrl = `${wsScheme}://ws.example.test/api/v1`;
const overrideWsBaseUrl = `${wsScheme}://override.example.test/ws`;
const fallbackSecureBaseUrl = `${wsScheme}://fallback.example.test`;

const getWsRuntimeConfigMock = jest.fn<
  { wsBaseUrl: string | undefined },
  []
>(() => ({ wsBaseUrl: configuredWsBaseUrl }));

jest.mock('@/shared/api/ws/adapters/ws-runtime-config.shared-config-adapter', () => ({
  getWsRuntimeConfig: () => getWsRuntimeConfigMock(),
}));

import { resolveWsBaseUrl } from '@/shared/api/ws/resolve-ws-base-url';

const originalWindow = (globalThis as { window?: unknown }).window;

afterEach(() => {
  if (originalWindow === undefined) {
    Reflect.deleteProperty(globalThis, 'window');
  } else {
    Object.defineProperty(globalThis, 'window', {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
  }
});

describe('resolveWsBaseUrl', () => {
  beforeEach(() => {
    getWsRuntimeConfigMock.mockReturnValue({
      wsBaseUrl: configuredWsBaseUrl,
    });
  });

  it('returns explicit URL when it is provided', () => {
    expect(resolveWsBaseUrl({ explicitBaseUrl: overrideWsBaseUrl })).toBe(overrideWsBaseUrl);
  });

  it('returns URL from ws runtime adapter when explicit URL is not provided', () => {
    expect(resolveWsBaseUrl()).toBe(configuredWsBaseUrl);
  });

  it('uses window location fallback when allowed and runtime config is missing', () => {
    getWsRuntimeConfigMock.mockReturnValue({
      wsBaseUrl: undefined,
    });

    Object.defineProperty(globalThis, 'window', {
      value: {
        location: {
          protocol: 'https:',
          host: 'fallback.example.test',
        },
      },
      configurable: true,
      writable: true,
    });

    expect(resolveWsBaseUrl({ allowWindowLocationFallback: true })).toBe(
      fallbackSecureBaseUrl,
    );
  });

  it('throws when runtime config is missing and fallback is disabled', () => {
    getWsRuntimeConfigMock.mockReturnValue({
      wsBaseUrl: undefined,
    });

    expect(() => resolveWsBaseUrl()).toThrow('WS_BASE_URL is not configured');
  });
});

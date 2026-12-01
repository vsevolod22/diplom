import { afterEach, describe, expect, jest, test } from '@jest/globals';

jest.mock('@/shared/api/config', () => ({
  API_CONFIG: {
    API_BASE_URL: 'https://api.example.com',
    WS_BASE_URL: 'wss://ws.example.com',
  },
}));

import {
  configureAuthMiddlewarePort,
  kubbAuthRequestClient,
  notifyAuthMiddlewareUnauthorized,
  resetAuthMiddlewarePort,
} from '../../../src/shared/api/request-client';

describe('request-client auth runtime', () => {
  afterEach(() => {
    resetAuthMiddlewarePort();
    jest.restoreAllMocks();
  });

  test('adds Authorization header from injected getAccessToken', async () => {
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }));

    configureAuthMiddlewarePort({
      getAccessToken: () => 'test-access-token',
    });

    await kubbAuthRequestClient({
      baseURL: 'https://api.example.com',
      url: '/api/v1/auth/users/me/',
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [input, init] = fetchSpy.mock.calls[0] as [Request | URL | string, RequestInit | undefined];
    const headers = input instanceof Request ? input.headers : new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe('Bearer test-access-token');
  });

  test('throws 401 error payload when token is missing', async () => {
    configureAuthMiddlewarePort({
      getAccessToken: () => null,
    });

    await expect(
      kubbAuthRequestClient({
        baseURL: 'https://api.example.com',
        url: '/api/v1/auth/users/me/',
      }),
    ).rejects.toMatchObject({
      status: 401,
      detail: 'You are not authorized to access this resource',
    });
  });

  test('calls injected onUnauthorized callback for 401 responses', async () => {
    const onUnauthorized = jest.fn();

    configureAuthMiddlewarePort({
      getAccessToken: () => 'token-123',
      onUnauthorized,
    });

    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 401, headers: { 'Content-Type': 'application/json' } }));

    await expect(
      kubbAuthRequestClient({
        baseURL: 'https://api.example.com',
        url: '/api/v1/projects/',
      }),
    ).rejects.toMatchObject({
      status: 401,
    });

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(onUnauthorized.mock.calls[0]?.[0]).toMatchObject({
      request: expect.objectContaining({
        url: 'https://api.example.com/api/v1/projects/',
      }),
      response: expect.objectContaining({
        status: 401,
      }),
    });
  });

  test('does not call onUnauthorized for refresh endpoint 401 response', async () => {
    const onUnauthorized = jest.fn();

    configureAuthMiddlewarePort({
      onUnauthorized,
    });

    const request = new Request('https://api.example.com/api/v1/auth/token/refresh/');
    const response = new Response('{}', { status: 401, headers: { 'Content-Type': 'application/json' } });

    await notifyAuthMiddlewareUnauthorized({
      request,
      response,
    });

    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

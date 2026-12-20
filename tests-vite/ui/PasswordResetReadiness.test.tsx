import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { usePasswordResetReadiness } from '@/features/auth/model/usePasswordResetReadiness';
import { AuthSecurityError } from '@/shared/api/auth/accountSecurity';

const readinessKey = ['auth', 'password-reset', 'status'];
const readinessPath = '/api/v1/auth/password-reset/status';
const available = { available: true, delivery: 'configured' };
const unavailable = { available: false, reason: 'DELIVERY_NOT_CONFIGURED', action: 'CONTACT_OPERATOR' };
const invalidReadinessError = {
  code: 'UNKNOWN',
  recheckSession: false,
  message: 'Не удалось проверить доступность восстановления.',
};
const unknownResponseError = {
  code: 'UNKNOWN',
  recheckSession: true,
  message: 'Не удалось подтвердить результат запроса. Он мог выполниться.',
};

function mountReadiness(respond: () => Response | Promise<Response>) {
  const fetchMock = vi.fn<typeof fetch>(async () => respond());
  vi.stubGlobal('fetch', fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: 2, retryDelay: 0 } } });
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  return {
    ...renderHook(() => usePasswordResetReadiness({ active: true, busy: false }), { wrapper }),
    client,
    fetchMock,
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([
  ['available', available],
  ['unavailable', unavailable],
])('makes one GET and caches the parsed %s 200 payload under the previous key', async (_label, payload) => {
  const { client, fetchMock, result } = mountReadiness(() => Response.json(payload));

  await waitFor(() => expect(result.current.isSuccess).toBe(true));

  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [input, init] = fetchMock.mock.calls[0];
  const request = new Request(
    input instanceof Request ? input : new URL(input, window.location.origin),
    init,
  );
  expect(request.url).toBe(new URL(readinessPath, window.location.origin).href);
  expect(request.method).toBe('GET');
  expect(request.body).toBeNull();
  expect(init?.credentials ?? (input instanceof Request ? input.credentials : undefined)).toBe('same-origin');
  expect(request.cache).toBe('no-store');
  expect(request.redirect).toBe('error');
  const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
  expect(signal).toBeInstanceOf(AbortSignal);
  expect(signal?.aborted).toBe(false);

  expect(
    client
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey),
  ).toStrictEqual([readinessKey]);
  expect(client.getQueryData(readinessKey)).toStrictEqual(payload);
  expect(result.current.data).toStrictEqual(payload);
});

it.each([
  {
    label: '200 available with an extra field',
    respond: () => Response.json({ ...available, extra: true }),
    error: invalidReadinessError,
  },
  {
    label: '200 unavailable with an extra field',
    respond: () => Response.json({ ...unavailable, extra: true }),
    error: invalidReadinessError,
  },
  {
    label: '200 with invalid JSON',
    respond: () => new Response('{', { headers: { 'Content-Type': 'application/json' } }),
    error: invalidReadinessError,
  },
  {
    label: '503 with a known error code',
    respond: () => Response.json({ errorCode: 'AUTH_UNAVAILABLE' }, { status: 503 }),
    error: {
      code: 'AUTH_UNAVAILABLE',
      recheckSession: true,
      message: 'Сервис аккаунтов временно недоступен.',
    },
  },
  {
    label: '503 with an unknown error code',
    respond: () => Response.json({ errorCode: 'UNRECOGNIZED' }, { status: 503 }),
    error: unknownResponseError,
  },
  {
    label: '201 with an otherwise valid readiness payload',
    respond: () => Response.json(available, { status: 201 }),
    error: unknownResponseError,
  },
])('preserves AuthSecurityError and does not retry: $label', async ({ respond, error }) => {
  const { client, fetchMock, result } = mountReadiness(respond);

  await waitFor(() => expect(result.current.isError).toBe(true));

  expect(result.current.error).toBeInstanceOf(AuthSecurityError);
  expect(result.current.error).toMatchObject({ name: 'AuthSecurityError', ...error });
  expect(client.getQueryData(readinessKey)).toBeUndefined();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('aborts on unmount and does not cache a late response from fetch', async () => {
  let resolveResponse!: (response: Response) => void;
  const pendingResponse = new Promise<Response>((resolve) => {
    resolveResponse = resolve;
  });
  const { client, fetchMock, unmount } = mountReadiness(() => pendingResponse);

  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(client.getQueryState(readinessKey)?.fetchStatus).toBe('fetching');
  const [input, init] = fetchMock.mock.calls[0];
  const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
  expect(signal?.aborted).toBe(false);

  unmount();
  expect(signal?.aborted).toBe(true);

  // Deliberately ignore the abort in the fetch mock to deliver a late success.
  await act(async () => {
    resolveResponse(Response.json(available));
  });

  expect(client.getQueryData(readinessKey)).toBeUndefined();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

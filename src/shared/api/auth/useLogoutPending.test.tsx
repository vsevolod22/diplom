import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { logoutDemoUser } from './demoAuth';
import { useLogoutPending } from './useLogoutPending';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('keeps logout pending across route remounts and permits an explicit retry after failure', async () => {
  let release!: (response: Response) => void;
  const fetcher = vi
    .fn()
    .mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        release = resolve;
      }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetcher);
  const first = renderHook(useLogoutPending);
  let request!: Promise<void>;
  act(() => {
    request = logoutDemoUser();
  });
  expect(first.result.current).toBe(true);
  first.unmount();
  const next = renderHook(useLogoutPending);
  expect(next.result.current).toBe(true);
  expect(logoutDemoUser()).toBe(request);
  expect(fetcher).toHaveBeenCalledOnce();
  await act(async () => {
    release(new Response(null, { status: 503 }));
    await expect(request).rejects.toThrow('Не удалось выйти');
  });
  expect(next.result.current).toBe(false);
  await act(async () => {
    await logoutDemoUser();
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(next.result.current).toBe(false);
});

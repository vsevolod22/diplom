import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { afterEach, expect, it, vi } from 'vitest';
import { LiveScanContext } from '@/features/scans/liveScanContext';
import { ScanCreatePage } from '@/pages/scans/ScanCreatePage';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { ELIGIBILITY_REQUEST_TIMEOUT_MS } from '@/shared/api/scans/eligibilityClient';
import { unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';

let client: QueryClient;
afterEach(() => {
  cleanup();
  client?.clear();
  transitionScanSession(null, new QueryClient(), true);
  sessionStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mount(create = unavailableScanTransport.create) {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.useFakeTimers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  transitionScanSession('countdown-a11y-owner', client, true);
  const session = scanSession();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <LiveScanContext.Provider
          value={{
            scope: ['live-scans', session.generation, session.subject!],
            transport: { ...unavailableScanTransport, create },
          }}
        >
          <ScanCreatePage />
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

it('B2 keeps the visible countdown but announces only waiting and manual-retry availability, without automatic requests or focus changes', async () => {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      calls.push(path);

      if (path.endsWith('/eligibility')) {
        return new Response(
          JSON.stringify({
            errorCode: 'IMAGE_SEARCH_RATE_LIMITED',
            retryAfterSeconds: 4,
            limitReason: 'rate',
          }),
          {
            status: 429,
            headers: { 'content-type': 'application/json', 'retry-after': '4' },
          },
        );
      }

      if (path.startsWith('/api/v1/browser/runtime/')) {
        return new Response('{}', { status: 404 });
      }

      throw new Error('Unexpected request');
    }),
  );
  mount();
  fireEvent.click(screen.getByText('Указать адрес вручную'));
  const input = screen.getByLabelText('Адрес образа в Docker Hub');
  fireEvent.change(input, { target: { value: 'registry-1.docker.io/library/nginx:1.24' } });
  input.focus();
  expect(screen.getByRole('button', { name: 'Проверка доступности…' })).toBeDisabled();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000);
  });
  const region = screen.getByRole('status', { name: 'Ожидание сервера' });
  const retry = screen.getByRole('button', { name: 'Повторить проверку доступности' });
  expect(retry).toBeDisabled();
  expect(region).toHaveTextContent('Слишком много запросов на проверку доступности.');
  const visual = region.closest('p')!;
  expect(visual).toHaveTextContent('Повтор доступен через 4 с.');
  const updates: string[] = [];
  const observer = new MutationObserver(() => updates.push(region.textContent ?? ''));
  observer.observe(region, { childList: true, characterData: true, subtree: true });
  try {
    for (const remaining of [3, 2, 1]) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(visual).toHaveTextContent(`Повтор доступен через ${remaining} с.`);
      expect(input).toHaveFocus();
    }
    expect(updates).toEqual([]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(visual).toHaveTextContent('Можно повторить вручную.');
    expect(updates).toHaveLength(1);
    expect(region).toHaveTextContent('Можно повторить вручную.');
    expect(retry).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Запустить проверку' })).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(updates).toHaveLength(1);
    expect(calls.filter((path) => path.endsWith('/eligibility'))).toHaveLength(1);
    expect(calls).not.toContain('/api/v1/browser/scans');
    expect(input).toHaveFocus();
  } finally {
    observer.disconnect();
  }
});

it.each(['browser', 'ingress', 'service'] as const)(
  'recovers from a %s timeout and a busy server without discarding the selection or starting a scan',
  async (timeout) => {
    const imageReference = 'registry-1.docker.io/library/busybox:latest';
    const checks = ['secret', 'sbom', 'vuln', 'config'];
    const notify = vi.spyOn(toast, 'error');
    const requests: unknown[] = [];
    const launch = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        if (!path.endsWith('/eligibility')) {
          throw new Error('Unexpected request');
        }

        requests.push(JSON.parse(String(init?.body)));

        if (requests.length === 1) {
          if (timeout === 'ingress') {
            return new Response('Gateway Timeout', { status: 504 });
          }

          if (timeout === 'service') {
            return new Response(
              JSON.stringify({
                imageReference,
                eligible: false,
                reason: 'SCANNER_UNAVAILABLE',
                eligibility: 'public-hub-profile',
                allowedCheckSets: [checks],
                failureDetail: { reason: 'DEADLINE_EXCEEDED', stage: 'inspection' },
              }),
            );
          }

          return new Promise<Response>(() => {});
        }

        if (requests.length === 2) {
          return new Response(
            JSON.stringify({
              errorCode: 'IMAGE_SEARCH_RATE_LIMITED',
              limitReason: 'concurrency',
              retryAfterSeconds: 1,
            }),
            { status: 429, headers: { 'Retry-After': '1' } },
          );
        }

        return new Response(
          JSON.stringify({
            imageReference,
            eligible: true,
            reason: 'READY',
            eligibility: 'public-hub-profile',
            allowedCheckSets: [checks],
          }),
        );
      }),
    );
    mount(launch);
    fireEvent.click(screen.getByText('Указать адрес вручную'));
    const input = screen.getByLabelText('Адрес образа в Docker Hub');
    fireEvent.change(input, { target: { value: imageReference } });
    fireEvent.click(screen.getByRole('button', { name: 'Всё' }));

    await advance(2000);

    if (timeout === 'browser') {
      await advance(ELIGIBILITY_REQUEST_TIMEOUT_MS - 1);
      expect(screen.getByText('Проверяем доступность…')).toBeVisible();
      await advance(1);
    }

    expect(notify).toHaveBeenCalledWith('Истекло время ожидания ответа о доступности.', expect.any(Object));
    expect(screen.queryByRole('alert')).toBeNull();
    const retry = screen.getByRole('button', { name: 'Повторить проверку доступности' });
    expect(retry).toBeEnabled();

    fireEvent.click(retry);
    await advance(0);
    expect(screen.getByRole('status', { name: 'Ожидание сервера' })).toHaveTextContent(
      'новый запрос проверки доступности не принят',
    );
    expect(retry).toBeDisabled();
    await advance(999);
    expect(retry).toBeDisabled();
    await advance(1);
    expect(screen.queryByRole('status', { name: 'Ожидание сервера' })).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Пауза завершена' })).toHaveTextContent(
      'Можно повторить вручную.',
    );
    expect(retry).toBeEnabled();
    fireEvent(window, new Event('focus'));
    await advance(5_000);
    expect(requests).toHaveLength(2);

    fireEvent.click(retry);
    await advance(0);
    expect(screen.getByText(/Доступность подтверждена\./)).toBeVisible();
    expect(input).toHaveValue(imageReference);
    expect(requests).toEqual(Array.from({ length: 3 }, () => ({ imageReference, checks })));
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Запустить проверку' })).toBeEnabled();
    expect(launch).not.toHaveBeenCalled();
  },
);

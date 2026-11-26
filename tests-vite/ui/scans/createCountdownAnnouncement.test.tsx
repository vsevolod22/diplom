import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { LiveScanContext } from '@/features/scans/liveScanContext';
import { ScanCreatePage } from '@/pages/scans/ScanCreatePage';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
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

it('B2 keeps the visible countdown but announces only waiting and manual-retry availability, without automatic requests or focus changes', async () => {
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    calls.push(path);
    if (path.endsWith('/eligibility')) return new Response(JSON.stringify({ errorCode: 'IMAGE_SEARCH_RATE_LIMITED', retryAfterSeconds: 4, limitReason: 'rate' }), {
      status: 429, headers: { 'content-type': 'application/json', 'retry-after': '4' },
    });
    if (path.startsWith('/api/v1/browser/runtime/')) return new Response('{}', { status: 404 });
    throw new Error('Unexpected request');
  }));
  vi.useFakeTimers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  transitionScanSession('countdown-a11y-owner', client, true);
  const session = scanSession();
  render(<QueryClientProvider client={client}><MemoryRouter>
    <LiveScanContext.Provider value={{ scope: ['live-scans', session.generation, session.subject!], transport: unavailableScanTransport }}>
      <ScanCreatePage />
    </LiveScanContext.Provider>
  </MemoryRouter></QueryClientProvider>);
  fireEvent.click(screen.getByText('Указать адрес вручную'));
  const input = screen.getByLabelText('Адрес образа в Docker Hub');
  fireEvent.change(input, { target: { value: 'registry-1.docker.io/library/nginx:1.24' } });
  input.focus();
  await act(async () => { await vi.advanceTimersByTimeAsync(150); });
  const region = screen.getByRole('status', { name: 'Ожидание сервера' });
  expect(region).toHaveTextContent('Лимит частоты проверки допуска');
  const visual = screen.getByText(/повтор не раньше чем через 4 с\./);
  const updates: string[] = [];
  const observer = new MutationObserver(() => updates.push(region.textContent ?? ''));
  observer.observe(region, { childList: true, characterData: true, subtree: true });
  try {
    for (const remaining of [3, 2, 1]) {
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(visual).toHaveTextContent(`повтор не раньше чем через ${remaining} с.`);
      expect(input).toHaveFocus();
    }
    expect(updates).toEqual([]);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(visual).toHaveTextContent('можно повторить вручную');
    expect(updates).toHaveLength(1);
    expect(region).toHaveTextContent('можно повторить вручную');
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(updates).toHaveLength(1);
    expect(calls.filter(path => path.endsWith('/eligibility'))).toHaveLength(1);
    expect(calls).not.toContain('/api/v1/browser/scans');
    expect(input).toHaveFocus();
  } finally { observer.disconnect(); }
});

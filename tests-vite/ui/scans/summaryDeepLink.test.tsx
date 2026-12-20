import '@testing-library/jest-dom/vitest';
import { webcrypto } from 'node:crypto';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveScanContext } from '@/features/scans/liveScanContext';
import { ScanDetailPage } from '@/pages/scans/ScanDetailPage';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { saveReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { json, sourceTransport, status } from './llmChatFixtures';
import { lifetimeContext, lifetimeReply, lifetimeUsage } from './lifetimeBudgetFixtures';

vi.mock('@/features/report-chat', () => ({ ScanChatWidget: () => null }));

const reply = {
  ...lifetimeReply,
  hypotheses: [
    ...lifetimeReply.hypotheses,
    { ...lifetimeReply.hypotheses[0], text: 'Сверьте второй абзац.' },
  ],
};
const originalScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
const scroll = vi.fn();
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });

beforeEach(() => {
  scroll.mockClear();
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scroll });
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  localStorage.clear();
  sessionStorage.clear();
  transitionScanSession('summary-link-owner', queryClient, true);

  if (lifetimeContext.disclosure?.provider !== 'OpenAI') {
    throw new Error('Expected the synthetic OpenAI disclosure');
  }

  saveReportPreferences({
    language: 'original',
    autoSummary: true,
    openAiSummaryConsent: {
      version: 1,
      policyVersion: lifetimeContext.policyVersion!,
      disclosure: lifetimeContext.disclosure,
    },
  });
});

afterEach(() => {
  cleanup();
  transitionScanSession(null, queryClient, true);
  queryClient.clear();
  vi.unstubAllGlobals();

  if (originalScroll) {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScroll);
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  }
});

function mount(hash: string, saved: Promise<Response>) {
  const requests: Array<{ path: string; method: string }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      const method = init?.method ?? 'GET';
      requests.push({ path, method });

      if (path.endsWith('/llm/context')) {
        return json(lifetimeContext);
      }

      if (path.endsWith('/llm/usage')) {
        return json(lifetimeUsage());
      }

      if (path.endsWith('/llm/summary')) {
        return method === 'GET' ? saved : json(reply);
      }

      throw new Error(`Unexpected synthetic request: ${method} ${path}`);
    }),
  );
  const router = createMemoryRouter([{ path: '/scans/:scanId', element: <ScanDetailPage /> }], {
    initialEntries: [`/scans/${status.scanId}${hash}`],
  });
  const session = scanSession();
  const transport = {
    ...unavailableScanTransport,
    kind: 'live' as const,
    capabilities: { ...unavailableScanTransport.capabilities, list: true },
    get: async () => status,
    results: sourceTransport().results,
  };
  render(
    <QueryClientProvider client={queryClient}>
      <LiveScanContext.Provider
        value={{ scope: ['live-scans', session.generation, session.subject!], transport }}
      >
        <button type="button">Фокус вне разбора</button>
        <RouterProvider router={router} />
      </LiveScanContext.Provider>
    </QueryClientProvider>,
  );

  return { requests, router };
}

it.each([
  ['#scan-summary-context', false],
  ['#scan-summary-paragraph-2', true],
  ['#scan-summary-paragraph-2-sources', true],
] as const)(
  'opens %s from the initial URL after saved-result verification without moving focus',
  async (hash, open) => {
    let finish!: (response: Response) => void;
    const saved = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    const { router, requests } = mount(hash, saved);
    const aiPanel = await screen.findByRole('tabpanel', { name: 'Объяснение ИИ' });
    await within(aiPanel).findByText('Ищем сохранённый разбор', { exact: false });
    expect(document.getElementById(hash.slice(1))).toBeNull();
    expect(scroll).not.toHaveBeenCalled();
    const otherControl = screen.getByRole('button', { name: 'Фокус вне разбора' });
    otherControl.focus();

    await act(async () => finish(json(reply)));

    const target = document.getElementById(hash.slice(1));
    expect(target).toBeVisible();
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'start', behavior: 'instant' });
    expect(scroll.mock.contexts[0]).toBe(target);
    expect(otherControl).toHaveFocus();
    const explanation = aiPanel.querySelector<HTMLDetailsElement>('.scan-summary-explanation');
    expect(explanation?.open).toBe(open);

    const contents = within(aiPanel).getByRole('navigation', { name: 'Содержание' });
    const link = within(contents).getByRole('link', { name: 'К источникам абзаца 1' });
    expect(link).toHaveAttribute('href', '#scan-summary-paragraph-1-sources');
    const requestCount = requests.length;
    await userEvent.click(link);
    expect(document.getElementById('scan-summary-paragraph-1-sources')).toHaveFocus();
    expect(router.state.location.hash).toBe('#scan-summary-paragraph-1-sources');
    expect(requests).toHaveLength(requestCount);
    expect(requests.filter(({ method }) => method !== 'GET')).toEqual([]);
  },
);

it('reveals the same fragment again on repeat navigation without reloading the saved summary', async () => {
  const hash = '#scan-summary-paragraph-2';
  const { router, requests } = mount(hash, Promise.resolve(json(reply)));
  await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
  const target = document.getElementById(hash.slice(1));
  expect(target).toBeVisible();
  const otherControl = screen.getByRole('button', { name: 'Фокус вне разбора' });
  otherControl.focus();
  const requestCount = requests.length;
  scroll.mockClear();

  await act(async () => {
    await router.navigate(`/scans/${status.scanId}${hash}`, { replace: true });
  });

  expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'start', behavior: 'instant' });
  expect(scroll.mock.contexts[0]).toBe(target);
  expect(otherControl).toHaveFocus();
  expect(requests).toHaveLength(requestCount);
});

it('keeps a copied link read-only on a cache miss even with valid automation consent', async () => {
  const { requests } = mount(
    '#scan-summary-paragraph-1',
    Promise.resolve(json({ errorCode: 'LLM_SUMMARY_MISSING' }, 404)),
  );
  const aiPanel = await screen.findByRole('tabpanel', { name: 'Объяснение ИИ' });
  expect(await within(aiPanel).findByText(/Сохранённого ИИ-разбора пока нет/)).toBeVisible();
  await waitFor(() =>
    expect(within(aiPanel).getByRole('button', { name: 'Создать ИИ-разбор' })).toBeEnabled(),
  );
  expect(within(aiPanel).queryByRole('navigation', { name: 'Содержание' })).not.toBeInTheDocument();
  expect(scroll).not.toHaveBeenCalled();
  expect(requests.map(({ path, method }) => [path.split('/').pop(), method])).toEqual([
    ['context', 'GET'],
    ['summary', 'GET'],
  ]);
});

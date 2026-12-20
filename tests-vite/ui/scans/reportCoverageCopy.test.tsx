import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanDetailPage } from '@/pages/scans/ScanDetailPage';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { compareDemoIds } from '@/shared/api/scans/scanComparisonFixture';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';

vi.mock('@/features/report-chat', () => ({ ScanChatWidget: () => null }));

const scanId = compareDemoIds.a;
const copyName = 'Скопировать охват проверки';
const copySelector = '[data-report-coverage-copy] button';
const clients: QueryClient[] = [];

function mount(demo: boolean, id: string = scanId) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const get = vi.fn(fixtureScanTransport.get);
  const transport = { ...fixtureScanTransport, kind: 'live' as const, get };
  transitionScanSession(demo ? null : 'synthetic-owner', client, true);
  const session = scanSession();
  const scope: LiveContext['scope'] = ['live-scans', session.generation, session.subject ?? ''];
  const key = demo ? ['scan', 'fixture', id] : [...scope, 'scan', id];
  render(
    <QueryClientProvider client={client}>
      <LiveScanContext.Provider value={demo ? null : { scope, transport }}>
        <MemoryRouter initialEntries={[`/scans/${id}`]}>
          <Routes>
            <Route path="/scans/:scanId" element={<ScanDetailPage demo={demo} />} />
          </Routes>
        </MemoryRouter>
      </LiveScanContext.Provider>
    </QueryClientProvider>,
  );

  return { client, get, key, session };
}

async function openCoverage(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('tab', { name: 'Что проверено' }));

  return screen.findByRole('button', { name: copyName });
}

beforeEach(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response('{"errorCode":"LLM_UNAVAILABLE"}', {
          status: 503,
          headers: { 'content-type': 'application/json' },
        }),
    ),
  );
});

afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) {
    client.clear();
  }
  transitionScanSession(null, new QueryClient(), true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('copies only saved comparison fixture facts from the open tab, with no network call', async () => {
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  mount(true);
  await screen.findByRole('tab', { name: 'Что проверено' });
  expect(document.querySelector(copySelector)).toBeNull();

  const button = await openCoverage(user);
  expect(document.querySelector(copySelector)).toBe(button);
  expect(screen.getByRole('list', { name: 'Исходы проверок' })).toBeVisible();
  button.focus();
  await user.keyboard('{Enter}');
  expect(writeText).toHaveBeenCalledOnce();
  const [[text]] = writeText.mock.calls;
  expect(text).toMatch(/^\[ДЕМО\] Охват проверки/);
  expect(text).toContain(`Digest: sha256:${'a'.repeat(64)}`);
  expect(text).toContain('Платформа: linux/amd64');
  expect(text).toContain('Уязвимости: Выполнено');
  expect(text).toContain('Не запрашивалось:\nПоиск секретов');
  expect(text).toContain('не гарантия безопасности');
  expect(text).not.toMatch(/CVE-2099|example-web|compare-demo|registry-1\.docker\.io/);
  expect(screen.getByText('Текст скопирован.')).toBeVisible();
  expect(button).toHaveFocus();
  expect(fetch).not.toHaveBeenCalled();
});

it('copies a terminal partial report in the open inline coverage section', async () => {
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  mount(true, compareDemoIds.partial);
  expect(screen.queryByRole('tab', { name: 'Что проверено' })).not.toBeInTheDocument();
  await user.click(await screen.findByRole('button', { name: copyName }));
  expect(writeText).toHaveBeenCalledExactlyOnceWith(
    expect.stringContaining('Уязвимости: Сбой · не проверено'),
  );
});

it('does not offer copying a terminal demo with no pinned digest', async () => {
  const user = userEvent.setup();
  mount(true, 'empty-demo');
  await user.click(await screen.findByRole('tab', { name: 'Что проверено' }));
  expect(screen.getByText('Исходы и ограничения проверок', { selector: 'summary' })).toBeVisible();
  expect(document.querySelector(copySelector)).toBeNull();
});

it('reports a refused copy with a toast and no manual text, and clears it on collapse or tab change', async () => {
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('Denied'));
  const notify = vi.spyOn(toast, 'error');
  mount(true);
  const button = await openCoverage(user);
  await user.click(button);
  expect(writeText).toHaveBeenCalledOnce();
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith('Не удалось скопировать: браузер запретил доступ к буферу обмена.', {
      closeButton: true,
    }),
  );
  expect(screen.queryByText(/ручного копирования|Ctrl\+C|⌘\+C|вручную/)).not.toBeInTheDocument();
  expect(screen.queryByText(/ручного копирования|Ctrl\+C|⌘\+C|вручную/)).not.toBeInTheDocument();

  const summary = screen.getByText('Исходы и ограничения проверок', { selector: 'summary' });
  await user.click(summary);
  await waitFor(() => expect(document.querySelector(copySelector)).toBeNull());
  await user.click(summary);
  await user.click(await screen.findByRole('button', { name: copyName }));
  await waitFor(() => expect(notify).toHaveBeenCalledTimes(2));
  await user.click(screen.getByRole('tab', { name: 'Находки и исправления' }));
  expect(summary.closest('[hidden]')).not.toBeNull();
  expect(document.querySelector(copySelector)).toBeNull();
  expect(screen.queryByText(/ручного копирования|Ctrl\+C|⌘\+C|вручную/)).not.toBeInTheDocument();
  await openCoverage(user);
  expect(screen.queryByText(/ручного копирования|Ctrl\+C|⌘\+C|вручную/)).not.toBeInTheDocument();
});

it('removes copy feedback when the query loses confirmation', async () => {
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('Denied'));
  const notify = vi.spyOn(toast, 'error');
  const { client, key } = mount(false);
  const button = await openCoverage(user);
  await user.click(button);
  await waitFor(() => expect(notify).toHaveBeenCalled());
  const summary = screen.getByText('Исходы и ограничения проверок', { selector: 'summary' });
  expect(document.querySelector(copySelector)).toBe(button);
  await act(async () => {
    await client.invalidateQueries({ queryKey: key, refetchType: 'none' });
  });
  expect(document.querySelector(copySelector)).toBeNull();
  expect(screen.queryByText(/ручного копирования|Ctrl\+C|⌘\+C|вручную/)).not.toBeInTheDocument();
  expect(summary).toHaveFocus();
});

it.each(['query invalidation', 'same-owner new generation'] as const)(
  'refuses a click before UI updates after %s',
  async (change) => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const { client, get, key, session } = mount(false);
    const button = await openCoverage(user);
    act(() => {
      if (change === 'query invalidation') {
        void client.invalidateQueries({ queryKey: key, refetchType: 'none' });
      } else {
        transitionScanSession(session.subject, client, true);
      }

      expect(button).toBeInTheDocument();
      fireEvent.click(button);
    });
    expect(writeText).not.toHaveBeenCalled();
    expect(document.querySelector(copySelector)).toBeNull();
    expect(get).toHaveBeenCalledOnce();
  },
);

it.each(['resolved', 'rejected'] as const)(
  'discards %s clipboard feedback when the cached snapshot changes during a write',
  async (outcome) => {
    const user = userEvent.setup();
    const { client, get, key } = mount(false);
    let finish!: () => void;
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockImplementationOnce(
      () =>
        new Promise<void>((resolve, reject) => {
          finish = () => (outcome === 'resolved' ? resolve() : reject(new Error('Denied')));
        }),
    );
    const button = await openCoverage(user);
    await user.click(button);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.click(button);
    expect(writeText).toHaveBeenCalledOnce();

    await act(async () => {
      client.setQueryData<ScanStatus>(key, (status) => status && { ...status, stage: 'replaced' });
      finish();
    });
    expect(screen.queryByText('Текст скопирован.')).not.toBeInTheDocument();
    expect(screen.queryByText(/ручного копирования|Ctrl\+C|⌘\+C|вручную/)).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: copyName })).not.toHaveAttribute('aria-disabled');
    expect(get).toHaveBeenCalledOnce();
  },
);

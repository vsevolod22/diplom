import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { DemoAuthPage } from '@/pages/auth/DemoAuthPage';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import {
  readReportPreferences,
  REPORT_AUTOMATION_REVISION,
  startReportPreferencesSync,
} from '@/shared/api/preferences/reportPreferences';

const owner = { id: 'preferences-owner', email: 'preferences@example.invalid' };
const baseline = { subject: owner.id, language: 'original', autoSummary: false, revision: null };
const preferencesUrl = '/api/v1/auth/report-preferences';
const language = () => screen.getByLabelText('Язык исходных описаний уязвимостей');
const terms = () => screen.getByText('Условия ИИ-разбора и перевода', { selector: 'summary' });
const preferencesTrigger = () =>
  screen.getByText('Настройки отчётов', { selector: 'summary span' }).closest('summary')!;
const json = (body: object) => new Response(JSON.stringify(body), { status: 200 });

let dispose: (() => void) | undefined;

afterEach(() => {
  cleanup();
  dispose?.();
  dispose = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function tick(ms = 1) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function deferredResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function mountDraft(logout?: Promise<Response>) {
  vi.useFakeTimers();
  // jsdom reports document focus lost when it removes the entire focused subtree, even without window blur.
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const me = vi.fn(() => Promise.resolve(json(owner)));
  const preferences = vi.fn<(init?: RequestInit) => Promise<Response>>(() => Promise.resolve(json(baseline)));
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const path = String(input);
    if (path === '/api/v1/auth/logout' && init?.method === 'POST' && logout) return logout;
    if ((init?.method ?? 'GET') === 'GET') {
      if (path === '/api/v1/auth/me') return me();
      if (path === preferencesUrl) return preferences(init);
      if (path === '/api/v1/auth/ai-usage' || path === '/api/v1/auth/chat-consent') {
        return new Response(null, { status: 404 });
      }
    }
    throw new Error(`Unexpected request: ${init?.method} ${path}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  const removeItem = vi.spyOn(Storage.prototype, 'removeItem');
  const stop = startReportPreferencesSync();
  dispose = () => {
    stop();
    transitionScanSession(null, client, true);
    client.clear();
  };
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/account']}>
        <Routes>
          <Route path="/account" element={<DemoAuthPage mode="account" />} />
          <Route path="/login" element={<Link to="/account">Проверить аккаунт заново</Link>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await tick();
  await tick();
  fireEvent.click(preferencesTrigger());
  expect(language()).toBeEnabled();
  fireEvent.change(language(), { target: { value: 'ru' } });
  fireEvent.click(terms());
  expect(terms().closest('details')).toHaveAttribute('open');
  language().focus();
  expect(language()).toHaveFocus();
  expect(preferences).toHaveBeenCalledTimes(1);

  async function poll() {
    const request = deferredResponse();
    me.mockReturnValueOnce(request.promise);
    await tick(30_000);
    await tick();
    expect(screen.getByRole('region', { name: 'Проверка входа' })).toBeVisible();
    expect(screen.queryByText(owner.email)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Язык исходных описаний уязвимостей')).not.toBeInTheDocument();
    return async (response = json(owner)) => {
      request.resolve(response);
      await tick();
      await tick();
    };
  }

  function expectNoRestorationWrites(explicitPaths: string[] = []) {
    expect(readReportPreferences()).toMatchObject({
      language: 'original',
      autoSummary: false,
      authorized: false,
    });
    const writes = fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') !== 'GET');
    expect(writes.map(([path]) => path)).toEqual(explicitPaths);
    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
  }

  return { client, preferences, poll, expectNoRestorationWrites };
}

it.each([
  'language focused',
  'terms focused',
  'tabbed during auth',
  'focus moved during preference read',
] as const)(
  'restores the draft only after the 30s auth check and a fresh baseline match (%s)',
  async (interaction) => {
    const h = await mountDraft();
    if (interaction === 'terms focused') terms().focus();
    const session = scanSession();
    const confirmation = await h.poll();
    expect(h.preferences).toHaveBeenCalledTimes(1);
    if (interaction === 'tabbed during auth') fireEvent.keyDown(document.body, { key: 'Tab' });
    const baselineCheck = deferredResponse();
    h.preferences.mockReturnValueOnce(baselineCheck.promise);
    await confirmation();

    expect(scanSession()).toEqual(session);
    expect(screen.getByText(owner.email)).toBeVisible();
    expect(h.preferences).toHaveBeenCalledTimes(2);
    expect(h.preferences).toHaveBeenLastCalledWith(
      expect.objectContaining({
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
      }),
    );
    expect(screen.queryByDisplayValue('Русский')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Сохранить настройки отчётов' })).not.toBeInTheDocument();

    if (interaction === 'focus moved during preference read') {
      const link = screen.getByRole('link', { name: 'OCI / VISION — на главную' });
      link.focus();
      link.blur(); // Even if focus is back on body, the user has moved on.
    }
    baselineCheck.resolve(json(baseline));
    await tick();
    expect(language()).toBeEnabled();
    expect(language()).toHaveValue('ru');
    expect(terms().closest('details')).toHaveAttribute('open');
    const expectedFocus =
      interaction === 'language focused'
        ? language()
        : interaction === 'terms focused'
          ? terms()
          : document.body;
    expect(expectedFocus).toHaveFocus();
    h.expectNoRestorationWrites();
  },
);

it.each([
  ['changed revision', () => json({ ...baseline, revision: REPORT_AUTOMATION_REVISION })],
  ['foreign baseline', () => json({ ...baseline, subject: 'foreign-owner' })],
  ['preference denial', () => new Response(null, { status: 403 })],
])('discards the snapshot and does not offer a stale save on %s', async (_label, result) => {
  const h = await mountDraft();
  const confirmation = await h.poll();
  h.preferences.mockResolvedValueOnce(result());
  await confirmation();

  expect(screen.queryByText('Условия ИИ-разбора и перевода')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Сохранить настройки отчётов' })).not.toBeInTheDocument();
  expect(document.body).toHaveFocus();
  await (
    await h.poll()
  )();
  expect(screen.queryByRole('button', { name: 'Сохранить настройки отчётов' })).not.toBeInTheDocument();
  expect(h.preferences).toHaveBeenCalledTimes(2);
  h.expectNoRestorationWrites();
});

it.each(['denied', 'new generation', 'new owner'] as const)(
  'does not carry a draft into a %s session',
  async (change) => {
    const h = await mountDraft();
    const session = scanSession();
    const confirmation = await h.poll();
    if (change === 'denied') {
      await confirmation(new Response(null, { status: 401 }));
      expect(screen.getByRole('link', { name: 'Проверить аккаунт заново' })).toBeVisible();
      expect(h.preferences).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole('link', { name: 'Проверить аккаунт заново' }));
      await tick();
      await tick();
    } else if (change === 'new owner') {
      const replacement = { id: 'other-owner', email: 'other@example.invalid' };
      h.preferences.mockResolvedValueOnce(json({ ...baseline, subject: replacement.id }));
      await confirmation(json(replacement));
      expect(screen.getByText(replacement.email)).toBeVisible();
    } else {
      act(() => transitionScanSession(owner.id, h.client, true));
      await confirmation();
    }
    expect(scanSession().generation).not.toBe(session.generation);
    const trigger = preferencesTrigger();
    if (!trigger.closest('details')?.open) fireEvent.click(trigger);
    expect(language()).toHaveValue('original');
    expect(terms().closest('details')).not.toHaveAttribute('open');
    expect(language()).not.toHaveFocus();
    expect(h.preferences).toHaveBeenCalledTimes(2); // Initial hydration and the new session's hydration only.
    h.expectNoRestorationWrites();
  },
);

it('aborts a pending baseline check and will not restore after an explicit logout attempt', async () => {
  const logout = deferredResponse();
  const h = await mountDraft(logout.promise);
  const confirmation = await h.poll();
  const baselineCheck = deferredResponse();
  h.preferences.mockReturnValueOnce(baselineCheck.promise);
  await confirmation();
  const signal = h.preferences.mock.lastCall?.[0]?.signal;
  expect(signal?.aborted).toBe(false);

  fireEvent.click(screen.getByRole('button', { name: 'Выйти из аккаунта' }));
  expect(signal?.aborted).toBe(true);
  baselineCheck.resolve(json(baseline)); // The mock ignores abort, as a late reply could.
  logout.resolve(new Response(null, { status: 503 }));
  await tick();
  await tick();

  expect(screen.getByText(owner.email)).toBeVisible();
  fireEvent.click(preferencesTrigger());
  expect(language()).toHaveValue('original');
  expect(terms().closest('details')).not.toHaveAttribute('open');
  expect(language()).not.toHaveFocus();
  expect(h.preferences).toHaveBeenCalledTimes(3);
  h.expectNoRestorationWrites(['/api/v1/auth/logout']);
});

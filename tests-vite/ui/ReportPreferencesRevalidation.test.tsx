import { toast, Toaster } from 'sonner';
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { DemoAuthPage } from '@/pages/auth/DemoAuthPage';
import { UnsavedPreference } from '@/shared/ui/feedback/unsavedPreference';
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
const summary = () => screen.getByLabelText('Автоматический ИИ-разбор');
const consent = () => screen.getByRole('checkbox', { name: /для перевода$/ });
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

async function mountDraft({
  logout,
  preferencesWrite,
  chat,
  initial = baseline,
  register = null,
}: {
  logout?: Promise<Response>;
  preferencesWrite?: Promise<Response>;
  chat?: (init?: RequestInit) => Promise<Response>;
  initial?: Omit<typeof baseline, 'revision'> & { revision: string | null };
  register?: (() => () => void) | null;
} = {}) {
  vi.useFakeTimers();
  // jsdom reports document focus lost when it removes the entire focused subtree, even without window blur.
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const me = vi.fn(() => Promise.resolve(json(owner)));
  const preferences = vi.fn<(init?: RequestInit) => Promise<Response>>(() => Promise.resolve(json(initial)));
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const path = String(input);

    if (path === '/api/v1/auth/logout' && init?.method === 'POST' && logout) {
      return logout;
    }

    if (path === preferencesUrl && init?.method === 'PUT' && preferencesWrite) {
      return preferencesWrite;
    }

    if (path === '/api/v1/auth/chat-consent' && chat) {
      return chat(init);
    }

    if ((init?.method ?? 'GET') === 'GET') {
      if (path === '/api/v1/auth/me') {
        return me();
      }

      if (path === preferencesUrl) {
        return preferences(init);
      }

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
          <Route
            path="/account"
            element={
              <UnsavedPreference.Provider value={register}>
                <DemoAuthPage mode="account" />
              </UnsavedPreference.Provider>
            }
          />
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

  return { client, preferences, poll, expectNoRestorationWrites, fetchMock };
}

const enabled = { ...baseline, revision: REPORT_AUTOMATION_REVISION, autoSummary: true };
const saveSettings = () => screen.getByRole('button', { name: 'Сохранить настройки отчётов' });
const samePoint = { detail: 1, clientX: 240, clientY: 420 };

it('rechecks before PUT and preserves only edited fields when another window opted out', async () => {
  const h = await mountDraft({ initial: enabled });
  fireEvent.click(consent());
  h.preferences.mockResolvedValueOnce(json({ ...enabled, autoSummary: false }));
  fireEvent.click(saveSettings());
  await tick();
  expect(h.fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(0);
  expect(summary()).toHaveValue('off');
  expect(language()).toHaveValue('ru');
  expect(consent()).not.toBeChecked();
  expect(saveSettings()).toBeDisabled();
  expect(screen.getByText(/Настройки изменились/)).toBeVisible();
});

it('retains the edited language without reusing confirmation when another window clears device storage', async () => {
  const key = `report-preferences:device-grants:v1:${owner.id}`;
  localStorage.setItem(key, '{}');
  const h = await mountDraft({ initial: enabled });
  fireEvent.click(consent());
  const previous = readReportPreferences();
  localStorage.removeItem(key);
  fireEvent(window, new StorageEvent('storage', { key }));
  expect(readReportPreferences()).not.toBe(previous);
  expect(language()).toHaveValue('ru');
  expect(consent()).not.toBeChecked();
  expect(saveSettings()).toBeDisabled();
  expect(h.fetchMock.mock.calls.every(([, init]) => init?.method !== 'PUT')).toBe(true);
});

it('shows a verified opt-out after a lost write response without replaying it', async () => {
  const h = await mountDraft({
    initial: enabled,
    preferencesWrite: Promise.resolve(new Response(null, { status: 503 })),
  });
  fireEvent.change(language(), { target: { value: 'original' } });
  fireEvent.change(summary(), { target: { value: 'off' } });
  fireEvent.click(saveSettings());
  await tick();
  h.preferences.mockResolvedValueOnce(json({ ...enabled, autoSummary: false }));
  fireEvent.click(screen.getByRole('button', { name: 'Загрузить настройки' }));
  await tick();
  expect(summary()).toHaveValue('off');
  expect(screen.getByText('Настройки сохранены.')).toBeVisible();
  expect(h.fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(1);
});

it('uses the verified preview after a conflict on return without publishing the draft language', async () => {
  const h = await mountDraft();
  const resume = await h.poll();
  h.preferences.mockResolvedValueOnce(json(enabled));
  await resume();
  expect(summary()).toHaveValue('on');
  expect(language()).toHaveValue('ru');
  fireEvent.click(preferencesTrigger());
  expect(screen.getByText('Автоматический ИИ-разбор: Включён')).toBeVisible();
  expect(screen.getByText('Язык описаний: Оригинал')).toBeVisible();
  expect(h.fetchMock.mock.calls.every(([, init]) => init?.method !== 'PUT')).toBe(true);
});

it('announces a collapsed save failure, checks read-only, and distinguishes the draft from the stored value', async () => {
  const errors = vi.spyOn(toast, 'error');
  const write = deferredResponse();
  const h = await mountDraft({ initial: enabled, preferencesWrite: write.promise });
  fireEvent.change(language(), { target: { value: 'original' } });
  fireEvent.change(summary(), { target: { value: 'off' } });
  fireEvent.click(saveSettings());
  await tick();
  fireEvent.click(preferencesTrigger());
  write.resolve(new Response(null, { status: 503 }));
  await tick();
  expect(errors).toHaveBeenCalledWith(
    'Не удалось проверить сохранение.',
    expect.objectContaining({
      action: expect.objectContaining({ label: 'Проверить' }),
    }),
  );
  fireEvent.click(preferencesTrigger());
  fireEvent.click(screen.getByRole('button', { name: 'Загрузить настройки' }), samePoint);
  await tick();
  fireEvent.click(saveSettings(), { ...samePoint, detail: 2 });
  await tick();
  expect(language()).toHaveFocus();
  expect(summary()).toHaveValue('off');
  expect(errors).toHaveBeenCalledWith('Авторазбор включён. Изменения не сохранены. Сохраните ещё раз.', {
    closeButton: true,
  });
  expect(screen.queryByText(/Авторазбор включён\. Изменения не сохранены/)).toBeNull();
  expect(h.fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(1);
});

it('keeps the leave guard until the save finishes and blocks a second click on revoke', async () => {
  const unregister = vi.fn();
  const register = vi.fn(() => unregister);
  const chat = vi.fn<(init?: RequestInit) => Promise<Response>>(async () =>
    json({
      subject: owner.id,
      policyVersion: 'a'.repeat(64),
      revision: '1'.repeat(32),
    }),
  );
  const write = deferredResponse();
  await mountDraft({ chat, register, preferencesWrite: write.promise });
  expect(register).toHaveBeenCalledTimes(1);
  fireEvent.click(consent());
  fireEvent.click(saveSettings(), samePoint);
  await tick();
  fireEvent.click(screen.getByRole('button', { name: 'Отозвать согласие на ИИ-чат' }), {
    ...samePoint,
    detail: 2,
  });
  expect(chat.mock.calls.map(([init]) => init?.method)).toEqual(['GET']);
  expect(unregister).not.toHaveBeenCalled();
  write.resolve(json({ ...baseline, revision: REPORT_AUTOMATION_REVISION, language: 'ru' }));
  await tick();
  expect(unregister).toHaveBeenCalledTimes(1);
});

it.each([false, true])('returns from a toast retry only while it owns focus (moved=%s)', async (moved) => {
  const write = deferredResponse();
  const h = await mountDraft({ preferencesWrite: write.promise });
  render(<Toaster />);
  fireEvent.click(consent());
  fireEvent.click(saveSettings());
  await tick();
  write.resolve(new Response(null, { status: 503 }));
  await tick(50);
  const read = deferredResponse();
  h.preferences.mockReturnValueOnce(read.promise);
  const check = screen.getByRole('button', { name: 'Проверить' });
  check.focus();
  fireEvent.click(check);
  const other = screen.getByRole('link', { name: 'Условия перевода' });

  if (moved) {
    other.focus();
  }

  read.resolve(json(baseline));
  await tick();
  expect(moved ? other : language()).toHaveFocus();
  expect(language()).toHaveValue('ru');
  expect(h.fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(1);
});

it('requires a separate consent action after checking and protects an in-flight revocation', async () => {
  const write = deferredResponse();
  const unregister = vi.fn();
  const register = vi.fn(() => unregister);
  const chat = vi
    .fn<(init?: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(
      json({ subject: owner.id, policyVersion: 'a'.repeat(64), revision: '1'.repeat(32) }),
    )
    .mockReturnValueOnce(write.promise);
  await mountDraft({ chat, register });
  fireEvent.change(language(), { target: { value: 'original' } });
  fireEvent.click(screen.getByRole('button', { name: 'Проверить согласие' }), samePoint);
  await tick();
  const revoke = screen.getByRole('button', { name: 'Отозвать согласие на ИИ-чат' });
  fireEvent.click(revoke, { ...samePoint, detail: 2 });
  expect(chat.mock.calls.map(([init]) => init?.method)).toEqual(['GET', 'GET']);
  fireEvent.click(revoke);
  expect(register).toHaveBeenCalledTimes(2);
  expect(unregister).toHaveBeenCalledTimes(1);
  expect(chat.mock.calls.map(([init]) => init?.method)).toEqual(['GET', 'GET', 'PUT']);
  const revoked = { subject: owner.id, policyVersion: null, revision: '2'.repeat(32) };
  const check = deferredResponse();
  chat.mockReturnValueOnce(check.promise);
  write.resolve(json(revoked));
  await tick();
  expect(unregister).toHaveBeenCalledTimes(1);
  check.resolve(json(revoked));
  await tick();
  expect(screen.getByText('Согласие не сохранено.')).toBeVisible();
  expect(unregister).toHaveBeenCalledTimes(2);
  expect(chat.mock.calls.map(([init]) => init?.method)).toEqual(['GET', 'GET', 'PUT', 'GET']);
});

it.each([
  'language focused',
  'summary focused',
  'confirmed checkbox focused',
  'tabbed during auth',
  'focus moved during preference read',
] as const)(
  'restores the draft only after the 30s auth check and a fresh baseline match (%s)',
  async (interaction) => {
    const h = await mountDraft();

    if (interaction === 'summary focused') {
      summary().focus();
    }

    if (interaction === 'confirmed checkbox focused') {
      fireEvent.click(consent());
      consent().focus();
    }

    const session = scanSession();
    const confirmation = await h.poll();
    expect(h.preferences).toHaveBeenCalledTimes(1);

    if (interaction === 'tabbed during auth') {
      fireEvent.keyDown(document.body, { key: 'Tab' });
    }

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
    expect(language()).toHaveValue('ru');
    expect(language()).toBeDisabled();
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
    expect(consent()).toHaveProperty('checked', interaction === 'confirmed checkbox focused');
    const expectedFocus =
      interaction === 'language focused'
        ? language()
        : interaction === 'summary focused'
          ? summary()
          : interaction === 'confirmed checkbox focused'
            ? consent()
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

  expect(screen.queryByRole('link', { name: 'Условия перевода' })).not.toBeInTheDocument();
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

    if (!trigger.closest('details')?.open) {
      fireEvent.click(trigger);
    }

    expect(language()).toHaveValue('original');
    expect(language()).not.toHaveFocus();
    expect(h.preferences).toHaveBeenCalledTimes(2); // Initial hydration and the new session's hydration only.
    h.expectNoRestorationWrites();
  },
);

it('aborts a pending baseline check and will not restore after an explicit logout attempt', async () => {
  const logout = deferredResponse();
  const h = await mountDraft({ logout: logout.promise });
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
  expect(language()).not.toHaveFocus();
  expect(h.preferences).toHaveBeenCalledTimes(3);
  h.expectNoRestorationWrites(['/api/v1/auth/logout']);
});

it('keeps unsaved choices during a transient read failure and restores them on the next poll', async () => {
  const errors = vi.spyOn(toast, 'error');
  const h = await mountDraft();
  fireEvent.click(consent());
  h.preferences.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await (
    await h.poll()
  )();
  expect(errors).toHaveBeenCalledWith(
    'Не удалось обновить настройки.',
    expect.objectContaining({
      action: expect.objectContaining({ label: 'Повторить' }),
    }),
  );
  expect(language()).toHaveValue('ru');
  expect(language()).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Сохранить настройки отчётов' })).not.toBeInTheDocument();

  await (
    await h.poll()
  )();
  expect(language()).toHaveValue('ru');
  expect(consent()).toBeChecked();
  expect(h.preferences).toHaveBeenCalledTimes(3);
  h.expectNoRestorationWrites();
});

it.each(['success', 'failure'] as const)(
  'keeps the submitted language across a session poll and a %s response',
  async (outcome) => {
    const errors = vi.spyOn(toast, 'error');
    const write = deferredResponse();
    const h = await mountDraft({ preferencesWrite: write.promise });
    fireEvent.click(consent());
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить настройки отчётов' }));
    expect(language()).toHaveValue('ru');
    expect(language()).toBeDisabled();
    await (
      await h.poll()
    )();
    expect(language()).toHaveValue('ru');
    expect(language()).toBeDisabled();
    expect(screen.getByText('Сохраняем настройки…')).toBeVisible();

    write.resolve(
      outcome === 'success'
        ? json({ ...baseline, language: 'ru', revision: REPORT_AUTOMATION_REVISION })
        : new Response(null, { status: 500 }),
    );
    await tick();
    expect(language()).toHaveValue('ru');

    if (outcome === 'success') {
      expect(language()).toBeEnabled();
      expect(readReportPreferences()).toMatchObject({ language: 'ru', authorized: true });
    } else {
      expect(errors).toHaveBeenCalledWith(
        'Не удалось проверить сохранение.',
        expect.objectContaining({
          action: expect.objectContaining({ label: 'Проверить' }),
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Загрузить настройки' }));
      await tick();
      expect(language()).toHaveValue('ru');
      expect(consent()).not.toBeChecked();
      expect(screen.getByRole('button', { name: 'Сохранить настройки отчётов' })).toBeDisabled();
      h.expectNoRestorationWrites([preferencesUrl]);
    }
  },
);

it('waits for a chat revoke across the session poll and never offers to revoke the old revision again', async () => {
  const old = { subject: owner.id, policyVersion: 'a'.repeat(64), revision: '1'.repeat(32) };
  const revoked = { ...old, policyVersion: null, revision: '2'.repeat(32) };
  const write = deferredResponse();
  const chat = vi.fn(async (init?: RequestInit) => (init?.method === 'PUT' ? write.promise : json(old)));
  const h = await mountDraft({ chat });
  fireEvent.click(screen.getByRole('button', { name: 'Отозвать согласие на ИИ-чат' }));
  await (
    await h.poll()
  )();
  expect(screen.getByText('Отзываем согласие…')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Отозвать согласие на ИИ-чат' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  expect(chat.mock.calls.map(([init]) => init?.method)).toEqual(['GET', 'PUT']);

  write.resolve(json(revoked));
  await tick();
  expect(screen.getByText(/Не удалось подтвердить отзыв/)).toBeVisible();
  expect(screen.queryByText('Согласие сохранено.')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Отозвать согласие на ИИ-чат' })).not.toBeInTheDocument();
  chat.mockResolvedValueOnce(json(revoked));
  await (
    await h.poll()
  )();
  expect(screen.getByText(/Согласие не сохранено/)).toBeVisible();
  expect(chat.mock.calls.map(([init]) => init?.method)).toEqual(['GET', 'PUT', 'GET', 'GET']);
});

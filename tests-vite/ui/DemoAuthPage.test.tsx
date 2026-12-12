import '@testing-library/jest-dom/vitest';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { DemoAuthPage } from '@/pages/auth/DemoAuthPage';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import {
  readReportPreferences,
  REPORT_AUTOMATION_REVISION,
} from '@/shared/api/preferences/reportPreferences';

const fetchMock = vi.fn<typeof fetch>();
const accountUsageMock = vi.fn<typeof fetch>(
  async () =>
    new Response(
      JSON.stringify({
        subject: scanSession().subject,
        available: false,
        reason: 'unavailable',
      }),
      { headers: { 'content-type': 'application/json' } },
    ),
);
vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
  if (String(input) === '/api/v1/auth/ai-usage') return accountUsageMock(input, init);
  if (String(input) === '/api/v1/auth/chat-consent' && init?.method === 'GET') {
    return Promise.resolve(new Response(null, { status: 404 }));
  }
  return fetchMock(input, init);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  focusManager.setFocused(undefined);
  transitionScanSession(null, new QueryClient(), true);
  localStorage.clear();
  fetchMock.mockReset();
  accountUsageMock.mockClear();
});

function setup(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/register" element={<DemoAuthPage mode="register" />} />
          <Route path="/login" element={<DemoAuthPage mode="login" />} />
          <Route path="/account" element={<DemoAuthPage mode="account" />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}
const response = (status: number, body?: object) =>
  ({ status, ok: status >= 200 && status < 300, json: async () => body }) as Response;

async function openPreferences() {
  const disclosure = await screen.findByText('Настройки отчётов', {
    selector: 'summary span.demo-auth__disclosure-title',
  });
  expect(disclosure.closest('details')).not.toHaveAttribute('open');
  fireEvent.click(disclosure.closest('summary')!);
  const panel = screen.getByRole('region', { name: 'Настройки отчётов' });
  expect(panel).toBeVisible();
  return panel;
}

describe('batch4 regression: obsolete auth operations', () => {
  it.each(['login', 'register', 'logout'] as const)(
    'late %s response cannot navigate/transition/cache-clear after route unmount; fresh GET revalidates server auth',
    async (action) => {
      const user = userEvent.setup();
      const identity = { id: 'late-auth-owner', email: 'late-auth@example.invalid' };
      let resolvePost!: (value: Response) => void;
      let resolveFresh!: (value: Response) => void;
      const post = new Promise<Response>((resolve) => {
        resolvePost = resolve;
      });
      const fresh = new Promise<Response>((resolve) => {
        resolveFresh = resolve;
      });
      let meReads = 0;
      fetchMock.mockImplementation(async (input) => {
        const path = String(input);
        if (path === '/api/v1/auth/me')
          return ++meReads === 1 ? (action === 'logout' ? response(200, identity) : response(401)) : fresh;
        if (path === `/api/v1/auth/${action}`) return post;
        throw new Error(`Unexpected controlled auth route: ${path}`);
      });
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      transitionScanSession(null, client, true);
      function Probe() {
        return <output aria-label="Obsolete auth route">{useLocation().pathname}</output>;
      }
      render(
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={[action === 'logout' ? '/account' : `/${action}`]}>
            <Probe />
            <Routes>
              <Route path="/login" element={<DemoAuthPage mode="login" />} />
              <Route path="/register" element={<DemoAuthPage mode="register" />} />
              <Route path="/account" element={<DemoAuthPage mode="account" />} />
              <Route
                path="/"
                element={
                  <>
                    <p>Unchanged public route</p>
                    <Link to="/account">Revalidate account by GET</Link>
                  </>
                }
              />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      await waitFor(() => expect(client.getQueryState(['demo-auth', 'me'])?.status).toBe('success'));
      if (action !== 'logout') {
        await user.type(screen.getByLabelText('Email'), identity.email);
        await user.type(screen.getByLabelText('Пароль'), 'synthetic-long-auth-password');
        if (action === 'register') {
          await user.click(screen.getByRole('checkbox', { name: 'Принимаю пользовательское соглашение' }));
        }
        await user.click(
          screen.getByRole('button', { name: action === 'register' ? 'Создать аккаунт' : 'Войти' }),
        );
      } else await user.click(await screen.findByRole('button', { name: 'Выйти из аккаунта' }));
      await waitFor(() =>
        expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1),
      );
      const home = screen.getByRole('link', { name: 'OCI / VISION — на главную' });
      expect(home).toBeVisible();
      expect(home).toHaveAttribute('href', '/');
      await user.click(home);
      await screen.findByText('Unchanged public route');
      const accepted = scanSession();
      client.setQueryData(['private-sentinel'], { untouched: true });
      await act(async () => {
        resolvePost(
          action === 'logout' ? response(204) : response(action === 'register' ? 201 : 200, identity),
        );
      });
      expect(screen.getByLabelText('Obsolete auth route')).toHaveTextContent(/^\/$/);
      // Revalidation may close private UI as unverified; the obsolete POST must never publish its user.
      expect(scanSession().subject).toBeNull();
      expect(scanSession().generation).toBeGreaterThanOrEqual(accepted.generation);
      expect(client.getQueryData(['private-sentinel'])).toEqual({ untouched: true });
      await user.click(screen.getByRole('link', { name: 'Revalidate account by GET' }));
      await waitFor(() => expect(meReads).toBeGreaterThanOrEqual(2));
      await act(async () => {
        resolveFresh(action === 'logout' ? response(401) : response(200, identity));
      });
      await waitFor(() => expect(scanSession().subject).toBe(action === 'logout' ? null : identity.id));
      expect(client.getQueryData(['demo-auth', 'me'])).toEqual(action === 'logout' ? null : identity);
      await waitFor(() =>
        expect(screen.getByLabelText('Obsolete auth route')).toHaveTextContent(
          action === 'logout' ? /^\/login$/ : /^\/account$/,
        ),
      );
      expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
      expect(localStorage.length).toBe(0);
      client.clear();
    },
  );
});

describe('optional demo account', () => {
  it('loads real account AI usage after confirmed login without report access or granting consent', async () => {
    fetchMock.mockResolvedValueOnce(
      response(200, { id: 'budget-profile-owner', email: 'budget@example.org' }),
    );
    accountUsageMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          subject: 'budget-profile-owner',
          available: true,
          lifetimeBudget: {
            limitMicros: 10_000_000,
            usedMicros: 1_000_000,
            heldMicros: 500_000,
            remainingMicros: 8_500_000,
          },
        }),
        { headers: { 'content-type': 'application/json' } },
      ),
    );
    setup('/account');
    const budget = await screen.findByRole('region', { name: 'Лимиты ИИ' });
    expect(budget).toHaveAttribute('id', 'account-ai-limits');
    expect(await within(budget).findByRole('progressbar')).toHaveAttribute('aria-valuenow', '85');
    expect(within(budget).getByText(/≈ 1\s275 ₽/)).toBeVisible();
    expect(within(budget).getByText('$10', { exact: true })).not.toBeVisible();
    expect(accountUsageMock).toHaveBeenCalledExactlyOnceWith(
      '/api/v1/auth/ai-usage',
      expect.objectContaining({
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
      }),
    );
    expect(screen.getByRole('button', { name: 'Выйти из аккаунта' })).toBeVisible();
    expect(fetchMock.mock.calls.map(([path]) => String(path))).toEqual(['/api/v1/auth/me']);
    expect(readReportPreferences()).toMatchObject({ autoSummary: false, authorized: false });
    expect(localStorage.length).toBe(0);
  });
  it('saves report language without automatic summary only after explicit account confirmation', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(response(200, { id: 'preferences-owner', email: 'owner@example.org' }));
    setup('/account');
    const panel = await openPreferences();
    const language = within(panel).getByRole('combobox', { name: 'Язык исходных описаний уязвимостей' });
    expect(language).toHaveProperty('value', 'original');
    expect(language).toHaveAttribute('id', 'report-preferences-language');
    expect(
      within(language)
        .getAllByRole('option')
        .map((option) => (option as HTMLOptionElement).value),
    ).toEqual(['original', 'ru']);
    expect(within(panel).getAllByRole('combobox')).toHaveLength(2);
    expect(within(panel).queryByText('Краткая ИИ-сводка')).toBeNull();
    const terms = within(panel).getByText('Условия ИИ-разбора и перевода');
    expect(terms.closest('details')).not.toHaveAttribute('open');
    expect(within(panel).getByText(/dots-studio\/dots-3-note-preview:free/)).not.toBeVisible();
    expect(within(panel).queryByText(/Сохраняя «Русский»/)).not.toBeInTheDocument();
    expect(within(panel).queryByRole('checkbox')).toBeNull();
    expect(panel.textContent).toContain('для аккаунта в этом браузере');
    expect(
      panel.querySelector('#report-preferences-disclosure')?.getAttribute('data-automation-revision'),
    ).toBe('report-automation-v4-remediation');
    await user.click(terms);
    expect(within(panel).getByText(/dots-studio\/dots-3-note-preview:free/)).toBeVisible();
    for (const disclosure of [
      'OpenRouter',
      'dots-studio/dots-3-note-preview:free',
      'Atlas Cloud',
      'atlas-cloud/fp8',
      'no-training',
      'могут сохраняться',
      'не Zero Data Retention (ZDR)',
      'Соблюдение декларации и качество ответов',
      'согласованном режиме',
      'заголовка и описания выбранной уязвимости',
      'Ответ ИИ не подтверждает безопасность',
      'Новая версия политики требует нового согласия',
    ]) {
      expect(panel.textContent).toContain(disclosure);
    }
    expect(localStorage.length).toBe(0);
    await user.selectOptions(language, 'ru');
    expect(within(panel).getByText(/Сохраняя «Русский»/)).toBeVisible();
    expect(within(panel).getByText(/Сохраняя «Русский»/)).toHaveTextContent(
      'передать внешней модели исходный заголовок и описание выбранной уязвимости. Эти данные могут храниться.',
    );
    expect(localStorage.length).toBe(0);
    expect(readReportPreferences()).toMatchObject({
      language: 'original',
      autoSummary: false,
      authorized: false,
    });
    await user.click(within(panel).getByRole('button', { name: 'Сохранить настройки отчётов' }));
    expect(await within(panel).findByRole('status')).toHaveProperty(
      'textContent',
      'Настройки сохранены.',
    );
    expect(readReportPreferences()).toMatchObject({ language: 'ru', autoSummary: false, authorized: true });
    expect(JSON.parse(localStorage.getItem('report-preferences:v1:preferences-owner')!)).toEqual({
      version: 1,
      automationRevision: REPORT_AUTOMATION_REVISION,
      language: 'ru',
      autoSummary: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const summary = within(panel).getByRole('combobox', { name: 'ИИ-разбор' });
    await user.selectOptions(summary, 'on');
    expect(readReportPreferences()).toMatchObject({ autoSummary: false });
    await user.click(within(panel).getByRole('button', { name: 'Сохранить настройки отчётов' }));
    expect(readReportPreferences()).toMatchObject({ language: 'ru', autoSummary: true });
    await user.selectOptions(summary, 'off');
    await user.selectOptions(language, 'original');
    expect(readReportPreferences()).toMatchObject({ language: 'ru', autoSummary: true });
    await user.click(within(panel).getByRole('button', { name: 'Сохранить настройки отчётов' }));
    expect(readReportPreferences()).toMatchObject({ language: 'original', autoSummary: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([REPORT_AUTOMATION_REVISION, 'report-automation-v2'])(
    'keeps stored %s consent untouched until explicit save, then disables only automatic summary',
    async (revision) => {
      const user = userEvent.setup();
      const key = 'report-preferences:v1:existing-owner';
      const raw = JSON.stringify({
        version: 1,
        automationRevision: revision,
        language: 'ru',
        autoSummary: true,
      });
      localStorage.setItem(key, raw);
      localStorage.setItem('unrelated-preference', 'keep');
      fetchMock.mockResolvedValueOnce(response(200, { id: 'existing-owner', email: 'owner@example.org' }));
      setup('/account');
      const panel = await openPreferences();
      const session = scanSession();
      const currentPolicy = revision === REPORT_AUTOMATION_REVISION;
      expect(readReportPreferences()).toMatchObject({
        language: currentPolicy ? 'ru' : 'original',
        autoSummary: currentPolicy,
        authorized: currentPolicy,
        revision: currentPolicy ? REPORT_AUTOMATION_REVISION : null,
      });
      await user.click(within(panel).getByText('Условия ИИ-разбора и перевода'));
      await user.selectOptions(
        within(panel).getByRole('combobox', { name: 'Язык исходных описаний уязвимостей' }),
        'ru',
      );
      await user.selectOptions(within(panel).getByRole('combobox', { name: 'ИИ-разбор' }), 'off');
      expect(localStorage.getItem(key)).toBe(raw);
      expect(readReportPreferences().authorized).toBe(currentPolicy);
      await user.click(within(panel).getByRole('button', { name: 'Сохранить настройки отчётов' }));
      expect(readReportPreferences()).toMatchObject({
        language: 'ru',
        autoSummary: false,
        authorized: true,
        revision: REPORT_AUTOMATION_REVISION,
      });
      expect(JSON.parse(localStorage.getItem(key)!)).toEqual({
        version: 1,
        automationRevision: REPORT_AUTOMATION_REVISION,
        language: 'ru',
        autoSummary: false,
      });
      expect(localStorage.getItem('unrelated-preference')).toBe('keep');
      expect(scanSession()).toEqual(session);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it('shows a storage failure without enabling automatic requests', async () => {
    const user = userEvent.setup();
    const showError = vi.spyOn(toast, 'error');
    fetchMock.mockResolvedValueOnce(response(200, { id: 'storage-owner', email: 'owner@example.org' }));
    setup('/account');
    await openPreferences();
    const language = await screen.findByRole('combobox', { name: 'Язык исходных описаний уязвимостей' });
    await user.selectOptions(language, 'ru');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Unavailable');
    });
    await user.click(screen.getByRole('button', { name: 'Сохранить настройки отчётов' }));
    expect(showError.mock.calls.map(([text]) => text)).toEqual(['Не удалось сохранить настройки.']);
    expect(readReportPreferences()).toMatchObject({
      language: 'original',
      autoSummary: false,
      authorized: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('discards unsaved choices on a new session generation and hides a stale account form', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(response(200, { id: 'session-owner', email: 'owner@example.org' }));
    const client = setup('/account');
    await openPreferences();
    expect(screen.getByRole('heading', { level: 1, name: 'Аккаунт' })).toBeVisible();
    expect(screen.getByText('owner@example.org')).toBeVisible();
    const language = await screen.findByRole('combobox', { name: 'Язык исходных описаний уязвимостей' });
    await user.selectOptions(language, 'ru');

    act(() => transitionScanSession('session-owner', client, true));
    expect(language).toHaveProperty('value', 'original');
    expect(screen.queryByRole('combobox', { name: 'Краткая ИИ-сводка' })).toBeNull();
    act(() => transitionScanSession('other-owner', client, true));
    expect(screen.queryByText('owner@example.org')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Сохранить настройки отчётов' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Настройки отчётов' })).not.toBeInTheDocument();
    expect(localStorage.length).toBe(0);
  });
  it('registers and verifies a server-accepted address with same-origin cookie requests, then logs out', async () => {
    const user = userEvent.setup();
    const identity = { id: 'u1', email: 'test%tag@example.invalid' };
    let authenticated = false;
    fetchMock.mockImplementation(async (input, init) => {
      const path = String(input);
      if (path === '/api/v1/auth/me') return authenticated ? response(200, identity) : response(401);
      if (path === '/api/v1/auth/register' && init?.method === 'POST') {
        authenticated = true;
        return response(201, identity);
      }
      if (path === '/api/v1/auth/logout' && init?.method === 'POST') {
        authenticated = false;
        return response(204);
      }
      throw new Error(`Unexpected controlled auth route: ${path}`);
    });
    const client = setup('/register');
    const privateKey = ['live-scans', scanSession().generation, identity.id, 'private-snapshot'];
    client.setQueryData(privateKey, { secret: 'must clear' });
    client.setQueryData(['unrelated-preference'], { keep: true });
    expect(screen.getByRole('heading', { level: 1, name: 'Создать аккаунт' })).toBeVisible();
    const demo = screen.getByRole('link', { name: 'Посмотреть пример без входа' });
    expect(demo).toBeVisible();
    expect(demo).toHaveAttribute('href', '/demo/scans');
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('autocomplete', 'new-password');
    await user.type(screen.getByLabelText('Email'), identity.email);
    await user.type(screen.getByLabelText('Пароль'), 'long-unique-password');
    const submit = screen.getByRole('button', { name: 'Создать аккаунт' });
    await user.click(submit);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Примите пользовательское соглашение, чтобы создать аккаунт.',
    );
    const agreement = screen.getByRole('checkbox', { name: 'Принимаю пользовательское соглашение' });
    expect(agreement).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Открыть текст соглашения' })).toHaveAttribute(
      'href',
      '/agreement',
    );
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
    await user.click(agreement);
    await user.click(submit);
    expect(await screen.findByText(identity.email)).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Аккаунт' })).toBeVisible();
    expect(screen.queryByText(identity.id)).not.toBeInTheDocument();
    expect(scanSession().subject).toBe(identity.id);
    expect(client.getQueryData(privateKey)).toBeUndefined();
    expect(client.getQueryData(['unrelated-preference'])).toEqual({ keep: true });
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    });
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      email: identity.email,
      password: 'long-unique-password',
    });
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/auth/register');
    const logoutPrivateKey = ['live-scans', scanSession().generation, identity.id, 'another-snapshot'];
    client.setQueryData(logoutPrivateKey, 1);
    await user.click(screen.getByRole('button', { name: 'Выйти из аккаунта' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Вход' })).toBeVisible();
    expect(screen.queryByText(identity.email)).not.toBeInTheDocument();
    expect(scanSession().subject).toBeNull();
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('autocomplete', 'current-password');
    expect(client.getQueryData(logoutPrivateKey)).toBeUndefined();
    expect(client.getQueryData(['unrelated-preference'])).toEqual({ keep: true });
    expect(fetchMock.mock.calls[2][0]).toBe('/api/v1/auth/me');
    expect(fetchMock.mock.calls[2][1]?.method).not.toBe('POST');
    const logout = fetchMock.mock.calls.find(([path]) => path === '/api/v1/auth/logout')!;
    expect(logout[1]).toMatchObject({ method: 'POST', credentials: 'same-origin' });
    expect(fetchMock.mock.calls.at(-1)![0]).toBe('/api/v1/auth/me');
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(2);
  });
  it('explains the login password byte limits when rejecting an out-of-range password locally', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(response(401));
    setup('/login');

    const password = screen.getByLabelText('Пароль');
    expect(password).not.toHaveAccessibleDescription();
    expect(screen.queryByText(/От 12 до 128 байт UTF-8/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Email'), 'login@example.test');
    await user.type(password, 'too-short');
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Пароль должен быть от 12 до 128 байт.');
    expect(password).toHaveAccessibleDescription('Пароль должен быть от 12 до 128 байт.');
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
  });
  it.each([
    ['/login', 'Войти'],
    ['/register', 'Создать аккаунт'],
  ])('clears local validation at %s only when the invalid field is fixed', async (path, buttonName) => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(response(401));
    setup(path);

    const email = screen.getByLabelText('Email');
    const password = screen.getByLabelText('Пароль');
    const submit = screen.getByRole('button', { name: buttonName });
    await user.type(email, 'entry@example.test');
    await user.type(password, 'short');
    await user.click(submit);
    expect(screen.getByRole('alert')).toHaveTextContent('Пароль должен быть от 12 до 128 байт.');

    await user.type(email, 'x');
    expect(password).toHaveAttribute('aria-invalid', 'true');
    await user.type(password, 'x');
    expect(password).toHaveAttribute('aria-invalid', 'true');

    await user.type(password, '-now-valid');
    expect(password).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    if (path === '/register') expect(password).toHaveAccessibleDescription(/12–128 байт/);
    else expect(password).not.toHaveAccessibleDescription();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
  });
  it('masks the registration password and shows brief standards with a strength estimate', async () => {
    fetchMock.mockResolvedValue(response(401));
    const user = userEvent.setup();
    setup('/register');
    const password = screen.getByLabelText('Пароль');
    expect(password).toHaveAttribute('type', 'password');
    expect(screen.queryByText('Стандарты пароля')).not.toBeInTheDocument();
    expect(screen.queryByText(/От 12 до 128 байт UTF-8/)).not.toBeInTheDocument();
    await user.click(password);
    const guide = screen.getByText('Стандарты пароля').closest('.demo-auth__password-guide')!;
    expect(guide).toBeVisible();
    expect(within(guide as HTMLElement).getByRole('status')).toHaveTextContent('Введите пароль');
    await user.tab();
    expect(guide).toBeVisible();
    await user.type(password, 'Strong-pass-2026!');
    expect(within(guide as HTMLElement).getByRole('status')).toHaveTextContent('Надёжный пароль');
    const lengthRule = within(guide as HTMLElement)
      .getAllByRole('listitem')
      .find((item) => item.textContent?.includes('12–128 байт'));
    expect(lengthRule).toHaveAttribute('data-met');
    await user.click(screen.getByRole('button', { name: 'Показать пароль' }));
    expect(password).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Скрыть пароль' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Скрыть пароль' }));
    expect(password).toHaveAttribute('type', 'password');
  });
  it('shows invalid credentials without storing the password and offers guest demo', async () => {
    const user = userEvent.setup();
    const showError = vi.spyOn(toast, 'error');
    fetchMock.mockResolvedValueOnce(response(401)).mockResolvedValueOnce(response(401));
    setup('/login');
    expect(screen.getByRole('heading', { level: 1, name: 'Вход' })).toBeVisible();
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('autocomplete', 'current-password');
    await user.type(screen.getByLabelText('Email'), 'test@example.org');
    await user.type(screen.getByLabelText('Пароль'), 'long-unique-password');
    await user.click(screen.getByRole('button', { name: 'Войти' }));
    await waitFor(() =>
      expect(showError.mock.calls.map(([text]) => text)).toEqual(['Неверный email или пароль.']),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const demo = screen.getByRole('link', { name: 'Посмотреть пример без входа' });
    expect(demo).toBeVisible();
    expect(demo).toHaveAttribute('href', '/demo/scans');
    expect(localStorage.length).toBe(0);
    expect(screen.queryByRole('combobox')).toBeNull();
  });
  it.each(['network', '503'])(
    'keeps account verification failure %s closed locally without logging out, then rechecks on focus',
    async (failure) => {
      const showError = vi.spyOn(toast, 'error');
      focusManager.setFocused(false);
      const identity = { id: 'retry-owner', email: 'retry@example.org' };
      if (failure === 'network') fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      else fetchMock.mockResolvedValueOnce(response(503));
      fetchMock.mockResolvedValueOnce(response(200, identity));
      const client = setup('/account');
      client.setQueryData(['live-scans', 0, 'retry-owner', 'private-snapshot'], { secret: 'must clear' });
      await waitFor(() =>
        expect(showError.mock.calls.map(([text]) => text)).toEqual(['Не удалось проверить вход.']),
      );
      expect(screen.getByRole('heading', { level: 1, name: 'Аккаунт' })).toBeVisible();
      expect(screen.queryByText(identity.email)).not.toBeInTheDocument();
      expect(
        screen.queryByRole('combobox', { name: 'Язык исходных описаний уязвимостей' }),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Выйти из аккаунта' })).not.toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(scanSession().subject).toBeNull();
      act(() => focusManager.setFocused(true));
      expect(await screen.findByText(identity.email)).toBeVisible();
      expect(screen.queryByText(identity.id)).not.toBeInTheDocument();
      expect(scanSession().subject).toBe(identity.id);
      await openPreferences();
      expect(client.getQueryData(['live-scans', 0, 'retry-owner', 'private-snapshot'])).toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(
        fetchMock.mock.calls.every(
          ([path, options]) => path === '/api/v1/auth/me' && options?.method !== 'POST',
        ),
      ).toBe(true);
      expect(screen.getByRole('link', { name: 'Открыть демо' })).toBeVisible();
    },
  );
});

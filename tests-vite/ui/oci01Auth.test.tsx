import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { AgreementRoute } from '@/app/agreement/AgreementRoute';
import { DemoAuthPage } from '@/pages/auth/DemoAuthPage';
import { PasswordResetPage } from '@/pages/auth/PasswordResetPage';
import { parseRetryAfter } from '@/shared/api/auth/retryAfter';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { SiteLayout } from '@/widgets/layout/SiteLayout';

const owner = { id: 'oci01-owner', email: 'oci01@example.test' };
const password = 'synthetic-oci01-password';

function json(status: number, body?: unknown, headers?: HeadersInit) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function mount(path: string | { pathname: string; state?: unknown }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  function HistoryControl() {
    const navigate = useNavigate();

    return (
      <button type="button" onClick={() => void navigate(-1)}>
        Browser Back
      </button>
    );
  }

  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/', path]}>
        <HistoryControl />
        <SiteLayout>
          <Routes>
            <Route path="/" element={<h1>Главная</h1>} />
            <Route path="/register" element={<DemoAuthPage mode="register" />} />
            <Route path="/login" element={<DemoAuthPage mode="login" />} />
            <Route path="/forgot-password" element={<PasswordResetPage mode="request" />} />
            <Route path="/reset-password" element={<PasswordResetPage mode="confirm" />} />
            <Route path="/account" element={<DemoAuthPage mode="account" />} />
            <Route path="/agreement" element={<AgreementRoute />} />
            <Route
              path="/scans/new"
              element={<output aria-label="Создание проверки">Создание проверки</output>}
            />
          </Routes>
        </SiteLayout>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return { client, ...view };
}

function mockAuth(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);

    if (url === '/api/v1/auth/me' && (init?.method ?? 'GET') === 'GET') {
      return json(401);
    }

    if (url === '/api/v1/auth/ai-usage') {
      return json(200, { subject: scanSession().subject, available: false, reason: 'unavailable' });
    }

    if (url === '/api/v1/auth/chat-consent') {
      return new Response(null, { status: 404 });
    }

    return handler(url, init);
  });
  vi.stubGlobal('fetch', fetchMock);

  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  transitionScanSession(null, new QueryClient(), true);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('OCI01 auth criteria', () => {
  it('keeps an independent password error when an invalid email is corrected', async () => {
    const user = userEvent.setup();
    mockAuth(() => {
      throw new Error('Unexpected request');
    });
    mount('/login');
    const email = screen.getByLabelText('Email');
    const field = screen.getByLabelText('Пароль');
    await user.type(email, owner.email);
    await user.type(field, 'abc{Enter}');
    await user.clear(email);
    await user.type(email, 'test@');
    await user.tab();
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription('Пароль слишком короткий.');
    await user.type(email, 'example.test');
    expect(email).not.toHaveAttribute('aria-invalid');
    expect(field).toHaveAccessibleDescription('Пароль слишком короткий.');
    await user.type(field, 'long-enough');
    expect(field).not.toHaveAttribute('aria-invalid');
  });

  it.each(['Browser Back', 'Вернуться ко входу'])(
    'restores only the address after the agreement and recovery via %s',
    async (entry) => {
      const user = userEvent.setup();
      mockAuth(() => json(200, { available: true, delivery: 'configured' }));
      mount('/login');
      await user.type(screen.getByLabelText('Email'), owner.email);
      await user.type(screen.getByLabelText('Пароль'), password);
      await user.click(
        within(screen.getByRole('main')).getByRole('link', { name: 'Пользовательское соглашение' }),
      );
      await user.click(await screen.findByRole('link', { name: 'Вернуться' }));
      expect(await screen.findByLabelText('Email')).toHaveValue(owner.email);
      expect(screen.getByLabelText('Пароль')).toHaveValue('');
      await user.click(screen.getByRole('link', { name: 'Забыли пароль?' }));
      const field = await screen.findByLabelText('Email аккаунта');
      expect(field).toHaveValue(owner.email);
      await waitFor(() => expect(field).toBeEnabled());
      await user.clear(field);
      await user.type(field, 'updated@example.test');
      await user.click(screen.getByText(entry));
      expect(await screen.findByLabelText('Email')).toHaveValue('updated@example.test');
    },
  );

  it.each(['/login', '/register'])(
    'discards the %s draft when the session changes during reading',
    async (path) => {
      const user = userEvent.setup();
      mockAuth(() => {
        throw new Error('Unexpected request');
      });
      const { client } = mount(path);
      await user.type(screen.getByLabelText('Email'), owner.email);

      if (path === '/register') {
        await user.click(screen.getByRole('checkbox'));
      }

      await user.click(
        within(screen.getByRole('main')).getByRole('link', { name: /пользовательское соглашение/i }),
      );
      const back = await screen.findByRole('link', { name: 'Вернуться' });
      act(() => {
        transitionScanSession(owner.id, client);
        transitionScanSession(null, client);
      });
      await user.click(back);
      expect(await screen.findByLabelText('Email')).toHaveValue('');

      if (path === '/register') {
        expect(screen.getByRole('checkbox')).not.toBeChecked();
      }
    },
  );

  it.each(['Browser Back', 'Зарегистрироваться'])(
    'restores registration via %s without a password',
    async (entry) => {
      const user = userEvent.setup();
      mockAuth(() => {
        throw new Error('Unexpected request');
      });
      mount('/register');
      await user.type(screen.getByLabelText('Email'), owner.email);
      await user.type(screen.getByLabelText('Пароль'), 'Аа1'.repeat(25) + 'Аа');
      await user.tab();
      expect(screen.getByText('Сократите пароль')).not.toHaveAttribute('data-met');
      expect(screen.getByRole('alert')).toHaveTextContent('Пароль слишком длинный.');
      await user.click(screen.getByRole('checkbox'));
      await user.click(screen.getByRole('link', { name: 'Войти' }));
      await user.click(screen.getByText(entry));
      expect(await screen.findByRole('checkbox')).toBeChecked();
      expect(screen.getByLabelText('Email')).toHaveValue(owner.email);
      expect(screen.getByLabelText('Пароль')).toHaveValue('');
    },
  );

  it('does not replay the old refusal when the address changed before reading the agreement', async () => {
    const user = userEvent.setup();
    const errors = vi.spyOn(toast, 'error');
    const fetchMock = mockAuth(() => json(409, { errorCode: 'REGISTRATION_UNAVAILABLE' }));
    mount('/register');
    await user.type(screen.getByLabelText('Email'), owner.email);
    await user.type(screen.getByLabelText('Пароль'), password);
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Создать аккаунт' }));
    await waitFor(() => expect(errors).toHaveBeenCalledTimes(1));
    const email = screen.getByLabelText('Email');
    await waitFor(() => expect(email).toBeEnabled());
    await user.clear(email);
    await user.type(email, 'new@example.test');
    await user.click(screen.getByRole('link', { name: 'пользовательское соглашение' }));
    await user.click(await screen.findByRole('link', { name: 'Вернуться' }));
    expect(await screen.findByLabelText('Email')).toHaveValue('new@example.test');
    expect(errors).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1);
  });

  it.each(['/forgot-password', '/reset-password'])('leaves %s mounted when reading the agreement', (path) => {
    mockAuth(() => json(200, { available: true, delivery: 'configured' }));
    mount(path);
    const link = screen.getByRole('link', { name: 'Пользовательское соглашение' });
    expect(link).toHaveAttribute('href', '/agreement');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('waits for the pending session check and starts a distinct countdown on a second refusal', async () => {
    vi.useFakeTimers();
    const errors = vi.spyOn(toast, 'error');
    const success = vi.spyOn(toast, 'success');
    let posts = 0;
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal('fetch', async (url: string) => {
      if (url === '/api/v1/auth/me') {
        if (posts === 1) {
          await pending;
        }

        return json(401);
      }

      if (url !== '/api/v1/auth/login') {
        throw new Error('Unexpected request');
      }

      posts++;

      return json(429, { errorCode: 'RATE_LIMITED' }, { 'Retry-After': '2' });
    });
    mount('/login');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: owner.email } });
    fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: password } });
    const submit = screen.getByRole('button', { name: 'Войти' });
    fireEvent.click(submit);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    const first = (errors.mock.calls[0]?.[1] as { id?: string } | undefined)?.id;
    expect(first).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(success).not.toHaveBeenCalled();
    expect(submit).toBeDisabled();
    await act(async () => {
      release();
      await vi.advanceTimersByTimeAsync(5);
    });
    expect(success).toHaveBeenCalledTimes(1);
    fireEvent.click(submit);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(posts).toBe(2);
    const second = (errors.mock.calls.at(-1)?.[1] as { id?: string } | undefined)?.id;
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);
  });

  it('parses both Retry-After forms and rejects malformed values', () => {
    const now = Date.UTC(2026, 11, 15, 12, 0, 0);
    expect(parseRetryAfter('60', now)).toBe(now + 60_000);
    const date = new Date(now + 90_000).toUTCString();
    expect(parseRetryAfter(date, now)).toBe(now + 90_000);
    expect(parseRetryAfter('', now)).toBeNull();
    expect(parseRetryAfter('soon', now)).toBeNull();
    expect(parseRetryAfter(undefined, now)).toBeNull();
  });

  it.each(['inline', 'footer'])(
    'restores a password-free registration draft from the %s agreement link',
    async (entry) => {
      const user = userEvent.setup();
      mockAuth(() => {
        throw new Error('Registration must not submit before confirmation');
      });
      mount('/register');

      const email = screen.getByLabelText('Email');
      const passwordField = screen.getByLabelText('Пароль');
      const agreement = screen.getByRole('checkbox', { name: 'Принимаю пользовательское соглашение' });
      await user.type(email, owner.email);
      await user.type(passwordField, password);
      await user.click(agreement);
      const footer = within(screen.getByRole('navigation', { name: 'Навигация внизу страницы' }));
      await user.click(
        entry === 'inline'
          ? screen.getByRole('link', { name: 'пользовательское соглашение' })
          : footer.getByRole('link', { name: 'Пользовательское соглашение' }),
      );
      expect(await screen.findByRole('heading', { name: 'Пользовательское соглашение' })).toBeVisible();
      await user.click(footer.getByRole('link', { name: 'Пользовательское соглашение' }));
      expect(screen.getByRole('link', { name: 'Вернуться' })).toHaveAttribute('href', '/register');
      await user.click(screen.getByRole('link', { name: 'Вернуться' }));

      expect(await screen.findByRole('heading', { name: 'Создать аккаунт' })).toBeVisible();
      expect(screen.getByLabelText('Email')).toHaveValue(owner.email);
      expect(screen.getByRole('checkbox', { name: 'Принимаю пользовательское соглашение' })).toBeChecked();
      expect(screen.getByLabelText('Пароль')).toHaveValue('');
      expect(screen.queryByText(/Пароль не сохраняется|Введите его заново/)).not.toBeInTheDocument();
      expect(localStorage.length).toBe(0);
      expect(JSON.stringify({ ...sessionStorage })).not.toContain(password);
      await user.click(screen.getByRole('button', { name: 'Browser Back' }));
      expect(await screen.findByRole('heading', { name: 'Главная' })).toBeVisible();
    },
  );

  it.each(['success', 'failure', 'rate limited'] as const)(
    'restores the %s outcome after an in-flight registration returns from the agreement',
    async (outcome) => {
      let finish!: (response: Response) => void;
      const request = new Promise<Response>((resolve) => {
        finish = resolve;
      });
      let signedIn = false;
      const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
        if (url === '/api/v1/auth/me') {
          return signedIn ? json(200, owner) : json(401);
        }

        if (url === '/api/v1/auth/register' && init?.method === 'POST') {
          return request;
        }

        throw new Error(`Unexpected ${url}`);
      });
      vi.stubGlobal('fetch', fetchMock);
      const showError = vi.spyOn(toast, 'error');
      const user = userEvent.setup();
      mount({ pathname: '/register', state: { returnTo: '/scans/new' } });
      expect(screen.getByText('Для сканирования образов нужен аккаунт.')).toBeVisible();
      await user.type(screen.getByLabelText('Email'), owner.email);
      await user.type(screen.getByLabelText('Пароль'), password);
      await user.click(screen.getByRole('checkbox', { name: 'Принимаю пользовательское соглашение' }));
      await user.click(screen.getByRole('button', { name: 'Создать аккаунт' }));
      await user.click(screen.getByRole('link', { name: 'пользовательское соглашение' }));
      expect(screen.getByRole('heading', { name: 'Пользовательское соглашение' })).toBeVisible();

      if (outcome === 'rate limited') {
        // Return before the POST finishes: the form must stay locked until the result is known.
        await user.click(screen.getByRole('link', { name: 'Вернуться' }));
        expect(screen.getByText('Создаём аккаунт…')).toBeVisible();
        expect(screen.getByRole('button', { name: 'Создать аккаунт' })).toBeDisabled();
        expect(screen.getByLabelText('Пароль')).toHaveValue('');
      }

      await act(async () => {
        signedIn = outcome === 'success';
        finish(signedIn ? json(201, owner) : json(outcome === 'rate limited' ? 429 : 409));
      });

      if (outcome !== 'rate limited') {
        expect(screen.getByRole('heading', { name: 'Пользовательское соглашение' })).toBeVisible();
        await user.click(screen.getByRole('link', { name: 'Вернуться' }));
      }

      if (outcome === 'success') {
        expect(await screen.findByLabelText('Создание проверки')).toBeVisible();
        expect(scanSession().subject).toBe(owner.id);
      } else {
        expect(screen.getByLabelText('Email')).toHaveValue(owner.email);
        expect(screen.getByLabelText('Пароль')).toHaveValue('');

        if (outcome === 'failure') {
          expect(showError).toHaveBeenCalledWith(
            'Не удалось создать аккаунт. Попробуйте войти.',
            expect.any(Object),
          );
        } else {
          await waitFor(() =>
            expect(showError).toHaveBeenCalledWith(
              'Слишком много попыток. Срок ожидания неизвестен — сервер не указал, когда можно повторить.',
              expect.objectContaining({
                description: expect.stringMatching(/Пауза перед ручной попыткой: (59|60) с\./),
                className: 'auth-rate-limit-toast',
                descriptionClassName: 'auth-rate-limit-toast__wait',
                duration: Infinity,
                closeButton: true,
              }),
            ),
          );
          expect(screen.queryByRole('timer')).not.toBeInTheDocument();
          expect(document.getElementById('auth-rate-limit')).not.toBeInTheDocument();
          await user.type(screen.getByLabelText('Пароль'), password);
          expect(screen.getByRole('button', { name: 'Создать аккаунт' })).toBeEnabled();
        }
      }

      expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
      expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain(password);
    },
  );
  it('shows the Retry-After countdown toast and repeats the remainder without sending again', async () => {
    const user = userEvent.setup();
    const showError = vi.spyOn(toast, 'error');
    let posts = 0;
    mockAuth((url, init) => {
      if (url === '/api/v1/auth/register' && init?.method === 'POST') {
        posts++;

        return json(429, { errorCode: 'RATE_LIMITED' }, { 'Retry-After': '60' });
      }

      throw new Error(`Unexpected ${url}`);
    });
    mount('/register');
    await user.type(screen.getByLabelText('Email'), owner.email);
    await user.type(screen.getByLabelText('Пароль'), password);
    await user.click(screen.getByRole('checkbox', { name: 'Принимаю пользовательское соглашение' }));
    await user.click(screen.getByRole('button', { name: 'Создать аккаунт' }));

    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        'Слишком много попыток.',
        expect.objectContaining({
          description: expect.stringMatching(/Осталось ждать: (59|60) с\./),
          className: 'auth-rate-limit-toast',
          descriptionClassName: 'auth-rate-limit-toast__wait',
          duration: Infinity,
          closeButton: true,
        }),
      ),
    );
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(document.getElementById('auth-rate-limit')).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/Осталось ждать:/);
    const submit = screen.getByRole('button', { name: 'Создать аккаунт' });
    expect(submit).toBeEnabled();

    const callsBeforeRetry = showError.mock.calls.length;
    await user.click(submit);
    expect(posts).toBe(1);
    await waitFor(() => expect(showError.mock.calls.length).toBeGreaterThan(callsBeforeRetry));
    expect(showError.mock.calls.at(-1)?.[1]).toEqual(
      expect.objectContaining({
        description: expect.stringMatching(/Осталось ждать: (59|60) с\./),
      }),
    );
  });

  it('uses an HTTP-date Retry-After and shows an unknown deadline separately in the toast', async () => {
    const user = userEvent.setup();
    const showError = vi.spyOn(toast, 'error');
    let reply: Response = json(
      429,
      { errorCode: 'RATE_LIMITED' },
      { 'Retry-After': new Date(Date.now() + 60_000).toUTCString() },
    );
    mockAuth((url, init) => {
      if (url === '/api/v1/auth/login' && init?.method === 'POST') {
        return reply;
      }

      throw new Error(`Unexpected ${url}`);
    });
    mount('/login');
    await user.type(screen.getByLabelText('Email'), owner.email);
    await user.type(screen.getByLabelText('Пароль'), password);
    await user.click(screen.getByRole('button', { name: 'Войти' }));
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        'Слишком много попыток.',
        expect.objectContaining({
          description: expect.stringMatching(/Осталось ждать: (59|60) с\./),
        }),
      ),
    );
    expect(screen.getByRole('button', { name: 'Войти' })).toBeEnabled();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();

    cleanup();
    showError.mockClear();
    reply = json(429, { errorCode: 'RATE_LIMITED' });
    mount('/login');
    await user.type(screen.getByLabelText('Email'), owner.email);
    await user.type(screen.getByLabelText('Пароль'), password);
    await user.click(screen.getByRole('button', { name: 'Войти' }));
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        'Слишком много попыток. Срок ожидания неизвестен — сервер не указал, когда можно повторить.',
        expect.objectContaining({
          description: expect.stringMatching(/Пауза перед ручной попыткой: (59|60) с\./),
        }),
      ),
    );
    expect(screen.getByRole('button', { name: 'Войти' })).toBeEnabled();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  });

  it('finishes a known-deadline countdown with a green toast and never retries automatically', async () => {
    vi.useFakeTimers();
    const showError = vi.spyOn(toast, 'error');
    const showSuccess = vi.spyOn(toast, 'success');
    const dismiss = vi.spyOn(toast, 'dismiss');
    let posts = 0;
    mockAuth((url, init) => {
      if (url === '/api/v1/auth/register' && init?.method === 'POST') {
        posts++;

        return json(429, { errorCode: 'RATE_LIMITED' }, { 'Retry-After': '60' });
      }

      throw new Error(`Unexpected ${url}`);
    });
    mount('/register');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: owner.email } });
    fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: password } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Принимаю пользовательское соглашение' }));
    fireEvent.click(screen.getByRole('button', { name: 'Создать аккаунт' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });

    expect(posts).toBe(1);
    expect(showError).toHaveBeenCalledWith(
      'Слишком много попыток.',
      expect.objectContaining({
        description: expect.stringMatching(/Осталось ждать: (59|60) с\./),
        duration: Infinity,
      }),
    );
    const errorToastId = (showError.mock.calls[0]?.[1] as { id?: string } | undefined)?.id;
    expect(errorToastId).toBeTruthy();
    expect(document.getElementById('auth-rate-limit')).not.toBeInTheDocument();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Создать аккаунт' });
    expect(submit).toBeEnabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(dismiss).toHaveBeenCalledWith(errorToastId);
    expect(showSuccess).toHaveBeenCalledWith(
      'Можно попробовать снова.',
      expect.objectContaining({ closeButton: true }),
    );
    expect(document.body).not.toHaveTextContent(/Ожидание завершено|Местная пауза/);
    expect(document.getElementById('auth-rate-limit')).not.toBeInTheDocument();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(submit).toBeEnabled();
    expect(posts).toBe(1);
    expect(showSuccess).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(posts).toBe(1);
    expect(showSuccess).toHaveBeenCalledTimes(1);

    fireEvent.click(submit);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(posts).toBe(2);
  });

  it('finishes an unknown-deadline local pause with the green toast and never retries automatically', async () => {
    vi.useFakeTimers();
    const showError = vi.spyOn(toast, 'error');
    const showSuccess = vi.spyOn(toast, 'success');
    const dismiss = vi.spyOn(toast, 'dismiss');
    let posts = 0;
    mockAuth((url, init) => {
      if (url === '/api/v1/auth/login' && init?.method === 'POST') {
        posts++;

        return json(429, { errorCode: 'RATE_LIMITED' });
      }

      throw new Error(`Unexpected ${url}`);
    });
    mount('/login');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: owner.email } });
    fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });

    expect(posts).toBe(1);
    expect(showError).toHaveBeenCalledWith(
      'Слишком много попыток. Срок ожидания неизвестен — сервер не указал, когда можно повторить.',
      expect.objectContaining({
        description: expect.stringMatching(/Пауза перед ручной попыткой: (59|60) с\./),
      }),
    );
    const errorToastId = (showError.mock.calls[0]?.[1] as { id?: string } | undefined)?.id;
    expect(errorToastId).toBeTruthy();
    expect(document.getElementById('auth-rate-limit')).not.toBeInTheDocument();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Войти' });
    expect(submit).toBeEnabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(dismiss).toHaveBeenCalledWith(errorToastId);
    expect(showSuccess).toHaveBeenCalledWith(
      'Можно попробовать снова.',
      expect.objectContaining({ closeButton: true }),
    );
    expect(document.body).not.toHaveTextContent(
      /Ожидание завершено|Местная пауза|Слишком много попыток|Срок ожидания неизвестен/,
    );
    expect(document.getElementById('auth-rate-limit')).not.toBeInTheDocument();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(submit).toBeEnabled();
    expect(posts).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(posts).toBe(1);

    fireEvent.click(submit);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(posts).toBe(2);
  });

  it('dismisses an active countdown toast on page change and shows no stale completion toast', async () => {
    vi.useFakeTimers();
    const showError = vi.spyOn(toast, 'error');
    const showSuccess = vi.spyOn(toast, 'success');
    const dismiss = vi.spyOn(toast, 'dismiss');
    mockAuth((url, init) => {
      if (url === '/api/v1/auth/register' && init?.method === 'POST') {
        return json(429, { errorCode: 'RATE_LIMITED' }, { 'Retry-After': '60' });
      }

      throw new Error(`Unexpected ${url}`);
    });
    mount('/register');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: owner.email } });
    fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: password } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Принимаю пользовательское соглашение' }));
    fireEvent.click(screen.getByRole('button', { name: 'Создать аккаунт' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    const errorToastId = (showError.mock.calls[0]?.[1] as { id?: string } | undefined)?.id;
    expect(errorToastId).toBeTruthy();

    fireEvent.click(screen.getByRole('link', { name: 'OCI / VISION — на главную' }));
    expect(screen.getByRole('heading', { name: 'Главная' })).toBeVisible();
    expect(dismiss).toHaveBeenCalledWith(errorToastId);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(showSuccess).not.toHaveBeenCalled();
    expect(document.body).not.toHaveTextContent(/Можно попробовать снова/);
  });

  it('briefly explains on login that scan creation needs an account and continues after login', async () => {
    const user = userEvent.setup();
    let authenticated = false;
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);

      if (url === '/api/v1/auth/me') {
        return authenticated ? json(200, owner) : json(401);
      }

      if (url === '/api/v1/auth/login' && init?.method === 'POST') {
        authenticated = true;

        return json(200, owner);
      }

      throw new Error(`Unexpected ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    mount({ pathname: '/login', state: { returnTo: '/scans/new' } });
    expect(await screen.findByText('Для сканирования образов войдите в аккаунт.')).toBeVisible();
    await user.type(screen.getByLabelText('Email'), owner.email);
    await user.type(screen.getByLabelText('Пароль'), password);
    await user.click(screen.getByRole('button', { name: 'Войти' }));
    expect(await screen.findByLabelText('Создание проверки')).toBeVisible();
  });

  it('keeps the profile translation control concise and links to the agreement section', async () => {
    mockAuth((url) => {
      if (url === '/api/v1/auth/report-preferences') {
        return json(200, {
          subject: owner.id,
          language: 'original',
          autoSummary: false,
          revision: null,
        });
      }

      throw new Error(`Unexpected ${url}`);
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        const url = String(input);

        if (url === '/api/v1/auth/me') {
          return json(200, owner);
        }

        if (url === '/api/v1/auth/ai-usage') {
          return json(503);
        }

        if (url === '/api/v1/auth/chat-consent') {
          return new Response(null, { status: 404 });
        }

        if (url === '/api/v1/auth/report-preferences') {
          return init?.method === 'PUT'
            ? json(200, { subject: owner.id, language: 'ru', autoSummary: false, revision: null })
            : json(200, { subject: owner.id, language: 'original', autoSummary: false, revision: null });
        }

        throw new Error(`Unexpected ${url}`);
      }),
    );
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/account']}>
          <Routes>
            <Route path="/account" element={<DemoAuthPage mode="account" />} />
            <Route path="/agreement" element={<AgreementRoute />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const trigger = await screen.findByText('Настройки отчётов', {
      selector: 'summary span.demo-auth__disclosure-title',
    });
    fireEvent.click(trigger.closest('summary')!);
    const panel = screen.getByRole('region', { name: 'Настройки отчётов' });
    expect(panel.textContent).not.toContain('Внешний провайдер ИИ');
    expect(within(panel).getByRole('link', { name: 'Условия перевода' })).toHaveAttribute(
      'href',
      '/agreement#translation',
    );
    expect(within(panel).getByRole('link', { name: 'Условия ИИ-разбора' })).toHaveAttribute(
      'href',
      '/agreement#summary',
    );
    expect(within(panel).getByRole('link', { name: 'Условия проверок' })).toHaveAttribute(
      'href',
      '/agreement#scans',
    );
    expect(panel.textContent).not.toContain('Режим «Русский» разрешает');
    expect(panel.textContent).not.toContain('получатель');
    fireEvent.change(within(panel).getByRole('combobox', { name: 'Язык исходных описаний уязвимостей' }), {
      target: { value: 'ru' },
    });
    expect(panel.querySelector('#report-preferences-confirmation-terms')).toBeNull();
    expect(
      within(panel).getByRole('checkbox', { name: 'Разрешаю передачу данных для перевода' }),
    ).toBeVisible();
    expect(within(panel).getByRole('button', { name: 'Сохранить настройки отчётов' })).toBeDisabled();
    expect(within(panel).queryByText(/Согласие относится только/)).not.toBeInTheDocument();

    await userEvent.setup().click(within(panel).getByRole('link', { name: 'Условия перевода' }));
    expect(await screen.findByRole('heading', { name: 'Перевод описаний уязвимостей' })).toBeVisible();
    expect(document.getElementById('translation')).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Вернуться' })).toHaveAttribute('href', '/account');
  });
});

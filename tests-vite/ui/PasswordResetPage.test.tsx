import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { PasswordResetPage } from '@/pages/auth/PasswordResetPage';
import type { PasswordResetStatus } from '@/shared/api/auth/accountSecurity';

const resetApi = '/api/v1/auth/password-reset';
const token = 'SyntheticRecovery_'.padEnd(43, 'x');
const newPassword = 'synthetic passphrase';
const mailboxHint = /Если нет доступа к почте аккаунта, сначала восстановите доступ к ней\./;

function stubRecovery({
  status = { available: true, delivery: 'configured' },
  confirmation,
}: { status?: PasswordResetStatus; confirmation?: Promise<Response> } = {}) {
  const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
    if (url === `${resetApi}/status` && (init?.method ?? 'GET') === 'GET') {
      return Response.json(status);
    }

    if (url === `${resetApi}/confirm` && init?.method === 'POST' && confirmation) {
      return confirmation;
    }

    throw new Error('Unexpected request in the recovery fixture');
  });
  vi.stubGlobal('fetch', fetchMock);

  return fetchMock;
}

function mount(path: string) {
  window.history.replaceState(null, '', path);
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Routes>
          <Route path="/forgot-password" element={<PasswordResetPage mode="request" />} />
          <Route path="/reset-password" element={<PasswordResetPage mode="confirm" />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it('keeps the unavailable reason and next step beside the form without a transient send error', async () => {
  const showError = vi.spyOn(toast, 'error');
  const fetchMock = stubRecovery({
    status: { available: false, reason: 'DELIVERY_NOT_CONFIGURED', action: 'CONTACT_OPERATOR' },
  });
  mount('/forgot-password');

  const availability = await waitFor(() => {
    const node = document.getElementById('recovery-availability');

    if (!node?.textContent?.includes('Отправка писем для восстановления недоступна.')) {
      throw new Error('Availability notice is not visible yet');
    }

    return node;
  });
  expect(availability).toHaveTextContent('Отправка писем для восстановления недоступна.');
  expect(availability).not.toHaveTextContent(/Письмо не отправлено|Обратитесь к оператору/);
  expect(showError).not.toHaveBeenCalled();
  const email = screen.getByLabelText('Email аккаунта');
  expect(email).toBeDisabled();
  expect(email).toHaveAccessibleDescription(/Отправка писем для восстановления недоступна/);
  expect(within(availability).queryByRole('link')).not.toBeInTheDocument();
  expect(within(availability).getByRole('button', { name: 'Проверить доступность' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Запросить восстановление' })).toBeDisabled();
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([`${resetApi}/status`]);
});

it('keeps focus for repeated checks and ignores Enter while a check is in progress', async () => {
  const unavailable = { available: false, reason: 'DELIVERY_NOT_CONFIGURED', action: 'CONTACT_OPERATOR' };
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  let checks = 0;
  vi.stubGlobal('fetch', async () => {
    if (++checks === 2) {
      await pending;
    }

    return Response.json(unavailable);
  });
  const user = userEvent.setup();
  mount('/forgot-password');
  await screen.findByText('Отправка писем для восстановления недоступна.');
  const check = screen.getByRole('button', { name: 'Проверить доступность' });
  check.focus();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(check).toHaveAttribute('aria-disabled', 'true'));
  await user.keyboard('{Enter}');
  expect(checks).toBe(2);
  await act(async () => release());
  await waitFor(() => expect(check).not.toHaveAttribute('aria-disabled'));
  expect(check).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(checks).toBe(3);
});

it('lets the user recheck availability from the blocked email form without a false error', async () => {
  const showError = vi.spyOn(toast, 'error');
  let available = false;
  const fetchMock = vi.fn<typeof fetch>(async (url) => {
    if (url === `${resetApi}/status`) {
      return Response.json(
        available
          ? { available: true, delivery: 'configured' }
          : { available: false, reason: 'DELIVERY_NOT_CONFIGURED', action: 'CONTACT_OPERATOR' },
      );
    }

    throw new Error('Unexpected request in the recovery fixture');
  });
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup();
  mount('/forgot-password');

  const availability = await waitFor(() => {
    const node = document.getElementById('recovery-availability');

    if (!node?.textContent?.includes('Отправка писем для восстановления недоступна.')) {
      throw new Error('Availability notice is not visible yet');
    }

    return node;
  });
  expect(availability).toHaveTextContent('Отправка писем для восстановления недоступна.');
  expect(showError).not.toHaveBeenCalled();
  available = true;
  await user.click(within(availability).getByRole('button', { name: 'Проверить доступность' }));

  await waitFor(() => expect(screen.getByRole('button', { name: 'Запросить восстановление' })).toBeEnabled());
  expect(document.getElementById('recovery-availability')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Email аккаунта')).toHaveAccessibleDescription(mailboxHint);
  expect(showError).not.toHaveBeenCalled();
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([`${resetApi}/status`, `${resetApi}/status`]);
});

it.each(['not-an-email', 'local@intranet'])('describes and focuses the invalid email %s', async (value) => {
  const fetchMock = stubRecovery();
  const user = userEvent.setup();
  mount('/forgot-password');
  const email = screen.getByRole('textbox', { name: 'Email аккаунта' });
  const submit = screen.getByRole('button', { name: 'Запросить восстановление' });
  await waitFor(() => expect(submit).toBeEnabled());

  await user.type(email, value);
  await user.click(submit);
  expect(screen.getByRole('alert')).toHaveTextContent(/Введите корректный email/);
  expect(email).toHaveAttribute('aria-invalid', 'true');
  expect(email).toHaveAccessibleDescription(/Введите корректный email/);
  expect(email).toHaveFocus();

  await user.click(submit);
  expect(email).toHaveFocus();
  await user.clear(email);
  await user.type(email, 'recovery@example.test');
  expect(email).not.toHaveAttribute('aria-invalid');
  expect(email).toHaveAccessibleDescription(mailboxHint);
  expect(email).not.toHaveAccessibleDescription(/Введите корректный email/);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([`${resetApi}/status`]);
});

it('describes the mismatch on the confirmation field and focuses it without sending a reset', async () => {
  const fetchMock = stubRecovery();
  const user = userEvent.setup();
  mount(`/reset-password#token=${token}`);
  const password = screen.getByLabelText('Новый пароль', { exact: true });
  const confirmation = screen.getByLabelText('Повторите новый пароль');
  const submit = screen.getByRole('button', { name: 'Сохранить новый пароль' });
  await waitFor(() => expect(submit).toBeEnabled());
  expect(screen.queryByText(mailboxHint)).not.toBeInTheDocument();

  await user.type(password, newPassword);
  await user.type(confirmation, 'different fixture password');
  await user.click(submit);
  expect(screen.getByRole('alert')).toHaveTextContent('Пароль и его повтор не совпадают.');
  expect(confirmation).toHaveAttribute('aria-invalid', 'true');
  expect(confirmation).toHaveAccessibleDescription('Пароль и его повтор не совпадают.');
  expect(confirmation).toHaveFocus();
  expect(password).not.toHaveAttribute('aria-invalid');

  await user.clear(confirmation);
  await user.type(confirmation, newPassword);
  expect(confirmation).not.toHaveAttribute('aria-invalid');
  expect(confirmation).not.toHaveAttribute('aria-describedby');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([`${resetApi}/status`]);
});

it('does not repeat an expired rate limit when reopening and cancelling confirmation', async () => {
  const errors = vi.spyOn(toast, 'error');
  const success = vi.spyOn(toast, 'success');
  const fetchMock = stubRecovery({
    confirmation: Promise.resolve(
      Response.json(
        { errorCode: 'RATE_LIMITED' },
        {
          status: 429,
          headers: { 'Retry-After': '1' },
        },
      ),
    ),
  });
  const user = userEvent.setup();
  mount(`/reset-password#token=${token}`);
  const submit = screen.getByRole('button', { name: 'Сохранить новый пароль' });
  await waitFor(() => expect(submit).toBeEnabled());
  await user.type(screen.getByLabelText('Новый пароль', { exact: true }), newPassword);
  await user.type(screen.getByLabelText('Повторите новый пароль'), newPassword);
  await user.click(submit);
  await user.click(screen.getByRole('button', { name: 'Сменить пароль и выйти' }));
  expect(errors).toHaveBeenCalledWith('Слишком много попыток.', expect.any(Object));
  await waitFor(() => expect(success).toHaveBeenCalledTimes(1), { timeout: 2500 });
  errors.mockClear();
  await user.click(submit);
  expect(screen.getByRole('dialog')).toBeVisible();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(errors).not.toHaveBeenCalled();
  expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
});

it('shows a rejected reset immediately as a toast while read-only checks are pending', async () => {
  const showError = vi.spyOn(toast, 'error');
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  let checks = 0;
  const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
    if (url === `${resetApi}/status`) {
      if (++checks > 1) {
        await pending;
      }

      return Response.json({ available: true, delivery: 'configured' });
    }

    if (url === '/api/v1/auth/me') {
      await pending;

      return new Response(null, { status: 401 });
    }

    if (url === `${resetApi}/confirm` && init?.method === 'POST') {
      return Response.json({ errorCode: 'PASSWORD_RESET_UNAVAILABLE' }, { status: 503 });
    }

    throw new Error('Unexpected request in the recovery fixture');
  });
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup();
  mount(`/reset-password#token=${token}`);
  const password = screen.getByLabelText('Новый пароль', { exact: true });
  const confirmation = screen.getByLabelText('Повторите новый пароль');
  const submit = screen.getByRole('button', { name: 'Сохранить новый пароль' });
  await waitFor(() => expect(submit).toBeEnabled());
  await user.type(password, 'abc');
  expect(password).not.toHaveAccessibleDescription();
  expect(screen.queryByText(/Введено символов|Добавьте символов/)).toBeNull();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await user.tab();
  expect(screen.getByRole('alert')).toHaveTextContent('Пароль слишком короткий.');
  await user.clear(password);
  await user.type(password, newPassword);
  await user.type(confirmation, newPassword);
  await user.click(submit);
  await user.click(screen.getByRole('button', { name: 'Сменить пароль и выйти' }));
  await waitFor(() =>
    expect(showError).toHaveBeenCalledWith('Пароль не сохранён. Восстановление пароля сейчас недоступно.', {
      closeButton: true,
    }),
  );
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(await screen.findByText('Проверяем восстановление…')).toBeVisible();
  expect(submit).toBeDisabled();
  await act(async () => release());
  await waitFor(() => expect(submit).toBeEnabled());
  expect(showError).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
});

it.each(['kept', 'body fallback', 'moved', 'moved then blurred'] as const)(
  'handles an invalid reset token when submission focus was %s',
  async (focus) => {
    let resolveConfirmation!: (response: Response) => void;
    const confirmationResponse = new Promise<Response>((resolve) => {
      resolveConfirmation = resolve;
    });
    const showError = vi.spyOn(toast, 'error');
    const fetchMock = stubRecovery({ confirmation: confirmationResponse });
    const user = userEvent.setup();
    mount(`/reset-password#token=${token}`);
    const submit = screen.getByRole('button', { name: 'Сохранить новый пароль' });
    const signIn = screen.getByRole('link', { name: 'Вернуться ко входу' });
    await waitFor(() => expect(submit).toBeEnabled());

    await user.type(screen.getByLabelText('Новый пароль', { exact: true }), newPassword);
    await user.type(screen.getByLabelText('Повторите новый пароль'), newPassword);
    await user.click(submit);
    await user.click(screen.getByRole('button', { name: 'Сменить пароль и выйти' }));
    expect(submit).toHaveAttribute('aria-disabled', 'true');
    await waitFor(() => expect(submit).toHaveFocus());

    if (focus === 'body fallback') {
      // Model the browser's body fallback when the form becomes unavailable.
      const readActiveElement = Object.getOwnPropertyDescriptor(Document.prototype, 'activeElement')!.get!;
      vi.spyOn(document, 'activeElement', 'get').mockImplementation(() => {
        const active = readActiveElement.call(document) as Element | null;

        return active === submit ? document.body : active;
      });
      expect(document.body).toHaveFocus();
    }

    if (focus === 'moved' || focus === 'moved then blurred') {
      signIn.focus();
    }

    if (focus === 'moved then blurred') {
      signIn.blur();
    }

    await act(async () => {
      resolveConfirmation(Response.json({ errorCode: 'INVALID_RESET_TOKEN' }, { status: 400 }));
    });
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        'Пароль не сохранён. Ссылка недействительна или уже использована.',
        { closeButton: true },
      ),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const requestNew = screen.getByRole('link', { name: 'Запросить новую ссылку' });
    expect(requestNew).toHaveAttribute('href', '/forgot-password');
    expect(screen.getByText(mailboxHint)).toBeVisible();
    expect(submit).not.toBeInTheDocument();

    if (focus === 'kept' || focus === 'body fallback') {
      expect(requestNew).toHaveFocus();
    } else if (focus === 'moved') {
      expect(signIn).toHaveFocus();
    } else {
      expect(document.body).toHaveFocus();
    }

    expect(fetchMock.mock.calls.map(([url, init]) => [url, init?.method ?? 'GET'])).toEqual([
      [`${resetApi}/status`, 'GET'],
      [`${resetApi}/confirm`, 'POST'],
    ]);
  },
);

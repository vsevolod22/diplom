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
    if (url === `${resetApi}/status` && (init?.method ?? 'GET') === 'GET') return Response.json(status);
    if (url === `${resetApi}/confirm` && init?.method === 'POST' && confirmation) return confirmation;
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

it('explains what to do without mailbox access without promising delivery or adding a help link', async () => {
  const showError = vi.spyOn(toast, 'error');
  const fetchMock = stubRecovery({
    status: { available: false, reason: 'DELIVERY_NOT_CONFIGURED', action: 'CONTACT_OPERATOR' },
  });
  mount('/forgot-password');

  await waitFor(() =>
    expect(showError.mock.calls.map(([text]) => text)).toEqual([
      'Отправка писем для восстановления недоступна. Письмо не отправлено.',
    ]),
  );
  const hint = screen.getByText(mailboxHint);
  expect(hint).toBeVisible();
  expect(screen.getByLabelText('Email аккаунта')).toHaveAccessibleDescription(mailboxHint);
  expect(within(hint).queryByRole('link')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Запросить восстановление' })).toBeDisabled();
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([`${resetApi}/status`]);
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

it.each(['kept', 'body fallback', 'moved', 'moved then blurred'] as const)(
  'handles an invalid reset token when submission focus was %s',
  async (focus) => {
    const showError = vi.spyOn(toast, 'error');
    let resolveConfirmation!: (response: Response) => void;
    const confirmationResponse = new Promise<Response>((resolve) => {
      resolveConfirmation = resolve;
    });
    const fetchMock = stubRecovery({ confirmation: confirmationResponse });
    const user = userEvent.setup();
    mount(`/reset-password#token=${token}`);
    const submit = screen.getByRole('button', { name: 'Сохранить новый пароль' });
    const signIn = screen.getByRole('link', { name: 'Вернуться ко входу' });
    await waitFor(() => expect(submit).toBeEnabled());

    await user.type(screen.getByLabelText('Новый пароль', { exact: true }), newPassword);
    await user.type(screen.getByLabelText('Повторите новый пароль'), newPassword);
    await user.click(submit);
    expect(submit).toHaveAttribute('aria-disabled', 'true');
    expect(submit).toHaveFocus();
    if (focus === 'body fallback') {
      // Model the browser's body fallback when the form becomes unavailable.
      const readActiveElement = Object.getOwnPropertyDescriptor(Document.prototype, 'activeElement')!.get!;
      vi.spyOn(document, 'activeElement', 'get').mockImplementation(() => {
        const active = readActiveElement.call(document) as Element | null;
        return active === submit ? document.body : active;
      });
      expect(document.body).toHaveFocus();
    }
    if (focus === 'moved' || focus === 'moved then blurred') signIn.focus();
    if (focus === 'moved then blurred') signIn.blur();

    await act(async () => {
      resolveConfirmation(Response.json({ errorCode: 'INVALID_RESET_TOKEN' }, { status: 400 }));
    });
    expect(showError.mock.calls.map(([text]) => text)).toEqual([
      'Ссылка недействительна или уже использована.',
    ]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const requestNew = screen.getByRole('link', { name: 'Запросить новую ссылку' });
    expect(requestNew).toHaveAttribute('href', '/forgot-password');
    expect(screen.getByText(mailboxHint)).toBeVisible();
    expect(submit).not.toBeInTheDocument();
    if (focus === 'kept' || focus === 'body fallback') expect(requestNew).toHaveFocus();
    else if (focus === 'moved') expect(signIn).toHaveFocus();
    else expect(document.body).toHaveFocus();
    expect(fetchMock.mock.calls.map(([url, init]) => [url, init?.method ?? 'GET'])).toEqual([
      [`${resetApi}/status`, 'GET'],
      [`${resetApi}/confirm`, 'POST'],
    ]);
  },
);

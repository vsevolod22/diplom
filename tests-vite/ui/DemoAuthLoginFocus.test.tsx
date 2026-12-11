import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { DemoAuthPage } from '@/pages/auth/DemoAuthPage';
import { transitionScanSession } from '@/shared/api/auth/scanSession';

const credentials = { email: 'keyboard@example.test', password: 'synthetic-login-password' };
let client: QueryClient;

afterEach(() => {
  cleanup();
  transitionScanSession(null, client, true);
  client.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function setupLogin() {
  const showError = vi.spyOn(toast, 'error');
  let respond!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    respond = resolve;
  });
  const post = vi
    .fn<typeof fetch>()
    .mockReturnValueOnce(pending)
    .mockImplementation(async () => new Response(null, { status: 401 }));
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    if (input === '/api/v1/auth/me') return Promise.resolve(new Response(null, { status: 401 }));
    if (input === '/api/v1/auth/login' && init?.method === 'POST') return post(input, init);
    throw new Error(`Unexpected request: ${String(input)}`);
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/login']}>
        <DemoAuthPage mode="login" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const email = screen.getByLabelText('Email');
  const password = screen.getByLabelText('Пароль');
  const submit = screen.getByRole('button', { name: 'Войти' });
  await user.type(email, credentials.email);
  await user.type(password, credentials.password);
  return {
    user,
    email,
    password,
    submit,
    post,
    showError,
    finish: (status: number) => act(async () => respond(new Response(null, { status }))),
  };
}

it.each(['email', 'password', 'submit'] as const)(
  'keeps keyboard focus on %s through a rejected login so Enter can retry',
  async (control) => {
    const login = await setupLogin();
    const { user, email, password, submit, post, finish, showError } = login;
    if (control === 'email') await user.tab({ shift: true });
    if (control === 'submit') {
      await user.tab();
      expect(screen.getByRole('button', { name: 'Показать пароль' })).toHaveFocus();
      await user.tab();
    }
    const focused = login[control];

    expect(focused).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(focused).toHaveFocus();
    expect(focused).not.toBeDisabled();
    if (focused === submit) expect(submit).toHaveAttribute('aria-disabled', 'true');
    else expect(focused).toHaveAttribute('readonly');
    await user.keyboard('{Enter}');
    expect(post).toHaveBeenCalledTimes(1);

    await finish(401);
    expect(showError.mock.lastCall?.[0]).toBe('Неверный email или пароль.');
    expect(focused).toHaveFocus();
    expect(email).toHaveValue(credentials.email);
    expect(password).toHaveValue(credentials.password);
    expect(post).toHaveBeenCalledTimes(1);

    await user.keyboard('{Enter}');
    expect(showError).toHaveBeenCalledTimes(2);
    expect(post.mock.calls.map(([, init]) => init?.body)).toEqual([
      JSON.stringify(credentials),
      JSON.stringify(credentials),
    ]);
  },
);

it.each([
  [401, 'Неверный email или пароль.'],
  [429, 'Слишком много попыток. Попробуйте позже.'],
  [503, 'Не удалось войти. Попробуйте позже.'],
] as const)(
  'leaves focus on the password reset link if the user tabs there before a %i',
  async (status, message) => {
    const { user, post, finish, showError } = await setupLogin();
    const reset = screen.getByRole('link', { name: 'Забыли пароль?' });
    await user.keyboard('{Enter}');
    await user.tab();
    expect(reset).toHaveFocus();

    await finish(status);
    expect(showError.mock.calls.map(([text]) => text)).toEqual([message]);
    expect(reset).toHaveFocus();
    expect(reset).toHaveAttribute('href', '/forgot-password');
    expect(post).toHaveBeenCalledTimes(1);
  },
);
